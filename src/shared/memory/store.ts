/**
 * Статичне джерело даних прототипу (без БД): «таблиці» в пам'яті з тими самими
 * правилами володіння, що й у PostgreSQL (spec §2). Довідники — seed зі spec §3.
 */

export interface MemoryPlayerRow {
  readonly id: string;
  readonly nickname: string;
  readonly nicknameNorm: string;
  readonly apiKeyHash: string;
  readonly createdAt: Date;
}

export interface MemoryCatalogRow {
  readonly id: number;
  readonly name: string;
  readonly points: number;
}

export interface MemoryScoreEventRow {
  readonly id: string;
  readonly playerId: string;
  readonly eventId: string;
  readonly type: 'monster_killed' | 'level_escaped';
  readonly monsterId: number | null;
  readonly levelId: number | null;
  readonly points: number;
  readonly createdAt: Date;
}

export interface MemoryPlayerScoreRow {
  readonly playerId: string;
  readonly totalScore: number;
  readonly lastScoredAt: Date;
}

export interface MemoryStore {
  readonly players: Map<string, MemoryPlayerRow>;
  readonly monsters: ReadonlyMap<number, MemoryCatalogRow>;
  readonly levels: ReadonlyMap<number, MemoryCatalogRow>;
  /** Ключ — `${playerId}:${eventId}` (унікальність як у БД). */
  readonly scoreEvents: Map<string, MemoryScoreEventRow>;
  readonly playerScores: Map<string, MemoryPlayerScoreRow>;
}

const SEED_LEVELS: readonly MemoryCatalogRow[] = [
  { id: 0, name: 'level 0', points: 10 },
  { id: 1, name: 'level 1', points: 10 },
  { id: 2, name: 'level 2', points: 30 },
  { id: 3, name: 'level 3', points: 50 },
  { id: 4, name: 'level 4', points: 20 },
];

const SEED_MONSTERS: readonly MemoryCatalogRow[] = [
  { id: 0, name: 'entity0', points: 3 },
  { id: 1, name: 'entity1', points: 5 },
  { id: 2, name: 'entity2', points: 5 },
  { id: 3, name: 'entity3', points: 7 },
  { id: 4, name: 'entity4', points: 10 },
];

export function createMemoryStore(): MemoryStore {
  return {
    players: new Map(),
    monsters: new Map(SEED_MONSTERS.map((row) => [row.id, row])),
    levels: new Map(SEED_LEVELS.map((row) => [row.id, row])),
    scoreEvents: new Map(),
    playerScores: new Map(),
  };
}
