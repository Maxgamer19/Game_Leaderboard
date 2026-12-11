#!/usr/bin/env bash
# `npm run load:seed:staging -- "<DATABASE_URL>"` (spec §5, завдання 5): ті самі 100 000 гравців
# з детермінованими ключами, що й у `npm run load`, — у БД стейджу, щоб ручний workflow
# «Staging load» міг ганяти «моє місце». Запускає ВЛАСНИК зі своєї машини: раннер CI не має
# доступу до БД стейджу (правило завдання 4). psql — з образу postgres:17-alpine, локально не потрібен.
# Без Docker — load/seed-neon.sql у Neon SQL Editor (docs/staging-setup.md, етап 9). Ідемпотентно (ON CONFLICT DO NOTHING). Ніки load000001… видно на сторінці топ-10 — це дані замірів.
set -euo pipefail
cd "$(dirname "$0")/.."
URL="${1:?Використання: npm run load:seed:staging -- \"postgresql://…neon.tech/neondb?sslmode=require\"}"
PLAYERS="${PLAYERS:-100000}"
# Мережа контейнера psql: за замовчуванням bridge (вихід в інтернет до Neon); для локальної БД — host
NET="${SEED_DOCKER_NETWORK:-bridge}"
docker run --rm -i --network "$NET" postgres:17-alpine \
  psql "$URL" -v ON_ERROR_STOP=1 -q -v players="$PLAYERS" -f - < load/seed.sql
docker run --rm --network "$NET" postgres:17-alpine psql "$URL" -At \
  -c "SELECT 'гравців load*: ' || count(*) FROM players WHERE nickname LIKE 'load%'" \
  -c "SELECT 'індекс рейтингу: ' || coalesce((SELECT CASE WHEN i.indisvalid THEN 'valid' ELSE 'INVALID' END FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid WHERE c.relname = 'player_scores_rank_full_idx'), 'ще немає (з''явиться після деплою task5)')"
