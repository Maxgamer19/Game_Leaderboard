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

  it('GET / → сторінка топ-10: lang, viewport, скрипт з версією збірки, HTML не кешується', async () => {
    const response = await fetch(`${baseUrl}/`);
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(response.headers.get('cache-control')).toBe('no-cache');
    expect(html).toContain('<html lang="uk">');
    expect(html).toContain('name="viewport"');
    expect(html).toContain('<script src="/app.js?v=dev" defer></script>');
    expect(html).not.toContain('%VERSION%');
    // Місце під 10 рядків зарезервоване в розмітці (без зсуву верстки після fetch)
    expect(html.match(/<tr><td><\/td><td><\/td><td><\/td><\/tr>/g)).toHaveLength(10);
  });

  it('GET /app.js → JS, кешується як immutable (URL змінюється з версією)', async () => {
    const response = await fetch(`${baseUrl}/app.js?v=dev`);

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
    expect(response.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(await response.text()).toContain("fetch('/leaderboard'");
  });
});
