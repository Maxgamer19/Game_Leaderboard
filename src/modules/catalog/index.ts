/**
 * Публічний API модуля catalog: довідники монстрів і рівнів, очки за дію.
 * Власник таблиць `monsters`, `levels` (лише seed). HTTP-маршрутів не має.
 */

export type ScoredAction =
  | { readonly type: 'monster_killed'; readonly monsterId: number }
  | { readonly type: 'level_escaped'; readonly levelId: number };

export type ActionType = ScoredAction['type'];

export interface Catalog {
  /** Очки за дію: монстр 1..10, рівень 10..100; `null`, якщо монстра/рівня немає в довіднику. */
  pointsFor(action: ScoredAction): Promise<number | null>;
}
