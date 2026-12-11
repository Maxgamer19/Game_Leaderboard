/**
 * Перевірка меж модулів за spec §2. Без залежностей, запуск: `npm run check:boundaries`.
 *
 * Правила:
 *  1. Кожна тека src/modules/* описана в MODULE_DEPS (і навпаки) — структура = spec.
 *  2. Інший модуль імпортує лише чужий index.ts.
 *  3. Модуль імпортує лише модулі, дозволені графом MODULE_DEPS (циклів у графі немає).
 *  4. src/shared/ не імпортує модулі; app.ts/server.ts (точку складання) не імпортує ніхто.
 *  5. index.ts модуля — доменний контракт: ні прямо, ні транзитивно не залежить від fastify.
 *  6. http.ts модуля (HTTP-маршрути) імпортує лише точка складання (app.ts).
 *  7. SQL і транзакції — лише в репозиторіях: пакет `postgres`, src/shared/db/ і SQL-реалізація
 *     бібліотеки (`@game-leaderboard/ranking/pg`) імпортують лише `*.pg.ts`, src/shared/ і точка
 *     складання (завдання 2, spec §2/§5).
 *  8. Бібліотеки packages/<p>/src (завдання 5, adr/0017): не виходять за межі свого src/
 *     (зокрема не імпортують застосунок); ядро не імпортує реалізацій (LIBRARY_ADAPTERS) і драйвер БД;
 *     зовнішні пакети — лише дозволені для конкретної реалізації; HTTP-фреймворк — ніде.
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

/** Реалізації порту в бібліотеках і зовнішні пакети, які їм дозволено (решта файлів — ядро). */
export const LIBRARY_ADAPTERS: Readonly<
  Record<string, Readonly<Record<string, readonly string[]>>>
> = {
  ranking: { 'pg.ts': ['postgres'], 'memory.ts': [] },
};

type Location =
  | { readonly kind: 'module'; readonly name: string; readonly rest: string }
  | { readonly kind: 'shared' }
  | { readonly kind: 'root' }
  | { readonly kind: 'outside' };

interface ImportRef {
  readonly specifier: string;
  readonly line: number;
  /** Абсолютний шлях для відносних імпортів, `null` для пакетів. */
  readonly target: string | null;
}

const HTTP_FRAMEWORK_RE = /^(?:fastify|@fastify\/)/;
const DB_DRIVER_RE = /^(?:postgres(?:\/|$)|@game-leaderboard\/ranking\/pg$)/;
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

function parseImports(file: string): ImportRef[] {
  const source = readFileSync(file, 'utf8');
  const refs: ImportRef[] = [];
  for (const match of source.matchAll(IMPORT_RE)) {
    const specifier = match[1] ?? match[2] ?? match[3];
    if (specifier === undefined) continue;
    refs.push({
      specifier,
      line: source.slice(0, match.index).split('\n').length,
      target: specifier.startsWith('.') ? resolve(dirname(file), specifier) : null,
    });
  }
  return refs;
}

/** Ланцюжок імпортів від `start` до HTTP-фреймворку або `null`. */
function findHttpDependency(
  start: string,
  graph: ReadonlyMap<string, readonly ImportRef[]>,
): string[] | null {
  const visited = new Set<string>();
  const walk = (file: string, path: string[]): string[] | null => {
    if (visited.has(file)) return null;
    visited.add(file);
    for (const ref of graph.get(file) ?? []) {
      if (ref.target === null) {
        if (HTTP_FRAMEWORK_RE.test(ref.specifier)) return [...path, `'${ref.specifier}'`];
      } else {
        const found = walk(ref.target, [...path, ref.target]);
        if (found !== null) return found;
      }
    }
    return null;
  };
  return walk(start, [start]);
}

