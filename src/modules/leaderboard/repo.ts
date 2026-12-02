import type { LeaderboardEntry } from './index.ts';

export interface TopEntry extends LeaderboardEntry {
  readonly playerId: string;
}

/**
 * Читання рейтингу. Порядок (spec §4): total_score DESC,
 * coalesce(last_scored_at, created_at) ASC, id ASC — гравці з 0 очок в кінці за реєстрацією.
 */
export interface LeaderboardRepo {
  /** Топ одним запитом разом із ніками (без N+1). */
  top(limit: number): Promise<readonly TopEntry[]>;
  /** Місце й рахунок гравця: 1 + кількість гравців вище. */
  rankOf(playerId: string): Promise<{ readonly rank: number; readonly totalScore: number } | null>;
}
