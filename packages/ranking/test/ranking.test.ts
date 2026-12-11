import { describe, expect, it, vi } from 'vitest';
import {
  createRanking,
  DEFAULT_TOP_SIZE,
  type PlayerRank,
  type RankingStore,
  type StoredTopEntry,
} from '../src/index.ts';
import { compareRanked, createMemoryRankingStore, type RankedPlayer } from '../src/memory.ts';

/** Ядро бібліотеки: сервіс «топ + моє місце» з підмінним сховищем (DI). */
describe('createRanking', () => {
  const entry = (rank: number, playerId: string): StoredTopEntry => ({
    rank,
    playerId,
    nickname: `n-${playerId}`,
    totalScore: 100 - rank,
  });

  function fakeStore(top: readonly StoredTopEntry[], rank: PlayerRank | null = null) {
    const store = {
      top: vi.fn<RankingStore['top']>(async (limit) => top.slice(0, limit)),
      rankOf: vi.fn<RankingStore['rankOf']>(async () => rank),
    };
    return store;
  }

  it('анонім: лише топ, без playerId у відповіді, rankOf не викликається', async () => {
    const store = fakeStore([entry(1, 'a'), entry(2, 'b')]);
    const view = await createRanking({ store, viewerId: () => null }).view();

    expect(view).toEqual({
      top: [
        { rank: 1, nickname: 'n-a', totalScore: 99 },
        { rank: 2, nickname: 'n-b', totalScore: 98 },
      ],
      me: null,
    });
    expect(store.top).toHaveBeenCalledWith(DEFAULT_TOP_SIZE);
    expect(store.rankOf).not.toHaveBeenCalled();
  });

  it('гравець у топі: me = null і зайвого запиту місця немає', async () => {
    const store = fakeStore([entry(1, 'a'), entry(2, 'b')]);
    const view = await createRanking({ store, viewerId: () => 'b' }).view();

    expect(view.me).toBeNull();
    expect(store.rankOf).not.toHaveBeenCalled();
  });

  it('гравець поза топом: me — з rankOf саме для нього', async () => {
    const store = fakeStore([entry(1, 'a')], { rank: 57, totalScore: 3 });
    const view = await createRanking({ store, viewerId: () => 'z' }).view();

    expect(view.me).toEqual({ rank: 57, totalScore: 3 });
    expect(store.rankOf).toHaveBeenCalledExactlyOnceWith('z');
  });

  it('невідомий сховищу гравець: me = null', async () => {
    const view = await createRanking({ store: fakeStore([], null), viewerId: () => 'x' }).view();
    expect(view).toEqual({ top: [], me: null });
  });

  it('topSize і логер приходять через DI', async () => {
    const store = fakeStore([entry(1, 'a'), entry(2, 'b'), entry(3, 'c')]);
    const debug = vi.fn();
    const view = await createRanking({
      store,
      viewerId: () => 'c',
      topSize: 2,
      log: () => ({ debug }),
    }).view();

    expect(store.top).toHaveBeenCalledWith(2);
    expect(view.top).toHaveLength(2);
    expect(debug).toHaveBeenCalledExactlyOnceWith(
      { topSize: 2, viewer: true, inTop: false },
      'ranking view',
    );
  });

  it.each([0, -1, 1.5, Number.NaN])('topSize = %s → RangeError одразу при складанні', (size) => {
    expect(() =>
      createRanking({ store: fakeStore([]), viewerId: () => null, topSize: size }),
    ).toThrow(RangeError);
  });
});

/** Реалізація в пам'яті: той самий порядок, що й SQL-реалізація (інваріант порту). */
describe('createMemoryRankingStore', () => {
  const at = (minute: number) => new Date(Date.UTC(2026, 11, 1, 0, minute));
  const player = (
    playerId: string,
    totalScore: number,
    lastScoredMinute: number | null,
    createdMinute: number,
  ): RankedPlayer => ({
    playerId,
    nickname: playerId.toUpperCase(),
    totalScore,
    lastScoredAt: lastScoredMinute === null ? null : at(lastScoredMinute),
    createdAt: at(createdMinute),
  });

  // Навмисно перемішано: сховище має відсортувати саме
  const players = [
    player('zero-late', 0, null, 9),
    player('tie-later', 30, 20, 1),
    player('top', 50, 30, 5),
    player('zero-early', 0, null, 2),
    player('tie-earlier', 30, 10, 8),
    player('tie-same-b', 5, 15, 3),
    player('tie-same-a', 5, 15, 4),
  ];
  const expectedOrder = [
    'top',
    'tie-earlier',
    'tie-later',
    'tie-same-a',
    'tie-same-b',
    'zero-early',
    'zero-late',
  ];
  const store = createMemoryRankingStore(() => players);

  it('top: очки DESC → раніше набрав → player_id; 0 очок — у кінці за реєстрацією', async () => {
    const top = await store.top(10);
    expect(top.map((e) => e.playerId)).toEqual(expectedOrder);
    expect(top.map((e) => e.rank)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(top[0]).toEqual({ rank: 1, playerId: 'top', nickname: 'TOP', totalScore: 50 });
  });

  it('top(limit) обрізає', async () => {
    expect((await store.top(2)).map((e) => e.playerId)).toEqual(['top', 'tie-earlier']);
  });

  it.each(expectedOrder.map((id, i) => [id, i + 1] as const))(
    'rankOf(%s) = %i — збігається з позицією в топі',
    async (id, rank) => {
      const found = players.find((p) => p.playerId === id);
      expect(await store.rankOf(id)).toEqual({ rank, totalScore: found?.totalScore });
    },
  );

  it('rankOf невідомого → null', async () => {
    expect(await store.rankOf('nobody')).toBeNull();
  });

  it('джерело читається на кожен запит (дані свіжі)', async () => {
    const source = vi.fn(() => [player('a', 1, 1, 1)]);
    const fresh = createMemoryRankingStore(source);
    await fresh.top(1);
    await fresh.rankOf('a');
    expect(source).toHaveBeenCalledTimes(2);
  });

  it('compareRanked: рівні записи → 0; з очками завжди вище за без очок', () => {
    const a = player('a', 1, 1, 1);
    expect(compareRanked(a, a)).toBe(0);
    // повна нічия за очками й часом — за player_id в обидва боки
    expect(compareRanked(player('a', 5, 15, 1), player('b', 5, 15, 1))).toBe(-1);
    expect(compareRanked(player('b', 5, 15, 1), player('a', 5, 15, 1))).toBe(1);
    expect(compareRanked(player('s', 1, 50, 50), player('z', 0, null, 0))).toBeLessThan(0);
    expect(compareRanked(player('z', 0, null, 0), player('s', 1, 50, 50))).toBeGreaterThan(0);
  });
});
