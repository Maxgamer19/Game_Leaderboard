import type { FastifyPluginAsync, preValidationAsyncHookHandler } from 'fastify';
import type { LeaderboardService } from './index.ts';

/** spec §4: GET /leaderboard — публічний, ключ необов'язковий. */
export const leaderboardRoutes: FastifyPluginAsync<{
  leaderboard: LeaderboardService;
  optionalAuth: preValidationAsyncHookHandler;
}> = async (app, { leaderboard, optionalAuth }) => {
  app.get('/leaderboard', { preValidation: optionalAuth }, async () => leaderboard.view());
};
