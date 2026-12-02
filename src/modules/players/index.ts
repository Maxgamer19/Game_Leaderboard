/**
 * Публічний API модуля players: реєстрація за ніком, автентифікація API-ключем.
 * Власник таблиці `players`.
 */
import type { Actor } from '../../shared/context.ts';
import type { Storage } from '../../shared/storage.ts';
import { MemoryPlayersRepo } from './repo.memory.ts';
import { PgPlayersRepo } from './repo.pg.ts';
import { createPlayersService } from './service.ts';

export type AuthenticatedPlayer = Actor;

export interface PlayerAuth {
  /** Повертає гравця за сирим API-ключем (у БД — лише SHA-256 хеш) або `null`. */
  authenticate(apiKey: string): Promise<AuthenticatedPlayer | null>;
}

export interface RegisterCommand {
  readonly nickname: string;
  /** Генерує гра: 32 випадкові байти, base64url (43 символи) — adr/0010. */
  readonly apiKey: string;
}

export interface RegisterResult {
  readonly playerId: string;
  readonly nickname: string;
  /** `false` — повтор реєстрації тим самим ніком і ключем. */
  readonly created: boolean;
}

export interface PlayersService extends PlayerAuth {
  register(command: RegisterCommand): Promise<RegisterResult>;
}

export function createPlayersModule(storage: Storage): PlayersService {
  return createPlayersService(
    storage.kind === 'memory' ? new MemoryPlayersRepo(storage.store) : new PgPlayersRepo(),
  );
}
