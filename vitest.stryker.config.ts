import { defineConfig } from 'vitest/config';

/** Stryker (spec §5): лише unit-тести — мутанти unit-модуля не ганяють БД і E2E. */
export default defineConfig({
  test: { include: ['test/unit/scoring.test.ts'] },
});
