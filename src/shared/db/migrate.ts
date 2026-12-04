import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { ReservedSql, Sql, TransactionSql } from 'postgres';
import { log } from '../context.ts';
import { indexName, MIGRATION_FILE_RE, type MigrationStep } from './migration-rules.ts';

/** Кроки в порядку виконання (adr/0009). `seed` запускається окремо від міграцій. */
export const MIGRATION_STEPS = ['schema', 'data', 'indexes'] as const;
/** До `listen`: блокуючі зміни структури (лише розширяючі, spec §5). Потім — `seed`. */
export const STARTUP_STEPS = ['schema'] as const;
/** Після `listen`, у фоні: неблокуючі оновлення даних і індекси (spec §5, adr/0013). */
export const BACKGROUND_STEPS = ['data', 'indexes'] as const;
export type Step = MigrationStep;

/** Ключ транзакційного advisory lock: паралельні старти не застосовують файл двічі. */
const LOCK_KEY = 'game_leaderboard:migrations';
/**
 * Окремий ключ сесійного lock для `indexes`: побудова індексу може тривати довго, і під
 * спільним ключем вона тримала б `schema` нового деплою аж до `lock_timeout`.
 */
const INDEX_LOCK_KEY = 'game_leaderboard:migrations:indexes';

/** `migrations/` поруч із `src/` або `dist/` (однакова глибина: `<root>/{src,dist}/shared/db`). */
export function migrationsDir(): string {
  return resolve(import.meta.dirname, '..', '..', '..', 'migrations');
}

export interface MigrationResult {
  readonly applied: readonly string[];
  readonly skipped: number;
  /** Кроки, пропущені, бо їх уже виконує інший процес (сесійний lock зайнятий). */
  readonly busy: readonly Step[];
}

interface MigrationFile {
  readonly step: Step;
  readonly name: string;
  readonly text: string;
  readonly checksum: string;
}

async function ensureJournal(sql: Sql): Promise<void> {
  await sql`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      step       text        NOT NULL,
      name       text        NOT NULL,
      checksum   text        NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (step, name)
    )`;
}

function readStep(dir: string, step: Step): MigrationFile[] {
  const stepDir = join(dir, step);
  if (!existsSync(stepDir)) return [];
  return readdirSync(stepDir)
    .filter((name) => MIGRATION_FILE_RE.test(name))
    .sort()
    .map((name) => {
      const text = readFileSync(join(stepDir, name), 'utf8');
      const checksum = createHash('sha256').update(text).digest('hex');
      return { step, name, text, checksum };
    });
}

/** `true` — файл уже застосовано; змінений застосований файл → помилка. */
async function alreadyApplied(
  sql: Sql | ReservedSql | TransactionSql,
  file: MigrationFile,
): Promise<boolean> {
  const [row] = await sql<{ checksum: string }[]>`
    SELECT checksum FROM schema_migrations WHERE step = ${file.step} AND name = ${file.name}`;
  if (row === undefined) return false;
  if (row.checksum !== file.checksum) {
    throw new Error(
      `${file.step}/${file.name}: застосований файл змінено (checksum не збігається)`,
    );
  }
  return true;
}

/** Файл `schema`/`data`/`seed`: окрема транзакція під `pg_advisory_xact_lock`. */
async function applyInTransaction(sql: Sql, file: MigrationFile): Promise<boolean> {
  return sql
    .begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(hashtext(${LOCK_KEY}))`;
      if (await alreadyApplied(tx, file)) return false;
      await tx.unsafe(file.text);
      await tx`INSERT INTO schema_migrations (step, name, checksum)
             VALUES (${file.step}, ${file.name}, ${file.checksum})`;
      return true;
    })
    .then((done) => (done ? logApplied(file) : done));
}

function logApplied(file: MigrationFile): true {
  log().info({ step: file.step, name: file.name }, 'migration applied');
  return true;
}

/**
 * Файл `indexes`: `CREATE INDEX CONCURRENTLY` не працює в транзакції, тому без неї.
 * Перервана побудова (рестарт, деплой) лишає INVALID-індекс, а `IF NOT EXISTS` його
 * пропустив би назавжди — такий індекс спершу видаляється.
 */
async function applyIndex(conn: ReservedSql, file: MigrationFile): Promise<boolean> {
  if (await alreadyApplied(conn, file)) return false;
  const name = indexName(file.text);
  if (name === null) throw new Error(`indexes/${file.name}: не CREATE INDEX <name> ON …`);
  const [invalid] = await conn<{ invalid: boolean }[]>`
    SELECT true AS invalid
    FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
    WHERE c.relname = ${name} AND pg_table_is_visible(c.oid) AND NOT i.indisvalid`;
  if (invalid !== undefined) {
    log().warn({ step: file.step, name: file.name, index: name }, 'dropping invalid index');
    await conn.unsafe(`DROP INDEX CONCURRENTLY IF EXISTS "${name}"`);
  }
  await conn.unsafe(file.text);
  await conn`INSERT INTO schema_migrations (step, name, checksum)
             VALUES (${file.step}, ${file.name}, ${file.checksum})`;
  return logApplied(file);
}

/** Крок `indexes` під сесійним lock на одному з'єднанні; lock зайнятий → `null` (робить інший). */
async function runIndexStep(sql: Sql, files: readonly MigrationFile[]): Promise<boolean[] | null> {
  const conn = await sql.reserve();
  try {
    const [row] = await conn<{ locked: boolean }[]>`
      SELECT pg_try_advisory_lock(hashtext(${INDEX_LOCK_KEY})) AS locked`;
    if (row?.locked !== true) return null;
    try {
      const done: boolean[] = [];
      for (const file of files) done.push(await applyIndex(conn, file));
      return done;
    } finally {
      await conn`SELECT pg_advisory_unlock(hashtext(${INDEX_LOCK_KEY}))`;
    }
  } finally {
    conn.release();
  }
}

/**
 * Застосовує нові файли `dir/<step>/NNNN_*.sql` за іменем. `schema`/`data`/`seed` — кожен
 * файл в окремій транзакції; `indexes` — поза транзакцією (CONCURRENTLY).
 */
export async function runSteps(
  sql: Sql,
  dir: string,
  steps: readonly Step[],
): Promise<MigrationResult> {
  await ensureJournal(sql);
  const applied: string[] = [];
  const busy: Step[] = [];
  let skipped = 0;

  for (const step of steps) {
    const files = readStep(dir, step);
    let done: boolean[] | null;
    if (step === 'indexes') {
      done = await runIndexStep(sql, files);
    } else {
      done = [];
      for (const file of files) done.push(await applyInTransaction(sql, file));
    }
    if (done === null) {
      busy.push(step);
      log().info({ step }, 'migration step is running in another process, skipped');
      continue;
    }
    done.forEach((wasApplied, i) => {
      if (wasApplied) applied.push(`${step}/${(files[i] as MigrationFile).name}`);
      else skipped += 1;
    });
  }
  return { applied, skipped, busy };
}
