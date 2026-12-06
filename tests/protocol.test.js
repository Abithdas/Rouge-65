import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { encode, decode, readRequests, validateState } from '../src/protocol.js';

const captures = JSON.parse(readFileSync(new URL('./fixtures/captures.json', import.meta.url)));
const arrays = reports => reports.map(r => [...r]);
const base = () => structuredClone(captures[0].state);

test('encode matches every fixture', () => {
  for (const c of captures) assert.deepEqual(arrays(encode(c.state)), c.reports, c.name);
});

test('encode skips key colours that have not changed', () => {
  const custom = captures.find(c => c.name === 'custom per-key').state;
  assert.equal(encode(custom, custom).length, 1);
  const next = structuredClone(custom);
  next.keys[0] = [1, 2, 3];
  assert.equal(encode(next, custom).length, 6);
});

test('values outside documented ranges throw', () => {
  const bad = { type: 256, reserved: -1, mode: 256, brightness: 256, speed: 256, direction: 256, color: 256, colorIndex: 256, h: 256, s: -1, v: 1.5 };
  for (const [field, value] of Object.entries(bad)) {
    const s = base();
    s.effect[field] = value;
    assert.throws(() => validateState(s), RangeError, field);
  }
  for (const keys of [[], Array(75).fill([0, 0]), Array(75).fill([0, 0, 256])]) {
    assert.throws(() => validateState({ ...base(), keys }), RangeError);
  }
  for (const s of [null, {}, { effect: 5 }]) assert.throws(() => validateState(s), RangeError);
  assert.throws(() => encode({ ...base(), keys: [] }), RangeError);
});

test('read requests are the light read and five key chunks', () => {
  const heads = readRequests().map(r => [...r.slice(0, 5)]);
  assert.deepEqual(heads, [[6, 10, 0, 0, 0], [6, 19, 58, 0, 0], [6, 19, 58, 56, 0], [6, 19, 58, 112, 0], [6, 19, 58, 168, 0], [6, 19, 58, 224, 0]]);
});

test('decode keeps the lighting bytes exactly', () => {
  const light = new Uint8Array(64);
  light.set([0xaa, 10, 11, 0, 0, 1, 0, 6, 3, 2, 1, 255, 7, 8, 9, 10]);
  const chunks = [0, 1, 2, 3, 4].map(n => {
    const r = new Uint8Array(64);
    r.set([0xaa, 19]);
    for (let i = 0; i < 56; i++) r[8 + i] = (n * 56 + i) % 256;
    return r;
  });
  const state = decode([light, ...chunks]);
  assert.deepEqual([...encode(state).at(-1).slice(5, 16)], [...light.slice(5, 16)]);
  assert.equal(state.keys.length, 75);
  assert.deepEqual(state.keys[74], [222, 223, 224]);
});

import { replyCommand, readRequests as rr, decode as dec, encode as enc } from '../src/protocol.js';
import { encodeKeyWrite } from '../src/keymap.js';
import { fakeKeyboard, entry } from './helpers.js';
import { readState as readAll } from '../src/app.js';

test('a key map read is answered with command 7', () => {
  assert.equal(replyCommand(rr({ keymap: true })[6]), 7);
  assert.equal(replyCommand(rr()[0]), 10);
});

test('decode reads both key map layers', async () => {
  const kb = fakeKeyboard();
  const state = await readAll(kb.device, { keymap: true });
  assert.equal(state.keymap.length, 2);
  assert.deepEqual(state.keymap[0][0], { type: 32, value1: 0, value2: 4, value3: 0 });
  assert.equal(dec(await kb.device.send(rr())).keymap, undefined);
});

test('one changed key gives one report', async () => {
  const kb = fakeKeyboard();
  const prev = await readAll(kb.device, { keymap: true });
  const next = structuredClone(prev);
  next.keymap[1][14] = entry(48, 205, 0);
  const out = enc(next, prev);
  assert.equal(out.length, 2);
  assert.deepEqual([...out[0]], [...encodeKeyWrite(1, 14, next.keymap[1][14])]);
});

test('brightness and speed values the keyboard already holds are accepted', () => {
  const light = new Uint8Array(64);
  light.set([0xaa, 10, 11, 0, 0, 1, 0, 1, 100, 2, 1, 1, 255, 0, 0, 5], 0);
  const state = decode([light, ...Array.from({ length: 5 }, () => new Uint8Array(64))]);
  assert.equal(state.effect.brightness, 100);
});
