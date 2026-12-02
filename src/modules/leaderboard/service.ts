import { currentPlayer } from '../../shared/context.ts';
import { type LeaderboardService, TOP_SIZE } from './index.ts';
import type { LeaderboardRepo } from './repo.ts';

export function createLeaderboardService(repo: LeaderboardRepo): LeaderboardService {
  return {
    async view() {
      const top = await repo.top(TOP_SIZE);
      const player = currentPlayer();
      const inTop = player !== null && top.some((entry) => entry.playerId === player.id);
      const me = player === null || inTop ? null : await repo.rankOf(player.id);
      return {
        top: top.map(({ rank, nickname, totalScore }) => ({ rank, nickname, totalScore })),
        me,
      };
    },
  };
}
