# Перелік перевірок

| # | Перевірка | Інструмент / команда | Де запускається | Блокує |
|---|---|---|---|---|
| 1 | Формат коду | `biome check` (formatter) | pre-commit (staged), `verify` | коміт |
| 2 | Лінт + порядок імпортів | `biome check` (linter, assist) | pre-commit (staged), `verify` | коміт |
| 3 | Типи (strict) | `npm run typecheck` | pre-commit, `verify` | коміт |
| 4 | Межі модулів = spec §2; SQL лише в `*.pg.ts`; бібліотеки `packages/` не імпортують застосунок, ядро — реалізацій (завдання 5) | `npm run check:boundaries` ([adr/0017](../adr/0017-ranking-library-di.md)) | pre-commit, `verify` | коміт |
| 4a | Міграції лише розширяючі (blue-green), індекси — `CONCURRENTLY` | `npm run check:migrations` ([adr/0013](../adr/0013-migrations-on-start-background-indexes.md)) | pre-commit, `verify`, CI `quality` | коміт, мердж |
| 5 | Conventional Commits | `commitlint` | commit-msg; CI `commits` — кожен коміт PR | коміт, мердж |
| 6 | Збірка | `npm run build` | pre-push, `verify` | push |
| 7 | Smoke-тест (сервер стартує, `/health` → 200, маршрути модулів зареєстровані) | `npm run test:smoke` | pre-push, `verify` | push |
| 7a | Unit-тести (нарахування очок, ретраї БД, бібліотека рейтингу — 100% ядра) — без Docker | `npm run test:unit` | pre-push | push |
| 8 | Сценарії spec §4 через HTTP на статиці й на БД | `npm run test:scenarios` (потрібен `npm run db:up`) або в складі `npm test` | вручну; CI `test` (у складі `npm test`) | мердж |
| 9 | Усі тести (unit/інтеграційні/E2E) + пороги покриття (unit-модуль 100%, решта ≥ 70% гілок) — усе в Docker | `npm test` ([adr/0011](../adr/0011-tests-in-docker-and-mutation-scope.md)) | вручну; CI `test` | мердж |
| 9a | Мутаційне тестування unit-модуля, `break: 90` | `npm run mutation` ([звіт](../docs/mutation-report.md)) | вручну; CI `mutation` | мердж |
| 10 | Усе вище в CI, мердж без зеленого CI заборонено | GitHub Actions `ci.yml`: `quality` (1–4a, 6, 7, 7a), `commits` (5), `test` (8, 9), `mutation` (9a); ruleset на `main` ([adr/0014](../adr/0014-ci-cd-github-actions-ghcr.md)) | кожен PR у `main` і push у `main` | мердж |
| 10a | Конфіг стейджу задано до мерджа (`RENDER_DEPLOY_HOOK_URL`, `STAGING_URL`) — зауваження до завдання 4 | крок CI `quality` | кожен PR у `main` | мердж |
| 11 | Деплой на стейдж живий: `/version` = SHA мерджа, `/health`, `/leaderboard` | `scripts/staging-check.sh` (`npm run staging:check -- <url> <sha>`) | CD `cd.yml` після зеленого CI на `main` | — (червоний CD видно в Actions; без hook — помилка, не пропуск) |
| 12 | Продуктивність: p50/p95/p99, профіль, Lighthouse (завдання 5) | `npm run load`, `npm run profile`, `npm run lighthouse`; на стейджі — workflow «Staging load» | вручну | — (критерії spec §5, [docs/perf-task5.md](../docs/perf-task5.md)) |

Усі перевірки разом: `npm run verify`. Автовиправлення формату й імпортів: `npm run format`.

## Як показати, що хук блокує

`npm run demo:hooks` — відтворюване демо (`scripts/demo-hooks.sh`): у тимчасовому клоні робить `npm ci` і пробує 4 брудні коміти (Biome, tsc, межі модулів, commitlint), 1 чистий (контроль) і push зі зламаним smoke-тестом. Ваш репозиторій не змінюється. Збережений прогін: [`docs/evidence/hook-demo.txt`](../docs/evidence/hook-demo.txt).

## Як показати, що CI блокує

4 навмисно зламані PR (формат, тест, неконвенційний коміт через `--no-verify`, руйнівна міграція) → червоний CI і *Merging is blocked*: [`docs/audit-task4.md`](../docs/audit-task4.md); локальне відтворення тих самих команд — [`docs/evidence/ci-audit-local.txt`](../docs/evidence/ci-audit-local.txt).
