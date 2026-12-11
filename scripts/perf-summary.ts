/**
 * Зведення замірів (spec §5, завдання 5). Без залежностей.
 *
 *   node scripts/perf-summary.ts load <dir>        — k6-звіти run-*.json → медіана й розкид p50/p95/p99
 *   node scripts/perf-summary.ts cpu <file>        — .cpuprofile → CPU vs очікування, топ функцій
 *
 * Обидва режими друкують Markdown і пишуть його поруч (summary.md / cpu.md).
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

const SCENARIOS = ['board_public', 'board_me', 'event', 'register'] as const;

/** Фази k6: де йде час запиту — мережа/TLS чи очікування відповіді сервера. */
const PHASES = [
  ['http_req_connecting', 'TCP connect'],
  ['http_req_tls_handshaking', 'TLS'],
  ['http_req_sending', 'відправлення'],
  ['http_req_waiting', 'очікування відповіді (мережа туди-назад + сервер)'],
  ['http_req_receiving', 'отримання'],
] as const;

interface TrendValues {
  readonly med: number;
  readonly 'p(95)': number;
  readonly 'p(99)': number;
  readonly count?: number;
}
interface K6Summary {
  readonly metrics: Record<string, { readonly values: Record<string, number> } | undefined>;
}

const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? (s[mid] ?? 0) : ((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2;
};
const fmt = (n: number): string => (n >= 100 ? n.toFixed(0) : n.toFixed(1));
/** «медіана (мін–макс)» по повторах */
const spread = (xs: readonly number[]): string =>
  `${fmt(median(xs))} (${fmt(Math.min(...xs))}–${fmt(Math.max(...xs))})`;

function loadSummary(dir: string): string {
  const files = readdirSync(dir)
    .filter((f) => /^run-\d+\.json$/.test(f))
    .sort();
  if (files.length === 0) throw new Error(`немає run-*.json у ${dir}`);
  const runs = files.map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as K6Summary);
  const metric = (run: K6Summary, key: string) => run.metrics[key]?.values;

  const lines = [
    `Прогонів: ${runs.length} · ціль ${process.env.RPS ?? '?'} RPS × ${process.env.DURATION ?? '?'} · гравців ${process.env.PLAYERS ?? '?'}`,
    `/version: \`${process.env.VERSION_JSON ?? '?'}\``,
    '',
    '| Запит | n | частка | p50, мс | p95, мс | p99, мс | помилки |',
    '|---|---|---|---|---|---|---|',
  ];
  for (const name of SCENARIOS) {
    const trends = runs
      .map((r) => metric(r, `http_req_duration{name:${name}}`))
      .filter((v): v is Record<string, number> => v !== undefined) as unknown as TrendValues[];
    const reqs = runs.map((r) => metric(r, `http_reqs{name:${name}}`)?.count ?? 0);
    // Вид запиту, якого не було в суміші (MIX=read на стейджі), не показуємо
    if (trends.length === 0 || reqs.every((n) => n === 0)) continue;
    const total = runs.map((r) => metric(r, 'http_reqs')?.count ?? 0);
    const share = median(reqs.map((n, i) => (n / (total[i] || 1)) * 100));
    const errors = runs.map((r) => (1 - (metric(r, `checks{name:${name}}`)?.rate ?? 1)) * 100);
    lines.push(
      `| \`${name}\` | ${median(reqs)} | ${share.toFixed(0)}% | ${spread(trends.map((t) => t.med))} | ${spread(trends.map((t) => t['p(95)']))} | ${spread(trends.map((t) => t['p(99)']))} | ${fmt(median(errors))}% |`,
    );
  }
  const rps = runs.map((r) => metric(r, 'iterations')?.rate ?? 0);
  const dropped = runs.map((r) => metric(r, 'dropped_iterations')?.count ?? 0);
  lines.push(
    '',
    `Фактичний RPS: ${spread(rps)}; пропущено ітерацій (k6 не встиг через брак VU): ${dropped.join(', ')}.`,
    'Формат: медіана по прогонах (мін–макс). n — запитів у прогоні: при n ≈ 50 p95 — це 3-й найповільніший запит, p99 — найповільніший.',
    '',
    "**Фази запиту** (усі види разом; k6 тримає keep-alive — з'єднання й TLS лише на нових з'єднаннях):",
    '',
    '| Фаза | p50, мс | p95, мс | макс, мс |',
    '|---|---|---|---|',
  );
  for (const [key, label] of PHASES) {
    const v = runs
      .map((r) => metric(r, key))
      .filter((x): x is Record<string, number> => x !== undefined);
    if (v.length === 0) continue;
    lines.push(
      `| ${label} | ${fmt(median(v.map((x) => x.med ?? 0)))} | ${fmt(median(v.map((x) => x['p(95)'] ?? 0)))} | ${fmt(median(v.map((x) => x.max ?? 0)))} |`,
    );
  }
  return lines.join('\n');
}

