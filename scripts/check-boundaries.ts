/**
 * Перевірка меж модулів за spec §2. Без залежностей, запуск: `npm run check:boundaries`.
 *
 * Правила:
 *  1. Кожна тека src/modules/* описана в MODULE_DEPS (і навпаки) — структура = spec.
 *  2. Чужий модуль імпортується лише через його index.ts.
 *  3. Модуль імпортує лише модулі, дозволені графом MODULE_DEPS (циклів у графі немає).
 *  4. src/shared/ не імпортує модулі; app.ts/server.ts (точку складання) не імпортує ніхто.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Граф залежностей модулів — дослівно з таблиці spec §2. */
export const MODULE_DEPS: Readonly<Record<string, readonly string[]>> = {
  players: [],
  catalog: [],
  scores: ['catalog', 'players'],
  leaderboard: ['players'],
};

type Location =
  | { readonly kind: 'module'; readonly name: string; readonly rest: string }
  | { readonly kind: 'shared' }
  | { readonly kind: 'root' }
  | { readonly kind: 'outside' };

const IMPORT_RE =
  /(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|import\s*['"]([^'"]+)['"]/g;

function locate(srcDir: string, absPath: string): Location {
  const rel = relative(srcDir, absPath);
  if (rel.startsWith('..')) return { kind: 'outside' };
  const parts = rel.split(sep);
  if (parts[0] === 'modules' && parts[1] !== undefined) {
    return { kind: 'module', name: parts[1], rest: parts.slice(2).join('/') };
  }
  if (parts[0] === 'shared') return { kind: 'shared' };
  return { kind: 'root' };
}

export function checkBoundaries(srcDir: string): string[] {
  const violations: string[] = [];
  const modulesDir = join(srcDir, 'modules');

  const actualModules = existsSync(modulesDir)
    ? readdirSync(modulesDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
    : [];
  for (const name of actualModules) {
    if (!(name in MODULE_DEPS))
      violations.push(`src/modules/${name} — модуль не описаний у spec §2`);
  }
  for (const name of Object.keys(MODULE_DEPS)) {
    if (!actualModules.includes(name))
      violations.push(`src/modules/${name} — модуль зі spec §2 відсутній`);
  }

  const files = readdirSync(srcDir, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.ts'))
    .map((file) => join(srcDir, file));

  for (const file of files) {
    const from = locate(srcDir, file);
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(IMPORT_RE)) {
      const specifier = match[1] ?? match[2] ?? match[3];
      if (specifier === undefined || !specifier.startsWith('.')) continue;

      const line = source.slice(0, match.index).split('\n').length;
      const where = `${relative(dirname(srcDir), file)}:${line}`;
      const to = locate(srcDir, resolve(dirname(file), specifier));

      if (to.kind === 'outside') {
        violations.push(`${where} — імпорт за межі src/: '${specifier}'`);
      } else if (to.kind === 'root' && from.kind !== 'root') {
        violations.push(`${where} — точку складання (app.ts/server.ts) не імпортує ніхто`);
      } else if (to.kind === 'module') {
        if (from.kind === 'shared') {
          violations.push(`${where} — shared/ не імпортує модулі ('${specifier}')`);
          continue;
        }
        const sameModule = from.kind === 'module' && from.name === to.name;
        if (sameModule) continue;
        if (to.rest !== 'index.ts') {
          violations.push(
            `${where} — модуль ${to.name} імпортується лише через index.ts ('${specifier}')`,
          );
        }
        if (from.kind === 'module' && !(MODULE_DEPS[from.name] ?? []).includes(to.name)) {
          violations.push(`${where} — залежність ${from.name} → ${to.name} не дозволена spec §2`);
        }
      }
    }
  }
  return violations;
}

const isEntryPoint =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntryPoint) {
  const srcDir = resolve(import.meta.dirname, '..', 'src');
  const violations = checkBoundaries(srcDir);
  if (violations.length > 0) {
    console.error(`✗ Порушення меж модулів (${violations.length}):`);
    for (const violation of violations) console.error(`  ${violation}`);
    process.exitCode = 1;
  } else {
    console.log('✓ Межі модулів відповідають spec §2');
  }
}
