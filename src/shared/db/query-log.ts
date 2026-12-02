import diagnostics from 'node:diagnostics_channel';
import { log } from '../context.ts';
import type { Logger } from '../logger.ts';

/** Поля каналу `postgres:query` (postgres.js 4, розділ Tracing README). */
interface QueryTrace {
  readonly query?: string;
  readonly command?: string;
  readonly count?: number;
  readonly queued?: number;
  readonly complete?: number;
  readonly error?: { readonly code?: string; readonly message?: string };
}

const MAX_SQL = 120;
let enabled = false;

/**
 * Лог кожного SQL на рівні `info` з `bpId` (spec §5, adr/0008). `start` публікується
 * в async-контексті коду, що зробив запит, тому логер береться з ALS саме там.
 * Параметри не логуються (нік, хеш ключа).
 */
export function enableQueryLogging(): void {
  if (enabled) return;
  enabled = true;
  const loggers = new WeakMap<object, Logger>();
  diagnostics.tracingChannel<string, QueryTrace>('postgres:query').subscribe({
    start: (trace) => {
      loggers.set(trace, log());
    },
    end: () => {},
    asyncStart: () => {},
    asyncEnd: (trace) => {
      const logger = loggers.get(trace) ?? log();
      const sql = trace.query?.replace(/\s+/g, ' ').trim().slice(0, MAX_SQL);
      const ms =
        trace.complete !== undefined && trace.queued !== undefined
          ? Math.round((trace.complete - trace.queued) * 100) / 100
          : undefined;
      if (trace.error !== undefined) {
        logger.warn({ sql, ms, code: trace.error.code }, 'sql failed');
      } else {
        logger.info({ sql, command: trace.command, rows: trace.count, ms }, 'sql');
      }
    },
    error: () => {},
  });
}
