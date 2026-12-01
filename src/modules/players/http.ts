import type { FastifyPluginAsync } from 'fastify';
import { NotImplementedError } from '../../shared/errors.ts';

export const playersRoutes: FastifyPluginAsync = async (app) => {
  // spec §4.1 — реалізація в завданні 2
  app.post('/players', async () => {
    throw new NotImplementedError('players.register');
  });
};
