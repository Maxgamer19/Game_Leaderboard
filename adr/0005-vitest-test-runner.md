# 0005. Тест-раннер: Vitest

- Status: Accepted
- Date: 2026-11-29
- Deciders: Maksym Horishnii

## Context and Problem Statement
Зараз потрібен мінімальний smoke-тест у pre-push. Далі: unit, інтеграційні й E2E (завдання 3) та мутаційне тестування (Stryker). Раннер варто обрати один раз на весь курс.

## Decision Drivers
- Підтримка Stryker для мутаційного тестування в завданні 3 (головний драйвер).
- Робота з TypeScript без додаткових налаштувань.
- Зрозумілий синтаксис `describe`/`it`/`expect`.

## Considered Options
1. Vitest
2. Вбудований `node:test`

## Decision Outcome
Обрано **Vitest**.

### Consequences
- Добре: у завданні 3 Stryker підключається штатним раннером `@stryker-mutator/vitest-runner`.
- Добре: `.ts`-тести запускаються напряму, є покриття гілок (`--coverage`).
- Погано: ще одна dev-залежність (з Vite всередині) замість вбудованого інструменту.

## Pros and Cons of the Options
### Vitest
- \+ офіційний раннер Stryker; зручні матчери, `it.each`, покриття
- − зовнішня залежність, більша за розміром

### `node:test`
- \+ вбудований у Node, жодних залежностей; знайомий після «чистого» Node
- − Stryker не має для нього штатного раннера (лише повільний command runner, який не бачить окремих тестів)
