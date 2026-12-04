/**
 * `npm run check:migrations` (spec §5, завдання 4): файли в migrations/ відповідають
 * правилам blue-green — `schema` лише розширяючий, `data`/`seed` без DDL, `indexes` —
 * по одному `CREATE INDEX CONCURRENTLY IF NOT EXISTS`. Правила: src/shared/db/migration-rules.ts.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { checkFile, type MigrationStep, type Violation } from '../src/shared/db/migration-rules.ts';

const STEPS: readonly MigrationStep[] = ['schema', 'data', 'indexes', 'seed'];
const root = resolve(process.argv[2] ?? join(import.meta.dirname, '..', 'migrations'));

const violations: Violation[] = [];
let checked = 0;
for (const step of STEPS) {
  const dir = join(root, step);
  if (!existsSync(dir)) continue;
  // Службові файли (.gitkeep) — не міграції
  for (const name of readdirSync(dir)
    .filter((file) => !file.startsWith('.'))
    .sort()) {
    checked += 1;
    violations.push(...checkFile(step, name, readFileSync(join(dir, name), 'utf8')));
  }
}

if (violations.length > 0) {
  for (const { file, rule } of violations) console.error(`✗ migrations/${file}: ${rule}`);
  console.error(`check:migrations — порушень: ${violations.length}`);
  process.exit(1);
}
console.log(`check:migrations — OK (${checked} файлів)`);
