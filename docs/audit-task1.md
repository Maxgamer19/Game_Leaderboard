# Аудит завдання 1: структура ↔ spec, залежності

Стан: коміт `c24593d`. Автоматична частина: `npm run check:boundaries` → ✓ (структура тек = spec §2, заборонених імпортів немає). Нижче — те, чого скрипт не бачить.

## Структура ↔ spec

| spec §2 | Код | Стан |
|---|---|---|
| 4 модулі `players`, `catalog`, `scores`, `leaderboard` | `src/modules/*` | ✓ збігається (перевіряє скрипт) |
| граф: `scores → catalog, players`; `leaderboard → players` | `scores/index.ts:6-7` (лише `import type`) | ✓; ребро `leaderboard → players` поки не використане (auth з'явиться в завданні 2) |
| `shared/`: конфіг, логер, HTTP, глобальний обробник помилок | `config.ts`, `errors.ts`, `http/error-handler.ts`, `http/health.ts`; логер — вбудований pino Fastify | ✓ |
| `shared/`: пул БД | — | ✗ відсутній: БД з'являється в завданні 2 (свідомо відкладено) |
| `catalog` без HTTP | немає `routes.ts` | ✓ |

## Топ-3 зайві / неправильні залежності

| # | Залежність | Чому неправильна | Пропоноване виправлення |
|---|---|---|---|
| 1 | **Публічний API модуля → Fastify.** `players/index.ts:16`, `scores/index.ts:22`, `leaderboard/index.ts:18` експортують Fastify-плагін поруч із доменним контрактом. Тому `scores/index.ts:7` імпортує модуль, чий публічний API включає HTTP-маршрути players. | Доменний контракт залежить від HTTP-фреймворку. У завданні 5 бібліотека, винесена з модуля, тягнутиме Fastify, хоча її споживачам потрібні лише типи й сервіс. | Розділити: `index.ts` — лише доменний контракт (без `fastify`); `http.ts` — маршрути, їх імпортує тільки `app.ts`. Зафіксувати правило в spec §2 і в `check-boundaries.ts` (модулі між собою — лише `index.ts`; `http.ts` — лише з `app.ts`). |
| 2 | **Прихована залежність `leaderboard` → схема таблиць `players` і `player_scores`.** | Не видно в імпортах, `check-boundaries` її не ловить: перейменування колонки в `scores` мовчки зламає SQL leaderboard. Дозволено spec §2 (read-only), але ризик не закритий. | Варіант A: `scores` володіє SQL-представленням `leaderboard_entries`, leaderboard читає лише його (контракт = view). Варіант B: залишити прямі читання й покрити запит leaderboard інтеграційним тестом на реальній БД (завдання 3). |
| 3 | **Dev-інструмент у життєвому циклі встановлення:** `"prepare": "husky"` у `package.json`. | `npm ci --omit=dev` (Docker-образ у завданні 4) запускає `prepare`, а husky не встановлено → встановлення падає. | У Dockerfile — `npm ci --omit=dev --ignore-scripts` (завдання 4), або вже зараз `"prepare": "husky || true"`. |

Вибір виправлень — за мною (див. повідомлення до PR / DEFENSE-task1.md).
