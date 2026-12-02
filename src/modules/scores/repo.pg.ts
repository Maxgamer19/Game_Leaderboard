import { db, withRetry } from '../../shared/db/index.ts';
import type { ScoredAction } from '../catalog/index.ts';
import type { NewScoreEvent, RecordOutcome, ScoresRepo } from './repo.ts';

interface ExistingEventRow {
  type: ScoredAction['type'];
  monster_id: number | null;
  level_id: number | null;
  points: number;
  /** bigint → рядок у postgres.js */
  total_score: string;
}

function toAction(row: ExistingEventRow): ScoredAction {
  if (row.type === 'monster_killed' && row.monster_id !== null) {
    return { type: 'monster_killed', monsterId: row.monster_id };
  }
  if (row.type === 'level_escaped' && row.level_id !== null) {
    return { type: 'level_escaped', levelId: row.level_id };
  }
  throw new Error(`score_events: порушено CHECK цілі для type=${row.type}`);
}

export class PgScoresRepo implements ScoresRepo {
  /**
   * spec §4: одна транзакція. Паралельний дублікат чекає на унікальному індексі
   * (player_id, event_id) і після коміту першого отримує конфлікт → гілка повтору.
   * Повтор усієї транзакції на збої безпечний завдяки тому ж eventId.
   */
  recordEvent(event: NewScoreEvent): Promise<RecordOutcome> {
    const monsterId = event.action.type === 'monster_killed' ? event.action.monsterId : null;
    const levelId = event.action.type === 'level_escaped' ? event.action.levelId : null;

    return withRetry('scores.recordEvent', () =>
      db().begin(async (tx): Promise<RecordOutcome> => {
        const inserted = await tx`
          INSERT INTO score_events (id, player_id, event_id, type, monster_id, level_id, points)
          VALUES (${event.id}, ${event.playerId}, ${event.eventId}, ${event.action.type},
                  ${monsterId}, ${levelId}, ${event.points})
          ON CONFLICT (player_id, event_id) DO NOTHING
          RETURNING id`;

        if (inserted.length === 1) {
          const [total] = await tx<{ total_score: string }[]>`
            INSERT INTO player_scores (player_id, total_score, last_scored_at)
            VALUES (${event.playerId}, ${event.points}, now())
            ON CONFLICT (player_id) DO UPDATE
              SET total_score = player_scores.total_score + EXCLUDED.total_score,
                  last_scored_at = EXCLUDED.last_scored_at
            RETURNING total_score`;
          return { inserted: true, totalScore: Number(total?.total_score) };
        }

        const [existing] = await tx<ExistingEventRow[]>`
          SELECT e.type, e.monster_id, e.level_id, e.points,
                 coalesce(s.total_score, 0) AS total_score
          FROM score_events e
          LEFT JOIN player_scores s ON s.player_id = e.player_id
          WHERE e.player_id = ${event.playerId} AND e.event_id = ${event.eventId}`;
        if (existing === undefined) throw new Error('score_events: конфлікт без рядка');
        return {
          inserted: false,
          existing: { action: toAction(existing), points: existing.points },
          totalScore: Number(existing.total_score),
        };
      }),
    );
  }
}
