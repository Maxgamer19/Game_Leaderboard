import { runInContext } from '../context.ts';
import type { Logger } from '../logger.ts';
import { uuidv7 } from '../uuid.ts';
import { BACKGROUND_STEPS, migrationsDir, runSteps } from './migrate.ts';
import { BACKGROUND_TIMEOUTS, createMigrationPool } from './pool.ts';

export interface BackgroundMigrations {
  /** Завершується завжди (успіх або залогована помилка) — не валить сервіс. */
  readonly done: Promise<void>;
  /** Зупинка разом із сервісом: перервана побудова індексу доробиться на наступному старті. */
  stop(): Promise<void>;
}

/**
 * `data` → `indexes` після `listen` (spec §5, adr/0013) — окремий бізнес-процес зі своїм
 * `bpId` і своїм з'єднанням без `statement_timeout`. Трафік уже йде: сервіс працює і без
 * нового індексу (повільніше), тож довга побудова не тримає health check.
 */
export function startBackgroundMigrations(
  databaseUrl: string,
  loggerFor: (bpId: string) => Logger,
  dir: string = migrationsDir(),
): BackgroundMigrations {
  const bpId = `migrate-bg-${uuidv7()}`;
  const logger = loggerFor(bpId);
  const sql = createMigrationPool(databaseUrl, BACKGROUND_TIMEOUTS);
  const done = runInContext({ bpId, log: logger, sql, player: null }, async () => {
    try {
      const result = await runSteps(sql, dir, BACKGROUND_STEPS);
      logger.info({ steps: BACKGROUND_STEPS, ...result }, 'background migrations done');
    } catch (error) {
      logger.error(
        { err: error instanceof Error ? error.message : String(error) },
        'background migrations failed',
      );
    } finally {
      await sql.end({ timeout: 5 }).catch(() => {});
    }
  });
  return {
    done,
    stop: async () => {
      await sql.end({ timeout: 5 }).catch(() => {});
      await done;
    },
  };
}
