/**
 * Публічний API модуля scores: прийом дії, нарахування очок, ідемпотентність за eventId.
 * Власник таблиць `score_events`, `player_scores`. Залежить від catalog і players (auth).
 */

import type { ScoredAction } from '../catalog/index.ts';
import type { AuthenticatedPlayer } from '../players/index.ts';

export interface RecordActionCommand {
  readonly player: AuthenticatedPlayer;
  readonly eventId: string;
  readonly action: ScoredAction;
}

export interface RecordActionResult {
  readonly points: number;
  readonly totalScore: number;
  /** `false`, якщо eventId уже оброблено (повтор запиту). */
  readonly created: boolean;
}

export { scoresRoutes } from './routes.ts';
