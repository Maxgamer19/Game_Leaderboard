/**
 * `@game-leaderboard/ranking/memory` — реалізація порту `RankingStore` у пам'яті
 * (прототип без БД і тести). Дані дає застосунок функцією-джерелом (DI): бібліотека
 * не знає, як застосунок зберігає гравців.
 */
import type { PlayerRank, RankingStore, StoredTopEntry } from './index.ts';

/** Гравець так, як його бачить рейтинг; `lastScoredAt = null` — ще без очок. */
export interface RankedPlayer {
  /** Монотонний UUIDv7: порядок id = порядок реєстрації. */
  readonly playerId: string;
  readonly nickname: string;
  readonly totalScore: number;
  readonly lastScoredAt: Date | null;
}

/**
 * Порядок порту `RankingStore`: з очками — очки DESC, хто раніше набрав, id;
 * без очок — у кінці за id (порядком реєстрації).
 */
export function compareRanked(a: RankedPlayer, b: RankedPlayer): number {
  if (a.lastScoredAt !== null && b.lastScoredAt !== null) {
    if (a.totalScore !== b.totalScore) return b.totalScore - a.totalScore;
    const byTime = a.lastScoredAt.getTime() - b.lastScoredAt.getTime();
    if (byTime !== 0) return byTime;
  } else if (a.lastScoredAt !== b.lastScoredAt) {
    return a.lastScoredAt !== null ? -1 : 1;
  }
  if (a.playerId === b.playerId) return 0;
  return a.playerId < b.playerId ? -1 : 1;
}

export function createMemoryRankingStore(source: () => Iterable<RankedPlayer>): RankingStore {
  const ranked = () => [...source()].sort(compareRanked);

  return {
    async top(limit) {
      return ranked()
        .slice(0, limit)
        .map(
          (row, index): StoredTopEntry => ({
            rank: index + 1,
            playerId: row.playerId,
            nickname: row.nickname,
            totalScore: row.totalScore,
          }),
        );
    },

    async rankOf(playerId) {
      const all = ranked();
      const index = all.findIndex((row) => row.playerId === playerId);
      const row = all[index];
      return row === undefined
        ? null
        : ({ rank: index + 1, totalScore: row.totalScore } satisfies PlayerRank);
    },
  };
}
