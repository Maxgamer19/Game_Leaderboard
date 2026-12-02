import type { ScoredAction } from '../catalog/index.ts';

export interface NewScoreEvent {
  readonly id: string;
  readonly playerId: string;
  readonly eventId: string;
  readonly action: ScoredAction;
  readonly points: number;
}

export interface StoredScoreEvent {
  readonly action: ScoredAction;
  readonly points: number;
}

export type RecordOutcome =
  | { readonly inserted: true; readonly totalScore: number }
  | { readonly inserted: false; readonly existing: StoredScoreEvent; readonly totalScore: number };

/** Доступ до `score_events` і `player_scores`. */
export interface ScoresRepo {
  /**
   * Атомарно (одна транзакція): вставити подію, якщо (playerId, eventId) ще немає,
   * і додати очки до агрегату; інакше повернути збережену подію й поточний рахунок.
   */
  recordEvent(event: NewScoreEvent): Promise<RecordOutcome>;
}
