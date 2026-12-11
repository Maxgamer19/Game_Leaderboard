-- Завдання 5: гравці з 0 очок — у кінці рейтингу за реєстрацією (created_at, id).
CREATE INDEX CONCURRENTLY IF NOT EXISTS players_created_idx ON players (created_at ASC, id ASC);
