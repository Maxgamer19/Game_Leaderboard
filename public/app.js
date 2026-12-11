// Сторінка топ-10 (spec §4, завдання 5): дані — з публічного GET /leaderboard, оновлення кожні 15 с.
const TOP_SIZE = 10;
const board = document.getElementById('board');
const status = document.getElementById('status');

async function load() {
  try {
    const res = await fetch('/leaderboard', { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { top } = await res.json();
    render(top);
    status.textContent = `Оновлено: ${new Date().toLocaleTimeString('uk-UA')}`;
  } catch {
    status.textContent = 'Не вдалося завантажити таблицю — спробуємо ще раз за 15 с';
  }
}

/** Рівно TOP_SIZE рядків (порожні — якщо гравців менше): висота таблиці не змінюється. Нік — лише textContent. */
function render(top) {
  const rows = [];
  for (let i = 0; i < TOP_SIZE; i++) {
    const entry = top[i];
    const tr = document.createElement('tr');
    for (const value of entry ? [entry.rank, entry.nickname, entry.totalScore] : ['', '', '']) {
      const td = document.createElement('td');
      td.textContent = String(value);
      tr.append(td);
    }
    rows.push(tr);
  }
  board.replaceChildren(...rows);
}

load();
setInterval(load, 15000);
