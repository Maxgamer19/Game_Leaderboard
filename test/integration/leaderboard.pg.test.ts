import { createHash, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ScoredAction } from '../../src/modules/catalog/index.ts';
import { pgRankingStore } from '../../src/modules/leaderboard/store.pg.ts';
import { PgPlayersRepo } from '../../src/modules/players/repo.pg.ts';
import { PgScoresRepo } from '../../src/modules/scores/repo.pg.ts';
import { runInContext } from '../../src/shared/context.ts';
import { silentLogger } from '../../src/shared/logger.ts';
import { uuidv7 } from '../../src/shared/uuid.ts';
import { createTestDatabase, type TestDatabase } from '../scenarios/harness.ts';

/**
 * Інтеграційний тест SQL рейтингу (бібліотека `@game-leaderboard/ranking/pg`, завдання 5) на реальному
 * PostgreSQL (аудит завдання 1, №2).
 *
 * leaderboard ЧИТАЄ чужі таблиці `players` і `player_scores`. Дані тут пишуть лише
 * репозиторії-власники (`PgPlayersRepo`, `PgScoresRepo`) — без сирого SQL у тесті. Тож
 * перейменування колонки/таблиці власником (разом з його репозиторієм) ламає SQL leaderboard
 * і цей тест, а не мовчки продакшн.
 */

let database: TestDatabase;
/** Реалізація з бібліотеки, зібрана застосунком (пул із контексту, ретраї) — як у продакшні. */
const leaderboard = pgRankingStore();
const players = new PgPlayersRepo();
const scores = new PgScoresRepo();
const ids = new Map<string, string>();

const inDb = <T>(fn: () => Promise<T>): Promise<T> =>
  runInContext({ bpId: 'it-leaderboard', log: silentLogger, sql: database.sql, player: null }, fn);

/** Реєстрація через репозиторій-власника `players`. */
async function register(nickname: string): Promise<void> {
  const id = uuidv7();
  const inserted = await inDb(() =>
    players.insert({
      id,
      nickname,
      nicknameNorm: nickname.toLowerCase(),
      apiKeyHash: createHash('sha256').update(randomUUID()).digest('hex'),
    }),
  );
  expect(inserted).toBe(true);
  ids.set(nickname, id);
}

/** Подія через репозиторій-власника `scores` (очки — як дав би catalog). */
async function score(nickname: string, action: ScoredAction, points: number): Promise<void> {
  const playerId = ids.get(nickname) as string;
  const outcome = await inDb(() =>
    scores.recordEvent({ id: uuidv7(), playerId, eventId: randomUUID(), action, points }),
  );
  expect(outcome.inserted).toBe(true);
}

beforeAll(async () => {
  database = await createTestDatabase();
  // Порядок важливий: last_scored_at / created_at = now() окремих транзакцій
  for (const nickname of ['Alice', 'Bob', 'Кирило', 'Dan', 'Zero1', 'Zero2']) {
    await register(nickname);
  }
  await score('Alice', { type: 'level_escaped', levelId: 2 }, 30); // 30, раніше за Bob
  await score('Bob', { type: 'monster_killed', monsterId: 0 }, 3);
  await score('Bob', { type: 'level_escaped', levelId: 0 }, 10);
  await score('Кирило', { type: 'level_escaped', levelId: 3 }, 50); // 50
  await score('Dan', { type: 'monster_killed', monsterId: 0 }, 3); // 3
  await score('Bob', { type: 'monster_killed', monsterId: 3 }, 7); // 3 + 10 + 7 = 20
  await score('Bob', { type: 'level_escaped', levelId: 1 }, 10); // 30, останнім → нижче Alice
});

afterAll(async () => {
  await database?.drop();
});

const EXPECTED = [
  { rank: 1, nickname: 'Кирило', totalScore: 50 },
  { rank: 2, nickname: 'Alice', totalScore: 30 },
  { rank: 3, nickname: 'Bob', totalScore: 30 },
  { rank: 4, nickname: 'Dan', totalScore: 3 },
  { rank: 5, nickname: 'Zero1', totalScore: 0 },
  { rank: 6, nickname: 'Zero2', totalScore: 0 },
];

describe('@game-leaderboard/ranking/pg на реальному PostgreSQL', () => {
  it('top: очки DESC; нічия — хто раніше набрав; 0 очок — у кінці за реєстрацією; нік як введено', async () => {
    const top = await inDb(() => leaderboard.top(10));

    expect(top.map(({ rank, nickname, totalScore }) => ({ rank, nickname, totalScore }))).toEqual(
      EXPECTED,
    );
    expect(top.map((entry) => entry.playerId)).toEqual(
      EXPECTED.map((entry) => ids.get(entry.nickname)),
    );
  });

  it('top(limit) обрізає список і зберігає ранги з 1', async () => {
    const top = await inDb(() => leaderboard.top(2));

    expect(top.map((entry) => [entry.rank, entry.nickname])).toEqual([
      [1, 'Кирило'],
      [2, 'Alice'],
    ]);
  });

  it.each(EXPECTED)('rankOf($nickname) = місце в top: $rank', async (expected) => {
    const rank = await inDb(() => leaderboard.rankOf(ids.get(expected.nickname) as string));

    expect(rank).toEqual({ rank: expected.rank, totalScore: expected.totalScore });
  });

  it('rankOf невідомого гравця → null', async () => {
    expect(await inDb(() => leaderboard.rankOf(uuidv7()))).toBeNull();
  });
});
