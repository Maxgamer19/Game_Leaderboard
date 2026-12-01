# 0003. Форматтер і лінтер: Biome

- Status: Accepted
- Date: 2026-11-29
- Deciders: Maksym Horishnii

## Context and Problem Statement
Потрібні єдиний стиль коду (форматтер) і статичний аналіз (лінтер), які запускаються в pre-commit і згодом у CI (завдання 4). Досвіду з цими інструментами в мене немає — писав лише на «чистому» Node.

## Decision Drivers
- Один інструмент і один конфіг — мені так зручніше (головний драйвер).
- Швидкість у pre-commit.
- Перевірка лише staged-файлів без додаткового `lint-staged`.

## Considered Options
1. Biome
2. ESLint + Prettier

## Decision Outcome
Обрано **Biome** (`biome.json`, `preset: recommended` + `noExplicitAny`, `useImportType`, `useNodejsImportProtocol` як помилки). Область — код і JSON; Markdown виключено (`files.includes`).

### Consequences
- Добре: `biome check` одночасно перевіряє формат, лінт і порядок імпортів; `--staged` замінює `lint-staged`.
- Погано: у Biome немає правил з урахуванням типів TS (напр. забутий `await` — `no-floating-promises` з typescript-eslint). Частково компенсує `tsc --noEmit` (strict); якщо таких багів стане багато — переглянути рішення.
- Погано: Markdown не форматується: з версії 2.6 Biome уміє, але документи — проза, а `ai/` містить дослівні цитати, які форматтер не має змінювати.
- Погано: Biome не перевіряє межі модулів за нашою схемою — для цього окрема перевірка (ADR 0006).

## Pros and Cons of the Options
### Biome
- \+ одна утиліта, один конфіг, дуже швидкий
- \+ `--staged` з коробки
- − менше правил, немає type-aware лінту

### ESLint + Prettier
- \+ індустріальний стандарт, найбільше правил і плагінів, type-aware правила
- − два інструменти, кілька конфігів і плагінів, які треба узгоджувати між собою; повільніше
