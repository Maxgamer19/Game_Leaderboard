import type { MemoryStore } from '../../shared/memory/store.ts';
import type { CatalogRepo } from './repo.ts';

export class MemoryCatalogRepo implements CatalogRepo {
  readonly #store: MemoryStore;

  constructor(store: MemoryStore) {
    this.#store = store;
  }

  async monsterPoints(monsterId: number): Promise<number | null> {
    return this.#store.monsters.get(monsterId)?.points ?? null;
  }

  async levelPoints(levelId: number): Promise<number | null> {
    return this.#store.levels.get(levelId)?.points ?? null;
  }
}
