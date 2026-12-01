# Інженерні стандарти проєкту

Діють на весь курс (завдання 1–5). Змінюються лише комітом із поясненням причини.

| Стандарт | Файл | Як захищено |
|---|---|---|
| Формат spec | [spec-format.md](spec-format.md) | рев'ю PR за чеклистом DoD |
| ADR (MADR) | [adr-template.md](adr-template.md) | рев'ю PR; кожне рішення з `adr/` має Consequences |
| Definition of Done | [definition-of-done.md](definition-of-done.md) | чеклист у описі PR |
| Перелік перевірок | [checks.md](checks.md) | git-хуки (`.husky/`), згодом CI |

Принцип: усе, що можна перевірити машиною, перевіряє машина (хук → CI). Решта — чеклист DoD у PR.
