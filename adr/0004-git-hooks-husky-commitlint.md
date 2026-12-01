# 0004. Git-хуки: husky + commitlint

- Status: Accepted
- Date: 2026-11-29
- Deciders: Maksym Horishnii

## Context and Problem Statement
Завдання 1 вимагає git-hook на commit/push: формат, лінтер, smoke-тест, збірка — і щоб «брудний» коміт реально блокувався. Хуки мають бути в репозиторії й однакові в усіх, хто його клонує. Завдання 4 вимагає conventional commits у CI.

## Decision Drivers
- Про husky маю більше уявлення, ніж про альтернативи (головний драйвер).
- Хуки — звичайні shell-скрипти в репозиторії, ставляться автоматично при `npm install`.
- Формат комітів перевіряється вже зараз, а не лише в CI завдання 4.

## Considered Options
1. husky (+ `biome check --staged` замість `lint-staged`)
2. lefthook

## Decision Outcome
Обрано **husky**; формат повідомлень — **commitlint** з `@commitlint/config-conventional`.

| Хук | Що запускає | Чому тут |
|---|---|---|
| `pre-commit` | `biome check --staged`, `tsc --noEmit`, `check:boundaries` | швидко (секунди), ловить формат/лінт/типи/межі до коміту |
| `commit-msg` | `commitlint` | блокує повідомлення не за Conventional Commits |
| `pre-push` | `npm run build`, `npm run test:smoke` | довше; збірка й запуск сервера — перед тим, як код потрапить на GitHub |

### Consequences
- Добре: `npm install` → скрипт `prepare` → husky вмикає хуки; нічого вручну.
- Погано: `prepare` запускається й при `npm ci --omit=dev`, де husky немає; тому `"prepare": "husky || true"` (аудит №3, `docs/evidence/audit3-npm-ci-omit-dev.txt`). Ціна: справжня помилка husky під час встановлення теж буде проігнорована.
- Добре: `npm run verify` повторює всі перевірки разом — ту саму команду використає CI (завдання 4).
- Погано: хук обходиться `git commit --no-verify` — тому остаточний захист мерджу буде в CI (завдання 4).
- Погано: `tsc --noEmit` перевіряє весь проєкт, не лише staged-файли; поки проєкт малий — прийнятно.

## Pros and Cons of the Options
### husky
- \+ найпоширеніший, хуки — прості shell-файли в `.husky/`
- − для перевірки лише staged-файлів зазвичай потрібен `lint-staged` (у нас замінює `biome --staged`)

### lefthook
- \+ один YAML-конфіг, паралельний запуск команд, вбудована робота зі staged-файлами
- − незнайомий мені; ще один формат конфігурації
