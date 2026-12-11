# Game_Leaderboard

[![CI](https://github.com/Maxgamer19/Game_Leaderboard/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Maxgamer19/Game_Leaderboard/actions/workflows/ci.yml) [![CD](https://github.com/Maxgamer19/Game_Leaderboard/actions/workflows/cd.yml/badge.svg)](https://github.com/Maxgamer19/Game_Leaderboard/actions/workflows/cd.yml)

**Стейдж:** https://game-leaderboard-staging.onrender.com ([`/version`](https://game-leaderboard-staging.onrender.com/version) — SHA задеплоєного коміту; безкоштовний інстанс прокидається ~1 хв)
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
| Захист завдання 4 | [DEFENSE-task4.md](DEFENSE-task4.md) · аудит: [docs/audit-task4.md](docs/audit-task4.md) · CI/CD: [ci.yml](.github/workflows/ci.yml), [cd.yml](.github/workflows/cd.yml) · налаштування руками: [docs/staging-setup.md](docs/staging-setup.md) |
| Захист завдання 5 | DEFENSE-task5.md · аудит: [docs/audit-task5.md](docs/audit-task5.md) · заміри: [docs/perf-task5.md](docs/perf-task5.md) · бібліотека: [packages/ranking](packages/ranking/) ([adr/0017](adr/0017-ranking-library-di.md)) · руками до мерджа: [docs/staging-setup.md, етапи 8–11](docs/staging-setup.md) |
| Слід роботи з AI | [ai/](ai/) |

## Запуск

Потрібно: Node 24 LTS (`.nvmrc`), Docker (локальна БД).

```sh
npm install        # також вмикає git-хуки (husky)
npm run db:up      # Postgres 17 у Docker на localhost:55432, база leaderboard_task2
npm run db:migrate # кроки schema → data → indexes (у контейнері: schema+seed до старту, решта у фоні)
npm run db:seed    # довідники монстрів і рівнів
npm run dev        # сервер на http://localhost:3000 (STORAGE=postgres)
STORAGE=memory npm run dev   # прототип на статичних даних, без БД
npm run verify     # формат, лінт, типи, межі модулів, збірка, smoke-тест
npm test           # усі тести в Docker: Postgres + сервіс з Dockerfile + unit/integration/E2E + покриття
npm run mutation   # Stryker на unit-модулі (у Docker), звіт у reports/mutation/
npm run load       # навантаження: 100 тис. гравців, k6, 3 × 60 с → p50/p95/p99 (reports/load/)
npm run profile    # те саме під node --cpu-prof + pg_stat_statements + EXPLAIN (reports/profile/)
```

Змінні: `DATABASE_URL` (за замовчуванням — локальна БД з `docker-compose.yml`), `STORAGE` (`postgres` | `memory`), `PORT`, `LOG_LEVEL`, `BACKGROUND_MIGRATIONS` (`off` — не запускати `data`/`indexes` після старту), `GIT_SHA`/`BUILT_AT` (віддає `GET /version`; в образ їх зашиває CD).

| Скрипт | Що робить |
|---|---|
| `npm run format` | автовиправлення формату й порядку імпортів (Biome) |
| `npm run check` | формат + лінт без змін (Biome) |
| `npm run typecheck` | перевірка типів (`tsc --noEmit`) |
| `npm run check:boundaries` | межі модулів відповідають spec §2; SQL лише в `*.pg.ts` |
| `npm run check:migrations` | міграції лише розширяючі (blue-green), індекси — `CONCURRENTLY` ([adr/0013](adr/0013-migrations-on-start-background-indexes.md)) |
| `npm run build` | збірка в `dist/` |
| `npm test` | **одна команда**: збирає образи, піднімає Postgres (порт 55442, tmpfs) і сервіс, запускає всі рівні тестів з порогами покриття, прибирає за собою |
| `npm run test:unit` | unit-тести без Docker (нарахування очок, ретраї БД) |
| `npm run mutation` | мутаційне тестування unit-модуля в Docker ([звіт](docs/mutation-report.md)) |
| `npm run test:smoke` | smoke-тест запущеного сервера |
| `npm run test:scenarios` | усі сценарії spec §4 через HTTP: на статиці й на окремій тимчасовій БД (`:memory` / `:pg` — окремо) |
| `npm run db:up` / `db:down` | локальна БД у Docker |
| `npm run db:migrate` / `db:seed` | міграції / seed (власний раннер, [adr/0009](adr/0009-own-migration-runner.md)) |
| `npm run db:migrate:schema` / `db:migrate:background` | лише `schema` / лише `data` → `indexes` (як у контейнері) |
| `npm run staging:check -- <url> <sha>` | чекає, доки `/version` поверне SHA, і робить smoke (`/health`, `/leaderboard`) — це крок CD |
| `npm run load` | **завдання 5**: окреме середовище в Docker (Postgres 17 у tmpfs на 55452, сервіс 1 CPU / 512 МБ, k6) → seed 100 тис. гравців → прогрів → 3 × 60 с на 10 RPS → медіана й розкид p50/p95/p99 по видах запитів, `/version`. Параметри `RPS`, `RUNS`, `DURATION`, `PLAYERS`, `KEEP=1` |
| `npm run profile` | те саме, 1 прогін під `node --cpu-prof`: CPU vs очікування, топ функцій, RAM/CPU контейнерів, `pg_stat_statements`, `EXPLAIN (ANALYZE, BUFFERS)` ([adr/0016](adr/0016-load-profile-local-docker-k6.md)) |
| `npm run lighthouse -- <url> [мітка]` | Lighthouse (mobile) сторінки топ-10, потрібен локальний Chrome |
| `npm run load:seed:staging -- "<url БД>"` | ті самі 100 тис. гравців у БД стейджу — запускаю сам, не CI; без Docker — [`load/seed-neon.sql`](load/seed-neon.sql) у Neon SQL Editor |
| `npm run demo:db-failure` | демо: зупинка БД → `503`, підйом → `201` без рестарту, старт без БД → exit 1 ([вивід](docs/evidence/db-failure.txt)) |
| `npm run demo:weak-tests` | аудит 3: навмисні баги, які старі тести пропускають, а нові ловлять ([вивід](docs/evidence/weak-tests-demo.txt)) |
| `npm run demo:hooks` | демо: хуки блокують брудні коміти й push ([вивід](docs/evidence/hook-demo.txt)) |

Сторінка топ-10: `GET /` ([public/](public/), [adr/0015](adr/0015-top10-page-static-fetch.md)). Ручний workflow **Staging load** — контрольний прогін k6 (лише читання) і Lighthouse на стейджі.

Git-хуки: `pre-commit` (формат, лінт, типи, межі, міграції), `commit-msg` (Conventional Commits), `pre-push` (збірка, smoke, unit). Деталі — [standards/checks.md](standards/checks.md).

CI/CD ([adr/0014](adr/0014-ci-cd-github-actions-ghcr.md)): кожен PR у `main` — джоби `quality`, `commits`, `test`, `mutation`; без усіх зелених мердж заблоковано (ruleset). Після мерджа — образ у GHCR → деплой на Render ([adr/0012](adr/0012-staging-render-neon.md)) → перевірка `/version`.

## Структура

```
src/
  app.ts            точка складання: модулі з'єднуються лише тут
  server.ts         старт: пул БД + SELECT now(), HTTP-сервер
  modules/<m>/      index.ts — контракт і фабрика модуля; http.ts — маршрути;
                    service.ts — бізнес-операції; repo.ts — порт;
                    repo.memory.ts — прототип; repo.pg.ts — SQL
                    (leaderboard: лише складання бібліотеки — store.pg.ts / store.memory.ts)
    players/        реєстрація, API-ключ, автентифікація
    catalog/        довідники монстрів і рівнів, очки за дію
    scores/         прийом дій, нарахування очок, ідемпотентність
    leaderboard/    публічний топ-10, місце гравця → @game-leaderboard/ranking
  shared/           конфіг, контекст запиту (ALS), помилки, HTTP-інфраструктура
    db/             пул, ретраї, лог SQL, раннер міграцій
    memory/         статичні «таблиці» прототипу
packages/ranking/   бібліотека рейтингу (npm workspace): ядро `.`, реалізації `./pg`, `./memory`
public/             сторінка топ-10 (HTML + JS)
load/               середовище й сценарій навантаження (compose, seed, k6, EXPLAIN)
migrations/         schema/ data/ indexes/ seed/ — NNNN_*.sql
.github/workflows/  ci.yml (перевірки PR), cd.yml (деплой на стейдж), load-staging.yml (вручну)
```
