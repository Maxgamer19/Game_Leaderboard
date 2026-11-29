import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';

/** Smoke: застосунок збирається, слухає порт і відповідає; маршрути модулів зареєстровані. */
describe('smoke', () => {
  const app = buildApp({ logLevel: 'silent' });
  let baseUrl = '';

  beforeAll(async () => {
    baseUrl = await app.listen({ host: '127.0.0.1', port: 0 });
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /health → 200 {status: "ok"}', async () => {
    const response = await fetch(`${baseUrl}/health`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
  });

  it.each([
    ['POST', '/players'],
    ['POST', '/events'],
    ['GET', '/leaderboard'],
  ])('%s %s зареєстровано й відповідає 501 через глобальний обробник', async (method, path) => {
    const response = await fetch(`${baseUrl}${path}`, { method });

    expect(response.status).toBe(501);
    expect(await response.json()).toMatchObject({ error: { code: 'NOT_IMPLEMENTED' } });
  });
});
