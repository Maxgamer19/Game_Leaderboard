import Fastify, { type FastifyInstance } from 'fastify';
import { leaderboardRoutes } from './modules/leaderboard/http.ts';
import { playersRoutes } from './modules/players/http.ts';
import { scoresRoutes } from './modules/scores/http.ts';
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
