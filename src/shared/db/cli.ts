/**
 * CLI міграцій: `node src/shared/db/cli.ts migrate|seed`.
 * Окремий бізнес-процес зі своїм bpId — кожен рядок логу, включно з SQL, містить його.
 */
import { resolve } from 'node:path';
import { loadDatabaseUrl } from '../config.ts';
import { runInContext } from '../context.ts';
import { jsonLogger } from '../logger.ts';
import { uuidv7 } from '../uuid.ts';
import { MIGRATION_STEPS, runSteps, type Step } from './migrate.ts';
import { createPool } from './pool.ts';
import { enableQueryLogging } from './query-log.ts';

const COMMANDS: Readonly<Record<string, readonly Step[]>> = {
  migrate: MIGRATION_STEPS,
  seed: ['seed'],
};

const command = process.argv[2] ?? '';
const steps = COMMANDS[command];
if (steps === undefined) {
  console.error('Використання: cli.ts migrate|seed');
  process.exit(2);
}

const bpId = `${command}-${uuidv7()}`;
const logger = jsonLogger({ bpId });
const sql = createPool(loadDatabaseUrl());
enableQueryLogging();

const dir = resolve(import.meta.dirname, '..', '..', '..', 'migrations');
await runInContext({ bpId, log: logger, sql, player: null }, async () => {
  const result = await runSteps(sql, dir, steps).finally(() => sql.end({ timeout: 5 }));
  logger.info({ steps, applied: result.applied, skipped: result.skipped }, `${command} done`);
}).catch((error: unknown) => {
  logger.error(
    { err: error instanceof Error ? error.message : String(error) },
    `${command} failed`,
  );
  process.exitCode = 1;
});
