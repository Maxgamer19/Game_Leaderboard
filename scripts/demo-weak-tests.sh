#!/usr/bin/env bash
# Аудит завдання 3 (docs/audit-task3.md): навмисні баги, які старі тести (сценарії + smoke,
# до завдання 3) пропускають, а нові ловлять. Усе в Docker: баг вноситься в копію коду
# всередині контейнера, робоча тека не змінюється. Запуск: `npm run demo:weak-tests`.
set -uo pipefail
cd "$(dirname "$0")/.."
export COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.test.yml}"
trap 'docker compose down -v --remove-orphans >/dev/null 2>&1' EXIT

docker compose build tests >/dev/null || exit 1
docker compose up -d --wait postgres >/dev/null || exit 1

# case <назва> <файл> <що замінити> <на що> <нові тести>
case_() {
  local name=$1 file=$2 old=$3 new=$4 tests=$5
  echo "== $name"
  docker compose run --rm --no-deps -T -e OLD="$old" -e NEW="$new" tests sh -c "
    node -e \"const fs=require('fs');const f='$file';const s=fs.readFileSync(f,'utf8');
      if(!s.includes(process.env.OLD)){console.error('патч не застосовано');process.exit(2)}
      fs.writeFileSync(f,s.replace(process.env.OLD,process.env.NEW))\" || exit 2
    summary() { sed 's/\x1b\[[0-9;]*m//g' | grep -E '^ +Tests +[0-9]'; }
    printf '  старі (scenarios + smoke): '; npx vitest run test/scenarios test/smoke 2>&1 | summary
    printf '  нові ($tests): '; npx vitest run $tests 2>&1 | summary"
}

case_ "1. rankOf: нічия рахується як «вище» → місце гравця зсувається на 1" \
  packages/ranking/src/pg.ts \
  '(o.last_scored_at, o.player_id) < (me.last_scored_at, me.id)' '(o.last_scored_at, o.player_id) <= (me.last_scored_at, me.id)' \
  test/integration/leaderboard.pg.test.ts

case_ "2. sameAction не порівнює тип: «монстр 1» = «рівень 1» → повтор замість 409" \
  src/modules/scores/service.ts \
  "? b.type === 'monster_killed' && a.monsterId === b.monsterId" \
  '? a.monsterId === ("monsterId" in b ? b.monsterId : b.levelId)' \
  test/unit/scoring.test.ts

case_ "3. UUIDv7 без лічильника в межах мс (стара реалізація) → нічия за часом у випадковому порядку" \
  src/shared/uuid.ts \
  'if (ms > lastMs) {' 'if (true) { ms = now;' \
  test/unit/uuid.test.ts
