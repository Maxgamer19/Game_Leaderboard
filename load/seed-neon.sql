-- Засів стейджу через Neon Console → SQL Editor (завдання 5): вставити файл ЦІЛКОМ і запустити.
-- Те саме, що load/seed.sql (100 000 гравців, ключі як у k6), але без змінних psql.
-- Основний спосіб лишається `npm run load:seed:staging` (Docker); цей — для машини без Docker.
-- Синхронність із load/seed.sql перевіряє test/unit/seed-neon.test.ts. Ідемпотентно (ON CONFLICT DO NOTHING).

BEGIN;

INSERT INTO players (id, nickname, nickname_norm, api_key_hash, created_at)
SELECT
  -- UUIDv7-подібний id: порядок за created_at, як у застосунку (spec §3)
  (lpad(to_hex((extract(epoch FROM t.created_at) * 1000)::bigint), 12, '0')
     || '7' || substr(md5(i::text), 1, 3) || '8' || substr(md5(i::text), 4, 15))::uuid,
  k.nickname,
  k.nickname,
  encode(sha256(convert_to(k.api_key, 'UTF8')), 'hex'),
  t.created_at
FROM generate_series(1, 100000) AS i
CROSS JOIN LATERAL (
  SELECT
    'load' || lpad(i::text, 6, '0') AS nickname,
    rtrim(translate(encode(sha256(convert_to('load-' || i, 'UTF8')), 'base64'), '+/', '-_'), '=') AS api_key
) AS k
CROSS JOIN LATERAL (
  SELECT timestamptz '2026-11-01 00:00:00+00' + i * interval '10 seconds' AS created_at
) AS t
ON CONFLICT DO NOTHING;

-- Очки: довгий хвіст (більшість — мало очок, одиниці — багато), як у типовому рейтингу
INSERT INTO player_scores (player_id, total_score, last_scored_at)
SELECT id,
       1 + floor(power(random(), 3) * 20000)::bigint,
       created_at + random() * interval '30 days'
FROM players
WHERE nickname LIKE 'load%'
  AND substr(nickname, 5)::int % 10 <> 0
ON CONFLICT DO NOTHING;

COMMIT;

ANALYZE players;
ANALYZE player_scores;

-- Перевірка: очікувано load_players = 100000, load_with_scores = 90000
SELECT
  (SELECT count(*) FROM players WHERE nickname LIKE 'load%') AS load_players,
  (SELECT count(*) FROM player_scores s JOIN players p ON p.id = s.player_id
    WHERE p.nickname LIKE 'load%') AS load_with_scores,
  coalesce(
    (SELECT CASE WHEN i.indisvalid THEN 'valid' ELSE 'INVALID' END
     FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
     WHERE c.relname = 'player_scores_rank_full_idx'),
    'ще немає (з''явиться після деплою task5)') AS rank_index;
