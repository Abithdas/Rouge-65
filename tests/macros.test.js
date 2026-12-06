import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MACRO_BYTES, macroReadRequests, decodeMacroArea, decodeMacros, encodeMacros, macroWrites, macroUsedBytes } from '../src/macros.js';

const real = JSON.parse(readFileSync(new URL('./fixtures/real-macros.json', import.meta.url)));
const empty = () => Array.from({ length: 16 }, () => ({ events: [] }));
const key = (code, down, delay = 0) => ({ type: 2, code, down, delay });
const sample = () => { const m = empty(); m[0] = { events: [key(4, true), key(4, false, 50)] }; m[3] = { events: [{ type: 3, code: 1, down: false, delay: 20 }] }; return m; };

test('the real erased area has no macros', () => {
  assert.equal(real.length, MACRO_BYTES);
  assert.deepEqual(decodeMacros(real), empty());
});

test('all zeros also decode as no macros', () => {
  assert.deepEqual(decodeMacros(new Array(MACRO_BYTES).fill(0)), empty());
});

test('bytes match the official layout', () => {
  const bytes = encodeMacros(sample());
  assert.deepEqual(bytes.slice(0, 2), [64, 0]);
  assert.deepEqual(bytes.slice(2, 6), [255, 255, 255, 255]);
  assert.deepEqual(bytes.slice(6, 8), [72, 0]);
  assert.deepEqual(bytes.slice(64, 72), [0, 0, 66, 4, 50, 0, 130, 4]);
  assert.deepEqual(bytes.slice(72, 76), [20, 0, 132, 1]);
  assert.equal(bytes.length, MACRO_BYTES);
  assert.equal(macroUsedBytes(sample()), 76);
});

test('decode undoes encode', () => {
  assert.deepEqual(decodeMacros(encodeMacros(sample())), sample());
  assert.deepEqual(encodeMacros(decodeMacros(encodeMacros(sample()))), encodeMacros(sample()));
});

test('too many events throws', () => {
  const m = empty();
  m[0] = { events: Array.from({ length: 1009 }, () => key(4, true)) };
  assert.throws(() => encodeMacros(m), { name: 'RangeError', message: 'Macros are too big for the keyboard' });
  m[0] = { events: Array.from({ length: 1008 }, () => key(4, true)) };
  assert.equal(encodeMacros(m).length, MACRO_BYTES);
});

test('bad events and areas are refused', () => {
  const m = empty();
  m[0] = { events: [{ type: 9, code: 4, down: true, delay: 0 }] };
  assert.throws(() => encodeMacros(m), RangeError);
  m[0] = { events: [key(4, true, 70000)] };
  assert.throws(() => encodeMacros(m), RangeError);
  const bad = encodeMacros(sample());
  bad[66] = 1; // an event kind nobody defined
  assert.throws(() => decodeMacros(bad), RangeError);
  const wild = encodeMacros(sample());
  wild[0] = 0xff; wild[1] = 0x0f; // offset outside the area
  assert.throws(() => decodeMacros(wild), RangeError);
});

test('reads cover the whole area in 56 byte chunks', () => {
  const r = macroReadRequests();
  assert.equal(r.length, 74);
  assert.deepEqual([...r[0].slice(0, 5)], [6, 12, 56, 0, 0]);
  assert.deepEqual([...r[73].slice(0, 5)], [6, 12, 8, 56 * 73 & 255, 56 * 73 >> 8]);
});

test('decodeMacroArea joins reply chunks', () => {
  const area = encodeMacros(sample());
  const replies = macroReadRequests().map((req, n) => {
    const r = new Uint8Array(64);
    r.set([0xaa, 12], 0);
    r.set(area.slice(n * 56, n * 56 + req[2]), 8);
    return r;
  });
  assert.deepEqual(decodeMacroArea(replies), area);
});

test('unchanged macros write nothing and a change writes only what differs', () => {
  assert.deepEqual(macroWrites(sample(), sample()), []);
  const changed = sample();
  changed[0].events[1].delay = 60; // byte 68, inside the second chunk (bytes 59 to 75)
  const writes = macroWrites(changed, sample());
  assert.equal(writes.length, 1);
  assert.deepEqual([...writes[0].slice(0, 5)], [6, 13, 17, 59, 0]);
  assert.deepEqual([...writes[0].slice(5, 5 + 17)], encodeMacros(changed).slice(59, 76));
});

test('a first write sends header and events only', () => {
  const writes = macroWrites(sample(), null);
  assert.equal(writes.length, 2); // 76 bytes -> chunks of 59 and 17
  assert.deepEqual([...writes[1].slice(0, 5)], [6, 13, 17, 59, 0]);
});
