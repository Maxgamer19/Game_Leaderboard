# spec — Game_Leaderboard

> Оформлено AI з мого опису наміру та відповідей на уточнювальні питання (`ai/task1/`…`ai/task3/`). Рішення — мої. Закрито: [завдання 1](DEFENSE-task1.md), [завдання 2](DEFENSE-task2.md) (його критерії — в історії git).

## 1. Намір
Глобальна таблиця лідерів для гри в стилі Backrooms. Гра надсилає **дії гравця** (тип + id), сервер переводить їх в очки за довідниками й показує **топ-10** та **місце гравця**, якщо він не в топ-10. Стек: Node 24, TypeScript strict, Fastify, PostgreSQL 17 (Docker, `localhost:55432`), postgres.js + SQL tagged templates без ORM ([adr/0007](adr/0007-postgres-driver-without-orm.md)).

**Поза обсягом:** анти-чит, адмінка, ліміти запитів, сезони, відновлення ключа, down-міграції, фронтенд (завдання 5).

## 2. Модулі та межі
| Модуль | Відповідальність | Пише | Залежить від |
|---|---|---|---|
| `players` | реєстрація, автентифікація ключем | `players` | — |
| `catalog` | довідники монстрів/рівнів, очки за дію | `monsters`, `levels` (seed) | — |
| `scores` | прийом дії, нарахування, ідемпотентність | `score_events`, `player_scores` | `catalog`, `players` |
| `leaderboard` | публічний топ-10, місце гравця | — (читає `players`, `player_scores`) | `players` |
| `shared/` | конфіг, контекст (ALS), БД, міграції, логер, обробник помилок | `schema_migrations` | — |

- Публічний API модуля — `index.ts` (без `fastify`); маршрути — `http.ts`, імпортує лише `app.ts`; чужі таблиці лише читає лише `leaderboard`; `shared/` не імпортує модулі; циклів немає.
- Шари: `http.ts` (HTTP) → `service.ts` (бізнес-операції, доступ) → `repo.ts` (інтерфейс) → `repo.memory.ts` | `repo.pg.ts`. SQL і транзакції — **лише** в `*.pg.ts` і `src/shared/db/`. Доменні типи — в `index.ts`, типи рядків БД — лише в `repo.pg.ts`.
- Контекст запиту `{bpId, log, sql, player?}` — AsyncLocalStorage, без протягування параметрів ([adr/0008](adr/0008-request-context-async-local-storage.md)).

## 3. Дані
```mermaid
erDiagram
  players ||--o| player_scores : has
  players ||--o{ score_events : makes
  monsters |o--o{ score_events : kills
  levels |o--o{ score_events : escapes
  players {
    uuid id PK "UUIDv7"
    text nickname_norm UK
    text api_key_hash UK
  }
  monsters {
    int id PK
    smallint points "1..10"
  }
  levels {
    int id PK
    smallint points "10..100"
  }
  score_events {
    uuid player_id FK
    uuid event_id "UK(player_id,event_id)"
    text type
    smallint points "знімок"
  }
  player_scores {
    uuid player_id PK
    bigint total_score
    timestamptz last_scored_at
  }
```
- Нік 3..20: літери латиниці, кирилиці (U+0400–U+04FF), цифри; `Max` = `max` (`nickname_norm = toLowerCase()` у застосунку).
- `id` — UUIDv7, **монотонний у процесі** (RFC 9562 §6.2: у межах однієї мс — лічильник): порядок `id` = порядок створення, тож нічия за часом розв'язується порядком реєстрації (аудит 3, №3).
- Ключ генерує **гра** (32 байти, base64url, 43 символи), у БД — лише SHA-256 ([adr/0010](adr/0010-client-generated-api-key.md)).
- `score_events`: рівно одне з `monster_id`/`level_id` за `type` (CHECK); `points` — знімок. `player_scores` створює `scores` з першою подією; очки лише зростають.
- `id` довідників — номер, може бути < 0. Seed: `level 0..4` → 10, 10, 30, 50, 20; `entity0..4` → 3, 5, 5, 7, 10. Повна схема — `migrations/schema/`.

