# Аудит завдання 4: CI справді падає й блокує мердж

Мета (task.md): навмисно зламати й показати, що CI червоний, а мердж заблоковано. Чотири порушення — по одному на кожен вид перевірки (моє рішення, `ai/task4/01-clarifying-questions.md`, п.10). Кожна гілка — **один** коміт поверх `task4`, закомічений з `git commit --no-verify`: локальні хуки обійдено, тож ловить саме CI (хуки — зручність розробника, CI — гарантія).

| # | Гілка | Що зламано | Яка перевірка має впасти (джоба → крок) | Прогін CI · скрін |
|---|---|---|---|---|
| 1 | `audit/task4-format` | `health.ts`: подвійні лапки, без пробілів — порушення формату Biome | `quality` → *Формат + лінт (Biome)* | [PR #6](https://github.com/Maxgamer19/Game_Leaderboard/pull/6) · [checks](evidence/audit-task4/1-format-pr.png) · [merge blocked](evidence/audit-task4/1-format-merge-blocked.png) |
| 2 | `audit/task4-failing-test` | `catalog/service.ts`: за вбивство монстра рахуються очки **рівня** з тим самим id (реалістична помилка гілок тернарника) | `quality` → *Unit*; `test` (unit/integration/E2E); `mutation` | [PR #8](https://github.com/Maxgamer19/Game_Leaderboard/pull/8) · [checks](evidence/audit-task4/2-failing-test-pr.png) · [merge blocked](evidence/audit-task4/2-failing-test-merge-blocked.png) |
| 3 | `audit/task4-bad-commit` | зміна README з повідомленням `updated readme` (не Conventional Commits) | `commits` → *Conventional Commits* (інші джоби зелені) | [PR #7](https://github.com/Maxgamer19/Game_Leaderboard/pull/7) · [checks](evidence/audit-task4/3-bad-commit-pr.png) · [merge blocked](evidence/audit-task4/3-bad-commit-merge-blocked.png) |
| 4 | `audit/task4-destructive-migration` | `schema/0002_drop_nickname.sql`: `ALTER TABLE players DROP COLUMN nickname` — ламає стару версію під час blue-green | `quality` → *Міграції лише розширяючі*; `test` (сервіс без колонки) | [PR #9](https://github.com/Maxgamer19/Game_Leaderboard/pull/9) · [checks](evidence/audit-task4/4-destructive-migration-pr.png) · [merge blocked](evidence/audit-task4/4-destructive-migration-merge-blocked.png) |

## Результат у CI (2026-12-04)

| PR | Очікувалось (таблиця вище) | Факт | Мердж |
|---|---|---|---|
| #6 format | `quality` | ✗ `quality`; ✓ `commits`, `test`, `mutation` | заблоковано |
| #8 failing-test | `quality`, `test`, `mutation` | ✗ `quality`, `test`, `mutation`; ✓ `commits` | заблоковано |
| #7 bad-commit | `commits` | ✗ `commits`; ✓ `quality`, `test`, `mutation` | заблоковано |
| #9 destructive-migration | `quality`, `test` | ✗ `quality`, `test`; ✓ `commits`, `mutation` | заблоковано |

Усі 4 PR: *Some checks were not successful*, перевірки позначені *Required*, кнопка *Merge pull request* неактивна. Факт збігся з очікуваним у кожному рядку. PR закрито без мерджа.

### Чому на #8 і #9 впала не одна джоба
Питання автора: AI писав, що локально «падає лише очікувана перевірка», а на #8 червоні три джоби, на #9 — дві. Логи CI AI прочитати не зміг: API GitHub вимагає прив'язаного акаунта, а сторінка checks віддала rate limit. Тому причини встановлено з `ci.yml` і повтором тих самих кроків локально.

**#8 (`quality`, `test`, `mutation`) — одна помилка в коді, три джоби, що запускають ті самі unit-тести:**
- `quality` — останній крок *Unit (без Docker)* = `npm run test:unit`. Це не лінт: джоба повторює хуки, а `pre-push` теж ганяє unit. Перші кроки (Biome, типи, межі, міграції, збірка, smoke) зелені, падає саме *Unit* (`pointsFor`: «monsterId: 0 → 3 очки» отримує очки рівня 0). Те саме показав локальний прогін (`evidence/ci-audit-local.txt`: у `quality` червоний лише рядок *unit*). Неточним був підсумок AI у чаті «падає лише очікувана перевірка». Таблиця вище від початку очікувала для #2 усі три джоби.
- `test` — `npm test` ганяє в Docker усі рівні, включно з тими самими unit, сценаріями §4 і E2E (локально 21 failed / 153 passed).
- `mutation` — Stryker спершу робить *initial test run* unit-тестів на **незміненому** коді, і якщо хоч один тест червоний, зупиняється з `ConfigError: There were failed tests in the initial test run` (повторено локально, exit 1). Мутантів не створено: оцінювати силу тестів на коді, де вони вже падають, немає сенсу.

Це свідома ціна дизайну: unit у `quality` — швидкий сигнал (~20 с, без Docker), `test` — повний прогін на реальній БД, `mutation` — якість тестів. Дублювання прогону unit — плата за те, що кожна джоба самодостатня й показує свою причину.

**#9 (`quality`, `test`) — статична перевірка і реальний наслідок тієї ж проблеми:**
- `quality` падає на кроці *Міграції лише розширяючі*: `✗ migrations/schema/0002_drop_nickname.sql: DROP ламає стару версію`. Кроки GitHub Actions виконуються послідовно, тож *Збірка*, *Smoke*, *Unit* — skipped (повторено локально в тому самому порядку). Локальне демо ганяє всі кроки без зупинки, тому там вони ✓.
- `test` падає, бо `npm test` застосовує **всі** міграції (разом із `0002`) до свіжої тестової БД, а код далі читає й пише `players.nickname`. Реєстрація, події й leaderboard отримують `column "nickname" does not exist` → 500 (локально 12 failed / 131 passed / 31 skipped: сценарні тести, що залежать від реєстрації, пропускаються). Саме так зламалася б на стейджі **стара версія** під час blue-green: нова схема вже без колонки, а трафік ще йде на старий код. Отже `test` — живий доказ того, що `check:migrations` ловить статично за 12 с.
- `mutation` зелений: Stryker ганяє лише unit-модуль на in-memory репозиторіях, де міграцій і БД немає.

## Що очікувалось для кожного PR
Для кожного PR у `main` очікується: статус ✗, повідомлення *Merging is blocked — required status checks have not succeeded* і неактивна кнопка мерджа (ruleset без bypass, `docs/staging-setup.md`, етап 2). Після скріну PR закривається без мерджа.

## Локальне відтворення (до push)
Ті самі команди, що в джобах CI, на кожній гілці — [evidence/ci-audit-local.txt](evidence/ci-audit-local.txt): для кожної гілки падає саме очікувана перевірка, а контроль (`task4`) — зелений.

## Що ще перевірено
- Блокування мерджа без зеленого CI: ruleset із 4 обов'язковими перевірками; прямий push у `main` відхиляється (`GH013`).
- Деплой не стається з червоного CI: `cd.yml` запускається лише при `workflow_run.conclusion == success` і `event == push`.
- CD доводить деплой: `scripts/staging-check.sh` падає, якщо `/version` за 15 хв не повернув SHA мерджа (перевірено локально на контейнері: правильний SHA → exit 0, старий → таймаут, exit 1).
