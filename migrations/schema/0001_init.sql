-- spec §3. Таблиці та обмеження; індекси для запитів — у кроці indexes.

CREATE TABLE players (
  id            uuid        PRIMARY KEY,
  nickname      text        NOT NULL CHECK (char_length(nickname) BETWEEN 3 AND 20),
  nickname_norm text        NOT NULL CONSTRAINT players_nickname_norm_key UNIQUE,
  api_key_hash  text        NOT NULL CONSTRAINT players_api_key_hash_key UNIQUE
                            CHECK (api_key_hash ~ '^[0-9a-f]{64}$'),
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE monsters (
  id     integer  PRIMARY KEY,
  name   text     NOT NULL,
  points smallint NOT NULL CHECK (points BETWEEN 1 AND 10)
);

CREATE TABLE levels (
  id     integer  PRIMARY KEY,
  name   text     NOT NULL,
  points smallint NOT NULL CHECK (points BETWEEN 10 AND 100)
);

CREATE TABLE score_events (
  id         uuid        PRIMARY KEY,
  player_id  uuid        NOT NULL REFERENCES players (id),
  event_id   uuid        NOT NULL,
  type       text        NOT NULL CHECK (type IN ('monster_killed', 'level_escaped')),
  monster_id integer     REFERENCES monsters (id),
  level_id   integer     REFERENCES levels (id),
  points     smallint    NOT NULL CHECK (points > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT score_events_player_event_key UNIQUE (player_id, event_id),
  CONSTRAINT score_events_target_check CHECK (
    (type = 'monster_killed' AND monster_id IS NOT NULL AND level_id IS NULL) OR
    (type = 'level_escaped' AND level_id IS NOT NULL AND monster_id IS NULL)
  )
);

CREATE TABLE player_scores (
  player_id      uuid        PRIMARY KEY REFERENCES players (id),
  total_score    bigint      NOT NULL CHECK (total_score >= 0),
  last_scored_at timestamptz NOT NULL
);
