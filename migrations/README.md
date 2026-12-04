# Міграції

Власний раннер (`src/shared/db/migrate.ts`, [adr/0009](../adr/0009-own-migration-runner.md)). Кроки виконуються в порядку й окремо:

| Крок | Що | Коли в контейнері (`Dockerfile`, [adr/0013](../adr/0013-migrations-on-start-background-indexes.md)) | Правило (`npm run check:migrations`) |
|---|---|---|---|
| `schema` | структура (блокуючі зміни: таблиці, колонки, обмеження) | до `listen`, `lock_timeout` 5 с | лише розширяючі: без `DROP`, `RENAME`, зміни типу, `SET NOT NULL`, `TRUNCATE`, `CREATE INDEX` |
| `seed` | довідники (ідемпотентні upsert) | до `listen`, після `schema` | без DDL |
| `data` | оновлення даних (неблокуючі, **малими батчами**: файл — одна транзакція) | у фоні після `listen` | без DDL |
| `indexes` | індекси (на великій базі — до години) | у фоні після `data`, поза транзакцією | рівно один `CREATE [UNIQUE] INDEX CONCURRENTLY IF NOT EXISTS <name> ON …` |

Локально: `npm run db:migrate` (усі кроки) і `npm run db:seed`; окремо — `npm run db:migrate:schema`, `npm run db:migrate:background` (`data` → `indexes`).

Файли `NNNN_назва.sql` виконуються за іменем, кожен в окремій транзакції (крім `indexes` — `CONCURRENTLY` поза транзакцією, під сесійним advisory lock; INVALID-індекс після перерваної побудови перебудовується); застосовані записуються в `schema_migrations` з checksum — змінений застосований файл зупиняє міграцію. Нові зміни — лише новими файлами.

**Blue-green:** поки нова версія мігрує й прогрівається, стара обслуговує трафік уже на новій схемі. Тому зміни — expand/contract: спершу розширення (нова колонка nullable, новий індекс), код нової версії, і лише окремим пізнішим релізом — прибирання старого (contract; зараз поза обсягом, `check:migrations` його не пропустить).
