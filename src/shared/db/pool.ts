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

/** `SELECT now()` на старті: БД недоступна — падаємо одразу, а не на першому запиті гравця. */
export async function verifyDatabase(sql: Sql): Promise<void> {
  const [row] = await sql<{ now: Date }[]>`SELECT now() AS now`;
  log().info({ dbTime: row?.now }, 'database connection verified');
}
