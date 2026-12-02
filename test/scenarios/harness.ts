import { randomBytes, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import postgres from 'postgres';
import { buildApp } from '../../src/app.ts';
import { loadDatabaseUrl } from '../../src/shared/config.ts';
import { runInContext } from '../../src/shared/context.ts';
import { MIGRATION_STEPS, runSteps } from '../../src/shared/db/migrate.ts';
import { createPool, verifyDatabase } from '../../src/shared/db/pool.ts';
import { silentLogger } from '../../src/shared/logger.ts';
import { createMemoryStore } from '../../src/shared/memory/store.ts';
import type { Storage } from '../../src/shared/storage.ts';

/** Рядки логу, перехоплені під час прогону (перевірка `bpId`). */
export interface LogLine {
  readonly level: number;
  readonly msg?: string;
  readonly bpId?: string;
  readonly [key: string]: unknown;
}

export interface Harness {
  readonly storage: Storage['kind'];
  readonly baseUrl: string;
  readonly logs: LogLine[];
  close(): Promise<void>;
}

async function listen(storage: Storage, onClose: () => Promise<void>): Promise<Harness> {
  const logs: LogLine[] = [];
  const app = buildApp({
    logLevel: 'info',
    storage,
    logStream: { write: (line) => logs.push(JSON.parse(line) as LogLine) },
  });
  const baseUrl = await app.listen({ host: '127.0.0.1', port: 0 });
  return {
    storage: storage.kind,
    baseUrl,
    logs,
    close: async () => {
      await app.close();
      await onClose();
    },
  };
}

/** Статичне джерело даних (прототип). */
export function startMemory(): Promise<Harness> {
  return listen({ kind: 'memory', store: createMemoryStore() }, async () => {});
}

/**
 * PostgreSQL: окрема база на кожен прогін (`leaderboard_test_<random>`) на сервері з
 * `DATABASE_URL` (локально — docker compose, порт 55432), міграції + seed, після — DROP.
 */
export async function startPostgres(): Promise<Harness> {
  const adminUrl = loadDatabaseUrl();
  const name = `leaderboard_test_${randomBytes(4).toString('hex')}`;
  const admin = postgres(adminUrl, { max: 1, onnotice: () => {} });
  await admin.unsafe(`CREATE DATABASE ${name}`);

  const url = new URL(adminUrl);
  url.pathname = `/${name}`;
  const sql = createPool(url.toString());
  const migrations = resolve(import.meta.dirname, '..', '..', 'migrations');
  await runInContext({ bpId: 'test-setup', log: silentLogger, sql, player: null }, async () => {
    await verifyDatabase(sql);
    await runSteps(sql, migrations, [...MIGRATION_STEPS, 'seed']);
  });

  return listen({ kind: 'postgres', sql }, async () => {
    await sql.end({ timeout: 5 });
    await admin.unsafe(`DROP DATABASE ${name}`);
    await admin.end();
  });
}

export const newApiKey = (): string => randomBytes(32).toString('base64url');
export const newEventId = (): string => randomUUID();
