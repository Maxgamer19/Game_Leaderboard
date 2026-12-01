import type { FastifyPluginAsync } from 'fastify';
import { NotImplementedError } from '../../shared/errors.ts';

export const leaderboardRoutes: FastifyPluginAsync = async (app) => {
  // spec §4.3 — публічний; реалізація в завданні 2
  app.get('/leaderboard', async () => {
    throw new NotImplementedError('leaderboard.view');
  });
};
