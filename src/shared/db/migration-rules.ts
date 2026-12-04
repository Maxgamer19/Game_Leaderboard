/**
 * Правила файлів міграцій для blue-green (spec §5, завдання 4).
 *
 * Поки нова версія мігрує й прогрівається, стара обслуговує трафік уже на НОВІЙ схемі.
 * Тому крок `schema` — лише розширяючий (expand): нічого, що ламає стару версію або
 * довго тримає блокування. Індекси — окремий крок `indexes`, по одному
 * `CREATE INDEX CONCURRENTLY IF NOT EXISTS` на файл. Ці ж функції використовує раннер
 * (`indexName`) і перевірка `npm run check:migrations`.
 */

export type MigrationStep = 'schema' | 'data' | 'indexes' | 'seed';

export const MIGRATION_FILE_RE = /^\d{4}_[\w-]+\.sql$/;

/**
 * Застосовано до завдання 4 без `CONCURRENTLY` (checksum у журналі вже є — змінювати файл
 * не можна). Новий формат для нього не перевіряється; ім'я індексу все одно розбирається.
 */
export const LEGACY_INDEX_FILES: ReadonlySet<string> = new Set(['0001_player_scores_rank.sql']);

export interface Violation {
  readonly file: string;
  readonly rule: string;
}

/** Текст без коментарів і рядкових літералів — щоб `'drop'` у даних не давав хибних спрацювань. */
export function stripSql(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\n]*/g, ' ')
    .replace(/'(?:[^']|'')*'/g, "''");
}

/** Непорожні інструкції SQL (після `stripSql`). */
export function statements(text: string): string[] {
  return stripSql(text)
    .split(';')
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .filter((part) => part.length > 0);
}

const INDEX_RE = /^CREATE (UNIQUE )?INDEX (CONCURRENTLY )?(IF NOT EXISTS )?([a-z_][a-z0-9_]*) ON /i;

/** Ім'я індексу з файлу кроку `indexes` або `null`, якщо файл не `CREATE INDEX <name> ON`. */
export function indexName(text: string): string | null {
  const [first] = statements(text);
  const match = first === undefined ? null : INDEX_RE.exec(first);
  return match === null ? null : (match[4] as string).toLowerCase();
}

/** Руйнівні для старої версії або довго блокуючі зміни схеми. */
const SCHEMA_FORBIDDEN: readonly (readonly [RegExp, string])[] = [
  // DROP NOT NULL / DROP DEFAULT — розширення, дозволені
  [/\bDROP\b(?! (NOT NULL|DEFAULT)\b)/i, 'DROP ламає стару версію (contract — окремим релізом)'],
  [/\bRENAME\b/i, 'RENAME ламає стару версію'],
  [/\bALTER COLUMN [a-z0-9_"]+ (SET DATA )?TYPE\b/i, 'зміна типу колонки переписує таблицю'],
  [
    /\bSET NOT NULL\b/i,
    'SET NOT NULL сканує таблицю під блокуванням і ламає вставки старої версії',
  ],
  [/\bTRUNCATE\b/i, 'TRUNCATE видаляє дані'],
  [/\bCREATE (UNIQUE )?INDEX\b/i, 'індекси — лише в кроці indexes (CONCURRENTLY)'],
];

const DDL_RE = /^(CREATE|ALTER|DROP|TRUNCATE|RENAME|COMMENT|GRANT|REVOKE)\b/i;

/** Порушення правил для одного файлу кроку `step`. */
export function checkFile(step: MigrationStep, name: string, text: string): Violation[] {
  const file = `${step}/${name}`;
  if (!MIGRATION_FILE_RE.test(name)) return [{ file, rule: "ім'я файлу: NNNN_назва.sql" }];
  const parts = statements(text);
  if (parts.length === 0) return [{ file, rule: 'порожній файл' }];
  const violations: Violation[] = [];

  if (step === 'schema') {
    for (const part of parts) {
      for (const [re, rule] of SCHEMA_FORBIDDEN) {
        if (re.test(part)) violations.push({ file, rule });
      }
    }
  } else if (step === 'data' || step === 'seed') {
    for (const part of parts) {
      if (DDL_RE.test(part))
        violations.push({ file, rule: `DDL у кроці ${step}: лише зміни даних` });
    }
  } else if (LEGACY_INDEX_FILES.has(name)) {
    if (indexName(text) === null) violations.push({ file, rule: 'не CREATE INDEX <name> ON' });
  } else {
    const match = parts.length === 1 ? INDEX_RE.exec(parts[0] as string) : null;
    if (match === null || match[2] === undefined || match[3] === undefined) {
      violations.push({
        file,
        rule: 'рівно один CREATE [UNIQUE] INDEX CONCURRENTLY IF NOT EXISTS <name> ON …',
      });
    }
  }
  return violations;
}
