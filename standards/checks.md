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
| 8 | Сценарії spec §4 через HTTP на статиці й на БД | `npm run test:scenarios` (потрібен `npm run db:up`) | вручну; у CI — з завдання 4 | — |
| 9 | Усі тести (unit/інтеграційні/E2E) | `npm test` | з завдання 3 | — |
| 10 | Усе вище в CI, мердж без зеленого CI заборонено | GitHub Actions | з завдання 4 | мердж |

Усі перевірки разом: `npm run verify`. Автовиправлення формату й імпортів: `npm run format`.

## Як показати, що хук блокує

`npm run demo:hooks` — відтворюване демо (`scripts/demo-hooks.sh`): у тимчасовому клоні робить `npm ci` і пробує 4 брудні коміти (Biome, tsc, межі модулів, commitlint), 1 чистий (контроль) і push зі зламаним smoke-тестом. Ваш репозиторій не змінюється. Збережений прогін: [`docs/evidence/hook-demo.txt`](../docs/evidence/hook-demo.txt).
