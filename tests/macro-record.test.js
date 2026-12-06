import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HID, MAX_DELAY, inputFromEvent, eventsFromInput } from '../src/macro-record.js';

test('keys use the official usage table', () => {
  assert.equal(HID.KeyA, 4);
  assert.equal(HID.ControlLeft, 224);
  assert.deepEqual(inputFromEvent({ type: 'keydown', code: 'KeyA' }), { type: 2, code: 4, down: true });
  assert.deepEqual(inputFromEvent({ type: 'keyup', code: 'Enter' }), { type: 2, code: 40, down: false });
});

test('repeats, unknown keys and diagonal scrolls are ignored', () => {
  assert.equal(inputFromEvent({ type: 'keydown', code: 'KeyA', repeat: true }), null);
  assert.equal(inputFromEvent({ type: 'keydown', code: 'Nope' }), null);
  assert.equal(inputFromEvent({ type: 'wheel', deltaX: 1, deltaY: 1 }), null);
});

test('mouse buttons and wheels map to the official codes', () => {
  assert.deepEqual(inputFromEvent({ type: 'mousedown', button: 0 }), { type: 1, code: 1, down: true });
  assert.deepEqual(inputFromEvent({ type: 'mouseup', button: 2 }), { type: 1, code: 2, down: false });
  assert.deepEqual(inputFromEvent({ type: 'wheel', deltaX: 0, deltaY: -100 }), { type: 3, code: 1, down: false });
  assert.deepEqual(inputFromEvent({ type: 'wheel', deltaX: 0, deltaY: 100 }), { type: 3, code: 255, down: false });
  assert.deepEqual(inputFromEvent({ type: 'wheel', deltaX: 100, deltaY: 0 }), { type: 4, code: 255, down: false });
});

test('delays are the gaps between events, the last is 0', () => {
  const events = eventsFromInput([
    { type: 2, code: 4, down: true, time: 1000 },
    { type: 2, code: 4, down: false, time: 1075 },
    { type: 2, code: 5, down: true, time: 1500 },
  ]);
  assert.deepEqual(events.map(e => e.delay), [75, 425, 0]);
  assert.deepEqual(events.map(e => e.down), [true, false, true]);
});

test('a long pause is clamped to the editor limit', () => {
  const [first] = eventsFromInput([
    { type: 2, code: 4, down: true, time: 0 },
    { type: 2, code: 4, down: false, time: 60000 },
  ]);
  assert.equal(first.delay, MAX_DELAY);
});

import { describeEvent } from '../src/macro-record.js';

test('events have readable names', () => {
  assert.equal(describeEvent({ type: 2, code: 4 }), 'A');
  assert.equal(describeEvent({ type: 2, code: 227 }), 'Left Win');
  assert.equal(describeEvent({ type: 1, code: 2 }), 'Right click');
  assert.equal(describeEvent({ type: 3, code: 255 }), 'Scroll down');
  assert.match(describeEvent({ type: 2, code: 250 }), /Key 250/);
});
