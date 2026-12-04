#!/usr/bin/env bash
# Перевірка стейджу після деплою (spec §5): чекати, доки /version поверне очікуваний SHA
# (Render перемикає трафік лише після /health нової версії), далі smoke.
# Використання: scripts/staging-check.sh <base-url> <sha> [timeout-секунд, за замовчуванням 900]
# Локально: npm run staging:check -- https://<service>.onrender.com <sha>
set -euo pipefail
base="${1:?base URL}"
base="${base%/}"
expected="${2:?очікуваний SHA}"
timeout="${3:-900}"
deadline=$(( $(date +%s) + timeout ))

echo "Чекаю ${base}/version == ${expected} (до ${timeout} с; безкоштовний Render прокидається ~1 хв)"
while :; do
  body=$(curl -sS --max-time 60 "${base}/version" 2>/dev/null || true)
  sha=$(printf '%s' "$body" | sed -n 's/.*"sha":"\([^"]*\)".*/\1/p')
  if [ "$sha" = "$expected" ]; then
    echo "✓ /version → ${body}"
    break
  fi
  if [ "$(date +%s)" -ge "$deadline" ]; then
    echo "✗ таймаут: /version → ${body:-<немає відповіді>}" >&2
    exit 1
  fi
  echo "  ще ні (зараз: ${sha:-—}), чекаю 15 с"
  sleep 15
done

check() { # <шлях> <очікуваний фрагмент тіла>
  local out code
  out=$(curl -sS --max-time 30 -w '\n%{http_code}' "${base}$1")
  code="${out##*$'\n'}"
  if [ "$code" != 200 ] || [[ "${out%$'\n'*}" != *"$2"* ]]; then
    echo "✗ GET $1 → $code ${out%$'\n'*}" >&2
    exit 1
  fi
  echo "✓ GET $1 → 200 ${out%$'\n'*}"
}
check /health '"status":"ok"'
check /leaderboard '"top":'
echo "Стейдж ${base} працює на ${expected}"
