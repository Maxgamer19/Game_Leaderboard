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

/** JSON-рядки в stdout для CLI (міграції) — той самий формат, що й у pino. */
export function jsonLogger(bindings: Readonly<Record<string, unknown>>): Logger {
  const write = (level: number) => (obj: object, msg?: string) => {
    process.stdout.write(
      `${JSON.stringify({ level, time: Date.now(), ...bindings, ...obj, msg })}\n`,
    );
  };
  return { debug: write(20), info: write(30), warn: write(40), error: write(50) };
}
