# spec — Game_Leaderboard

> Оформлено AI з мого опису наміру та відповідей на уточнювальні питання (`ai/task1/`). Рішення — мої.

## 1. Намір
Глобальна таблиця лідерів для гри в стилі Backrooms. Гра надсилає на сервер **дії гравця** (тип + id), сервер сам переводить їх в очки за довідниками й показує **топ-10** та **місце гравця**, якщо він не в топ-10. Стек: Node 24 LTS, TypeScript (strict), Fastify, PostgreSQL (Docker, порт не 5432–5434).

**Поза обсягом (зараз):** анти-чит, адмін-функції, ліміти запитів, сезони/скидання очок, фронтенд (з'явиться в завданні 5).

## 2. Модулі та взаємодія
| Модуль | Відповідальність | Таблиці (пише) | Залежить від |
|---|---|---|---|
| `players` | реєстрація за ніком, видача API-ключа, автентифікація запиту → поточний гравець | `players` | — |
| `catalog` | довідники монстрів і рівнів, очки за дію | `monsters`, `levels` (лише seed) | — |
| `scores` | прийом дії, нарахування очок, ідемпотентність за `eventId` | `score_events`, `player_scores` | `catalog`, `players` (auth) |
| `leaderboard` | публічний топ-10; місце гравця — лише з його ключем | — (лише читає `player_scores`, `players`) | `players` (auth) |
| `shared/` | конфіг, пул БД, логер, HTTP-застосунок, глобальний обробник помилок | — | — |

Правила меж: публічний API модуля — `index.ts`, лише доменний контракт (типи, інтерфейси сервісів), **без імпорту `fastify`**; HTTP-маршрути модуля — у `http.ts`, його імпортує лише `app.ts`; інші модулі імпортують лише чужий `index.ts`, решта файлів модуля — внутрішні; у таблицю пише тільки модуль-власник; чужі таблиці дозволено лише **читати** і лише модулю `leaderboard` (`player_scores`, `players`, read-only); `shared/` не імпортує модулі; циклів між модулями немає.

## 3. Дані (ER)
```mermaid
erDiagram
  players ||--|| player_scores : has
  players ||--o{ score_events : makes
  monsters |o--o{ score_events : "monster_killed"
  levels   |o--o{ score_events : "level_escaped"
  players {
    uuid id PK "UUIDv7"
    text nickname UK
    text api_key_hash UK
    timestamptz created_at
  }
  monsters {
    int id PK
    text name
    smallint points "1..10"
  }
  levels {
    int id PK
    text name
    smallint points "10..100"
  }
  score_events {
    uuid id PK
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
- У `score_events` заповнено рівно одне з `monster_id`/`level_id` відповідно до `type` (CHECK).
- `points` у події — знімок на момент нарахування: зміна довідника не переписує історію.
- `player_scores` — агрегат для швидкого рейтингу; очки лише зростають, не скидаються.
- Ключ — 32 випадкові байти; зберігається лише SHA-256 хеш (ключ високоентропійний, повільний хеш не потрібен).

## 4. Ключові сценарії та оновлення даних
1. **Реєстрація** `POST /players {nickname}` → в одній транзакції `INSERT players` + `INSERT player_scores(0, last_scored_at = created_at)` → `201 {playerId, apiKey}`. Ключ показується **один раз**. Нік зайнятий → `409`.
2. **Дія гравця** `POST /events` (`Authorization: Bearer <apiKey>`) `{eventId, type, monsterId | levelId}` → auth → очки з `catalog` → в одній транзакції `INSERT score_events … ON CONFLICT (player_id, event_id) DO NOTHING`; якщо вставлено — `UPDATE player_scores SET total_score += points, last_scored_at = now()` → `201 {points, totalScore}`.
   - повтор того самого `eventId` з тим самим тілом → `200` з тим самим результатом, очки не нараховуються вдруге; той самий `eventId` з іншим тілом → `409`;
   - невідомий монстр/рівень → `422`; немає/невірний ключ → `401`;
   - втеча з рівня, з якого гравець уже тікав, **нараховується знову** (рішення геймдизайну).
3. **Таблиця** `GET /leaderboard` — **публічний** (без ключа; його читатиме і фронтенд у завданні 5) → `{top: [{rank, nickname, totalScore}×≤10], me: {rank, totalScore} | null}`. `me` заповнюється лише з валідним ключем і лише якщо гравця немає в топ-10; без ключа `me = null`; невалідний ключ → `401`. Порядок: `total_score DESC, last_scored_at ASC` (при рівності вищий той, хто набрав раніше).
4. `GET /health` → `200` (для smoke-тесту).

## 5. Критерії прийняття (завдання 1)
- [ ] Структура `src/modules/{players,catalog,scores,leaderboard}` + `src/shared/` відповідає §2; правила меж перевіряються (аудит).
- [ ] Інструменти: npm, TS strict, Biome (формат + лінт), Vitest, husky, commitlint — обґрунтовані в `adr/`.
- [ ] `pre-commit` блокує коміт з неформатованим кодом, помилкою лінтера чи типів; `commit-msg` блокує не-conventional повідомлення; `pre-push` запускає збірку `tsc` і smoke-тест (`GET /health` → 200). Блокування показано на навмисно брудному коміті.
- [ ] Встановлення без dev-залежностей (`npm ci --omit=dev`, Docker у завданні 4) не падає через git-хуки.
- [ ] `standards/`: формат spec, шаблон ADR (MADR), власний Definition of Done, перелік перевірок.
- [ ] Аудит у `docs/audit-task1.md`: структура ↔ spec, топ-3 зайві/неправильні залежності, кожна з посиланням на коміт-виправлення або на завдання, куди перенесено; у `DEFENSE-task1.md` — підсумок і посилання.
- [ ] Репозиторій чистий (`node_modules/`, `dist/` у `.gitignore`); документація українською.
