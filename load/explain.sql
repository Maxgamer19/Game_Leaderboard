-- `npm run profile`: EXPLAIN (ANALYZE, BUFFERS) гарячих запитів рейтингу на даних замірів.
-- Тексти — дослівно з packages/ranking/src/pg.ts (параметри підставлено).
-- «Моє місце» — для гравця посередині рейтингу (load050001, має очки) і для гравця з 0 очок
-- (load050000: кожен 10-й гравець у seed без очок).
\set ON_ERROR_STOP on
SELECT id AS me FROM players WHERE nickname = 'load050001' \gset
SELECT id AS zero FROM players WHERE nickname = 'load050000' \gset

\echo '=== ranking.top(10) — гравці з очками ==='
EXPLAIN (ANALYZE, BUFFERS)
SELECT s.player_id, p.nickname, s.total_score
FROM player_scores s
JOIN players p ON p.id = s.player_id
ORDER BY s.total_score DESC, s.last_scored_at ASC, s.player_id ASC
LIMIT 10;

\echo '=== ranking.top — добір гравців з 0 очок (виконується, лише якщо топ неповний; тут — LIMIT 10 для оцінки) ==='
EXPLAIN (ANALYZE, BUFFERS)
SELECT p.id AS player_id, p.nickname, 0 AS total_score
FROM players p
WHERE NOT EXISTS (SELECT 1 FROM player_scores s WHERE s.player_id = p.id)
ORDER BY p.created_at ASC, p.id ASC
LIMIT 10;

\echo '=== ranking.rankOf(load050001) — з очками ==='
PREPARE rank_of(uuid) AS
WITH me AS (
  SELECT p.id, p.created_at, s.total_score, s.last_scored_at
  FROM players p
  LEFT JOIN player_scores s ON s.player_id = p.id
  WHERE p.id = $1
)
SELECT coalesce(me.total_score, 0) AS total_score,
       CASE WHEN me.total_score IS NOT NULL THEN
         (SELECT count(*) FROM player_scores o WHERE o.total_score > me.total_score)
         + (SELECT count(*) FROM player_scores o
            WHERE o.total_score = me.total_score
              AND (o.last_scored_at, o.player_id) < (me.last_scored_at, me.id))
       ELSE
         (SELECT count(*) FROM player_scores)
         + (SELECT count(*) FROM players o
            WHERE (o.created_at, o.id) < (me.created_at, me.id)
              AND NOT EXISTS (SELECT 1 FROM player_scores s WHERE s.player_id = o.id))
       END AS above
FROM me;
EXPLAIN (ANALYZE, BUFFERS) EXECUTE rank_of(:'me');

\echo '=== ranking.rankOf(load050000) — 0 очок ==='
EXPLAIN (ANALYZE, BUFFERS) EXECUTE rank_of(:'zero');
