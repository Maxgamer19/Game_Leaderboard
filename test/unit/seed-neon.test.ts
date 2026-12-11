import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * load/seed-neon.sql (для Neon SQL Editor, без psql і Docker) — той самий засів, що load/seed.sql:
 * інакше ключі гравців на стейджі розійдуться з тими, що відтворює k6.
 */
const read = (file: string) => readFileSync(join(import.meta.dirname, '..', '..', file), 'utf8');

describe('load/seed-neon.sql', () => {
  const neon = read('load/seed-neon.sql');
  const psql = read('load/seed.sql');

  it('містить тіло load/seed.sql з :players = 100000', () => {
    const body = psql.slice(psql.indexOf('BEGIN;')).replaceAll(':players', '100000');
    expect(neon).toContain(body);
  });

  it('без змінних і метакоманд psql (вставляється в SQL Editor як є)', () => {
    const code = neon
      .split('\n')
      .filter((line) => !line.trimStart().startsWith('--'))
      .join('\n');
    expect(code).not.toMatch(/(^|[^:]):[a-z_]+/m);
    expect(code).not.toMatch(/^\s*\\/m);
  });

  it('у кінці показує перевірку кількості гравців load*', () => {
    expect(neon.trimEnd()).toMatch(/AS load_players[\s\S]*AS rank_index;$/);
  });
});
