#!/usr/bin/env bash
# Спільне для `npm run load` і `npm run profile` (spec §5, завдання 5): підняти середовище замірів,
# сідувати 100 000 гравців, прогнати k6. Підключається через `source`.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

export COMPOSE_FILE=load/docker-compose.load.yml
RPS="${RPS:-10}"
RUNS="${RUNS:-3}"
DURATION="${DURATION:-60s}"
PLAYERS="${PLAYERS:-100000}"

# /version сервісу = коміт, з якого зібрано образ; незакомічені зміни позначаються `-dirty`
GIT_SHA="$(git rev-parse HEAD)"
[ -z "$(git status --porcelain -- src packages load Dockerfile package.json 2>/dev/null)" ] || GIT_SHA="${GIT_SHA}-dirty"
BUILT_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
export GIT_SHA BUILT_AT RPS DURATION PLAYERS

mkdir -p reports/load reports/profile
chmod 777 reports/load reports/profile

perf_cleanup() {
  if [ "${KEEP:-0}" = 1 ]; then
    echo "KEEP=1 — середовище лишається: docker compose -f $COMPOSE_FILE down -v"
  else
    docker compose down -v --remove-orphans >/dev/null 2>&1 || true
  fi
}

psql_load() { docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U leaderboard -d leaderboard_load "$@"; }

perf_up() {
  echo "▶ збірка образу runtime (GIT_SHA=$GIT_SHA)"
  docker compose build app >/dev/null
  docker compose up -d --wait postgres app
  echo "▶ data → indexes (до seed і замірів — не під час них)"
  docker compose exec -T app node dist/shared/db/cli.js background >/dev/null
  echo "▶ seed: $PLAYERS гравців"
  psql_load -q -v players="$PLAYERS" -f - < load/seed.sql
  psql_load -At -c "SELECT 'гравців: ' || count(*) FROM players" -c "SELECT 'з очками: ' || count(*) FROM player_scores"
  VERSION_JSON="$(docker compose exec -T app wget -qO- http://127.0.0.1:3000/version)"
  echo "▶ /version → $VERSION_JSON"
  export VERSION_JSON
}

# k6 <мітка> [тривалість] — один прогін типової суміші
perf_k6() {
  docker compose --profile k6 run --rm -e RUN="$1" -e RPS="$RPS" -e DURATION="${2:-$DURATION}" \
    -e PLAYERS="$PLAYERS" k6 run --quiet /scripts/typical.js
}
