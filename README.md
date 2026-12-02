# Game_Leaderboard
This is leaderboard for my future game in a style of Backrooms.
System will use score to place player in right positions and they will see then who is in top. 
Score is accrued from different actions and game sends player actions to the server
The player will see top 10 people and him in the bottom if he is not included in first 10.Game is still not released and temporarily there will not be anti-cheat against hackers that want manipulate leaderboard.
Stack will include Node + Fastify because of manual validation, routing and parsing on basic node and fast performance in general.

## Документи

| Що | Де |
|---|---|
| Специфікація | [spec.md](spec.md) |
| Інженерні стандарти | [standards/](standards/README.md) |
| Архітектурні рішення (MADR) | [adr/](adr/) |
| Захист завдання 1 | [DEFENSE-task1.md](DEFENSE-task1.md) · аудит: [docs/audit-task1.md](docs/audit-task1.md) |
| Захист завдання 2 | [DEFENSE-task2.md](DEFENSE-task2.md) · аудит: [docs/audit-task2.md](docs/audit-task2.md) · міграції: [migrations/](migrations/README.md) |
| Захист завдання 3 | [DEFENSE-task3.md](DEFENSE-task3.md) · аудит: [docs/audit-task3.md](docs/audit-task3.md) · мутації: [docs/mutation-report.md](docs/mutation-report.md) |
| Слід роботи з AI | [ai/](ai/) |

## Запуск

Потрібно: Node 24 LTS (`.nvmrc`), Docker (локальна БД).

```sh
npm install        # також вмикає git-хуки (husky)
npm run db:up      # Postgres 17 у Docker на localhost:55432, база leaderboard_task2
npm run db:migrate # кроки schema → data → indexes
npm run db:seed    # довідники монстрів і рівнів
npm run dev        # сервер на http://localhost:3000 (STORAGE=postgres)
STORAGE=memory npm run dev   # прототип на статичних даних, без БД
npm run verify     # формат, лінт, типи, межі модулів, збірка, smoke-тест
npm test           # усі тести в Docker: Postgres + сервіс з Dockerfile + unit/integration/E2E + покриття
npm run mutation   # Stryker на unit-модулі (у Docker), звіт у reports/mutation/
```

Змінні: `DATABASE_URL` (за замовчуванням — локальна БД з `docker-compose.yml`), `STORAGE` (`postgres` | `memory`), `PORT`, `LOG_LEVEL`.

| Скрипт | Що робить |
|---|---|
| `npm run format` | автовиправлення формату й порядку імпортів (Biome) |
| `npm run check` | формат + лінт без змін (Biome) |
| `npm run typecheck` | перевірка типів (`tsc --noEmit`) |
| `npm run check:boundaries` | межі модулів відповідають spec §2; SQL лише в `*.pg.ts` |
| `npm run build` | збірка в `dist/` |
| `npm test` | **одна команда**: збирає образи, піднімає Postgres (порт 55442, tmpfs) і сервіс, запускає всі рівні тестів з порогами покриття, прибирає за собою |
| `npm run test:unit` | unit-тести без Docker (нарахування очок, ретраї БД) |
| `npm run mutation` | мутаційне тестування unit-модуля в Docker ([звіт](docs/mutation-report.md)) |
| `npm run test:smoke` | smoke-тест запущеного сервера |
| `npm run test:scenarios` | усі сценарії spec §4 через HTTP: на статиці й на окремій тимчасовій БД (`:memory` / `:pg` — окремо) |
| `npm run db:up` / `db:down` | локальна БД у Docker |
| `npm run db:migrate` / `db:seed` | міграції / seed (власний раннер, [adr/0009](adr/0009-own-migration-runner.md)) |
| `npm run demo:db-failure` | демо: зупинка БД → `503`, підйом → `201` без рестарту, старт без БД → exit 1 ([вивід](docs/evidence/db-failure.txt)) |
| `npm run demo:weak-tests` | аудит 3: навмисні баги, які старі тести пропускають, а нові ловлять ([вивід](docs/evidence/weak-tests-demo.txt)) |
| `npm run demo:hooks` | демо: хуки блокують брудні коміти й push ([вивід](docs/evidence/hook-demo.txt)) |

Git-хуки: `pre-commit` (формат, лінт, типи, межі), `commit-msg` (Conventional Commits), `pre-push` (збірка, smoke, unit). Деталі — [standards/checks.md](standards/checks.md).

## Структура

```
src/
  app.ts            точка складання: модулі з'єднуються лише тут
  server.ts         старт: пул БД + SELECT now(), HTTP-сервер
  modules/<m>/      index.ts — контракт і фабрика модуля; http.ts — маршрути;
                    service.ts — бізнес-операції; repo.ts — порт;
                    repo.memory.ts — прототип; repo.pg.ts — SQL
    players/        реєстрація, API-ключ, автентифікація
    catalog/        довідники монстрів і рівнів, очки за дію
    scores/         прийом дій, нарахування очок, ідемпотентність
    leaderboard/    публічний топ-10, місце гравця
  shared/           конфіг, контекст запиту (ALS), помилки, HTTP-інфраструктура
    db/             пул, ретраї, лог SQL, раннер міграцій
    memory/         статичні «таблиці» прототипу
migrations/         schema/ data/ indexes/ seed/ — NNNN_*.sql
```
