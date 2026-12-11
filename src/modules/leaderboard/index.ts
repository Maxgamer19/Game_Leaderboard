/**
 * Публічний API модуля leaderboard: публічний топ-10, місце гравця — лише з ключем.
 * Логіка й SQL рейтингу — у бібліотеці `@game-leaderboard/ranking` (завдання 5, adr/0017);
 * модуль лише складає її з ресурсами застосунку (DI). Таблиць не має; лише ЧИТАЄ
 * `player_scores` і `players` (spec §2).
 */
import {
  createRanking,
  DEFAULT_TOP_SIZE,
  type Ranking,
  type RankingEntry,
  type RankingView,
} from '@game-leaderboard/ranking';
import { currentPlayer, log } from '../../shared/context.ts';
import type { Storage } from '../../shared/storage.ts';
import { memoryRankingStore } from './store.memory.ts';
import { pgRankingStore } from './store.pg.ts';

export type LeaderboardEntry = RankingEntry;
export type LeaderboardView = RankingView;

/** Гравець (якщо є) — з контексту запиту. */
export type LeaderboardService = Ranking;

export const TOP_SIZE = DEFAULT_TOP_SIZE;

export function createLeaderboardModule(storage: Storage): LeaderboardService {
  return createRanking({
    store: storage.kind === 'memory' ? memoryRankingStore(storage.store) : pgRankingStore(),
    viewerId: () => currentPlayer()?.id ?? null,
    log,
    topSize: TOP_SIZE,
  });
}
