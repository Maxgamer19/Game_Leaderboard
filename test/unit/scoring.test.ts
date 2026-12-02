import { beforeEach, describe, expect, it } from 'vitest';
import type { ScoredAction } from '../../src/modules/catalog/index.ts';
import { MemoryCatalogRepo } from '../../src/modules/catalog/repo.memory.ts';
import type { CatalogRepo } from '../../src/modules/catalog/repo.ts';
import { createCatalog } from '../../src/modules/catalog/service.ts';
import type { ScoresService } from '../../src/modules/scores/index.ts';
import { MemoryScoresRepo } from '../../src/modules/scores/repo.memory.ts';
import { createScoresService } from '../../src/modules/scores/service.ts';
import { type Actor, runInContext } from '../../src/shared/context.ts';
import { AppError } from '../../src/shared/errors.ts';
import type { Logger } from '../../src/shared/logger.ts';
import { createMemoryStore, type MemoryStore } from '../../src/shared/memory/store.ts';

/**
 * Unit-модуль завдання 3 (spec §5): нарахування очок — `scores/service.ts` + `catalog/service.ts`.
 * Залежності — in-memory репозиторії (підставка, не мутуються); без HTTP і БД.
 * Seed (spec §3): level 0..4 → 10, 10, 30, 50, 20; entity0..4 → 3, 5, 5, 7, 10.
 */

const ALICE: Actor = { id: '0190a000-0000-7000-8000-00000000000a', nickname: 'Alice' };
const BOB: Actor = { id: '0190a000-0000-7000-8000-00000000000b', nickname: 'Bob' };
const E1 = '11111111-1111-4111-8111-111111111111';
const E2 = '22222222-2222-4222-8222-222222222222';
const E3 = '33333333-3333-4333-8333-333333333333';

const monster = (monsterId: number): ScoredAction => ({ type: 'monster_killed', monsterId });
const level = (levelId: number): ScoredAction => ({ type: 'level_escaped', levelId });

interface LogEntry {
  readonly level: 'info' | 'warn' | 'error' | 'debug';
  readonly obj: object;
  readonly msg: string | undefined;
}

let store: MemoryStore;
let logs: LogEntry[];

const capture = (level: LogEntry['level']) => (obj: object, msg?: string) => {
  logs.push({ level, obj, msg });
};
const logger: Logger = {
  info: capture('info'),
  warn: capture('warn'),
  error: capture('error'),
  debug: capture('debug'),
};

/** Виклик від імені гравця (як після auth-хука) у контексті бізнес-процесу. */
function as<T>(player: Actor | null, fn: () => Promise<T>): Promise<T> {
  return runInContext({ bpId: 'unit', log: logger, sql: null, player }, fn);
}

function service(catalogRepo: CatalogRepo = new MemoryCatalogRepo(store)): ScoresService {
  return createScoresService(new MemoryScoresRepo(store), createCatalog(catalogRepo));
}

