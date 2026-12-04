import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { createMemoryStore } from '../../src/shared/memory/store.ts';

/** Smoke: застосунок збирається, слухає порт і відповідає; маршрути модулів зареєстровані. */
describe('smoke', () => {
  const app = buildApp({
    logLevel: 'silent',
    storage: { kind: 'memory', store: createMemoryStore() },
  });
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

  it('GET /version → 200 {sha: "dev"} без зашитої версії', async () => {
    const response = await fetch(`${baseUrl}/version`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ sha: 'dev', builtAt: null });
  });

  it.each([
    ['POST', '/players', 400],
    ['POST', '/events', 401],
    ['GET', '/leaderboard', 200],
  ])('%s %s зареєстровано (→ %i)', async (method, path, status) => {
    const response = await fetch(`${baseUrl}${path}`, { method });

    expect(response.status).toBe(status);
  });
});
