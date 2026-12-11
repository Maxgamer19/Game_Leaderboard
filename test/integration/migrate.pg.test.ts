import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import postgres, { type Sql } from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadDatabaseUrl } from '../../src/shared/config.ts';
import { runInContext } from '../../src/shared/context.ts';
import { startBackgroundMigrations } from '../../src/shared/db/background.ts';
import {
  BACKGROUND_STEPS,
  migrationsDir,
  runSteps,
  STARTUP_STEPS,
  type Step,
} from '../../src/shared/db/migrate.ts';
import { createMigrationPool, STARTUP_TIMEOUTS } from '../../src/shared/db/pool.ts';
import { type Logger, silentLogger } from '../../src/shared/logger.ts';

/**
 * Раннер міграцій на реальному PostgreSQL (spec §5, завдання 4): порядок старту контейнера,
 * індекси поза транзакцією, прибирання INVALID-індексу, сесійний lock, `lock_timeout`.
 */

const admin = postgres(loadDatabaseUrl(), { max: 1, onnotice: () => {} });
const databases: string[] = [];

async function emptyDatabase(): Promise<string> {
  const name = `leaderboard_mig_${randomBytes(4).toString('hex')}`;
  await admin.unsafe(`CREATE DATABASE ${name}`);
  databases.push(name);
  const url = new URL(loadDatabaseUrl());
  url.pathname = `/${name}`;
  return url.toString();
}

/** Тека міграцій з файлів `{ 'schema/0001_x.sql': '…' }`. */
function migrationsFrom(files: Readonly<Record<string, string>>): string {
  const dir = mkdtempSync(join(tmpdir(), 'migrations-'));
  for (const [path, text] of Object.entries(files)) {
    const [step, name] = path.split('/') as [string, string];
    mkdirSync(join(dir, step), { recursive: true });
    writeFileSync(join(dir, step, name), text);
  }
  return dir;
}

const run = (sql: Sql, dir: string, steps: readonly Step[]) =>
  runInContext({ bpId: 'it-migrate', log: silentLogger, sql, player: null }, () =>
    runSteps(sql, dir, steps),
  );

const indexState = async (sql: Sql, name: string) => {
  const [row] = await sql<{ valid: boolean }[]>`
    SELECT i.indisvalid AS valid FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
    WHERE c.relname = ${name}`;
  return row === undefined ? 'missing' : row.valid ? 'valid' : 'invalid';
};

const pools: Sql[] = [];
const pool = (url: string, timeouts = STARTUP_TIMEOUTS) => {
  const sql = createMigrationPool(url, timeouts);
  pools.push(sql);
  return sql;
};

beforeAll(async () => {
  await admin`SELECT 1`;
});

afterAll(async () => {
  await Promise.all(pools.map((sql) => sql.end({ timeout: 5 })));
  for (const name of databases) await admin.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await admin.end();
});

