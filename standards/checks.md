# Перелік перевірок

| # | Перевірка | Інструмент / команда | Де запускається | Блокує |
|---|---|---|---|---|
| 1 | Формат коду | `biome check` (formatter) | pre-commit (staged), `verify` | коміт |
| 2 | Лінт + порядок імпортів | `biome check` (linter, assist) | pre-commit (staged), `verify` | коміт |
| 3 | Типи (strict) | `npm run typecheck` | pre-commit, `verify` | коміт |
| 4 | Межі модулів = spec §2; SQL лише в `*.pg.ts` | `npm run check:boundaries` | pre-commit, `verify` | коміт |
| 5 | Conventional Commits | `commitlint` | commit-msg | коміт |
| 6 | Збірка | `npm run build` | pre-push, `verify` | push |
| 7 | Smoke-тест (сервер стартує, `/health` → 200, маршрути модулів зареєстровані) | `npm run test:smoke` | pre-push, `verify` | push |
| 7a | Unit-тести (нарахування очок, ретраї БД) — без Docker | `npm run test:unit` | pre-push | push |
| 8 | Сценарії spec §4 через HTTP на статиці й на БД | `npm run test:scenarios` (потрібен `npm run db:up`) або в складі `npm test` | вручну; у CI — з завдання 4 | — |
| 9 | Усі тести (unit/інтеграційні/E2E) + пороги покриття (unit-модуль 100%, решта ≥ 70% гілок) — усе в Docker | `npm test` ([adr/0011](../adr/0011-tests-in-docker-and-mutation-scope.md)) | вручну; у CI — з завдання 4 | — |
| 9a | Мутаційне тестування unit-модуля, `break: 90` | `npm run mutation` ([звіт](../docs/mutation-report.md)) | вручну | — |
| 10 | Усе вище в CI, мердж без зеленого CI заборонено | GitHub Actions | з завдання 4 | мердж |

Усі перевірки разом: `npm run verify`. Автовиправлення формату й імпортів: `npm run format`.

## Як показати, що хук блокує

`npm run demo:hooks` — відтворюване демо (`scripts/demo-hooks.sh`): у тимчасовому клоні робить `npm ci` і пробує 4 брудні коміти (Biome, tsc, межі модулів, commitlint), 1 чистий (контроль) і push зі зламаним smoke-тестом. Ваш репозиторій не змінюється. Збережений прогін: [`docs/evidence/hook-demo.txt`](../docs/evidence/hook-demo.txt).
