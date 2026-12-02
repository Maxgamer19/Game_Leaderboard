/**
 * Публічний API модуля catalog: довідники монстрів і рівнів, очки за дію.
 * Власник таблиць `monsters`, `levels` (лише seed). HTTP-маршрутів не має.
 */
import type { Storage } from '../../shared/storage.ts';
import { MemoryCatalogRepo } from './repo.memory.ts';
import { PgCatalogRepo } from './repo.pg.ts';
import { createCatalog } from './service.ts';

export type ScoredAction =
  | { readonly type: 'monster_killed'; readonly monsterId: number }
  | { readonly type: 'level_escaped'; readonly levelId: number };

export type ActionType = ScoredAction['type'];

export interface Catalog {
  /** Очки за дію: монстр 1..10, рівень 10..100; `null`, якщо монстра/рівня немає в довіднику. */
  pointsFor(action: ScoredAction): Promise<number | null>;
}

export function createCatalogModule(storage: Storage): Catalog {
  return createCatalog(
    storage.kind === 'memory' ? new MemoryCatalogRepo(storage.store) : new PgCatalogRepo(),
  );
}
