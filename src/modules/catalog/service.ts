import type { Catalog, ScoredAction } from './index.ts';
import type { CatalogRepo } from './repo.ts';

export function createCatalog(repo: CatalogRepo): Catalog {
  return {
    pointsFor(action: ScoredAction) {
      return action.type === 'monster_killed'
        ? repo.monsterPoints(action.monsterId)
        : repo.levelPoints(action.levelId);
    },
  };
}
