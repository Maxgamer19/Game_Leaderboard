import type { AuthenticatedPlayer } from './index.ts';

export interface NewPlayer {
  readonly id: string;
  readonly nickname: string;
  readonly nicknameNorm: string;
  readonly apiKeyHash: string;
}

export interface StoredPlayer {
  readonly id: string;
  readonly nickname: string;
  readonly apiKeyHash: string;
}

/** Доступ до таблиці `players`. */
export interface PlayersRepo {
  /** Вставка; `false`, якщо нік або хеш ключа вже зайняті (ON CONFLICT DO NOTHING). */
  insert(player: NewPlayer): Promise<boolean>;
  findByNicknameNorm(nicknameNorm: string): Promise<StoredPlayer | null>;
  findByApiKeyHash(apiKeyHash: string): Promise<AuthenticatedPlayer | null>;
}
