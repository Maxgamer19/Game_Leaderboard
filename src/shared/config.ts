export type StorageKind = 'memory';

export interface Config {
  readonly host: string;
  readonly port: number;
  readonly logLevel: string;
  readonly storage: StorageKind;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`PORT має бути цілим числом 0–65535, отримано "${env.PORT}"`);
  }
  const storage = env.STORAGE ?? 'memory';
  if (storage !== 'memory') {
    throw new Error(`STORAGE: підтримується лише "memory", отримано "${storage}"`);
  }
  return {
    host: env.HOST ?? '0.0.0.0',
    port,
    logLevel: env.LOG_LEVEL ?? 'info',
    storage,
  };
}
