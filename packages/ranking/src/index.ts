/**
 * `@game-leaderboard/ranking` — ядро (spec §5, завдання 5; adr/0017).
 *
 * Публічний типізований контракт рейтингу й сервіс «топ + моє місце». Ядро знає лише порт
 * `RankingStore`; реалізації (`@game-leaderboard/ranking/pg`, `…/memory`) воно не імпортує.
 * Усе зовнішнє — сховище, хто дивиться, логер — передає застосунок (DI через фабрику).
 */

/** Рядок публічного топу. */
export interface RankingEntry {
  readonly rank: number;
  readonly nickname: string;
  readonly totalScore: number;
}

/** Рядок топу зі сховища: `playerId` потрібен, щоб зрозуміти, чи гравець уже в топі. */
export interface StoredTopEntry extends RankingEntry {
  readonly playerId: string;
}

/** Місце гравця: 1 + кількість гравців вище. */
export interface PlayerRank {
  readonly rank: number;
  readonly totalScore: number;
}

export interface RankingView {
  readonly top: readonly RankingEntry[];
  /** Місце того, хто дивиться, — лише якщо він відомий і не в топі. */
  readonly me: PlayerRank | null;
}

/**
 * Порт сховища. Порядок рейтингу (інваріант для всіх реалізацій):
 * `total_score DESC, last_scored_at ASC, player_id ASC`; гравці з 0 очок — у кінці за `id`
 * (монотонний UUIDv7 = порядок реєстрації).
 */
export interface RankingStore {
  top(limit: number): Promise<readonly StoredTopEntry[]>;
  rankOf(playerId: string): Promise<PlayerRank | null>;
}

/** Мінімальний логер (сумісний з pino); застосунок дає вже прив'язаний до bpId. */
export interface RankingLogger {
  debug(obj: object, msg?: string): void;
}

export interface RankingDeps {
  readonly store: RankingStore;
  /** Id гравця, що дивиться (з контексту запиту застосунку), або `null` — анонім. */
  readonly viewerId: () => string | null;
  /** Логер поточного бізнес-процесу; за замовчуванням — тиша. */
  readonly log?: () => RankingLogger;
  /** Розмір топу; за замовчуванням 10 (spec §1). */
  readonly topSize?: number;
}

export interface Ranking {
  view(): Promise<RankingView>;
}

export const DEFAULT_TOP_SIZE = 10;

const silent: RankingLogger = { debug: () => {} };

export function createRanking(deps: RankingDeps): Ranking {
  const topSize = deps.topSize ?? DEFAULT_TOP_SIZE;
  if (!Number.isInteger(topSize) || topSize < 1) {
    throw new RangeError(`topSize має бути цілим ≥ 1, отримано ${topSize}`);
  }
  const log = deps.log ?? (() => silent);

  return {
    async view() {
      const top = await deps.store.top(topSize);
      const viewerId = deps.viewerId();
      const inTop = viewerId !== null && top.some((entry) => entry.playerId === viewerId);
      const me = viewerId === null || inTop ? null : await deps.store.rankOf(viewerId);
      log().debug({ topSize: top.length, viewer: viewerId !== null, inTop }, 'ranking view');
      return {
        top: top.map(({ rank, nickname, totalScore }) => ({ rank, nickname, totalScore })),
        me,
      };
    },
  };
}
