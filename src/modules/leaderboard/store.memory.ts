import type { RankingStore } from '@game-leaderboard/ranking';
import { createMemoryRankingStore, type RankedPlayer } from '@game-leaderboard/ranking/memory';
import type { MemoryStore } from '../../shared/memory/store.ts';

/** Прототип без БД: бібліотека отримує гравців функцією-джерелом (DI), не знаючи про MemoryStore. */
export function memoryRankingStore(store: MemoryStore): RankingStore {
  return createMemoryRankingStore(function* (): Iterable<RankedPlayer> {
    for (const player of store.players.values()) {
      const score = store.playerScores.get(player.id);
      yield {
        playerId: player.id,
        nickname: player.nickname,
        totalScore: score?.totalScore ?? 0,
        lastScoredAt: score?.lastScoredAt ?? null,
        createdAt: player.createdAt,
      };
    }
  });
}
