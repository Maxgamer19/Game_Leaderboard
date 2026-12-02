import { db, withRetry } from '../../shared/db/index.ts';
import type { AuthenticatedPlayer } from './index.ts';
import type { NewPlayer, PlayersRepo, StoredPlayer } from './repo.ts';

interface PlayerRow {
  id: string;
  nickname: string;
  api_key_hash: string;
}

export class PgPlayersRepo implements PlayersRepo {
  insert(player: NewPlayer): Promise<boolean> {
    return withRetry('players.insert', async () => {
      // Без цілі конфлікту: і нік, і хеш ключа унікальні (spec §4, API_KEY_TAKEN)
      const rows = await db()`
        INSERT INTO players (id, nickname, nickname_norm, api_key_hash)
        VALUES (${player.id}, ${player.nickname}, ${player.nicknameNorm}, ${player.apiKeyHash})
        ON CONFLICT DO NOTHING
        RETURNING id`;
      return rows.length === 1;
    });
  }

  findByNicknameNorm(nicknameNorm: string): Promise<StoredPlayer | null> {
    return withRetry('players.findByNicknameNorm', async () => {
      const [row] = await db()<PlayerRow[]>`
        SELECT id, nickname, api_key_hash FROM players WHERE nickname_norm = ${nicknameNorm}`;
      return row === undefined
        ? null
        : { id: row.id, nickname: row.nickname, apiKeyHash: row.api_key_hash };
    });
  }

  findByApiKeyHash(apiKeyHash: string): Promise<AuthenticatedPlayer | null> {
    return withRetry('players.findByApiKeyHash', async () => {
      const [row] = await db()<Pick<PlayerRow, 'id' | 'nickname'>[]>`
        SELECT id, nickname FROM players WHERE api_key_hash = ${apiKeyHash}`;
      return row ?? null;
    });
  }
}
