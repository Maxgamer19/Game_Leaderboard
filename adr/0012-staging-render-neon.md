# 0012. Стейдж: Render (сервіс з Docker-образу) + Neon (Postgres)

- Status: Accepted
- Date: 2026-12-04
- Deciders: Maksym Horishnii

## Context and Problem Statement
Завдання 4: після мерджа в `main` сервіс сам деплоїться на стейдж і доступний з інтернету. Потрібні Postgres і деплой Docker-образу без SSH з GitHub Actions; раннер CI не має доступу до БД стейджу, міграції — на старті контейнера. Бюджету немає, банківську картку давати не хочу. Варіанти зібрав AI (тарифи перевірено пошуком 2026-12-04, `ai/task4/01-clarifying-questions.md`), вибір — мій.

## Decision Drivers
- Без картки й без оплати; БД не повинна зникнути до кінця курсу (завдання 5 працює на тому ж стейджі).
- Деплой готового образу (того самого, що проходить E2E у `npm test`) по HTTPS, без SSH.
- Blue-green: нова версія не отримує трафік, доки не готова.
- Мінімум ручного налаштування — я раніше не працював з хмарою.

## Considered Options
1. **A.** Render Free web service (image-backed, образ з GHCR, deploy hook з `imgURL`) + Neon Free Postgres.
2. **B.** Render Free web service + Render Free Postgres.
3. **C.** Azure for Students: Container Apps + Azure Database for PostgreSQL.

## Decision Outcome
Обрано **A**: обидва сервіси без картки, Neon Free — постійний план (не тріал), Render сам дає zero-downtime деплой за health check.

Налаштування: Render — регіон Frankfurt, `healthCheckPath: /health`, автодеплой вимкнено (деплоїть лише CD); Neon — регіон Frankfurt, **direct** connection string (не pooler) у `DATABASE_URL`, бо сесійний advisory lock і `CREATE INDEX CONCURRENTLY` не працюють через транзакційний PgBouncer. Кроки руками — [docs/staging-setup.md](../docs/staging-setup.md).

### Consequences
- Добре: деплой = HTTPS-виклик deploy hook (секрет у GitHub), без SSH; раннер не бачить `DATABASE_URL`.
- Добре: Render не перемикає трафік, доки `/health` нової версії не відповість 2xx; не відповіла за 15 хв — деплой скасовано, працює стара (це і є blue-green на рівні одного сервісу).
- Погано: Free-сервіс засинає після 15 хв простою, перший запит після сну — ~30–60 с (CD чекає до 15 хв). Для навантажувального тесту завдання 5 це треба враховувати (прогрів перед вимірами).
- Погано: Neon засинає після 5 хв простою — перше з'єднання повільніше (`connect_timeout` 5–10 с вистачає); ліміти 1 GB і 100 CU-годин на місяць.
- Погано: Render Free — 0.1 CPU / 512 MB: цифри завдання 5 будуть цифрами слабкої машини, а не «продакшну».
- Погано: Prod поза обсягом; той самий образ і той самий `CMD` пішли б на prod без змін, але це не перевірено.

## Pros and Cons of the Options
### A. Render + Neon
- \+ без картки; Neon Free постійний
- \+ готовий образ з GHCR через deploy hook; zero-downtime за health check
- − два провайдери, дві панелі; холодні старти в обох

### B. Render + Render Postgres
- \+ одна панель, найпростіше
- − безкоштовна БД Render — 1 GB і **30 днів**: закінчилася б під час завдання 5

### C. Azure for Students
- \+ ревізії Container Apps з явним перемиканням трафіку — «справжній» blue-green; OIDC-логін з Actions
- − значно складніше налаштування (resource group, registry, identity, мережа БД)
- − Postgres витрачає студентський кредит $100; потрібна університетська пошта

Відкинуто без детального розгляду: Koyeb (з 2026 вимагає картку), Fly.io (картка).
