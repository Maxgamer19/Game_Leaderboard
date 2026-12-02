import type { FastifyPluginAsync, preValidationAsyncHookHandler } from 'fastify';
import { badRequest } from '../../shared/errors.ts';
import type { ScoredAction } from '../catalog/index.ts';
import type { ScoresService } from './index.ts';

interface EventBody {
  eventId: string;
  type: ScoredAction['type'];
  monsterId?: number;
  levelId?: number;
}

const INT32 = { type: 'integer', minimum: -2147483648, maximum: 2147483647 } as const;

/** HTTP-тіло → доменна дія: рівно одне з monsterId/levelId відповідно до type (spec §3). */
function toAction(body: EventBody): ScoredAction {
  if (
    body.type === 'monster_killed' &&
    body.monsterId !== undefined &&
    body.levelId === undefined
  ) {
    return { type: 'monster_killed', monsterId: body.monsterId };
  }
  if (body.type === 'level_escaped' && body.levelId !== undefined && body.monsterId === undefined) {
    return { type: 'level_escaped', levelId: body.levelId };
  }
  throw badRequest('INVALID_ACTION', 'monster_killed → monsterId, level_escaped → levelId');
}

/** spec §4: POST /events (лише з ключем). */
export const scoresRoutes: FastifyPluginAsync<{
  scores: ScoresService;
  requireAuth: preValidationAsyncHookHandler;
}> = async (app, { scores, requireAuth }) => {
  app.post<{ Body: EventBody }>(
    '/events',
    {
      preValidation: requireAuth,
      schema: {
        body: {
          type: 'object',
          required: ['eventId', 'type'],
          additionalProperties: false,
          properties: {
            eventId: { type: 'string', format: 'uuid' },
            type: { type: 'string', enum: ['monster_killed', 'level_escaped'] },
            monsterId: INT32,
            levelId: INT32,
          },
        },
      },
    },
    async (request, reply) => {
      const result = await scores.recordAction({
        eventId: request.body.eventId.toLowerCase(),
        action: toAction(request.body),
      });
      return reply
        .status(result.created ? 201 : 200)
        .send({ points: result.points, totalScore: result.totalScore });
    },
  );
};
