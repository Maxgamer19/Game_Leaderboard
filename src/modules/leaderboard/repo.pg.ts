import { db, withRetry } from '../../shared/db/index.ts';
import type { LeaderboardRepo, TopEntry } from './repo.ts';

interface TopRow {
  player_id: string;
  nickname: string;
  /** bigint → рядок у postgres.js */
  total_score: string;
}

/**
 * Лише читає `players` і `player_scores` (spec §2). Гравці без рядка в player_scores
 * мають 0 очок і впорядковуються за created_at (coalesce у ключі сортування).
 */
export class PgLeaderboardRepo implements LeaderboardRepo {
  top(limit: number): Promise<readonly TopEntry[]> {
    return withRetry('leaderboard.top', async () => {
      // Один запит разом із ніками — без N+1 (окремий запит за ніком на кожен рядок топу)
      const rows = await db()<TopRow[]>`
        SELECT p.id AS player_id, p.nickname, coalesce(s.total_score, 0) AS total_score
        FROM players p
        LEFT JOIN player_scores s ON s.player_id = p.id
        ORDER BY coalesce(s.total_score, 0) DESC,
                 coalesce(s.last_scored_at, p.created_at) ASC,
                 p.id ASC
        LIMIT ${limit}`;
      return rows.map((row, index) => ({
        rank: index + 1,
        playerId: row.player_id,
        nickname: row.nickname,
        totalScore: Number(row.total_score),
      }));
    });
  }

  rankOf(playerId: string) {
    return withRetry('leaderboard.rankOf', async () => {
      const [row] = await db()<{ total_score: string; above: string }[]>`
        WITH ranked AS (
          SELECT p.id,
                 coalesce(s.total_score, 0) AS total,
                 coalesce(s.last_scored_at, p.created_at) AS ts
          FROM players p
          LEFT JOIN player_scores s ON s.player_id = p.id
        ),
        me AS (SELECT * FROM ranked WHERE id = ${playerId})
        SELECT me.total AS total_score,
               (SELECT count(*) FROM ranked r
                WHERE r.total > me.total
                   OR (r.total = me.total AND (r.ts, r.id) < (me.ts, me.id))) AS above
        FROM me`;
      return row === undefined
        ? null
        : { rank: Number(row.above) + 1, totalScore: Number(row.total_score) };
    });
  }
}
