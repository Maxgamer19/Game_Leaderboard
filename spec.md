# spec — Game_Leaderboard

> Оформлено AI з мого наміру й відповідей (`ai/task1/`…`ai/task5/`); рішення — мої. Закриті завдання й їхні критерії: [1](DEFENSE-task1.md) · [2](DEFENSE-task2.md) · [3](DEFENSE-task3.md) · [4](DEFENSE-task4.md) (повний текст — в історії git).

## 1. Намір
Таблиця лідерів для гри в стилі Backrooms: гра шле **дії гравця**, сервер рахує очки за довідниками, показує **топ-10** і **місце гравця** поза топом. Node 24, TypeScript, Fastify, PostgreSQL 17, postgres.js без ORM. **Поза обсягом:** анти-чит, адмінка, сезони, down-міграції.

## 2. Модулі
| Модуль | Пише | Залежить від |
|---|---|---|
| `players` — реєстрація, ключ | `players` | — |
| `catalog` — очки за дію | `monsters`, `levels` | — |
| `scores` — прийом дії, ідемпотентність | `score_events`, `player_scores` | `catalog`, `players` |
| `leaderboard` — топ-10, місце | — (читає) | `players` |

Шари `http → service → repo`; SQL лише в `*.pg.ts`/`shared/db`; контекст `{bpId, log, sql, player}` — AsyncLocalStorage. Перевіряє `check:boundaries`.

## 3. Дані
```mermaid
erDiagram
  players ||--o| player_scores : has
  players ||--o{ score_events : makes
  monsters |o--o{ score_events : kills
  levels |o--o{ score_events : escapes
```
`id` — UUIDv7, монотонний: порядок `id` = порядок реєстрації; ключ — SHA-256; `score_events` унікальні за `(player_id, event_id)`, `points` — знімок; рядок `player_scores` — з першою подією, тож `total_score ≥ 1`; очки лише ростуть. Схема — `migrations/`.

## 4. Сценарії
| Вхід | Відповідь |
|---|---|
| `POST /players {nickname, apiKey}` | `201`; повтор `200`; `409` |
| `POST /events` + `Bearer` | 1 транзакція; `201`; повтор `200`; `409`/`422`/`401` |
| `GET /leaderboard` (+ `Bearer`) | `{top, me}`, порядок `total DESC, last_scored_at, id`; 0 очок — у кінці за `id` |
| `GET /` | сторінка топ-10 (HTML + JS `fetch`) |
| `GET /health`, `/version` | `200`; `{sha, builtAt}` |

Помилки: `400`, `503 DB_UNAVAILABLE`, `{error: {code, message}}`, один глобальний обробник.

## 5. Завдання 5: продуктивність і бібліотека
**Навантаження (типова робота):** 100 000 гравців; суміш 30% `GET /leaderboard`, 30% з ключем гравця поза топом, 35% `POST /events`, 5% `POST /players`; фіксований RPS (k6 `constant-arrival-rate`), 60 с, 3 повтори. Локально в Docker: сервіс — образ `runtime`, 1 CPU, 512 МБ.

- [x] `npm run load` — сам піднімає БД, seed, сервіс, k6; друкує `/version`, p50/p95/p99 і помилки по сценарію, розкид повторів.
- [x] `npm run profile` — `--cpu-prof`: CPU vs очікування, топ функцій; RSS; `pg_stat_statements`; `EXPLAIN (ANALYZE, BUFFERS)` гарячих запитів.
- [x] Модуль для бібліотеки обрано **за цифрами**: `leaderboard` — 99.7% часу БД (`docs/perf-task5.md` §1).
- [x] Рейтинг за індексом: топ — з `player_scores` по `(total_score DESC, last_scored_at, player_id)`, гравці з 0 очок — лише якщо топ < 10; місце — лише `count` по діапазонах індексів (для 0 очок — за `id`, без JOIN). Нові індекси — `CONCURRENTLY`; без кешу. Повторний замір: p95 обох `GET /leaderboard` ≤ 30 мс на 10 RPS, 20 RPS без пропусків.
- [x] `packages/ranking` (npm workspace): ядро `.` — типізований контракт і сервіс з портом `RankingStore`; реалізації `./pg`, `./memory`; БД, ретраї, гравець, логер — через DI від застосунку; ядро не імпортує реалізацій, пакет — `src/` (`check:boundaries`); тести; збирається в CI й образі.
- [x] Lighthouse (mobile) сторінки до/після; Performance і Accessibility ≥ 90, CLS < 0.1 (локально; на стейджі — у прогоні нижче).
- [x] Контрольний прогін на стейджі (ручний workflow `Staging load`, лише читання), `/version` = `1c01129` (SHA мерджа) — [прогін](https://github.com/Maxgamer19/Game_Leaderboard/actions/runs/48779428710); пояснення цифр — `docs/perf-task5.md` §3.
- [x] Конфіг стейджу — до мерджа (перевіряє CI `quality`); аудит топ-3 — з SHA комітів-виправлень (`docs/audit-task5.md`).
- [ ] `DEFENSE-task5.md` — пишу я (таблиця шаблону DoD §4; у Classroom — заповнений документ).
