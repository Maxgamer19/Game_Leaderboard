-- `npm run profile`: EXPLAIN (ANALYZE, BUFFERS) гарячих запитів рейтингу на даних замірів.
-- Тексти — дослівно з src/modules/leaderboard/repo.pg.ts (параметри підставлено).
-- Гравець для «мого місця» — посередині рейтингу (load050001: не в топі, має очки).
\set ON_ERROR_STOP on
SELECT id AS me FROM players WHERE nickname = 'load050001' \gset

\echo '=== leaderboard.top(10) ==='
EXPLAIN (ANALYZE, BUFFERS)
SELECT p.id AS player_id, p.nickname, coalesce(s.total_score, 0) AS total_score
FROM players p
LEFT JOIN player_scores s ON s.player_id = p.id
ORDER BY coalesce(s.total_score, 0) DESC,
         coalesce(s.last_scored_at, p.created_at) ASC,
         p.id ASC
LIMIT 10;

\echo '=== leaderboard.rankOf(load050001) ==='
EXPLAIN (ANALYZE, BUFFERS)
WITH ranked AS (
  SELECT p.id,
         coalesce(s.total_score, 0) AS total,
         coalesce(s.last_scored_at, p.created_at) AS ts
  FROM players p
  LEFT JOIN player_scores s ON s.player_id = p.id
),
me AS (SELECT * FROM ranked WHERE id = :'me')
SELECT me.total AS total_score,
       (SELECT count(*) FROM ranked r
        WHERE r.total > me.total
           OR (r.total = me.total AND (r.ts, r.id) < (me.ts, me.id))) AS above
FROM me;
