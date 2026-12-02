/** Доступ до БД — лише для `*.pg.ts` і `src/shared/` (spec §2, check:boundaries). */

export type { ISql, Sql } from 'postgres';
export { db } from './access.ts';
export { withRetry } from './retry.ts';