interface CpuNode {
  readonly id: number;
  readonly callFrame: {
    readonly functionName: string;
    readonly url: string;
    readonly lineNumber: number;
  };
}
interface CpuProfile {
  readonly nodes: readonly CpuNode[];
  readonly samples: readonly number[];
  readonly timeDeltas: readonly number[];
  readonly startTime: number;
  readonly endTime: number;
}

/** Куди віднести рядок профілю: наш код, бібліотека, рантайм Node. */
function area(url: string): string {
  if (url === '') return '(V8/рантайм)';
  if (url.startsWith('node:')) return 'node:internal';
  const pkg = /node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(url);
  if (pkg) return pkg[1] ?? url;
  const own = /\/app\/(.+)$/.exec(url);
  return own ? (own[1] ?? url) : url;
}

function cpuSummary(file: string): string {
  const profile = JSON.parse(readFileSync(file, 'utf8')) as CpuProfile;
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const self = new Map<number, number>();
  profile.samples.forEach((id, i) => {
    self.set(id, (self.get(id) ?? 0) + (profile.timeDeltas[i] ?? 0));
  });
  const total = [...self.values()].reduce((a, b) => a + b, 0);
  const special = { idle: 0, gc: 0, program: 0 };
  const perFn = new Map<string, number>();
  const perArea = new Map<string, number>();
  for (const [id, us] of self) {
    const node = byId.get(id);
    if (node === undefined) continue;
    const { functionName, url, lineNumber } = node.callFrame;
    if (functionName === '(idle)') special.idle += us;
    else if (functionName === '(garbage collector)') special.gc += us;
    else if (functionName === '(program)') special.program += us;
    else {
      const key = `${functionName || '(anonymous)'} · ${area(url)}:${lineNumber + 1}`;
      perFn.set(key, (perFn.get(key) ?? 0) + us);
      perArea.set(area(url), (perArea.get(area(url)) ?? 0) + us);
    }
  }
  const pct = (us: number) => `${((us / total) * 100).toFixed(1)}%`;
  const busy = total - special.idle;
  const top = (m: Map<string, number>, n: number) =>
    [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);

  return [
    `Тривалість профілю: ${(total / 1e6).toFixed(1)} с; семплів: ${profile.samples.length}.`,
    '',
    `| Головний потік | час | частка |`,
    '|---|---|---|',
    `| очікування (idle: I/O, БД, мережа) | ${(special.idle / 1e6).toFixed(1)} с | ${pct(special.idle)} |`,
    `| CPU — JS і рантайм | ${((busy - special.gc) / 1e6).toFixed(1)} с | ${pct(busy - special.gc)} |`,
    `| CPU — збирач сміття | ${(special.gc / 1e6).toFixed(1)} с | ${pct(special.gc)} |`,
    '',
    '**CPU за областями коду** (self time, без idle):',
    '',
    '| Область | частка CPU |',
    '|---|---|',
    ...top(perArea, 12).map(([k, us]) => `| ${k} | ${((us / busy) * 100).toFixed(1)}% |`),
    '',
    '**Топ-15 функцій за self time:**',
    '',
    '| Функція · файл | частка CPU |',
    '|---|---|',
    ...top(perFn, 15).map(([k, us]) => `| \`${k}\` | ${((us / busy) * 100).toFixed(1)}% |`),
  ].join('\n');
}

const [mode, target] = process.argv.slice(2);
if (mode === 'load' && target) {
  const md = loadSummary(target);
  writeFileSync(join(target, 'summary.md'), `${md}\n`);
  console.log(`\n${md}`);
} else if (mode === 'cpu' && target) {
  const md = cpuSummary(target);
  writeFileSync(join(dirname(target), `${basename(target, '.cpuprofile')}.md`), `${md}\n`);
  console.log(`\n${md}`);
} else {
  console.error('Використання: perf-summary.ts load <dir> | cpu <file.cpuprofile>');
  process.exit(2);
}
