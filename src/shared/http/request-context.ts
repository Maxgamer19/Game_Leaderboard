import { AsyncResource } from 'node:async_hooks';
import type { IncomingMessage } from 'node:http';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Sql } from 'postgres';
import { runInContext } from '../context.ts';
import { uuidv7 } from '../uuid.ts';

const REQUEST_ID_RE = /^[\w.-]{1,128}$/;

/** `genReqId` для Fastify: `X-Request-Id` гри, якщо він коректний, інакше новий UUIDv7. */
export function requestIdFrom(request: IncomingMessage): string {
  const header = request.headers['x-request-id'];
  return typeof header === 'string' && REQUEST_ID_RE.test(header) ? header : uuidv7();
}

/**
 * Єдиний кореневий хук контексту (adr/0008): відкриває AsyncLocalStorage на весь запит.
 * Тіло запиту парситься в іншому асинхронному контексті, тому `preValidation`
 * повертає виконання в збережений `AsyncResource` (як у @fastify/request-context).
 */
export function registerRequestContext(app: FastifyInstance, sql: Sql | null): void {
  const resources = new WeakMap<FastifyRequest, AsyncResource>();

  app.addHook('onRequest', (request, reply, done) => {
    reply.header('x-request-id', request.id);
    runInContext({ bpId: request.id, log: request.log, sql, player: null }, () => {
      resources.set(request, new AsyncResource('request-context'));
      done();
    });
  });

  app.addHook('preValidation', (request, _reply, done) => {
    const resource = resources.get(request);
    if (resource === undefined) return done();
    resource.runInAsyncScope(done);
  });
}
