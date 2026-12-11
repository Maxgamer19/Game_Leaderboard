// Типова робота сервісу (spec §5, моя відповідь №5 в ai/task5/01): на кожну ітерацію — один запит,
// вид обирається за вагами: 30% топ без ключа, 30% топ з ключем гравця поза топом («моє місце»),
// 35% подія (убивство монстра / втеча з рівня), 5% реєстрація.
// Відкрита модель (constant-arrival-rate): RPS фіксований, тож «до/після» порівнюються за однакового навантаження.
//
// Змінні: BASE_URL, RPS (за замовч. 10), DURATION (60s), PLAYERS (100000), RUN (мітка файлу звіту),
//         MIX=read — лише читання (контрольний прогін на стейджі), SLOW_MS — поріг журналу викидів.
import { check } from 'k6';
import crypto from 'k6/crypto';
import encoding from 'k6/encoding';
import http from 'k6/http';

const BASE_URL = __ENV.BASE_URL ?? 'http://app:3000';
const RPS = Number(__ENV.RPS ?? 10);
const DURATION = __ENV.DURATION ?? '60s';
const PLAYERS = Number(__ENV.PLAYERS ?? 100000);
const RUN = __ENV.RUN ?? 'run';
const READ_ONLY = __ENV.MIX === 'read';
/** Поріг «повільного» запиту для журналу викидів, мс (SLOW_MS). */
const SLOW_MS = Number(__ENV.SLOW_MS ?? 2000);

const SCENARIOS = ['board_public', 'board_me', 'event', 'register'];

export const options = {
  scenarios: {
    typical: {
      executor: 'constant-arrival-rate',
      rate: RPS,
      timeUnit: '1s',
      duration: DURATION,
      preAllocatedVUs: Math.max(20, RPS),
      maxVUs: Math.max(200, RPS * 5),
    },
  },
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
  // Порогові «заглушки» лише для того, щоб k6 порахував метрики окремо для кожного виду запиту
  thresholds: Object.fromEntries(
    SCENARIOS.flatMap((name) => [
      [`http_req_duration{name:${name}}`, ['max>=0']],
      [`http_reqs{name:${name}}`, ['count>=0']],
      [`http_req_failed{name:${name}}`, ['rate>=0']],
      [`checks{name:${name}}`, ['rate>=0']],
    ]),
  ),
};

/** Ключ гравця i — так само, як у load/seed.sql. */
const apiKeyOf = (i) => crypto.sha256(`load-${i}`, 'base64rawurl');
const randomPlayer = () => 1 + Math.floor(Math.random() * PLAYERS);
const randomInt = (max) => Math.floor(Math.random() * max);

function pick() {
  const r = Math.random();
  if (READ_ONLY) return r < 0.5 ? 'board_public' : 'board_me';
  if (r < 0.3) return 'board_public';
  if (r < 0.6) return 'board_me';
  if (r < 0.95) return 'event';
  return 'register';
}

const json = { 'Content-Type': 'application/json' };

export default function () {
  const name = pick();
  const tags = { name };
  let res;
  let expected;
  if (name === 'board_public') {
    res = http.get(`${BASE_URL}/leaderboard`, { tags });
    expected = [200];
  } else if (name === 'board_me') {
    const headers = { Authorization: `Bearer ${apiKeyOf(randomPlayer())}` };
    res = http.get(`${BASE_URL}/leaderboard`, { headers, tags });
    expected = [200];
  } else if (name === 'event') {
    const killed = Math.random() < 0.9;
    const body = {
      // k6/crypto не має randomUUID — береться глобальний WebCrypto k6
      eventId: globalThis.crypto.randomUUID(),
      type: killed ? 'monster_killed' : 'level_escaped',
      ...(killed ? { monsterId: randomInt(5) } : { levelId: randomInt(5) }),
    };
    const headers = { ...json, Authorization: `Bearer ${apiKeyOf(randomPlayer())}` };
    res = http.post(`${BASE_URL}/events`, JSON.stringify(body), { headers, tags });
    expected = [201];
  } else {
    const nickname = `k6${encoding.b64encode(crypto.randomBytes(9), 'rawurl').replace(/[-_]/g, 'x')}`;
    const apiKey = encoding.b64encode(crypto.randomBytes(32), 'rawurl');
    res = http.post(`${BASE_URL}/players`, JSON.stringify({ nickname, apiKey }), {
      headers: json,
      tags,
    });
    expected = [201];
  }
  const ok = check(res, { 'expected status': (r) => expected.includes(r.status) }, tags);
  // Аудит стейджу (прогін №2: викид 29 с): кожен помилковий або повільний запит — окремим рядком
  // з X-Request-Id. Є id → відповідав наш сервіс (шукати bpId у логах Render); немає → відповів
  // проксі Render або обірвалось з'єднання (status 0 + error).
  if (!ok || res.timings.duration > SLOW_MS) {
    console.warn(
      `slow-or-failed ${JSON.stringify({
        at: new Date().toISOString(),
        name,
        status: res.status,
        ms: Math.round(res.timings.duration),
        waitingMs: Math.round(res.timings.waiting),
        requestId: res.headers['X-Request-Id'] ?? null,
        error: res.error || null,
      })}`,
    );
  }
}

/** Звіт: JSON для scripts/perf-summary.ts + короткий текст у консоль. */
export function handleSummary(data) {
  const out = {};
  out[`/out/${RUN}.json`] = JSON.stringify(data);
  const rows = SCENARIOS.map((name) => {
    const d = data.metrics[`http_req_duration{name:${name}}`]?.values;
    const failed = data.metrics[`checks{name:${name}}`]?.values;
    // Вид запиту без жодного запиту (напр. MIX=read) — не показуємо
    if (!d || !data.metrics[`http_reqs{name:${name}}`]?.values?.count) return null;
    const errors = failed ? (1 - failed.rate) * 100 : 0;
    return `${name.padEnd(13)} p50 ${d.med.toFixed(1).padStart(7)} ms  p95 ${d['p(95)'].toFixed(1).padStart(7)} ms  p99 ${d['p(99)'].toFixed(1).padStart(7)} ms  помилки ${errors.toFixed(2)}%`;
  }).filter(Boolean);
  const iters = data.metrics.iterations?.values;
  const dropped = data.metrics.dropped_iterations?.values?.count ?? 0;
  out.stdout = `\n[${RUN}] RPS ${iters ? iters.rate.toFixed(1) : '?'} (ціль ${RPS}), пропущено ітерацій: ${dropped}\n${rows.join('\n')}\n`;
  return out;
}
