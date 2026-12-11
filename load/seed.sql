-- Дані для замірів (spec §5): 100 000 гравців, 90% з очками, 10% без (0 очок — у кінці рейтингу).
-- Ключ гравця i (детермінований, k6 відтворює його сам): base64url(sha256('load-' || i)) без '=',
-- 43 символи, як у справжньої гри; у БД — sha256(ключ) у hex (adr/0010).
-- Ніки `load000001`… — видно, що це навантажувальні дані (і на стейджі теж).
-- :players — кількість гравців (psql -v players=100000).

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
FROM generate_series(1, :players) AS i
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
