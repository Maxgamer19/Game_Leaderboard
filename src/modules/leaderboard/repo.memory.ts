import type { MemoryStore } from '../../shared/memory/store.ts';
import type { LeaderboardRepo, TopEntry } from './repo.ts';

interface Ranked {
  readonly playerId: string;
  readonly nickname: string;
  readonly totalScore: number;
  readonly sortTime: number;
}

export class MemoryLeaderboardRepo implements LeaderboardRepo {
  readonly #store: MemoryStore;

  constructor(store: MemoryStore) {
    this.#store = store;
  }

  /** `players LEFT JOIN player_scores` + сортування за spec §4. */
  #ranked(): Ranked[] {
    return [...this.#store.players.values()]
      .map((player) => {
        const score = this.#store.playerScores.get(player.id);
        return {
          playerId: player.id,
          nickname: player.nickname,
          totalScore: score?.totalScore ?? 0,
          sortTime: (score?.lastScoredAt ?? player.createdAt).getTime(),
        };
      })
      .sort(
        (a, b) =>
          b.totalScore - a.totalScore ||
          a.sortTime - b.sortTime ||
          (a.playerId < b.playerId ? -1 : 1),
      );
  }

  async top(limit: number): Promise<readonly TopEntry[]> {
    return this.#ranked()
      .slice(0, limit)
      .map((row, index) => ({
        rank: index + 1,
        playerId: row.playerId,
        nickname: row.nickname,
        totalScore: row.totalScore,
      }));
  }

  async rankOf(playerId: string) {
    const ranked = this.#ranked();
    const index = ranked.findIndex((row) => row.playerId === playerId);
    const row = ranked[index];
    return row === undefined ? null : { rank: index + 1, totalScore: row.totalScore };
  }
}
