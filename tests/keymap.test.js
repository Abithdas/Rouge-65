import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { KEY_SLOTS, LAYERS, keymapReadRequests, decodeKeymap, encodeKeyWrite, validateEntry, isProtected, describeEntry } from '../src/keymap.js';

const real = JSON.parse(readFileSync(new URL('./fixtures/real-readall.json', import.meta.url)));
const replies = rows => rows.map(r => Uint8Array.from(r.split(',').map(Number)));
const mute = { type: 48, value1: 226, value2: 0, value3: 0 };

test('constants', () => {
  assert.equal(KEY_SLOTS, 75);
  assert.equal(LAYERS, 2);
});

test('decodes the real keyboard layers', () => {
  const layer0 = decodeKeymap(replies(real.layer0));
  const layer1 = decodeKeymap(replies(real.layer1));
  assert.equal(layer0.length, 75);
  assert.deepEqual(layer0[0], { type: 32, value1: 0, value2: 41, value3: 0 });
  assert.deepEqual(layer0[14], mute);
  assert.deepEqual(layer1[0], { type: 32, value1: 0, value2: 53, value3: 0 });
});

test('read requests cover six chunks of one layer', () => {
  const requests = keymapReadRequests(1);
  assert.equal(requests.length, 6);
  assert.deepEqual([...requests[0].slice(0, 7)], [6, 8, 0x3a, 0, 0, 0, 1]);
  assert.deepEqual([...requests[5].slice(0, 7)], [6, 8, 0x3a, 24, 1, 0, 1]);
  assert.throws(() => keymapReadRequests(2), RangeError);
});

test('key write matches the official layout', () => {
  const report = encodeKeyWrite(1, 14, { type: 48, value1: 205, value2: 0, value3: 0 });
  assert.equal(report.length, 64);
  assert.deepEqual([...report.slice(0, 12)], [6, 0x10, 7, 56, 0, 0, 1, 0, 48, 205, 0, 0]);
  assert.deepEqual([...encodeKeyWrite(0, 74, mute).slice(3, 5)], [40, 1]);
});

test('bad slots, layers and entries throw', () => {
  assert.throws(() => encodeKeyWrite(1, 75, mute), RangeError);
  assert.throws(() => encodeKeyWrite(2, 0, mute), RangeError);
  assert.throws(() => encodeKeyWrite(0, -1, mute), RangeError);
  assert.throws(() => validateEntry({ ...mute, value1: 256 }), RangeError);
  assert.throws(() => validateEntry({ ...mute, type: 99 }), RangeError);
  assert.throws(() => validateEntry(null), RangeError);
  assert.doesNotThrow(() => validateEntry(mute));
});

test('type 19 is protected, normal keys are not', () => {
  assert.equal(isProtected({ type: 19, value1: 0, value2: 0, value3: 0 }), true);
  assert.equal(isProtected({ type: 32, value1: 0, value2: 41, value3: 0 }), false);
  assert.equal(isProtected(mute), false);
});

test('entries are described by name', () => {
  assert.equal(describeEntry(mute), 'Mute');
  assert.equal(describeEntry({ type: 32, value1: 0, value2: 41, value3: 0 }), 'Esc');
  assert.equal(describeEntry({ type: 19, value1: 0, value2: 0, value3: 0 }), 'Type 19 0 0 0');
});

test('Fn-layer functions the official app leaves unnamed are named from the manual', () => {
  const name = v => describeEntry({ type: 31, value1: v, value2: 0, value3: 0 });
  assert.equal(name(8), 'Bluetooth 1');
  assert.equal(name(11), '2.4G Receiver');
  assert.equal(name(14), 'Windows Mode');
  assert.equal(name(13), 'Mac Mode');
  assert.equal(name(7), 'Lock Win Key');
  assert.equal(name(3), 'Next Effect');
  assert.match(name(99), /^Type 31 99/);
});
