// Command bytes are documented in docs/protocol.md. Never add one that is not listed there.
export const KEY_SLOTS = 75;
const KEY_BYTES = KEY_SLOTS * 3;
const CHUNK = 56;
const OFFSETS = [0, 56, 112, 168, 224];

// Field order is the byte order on the wire. Values are inclusive maximums.
const FIELDS = {
  type: 255, reserved: 255, mode: 16, brightness: 4, speed: 4,
  direction: 255, color: 255, colorIndex: 255, h: 255, s: 255, v: 255,
};

const isByte = (v, max = 255) => Number.isInteger(v) && v >= 0 && v <= max;
const report = bytes => {
  const data = new Uint8Array(64);
  data.set(bytes);
  return data;
};

export function validateState(state) {
  const effect = state?.effect;
  if (!effect || typeof effect !== 'object') throw new RangeError('Missing lighting settings');
  for (const [name, max] of Object.entries(FIELDS)) {
    const value = name === 'reserved' ? effect[name] ?? 0 : effect[name];
    if (!isByte(value, max)) throw new RangeError(`${name} must be a whole number from 0 to ${max}`);
  }
  const { keys } = state;
  if (keys == null) return;
  const valid = Array.isArray(keys) && keys.length === KEY_SLOTS &&
    keys.every(k => Array.isArray(k) && k.length === 3 && k.every(c => isByte(c)));
  if (!valid) throw new RangeError(`Key colours must be ${KEY_SLOTS} red, green, blue triples`);
}

// Same field order as a state read from the keyboard, with anything missing filled from `base`.
export function normalise(state, base = null) {
  validateState(state);
  const effect = Object.fromEntries(Object.keys(FIELDS).map(name => [name, state.effect[name] ?? 0]));
  return { effect, keys: state.keys ?? base?.keys ?? null };
}

function keyReports(keys) {
  const flat = keys.flat();
  return OFFSETS.map(offset => {
    const chunk = flat.slice(offset, offset + CHUNK);
    const length = chunk.length === CHUNK ? 59 : chunk.length + 3;
    return report([6, 18, length, offset, 0, 0, 0, 0, ...chunk]);
  });
}

// Reports that move the keyboard from `previous` to `state`. Unchanged key colours are not rewritten.
export function encode(state, previous = null) {
  validateState(state);
  const light = report([6, 11, 11, 0, 0, ...Object.keys(FIELDS).map(name => state.effect[name] ?? 0)]);
  const changed = state.keys && JSON.stringify(state.keys) !== JSON.stringify(previous?.keys);
  return changed ? [...keyReports(state.keys), light] : [light];
}

export function readRequests() {
  return [report([6, 10]), ...OFFSETS.map(offset => report([6, 19, 58, offset]))];
}

export function decode([light, ...chunks]) {
  const effect = Object.fromEntries(Object.keys(FIELDS).map((name, i) => [name, light[5 + i]]));
  const flat = chunks.flatMap((r, n) => [...r.slice(8, 8 + Math.min(CHUNK, KEY_BYTES - OFFSETS[n]))]);
  const keys = Array.from({ length: KEY_SLOTS }, (_, i) => flat.slice(i * 3, i * 3 + 3));
  const state = { effect, keys };
  validateState(state);
  return state;
}
