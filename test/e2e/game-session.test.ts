import { randomBytes, randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';

/**
 * E2E (spec §5): сервіс — контейнер з образу `Dockerfile` (міграції + seed на старті) поруч із
 * PostgreSQL; тест — «гра» ззовні, лише HTTP на `E2E_BASE_URL`, без імпортів з `src/`.
 * Ніки з випадковим суфіксом: прогін не залежить від стану бази.
 */

const BASE_URL = process.env.E2E_BASE_URL;
const suffix = randomBytes(3).toString('hex');

interface Response {
  readonly status: number;
  readonly requestId: string | null;
  // biome-ignore lint/suspicious/noExplicitAny: тіло відповіді перевіряється expect-ами
  readonly body: any;
}

async function call(
  method: string,
  path: string,
  options: { body?: unknown; apiKey?: string; requestId?: string } = {},
): Promise<Response> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  if (options.apiKey !== undefined) headers.authorization = `Bearer ${options.apiKey}`;
  if (options.requestId !== undefined) headers['x-request-id'] = options.requestId;
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
  const text = await response.text();
  return {
    status: response.status,
    requestId: response.headers.get('x-request-id'),
    body: text === '' ? null : JSON.parse(text),
  };
}

const newKey = () => randomBytes(32).toString('base64url');

describe('E2E: ігрова сесія через HTTP до контейнера сервісу', () => {
  const hero = { nickname: `Hero${suffix}`, apiKey: newKey() };
  const rookie = { nickname: `Rookie${suffix}`, apiKey: newKey() };

  beforeAll(() => {
    if (BASE_URL === undefined) throw new Error('E2E_BASE_URL не задано (запускайте `npm test`)');
  });

  it('сервіс піднявся з БД: /health → 200', async () => {
    const response = await call('GET', '/health');
    expect(response.status).toBe(200);
  });

  it('/version → SHA, зашитий в образ під час збірки (spec §5)', async () => {
    const response = await call('GET', '/version');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      sha: process.env.E2E_EXPECTED_SHA ?? 'dev',
      builtAt: expect.any(String),
    });
  });

  it('GET / у контейнері: public/ є в образі, скрипт — з SHA збірки (завдання 5)', async () => {
    const response = await fetch(`${BASE_URL}/`);
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(html).toContain(`/app.js?v=${process.env.E2E_EXPECTED_SHA ?? 'dev'}`);
    const script = await fetch(`${BASE_URL}/app.js?v=${process.env.E2E_EXPECTED_SHA ?? 'dev'}`);
    expect(script.status).toBe(200);
  });

  it('реєстрація двох гравців; повтор того самого запиту → 200 з тим самим playerId', async () => {
    const first = await call('POST', '/players', { body: hero });
    expect(first.status).toBe(201);
    expect(first.body).toEqual({ playerId: expect.any(String), nickname: hero.nickname });

    const replay = await call('POST', '/players', { body: hero });
    expect(replay.status).toBe(200);
    expect(replay.body.playerId).toBe(first.body.playerId);

    expect((await call('POST', '/players', { body: rookie })).status).toBe(201);
  });

  it('події: очки з seed (міграції й seed застосовано на старті контейнера), повтор не нараховує', async () => {
    const eventId = randomUUID();
    const kill = { eventId, type: 'monster_killed', monsterId: 4 };

    const first = await call('POST', '/events', { apiKey: hero.apiKey, body: kill });
    expect(first.status).toBe(201);
    expect(first.body).toEqual({ points: 10, totalScore: 10 });

    const replay = await call('POST', '/events', { apiKey: hero.apiKey, body: kill });
    expect(replay.status).toBe(200);
    expect(replay.body).toEqual({ points: 10, totalScore: 10 });

    const escapeLevel = { eventId: randomUUID(), type: 'level_escaped', levelId: 3 };
    const second = await call('POST', '/events', { apiKey: hero.apiKey, body: escapeLevel });
    expect(second.body).toEqual({ points: 50, totalScore: 60 });
  });

  it('той самий eventId з іншим типом дії → 409 EVENT_CONFLICT', async () => {
    const eventId = randomUUID();
    await call('POST', '/events', {
      apiKey: rookie.apiKey,
      body: { eventId, type: 'monster_killed', monsterId: 1 },
    });
    const conflict = await call('POST', '/events', {
      apiKey: rookie.apiKey,
      body: { eventId, type: 'level_escaped', levelId: 1 },
    });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('EVENT_CONFLICT');
  });

  it('leaderboard: Hero вище за Rookie; з ключем у топі → me = null', async () => {
    const response = await call('GET', '/leaderboard', { apiKey: rookie.apiKey });
    expect(response.status).toBe(200);

    const nicknames = response.body.top.map((entry: { nickname: string }) => entry.nickname);
    expect(nicknames.indexOf(hero.nickname)).toBeGreaterThanOrEqual(0);
    expect(nicknames.indexOf(hero.nickname)).toBeLessThan(nicknames.indexOf(rookie.nickname));
    expect(response.body.me).toBeNull();
  });

  it('без ключа на POST /events → 401; X-Request-Id гри повертається', async () => {
    const requestId = `e2e-${suffix}`;
    const response = await call('POST', '/events', {
      requestId,
      body: { eventId: randomUUID(), type: 'monster_killed', monsterId: 0 },
    });
    expect(response.status).toBe(401);
    expect(response.requestId).toBe(requestId);
  });
});
