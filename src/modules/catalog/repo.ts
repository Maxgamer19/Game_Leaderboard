/** Доступ до довідників `monsters`, `levels` (лише читання). */
export interface CatalogRepo {
  monsterPoints(monsterId: number): Promise<number | null>;
  levelPoints(levelId: number): Promise<number | null>;
}
