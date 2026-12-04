export type StorageKind = 'memory' | 'postgres';

export interface Config {
  readonly host: string;
  readonly port: number;
  readonly logLevel: string;
  readonly storage: StorageKind;
  readonly databaseUrl: string;
  /** `data` → `indexes` у фоні після `listen` (spec §5); `BACKGROUND_MIGRATIONS=off` — вимкнути. */
  readonly backgroundMigrations: boolean;
  readonly version: VersionInfo;
}

/** Зашивається в образ під час збірки (`--build-arg GIT_SHA=…`), віддає `GET /version`. */
export interface VersionInfo {
  readonly sha: string;
  readonly builtAt: string | null;
}

export function loadVersion(env: NodeJS.ProcessEnv = process.env): VersionInfo {
  return { sha: env.GIT_SHA || 'dev', builtAt: env.BUILT_AT || null };
}

/** Локальна БД з docker-compose.yml (spec §5); на стейджі/проді задається `DATABASE_URL`. */
const LOCAL_DATABASE_URL = 'postgres://leaderboard:leaderboard@localhost:55432/leaderboard_task2';

export function loadDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  return env.DATABASE_URL ?? LOCAL_DATABASE_URL;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`PORT має бути цілим числом 0–65535, отримано "${env.PORT}"`);
  }
  const storage = env.STORAGE ?? 'postgres';
  if (storage !== 'memory' && storage !== 'postgres') {
    throw new Error(`STORAGE: "memory" або "postgres", отримано "${storage}"`);
  }
  return {
    host: env.HOST ?? '0.0.0.0',
    port,
    logLevel: env.LOG_LEVEL ?? 'info',
    storage,
    databaseUrl: loadDatabaseUrl(env),
    backgroundMigrations: env.BACKGROUND_MIGRATIONS !== 'off',
    version: loadVersion(env),
  };
}
