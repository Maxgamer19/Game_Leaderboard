import { describe, expect, it, vi } from 'vitest';
import { runInContext } from '../../src/shared/context.ts';
import { withRetry } from '../../src/shared/db/retry.ts';
import { AppError } from '../../src/shared/errors.ts';
import type { Logger } from '../../src/shared/logger.ts';

/**
 * Обробка збоїв БД (spec §4): до 3 спроб на тимчасових збоях → `503 DB_UNAVAILABLE`;
 * timeout → одразу 503; решта помилок прокидається без змін. Критична логіка поза unit-модулем,
 * без неї гілки збоїв перевірялися лише ручним демо (`npm run demo:db-failure`).
 */

const withCode = (code: string) => Object.assign(new Error(code), { code });

function run<T>(fn: () => Promise<T>) {
  const warnings: { obj: object; msg: string | undefined }[] = [];
  const log: Logger = {
    info: () => {},
    error: () => {},
    debug: () => {},
    warn: (obj, msg) => warnings.push({ obj, msg }),
  };
  const result = runInContext({ bpId: 'unit', log, sql: null, player: null }, () =>
    withRetry('op', fn),
  );
  return { result, warnings };
}

describe('withRetry', () => {
  it('успіх з першої спроби — без повторів і логів', async () => {
    const fn = vi.fn(async () => 42);
    const { result, warnings } = run(fn);

    expect(await result).toBe(42);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(warnings).toEqual([]);
  });

  it.each(['40001', '40P01', '57P01', '53300', '08006', 'ECONNREFUSED', 'CONNECTION_CLOSED'])(
    'тимчасовий збій %s двічі, потім успіх → результат на 3-й спробі',
    async (code) => {
      const fn = vi
        .fn<() => Promise<string>>()
        .mockRejectedValueOnce(withCode(code))
        .mockRejectedValueOnce(withCode(code))
        .mockResolvedValue('ok');
      const { result, warnings } = run(fn);

      expect(await result).toBe('ok');
      expect(fn).toHaveBeenCalledTimes(3);
      expect(warnings).toEqual([
        { obj: { operation: 'op', attempt: 1, code }, msg: 'db transient error, retrying' },
        { obj: { operation: 'op', attempt: 2, code }, msg: 'db transient error, retrying' },
      ]);
    },
  );

  it('AggregateError (кілька адрес хоста) класифікується за першою причиною', async () => {
    const fn = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new AggregateError([withCode('ECONNREFUSED')]))
      .mockResolvedValue('ok');

    expect(await run(fn).result).toBe('ok');
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('3 тимчасові збої поспіль → 503 DB_UNAVAILABLE, четвертої спроби немає', async () => {
    const fn = vi.fn(async () => {
      throw withCode('ECONNRESET');
    });
    const { result, warnings } = run(fn);

    await expect(result).rejects.toMatchObject({ statusCode: 503, code: 'DB_UNAVAILABLE' });
    expect(fn).toHaveBeenCalledTimes(3);
    expect(warnings.at(-1)).toEqual({
      obj: { operation: 'op', attempt: 3, code: 'ECONNRESET' },
      msg: 'db unavailable',
    });
  });

  it.each(['57014', 'QUERY_TIMEOUT'])('timeout %s → одразу 503 без повторів', async (code) => {
    const fn = vi.fn(async () => {
      throw withCode(code);
    });
    const { result } = run(fn);

    const error = await result.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({ statusCode: 503, code: 'DB_UNAVAILABLE' });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['порушення унікальності 23505', withCode('23505')],
    ['помилка без коду', new Error('boom')],
    ['не-об’єкт', 'boom'],
    ['code не рядок', Object.assign(new Error('x'), { code: 42 })],
    ['AggregateError без кодів', new AggregateError([new Error('x')])],
  ])('%s → прокидається без змін, без повторів', async (_case, thrown) => {
    const fn = vi.fn(async () => {
      throw thrown;
    });
    const { result, warnings } = run(fn);

    await expect(result).rejects.toBe(thrown);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(warnings).toEqual([]);
  });
});
