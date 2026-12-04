# 0014. CI/CD: GitHub Actions, ruleset на main, образ у GHCR, деплой через deploy hook

- Status: Accepted
- Date: 2026-12-04
- Deciders: Maksym Horishnii

## Context and Problem Statement
Завдання 4: CI перевіряє стиль, лінт, збірку, тести й conventional commits; мердж у `main` без зеленого CI заблоковано; коміт у `main` автоматично деплоїться на стейдж. Раннер CI не має доступу до БД стейджу і не ходить на машину по SSH. Мій промпт: CI проганяє те саме, що хуки й `npm test`.

## Decision Drivers
- Репозиторій на GitHub; перевірки вже є як npm-скрипти й Docker-прогін (`npm test`, `npm run mutation`).
- На стейдж має піти той самий образ, що пройшов E2E, і саме після зеленого CI.
- Я один у проєкті: апрув власного PR неможливий.
- Безкоштовно для публічного репозиторію.

## Considered Options
1. **CI:** GitHub Actions — інших CI не розглядав (репо на GitHub, Actions безкоштовні для публічних репо; рішення без глибокого аналізу).
2. **Захист `main`:** ruleset (PR + обов'язкові перевірки + без force-push/видалення, без обходу) з (a) merge commit або (b) squash.
3. **Доставка на Render:** (A) Render сам збирає Dockerfile з git (auto-deploy); (B) CI збирає образ → GHCR → deploy hook з `imgURL=<image>:<sha>`.

## Decision Outcome
- **CI** `.github/workflows/ci.yml`: джоби `quality` (Biome, типи, межі, `check:migrations`, збірка, smoke, unit), `commits` (commitlint кожного коміту PR), `test` (`npm test`), `mutation` (`npm run mutation`). Імена джобів = обов'язкові перевірки ruleset.
- **Ruleset** на `main`: лише через PR, 4 перевірки зелені, 0 апрувів, без force-push і видалення, bypass list порожній (і для адміна); метод мерджа — **лише merge commit** (a): історія комітів зберігається (DoD цінує реалістичну історію), commitlint перевіряє кожен коміт, а merge-коміт GitHub («Merge pull request #…») commitlint ігнорує сам. Текст merge-коміту створюється вже після перевірок PR і CI його не бачить — тому лишаю стандартний текст GitHub, а не власний на кшталт «Merged task3» (він не conventional).
- **CD** `.github/workflows/cd.yml` (B): `workflow_run` після CI на push у `main` (+ `workflow_dispatch`) → образ `runtime` з `GIT_SHA` → `ghcr.io/maxgamer19/game_leaderboard:<sha>` (публічний пакет) → `curl` deploy hook з `imgURL` → `scripts/staging-check.sh`: `/version == sha`, `/health`, `/leaderboard`.

### Consequences
- Добре: деплоїться рівно той SHA, для якого CI зелений; `/version` доводить, що він живий на стейджі (і знадобиться в завданні 5).
- Добре: CI = ті самі команди, що локально (`npm test`, `npm run mutation`) — розбіжність «у мене працює» виключена Docker-ом.
- Добре: хуки обходяться `--no-verify`, CI — ні: аудит показує це на 4 зламаних PR.
- Погано: секрет deploy hook дає право деплоїти будь-який образ; регенерувати при витоку (Render → Settings).
- Погано: CI на push у `main` повторює прогін PR (~5 хв) перед деплоєм — плата за «деплой лише після зеленого CI на тому самому коміті».
- Погано: `workflow_run` бере файл `cd.yml` з `main` — зміни CD перевіряються лише після мерджа.
- Погано: GHCR-пакет після першого push приватний — його треба один раз зробити публічним вручну.

## Pros and Cons of the Options
### (a) Merge commit
- \+ зберігає історію ітерацій; commitlint бачить кожен коміт
- − гілка `main` нелінійна

### (b) Squash
- \+ лінійна історія, один коміт на PR
- − губиться історія роботи всередині PR; перевіряти довелося б заголовок PR, а не коміти

### (A) Render збирає з git
- \+ нічого не треба публікувати в реєстр
- − Render збирав би свій образ — не той, що пройшов E2E; деплой ішов би з коміту, а не після зеленого CI цього коміту, без контролю з боку CI

### (B) Образ з CI → GHCR → deploy hook
- \+ той самий образ, що в E2E; деплой керується з CI; HTTPS без SSH
- − треба реєстр (GHCR безкоштовний) і секрет hook-а
