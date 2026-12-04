/**
 * CLI міграцій: `node src/shared/db/cli.ts migrate|schema|seed|background`.
 * Окремий бізнес-процес зі своїм bpId — кожен рядок логу, включно з SQL, містить його.
 *
 * - `schema`, `seed` — старт контейнера до `listen` (spec §5): короткий `lock_timeout`.
 * - `background` — `data` → `indexes` вручну (у контейнері це робить сервер після `listen`).
 * - `migrate` — усі кроки разом, для локальної розробки.
 */
import { loadDatabaseUrl } from '../config.ts';
import { runInContext } from '../context.ts';
import { jsonLogger } from '../logger.ts';
import { uuidv7 } from '../uuid.ts';
import {
  BACKGROUND_STEPS,
  MIGRATION_STEPS,
  migrationsDir,
  runSteps,
  STARTUP_STEPS,
  type Step,
} from './migrate.ts';
import {
  BACKGROUND_TIMEOUTS,
  createMigrationPool,
  type MigrationTimeouts,
  STARTUP_TIMEOUTS,
} from './pool.ts';
import { enableQueryLogging } from './query-log.ts';

const COMMANDS: Readonly<Record<string, readonly [readonly Step[], MigrationTimeouts]>> = {
  migrate: [MIGRATION_STEPS, BACKGROUND_TIMEOUTS],
  schema: [STARTUP_STEPS, STARTUP_TIMEOUTS],
  seed: [['seed'], STARTUP_TIMEOUTS],
  background: [BACKGROUND_STEPS, BACKGROUND_TIMEOUTS],
};

const command = process.argv[2] ?? '';
const entry = COMMANDS[command];
if (entry === undefined) {
  console.error(`Використання: cli.ts ${Object.keys(COMMANDS).join('|')}`);
  process.exit(2);
}
const [steps, timeouts] = entry;

const bpId = `${command}-${uuidv7()}`;
const logger = jsonLogger({ bpId });
const sql = createMigrationPool(loadDatabaseUrl(), timeouts);
enableQueryLogging();

await runInContext({ bpId, log: logger, sql, player: null }, async () => {
  const result = await runSteps(sql, migrationsDir(), steps).finally(() => sql.end({ timeout: 5 }));
  logger.info({ steps, ...result }, `${command} done`);
}).catch((error: unknown) => {
  logger.error(
    { err: error instanceof Error ? error.message : String(error) },
    `${command} failed`,
  );
  process.exitCode = 1;
});
