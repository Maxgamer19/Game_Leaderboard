# Налаштування руками: GitHub, Neon, Render (завдання 4)

Що не можна зробити кодом — кроки в порядку виконання. Рішення: [adr/0012](../adr/0012-staging-render-neon.md), [adr/0014](../adr/0014-ci-cd-github-actions-ghcr.md).

## Етап 1. Перший прогін CI
1. `git push -u origin task4` → GitHub → **Compare & pull request** (`task4` → `main`), заголовок `Task 4: CI/CD and staging`.
2. Вкладка **Checks** у PR: чекаємо 4 зелені джоби `quality`, `commits`, `test`, `mutation` (~5–8 хв). Без першого прогону GitHub не запропонує їх як обов'язкові перевірки.

## Етап 2. Захист `main` (ruleset)
1. **Settings → General → Pull Requests:** лишити ✅ *Allow merge commits*, зняти *Allow squash merging* і *Allow rebase merging*.
2. **Settings → Rules → Rulesets → New ruleset → New branch ruleset:**
   - *Ruleset name*: `main`; *Enforcement status*: **Active**; *Bypass list*: **порожній** (і без себе).
   - *Target branches → Add target → Include default branch*.
   - ✅ *Restrict deletions*, ✅ *Block force pushes*.
   - ✅ *Require a pull request before merging*: *Required approvals* = **0**; *Allowed merge methods* = лише **Merge**.
   - ✅ *Require status checks to pass* → *Add checks*: `quality`, `commits`, `test`, `mutation` (джерело — GitHub Actions).
   - **Create**.
3. Перевірка: у PR `task4` унизу — *Merging is blocked*, поки хоч одна перевірка не зелена; прямий `git push origin main` → `GH013: Repository rule violations`.

## Етап 3. Мердж task4 і перший образ
1. PR `task4` → **Merge pull request** (стандартний текст `Merge pull request #N from …` — не змінювати: власний текст не conventional).
2. **Actions:** CI на `main` (зелений) → автоматично CD. Перший прогін CD опублікує образ і напише warning *RENDER_DEPLOY_HOOK_URL не задано — деплой пропущено* — так і має бути, Render ще не створено.
3. Пакет публічний: профіль GitHub → **Packages → game_leaderboard → Package settings → Change visibility → Public**.

## Етап 4. Neon (Postgres)
1. https://neon.com → Sign up через GitHub (без картки).
2. **Create project**: name `game-leaderboard`, Postgres **17** (Neon за замовчуванням пропонує 18 — змінити на 17, як `postgres:17-alpine` локально й у тестах), region **AWS Europe Central 1 (Frankfurt)**.
3. **Connect** → вимкнути **Connection pooling** (рядок без `-pooler` у хості) → скопіювати рядок `postgresql://…@ep-…eu-central-1.aws.neon.tech/neondb?sslmode=require…`.
   Саме **direct**: сесійний advisory lock і `CREATE INDEX CONCURRENTLY` через транзакційний PgBouncer не працюють.

## Етап 5. Render (сервіс)
1. https://render.com → Sign up через GitHub (без картки).
2. **New → Web Service → Existing Image**: Image URL `ghcr.io/maxgamer19/game_leaderboard:main` → **Connect** (credentials не потрібні — пакет публічний).
3. Name `game-leaderboard-staging`, Region **Frankfurt (EU Central)**, Instance Type **Free**.
4. **Environment Variables:** `DATABASE_URL` = рядок з Neon; `LOG_LEVEL` = `info`. (`PORT` Render задає сам — сервіс його читає.)
5. **Advanced → Health Check Path** = `/health`. **Deploy Web Service.**
6. У логах Render має бути: `schema done` → `seed done` → `Server listening` → `background migrations done` (усі з `bpId`). Відкрити `https://game-leaderboard-staging.onrender.com/version`.
7. **Settings → Deploy Hook** → скопіювати URL (`https://api.render.com/deploy/srv-…?key=…`) — це секрет.

## Етап 6. Секрети GitHub і перший справжній деплой
1. **Settings → Secrets and variables → Actions → Secrets → New repository secret:** `RENDER_DEPLOY_HOOK_URL` = URL з п. 5.7.
2. Там само, вкладка **Variables → New repository variable:** `STAGING_URL` = `https://game-leaderboard-staging.onrender.com` (без `/` у кінці).
3. **Actions → CD → Run workflow** (branch `main`). Крок *Очікування /version == SHA* має завершитися `✓ /version → {"sha":"<SHA мерджа>",…}`, далі `✓ GET /health`, `✓ GET /leaderboard`.
4. Докази → `docs/evidence/cd-staging.txt`: посилання на прогін CD і вивід
   `curl -s https://game-leaderboard-staging.onrender.com/version` поруч із `git rev-parse origin/main`.

Надалі кожен мердж у `main` деплоїться сам: CI (зелений) → CD → `/version` = новий SHA.

## Етап 7. Аудит — 4 зламані PR у `main`
Гілки готові локально (`audit/task4-*`), кожна — один «брудний» коміт поверх `task4`, закомічений з `--no-verify` (хуки обійдено — ловить лише CI). CI запускається лише на PR у `main`, тож PR відкриваємо **після** мерджа task4 — у diff буде тільки зламаний коміт. Деталі — [docs/audit-task4.md](audit-task4.md).
1. `git push origin audit/task4-format audit/task4-failing-test audit/task4-bad-commit audit/task4-destructive-migration`
2. Для кожної — PR у `main`, заголовок `audit: …`, в описі «навмисно зламано, не мерджити».
3. Дочекатися червоного CI → скріни: (а) Checks із червоною джобою, (б) лог кроку з помилкою, (в) *Merging is blocked*. Скріни — у `docs/evidence/audit-task4/`, посилання на прогони — в таблицю `docs/audit-task4.md`.
4. **Close pull request** без мерджа; гілки можна видалити.

