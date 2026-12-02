import { defineConfig } from 'vitest/config';

/** Файли unit-модуля завдання 3 (spec §5): 100% покриття і мутаційне тестування. */
export const UNIT_MODULE = ['src/modules/scores/service.ts', 'src/modules/catalog/service.ts'];

const FULL = { branches: 100, functions: 100, lines: 100, statements: 100 };

export default defineConfig({
  test: {
    projects: [
      { extends: true, test: { name: 'unit', include: ['test/unit/**/*.test.ts'] } },
      { extends: true, test: { name: 'smoke', include: ['test/smoke/**/*.test.ts'] } },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['test/integration/**/*.test.ts', 'test/scenarios/**/*.test.ts'],
        },
      },
      { extends: true, test: { name: 'e2e', include: ['test/e2e/**/*.test.ts'] } },
    ],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // Точки входу процесу: виконуються лише в контейнері (E2E, міграції на старті), in-process не вимірюються
      exclude: ['src/server.ts', 'src/shared/db/cli.ts'],
      reporter: ['text-summary', 'text', 'html'],
      reportsDirectory: 'reports/coverage',
      thresholds: {
        branches: 70,
        ...Object.fromEntries(UNIT_MODULE.map((file) => [file, FULL])),
      },
    },
  },
});
