import type { FastifyPluginAsync } from 'fastify';
import type { VersionInfo } from '../config.ts';

export interface HealthOptions {
  readonly version: VersionInfo;
}

/**
 * `/health` — неглибокий (Render ганяє його кожні кілька секунд); готовність забезпечує
 * порядок старту: порт слухається лише після `schema` + `seed` (spec §5).
 * `/version` — SHA коміту, з якого зібрано образ: CD чекає на нього після деплою.
 */
export const healthRoutes: FastifyPluginAsync<HealthOptions> = async (app, { version }) => {
  app.get('/health', async () => ({ status: 'ok' }));
  app.get('/version', async () => version);
};
