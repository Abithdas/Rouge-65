// Command bytes are documented in docs/protocol.md. Never add one that is not listed there.
import { infoRequest, decodeInfo, sleepWrite } from './settings.js';
import { macroReadRequests, decodeMacroArea, decodeMacros, encodeMacros, macroWrites } from './macros.js';
import { LAYERS, keymapReadRequests, decodeKeymap, encodeKeyWrite, validateStoredEntry } from './keymap.js';

export const KEY_SLOTS = 75;
const KEY_BYTES = KEY_SLOTS * 3;
const CHUNK = 56;
const OFFSETS = [0, 56, 112, 168, 224];

// Field order is the byte order on the wire. Values are inclusive maximums.
const FIELDS = {
  type: 255, reserved: 255, mode: 255, brightness: 255, speed: 255,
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
  const { keys, keymap } = state;
  if (keys != null) {
    const valid = Array.isArray(keys) && keys.length === KEY_SLOTS &&
      keys.every(k => Array.isArray(k) && k.length === 3 && k.every(c => isByte(c)));
    if (!valid) throw new RangeError(`Key colours must be ${KEY_SLOTS} red, green, blue triples`);
  }
  if (keymap != null) {
    if (!Array.isArray(keymap) || keymap.length !== LAYERS || keymap.some(l => !Array.isArray(l) || l.length !== KEY_SLOTS)) {
      throw new RangeError(`The key map must have ${LAYERS} layers of ${KEY_SLOTS} keys`);
    }
    keymap.flat().forEach(validateStoredEntry);
  }
  if (state.sleep != null && !(Number.isInteger(state.sleep) && state.sleep >= 0 && state.sleep <= 65535)) throw new RangeError('Sleep time must fit in two bytes');
  if (state.macros != null) encodeMacros(state.macros); // throws RangeError for anything the keyboard cannot hold
}

// Same field order as a state read from the keyboard, with anything missing filled from `base`.
export function normalise(state, base = null) {
  validateState(state);
  const effect = Object.fromEntries(Object.keys(FIELDS).map(name => [name, state.effect[name] ?? 0]));
  const keymap = state.keymap ?? base?.keymap;
  const macros = state.macros ?? base?.macros;
  const sleep = state.sleep ?? base?.sleep;
  return { effect, keys: state.keys ?? base?.keys ?? null, ...(keymap ? { keymap } : {}), ...(macros ? { macros } : {}), ...(sleep != null ? { sleep } : {}) };
}

function keyReports(keys) {
  const flat = keys.flat();
  return OFFSETS.map(offset => {
    const chunk = flat.slice(offset, offset + CHUNK);
    const length = chunk.length === CHUNK ? 59 : chunk.length + 3;
    return report([6, 18, length, offset, 0, 0, 0, 0, ...chunk]);
  });
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function keyMapReports(keymap, previous) {
  return keymap.flatMap((layer, l) => layer.flatMap((entry, slot) =>
    previous && same(entry, previous[l]?.[slot]) ? [] : [encodeKeyWrite(l, slot, entry)]));
}

// Reports that move the keyboard from `previous` to `state`. Anything unchanged is not rewritten.
export function encode(state, previous = null) {
  validateState(state);
  const light = report([6, 11, 11, 0, 0, ...Object.keys(FIELDS).map(name => state.effect[name] ?? 0)]);
  const macros = state.macros && !same(state.macros, previous?.macros) ? macroWrites(state.macros, previous?.macros ?? null) : [];
  const keyMap = state.keymap && !same(state.keymap, previous?.keymap) ? keyMapReports(state.keymap, previous?.keymap) : [];
  const sleep = state.sleep != null && state.sleep !== previous?.sleep ? [sleepWrite(state.sleep)] : [];
  const colours = state.keys && !same(state.keys, previous?.keys) ? keyReports(state.keys) : [];
  return [...macros, ...keyMap, ...colours, ...sleep, light];
}

// The keyboard answers a key map read with command 7, every other request with its own command.
export const replyCommand = request => (request[1] === 8 ? 7 : request[1]);

export function readRequests({ keymap = false, macros = false, sleep = false } = {}) {
  const base = [report([6, 10]), ...OFFSETS.map(offset => report([6, 19, 58, offset]))];
  const maps = keymap ? Array.from({ length: LAYERS }, (_, l) => keymapReadRequests(l)).flat() : [];
  return [...base, ...maps, ...(macros ? macroReadRequests() : []), ...(sleep ? [infoRequest()] : [])];
}

export function decode(replies, { keymap = false, macros = false, sleep = false } = {}) {
  const [light, ...rest] = replies;
  const chunks = rest.slice(0, OFFSETS.length);
  const effect = Object.fromEntries(Object.keys(FIELDS).map((name, i) => [name, light[5 + i]]));
  const flat = chunks.flatMap((r, n) => [...r.slice(8, 8 + Math.min(CHUNK, KEY_BYTES - OFFSETS[n]))]);
  const keys = Array.from({ length: KEY_SLOTS }, (_, i) => flat.slice(i * 3, i * 3 + 3));
  const maps = rest.slice(OFFSETS.length, OFFSETS.length + (keymap ? LAYERS * 6 : 0));
  const macroEnd = OFFSETS.length + maps.length + (macros ? macroReadRequests().length : 0);
  const macroReplies = rest.slice(OFFSETS.length + maps.length, macroEnd);
  const state = { effect, keys, ...(keymap ? { keymap: [0, 1].map(l => decodeKeymap(maps.slice(l * 6, l * 6 + 6))) } : {}) };
  // A macro area this app cannot read is left out (the Macros tab says so) rather than blocking everything else.
  if (macros) {
    try { state.macros = decodeMacros(decodeMacroArea(macroReplies)); } catch (error) { if (!(error instanceof RangeError)) throw error; }
  }
  if (sleep) {
    const value = decodeInfo(rest[macroEnd]).sleep;
    if (value !== null) state.sleep = value;
  }
  validateState(state);
  return state;
}
