/**
 * Публічний API модуля leaderboard: публічний топ-10, місце гравця — лише з ключем.
 * Таблиць не має; лише ЧИТАЄ `player_scores` і `players` (spec §2).
 */
import type { Storage } from '../../shared/storage.ts';
import { MemoryLeaderboardRepo } from './repo.memory.ts';
import { PgLeaderboardRepo } from './repo.pg.ts';
import { createLeaderboardService } from './service.ts';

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

export interface LeaderboardService {
  /** Гравець (якщо є) — з контексту запиту. */
  view(): Promise<LeaderboardView>;
}

export const TOP_SIZE = 10;

export function createLeaderboardModule(storage: Storage): LeaderboardService {
  return createLeaderboardService(
    storage.kind === 'memory' ? new MemoryLeaderboardRepo(storage.store) : new PgLeaderboardRepo(),
  );
}
