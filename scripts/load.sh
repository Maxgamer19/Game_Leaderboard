#!/usr/bin/env bash
# `npm run load` (spec §5): БД + seed + сервіс (1 CPU / 512 МБ) → прогрів → RUNS прогонів k6 →
# зведення p50/p95/p99 по видах запитів із розкидом повторів (reports/load/summary.md).
# Параметри: RPS, RUNS, DURATION, PLAYERS; KEEP=1 — не прибирати середовище.
source "$(dirname "$0")/perf-lib.sh"
trap perf_cleanup EXIT

rm -f reports/load/*.json
perf_up
echo "▶ прогрів 10 с (не враховується)"
perf_k6 warmup 10s >/dev/null
for i in $(seq 1 "$RUNS"); do
  perf_k6 "run-$i"
done
node scripts/perf-summary.ts load reports/load
