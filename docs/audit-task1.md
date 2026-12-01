# Аудит завдання 1: структура ↔ spec, залежності

Перший прохід: коміт `c24593d`. Рішення за аудитом: [`ai/task1/04-audit-decisions.md`](../ai/task1/04-audit-decisions.md). Автоматична частина: `npm run check:boundaries` → ✓ (структура тек = spec §2, заборонених імпортів немає, контракти модулів не залежать від `fastify`).

## Структура ↔ spec

| spec §2 | Код | Стан |
|---|---|---|
| 4 модулі `players`, `catalog`, `scores`, `leaderboard` | `src/modules/*` | ✓ збігається (перевіряє скрипт) |
| граф: `scores → catalog, players`; `leaderboard → players` | `scores/index.ts:6-7` (лише `import type`) | ✓; ребро `leaderboard → players` поки не використане (auth — завдання 2) |
| `index.ts` — контракт без `fastify`; маршрути в `http.ts`, імпортує лише `app.ts` | `modules/*/index.ts`, `modules/*/http.ts`, `app.ts:2-4` | ✓ після `3ca4164` (перевіряє скрипт, правила 5–6) |
| `shared/`: конфіг, логер, HTTP, глобальний обробник помилок | `config.ts`, `errors.ts`, `http/error-handler.ts`, `http/health.ts`; логер — вбудований pino Fastify | ✓ |
| `shared/`: пул БД | — | ✗ відсутній: БД з'являється в завданні 2 (свідомо відкладено) |
| `catalog` без HTTP | немає `http.ts` | ✓ |

## Топ-3 зайві / неправильні залежності

| # | Залежність | Чому неправильна | Рішення | Виправлення |
|---|---|---|---|---|
| 1 | **Публічний API модуля → Fastify.** `players/index.ts`, `scores/index.ts`, `leaderboard/index.ts` реекспортували Fastify-плагін, а `scores/index.ts` через `players/index.ts` транзитивно тягнув `fastify`. | Доменний контракт залежав від HTTP-фреймворку; бібліотека з модуля (завдання 5) тягнула б Fastify. | `index.ts` — лише контракт, маршрути — `http.ts`; правило в spec §2 і в `check-boundaries` (транзитивно). | spec `5d55f36` → код `3ca4164`; до виправлення скрипт показав 3 порушення: [`evidence/audit1-boundaries-before.txt`](evidence/audit1-boundaries-before.txt) |
| 2 | **Прихована залежність `leaderboard` → схема таблиць `players` і `player_scores`.** | Не видно в імпортах, скрипт її не ловить: перейменування колонки в `scores` мовчки зламає SQL leaderboard. | Варіант B: інтеграційний тест запиту leaderboard на реальній БД. | перенесено в завдання 3 |
| 3 | **Dev-інструмент у життєвому циклі встановлення:** `"prepare": "husky"`. | `npm ci --omit=dev` (Docker, завдання 4) падав з exit 127: husky не встановлено. | `"prepare": "husky \|\| true"`; критерій у spec §5. | spec `5d55f36` → `3afa2bb`; до/після: [`evidence/audit3-npm-ci-omit-dev.txt`](evidence/audit3-npm-ci-omit-dev.txt) |

## Знайдено під час `npm install` / `npm run verify`

| Що впало | Причина | Виправлення |
|---|---|---|
| `biome check`: 18 помилок | Biome 2.6 почав форматувати Markdown; поле `recommended` застаріле | `86ff30b`: `biome migrate`, Markdown виключено (ADR 0003); `165cf90`: формат скрипта |
| `npm audit`: 2 critical, 1 moderate | вразливі `tinypool`, `@vitest/mocker` у Vitest 3 | `059e9e6`: Vitest 5, commitlint 21, `package-lock.json` → 0 вразливостей |
| Демо хуків знято на Node 22 при вимозі spec Node 24 (моє рев'ю, `ai/task1/05-node-version-review.md`) | вимогу `engines` нічого не застосовувало | `9ba4c89`: `engine-strict=true`; демо перезапущено на Node 24 |
