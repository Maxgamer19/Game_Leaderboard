/**
 * Публічний API модуля leaderboard: публічний топ-10, місце гравця — лише з ключем.
 * Таблиць не має; лише ЧИТАЄ `player_scores` і `players` (spec §2).
 */

export interface LeaderboardEntry {
  readonly rank: number;
  readonly nickname: string;
  readonly totalScore: number;
}

export interface LeaderboardView {
  readonly top: readonly LeaderboardEntry[];
  /** Місце гравця, якщо запит із валідним ключем і гравця немає в топ-10. */
  readonly me: { readonly rank: number; readonly totalScore: number } | null;
}

export { leaderboardRoutes } from './routes.ts';
