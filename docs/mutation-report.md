# Звіт мутаційного тестування — завдання 3

Відтворення: `npm run mutation` (Stryker у Docker, лише unit-модуль; spec §5). HTML/JSON-звіт — `reports/mutation/` (не комітиться). Вивід прогону: [`evidence/mutation-run.txt`](evidence/mutation-run.txt).

| Що мутується | Тести | Мутантів | Вбито | Вижило | Score | Поріг `break` |
|---|---|---|---|---|---|---|
| `src/modules/scores/service.ts`, `src/modules/catalog/service.ts` | `test/unit/scoring.test.ts` (23) | 55 | 53 | 2 | **96.36%** | 90 → ✓ |

In-memory репозиторії не мутуються: це підставка для unit-тесту, а не логіка під тестом (`ai/task3/01-clarifying-questions.md`, відповідь 1).

## Класифікація вижилих

| # | Мутант | Клас | Чому |
|---|---|---|---|
| 1 | `scores/service.ts:10` `b.type === 'monster_killed' && …` → `true && a.monsterId === b.monsterId` | **еквівалентний** | `a` — монстр, тож `a.monsterId` — число. Якщо `b` — рівень, у нього немає поля `monsterId` (`undefined`), і порівняння й так дає `false` → `409`. Тест «монстр → рівень з тим самим id» виконує мутанта і отримує ту саму поведінку. Прибрати перевірку типу з коду не можна: без неї TypeScript не звужує `b` до варіанта з `monsterId`. |
| 2 | `scores/service.ts:11` `b.type === 'level_escaped' && …` → `true && a.levelId === b.levelId` | **еквівалентний** | Симетрично до №1 для рівнів (тест «рівень → монстр з тим самим id»). |

Реальних прогалин серед вижилих немає. Еквівалентність тримається на інваріанті: кожна `ScoredAction` має лише поля свого варіанта. Його забезпечують `toAction` у `scores/http.ts` і репозиторії. Якщо колись з'явиться дія з обома id, мутанти перестануть бути еквівалентними.

## Що виявилося під час налаштування
- Перший запуск упав: `ts.parseConfigFileTextToJson is not a function`. Препроцесор Stryker переписує `tsconfig.json` через API TypeScript, а в TS 7 цього API немає. У `stryker.config.json` задано неіснуючий `tsconfigFile` (`tsconfig.none.json`), тож препроцесор пропускає файл. Наш `tsconfig.json` не має `extends`/`references` поза пісочницею, переписувати нічого не треба. Typescript-checker не використовується з тієї ж причини ([adr/0011](../adr/0011-tests-in-docker-and-mutation-scope.md)).
- Тести, що вбили мутантів на рядках з повідомленнями помилок і логами, перевіряють їх явно: текст помилки — частина тіла відповіді API, а рядок логу `points awarded` — вимога завдання 2 (трасування за `bpId`).
