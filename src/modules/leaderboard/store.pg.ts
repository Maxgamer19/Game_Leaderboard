import type { RankingStore } from '@game-leaderboard/ranking';
import { createPgRankingStore } from '@game-leaderboard/ranking/pg';
import { db, withRetry } from '../../shared/db/index.ts';

/**
 * Реалізація сховища рейтингу з бібліотеки (adr/0017) + ресурси застосунку через DI:
 * пул з контексту запиту (SQL логується з bpId) і спільна політика ретраїв.
 */
export const pgRankingStore = (): RankingStore =>
  createPgRankingStore({ sql: db, retry: withRetry });
