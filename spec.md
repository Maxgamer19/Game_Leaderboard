# spec — Game_Leaderboard

> Оформлено AI з мого опису наміру та відповідей на уточнювальні питання (`ai/task1/`, `ai/task2/`). Рішення — мої.

## 1. Намір
Глобальна таблиця лідерів для гри в стилі Backrooms. Гра надсилає на сервер **дії гравця** (тип + id), сервер сам переводить їх в очки за довідниками й показує **топ-10** та **місце гравця**, якщо він не в топ-10. Стек: Node 24 LTS, TypeScript (strict), Fastify, PostgreSQL 17 (Docker, порт 55432), драйвер postgres.js, сирий SQL через tagged templates (без ORM).

**Поза обсягом (зараз):** анти-чит, адмін-функції, ліміти запитів, сезони/скидання очок, відновлення втраченого ключа, фронтенд (завдання 5), down-міграції.

## 2. Модулі та взаємодія
| Модуль | Відповідальність | Таблиці (пише) | Залежить від |
|---|---|---|---|
| `players` | реєстрація за ніком, автентифікація ключем → поточний гравець | `players` | — |
| `catalog` | довідники монстрів і рівнів, очки за дію | `monsters`, `levels` (лише seed) | — |
| `scores` | прийом дії, нарахування очок, ідемпотентність за `eventId` | `score_events`, `player_scores` | `catalog`, `players` (auth) |
| `leaderboard` | публічний топ-10; місце гравця — лише з його ключем | — (лише читає `player_scores`, `players`) | `players` (auth) |
| `shared/` | конфіг, контекст запиту (ALS), пул БД, міграції, логер, HTTP-застосунок, глобальний обробник помилок | `schema_migrations` | — |

Правила меж: публічний API модуля — `index.ts`, лише доменний контракт, **без імпорту `fastify`**; маршрути — у `http.ts`, його імпортує лише `app.ts`; інші модулі імпортують лише чужий `index.ts`; у таблицю пише тільки модуль-власник; чужі таблиці дозволено лише **читати** і лише `leaderboard` (`player_scores`, `players`); `shared/` не імпортує модулі; циклів немає.

**Шари всередині модуля:** `http.ts` (HTTP: схема запиту, коди) → `service.ts` (бізнес-операції, доступ) → `repo.ts` (інтерфейс) з реалізаціями `repo.memory.ts` і `repo.pg.ts`. SQL і транзакції — **лише** в `*.pg.ts` та `src/shared/db/`. **Моделі:** доменні типи — у `index.ts` модуля; типи рядків БД — лише всередині `repo.pg.ts`.

## 3. Дані (ER)
```mermaid
erDiagram
  players ||--o| player_scores : has
  players ||--o{ score_events : makes
  monsters |o--o{ score_events : "monster_killed"
  levels   |o--o{ score_events : "level_escaped"
  players {
    uuid id PK "UUIDv7"
    text nickname "як введено"
    text nickname_norm UK "lower-case"
    text api_key_hash UK "SHA-256 hex"
    timestamptz created_at
  }
  monsters {
    int id PK "може бути < 0"
    text name
    smallint points "1..10"
  }
  levels {
    int id PK "може бути < 0"
    text name
    smallint points "10..100"
  }
  score_events {
    uuid id PK "UUIDv7"
    uuid player_id FK
    uuid event_id "UK(player_id, event_id)"
    text type "monster_killed | level_escaped"
    int monster_id FK "nullable"
    int level_id FK "nullable"
    smallint points "знімок"
    timestamptz created_at
  }
  player_scores {
    uuid player_id PK, FK
    bigint total_score
    timestamptz last_scored_at
  }
```
- `score_events`: заповнено рівно одне з `monster_id`/`level_id` відповідно до `type` (CHECK); `points` — знімок (зміна довідника не переписує історію).
- `player_scores` — агрегат для рейтингу; рядок з'являється з **першою подією** (upsert модулем `scores`); очки лише зростають.
- Нік: 3..20 символів, лише літери латиниці, кириллиці (U+0400–U+04FF) і цифри; `Max` = `max` (унікальність за `nickname_norm = toLowerCase()` у застосунку).
- Seed довідників: рівні `level 0..4` → 10, 10, 30, 50, 20; сутності `entity0..4` → 3, 5, 5, 7, 10; `id` = номер.

## 4. Сценарії, запити, помилки
Тіла помилок: `{error: {code, message}}`. Невалідне тіло/заголовки → `400`. БД недоступна після ретраїв або `statement_timeout` → `503 DB_UNAVAILABLE`.
1. **Реєстрація** `POST /players {nickname, apiKey}` — **ключ генерує гра** (32 випадкові байти, base64url, 43 символи) до запиту; сервер зберігає лише SHA-256.
   `INSERT INTO players … ON CONFLICT (nickname_norm) DO NOTHING RETURNING id` → `201 {playerId, nickname}`. Конфлікт: `SELECT` за `nickname_norm`; хеш ключа збігся (повтор) → `200` з тим самим `playerId`; інакше → `409 NICKNAME_TAKEN`.
