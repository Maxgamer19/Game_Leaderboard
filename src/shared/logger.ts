/**
 * Мінімальний контракт логера, сумісний з pino/Fastify.
 * Власний тип, щоб доменний код не залежав від HTTP-фреймворку (spec §2).
 */
export interface Logger {
  info(obj: object, msg?: string): void;
  warn(obj: object, msg?: string): void;
  error(obj: object, msg?: string): void;
  debug(obj: object, msg?: string): void;
}

export const silentLogger: Logger = {
  info: () => {},
  warn: () => {},
  error: () => {},
  debug: () => {},
};
