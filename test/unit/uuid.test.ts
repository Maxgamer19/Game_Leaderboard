import { describe, expect, it } from 'vitest';
import { uuidv7 } from '../../src/shared/uuid.ts';

/**
 * spec §3: UUIDv7 монотонний у процесі (RFC 9562 §6.2). Нічия за часом (дві реєстрації в одну мс)
 * розв'язується за `id` — тож порядок `id` має дорівнювати порядку створення (аудит 3, №3).
 */

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const msOf = (id: string) => Number.parseInt(id.replaceAll('-', '').slice(0, 12), 16);

describe('uuidv7', () => {
  it('формат: версія 7, варіант RFC 9562', () => {
    for (let i = 0; i < 100; i += 1) expect(uuidv7()).toMatch(UUID_V7);
  });

  it('у межах однієї мс id строго зростають у порядку створення', () => {
    const now = Date.now() + 60_000;
    const ids = Array.from({ length: 1000 }, () => uuidv7(now));

    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual(ids);
    ids.forEach((id) => {
      expect(id).toMatch(UUID_V7);
    });
  });

  it('нова мс — id більший за всі попередні; час у перших 48 бітах', () => {
    const now = Date.now() + 120_000;
    const before = uuidv7(now);
    const after = uuidv7(now + 1);

    expect(after > before).toBe(true);
    expect(msOf(after)).toBe(now + 1);
  });

  it('годинник пішов назад — id не зменшуються', () => {
    const now = Date.now() + 180_000;
    const first = uuidv7(now);
    const second = uuidv7(now - 5_000);

    expect(second > first).toBe(true);
  });

  it('переповнення лічильника в одній мс (> 4096 id) — порядок зберігається', () => {
    const now = Date.now() + 240_000;
    const ids = Array.from({ length: 10_000 }, () => uuidv7(now));

    expect([...ids].sort()).toEqual(ids);
  });
});
