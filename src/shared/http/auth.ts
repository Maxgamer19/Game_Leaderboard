import type { preValidationAsyncHookHandler } from 'fastify';
import { type Actor, setCurrentPlayer } from '../context.ts';
import { unauthorized } from '../errors.ts';

export type Authenticate = (apiKey: string) => Promise<Actor | null>;

const BEARER_RE = /^Bearer (\S+)$/;

/**
 * Auth-хук: `Authorization: Bearer <apiKey>` → гравець у контексті запиту.
 * Підключається як `preValidation` маршруту: ключ перевіряється раніше за тіло (`401` перед `400`).
 * `required: false` — заголовок необов'язковий, але невалідний ключ однаково `401` (spec §4).
 */
export function bearerAuth(
  authenticate: Authenticate,
  options: { readonly required: boolean },
): preValidationAsyncHookHandler {
  return async (request) => {
    const header = request.headers.authorization;
    if (header === undefined) {
      if (options.required) throw unauthorized();
      return;
    }
    const apiKey = BEARER_RE.exec(header)?.[1];
    const player = apiKey === undefined ? null : await authenticate(apiKey);
    if (player === null) throw unauthorized();
    setCurrentPlayer(player);
  };
}
