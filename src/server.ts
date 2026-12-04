import { buildApp } from './app.ts';
import { loadConfig } from './shared/config.ts';
import { runInContext } from './shared/context.ts';
import { type BackgroundMigrations, startBackgroundMigrations } from './shared/db/background.ts';
import { createPool, verifyDatabase } from './shared/db/pool.ts';
import { createMemoryStore } from './shared/memory/store.ts';
import type { Storage } from './shared/storage.ts';
import { uuidv7 } from './shared/uuid.ts';

const config = loadConfig();
const storage: Storage =
  config.storage === 'postgres'
    ? { kind: 'postgres', sql: createPool(config.databaseUrl) }
    : { kind: 'memory', store: createMemoryStore() };
const app = buildApp({ logLevel: config.logLevel, storage, version: config.version });
let background: BackgroundMigrations | null = null;

/** Зупинка — окремий бізнес-процес зі своїм bpId. */
function shutdown(): Promise<void> {
  const bpId = `shutdown-${uuidv7()}`;
  const context = { bpId, log: app.log.child({ bpId }), sql: null, player: null };
  return runInContext(context, async () => {
    await app.close();
    await background?.stop();
    if (storage.kind === 'postgres') await storage.sql.end({ timeout: 5 });
  });
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void shutdown();
  });
}

// Старт — окремий бізнес-процес зі своїм bpId (у т. ч. для SQL перевірки БД)
const bpId = `startup-${uuidv7()}`;
const sql = storage.kind === 'postgres' ? storage.sql : null;
await runInContext({ bpId, log: app.log.child({ bpId }), sql, player: null }, async () => {
  if (sql !== null) await verifyDatabase(sql);
  await app.listen({ host: config.host, port: config.port });
})
  .then(() => {
    // data → indexes після listen (spec §5): трафік уже йде, довгий індекс не тримає health check
    if (storage.kind === 'postgres' && config.backgroundMigrations) {
      background = startBackgroundMigrations(config.databaseUrl, (id) =>
        app.log.child({ bpId: id }),
      );
    }
  })
  .catch(async (error: unknown) => {
    app.log.error({ bpId, err: error }, 'failed to start');
    await shutdown().catch(() => {});
    process.exit(1);
  });
