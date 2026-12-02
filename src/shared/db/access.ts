import type { Sql } from 'postgres';
import { currentContext } from '../context.ts';

/** Ініціалізований пул з контексту бізнес-процесу (adr/0008) — без протягування параметрів. */
export function db(): Sql {
  const sql = currentContext()?.sql;
  if (sql === null || sql === undefined) {
    throw new Error('БД недоступна в цьому контексті (STORAGE=memory або виклик поза запитом)');
  }
  return sql;
}
