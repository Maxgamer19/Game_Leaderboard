import { randomBytes } from 'node:crypto';

/** Остання видана мс і 12-бітний лічильник у її межах (стан процесу). */
let lastMs = -1;
let counter = 0;
const COUNTER_MAX = 0xfff;

/**
 * UUIDv7 (RFC 9562): 48 біт мілісекунд + 12 біт `rand_a` + 62 випадкові біти.
 * Монотонний у процесі (§6.2, метод 1): у межах однієї мс `rand_a` — лічильник, тож порядок id
 * дорівнює порядку створення (spec §3). Лічильник стартує з випадкового значення в нижній
 * половині; при переповненні або годиннику, що пішов назад, час «позичається» з наступної мс.
 */
export function uuidv7(now: number = Date.now()): string {
  let ms = now;
  if (ms > lastMs) {
    counter = randomBytes(2).readUInt16BE(0) & 0x7ff;
  } else {
    ms = lastMs;
    counter += 1;
    if (counter > COUNTER_MAX) {
      ms += 1;
      counter = 0;
    }
  }
  lastMs = ms;

  const bytes = randomBytes(16);
  bytes.writeUIntBE(ms, 0, 6);
  bytes.writeUInt8(0x70 | (counter >> 8), 6);
  bytes.writeUInt8(counter & 0xff, 7);
  bytes.writeUInt8((bytes.readUInt8(8) & 0x3f) | 0x80, 8);
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
