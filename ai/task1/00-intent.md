# 00 — Вхідний промпт (написано власноруч)

Інструмент: Claude (агентний режим, Claude Code). Дата: 2026-11-29.

Додано до промпту: `task.md` (умови завдань 1–5), `README.md` (опис ідеї), `Definition_of_Done_з_AI.docx`.

Мій промпт дослівно (оригінальна мова — російська):

> Создаю свою таблицу счета для игроков в игре на node+ Fastify, подробнее за этим Readme https://github.com/Maxgamer19/Game_Leaderboard/blob/main/README.md также вот задание нужные для проекта. Делаем сейчас только задание 1,другие для контекста. Также пишем сразу на typescript чтобы не переводить в пятом.И перед тем как писать spec.md , задай мне уточняющие вопросы. Код не начинай делать пока spec не закоммичен.

Мій опис наміру (README.md, написано власноруч до роботи з AI):

> This is leaderboard for my future game in a style of Backrooms.
> System will use score to place player in right positions and they will see then who is in top.
> Score is accrued from different actions and game sends player actions to the server
> The player will see top 10 people and him in the bottom if he is not included in first 10.Game is still not released and temporarily there will not be anti-cheat against hackers that want manipulate leaderboard.
> Stack will include Node + Fastify because of manual validation, routing and parsing on basic node and fast performance in general.
