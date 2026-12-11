#!/usr/bin/env bash
# `npm run profile` (spec §5): те саме середовище, що `npm run load`, але сервіс під `node --cpu-prof`.
# Один прогін типової суміші, під час нього — docker stats (CPU/RAM контейнерів). Після:
#   reports/profile/app.md        — CPU vs очікування головного потоку, топ функцій (з app.cpuprofile)
#   reports/profile/stats.md      — CPU% і RAM контейнерів (середнє / пік)
#   reports/profile/pg-top.txt    — pg_stat_statements: топ запитів за сумарним часом
#   reports/profile/explain.txt   — EXPLAIN (ANALYZE, BUFFERS) гарячих запитів (load/explain.sql)
# .cpuprofile відкривається в Chrome DevTools → Performance або https://www.speedscope.app.
source "$(dirname "$0")/perf-lib.sh"
trap perf_cleanup EXIT

export APP_CMD='node dist/shared/db/cli.js schema && node dist/shared/db/cli.js seed && exec node --cpu-prof --cpu-prof-dir=/profiles --cpu-prof-name=app.cpuprofile dist/server.js'
rm -f reports/profile/*
perf_up
psql_load -q -c 'CREATE EXTENSION IF NOT EXISTS pg_stat_statements' -c 'SELECT pg_stat_statements_reset()' >/dev/null

# Семпли docker stats кожну ~1 с, доки йде прогін
(
  while :; do
    docker stats --no-stream --format '{{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}' | grep -E 'app|postgres'
  done
) > reports/profile/stats.tsv &
SAMPLER=$!
perf_k6 profile
kill "$SAMPLER" 2>/dev/null || true
wait "$SAMPLER" 2>/dev/null || true

echo "▶ pg_stat_statements"
psql_load -P pager=off -c "
  SELECT calls,
         round(total_exec_time)              AS total_ms,
         round(mean_exec_time::numeric, 2)   AS mean_ms,
         round((100 * total_exec_time / sum(total_exec_time) OVER ())::numeric, 1) AS pct,
         rows,
         left(regexp_replace(query, '\s+', ' ', 'g'), 110) AS query
  FROM pg_stat_statements
  WHERE dbid = (SELECT oid FROM pg_database WHERE datname = current_database())
  ORDER BY total_exec_time DESC
  LIMIT 8" | tee reports/profile/pg-top.txt

echo "▶ EXPLAIN (ANALYZE, BUFFERS)"
psql_load -P pager=off -f - < load/explain.sql > reports/profile/explain.txt
grep -E '^===|Execution Time|Seq Scan|Index|Sort Method|temp|Heap Fetches' reports/profile/explain.txt || true

echo "▶ зупинка сервісу (SIGTERM → V8 записує профіль)"
docker compose stop app >/dev/null
awk -F'\t' '
  { gsub("%", "", $2); $2 += 0; split($3, m, " / "); mem = m[1];
    mib = mem ~ /GiB/ ? mem * 1024 : (mem ~ /KiB/ ? mem / 1024 : mem + 0); mib += 0;
    n[$1]++; cpu[$1] += $2; if ($2 > maxc[$1]) maxc[$1] = $2; if (mib > maxm[$1]) maxm[$1] = mib }
  END {
    print "| Контейнер | CPU середнє | CPU пік | RAM пік, МіБ |"; print "|---|---|---|---|"
    for (k in n) printf "| %s | %.0f%% | %.0f%% | %.0f |\n", k, cpu[k] / n[k], maxc[k], maxm[k]
  }' reports/profile/stats.tsv | tee reports/profile/stats.md
node scripts/perf-summary.ts cpu reports/profile/app.cpuprofile
