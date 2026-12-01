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
| Слід роботи з AI | [ai/](ai/) |

## Запуск

Потрібно: Node 24 LTS (`.nvmrc`).

```sh
npm install        # також вмикає git-хуки (husky)
npm run dev        # сервер на http://localhost:3000, GET /health
npm run verify     # усі перевірки: формат, лінт, типи, межі модулів, збірка, smoke-тест
```

| Скрипт | Що робить |
|---|---|
| `npm run format` | автовиправлення формату й порядку імпортів (Biome) |
| `npm run check` | формат + лінт без змін (Biome) |
| `npm run typecheck` | перевірка типів (`tsc --noEmit`) |
| `npm run check:boundaries` | межі модулів відповідають spec §2 |
| `npm run build` | збірка в `dist/` |
| `npm run test:smoke` | smoke-тест запущеного сервера |
| `npm run demo:hooks` | демо: хуки блокують брудні коміти й push ([вивід](docs/evidence/hook-demo.txt)) |

Git-хуки: `pre-commit` (формат, лінт, типи, межі), `commit-msg` (Conventional Commits), `pre-push` (збірка, smoke). Деталі — [standards/checks.md](standards/checks.md).

## Структура

```
src/
  app.ts            точка складання: модулі з'єднуються лише тут
  server.ts         запуск HTTP-сервера
  modules/          index.ts — доменний контракт, http.ts — маршрути (якщо є)
    players/        реєстрація, API-ключ, автентифікація
    catalog/        довідники монстрів і рівнів, очки за дію
    scores/         прийом дій, нарахування очок, ідемпотентність
    leaderboard/    публічний топ-10, місце гравця
  shared/           конфіг, помилки, HTTP-інфраструктура
```
