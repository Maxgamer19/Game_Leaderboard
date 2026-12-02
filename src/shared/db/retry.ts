import { setTimeout as sleep } from 'node:timers/promises';
import { log } from '../context.ts';
import { AppError } from '../errors.ts';

const ATTEMPTS = 3;

/** SQLSTATE тимчасових збоїв: серіалізація, deadlock, перезапуск/перевантаження сервера. */
const TRANSIENT_SQLSTATE = new Set(['40001', '40P01', '57P01', '57P02', '57P03', '53300']);
/** Збої з'єднання (postgres.js і Node.js). */
const TRANSIENT_CONNECTION = new Set([
  'CONNECTION_CLOSED',
  'CONNECTION_DESTROYED',
  'CONNECT_TIMEOUT',
  'QUEUE_TIMEOUT',
  'ECONNREFUSED',
  'ECONNRESET',
  'EPIPE',
  'ETIMEDOUT',
  'EHOSTUNREACH',
  'ENOTFOUND',
  'EAI_AGAIN',
]);
/** statement_timeout / query_timeout: повтор лише подвоїть навантаження → одразу 503. */
const TIMEOUT = new Set(['57014', 'QUERY_TIMEOUT']);

type Failure = 'transient' | 'timeout' | 'fatal';

function errorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const code = 'code' in error ? error.code : undefined;
  if (typeof code === 'string') return code;
  // AggregateError (кілька адрес хоста) — код першої причини
  if (error instanceof AggregateError) return errorCode(error.errors[0]);
  return undefined;
}

function classify(code: string | undefined): Failure {
  if (code === undefined) return 'fatal';
  if (TIMEOUT.has(code)) return 'timeout';
  if (TRANSIENT_SQLSTATE.has(code) || TRANSIENT_CONNECTION.has(code) || code.startsWith('08')) {
    return 'transient';
  }
  return 'fatal';
}

/**
 * Операція БД з повторами на тимчасових збоях (spec §4): до 3 спроб з експоненційною паузою,
 * далі `503 DB_UNAVAILABLE`. Безпечно лише для ідемпотентних операцій (eventId, хеш ключа, читання).
 * Решта помилок прокидається без змін у глобальний обробник.
 */
export async function withRetry<T>(operation: string, fn: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      const code = errorCode(error);
      const failure = classify(code);
      if (failure === 'fatal') throw error;
      if (failure === 'timeout' || attempt >= ATTEMPTS) {
        log().warn({ operation, attempt, code }, 'db unavailable');
        throw new AppError(503, 'DB_UNAVAILABLE', 'База даних тимчасово недоступна');
      }
      log().warn({ operation, attempt, code }, 'db transient error, retrying');
      await sleep(100 * 2 ** (attempt - 1));
    }
  }
}
