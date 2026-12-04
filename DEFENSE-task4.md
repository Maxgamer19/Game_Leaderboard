DEFENSE - Завдання 4: CI/CD і розгортання

Я реалізував CI, що блокує мердж, і CD на стейдж. CI на GitHub Actions блокував мердж через ruleset який я встановив.CD в свою чергу після merge образ йшов у GHCR.Render деплоє через hook,а CD чекає /version == SHA і робить smoke.Стейдж є: https://game-leaderboard-staging.onrender.com. Працював з ШІ,слід ai/task4/.

Топ 3 проти spec:

*Я помітив,що Neon по дефолту поставив мені Postgres 18 коли spec потребує 17, тому прийшлося перестворювати проект на Postgres 17.Доказом є ai/task4/02-implementation-notes.md, docs/staging-setup.md.

*Я помітив,що в PR #8 впав неочікувано quality,хоча локально обіцяв ШІ тільки передбачену перевірку. Потім виявилось що він помилився у виразі і не уточнив що впаде на рівні quality через unit-test,я це перепровірив і дійсно так,ось скрін: docs/evidence/audit-task4/pr8-quality-unit-step.png та доказ: docs/audit-task4.md

*ШІ помітив, що міграції до старту сервера з індексами давали б цикл таймаут потім падіння а потім рестарт. А відтепер структура і seed йдуть до старту, а індекси фоном через CONCURRENTLY,доказом є коміт 7ab5af7.Cлід: ai/task4/02-implementation-notes.md.Також більш розписано у ADR 0013 - adr/0013-migrations-on-start-background-indexes.md

Ключове рішення: Загалом моїм ключовим рішенням був вибір Render + Neon. Головною причиною що достойних конкурентів нема так як усі інші або база вмирає за 30 днів,або якийсь небудь Azure for Students занадто складний, а Render є безкоштовний і без підвязання карти,база постійна,а blue-green дає сама платформа.ADR: adr/0012-staging-render-neon.md

Перевірка(проганялась власноруч на GitHub Actions і Render + локальні тести у ШІ):
PR №6–№9 червоні, merge заблоковано, скріншоти у docs/evidence/audit-task4/.
запуск CD:https://github.com/Maxgamer19/Game_Leaderboard/actions/runs/47352266331.
/version → b947109…, builtAt 14:17;
render хука: docs/evidence/render-deploy-hook.png. docs/evidence/cd-staging.txt.

Посилання на PR: https://github.com/Maxgamer19/Game_Leaderboard/pull/10