## 4. Сценарії
| Вхід | Дані (ключовий SQL) | Відповідь · помилки |
|---|---|---|
| `POST /players {nickname, apiKey}` | `INSERT players … ON CONFLICT DO NOTHING` (нік або хеш); конфлікт → `SELECT` за ніком | `201 {playerId, nickname}`; той самий нік і ключ → `200` (повтор); нік з іншим ключем → `409 NICKNAME_TAKEN`; ключ уже в іншого ніка → `409 API_KEY_TAKEN` |
| `POST /events` + `Bearer` `{eventId: uuid, type, monsterId \| levelId: int}` | auth за хешем; очки з `catalog`; **1 транзакція**: `INSERT score_events … ON CONFLICT DO NOTHING` → якщо вставлено, upsert `player_scores` (`+= points`) | `201 {points, totalScore}`; повтор → `200` (знімок `points`, поточний `totalScore`); інше тіло → `409 EVENT_CONFLICT`; `422 UNKNOWN_TARGET`; `401`. Повторна втеча з рівня нараховується |
| `GET /leaderboard` (+ опц. `Bearer`) | модуль leaderboard — рівно 2 запити: топ-10 `players LEFT JOIN player_scores` з ніками (без N+1); `rank = 1 + count(*)` вищих; з ключем — ще 1 запит auth (`players`), разом 3 | `{top: [{rank, nickname, totalScore}], me \| null}`; `me` — лише з ключем і поза топом; невалідний ключ → `401` |
| `GET /health` | — | `200` |

Порядок: `total_score DESC, last_scored_at ASC`; 0 очок — в кінці за `created_at`. Для всіх: невалідний вхід → `400`; БД недоступна після 3 спроб або `statement_timeout` 5 с → `503 DB_UNAVAILABLE`; тіло помилки `{error: {code, message}}`; один глобальний обробник.

## 5. Критерії прийняття (завдання 3)
- [x] **Unit:** `scores/service.ts` + `catalog/service.ts` на in-memory репо, без HTTP і БД; усі випадки: 401, 422, 201, повтор → 200, 409 для кожної пари типів дії. Покриття цих файлів — 100% гілок і рядків, решти `src/` — ≥ 70% гілок; нижче порогу прогін падає.
- [x] **Integration:** `PgLeaderboardRepo` на реальному PostgreSQL; дані — лише через репозиторії-власники (`PgPlayersRepo`, `PgScoresRepo`), без сирого SQL у тесті (аудит 1, №2): порядок, нічия за `last_scored_at`, 0 очок у кінці, `rankOf` поза топом, невідомий id → `null`. Сценарії §4 через HTTP (in-process) на memory і PostgreSQL.
- [x] **E2E:** сервіс — образ із `Dockerfile` (міграції + seed на старті контейнера); тести ходять лише по HTTP на URL контейнера.
- [x] **`npm test`** — одна команда, усе в Docker (`docker-compose.test.yml`, проєкт `leaderboard_test`, порт 55442, БД у tmpfs, Node 24 з образу): збірка → БД → сервіс → unit + integration + E2E + покриття → `down -v` навіть при падінні.
- [x] **`npm run mutation`** — Stryker лише на файлах unit-модуля, у Docker, `break: 90`; `docs/mutation-report.md` класифікує кожного вижилого мутанта: реальна прогалина / еквівалентний / прийнятний.
- [x] **Аудит:** топ-3 «зелені тести не ловлять реальний баг» — обираю я зі списку кандидатів; для кожного — тест, що падав би до підсилення (`docs/audit-task3.md`).
- [x] Нестабільний тест — це баг: `uuidv7()` з однаковою мс дає зростаючі id (unit-тест падає на старій реалізації); 5 повних прогонів `npm test` поспіль — зелені.
- [x] pre-push: + `test:unit` (без Docker). ADR на інструменти тестування ([adr/0011](adr/0011-tests-in-docker-and-mutation-scope.md)).
- [ ] `DEFENSE-task3.md` — пишу я.
