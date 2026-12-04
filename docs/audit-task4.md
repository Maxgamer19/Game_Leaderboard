# Аудит завдання 4: CI справді падає й блокує мердж

Мета (task.md): навмисно зламати й показати, що CI червоний, а мердж заблоковано. Чотири порушення — по одному на кожен вид перевірки (моє рішення, `ai/task4/01-clarifying-questions.md`, п.10). Кожна гілка — **один** коміт поверх `task4`, закомічений з `git commit --no-verify`: локальні хуки обійдено, тож ловить саме CI (хуки — зручність розробника, CI — гарантія).

| # | Гілка | Що зламано | Яка перевірка має впасти (джоба → крок) | Прогін CI · скрін |
|---|---|---|---|---|
| 1 | `audit/task4-format` | `health.ts`: подвійні лапки, без пробілів — порушення формату Biome | `quality` → *Формат + лінт (Biome)* | _посилання_ · `evidence/audit-task4/1-*.png` |
| 2 | `audit/task4-failing-test` | `catalog/service.ts`: за вбивство монстра рахуються очки **рівня** з тим самим id (реалістична помилка гілок тернарника) | `quality` → *Unit*; `test` (unit/integration/E2E); `mutation` | _посилання_ · `evidence/audit-task4/2-*.png` |
| 3 | `audit/task4-bad-commit` | зміна README з повідомленням `updated readme` (не Conventional Commits) | `commits` → *Conventional Commits* (інші джоби зелені) | _посилання_ · `evidence/audit-task4/3-*.png` |
| 4 | `audit/task4-destructive-migration` | `schema/0002_drop_nickname.sql`: `ALTER TABLE players DROP COLUMN nickname` — ламає стару версію під час blue-green | `quality` → *Міграції лише розширяючі*; `test` (сервіс без колонки) | _посилання_ · `evidence/audit-task4/4-*.png` |

Для кожного PR у `main` очікується: статус ✗, повідомлення *Merging is blocked — required status checks have not succeeded* і неактивна кнопка мерджа (ruleset без bypass, `docs/staging-setup.md`, етап 2). Після скріну PR закривається без мерджа.

## Локальне відтворення (до push)
Ті самі команди, що в джобах CI, на кожній гілці — [evidence/ci-audit-local.txt](evidence/ci-audit-local.txt): для кожної гілки падає саме очікувана перевірка, а контроль (`task4`) — зелений.

## Що ще перевірено
- Блокування мерджа без зеленого CI: ruleset із 4 обов'язковими перевірками; прямий push у `main` відхиляється (`GH013`).
- Деплой не стається з червоного CI: `cd.yml` запускається лише при `workflow_run.conclusion == success` і `event == push`.
- CD доводить деплой: `scripts/staging-check.sh` падає, якщо `/version` за 15 хв не повернув SHA мерджа (перевірено локально на контейнері: правильний SHA → exit 0, старий → таймаут, exit 1).
