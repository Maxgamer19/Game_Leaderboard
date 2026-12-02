import type { FastifyInstance } from 'fastify';
import { AppError } from '../errors.ts';

/** Єдиний глобальний обробник помилок: модулі кидають помилки, а не ловлять їх. */
export function registerErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      if (error.statusCode >= 500) request.log.warn({ code: error.code }, error.message);
      return reply
        .status(error.statusCode)
        .send({ error: { code: error.code, message: error.message } });
    }

    const statusCode = clientErrorStatus(error);
    if (statusCode !== undefined) {
      const message = error instanceof Error ? error.message : 'Bad request';
      return reply.status(statusCode).send({ error: { code: 'BAD_REQUEST', message } });
    }

    request.log.error({ err: error }, 'unhandled error');
    return reply
      .status(500)
      .send({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
  });
}

/** Помилки Fastify (валідація, неправильний JSON) мають statusCode 4xx. */
function clientErrorStatus(error: unknown): number | undefined {
  if (typeof error === 'object' && error !== null && 'statusCode' in error) {
    const { statusCode } = error;
    if (typeof statusCode === 'number' && statusCode >= 400 && statusCode < 500) {
      return statusCode;
    }
  }
  return undefined;
}
