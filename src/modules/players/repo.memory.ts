import type { MemoryStore } from '../../shared/memory/store.ts';
import type { AuthenticatedPlayer } from './index.ts';
import type { NewPlayer, PlayersRepo, StoredPlayer } from './repo.ts';

/** Прототип на статичних даних (spec §5): та сама поведінка, що й `repo.pg.ts`. */
export class MemoryPlayersRepo implements PlayersRepo {
  readonly #store: MemoryStore;

  constructor(store: MemoryStore) {
    this.#store = store;
  }

  async insert(player: NewPlayer): Promise<boolean> {
    for (const row of this.#store.players.values()) {
      if (row.nicknameNorm === player.nicknameNorm || row.apiKeyHash === player.apiKeyHash) {
        return false;
      }
    }
    this.#store.players.set(player.id, { ...player, createdAt: new Date() });
    return true;
  }

  async findByNicknameNorm(nicknameNorm: string): Promise<StoredPlayer | null> {
    for (const row of this.#store.players.values()) {
      if (row.nicknameNorm === nicknameNorm) {
        return { id: row.id, nickname: row.nickname, apiKeyHash: row.apiKeyHash };
      }
    }
    return null;
  }

  async findByApiKeyHash(apiKeyHash: string): Promise<AuthenticatedPlayer | null> {
    for (const row of this.#store.players.values()) {
      if (row.apiKeyHash === apiKeyHash) return { id: row.id, nickname: row.nickname };
    }
    return null;
  }
}
