import { AsyncLocalStorage } from 'node:async_hooks';
import type { Sql } from 'postgres';
import { unauthorized } from './errors.ts';
import { type Logger, silentLogger } from './logger.ts';

/** Гравець-ініціатор запиту (встановлює auth-хук). */
export interface Actor {
  readonly id: string;
  readonly nickname: string;
}

/** Контекст бізнес-процесу (HTTP-запиту, старту, міграції): adr/0008. */
export interface RequestContext {
  /** Business-process ID: `X-Request-Id` запиту або новий UUIDv7. */
  readonly bpId: string;
  /** Логер, уже прив'язаний до `bpId`. */
  readonly log: Logger;
  /** Ініціалізований пул БД; `null` для статичного прототипу. */
  readonly sql: Sql | null;
  player: Actor | null;
}

const storage = new AsyncLocalStorage<RequestContext>();
let rootLogger: Logger = silentLogger;

/** Логер поза будь-яким бізнес-процесом — без `bpId`. */
export function setRootLogger(logger: Logger): void {
  rootLogger = logger;
}

export function runInContext<T>(context: RequestContext, fn: () => T): T {
  return storage.run(context, fn);
}

export function currentContext(): RequestContext | undefined {
  return storage.getStore();
}

/** Логер поточного бізнес-процесу: кожен рядок містить `bpId`. */
export function log(): Logger {
  return storage.getStore()?.log ?? rootLogger;
}

export function currentPlayer(): Actor | null {
  return storage.getStore()?.player ?? null;
}

/** Доступ лише для автентифікованого гравця (перевіряють сервіси). */
export function requirePlayer(): Actor {
  const player = currentPlayer();
  if (player === null) throw unauthorized();
  return player;
}

export function setCurrentPlayer(player: Actor): void {
  const context = storage.getStore();
  if (context === undefined) throw new Error('setCurrentPlayer поза контекстом запиту');
  context.player = player;
}
