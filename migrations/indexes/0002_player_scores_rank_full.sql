-- Завдання 5 (docs/perf-task5.md): повний ключ порядку рейтингу, включно з player_id для нічиїх.
-- Топ читає рівно LIMIT рядків по індексу, місце — Index Only Scan по діапазону.
-- Старий player_scores_rank_idx (без player_id) лишається: видалення — contract-міграція
-- окремим релізом, коли стара версія сервісу зникне (spec §5 завдання 4, blue-green).
CREATE INDEX CONCURRENTLY IF NOT EXISTS player_scores_rank_full_idx ON player_scores (total_score DESC, last_scored_at ASC, player_id ASC);
