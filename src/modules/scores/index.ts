/**
 * Публічний API модуля scores: прийом дії, нарахування очок, ідемпотентність за eventId.
 * Власник таблиць `score_events`, `player_scores`. Залежить від catalog і players (auth).
 */
import type { Storage } from '../../shared/storage.ts';
import type { Catalog, ScoredAction } from '../catalog/index.ts';
import { MemoryScoresRepo } from './repo.memory.ts';
import { PgScoresRepo } from './repo.pg.ts';
import { createScoresService } from './service.ts';

export interface RecordActionCommand {
  readonly eventId: string;
  readonly action: ScoredAction;
}

export interface RecordActionResult {
  readonly points: number;
  readonly totalScore: number;
  /** `false`, якщо eventId уже оброблено (повтор запиту). */
  readonly created: boolean;
}

export interface ScoresService {
  /** Дія поточного гравця з контексту запиту. */
  recordAction(command: RecordActionCommand): Promise<RecordActionResult>;
}

export function createScoresModule(storage: Storage, deps: { catalog: Catalog }): ScoresService {
  return createScoresService(
    storage.kind === 'memory' ? new MemoryScoresRepo(storage.store) : new PgScoresRepo(),
    deps.catalog,
  );
}
