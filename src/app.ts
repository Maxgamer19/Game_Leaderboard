import Fastify, { type FastifyInstance, LogController } from 'fastify';
import { createCatalogModule } from './modules/catalog/index.ts';
import { leaderboardRoutes } from './modules/leaderboard/http.ts';
import { createLeaderboardModule } from './modules/leaderboard/index.ts';
import { playersRoutes } from './modules/players/http.ts';
import { createPlayersModule } from './modules/players/index.ts';
import { scoresRoutes } from './modules/scores/http.ts';
import { createScoresModule } from './modules/scores/index.ts';
import { setRootLogger } from './shared/context.ts';
import { enableQueryLogging } from './shared/db/query-log.ts';
import { bearerAuth } from './shared/http/auth.ts';
import { registerErrorHandler } from './shared/http/error-handler.ts';
import { healthRoutes } from './shared/http/health.ts';
import { registerRequestContext, requestIdFrom } from './shared/http/request-context.ts';
import type { Storage } from './shared/storage.ts';

export interface AppOptions {
  readonly logLevel: string;
  readonly storage: Storage;
  /** Куди писати логи (тести перехоплюють рядки); за замовчуванням stdout. */
  readonly logStream?: { write(line: string): void };
}

/** Точка складання (composition root): лише тут модулі з'єднуються між собою. */
export function buildApp({ logLevel, storage, logStream }: AppOptions): FastifyInstance {
  const app = Fastify({
    logger: logStream === undefined ? { level: logLevel } : { level: logLevel, stream: logStream },
    genReqId: requestIdFrom,
    logController: new LogController({ requestIdLogLabel: 'bpId' }),
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false } },
  });
  setRootLogger(app.log);
  if (storage.kind === 'postgres') enableQueryLogging();

  const players = createPlayersModule(storage);
  const catalog = createCatalogModule(storage);
  const scores = createScoresModule(storage, { catalog });
  const leaderboard = createLeaderboardModule(storage);

  registerRequestContext(app, storage.kind === 'postgres' ? storage.sql : null);
  registerErrorHandler(app);
  app.register(healthRoutes);
  app.register(playersRoutes, { players });
  app.register(scoresRoutes, {
    scores,
    requireAuth: bearerAuth(players.authenticate, { required: true }),
  });
  app.register(leaderboardRoutes, {
    leaderboard,
    optionalAuth: bearerAuth(players.authenticate, { required: false }),
  });

  return app;
}
