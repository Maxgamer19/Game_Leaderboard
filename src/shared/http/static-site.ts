import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FastifyPluginAsync } from 'fastify';

/**
 * Сторінка топ-10 (spec §4, завдання 5): `public/index.html` (CSS інлайн) і `public/app.js`,
 * який бере дані з `GET /leaderboard`. Без нової залежності (@fastify/static): файлів два,
 * вони читаються один раз на старті й віддаються з пам'яті.
 *
 * Кешування (Lighthouse: cache-insight): HTML — `no-cache` (завжди свіжий, посилається на
 * поточну версію скрипту); `app.js` підключається як `/app.js?v=<sha збірки>`, тож кешується
 * на рік як immutable — новий деплой змінює URL.
 */
const PUBLIC_DIR = join(import.meta.dirname, '..', '..', '..', 'public');
const read = (file: string) => readFileSync(join(PUBLIC_DIR, file), 'utf8');

export interface StaticSiteOptions {
  /** SHA збірки (`/version`) — для URL скрипту. */
  readonly version: string;
}

export const staticSiteRoutes: FastifyPluginAsync<StaticSiteOptions> = async (app, { version }) => {
  const html = read('index.html').replaceAll('%VERSION%', encodeURIComponent(version));
  const script = read('app.js');

  app.get('/', async (_request, reply) =>
    reply.type('text/html; charset=utf-8').header('cache-control', 'no-cache').send(html),
  );
  app.get('/app.js', async (_request, reply) =>
    reply
      .type('text/javascript; charset=utf-8')
      .header('cache-control', 'public, max-age=31536000, immutable')
      .send(script),
  );
};
