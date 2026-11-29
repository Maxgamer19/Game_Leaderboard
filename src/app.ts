import Fastify, { type FastifyInstance } from 'fastify';
import { leaderboardRoutes } from './modules/leaderboard/index.ts';
import { playersRoutes } from './modules/players/index.ts';
import { scoresRoutes } from './modules/scores/index.ts';
import type { Config } from './shared/config.ts';
import { registerErrorHandler } from './shared/http/error-handler.ts';
import { healthRoutes } from './shared/http/health.ts';

/** Точка складання (composition root): лише тут модулі з'єднуються між собою. */
export function buildApp(config: Pick<Config, 'logLevel'>): FastifyInstance {
  const app = Fastify({ logger: { level: config.logLevel } });

  registerErrorHandler(app);
  app.register(healthRoutes);
  app.register(playersRoutes);
  app.register(scoresRoutes);
  app.register(leaderboardRoutes);

  return app;
}
