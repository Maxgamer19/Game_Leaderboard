/**
 * `@game-leaderboard/ranking/pg` — реалізація порту `RankingStore` на PostgreSQL (postgres.js).
 *
 * Пул і ретраї не створюються тут, а приходять від застосунку (DI): так SQL виконується
 * в контексті запиту застосунку й потрапляє в його лог з bpId, а політика ретраїв — одна на всіх.
 * Лише читає `players` і `player_scores`; нічого не пише.
 *
 * Чому так (docs/perf-task5.md §1): старий запит сортував `players LEFT JOIN player_scores`
 * за виразом `coalesce(...)` — Seq Scan + Sort усіх гравців на кожен запит. Тепер:
 * - топ — з `player_scores` по індексу `player_scores_rank_full_idx`
 *   `(total_score DESC, last_scored_at, player_id)`: читається рівно `limit` рядків;
 *   гравці з 0 очок (рядка в `player_scores` немає) — другим запитом, лише якщо топ неповний;
 * - місце — лише `count` по діапазонах індексів (Index Only Scan), без JOIN усієї таблиці:
 *   з очками — вище за очками + нічия по `player_scores_rank_full_idx`; з 0 очок — усі, хто має очки,
 *   + раніше зареєстровані без очок = `players.id < me` − `player_scores.player_id < me` (обидва PK).
 * Інваріанти схеми (spec §3), на які це спирається: рядок `player_scores` з'являється з першою
 * подією, а очки події > 0, тож там завжди `total_score ≥ 1`; `id` — монотонний UUIDv7, тож порядок
 * `id` = порядок реєстрації (гравці з 0 очок упорядковуються за `id`).
 */
import type { Sql } from 'postgres';
import type { PlayerRank, RankingStore, StoredTopEntry } from './index.ts';

export interface PgRankingDeps {
  /** Ініціалізований пул застосунку (з контексту запиту). */
  readonly sql: () => Sql;
  /** Політика ретраїв застосунку; за замовчуванням — без повторів. */
  readonly retry?: <T>(operation: string, fn: () => Promise<T>) => Promise<T>;
}

interface TopRow {
  readonly player_id: string;
  readonly nickname: string;
  /** bigint → рядок у postgres.js */
  readonly total_score: string;
}

const once = <T>(_operation: string, fn: () => Promise<T>): Promise<T> => fn();

export function createPgRankingStore(deps: PgRankingDeps): RankingStore {
  const retry = deps.retry ?? once;

  return {
    top(limit) {
      return retry('ranking.top', async () => {
        const sql = deps.sql();
        const scored = await sql<TopRow[]>`
          SELECT s.player_id, p.nickname, s.total_score
          FROM player_scores s
          JOIN players p ON p.id = s.player_id
          ORDER BY s.total_score DESC, s.last_scored_at ASC, s.player_id ASC
          LIMIT ${limit}`;
        const zero =
          scored.length < limit
            ? await sql<TopRow[]>`
                SELECT p.id AS player_id, p.nickname, 0 AS total_score
                FROM players p
                WHERE NOT EXISTS (SELECT 1 FROM player_scores s WHERE s.player_id = p.id)
                ORDER BY p.id ASC
                LIMIT ${limit - scored.length}`
            : [];
        return [...scored, ...zero].map(
          (row, index): StoredTopEntry => ({
            rank: index + 1,
            playerId: row.player_id,
            nickname: row.nickname,
            totalScore: Number(row.total_score),
          }),
        );
      });
    },

    rankOf(playerId) {
      return retry('ranking.rankOf', async () => {
        // CASE обчислює лише потрібну гілку (підзапити — SubPlan, виконуються ліниво)
        const [row] = await deps.sql()<{ total_score: string; above: string }[]>`
          WITH me AS (
            SELECT p.id, s.total_score, s.last_scored_at
            FROM players p
            LEFT JOIN player_scores s ON s.player_id = p.id
            WHERE p.id = ${playerId}
          )
          SELECT coalesce(me.total_score, 0) AS total_score,
                 CASE WHEN me.total_score IS NOT NULL THEN
                   (SELECT count(*) FROM player_scores o WHERE o.total_score > me.total_score)
                   + (SELECT count(*) FROM player_scores o
                      WHERE o.total_score = me.total_score
                        AND (o.last_scored_at, o.player_id) < (me.last_scored_at, me.id))
                 ELSE
                   (SELECT count(*) FROM player_scores)
                   + (SELECT count(*) FROM players o WHERE o.id < me.id)
                   - (SELECT count(*) FROM player_scores o WHERE o.player_id < me.id)
                 END AS above
          FROM me`;
        return row === undefined
          ? null
          : ({
              rank: Number(row.above) + 1,
              totalScore: Number(row.total_score),
            } satisfies PlayerRank);
      });
    },
  };
}
