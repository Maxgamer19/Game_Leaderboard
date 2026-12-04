#!/usr/bin/env bash
# Аудит завдання 4 локально (docs/audit-task4.md): на кожній аудит-гілці — ті самі команди,
# що в джобах CI `quality` і `commits`, з відміткою, що впало. Контроль — базова гілка.
# `test` і `mutation` (Docker) тут не запускаються: вони повторюють `npm test` / `npm run mutation`.
# Використання: npm run demo:ci-audit [-- <база> <ціль PR>]   (за замовчуванням task4 і origin/main)
# commitlint, як і CI, перевіряє коміти PR: <ціль PR>..<гілка>.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
base="${1:-task4}"
target="${2:-origin/main}"
root="$PWD"
branches=("$base" audit/task4-format audit/task4-failing-test audit/task4-bad-commit audit/task4-destructive-migration)
steps=(
  "quality: Biome|npx biome ci ."
  "quality: типи|npm run typecheck"
  "quality: межі|npm run check:boundaries"
  "quality: міграції|npm run check:migrations"
  "quality: збірка|npm run build"
  "quality: smoke|npm run test:smoke"
  "quality: unit|npm run test:unit"
)

for branch in "${branches[@]}"; do
  if ! git rev-parse --verify --quiet "$branch" >/dev/null; then
    echo "== $branch — гілки немає, пропуск"
    continue
  fi
  dir=$(mktemp -d)
  git worktree add --quiet --detach "$dir" "$branch"
  ln -s "$root/node_modules" "$dir/node_modules"
  echo "== $branch ($(git log -1 --format='%h %s' "$branch"))"
  failed=0
  for entry in "${steps[@]}"; do
    name="${entry%%|*}"
    cmd="${entry#*|}"
    if out=$(cd "$dir" && eval "$cmd" 2>&1); then
      echo "   ✓ $name"
    else
      failed=1
      echo "   ✗ $name"
      printf '%s\n' "$out" | sed 's/\x1b\[[0-9;]*m//g' | grep -E '✗|✖|×|FAIL|error|Error|AssertionError|expected' | head -4 | sed 's/^/       /'
    fi
  done
  if out=$(npx commitlint --from "$target" --to "$branch" 2>&1); then
    echo "   ✓ commits: commitlint ($target..$branch)"
  else
    failed=1
    echo "   ✗ commits: commitlint ($target..$branch)"
    printf '%s\n' "$out" | grep -E 'input|✖' | head -4 | sed 's/^/       /'
  fi
  [ "$failed" = 1 ] && echo "   → CI червоний, мердж заблоковано" || echo "   → CI зелений"
  git worktree remove --force "$dir"
done
