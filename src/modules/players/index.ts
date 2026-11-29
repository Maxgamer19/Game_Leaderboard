/**
 * Публічний API модуля players: реєстрація за ніком, API-ключ, автентифікація.
 * Власник таблиці `players`.
 */

export interface AuthenticatedPlayer {
  readonly id: string;
  readonly nickname: string;
}

export interface PlayerAuth {
  /** Повертає гравця за сирим API-ключем (у БД — лише SHA-256 хеш) або `null`. */
  authenticate(apiKey: string): Promise<AuthenticatedPlayer | null>;
}

export { playersRoutes } from './routes.ts';
