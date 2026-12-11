#!/usr/bin/env bash
# Розбивка часу HTTP-запиту з місця запуску (завдання 5, аудит стейджу): N нових з'єднань curl на кожен шлях.
#   TCP connect ≈ 1 RTT мережі; TLS — ще ≈ 1–2 RTT; «очікування» = від запиту до першого байта
#   (≈ 1 RTT + проксі Render + наш сервіс). /health нічого не робить — це еталон «мережа + проксі».
# Використання: bash scripts/http-timing.sh <base-url> [N=20] [шлях...]  → Markdown-таблиця (медіана / p95, мс)
set -euo pipefail
base="${1:?base URL}"
base="${base%/}"
n="${2:-20}"
shift $(( $# >= 2 ? 2 : 1 ))
paths=("$@")
[ ${#paths[@]} -gt 0 ] || paths=(/health /leaderboard)

echo "| Шлях | n | TCP connect | TLS | очікування (TTFB − TLS) | разом |"
echo "|---|---|---|---|---|---|"
for path in "${paths[@]}"; do
  for _ in $(seq 1 "$n"); do
    curl -s -o /dev/null --max-time 60 \
      -w '%{time_connect} %{time_appconnect} %{time_starttransfer} %{time_total}\n' "${base}${path}"
  done | awk -v path="$path" '
    { tls_end = ($2 > 0) ? $2 : $1   # без TLS (http://) appconnect = 0
      c[NR] = $1 * 1000; t[NR] = (tls_end - $1) * 1000; w[NR] = ($3 - tls_end) * 1000; s[NR] = $4 * 1000 }
    function q(a, p,   n, i, j, tmp) {
      n = NR; for (i = 1; i <= n; i++) b[i] = a[i]
      for (i = 2; i <= n; i++) { tmp = b[i]; for (j = i - 1; j >= 1 && b[j] > tmp; j--) b[j + 1] = b[j]; b[j + 1] = tmp }
      return b[int((n - 1) * p) + 1]
    }
    END {
      printf "| `%s` | %d | %.0f / %.0f | %.0f / %.0f | %.0f / %.0f | %.0f / %.0f |\n", path, NR,
        q(c, .5), q(c, .95), q(t, .5), q(t, .95), q(w, .5), q(w, .95), q(s, .5), q(s, .95)
    }'
done
echo
echo "Формат: медіана / p95, мс; кожен запит — нове з'єднання (k6 тримає keep-alive, тож у k6 TCP+TLS лише на перших запитах)."
