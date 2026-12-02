import type { MemoryStore } from '../../shared/memory/store.ts';
import type { ScoredAction } from '../catalog/index.ts';
import type { NewScoreEvent, RecordOutcome, ScoresRepo } from './repo.ts';

/** Синхронне тіло = атомарність без транзакції (однопотоковий JS). */
export class MemoryScoresRepo implements ScoresRepo {
  readonly #store: MemoryStore;

  constructor(store: MemoryStore) {
    this.#store = store;
  }

  async recordEvent(event: NewScoreEvent): Promise<RecordOutcome> {
    const key = `${event.playerId}:${event.eventId}`;
    const existing = this.#store.scoreEvents.get(key);
    if (existing !== undefined) {
      const action: ScoredAction =
        existing.monsterId !== null
          ? { type: 'monster_killed', monsterId: existing.monsterId }
          : { type: 'level_escaped', levelId: existing.levelId as number };
      const total = this.#store.playerScores.get(event.playerId)?.totalScore ?? 0;
      return { inserted: false, existing: { action, points: existing.points }, totalScore: total };
    }

    const now = new Date();
    this.#store.scoreEvents.set(key, {
      id: event.id,
      playerId: event.playerId,
      eventId: event.eventId,
      type: event.action.type,
      monsterId: event.action.type === 'monster_killed' ? event.action.monsterId : null,
      levelId: event.action.type === 'level_escaped' ? event.action.levelId : null,
      points: event.points,
      createdAt: now,
    });
    const previous = this.#store.playerScores.get(event.playerId)?.totalScore ?? 0;
    const totalScore = previous + event.points;
    this.#store.playerScores.set(event.playerId, {
      playerId: event.playerId,
      totalScore,
      lastScoredAt: now,
    });
    return { inserted: true, totalScore };
  }
}
