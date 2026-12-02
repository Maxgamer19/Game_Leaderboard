import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Sql } from 'postgres';
import { log } from '../context.ts';

/** Кроки в порядку виконання (adr/0009). `seed` запускається окремо від міграцій. */
export const MIGRATION_STEPS = ['schema', 'data', 'indexes'] as const;
export type Step = (typeof MIGRATION_STEPS)[number] | 'seed';

const FILE_RE = /^\d{4}_[\w-]+\.sql$/;
/** Ключ advisory lock: паралельні старти контейнерів не застосовують міграції двічі. */
const LOCK_KEY = 'game_leaderboard:migrations';

export interface MigrationResult {
  readonly applied: readonly string[];
  readonly skipped: number;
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

/**
 * Застосовує нові файли `dir/<step>/NNNN_*.sql` за іменем, кожен в окремій транзакції
 * під `pg_advisory_xact_lock`. Змінений уже застосований файл → помилка.
 */
export async function runSteps(
  sql: Sql,
  dir: string,
  steps: readonly Step[],
): Promise<MigrationResult> {
  await ensureJournal(sql);
  const applied: string[] = [];
  let skipped = 0;

  for (const step of steps) {
    const stepDir = join(dir, step);
    const files = existsSync(stepDir)
      ? readdirSync(stepDir)
          .filter((file) => FILE_RE.test(file))
          .sort()
      : [];
    for (const name of files) {
      const text = readFileSync(join(stepDir, name), 'utf8');
      const checksum = createHash('sha256').update(text).digest('hex');
      const done = await sql.begin(async (tx) => {
        await tx`SELECT pg_advisory_xact_lock(hashtext(${LOCK_KEY}))`;
        const [row] = await tx<{ checksum: string }[]>`
          SELECT checksum FROM schema_migrations WHERE step = ${step} AND name = ${name}`;
        if (row !== undefined) {
          if (row.checksum !== checksum) {
            throw new Error(`${step}/${name}: застосований файл змінено (checksum не збігається)`);
          }
          return false;
        }
        await tx.unsafe(text);
        await tx`INSERT INTO schema_migrations (step, name, checksum) VALUES (${step}, ${name}, ${checksum})`;
        return true;
      });
      if (done) {
        applied.push(`${step}/${name}`);
        log().info({ step, name }, 'migration applied');
      } else {
        skipped += 1;
      }
    }
  }
  return { applied, skipped };
}
