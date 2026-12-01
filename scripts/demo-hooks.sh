#!/usr/bin/env bash
# Демо: git-хуки блокують «брудні» коміти й push. Запуск: npm run demo:hooks
# Працює у тимчасовому клоні поточного коміту — ваш репозиторій та історія не змінюються.
set -u
export NO_COLOR=1 FORCE_COLOR=0 HUSKY=1

REPO=$(git rev-parse --show-toplevel)
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

git clone -q "$REPO" "$WORK/repo"
cd "$WORK/repo" || exit 1
git config user.name "$(git -C "$REPO" config user.name || echo demo)"
git config user.email "$(git -C "$REPO" config user.email || echo demo@example.com)"
echo "# Демо git-хуків — коміт $(git rev-parse --short HEAD), $(date -u +%Y-%m-%dT%H:%MZ), node $(node -v)"
echo
echo "\$ npm ci   # чистий клон: prepare → husky вмикає хуки"
npm ci --silent >/dev/null 2>&1 || { echo "npm ci failed — потрібна Node $(cat .nvmrc) (engine-strict), зараз $(node -v)"; exit 1; }
echo "core.hooksPath = $(git config core.hooksPath)"

run() { # run "<назва>" "<команда>"
  echo
  echo "## $1"
  echo "\$ $2"
  bash -c "$2" 2>&1 | sed -e 's/\x1b\[[0-9;]*[A-Za-z]//g' -e '/^$/d'
  local code=${PIPESTATUS[0]}
  echo "→ exit $code $([ "$code" -eq 0 ] && echo '(пропущено)' || echo '(ЗАБЛОКОВАНО)')"
  git reset -q --hard HEAD
}

run "1. pre-commit: неформатований код і any → Biome" \
  "printf 'export const   demo : any = 1\n' >> src/shared/config.ts && git add -A && git commit -m 'feat: demo dirty format'"

run "2. pre-commit: помилка типів → tsc" \
  "printf \"export const demoPort: number = 'not a number';\n\" >> src/shared/config.ts && git add -A && git commit -m 'feat: demo type error'"

run "3. pre-commit: порушення меж модулів (players → scores) → check:boundaries" \
  "printf \"import type { RecordActionResult } from '../scores/index.ts';\n\nexport type Demo = RecordActionResult;\n\" > src/modules/players/demo.ts && git add -A && git commit -m 'feat: demo boundary violation'"

run "4. commit-msg: повідомлення не за Conventional Commits → commitlint" \
  "printf '\nдемо\n' >> standards/README.md && git add -A && git commit -m 'fixed stuff'"

echo
echo "## 5. Контроль: чистий коміт проходить усі хуки"
echo "\$ git commit -m 'docs: demo clean commit'"
printf '\nдемо\n' >> standards/README.md && git add -A
git commit -m 'docs: demo clean commit' 2>&1 | sed -e 's/\x1b\[[0-9;]*[A-Za-z]//g' -e '/^$/d'
echo "→ exit ${PIPESTATUS[0]} (пропущено)"

git init -q --bare "$WORK/remote.git"
git remote add demo "$WORK/remote.git"
sed -i "s/status: 'ok'/status: 'down'/" src/shared/http/health.ts
git add -A
git commit -q -m 'feat: demo broken health' >/dev/null 2>&1
echo
echo "## 6. pre-push: коміт пройшов pre-commit, але smoke-тест падає → push заблоковано"
echo "\$ git push demo HEAD:main   # (змінено /health: status 'ok' → 'down')"
git push demo HEAD:main 2>&1 | sed -e 's/\x1b\[[0-9;]*[A-Za-z]//g' -e '/^$/d' | grep -vE '^\s+at |node_modules'
code=${PIPESTATUS[0]}
echo "→ exit $code $([ "$code" -eq 0 ] && echo '(пропущено)' || echo '(ЗАБЛОКОВАНО)')"
echo "гілок у віддаленому репозиторії: $(git -C "$WORK/remote.git" branch | wc -l)"
