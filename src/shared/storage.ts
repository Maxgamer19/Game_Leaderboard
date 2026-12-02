import type { Sql } from 'postgres';
import type { MemoryStore } from './memory/store.ts';

/** Джерело даних, яке точка складання передає фабрикам модулів. */
export type Storage =
  | { readonly kind: 'memory'; readonly store: MemoryStore }
  | { readonly kind: 'postgres'; readonly sql: Sql };
