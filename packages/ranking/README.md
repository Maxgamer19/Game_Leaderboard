# @game-leaderboard/ranking

Рейтинг гравців для Game_Leaderboard (завдання 5, [adr/0017](../../adr/0017-ranking-library-di.md)): типізований контракт, сервіс «топ + моє місце» і дві реалізації сховища. Ядро не знає реалізацій, бібліотека не знає застосунку — усе зовнішнє приходить через DI.

```ts
import { createRanking } from '@game-leaderboard/ranking';
import { createPgRankingStore } from '@game-leaderboard/ranking/pg';

const ranking = createRanking({
  store: createPgRankingStore({ sql: () => pool, retry: withRetry }), // пул і ретраї — застосунку
  viewerId: () => currentPlayer()?.id ?? null, // хто дивиться
  log: () => requestLogger, // логер, прив'язаний до bpId
});
const { top, me } = await ranking.view();
```

| Вхід | Що | Залежності |
|---|---|---|
| `.` | `createRanking`, типи `RankingView`, `RankingEntry`, `PlayerRank`, порт `RankingStore` | немає |
| `./pg` | `createPgRankingStore({ sql, retry? })` — SQL за індексом `player_scores_rank_full_idx` | `postgres` (лише тип, peer) |
| `./memory` | `createMemoryRankingStore(source)` — прототип і тести | немає |

**Порядок (інваріант порту):** очки DESC → хто раніше набрав → `player_id`; гравці з 0 очок — у кінці за `id` (монотонний UUIDv7 = порядок реєстрації). SQL-реалізація спирається на `total_score ≥ 1` у `player_scores`.

Збірка: `npm run build -w @game-leaderboard/ranking` → `dist/*.js` + `*.d.ts`. У розробці й тестах застосунок бере `src/*.ts` за умовою експорту `source`. Тести: unit — `test/` (100% ядра й memory), SQL — `test/integration/leaderboard.pg.test.ts` застосунку. Межі — `npm run check:boundaries`.
