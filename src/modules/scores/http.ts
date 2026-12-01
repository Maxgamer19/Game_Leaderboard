import type { FastifyPluginAsync } from 'fastify';
import { NotImplementedError } from '../../shared/errors.ts';

export const scoresRoutes: FastifyPluginAsync = async (app) => {
  // spec §4.2 — реалізація в завданні 2
  app.post('/events', async () => {
    throw new NotImplementedError('scores.recordAction');
  });
};
