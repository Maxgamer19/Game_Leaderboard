import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, newApiKey, newEventId } from './harness.ts';

/**
 * Сценарії spec §4 через HTTP. Той самий набір запускається на статиці
 * (`memory.test.ts`) і на PostgreSQL (`postgres.test.ts`) — spec §5.
 * Тести послідовні й спираються на стан попередніх.
 */
export function defineScenarios(start: () => Promise<Harness>): void {
  let h: Harness;

  beforeAll(async () => {
    h = await start();
  });

  afterAll(async () => {
    await h.close();
  });

  interface CallOptions {
    readonly body?: unknown;
    readonly apiKey?: string;
    readonly headers?: Record<string, string>;
  }

  async function call(method: string, path: string, options: CallOptions = {}) {
    const headers: Record<string, string> = { ...options.headers };
    if (options.body !== undefined) headers['content-type'] = 'application/json';
    if (options.apiKey !== undefined) headers.authorization = `Bearer ${options.apiKey}`;
    const response = await fetch(`${h.baseUrl}${path}`, {
      method,
      headers,
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    });
    const text = await response.text();
    return {
      status: response.status,
      requestId: response.headers.get('x-request-id'),
      // biome-ignore lint/suspicious/noExplicitAny: тіло відповіді перевіряється expect-ами
      body: (text === '' ? null : JSON.parse(text)) as any,
    };
  }

  async function register(nickname: string, apiKey = newApiKey()) {
    const response = await call('POST', '/players', { body: { nickname, apiKey } });
    expect(response.status).toBe(201);
    return { apiKey, playerId: response.body.playerId as string };
  }

  const kill = (apiKey: string, monsterId: number, eventId = newEventId()) =>
    call('POST', '/events', { apiKey, body: { eventId, type: 'monster_killed', monsterId } });

  const escapeLevel = (apiKey: string, levelId: number, eventId = newEventId()) =>
    call('POST', '/events', { apiKey, body: { eventId, type: 'level_escaped', levelId } });

  describe('business-process ID', () => {
    it('X-Request-Id гри повертається у відповіді', async () => {
      const response = await call('GET', '/health', { headers: { 'x-request-id': 'game-req-1' } });
      expect(response.requestId).toBe('game-req-1');
    });

    it('без заголовка (або з некоректним) генерується UUIDv7', async () => {
      const uuidV7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
      expect((await call('GET', '/health')).requestId).toMatch(uuidV7);
      const bad = await call('GET', '/health', { headers: { 'x-request-id': 'bad id!' } });
      expect(bad.requestId).toMatch(uuidV7);
    });
  });

  describe('POST /players', () => {
    const apiKey = newApiKey();
    let playerId = '';

    it('реєстрація → 201 {playerId, nickname}', async () => {
      const response = await call('POST', '/players', { body: { nickname: 'Wanderer', apiKey } });
      expect(response.status).toBe(201);
      expect(response.body).toEqual({ playerId: expect.any(String), nickname: 'Wanderer' });
      playerId = response.body.playerId;
    });

    it('повтор з тим самим ніком і ключем → 200, той самий playerId', async () => {
      const response = await call('POST', '/players', { body: { nickname: 'Wanderer', apiKey } });
      expect(response.status).toBe(200);
      expect(response.body.playerId).toBe(playerId);
    });

    it('той самий нік в іншому регістрі з іншим ключем → 409 NICKNAME_TAKEN', async () => {
      const response = await call('POST', '/players', {
        body: { nickname: 'wANDERER', apiKey: newApiKey() },
      });
      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe('NICKNAME_TAKEN');
    });

    it('ключ уже в іншого ніка → 409 API_KEY_TAKEN', async () => {
      const response = await call('POST', '/players', { body: { nickname: 'Other1', apiKey } });
      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe('API_KEY_TAKEN');
    });

    it('кирилиця й цифри дозволені', async () => {
      await register('Мандрівник7');
    });

    it.each([['ab'], ['a'.repeat(21)], ['with space'], ['emoji😀'], ['under_score']])(
      'нік "%s" → 400 INVALID_NICKNAME',
      async (nickname) => {
        const response = await call('POST', '/players', {
          body: { nickname, apiKey: newApiKey() },
        });
        expect(response.status).toBe(400);
        expect(response.body.error.code).toBe('INVALID_NICKNAME');
      },
    );

    it('ключ не 43 символи base64url → 400 INVALID_API_KEY', async () => {
      const response = await call('POST', '/players', { body: { nickname: 'Short', apiKey: 'x' } });
      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('INVALID_API_KEY');
    });

    it('зайве поле або не той тип → 400', async () => {
      const extra = await call('POST', '/players', {
        body: { nickname: 'Extra', apiKey: newApiKey(), admin: true },
      });
      expect(extra.status).toBe(400);
      const wrongType = await call('POST', '/players', { body: { nickname: 123, apiKey: 'x' } });
      expect(wrongType.status).toBe(400);
    });
  });

  describe('POST /events', () => {
    let apiKey = '';

    beforeAll(async () => {
      ({ apiKey } = await register('Hunter'));
    });

    it('без ключа → 401; невідомий ключ → 401 (навіть з невалідним тілом)', async () => {
      const body = { eventId: newEventId(), type: 'monster_killed', monsterId: 0 };
      expect((await call('POST', '/events', { body })).status).toBe(401);
      expect((await call('POST', '/events', { body, apiKey: newApiKey() })).status).toBe(401);
      expect((await call('POST', '/events', { body: {} })).status).toBe(401);
    });

    it('вбивство entity0 → 201 {points: 3, totalScore: 3}', async () => {
      const response = await kill(apiKey, 0);
      expect(response.status).toBe(201);
      expect(response.body).toEqual({ points: 3, totalScore: 3 });
    });

    it('втеча з level 2 → 201 {points: 30, totalScore: 33}', async () => {
      const response = await escapeLevel(apiKey, 2);
      expect(response.status).toBe(201);
      expect(response.body).toEqual({ points: 30, totalScore: 33 });
    });

    it('повтор eventId з тим самим тілом → 200, очки не нараховуються вдруге', async () => {
      const eventId = newEventId();
      expect((await kill(apiKey, 4, eventId)).body).toEqual({ points: 10, totalScore: 43 });
      const replay = await kill(apiKey, 4, eventId);
      expect(replay.status).toBe(200);
      expect(replay.body).toEqual({ points: 10, totalScore: 43 });
    });

    it('той самий eventId з іншим тілом → 409 EVENT_CONFLICT', async () => {
      const eventId = newEventId();
      await kill(apiKey, 1, eventId);
      const response = await kill(apiKey, 2, eventId);
      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe('EVENT_CONFLICT');
    });

    it('той самий eventId у різних гравців — незалежні події', async () => {
      const other = await register('Hunter2');
      const eventId = newEventId();
      expect((await kill(apiKey, 0, eventId)).status).toBe(201);
      expect((await kill(other.apiKey, 0, eventId)).status).toBe(201);
    });

    it('повторна втеча з того самого рівня нараховується знову', async () => {
      const before = (await escapeLevel(apiKey, 0)).body.totalScore as number;
      const after = await escapeLevel(apiKey, 0);
      expect(after.status).toBe(201);
      expect(after.body.totalScore).toBe(before + 10);
    });

    it.each([
      ['monster_killed', 'monsterId', 999],
      ['level_escaped', 'levelId', -1],
    ])('невідомий %s (%s=%i) → 422 UNKNOWN_TARGET', async (type, field, id) => {
      const response = await call('POST', '/events', {
        apiKey,
        body: { eventId: newEventId(), type, [field]: id },
      });
      expect(response.status).toBe(422);
      expect(response.body.error.code).toBe('UNKNOWN_TARGET');
    });

    it.each([
      ['monsterId для level_escaped', { type: 'level_escaped', monsterId: 1 }],
      ['обидва id', { type: 'monster_killed', monsterId: 1, levelId: 1 }],
      ['id рядком', { type: 'monster_killed', monsterId: '1' }],
      ['дробовий id', { type: 'monster_killed', monsterId: 1.5 }],
      ['невідомий type', { type: 'jumped', levelId: 1 }],
    ])('невалідне тіло (%s) → 400', async (_name, action) => {
      const response = await call('POST', '/events', {
        apiKey,
        body: { eventId: newEventId(), ...action },
      });
      expect(response.status).toBe(400);
    });

    it('eventId не UUID → 400', async () => {
      const response = await call('POST', '/events', {
        apiKey,
        body: { eventId: 'not-a-uuid', type: 'monster_killed', monsterId: 0 },
      });
      expect(response.status).toBe(400);
    });

    it('10 паралельних однакових запитів → очки нараховано рівно раз', async () => {
      const racer = await register('Racer');
      const eventId = newEventId();
      const responses = await Promise.all(
        Array.from({ length: 10 }, () => kill(racer.apiKey, 3, eventId)),
      );
      expect(responses.filter((r) => r.status === 201)).toHaveLength(1);
      expect(responses.filter((r) => r.status === 200)).toHaveLength(9);
      for (const response of responses) expect(response.body).toEqual({ points: 7, totalScore: 7 });
    });
  });

  describe('GET /leaderboard', () => {
    const players: { apiKey: string; nickname: string }[] = [];

    beforeAll(async () => {
      // 12 гравців з очками 3 × i, щоб частина опинилася поза топ-10
      for (let i = 1; i <= 12; i += 1) {
        const nickname = `Board${String(i).padStart(2, '0')}`;
        const { apiKey } = await register(nickname);
        for (let k = 0; k < i; k += 1) await kill(apiKey, 0);
        players.push({ apiKey, nickname });
      }
    });

    it('публічний: без ключа → top з 10 записів, me = null, порядок за очками', async () => {
      const response = await call('GET', '/leaderboard');
      expect(response.status).toBe(200);
      expect(response.body.me).toBeNull();
      const top = response.body.top as { rank: number; totalScore: number }[];
      expect(top.map((entry) => entry.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
      const scores = top.map((entry) => entry.totalScore);
      expect(scores).toEqual([...scores].sort((a, b) => b - a));
    });

    it('гравець у топі з ключем → me = null', async () => {
      const leader = await register('Leader');
      await escapeLevel(leader.apiKey, 3);
      await escapeLevel(leader.apiKey, 3);
      const response = await call('GET', '/leaderboard', { apiKey: leader.apiKey });
      expect(response.body.top[0]).toEqual({ rank: 1, nickname: 'Leader', totalScore: 100 });
      expect(response.body.me).toBeNull();
    });

    it('гравець поза топом з ключем → me = {rank, totalScore}', async () => {
      const weakest = players[0];
      if (weakest === undefined) throw new Error('немає гравців');
      const response = await call('GET', '/leaderboard', { apiKey: weakest.apiKey });
      expect(response.body.me).toEqual({ rank: expect.any(Number), totalScore: 3 });
      expect(response.body.me.rank).toBeGreaterThan(10);
    });

    it('рівні очки: вище той, хто набрав раніше', async () => {
      const early = await register('TieEarly');
      const late = await register('TieLate');
      // 3 очки — обидва поза топ-10, тож `me` заповнений
      await kill(early.apiKey, 0);
      await kill(late.apiKey, 0);
      const earlyRank = (await call('GET', '/leaderboard', { apiKey: early.apiKey })).body.me.rank;
      const lateRank = (await call('GET', '/leaderboard', { apiKey: late.apiKey })).body.me.rank;
      expect(lateRank).toBe(earlyRank + 1);
    });

    it('гравці з 0 очок — у кінці за порядком реєстрації', async () => {
      const zeroA = await register('ZeroA');
      const zeroB = await register('ZeroB');
      const a = (await call('GET', '/leaderboard', { apiKey: zeroA.apiKey })).body.me;
      const b = (await call('GET', '/leaderboard', { apiKey: zeroB.apiKey })).body.me;
      expect(a.totalScore).toBe(0);
      expect(b.rank).toBe(a.rank + 1);
    });

    it('невалідний ключ → 401', async () => {
      expect((await call('GET', '/leaderboard', { apiKey: newApiKey() })).status).toBe(401);
      expect((await call('GET', '/leaderboard', { apiKey: 'garbage' })).status).toBe(401);
    });
  });

  describe('логи', () => {
    it('кожен рядок логу запиту містить bpId; один запит знаходиться за своїм ID', async () => {
      const { apiKey } = await register('Logger');
      await call('POST', '/events', {
        apiKey,
        headers: { 'x-request-id': 'trace-events-1' },
        body: { eventId: newEventId(), type: 'monster_killed', monsterId: 2 },
      });
      const requestLines = h.logs.filter(
        (line) => !String(line.msg).startsWith('Server listening'),
      );
      expect(requestLines.filter((line) => line.bpId === undefined)).toEqual([]);

      const trace = h.logs.filter((line) => line.bpId === 'trace-events-1').map((line) => line.msg);
      expect(trace).toEqual(
        expect.arrayContaining(['incoming request', 'points awarded', 'request completed']),
      );
      if (h.storage === 'postgres') {
        const commands = h.logs
          .filter((line) => line.bpId === 'trace-events-1' && line.msg === 'sql')
          .map((line) => line.command);
        // auth, очки з довідника, транзакція: BEGIN, INSERT події, upsert агрегату, COMMIT
        expect(commands).toEqual(['SELECT', 'SELECT', 'BEGIN', 'INSERT', 'INSERT', 'COMMIT']);
      }
    });

    it('GET /leaderboard з ключем поза топом — 3 SQL: auth, топ, місце (без N+1)', async () => {
      const { apiKey } = await register('NoNPlusOne');
      const response = await call('GET', '/leaderboard', {
        apiKey,
        headers: { 'x-request-id': 'trace-board-1' },
      });
      expect(response.body.me).not.toBeNull();
      const sql = h.logs.filter((line) => line.bpId === 'trace-board-1' && line.msg === 'sql');
      expect(sql).toHaveLength(h.storage === 'postgres' ? 3 : 0);
    });
  });
}