2. **Дія гравця** `POST /events` (`Authorization: Bearer <apiKey>`) `{eventId: uuid, type, monsterId | levelId: int}` → auth (`SELECT … WHERE api_key_hash = $1`) → очки з `catalog` (`SELECT points …`) → **одна транзакція** в `scores`: `INSERT score_events … ON CONFLICT (player_id, event_id) DO NOTHING RETURNING id`; якщо вставлено → `INSERT player_scores … ON CONFLICT (player_id) DO UPDATE SET total_score = total_score + points, last_scored_at = now() RETURNING total_score` → `201 {points, totalScore}`.
   - повтор `eventId` з тим самим тілом → `200 {points (зі знімка), totalScore (поточний)}`, очки вдруге не нараховуються; з іншим тілом → `409 EVENT_CONFLICT`;
   - невідомий монстр/рівень → `422 UNKNOWN_TARGET`; немає/невірний ключ → `401`;
   - втеча з рівня, з якого гравець уже тікав, нараховується знову.
3. **Таблиця** `GET /leaderboard` — публічний → `{top: [{rank, nickname, totalScore}×≤10], me: {rank, totalScore} | null}`. Рівно **2 запити**: топ-10 (`players LEFT JOIN player_scores`, одним запитом з ніками — без N+1) і, якщо є ключ і гравця немає в топі, `rank = 1 + count(*)` тих, хто вище. Порядок: `total_score DESC, last_scored_at ASC`; гравці з 0 очками — після всіх, за `created_at ASC`. Невалідний ключ → `401`.
4. `GET /health` → `200`.

## 5. Критерії прийняття (завдання 1) — виконано
- [x] Структура `src/modules/{players,catalog,scores,leaderboard}` + `src/shared/` відповідає §2; межі перевіряються.
- [x] npm, TS strict, Biome, Vitest, husky, commitlint — обґрунтовані в `adr/`.
- [x] Хуки блокують брудний коміт/push (показано); `npm ci --omit=dev` не падає.
- [x] `standards/`, аудит `docs/audit-task1.md`, `DEFENSE-task1.md`.

## 6. Завдання 2: прототип → PostgreSQL
**Порядок (окремі коміти):** (1) усі сценарії §4 на статиці — `repo.memory.ts`, вибір `STORAGE=memory`; (2) `repo.pg.ts` + міграції, `STORAGE=postgres` (за замовчуванням). In-memory реалізації **лишаються** (тести завдання 3).

**Контекст (AsyncLocalStorage):** один хук `onRequest` створює контекст `{bpId, log, sql, player?}`; `bpId` = `X-Request-Id` з запиту (якщо є, ≤128 символів `[\w.-]`) або новий UUIDv7; завжди повертається в `X-Request-Id` відповіді. Auth-хук кладе `player` у контекст. Транзакція підміняє `sql` у контексті на `tx`. Залежності на рівні застосунку (репозиторії → сервіси) з'єднуються в `app.ts`; параметри запиту не протягуються.

**Логер:** кожен рядок логу з будь-якого шару містить `bpId`, зокрема **кожен SQL-запит на рівні `info`**: назва операції, текст SQL (≤120 символів), кількість рядків, мс; помилка — код. Параметри запитів не логуються.

**Збої:** старт — явна ініціалізація пулу + `SELECT now()`, помилка → вихід з кодом 1; `statement_timeout = 5s`; тимчасові помилки (обрив з'єднання, `40001`, `40P01`) → до **3 спроб** операції (ідемпотентні завдяки `eventId` / хешу ключа), далі `503`. Обробка помилок — лише глобальний обробник; у функціях немає `try/catch` на все тіло.

**Міграції (власний раннер, ADR):** `migrations/{schema,data,indexes,seed}/NNNN_*.sql`; кроки `schema → data → indexes` (`npm run db:migrate`), seed окремо (`npm run db:seed`); таблиця `schema_migrations(step, name, checksum, applied_at)`, advisory lock; змінений застосований файл → помилка.

**Локально:** `docker compose up -d` — Postgres 17 на `localhost:55432`, окрема база на гілку (`leaderboard_task2`).

### Критерії прийняття (завдання 2)
- [ ] `npm run test:scenarios` проходить усі сценарії §4 (включно з помилками й повторами) через HTTP — і з `STORAGE=memory` (коміт прототипу), і з `STORAGE=postgres`.
- [ ] Прототип і БД — окремі коміти; у коміті прототипу немає залежності `postgres`.
- [ ] `npm run check:boundaries` додатково перевіряє: `postgres` і `src/shared/db/` імпортують лише `*.pg.ts`, `src/shared/` і точка складання (`app.ts`, `server.ts`).
- [ ] Лог одного запиту `POST /events` за `bpId` показує всі його операції, включно з SQL та їх результатом (зразок у `docs/evidence/`).
- [ ] Зупинена БД під час роботи → `503`, після підйому → знову `2xx` без рестарту сервісу; БД недоступна на старті → вихід з кодом 1 (зразки в `docs/evidence/`).
- [ ] Паралельні однакові `POST /events` нараховують очки рівно один раз; `GET /leaderboard` — рівно 2 SQL-запити.
- [ ] `adr/` на: БД/драйвер (postgres.js, без ORM), керування залежностями (ALS), міграції. Аудит `docs/audit-task2.md` (топ-3 зрізані кути, N+1, поведінка на збоях), `DEFENSE-task2.md` — пишу я.