/** Очікувана прикладна помилка з кодом статусу, кодом і повідомленням. */
async function expectAppError(
  promise: Promise<unknown>,
  statusCode: number,
  code: string,
  message: string | RegExp,
): Promise<void> {
  const error = await promise.then(
    () => expect.unreachable('очікувалась AppError'),
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(AppError);
  expect(error).toMatchObject({ statusCode, code });
  expect((error as AppError).message).toMatch(message);
}

beforeEach(() => {
  store = createMemoryStore();
  logs = [];
});

describe('catalog.pointsFor', () => {
  const catalog = () => createCatalog(new MemoryCatalogRepo(store));

  it.each([
    [monster(0), 3],
    [monster(4), 10],
    [level(0), 10],
    [level(3), 50],
  ])('%o → %i очок за seed', async (action, points) => {
    expect(await catalog().pointsFor(action)).toBe(points);
  });

  it('id 2 дає різні очки для монстра (5) і рівня (30): обирається довідник за type', async () => {
    expect(await catalog().pointsFor(monster(2))).toBe(5);
    expect(await catalog().pointsFor(level(2))).toBe(30);
  });

  it.each([monster(99), monster(-1), level(99), level(-1)])(
    '%o поза довідником → null',
    async (action) => {
      expect(await catalog().pointsFor(action)).toBeNull();
    },
  );
});

describe('scores.recordAction', () => {
  describe('доступ і валідація цілі', () => {
    it('без гравця в контексті → 401 UNAUTHORIZED, нічого не записано', async () => {
      await expectAppError(
        as(null, () => service().recordAction({ eventId: E1, action: monster(0) })),
        401,
        'UNAUTHORIZED',
        /ключ/,
      );
      expect(store.scoreEvents.size).toBe(0);
    });

    it.each([monster(99), level(-7)])(
      '%o невідома ціль → 422 UNKNOWN_TARGET, подію не збережено',
      async (action) => {
        await expectAppError(
          as(ALICE, () => service().recordAction({ eventId: E1, action })),
          422,
          'UNKNOWN_TARGET',
          'Невідомий монстр або рівень',
        );
        expect(store.scoreEvents.size).toBe(0);
        expect(store.playerScores.size).toBe(0);
        expect(logs).toEqual([]);
      },
    );
  });

  describe('нова подія → нараховано (created: true)', () => {
    it('вбивство entity0 → 3 очки, totalScore 3, лог "points awarded"', async () => {
      const result = await as(ALICE, () =>
        service().recordAction({ eventId: E1, action: monster(0) }),
      );

      expect(result).toEqual({ points: 3, totalScore: 3, created: true });
      expect(logs).toEqual([
        {
          level: 'info',
          obj: { eventId: E1, points: 3, totalScore: 3 },
          msg: 'points awarded',
        },
      ]);
    });

    it('подія зберігається за гравцем з контексту з очками-знімком', async () => {
      await as(ALICE, () => service().recordAction({ eventId: E1, action: level(2) }));

      const stored = store.scoreEvents.get(`${ALICE.id}:${E1}`);
      expect(stored).toMatchObject({
        playerId: ALICE.id,
        eventId: E1,
        type: 'level_escaped',
        levelId: 2,
        monsterId: null,
        points: 30,
      });
      expect(stored?.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);
    });

    it('очки накопичуються: entity0 (3) + level 2 (30) + entity4 (10) = 43', async () => {
      const scores = service();
      await as(ALICE, () => scores.recordAction({ eventId: E1, action: monster(0) }));
      await as(ALICE, () => scores.recordAction({ eventId: E2, action: level(2) }));
      const third = await as(ALICE, () => scores.recordAction({ eventId: E3, action: monster(4) }));

      expect(third).toEqual({ points: 10, totalScore: 43, created: true });
    });

    it('той самий eventId у різних гравців — незалежні події', async () => {
      const scores = service();
      await as(ALICE, () => scores.recordAction({ eventId: E1, action: monster(0) }));
      const bob = await as(BOB, () => scores.recordAction({ eventId: E1, action: level(3) }));

      expect(bob).toEqual({ points: 50, totalScore: 50, created: true });
    });
  });

  describe('повтор eventId з тим самим тілом → без нарахування (created: false)', () => {
    it.each([monster(1), level(4)])('%o: points зі знімка, поточний totalScore', async (action) => {
      const scores = service();
      const first = await as(ALICE, () => scores.recordAction({ eventId: E1, action }));
      await as(ALICE, () => scores.recordAction({ eventId: E2, action: monster(3) }));
      logs = [];

      const replay = await as(ALICE, () => scores.recordAction({ eventId: E1, action }));

      expect(replay).toEqual({
        points: first.points,
        totalScore: first.points + 7,
        created: false,
      });
      expect(logs).toEqual([
        { level: 'info', obj: { eventId: E1 }, msg: 'event replayed, no points awarded' },
      ]);
      expect(store.scoreEvents.size).toBe(2);
    });

    it('points повтору — зі знімка події, навіть якщо довідник змінився', async () => {
      let entity0 = 3;
      const changing: CatalogRepo = {
        monsterPoints: async () => entity0,
        levelPoints: async () => null,
      };
      const scores = service(changing);
      await as(ALICE, () => scores.recordAction({ eventId: E1, action: monster(0) }));
      entity0 = 9;

      const replay = await as(ALICE, () =>
        scores.recordAction({ eventId: E1, action: monster(0) }),
      );

      expect(replay).toEqual({ points: 3, totalScore: 3, created: false });
    });
  });

  describe('повтор eventId з іншим тілом → 409 EVENT_CONFLICT, очки не змінюються', () => {
    it.each([
      ['інший монстр', monster(1), monster(2)],
      ['монстр → рівень з тим самим id', monster(1), level(1)],
      ['інший рівень', level(1), level(2)],
      ['рівень → монстр з тим самим id', level(1), monster(1)],
    ])('%s', async (_case, original, changed) => {
      const scores = service();
      const first = await as(ALICE, () => scores.recordAction({ eventId: E1, action: original }));

      await expectAppError(
        as(ALICE, () => scores.recordAction({ eventId: E1, action: changed })),
        409,
        'EVENT_CONFLICT',
        `eventId ${E1} уже використано з іншим тілом`,
      );
      expect(store.playerScores.get(ALICE.id)?.totalScore).toBe(first.totalScore);
      expect(store.scoreEvents.size).toBe(1);
    });
  });
});
