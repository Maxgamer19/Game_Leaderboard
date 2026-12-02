DEFENSE - Завдання 2: Робочий застосунок (прототип --> БД)

Я реалізував основні сценарії спершу на статичних даних,потім замінив реальною роботою з бд а саме: реєстрація,подія,таблиця з використанням ШІ, промпти й мої відповіді - ai/task2/


Топ 3 проти spec:

*Помітив що spec казав рівно 2 запити а для GET /leaderboard тест перевірив 3. Виправили spec, коміт d198dde та слід ai/task2/02-spec-review.md.

*Ші помітив,що реєстрація писала в чужу табл player_scores,тим часом порушуючи правило меж, плюс ключ міг бути загублений при таймауті. Тому виправили і відтепер пише тільки в players, а ключ генерує гра. Коміти 5cb5a6e та 33c1f73,adr/0010-client-generated-api-key.md, слід ai/task2/01-clarifying-questions.md.

*Ші помітив,що ключ вже зайнятим іншим ніком давав би 500, а Spec цього не описував,виправлено через 409 API_KEY_TAKEN.Коміт 6fc96d7,потім код 3540249.

Ключове рішення:
Загалом ключовим рішенням було це голий SQL через postgres.js без ORM. Альтернатива була це ORM.Причина була,що так рекомендувало завдання та і не треба вчити ORM.
adr/0007-postgres-driver-without-orm.md

Перевірка(проганялась через ШІ):
npm run test:scenarios --> 76 тестів,усі сценарії на статичних даних і на PostgreSQL.
npm run check:boundaries --> SQL тільки в *.pg.ts, доказом є docs/evidence/boundaries-sql-in-service.txt.
збої бд: docs/evidence/db-failure.txt.
лог одного запиту по bpId: docs/evidence/log-post-events.txt
Аудит: docs/audit-task2.md
SHA останнього коміта: d198dde
Здача:
Посилання на PR: https://github.com/Maxgamer19/Game_Leaderboard/pull/3
