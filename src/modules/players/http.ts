import type { FastifyPluginAsync } from 'fastify';
import type { PlayersService } from './index.ts';

interface RegisterBody {
  nickname: string;
  apiKey: string;
}

/** spec §4: POST /players. */
export const playersRoutes: FastifyPluginAsync<{ players: PlayersService }> = async (
  app,
  { players },
) => {
  app.post<{ Body: RegisterBody }>(
    '/players',
    {
      schema: {
        body: {
          type: 'object',
          required: ['nickname', 'apiKey'],
          additionalProperties: false,
          properties: { nickname: { type: 'string' }, apiKey: { type: 'string' } },
        },
      },
    },
    async (request, reply) => {
      const result = await players.register(request.body);
      return reply
        .status(result.created ? 201 : 200)
        .send({ playerId: result.playerId, nickname: result.nickname });
    },
  );
};
