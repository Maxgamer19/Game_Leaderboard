Тривалість профілю: 72.1 с; семплів: 59631.

| Головний потік | час | частка |
|---|---|---|
| очікування (idle: I/O, БД, мережа) | 68.9 с | 95.6% |
| CPU — JS і рантайм | 3.0 с | 4.2% |
| CPU — збирач сміття | 0.2 с | 0.2% |

**CPU за областями коду** (self time, без idle):

| Область | частка CPU |
|---|---|
| (V8/рантайм) | 30.1% |
| node:internal | 29.3% |
| postgres | 9.8% |
| fastify | 5.3% |
| pino | 5.1% |
| ajv | 2.2% |
| dist/modules/leaderboard/repo.pg.js | 1.1% |
| find-my-way | 0.9% |
| dist/shared/db/query-log.js | 0.8% |
| sonic-boom | 0.8% |
| dist/shared/http/request-context.js | 0.7% |
| dist/modules/players/service.js | 0.4% |

**Топ-15 функцій за self time:**

| Функція · файл | частка CPU |
|---|---|
| `writeBuffer · (V8/рантайм):0` | 13.5% |
| `writeString · (V8/рантайм):0` | 6.9% |
| `writeUtf8String · (V8/рантайм):0` | 4.5% |
| `wrapSafe · node:internal:1831` | 3.2% |
| `bindings · pino:180` | 1.8% |
| `runMicrotasks · (V8/рантайм):0` | 1.3% |
| `randomFillSync · node:internal:166` | 1.0% |
| `onStreamRead · node:internal:171` | 1.0% |
| `compileSourceTextModule · node:internal:317` | 0.9% |
| `runPreParsing · fastify:679` | 0.8% |
| `(anonymous) · node:internal:1` | 0.8% |
| `asJson · pino:123` | 0.7% |
| `asyncEnd · dist/shared/db/query-log.js:21` | 0.7% |
| `(anonymous) · dist/modules/leaderboard/repo.pg.js:8` | 0.7% |
| `parserOnHeadersComplete · node:internal:77` | 0.7% |
