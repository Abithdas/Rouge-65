import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS } from '../src/macro-presets.js';
import { encodeMacros, decodeMacros } from '../src/macros.js';

const slotWith = events => Array.from({ length: 16 }, (_, i) => ({ events: i === 0 ? events : [] }));

test('every preset fits and survives a round trip', () => {
  for (const p of PRESETS) {
    assert.deepEqual(decodeMacros(encodeMacros(slotWith(p.events)))[0].events, p.events, p.name);
  }
});

test('every key pressed is released and the macro ends with nothing held', () => {
  for (const p of PRESETS) {
    const held = new Set();
    for (const e of p.events) e.down ? held.add(e.code) : held.delete(e.code);
    assert.equal(held.size, 0, p.name);
    assert.equal(p.events.at(-1).delay, 0, p.name);
  }
});

test('Show desktop is Win+D and Hibernate is Win+X then U then H', () => {
  const pressed = p => p.events.filter(e => e.down).map(e => e.code);
  assert.deepEqual(pressed(PRESETS[0]), [227, 7]);
  assert.deepEqual(pressed(PRESETS[1]), [227, 27, 24, 11]);
});
