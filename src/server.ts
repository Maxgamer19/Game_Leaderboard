import { buildApp } from './app.ts';
import { loadConfig } from './shared/config.ts';
import { createMemoryStore } from './shared/memory/store.ts';

const config = loadConfig();
const app = buildApp({
  logLevel: config.logLevel,
  storage: { kind: 'memory', store: createMemoryStore() },
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void app.close();
  });
}

try {
  await app.listen({ host: config.host, port: config.port });
} catch (error) {
  app.log.error({ err: error }, 'failed to start');
  process.exit(1);
}
