import postgres, { type Sql } from 'postgres';
import { log } from '../context.ts';

/** Явна ініціалізація пулу (spec §4): таймаути, щоб збій БД ставав 503, а не зависанням. */
export function createPool(url: string): Sql {
  return postgres(url, {
    max: 10,
    connect_timeout: 5,
    queue_timeout: 5,
    idle_timeout: 60,
    onnotice: () => {},
    connection: { application_name: 'game-leaderboard', statement_timeout: 5000 },
  });
}

export interface MigrationTimeouts {
  /** Скільки чекати блокування таблиці; 0 — без обмеження. */
  readonly lockTimeoutMs: number;
  /** Ліміт однієї інструкції; 0 — без обмеження. */
  readonly statementTimeoutMs: number;
}

/**
 * `schema`/`seed` до `listen` (spec §5): не вішати таблицю, яку читає стара версія, —
 * чекаємо блокування ≤ 5 с і падаємо (контейнер перезапуститься, трафік на старій версії).
 */
export const STARTUP_TIMEOUTS: MigrationTimeouts = {
  lockTimeoutMs: 5_000,
  statementTimeoutMs: 60_000,
};
/** `data`/`indexes` у фоні: побудова індексу на великій базі — до години, без лімітів. */
export const BACKGROUND_TIMEOUTS: MigrationTimeouts = { lockTimeoutMs: 0, statementTimeoutMs: 0 };

/** Окреме з'єднання для міграцій: свої таймаути замість 5 с пулу запитів. */
export function createMigrationPool(url: string, timeouts: MigrationTimeouts): Sql {
  return postgres(url, {
    max: 1,
    connect_timeout: 10,
    onnotice: () => {},
    connection: {
      application_name: 'game-leaderboard-migrate',
      lock_timeout: timeouts.lockTimeoutMs,
      statement_timeout: timeouts.statementTimeoutMs,
    },
  });
}

/** `SELECT now()` на старті: БД недоступна — падаємо одразу, а не на першому запиті гравця. */
export async function verifyDatabase(sql: Sql): Promise<void> {
  const [row] = await sql<{ now: Date }[]>`SELECT now() AS now`;
  log().info({ dbTime: row?.now }, 'database connection verified');
}
