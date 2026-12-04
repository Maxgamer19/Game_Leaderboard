# 02 — Нотатки реалізації (AI) і кандидати в аудит

Що AI зробив за spec §5 і що знайшлося під час роботи. Рішення в дужках — чиї. Топ-3 для `DEFENSE-task4.md` обираю я.

## Середовище AI
- Docker працює; Docker Hub віддавав `429` на `postgres:17-alpine` — образ узято з дзеркала `mirror.gcr.io` і перетеговано локально.
- Пісочниця AI ходить в інтернет через проксі з власним CA: `npm ci` в образі падав `SELF_SIGNED_CERT_IN_CHAIN`. AI локально перетегував `node:24-alpine` на варіант із CA проксі (поза репозиторієм). `Dockerfile` і compose в репозиторії — без прив'язки до середовища AI; на GitHub-раннері це не потрібно.
- На хості AI Node 22, тож husky не працює — команди хуків і джоб CI AI проганяв у контейнері `node:24` (той самий test-образ). `actionlint` завантажити не дозволили; workflow перевірено розбором YAML, `shellcheck` для скриптів і прогоном усіх команд джоб локально. Реальний прогін Actions — лише після push (мій крок).

## Знайдено й виправлено під час роботи (кандидати в топ-3)
1. **Індекси вбивав би `statement_timeout` 5 с.** CLI міграцій з завдання 2 брав пул запитів (`createPool`, `statement_timeout: 5000`), тож на великій таблиці `CREATE INDEX` падав би через 5 с — незалежно від таймаутів Render. Тепер міграції мають власне з'єднання: старт — `lock_timeout` 5 с / `statement_timeout` 60 с, фон — без лімітів (`pool.ts: createMigrationPool`, коміт `feat(db): migrate schema and seed before listen…`). Критерій — spec §5 «Старт контейнера».
2. **Спільний advisory lock для фону й `schema`.** Перша думка — той самий ключ, що й для транзакцій. Тоді година побудови індексу тримала б lock, і `schema` нового деплою впала б по `lock_timeout` → рестарти. Окремий сесійний ключ для `indexes` (`migrate.ts: INDEX_LOCK_KEY`); тест «lock зайнятий → busy».
3. **`IF NOT EXISTS` і INVALID-індекс.** Перервана побудова `CONCURRENTLY` лишає INVALID-індекс, який `IF NOT EXISTS` пропускав би назавжди (запити без індексу, журнал «застосовано»). Раннер видаляє й перебудовує такий індекс; інтеграційний тест відтворює INVALID-індекс через дублікати (spec §5 «Індекси»).
4. **Хибне твердження в ADR.** У чернетці `adr/0014` AI написав, що CI не пропустив би merge-коміт «Merged task3». Насправді текст merge-коміту створюється вже після перевірок PR і джоба `commits` його не бачить — виправлено до коміту: лишати стандартний текст GitHub.
5. **Аудит-PR у `task4` не запустив би CI.** У чернетці `docs/staging-setup.md` аудит-PR відкривалися в `task4`, але `ci.yml` реагує лише на PR у `main` — CI не запустився б узагалі. Етап аудиту перенесено після мерджа task4, PR — у `main`.
6. **Правило `DROP` надто широке.** Перший варіант забороняв будь-який `DROP` у `schema/`, а `ALTER COLUMN … DROP NOT NULL` / `DROP DEFAULT` — розширення (стара версія далі працює). Дозволено; unit-тести на обидва випадки.
7. **`.gitkeep` у `migrations/data/`** — `check:migrations` спершу вважав його міграцією з поганим ім'ям; службові файли (з крапки) пропускаються.

## Перевірено
- `npm test` (Docker): усі рівні зелені, пороги покриття виконано; `npm run mutation` — 96.36% (break 90).
- Старт runtime-контейнера: `schema → seed → listen → indexes у фоні` — `docs/evidence/startup-order.txt`; E2E `/version` = SHA з build-arg.
- `scripts/staging-check.sh` на локальному контейнері: правильний SHA → exit 0; старий SHA → таймаут, exit 1.
- commitlint по діапазону `main..task4` — 0 проблем; контроль на старих комітах («Merged task3», «add DEFENSE for task 3») — помилки `type-empty`/`subject-empty`.
- Аудит-гілки — `docs/evidence/ci-audit-local.txt`.
