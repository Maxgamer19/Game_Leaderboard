#!/usr/bin/env bash
# `npm run mutation` (spec §5): Stryker лише на unit-модулі, у Docker; звіт — reports/mutation/.
set -uo pipefail
cd "$(dirname "$0")/.."
export COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.test.yml}"

trap 'docker compose --profile mutation down --remove-orphans >/dev/null 2>&1' EXIT
mkdir -p reports
docker compose --profile mutation build mutation || exit 1
docker compose --profile mutation run --rm mutation
