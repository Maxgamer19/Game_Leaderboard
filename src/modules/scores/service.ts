import { log, requirePlayer } from '../../shared/context.ts';
import { conflict, unprocessable } from '../../shared/errors.ts';
import { uuidv7 } from '../../shared/uuid.ts';
import type { Catalog, ScoredAction } from '../catalog/index.ts';
import type { RecordActionCommand, ScoresService } from './index.ts';
import type { ScoresRepo } from './repo.ts';

const sameAction = (a: ScoredAction, b: ScoredAction): boolean =>
  a.type === 'monster_killed'
    ? b.type === 'monster_killed' && a.monsterId === b.monsterId
    : b.type === 'level_escaped' && a.levelId === b.levelId;

export function createScoresService(repo: ScoresRepo, catalog: Catalog): ScoresService {
  return {
    async recordAction({ eventId, action }: RecordActionCommand) {
      const player = requirePlayer();
      const points = await catalog.pointsFor(action);
      if (points === null) {
        throw unprocessable('UNKNOWN_TARGET', 'Невідомий монстр або рівень');
      }

      const outcome = await repo.recordEvent({
        id: uuidv7(),
        playerId: player.id,
        eventId,
        action,
        points,
      });

      if (outcome.inserted) {
        log().info({ eventId, points, totalScore: outcome.totalScore }, 'points awarded');
        return { points, totalScore: outcome.totalScore, created: true };
      }
      if (!sameAction(outcome.existing.action, action)) {
        throw conflict('EVENT_CONFLICT', `eventId ${eventId} уже використано з іншим тілом`);
      }
      log().info({ eventId }, 'event replayed, no points awarded');
      return { points: outcome.existing.points, totalScore: outcome.totalScore, created: false };
    },
  };
}