export function checkBoundaries(srcDir: string): string[] {
  const violations: string[] = [];
  const modulesDir = join(srcDir, 'modules');
  const show = (file: string): string => relative(dirname(srcDir), file);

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
  const graph = new Map(files.map((file) => [file, parseImports(file)] as const));

  const sharedDbDir = join(srcDir, 'shared', 'db');
  for (const [file, refs] of graph) {
    const from = locate(srcDir, file);
    const mayUseDb = from.kind !== 'module' || file.endsWith('.pg.ts');
    for (const ref of refs) {
      const where = `${show(file)}:${ref.line}`;
      if (!mayUseDb) {
        const viaDriver = ref.target === null && DB_DRIVER_RE.test(ref.specifier);
        const viaSharedDb =
          ref.target !== null && !relative(sharedDbDir, ref.target).startsWith('..');
        if (viaDriver || viaSharedDb) {
          violations.push(`${where} — SQL лише в *.pg.ts (імпорт '${ref.specifier}')`);
        }
      }
      if (ref.target === null) continue;
      const to = locate(srcDir, ref.target);

      if (to.kind === 'outside') {
        violations.push(`${where} — імпорт за межі src/: '${ref.specifier}'`);
      } else if (to.kind === 'root' && from.kind !== 'root') {
        violations.push(`${where} — точку складання (app.ts/server.ts) не імпортує ніхто`);
      } else if (to.kind === 'module') {
        if (from.kind === 'shared') {
          violations.push(`${where} — shared/ не імпортує модулі ('${ref.specifier}')`);
          continue;
        }
        if (from.kind === 'module' && from.name === to.name) continue;

        if (to.rest === 'http.ts' && from.kind !== 'root') {
          violations.push(`${where} — http.ts модуля ${to.name} імпортує лише app.ts`);
        } else if (to.rest !== 'index.ts' && to.rest !== 'http.ts') {
          violations.push(
            `${where} — модуль ${to.name} імпортується лише через index.ts ('${ref.specifier}')`,
          );
        }
        if (from.kind === 'module' && !(MODULE_DEPS[from.name] ?? []).includes(to.name)) {
          violations.push(`${where} — залежність ${from.name} → ${to.name} не дозволена spec §2`);
        }
      }
    }
  }

  for (const name of actualModules) {
    const index = join(modulesDir, name, 'index.ts');
    if (!graph.has(index)) continue;
    const chain = findHttpDependency(index, graph);
    if (chain !== null) {
      const path = chain.map((step) => (step.startsWith("'") ? step : show(step))).join(' → ');
      violations.push(`${show(index)} — контракт модуля залежить від HTTP-фреймворку: ${path}`);
    }
  }

  return violations;
}

export function checkLibrary(name: string, libSrcDir: string): string[] {
  const violations: string[] = [];
  const adapters = LIBRARY_ADAPTERS[name] ?? {};
  const show = (file: string): string => relative(resolve(libSrcDir, '..', '..', '..'), file);
  const files = readdirSync(libSrcDir, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.ts'))
    .map((file) => join(libSrcDir, file));
  for (const file of files) {
    const own = relative(libSrcDir, file).split(sep).join('/');
    const isAdapter = own in adapters;
    for (const ref of parseImports(file)) {
      const where = `${show(file)}:${ref.line}`;
      if (ref.target === null) {
        if (ref.specifier.startsWith('node:')) continue;
        const allowed = adapters[own] ?? [];
        if (HTTP_FRAMEWORK_RE.test(ref.specifier) || !allowed.includes(ref.specifier)) {
          violations.push(
            `${where} — бібліотека ${name}: зовнішній імпорт '${ref.specifier}' не дозволений для ${own}`,
          );
        }
        continue;
      }
      const target = relative(libSrcDir, ref.target);
      if (target.startsWith('..')) {
        violations.push(
          `${where} — бібліотека ${name} імпортує поза своїм src/: '${ref.specifier}'`,
        );
      } else if (!isAdapter && target.split(sep).join('/') in adapters) {
        violations.push(
          `${where} — ядро бібліотеки ${name} не знає реалізацій ('${ref.specifier}')`,
        );
      }
    }
  }
  return violations;
}

const isEntryPoint =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntryPoint) {
  const srcDir = resolve(import.meta.dirname, '..', 'src');
  const packagesDir = resolve(import.meta.dirname, '..', 'packages');
  const libraries = existsSync(packagesDir)
    ? readdirSync(packagesDir, { withFileTypes: true }).filter((entry) => entry.isDirectory())
    : [];
  const violations = [
    ...checkBoundaries(srcDir),
    ...libraries
      .map((entry) => entry.name)
      .filter((name) => !(name in LIBRARY_ADAPTERS))
      .map((name) => `packages/${name} — бібліотека не описана в LIBRARY_ADAPTERS (spec §5)`),
    ...libraries.flatMap((entry) => checkLibrary(entry.name, join(packagesDir, entry.name, 'src'))),
  ];
  if (violations.length > 0) {
    console.error(`✗ Порушення меж модулів (${violations.length}):`);
    for (const violation of violations) console.error(`  ${violation}`);
    process.exitCode = 1;
  } else {
    console.log(
      '✓ Межі модулів відповідають spec §2; бібліотеки packages/ не знають застосунку, ядро — реалізацій',
    );
  }
}