describe('старт контейнера: schema + seed до listen, data + indexes у фоні', () => {
  it('після schema + seed таблиці й довідники є, індексу рейтингу ще немає; фон його будує', async () => {
    const url = await emptyDatabase();
    const sql = pool(url);

    const startup = await run(sql, migrationsDir(), [...STARTUP_STEPS, 'seed']);
    expect(startup.applied).toEqual(['schema/0001_init.sql', 'seed/0001_catalog.sql']);
    const [levels] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM levels`;
    expect(levels?.n).toBe(5);
    expect(await indexState(sql, 'player_scores_rank_idx')).toBe('missing');

    const lines: object[] = [];
    const logger: Logger = { ...silentLogger, info: (obj) => lines.push(obj) };
    const background = startBackgroundMigrations(url, () => logger);
    await background.done;
    // Індекси рейтингу: завдання 4 + повний ключ і гравці без очок (завдання 5, docs/perf-task5.md)
    for (const index of [
      'player_scores_rank_idx',
      'player_scores_rank_full_idx',
      'players_created_idx',
    ]) {
      expect(await indexState(sql, index)).toBe('valid');
    }
    expect(lines).toContainEqual(
      expect.objectContaining({
        applied: [
          'indexes/0001_player_scores_rank.sql',
          'indexes/0002_player_scores_rank_full.sql',
          'indexes/0003_players_created.sql',
        ],
      }),
    );

    // Повторний старт (рестарт/наступний деплой): нічого не застосовується
    const again = await run(sql, migrationsDir(), [...STARTUP_STEPS, 'seed', ...BACKGROUND_STEPS]);
    expect(again).toEqual({ applied: [], skipped: 5, busy: [] });
  });

  it('збій фонового кроку логується й не кидає (сервіс працює далі)', async () => {
    const url = await emptyDatabase();
    const dir = migrationsFrom({ 'data/0001_bad.sql': 'UPDATE no_such_table SET x = 1;' });
    const errors: object[] = [];
    const logger: Logger = { ...silentLogger, error: (obj) => errors.push(obj) };

    await expect(startBackgroundMigrations(url, () => logger, dir).done).resolves.toBeUndefined();
    expect(errors).toEqual([
      expect.objectContaining({ err: expect.stringContaining('no_such_table') }),
    ]);
  });
});

describe('крок indexes', () => {
  it('CONCURRENTLY поза транзакцією; INVALID-індекс після перерваної побудови перебудовується', async () => {
    const url = await emptyDatabase();
    const sql = pool(url);
    await sql`CREATE TABLE t (x int)`;
    await sql`INSERT INTO t VALUES (1), (1)`;
    // Побудова падає на дублікатах і лишає INVALID-індекс — як після рестарту посеред побудови
    await expect(sql.unsafe('CREATE UNIQUE INDEX CONCURRENTLY t_x_idx ON t (x)')).rejects.toThrow();
    expect(await indexState(sql, 't_x_idx')).toBe('invalid');
    await sql`DELETE FROM t WHERE ctid = (SELECT max(ctid) FROM t)`;

    const dir = migrationsFrom({
      'indexes/0001_t_x.sql': 'CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS t_x_idx ON t (x);',
    });
    const result = await run(sql, dir, ['indexes']);

    // Без прибирання IF NOT EXISTS пропустив би INVALID-індекс, і він лишився б непридатним
    expect(result.applied).toEqual(['indexes/0001_t_x.sql']);
    expect(await indexState(sql, 't_x_idx')).toBe('valid');
  });

  it('lock зайнятий іншим процесом → крок пропускається (busy), файл не застосовано', async () => {
    const url = await emptyDatabase();
    const sql = pool(url);
    await sql`CREATE TABLE t (x int)`;
    const other = pool(url);
    const holder = await other.reserve();
    await holder`SELECT pg_advisory_lock(hashtext('game_leaderboard:migrations:indexes'))`;

    const dir = migrationsFrom({
      'indexes/0001_t_x.sql': 'CREATE INDEX CONCURRENTLY IF NOT EXISTS t_x_idx ON t (x);',
    });
    try {
      expect(await run(sql, dir, ['indexes'])).toEqual({
        applied: [],
        skipped: 0,
        busy: ['indexes'],
      });
      expect(await indexState(sql, 't_x_idx')).toBe('missing');
    } finally {
      holder.release();
    }
  });
});

describe('крок schema', () => {
  it('таблицю тримає інша транзакція → lock_timeout, падіння швидко, а не зависання', async () => {
    const url = await emptyDatabase();
    const setup = pool(url);
    await setup`CREATE TABLE players (id int)`;
    const blocker = await pool(url).reserve();
    await blocker`BEGIN`;
    await blocker`LOCK TABLE players IN ACCESS SHARE MODE`;

    const sql = pool(url, { lockTimeoutMs: 300, statementTimeoutMs: 60_000 });
    const dir = migrationsFrom({ 'schema/0001_add.sql': 'ALTER TABLE players ADD COLUMN x int;' });
    const started = Date.now();
    try {
      await expect(run(sql, dir, ['schema'])).rejects.toMatchObject({ code: '55P03' });
      expect(Date.now() - started).toBeLessThan(5_000);
    } finally {
      await blocker`ROLLBACK`;
      blocker.release();
    }
    // Після звільнення таблиці — успіх (рестарт контейнера)
    expect((await run(sql, dir, ['schema'])).applied).toEqual(['schema/0001_add.sql']);
  });
});
