import { createHash, timingSafeEqual } from 'node:crypto';
import { log } from '../../shared/context.ts';
import { badRequest, conflict } from '../../shared/errors.ts';
import { uuidv7 } from '../../shared/uuid.ts';
import type { AuthenticatedPlayer, PlayersService, RegisterCommand } from './index.ts';
import type { PlayersRepo } from './repo.ts';

/** spec §3: 3..20 символів — латиниця, кирилиця (літери U+0400–U+04FF), цифри. */
const NICKNAME_RE = /^(?:[A-Za-z0-9]|[Ѐ-ҁҊ-ӿ]){3,20}$/;
/** adr/0010: 32 байти в base64url без доповнення. */
const API_KEY_RE = /^[A-Za-z0-9_-]{43}$/;

const hashApiKey = (apiKey: string): string => createHash('sha256').update(apiKey).digest('hex');

const sameHash = (a: string, b: string): boolean =>
  timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));

export function createPlayersService(repo: PlayersRepo): PlayersService {
  return {
    async register({ nickname, apiKey }: RegisterCommand) {
      if (!NICKNAME_RE.test(nickname)) {
        throw badRequest('INVALID_NICKNAME', 'Нік: 3..20 літер (латиниця, кирилиця) або цифр');
      }
      if (!API_KEY_RE.test(apiKey)) {
        throw badRequest('INVALID_API_KEY', 'apiKey: 32 байти в base64url (43 символи)');
      }
      const nicknameNorm = nickname.toLowerCase();
      const apiKeyHash = hashApiKey(apiKey);
      const id = uuidv7();

      if (await repo.insert({ id, nickname, nicknameNorm, apiKeyHash })) {
        log().info({ playerId: id }, 'player registered');
        return { playerId: id, nickname, created: true };
      }

      const existing = await repo.findByNicknameNorm(nicknameNorm);
      if (existing === null) {
        throw conflict('API_KEY_TAKEN', 'Цей API-ключ уже належить іншому гравцю');
      }
      if (!sameHash(existing.apiKeyHash, apiKeyHash)) {
        throw conflict('NICKNAME_TAKEN', `Нік "${nickname}" зайнятий`);
      }
      log().info({ playerId: existing.id }, 'player registration replayed');
      return { playerId: existing.id, nickname: existing.nickname, created: false };
    },

    async authenticate(apiKey: string): Promise<AuthenticatedPlayer | null> {
      if (!API_KEY_RE.test(apiKey)) return null;
      return repo.findByApiKeyHash(hashApiKey(apiKey));
    },
  };
}
