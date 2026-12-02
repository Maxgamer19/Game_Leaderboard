#!/usr/bin/env bash
# `npm test` (spec §5): збірка образів → Postgres → сервіс (міграції + seed) → усі тести + покриття.
# Прибирання (`down -v`) — навіть якщо тести впали; код виходу — код раннера тестів.
set -uo pipefail
mkdir -p "$(dirname "$0")/../reports"
cd "$(dirname "$0")/.."
export COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.test.yml}"

cleanup() { docker compose down -v --remove-orphans >/dev/null 2>&1; }
trap cleanup EXIT

docker compose build app tests || exit 1
docker compose up --abort-on-container-exit --exit-code-from tests --attach tests postgres app tests
