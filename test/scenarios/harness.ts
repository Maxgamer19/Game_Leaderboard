import { randomBytes, randomUUID } from 'node:crypto';
import { buildApp } from '../../src/app.ts';
import { createMemoryStore } from '../../src/shared/memory/store.ts';

/** Рядки логу, перехоплені під час прогону (перевірка `bpId`). */
export interface LogLine {
  readonly level: number;
  readonly msg?: string;
  readonly bpId?: string;
  readonly [key: string]: unknown;
}

export interface Harness {
  readonly baseUrl: string;
  readonly logs: LogLine[];
  close(): Promise<void>;
}

/** Піднімає HTTP-сервер на випадковому порту зі статичним джерелом даних (spec §5). */
export async function startHarness(): Promise<Harness> {
  const logs: LogLine[] = [];
  const app = buildApp({
    logLevel: 'info',
    storage: { kind: 'memory', store: createMemoryStore() },
    logStream: { write: (line) => logs.push(JSON.parse(line) as LogLine) },
  });
  const baseUrl = await app.listen({ host: '127.0.0.1', port: 0 });
  return { baseUrl, logs, close: () => app.close() };
}

export const newApiKey = (): string => randomBytes(32).toString('base64url');
export const newEventId = (): string => randomUUID();
