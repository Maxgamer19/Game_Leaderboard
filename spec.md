# spec — Game_Leaderboard

> Оформлено AI з мого опису наміру та відповідей на уточнювальні питання (`ai/task1/`…`ai/task4/`). Рішення — мої. Закрито: [завдання 1](DEFENSE-task1.md), [2](DEFENSE-task2.md), [3](DEFENSE-task3.md) (їхні критерії — в історії git).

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
| `GET /health` | — | `200` (неглибокий: процес слухає порт лише після `schema` + `seed`) |
| `GET /version` | — | `200 {sha, builtAt}` — SHA коміту, з якого зібрано образ (`dev` локально) |

Порядок: `total_score DESC, last_scored_at ASC`; 0 очок — в кінці за `created_at`. Для всіх: невалідний вхід → `400`; БД недоступна після 3 спроб або `statement_timeout` 5 с → `503 DB_UNAVAILABLE`; тіло помилки `{error: {code, message}}`; один глобальний обробник.

## 5. CI/CD і критерії прийняття (завдання 4)
**CI** (GitHub Actions, `.github/workflows/ci.yml`, на PR у `main` і push у `main`) — ті самі команди, що хуки й `npm test`, обов'язкові для мерджа:
`quality` (`biome ci`, `typecheck`, `check:boundaries`, `check:migrations`, `build`, `test:smoke`, `test:unit`) · `commits` (commitlint кожного коміту PR) · `test` (`npm test` у Docker) · `mutation` (`npm run mutation`).
**Мердж:** ruleset на `main` — лише через PR, 4 перевірки зелені, 0 апрувів (автор один), без force-push і видалення, без обходу (і для адміна); метод — лише merge commit.
**CD** (`cd.yml`, після зеленого CI на push у `main`): образ `runtime` з `GIT_SHA` → `ghcr.io/maxgamer19/game_leaderboard:<sha>` (публічний) → deploy hook Render з `imgURL` цього тегу → чекати `/version == sha` → smoke (`/health`, `/leaderboard`). Стейдж: Render Free (Frankfurt, image-backed, health check `/health`) + Neon Free (direct-з'єднання). Раннер CI **не має** доступу до БД і SSH ([adr/0012](adr/0012-staging-render-neon.md)).

- [x] **Старт контейнера** (однаково для staging і prod): `schema` (`lock_timeout` 5 с, `statement_timeout` 60 с) → `seed` → `listen`; `data` → `indexes` — у фоні після `listen` окремим бізнес-процесом (свій `bpId`, своє з'єднання без `statement_timeout`); збій фону логується й не валить сервіс.
- [x] **Індекси:** один файл — один `CREATE [UNIQUE] INDEX CONCURRENTLY IF NOT EXISTS <name>`, поза транзакцією, під сесійним advisory lock; INVALID-індекс після перерваної побудови видаляється й будується знову (тест на реальній БД). `0001` застосовано до завдання 4 без `CONCURRENTLY` — лишається як є (checksum), виняток явно в перевірці.
- [x] **Blue-green:** трафік на нову версію — лише після `/health` (Render); до того працює стара. Тому `check:migrations` валить CI, якщо в `schema/` є `DROP`/`RENAME`/`ALTER … TYPE`/`SET NOT NULL`/`TRUNCATE`/`CREATE INDEX`, у `data/`/`seed/` — DDL, в `indexes/` — не формат вище. Contract-міграції — поза обсягом (окремий реліз після зникнення старої версії).
- [x] `/version` → SHA з образу; E2E перевіряє його на контейнері з `Dockerfile`.
- [ ] **Аудит:** 4 навмисно зламані PR (формат, тест, неконвенційний коміт через `--no-verify`, руйнівна міграція) → CI червоний, «Merging is blocked»; скріни — мої (`docs/audit-task4.md`).
- [ ] Докази: посилання на прогони CI/CD, `curl <staging>/version` = SHA мерджа (`docs/evidence/`). ADR на інструменти CI/CD і хостинг.
- [ ] `DEFENSE-task4.md` — пишу я.