---

# Завдання 5 — усе руками **до мерджа**

Зауваження до завдання 4: секрети й дані — до мерджа, щоб перший деплой був автоматичним. Тепер це перевіряє і CI: крок `quality` «Конфіг стейджу задано до мерджа» падає на PR без `RENDER_DEPLOY_HOOK_URL` / `STAGING_URL`.

## Етап 8. Перевірити секрет і змінну (до push)
1. **Settings → Secrets and variables → Actions → Secrets:** є `RENDER_DEPLOY_HOOK_URL` (з завдання 4). Немає — Render → сервіс → **Settings → Deploy Hook** → скопіювати → **New repository secret**.
2. Вкладка **Variables:** є `STAGING_URL` = `https://game-leaderboard-staging.onrender.com` (без `/` у кінці).
3. Нових секретів завдання 5 не потребує: workflow «Staging load» ходить лише по HTTP на `STAGING_URL`.

## Етап 9. Дані для замірів на стейджі (зі своєї машини, до мерджа)
Раннер CI не має доступу до БД — сідую сам. Обидва способи дають ті самі 100 000 гравців (ключі, як у k6); повторний запуск нічого не дублює.

**Основний спосіб — скрипт (потрібен Docker, psql береться з образу):**
1. Neon → проєкт `game-leaderboard` → **Connect** → Connection pooling **вимкнено** → скопіювати рядок (`…eu-central-1.aws.neon.tech/neondb?sslmode=require…`).
2. `npm run load:seed:staging -- "<рядок з Neon>"` (лапки обов'язкові). Очікувано: `гравців load*: 100000` і `індекс рейтингу: ще немає (з'явиться після деплою task5)`.
3. Рядок з паролем нікуди не комітити й не вставляти в GitHub.

**Без Docker — Neon SQL Editor (так засіяв я: Docker у мене немає):**
1. Neon → проєкт `game-leaderboard` → **SQL Editor**, база `neondb` (та сама, що в `DATABASE_URL` Render).
2. Відкрити [`load/seed-neon.sql`](../load/seed-neon.sql), скопіювати **цілком**, вставити → **Run** (локально на Postgres 17 — ~7 с; на Neon Free може бути довше).
3. Останній результат — рядок перевірки: `load_players = 100000`, `load_with_scores = 90000`, `rank_index = ще немає (з'явиться після деплою task5)` (після деплою — `valid`).
   Мій засів 2026-12-11 (до мерджа): `100000 | 90000 | ще немає…` — скрін [`docs/evidence/staging-seed-neon.png`](evidence/staging-seed-neon.png).
4. Файл — той самий `load/seed.sql` з `:players = 100000` і без змінних psql; що вони не розійшлися, перевіряє `test/unit/seed-neon.test.ts`.

## Етап 10. PR і мердж
1. `git push -u origin task5` → PR `task5` → `main`, заголовок `Task 5: performance, ranking library, top-10 page`.
2. Чекати 4 зелені перевірки (`quality`, `commits`, `test`, `mutation`); у `quality` має бути `✓ RENDER_DEPLOY_HOOK_URL і STAGING_URL задано`. Ruleset не міняється — імена джобів ті самі.
3. **Merge pull request** (стандартний текст merge-коміту не змінювати).
4. **Actions → CD** запуститься сам після зеленого CI на `main`: образ → deploy hook → `✓ /version → {"sha":"<SHA мерджа>"…}` → smoke. Це і є перший автоматичний деплой — посилання на прогін зберегти.
5. Render → **Logs**: після `Server listening` — `background migrations done` з `indexes/0002_player_scores_rank_full.sql` (індекс будується `CONCURRENTLY`, сервіс уже працює).

## Етап 11. Контрольний прогін на стейджі (після мерджа)
1. **Actions → Staging load → Run workflow** (branch `main`, за замовчуванням 2 RPS × 60s).
2. Крок «Стейдж прокинувся…» чекає `/version == SHA main` (безкоштовний Render прокидається ~1 хв).
3. **Summary** прогону: таблиця k6 (`board_public`, `board_me`) з `/version` і Lighthouse сторінки топ-10; артефакт `staging-load-<sha>` — повні звіти (HTML Lighthouse відкривається в браузері).
4. За бажанням — https://pagespeed.web.dev → URL стейджу → Mobile (скрін).
5. Посилання на прогони CD і «Staging load» — у `DEFENSE-task5.md` (розділ «Перевірка»).

## Етап 12. Прогін №2 — розклад часу на стейджі (гілка `task5-audit`, до її мерджа)
Після прогону №1 (`docs/perf-task5.md` §3) workflow вміє розкладати час на мережу й сервер. Запуск з гілки можливий, бо workflow уже є в `main`:
1. `git push -u origin task5-audit`.
2. **Actions → Staging load → Run workflow** → *Use workflow from*: `task5-audit`; `sha` = `1c01129d90a95b2bb4001ebd3516c07de0ff8ebe` (повний SHA, що зараз на стейджі — `/version`); решта за замовчуванням (2 RPS × 300s, ~7 хв).
3. Summary: таблиця k6 з `n` і фазами, «Звідки час: раннер → стейдж» (місце раннера, `/health` і `/leaderboard` по TCP / TLS / очікування), Lighthouse. Скрін Summary → `docs/evidence/staging-task5/`, посилання — мені, щоб заповнити `docs/perf-task5.md` §3.
