// Macro area of the Rogue 65, in the official app's format (see docs/protocol.md).
export const MACRO_BYTES = 4096;
export const MACRO_COUNT = 16;
const TABLE = 64;
const READ_CHUNK = 56;
const WRITE_CHUNK = 59;
const KINDS = { 2: 2, 3: 1, 4: 3, 5: 4 }; // flag low bits -> event type; 1 mouse button, 2 key, 3 wheel, 4 side wheel
const FLAG_BITS = { 1: 3, 2: 2, 3: 4, 4: 5 };

const report = bytes => { const d = new Uint8Array(64); d.set(bytes); return d; };
const isByte = v => Number.isInteger(v) && v >= 0 && v <= 255;

function checkEvent(e) {
  if (!FLAG_BITS[e?.type] || !isByte(e.code) || typeof e.down !== 'boolean' || !Number.isInteger(e.delay) || e.delay < 0 || e.delay > 0xffff) {
    throw new RangeError('Not a valid macro event');
  }
}

export function macroUsedBytes(macros) {
  return TABLE + 4 * macros.reduce((n, m) => n + m.events.length, 0);
}

export function encodeMacros(macros) {
  if (!Array.isArray(macros) || macros.length !== MACRO_COUNT) throw new RangeError(`There must be ${MACRO_COUNT} macros`);
  if (macroUsedBytes(macros) > MACRO_BYTES) throw new RangeError('Macros are too big for the keyboard');
  const bytes = [...Array(TABLE).fill(255), ...Array(MACRO_BYTES - TABLE).fill(0)];
  let at = TABLE;
  macros.forEach((macro, n) => {
    if (!macro.events.length) return;
    bytes[2 * n] = at & 255;
    bytes[2 * n + 1] = at >> 8;
    macro.events.forEach((e, i) => {
      checkEvent(e);
      const flags = FLAG_BITS[e.type] | (e.down ? 64 : 0) | (i === macro.events.length - 1 ? 128 : 0);
      bytes.splice(at + 4 * i, 4, e.delay & 255, e.delay >> 8, flags, e.code);
    });
    at += 4 * macro.events.length;
  });
  return bytes;
}

export function decodeMacros(bytes) {
  if (bytes.length !== MACRO_BYTES) throw new RangeError('The macro area has the wrong size');
  return Array.from({ length: MACRO_COUNT }, (_, n) => {
    const start = bytes[2 * n] | (bytes[2 * n + 1] << 8);
    if (start === 0xffff || start === 0) return { events: [] };
    if (start < TABLE || start % 4 || start >= MACRO_BYTES) throw new RangeError('The macro table points outside the macro area');
    const events = [];
    for (let at = start; ; at += 4) {
      if (at + 4 > MACRO_BYTES) throw new RangeError('A macro runs past the end of the macro area');
      const [lo, hi, flags, code] = bytes.slice(at, at + 4);
      const type = KINDS[flags & 63];
      if (!type) throw new RangeError('A macro holds an event this app does not know');
      events.push({ type, code, down: Boolean(flags & 64), delay: lo | (hi << 8) });
      if (flags & 128) break;
    }
    return { events };
  });
}

export function macroReadRequests() {
  const requests = [];
  for (let at = 0; at < MACRO_BYTES; at += READ_CHUNK) {
    const length = Math.min(READ_CHUNK, MACRO_BYTES - at);
    requests.push(report([6, 12, length, at & 255, at >> 8]));
  }
  return requests;
}

export function decodeMacroArea(replies) {
  return replies.flatMap((r, n) => [...r.slice(8, 8 + Math.min(READ_CHUNK, MACRO_BYTES - n * READ_CHUNK))]);
}

// Only chunks that differ from `previous` are written, and never past the last used byte.
export function macroWrites(macros, previous = null) {
  const next = encodeMacros(macros);
  const before = previous ? encodeMacros(previous) : null;
  const used = macroUsedBytes(macros);
  const writes = [];
  for (let at = 0; at < used; at += WRITE_CHUNK) {
    const data = next.slice(at, Math.min(at + WRITE_CHUNK, used));
    if (before && data.every((v, i) => v === before[at + i])) continue;
    writes.push(report([6, 13, data.length, at & 255, at >> 8, ...data]));
  }
  return writes;
}
