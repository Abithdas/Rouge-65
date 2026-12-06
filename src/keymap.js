import { CATALOG } from './catalog.js';

export const KEY_SLOTS = 75;
export const LAYERS = 2;
const CHUNK = 56;
const TYPES = [16, 17, 31, 32, 48, 96];
const KNOWN = new Set(CATALOG.flatMap(g => g.keycodes.map(k => k.type)));

const report = bytes => {
  const data = new Uint8Array(64);
  data.set(bytes);
  return data;
};
const isByte = v => Number.isInteger(v) && v >= 0 && v <= 255;

function checkLayer(layer) {
  if (!Number.isInteger(layer) || layer < 0 || layer >= LAYERS) throw new RangeError(`Layer must be 0 to ${LAYERS - 1}`);
}

const hasBytes = entry => {
  const fields = entry && [entry.type, entry.value1, entry.value2, entry.value3];
  return Boolean(fields) && fields.every(isByte);
};

// Strict: for assignments a person picks. Entries read from the keyboard (such as type 19) are only byte-checked.
export function validateEntry(entry) {
  if (!hasBytes(entry) || !TYPES.includes(entry.type)) throw new RangeError('Not a valid key assignment');
}

export const validateStoredEntry = entry => {
  if (!hasBytes(entry)) throw new RangeError('Not a valid key assignment');
};

export function keymapReadRequests(layer) {
  checkLayer(layer);
  return Array.from({ length: 6 }, (_, n) => report([6, 8, 0x3a, (n * CHUNK) & 255, (n * CHUNK) >> 8, 0, layer]));
}

export function decodeKeymap(replies) {
  const bytes = replies.flatMap(r => [...r.slice(8, 8 + CHUNK)]);
  return Array.from({ length: KEY_SLOTS }, (_, i) => {
    const [type, value1, value2, value3] = bytes.slice(4 * i, 4 * i + 4);
    return { type, value1, value2, value3 };
  });
}

export function encodeKeyWrite(layer, slot, entry) {
  checkLayer(layer);
  if (!Number.isInteger(slot) || slot < 0 || slot >= KEY_SLOTS) throw new RangeError(`Key slot must be 0 to ${KEY_SLOTS - 1}`);
  validateStoredEntry(entry);
  const offset = slot * 4;
  return report([6, 0x10, 7, offset & 255, offset >> 8, 0, layer, 0, entry.type, entry.value1, entry.value2, entry.value3]);
}

// Entries of a type the official app never offers (such as 19) may be what keeps the Fn layer reachable.
export const isProtected = entry => !KNOWN.has(entry.type);

// Fn-layer functions the official app does not name, taken from the printed manual by key position.
const FN_FUNCTIONS = {
  3: 'Next Effect', 7: 'Lock Win Key', 8: 'Bluetooth 1', 9: 'Bluetooth 2', 10: 'Bluetooth 3',
  11: '2.4G Receiver', 13: 'Mac Mode', 14: 'Windows Mode',
};

export function describeEntry(entry) {
  const match = CATALOG.flatMap(g => g.keycodes).find(k =>
    k.type === entry.type && k.value1 === entry.value1 && k.value2 === entry.value2 && k.value3 === entry.value3);
  if (match) return match.name;
  if (entry.type === 31 && entry.value2 === 0 && entry.value3 === 0 && FN_FUNCTIONS[entry.value1]) return FN_FUNCTIONS[entry.value1];
  return `Type ${entry.type} ${entry.value1} ${entry.value2} ${entry.value3}`;
}
