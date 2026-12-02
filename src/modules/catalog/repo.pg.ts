import { db, withRetry } from '../../shared/db/index.ts';
import type { CatalogRepo } from './repo.ts';

export class PgCatalogRepo implements CatalogRepo {
  monsterPoints(monsterId: number): Promise<number | null> {
    return withRetry('catalog.monsterPoints', async () => {
      const [row] = await db()<{ points: number }[]>`
        SELECT points FROM monsters WHERE id = ${monsterId}`;
      return row?.points ?? null;
    });
  }

  levelPoints(levelId: number): Promise<number | null> {
    return withRetry('catalog.levelPoints', async () => {
      const [row] = await db()<{ points: number }[]>`
        SELECT points FROM levels WHERE id = ${levelId}`;
      return row?.points ?? null;
    });
  }
}
