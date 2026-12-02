#!/usr/bin/env bash
# Демо поведінки на збоях БД (spec §5): запущений сервіс, БД зупиняється → 503,
# БД піднімається → знову 2xx без рестарту сервісу; старт без БД → вихід з кодом 1.
# Запуск: npm run demo:db-failure (потрібні docker compose і Node 24). Вивід — у stdout.
set -uo pipefail
cd "$(dirname "$0")/.."

PORT=3401
BASE="http://127.0.0.1:$PORT"
LOG="$(mktemp)"
key() { node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"; }
uuid() { node -e "console.log(require('node:crypto').randomUUID())"; }
event() { # $1 = bpId
  curl -s -w '  → HTTP %{http_code}\n' -X POST "$BASE/events" \
    -H "authorization: Bearer $KEY" -H "x-request-id: $1" -H 'content-type: application/json' \
    -d "{\"eventId\":\"$(uuid)\",\"type\":\"monster_killed\",\"monsterId\":1}"
}

echo '$ npm run db:up && npm run db:migrate && npm run db:seed'
npm run -s db:up >/dev/null 2>&1 && npm run -s db:migrate >/dev/null && npm run -s db:seed >/dev/null

echo "\$ PORT=$PORT node src/server.ts  # STORAGE=postgres"
PORT=$PORT node src/server.ts >"$LOG" 2>&1 &
SERVER=$!
for _ in $(seq 1 50); do curl -sf "$BASE/health" >/dev/null && break; sleep 0.2; done

KEY=$(key)
echo '1) реєстрація і подія при живій БД'
curl -s -w '  → HTTP %{http_code}\n' -X POST "$BASE/players" -H 'content-type: application/json' \
  -d "{\"nickname\":\"Fail$RANDOM\",\"apiKey\":\"$KEY\"}"
event demo-ok

echo '2) $ docker compose stop postgres  → подія під час збою'
docker compose stop postgres >/dev/null 2>&1
event demo-down
curl -s -w '  → HTTP %{http_code}\n' "$BASE/leaderboard" -H 'x-request-id: demo-down-board'

echo '3) $ docker compose start postgres  → нова подія, сервіс НЕ перезапускали'
docker compose start postgres >/dev/null 2>&1
docker compose up -d --wait >/dev/null 2>&1
event demo-recovered

echo
echo '   лог сервісу за bpId demo-down (ретраї → 503):'
grep '"bpId":"demo-down"' "$LOG" | node -e "
  require('node:readline').createInterface({ input: process.stdin }).on('line', (l) => {
    const { msg, operation, attempt, code, res } = JSON.parse(l);
    console.log('   ', JSON.stringify({ msg, operation, attempt, code, status: res?.statusCode }));
  });"

kill "$SERVER" 2>/dev/null
wait "$SERVER" 2>/dev/null

echo
echo '4) $ docker compose stop postgres && node src/server.ts  → старт без БД'
docker compose stop postgres >/dev/null 2>&1
PORT=$PORT node src/server.ts >"$LOG" 2>&1
echo "  → exit code $?"
grep -o '"msg":"failed to start"' "$LOG" | head -1 | sed 's/^/   /'
docker compose start postgres >/dev/null 2>&1
docker compose up -d --wait >/dev/null 2>&1
rm -f "$LOG"
