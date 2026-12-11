Тривалість профілю: 72.1 с; семплів: 61825.

| Головний потік | час | частка |
|---|---|---|
| очікування (idle: I/O, БД, мережа) | 69.7 с | 96.6% |
| CPU — JS і рантайм | 2.3 с | 3.2% |
| CPU — збирач сміття | 0.2 с | 0.2% |

**CPU за областями коду** (self time, без idle):

| Область | частка CPU |
|---|---|
| node:internal | 30.7% |
| (V8/рантайм) | 21.3% |
| postgres | 13.5% |
| pino | 6.4% |
| fastify | 6.3% |
| ajv | 2.8% |
| dist/shared/db/query-log.js | 1.3% |
| find-my-way | 1.0% |
| sonic-boom | 0.9% |
| dist/shared/http/request-context.js | 0.6% |
| dist/shared/uuid.js | 0.6% |
| dist/shared/http/auth.js | 0.4% |

**Топ-15 функцій за self time:**

| Функція · файл | частка CPU |
|---|---|
| `writeBuffer · (V8/рантайм):0` | 7.3% |
| `writeString · (V8/рантайм):0` | 4.5% |
| `writeUtf8String · (V8/рантайм):0` | 3.8% |
| `wrapSafe · node:internal:1831` | 3.3% |
| `bindings · pino:180` | 2.4% |
| `runMicrotasks · (V8/рантайм):0` | 1.6% |
| `randomFillSync · node:internal:166` | 1.3% |
| `checkInt · node:internal:64` | 1.3% |
| `asyncEnd · dist/shared/db/query-log.js:21` | 1.0% |
| `resolveExports · node:internal:744` | 0.9% |
| `validate · ajv:140` | 0.9% |
| `epochTime · pino:5` | 0.8% |
| `(anonymous) · (V8/рантайм):0` | 0.8% |
| `parserOnHeadersComplete · node:internal:77` | 0.7% |
| `dispatch · postgres:903` | 0.7% |
