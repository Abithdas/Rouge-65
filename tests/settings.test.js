import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeInfo, readInfo, sleepWrite, validateSleep, confirmReset, resetWrite, SLEEP_PRESETS, NEVER } from '../src/settings.js';

// The real reply from this keyboard.
const real = Uint8Array.from([0xaa, 0x05, 0x10, 0, 0, 0x01, 0x00, 0xa4, 0x02, 0x73, 0x00, 0x01, 0x01, 0x00, 0x03, 0x01, 0x00, 0x02, 0x00, 0x2d]);

test('the real info reply decodes', () => {
  assert.deepEqual(decodeInfo(real), {
    version: 1, pid: 0x02a4, firmware: 115, workMode: 1, linkStatus: 1, battery: 0, charge: 3,
    profileCount: 1, profile: 0, layerCount: 2, layer: 0, sleep: 45,
  });
});

test('a short reply has no sleep value', () => {
  const short = real.slice();
  short[2] = 12;
  assert.equal(decodeInfo(short).sleep, null);
});

test('readInfo sends 06 05', async () => {
  let sent;
  const device = { send: async r => { sent = r; return [real]; } };
  assert.equal((await readInfo(device)).firmware, 115);
  assert.deepEqual([...sent[0].slice(0, 2)], [6, 5]);
});

test('sleep write bytes', () => {
  assert.deepEqual([...sleepWrite(300).slice(0, 7)], [6, 0xfc, 2, 0, 0, 44, 1]);
  assert.deepEqual([...sleepWrite(NEVER).slice(5, 7)], [255, 255]);
});

test('the keyboard own value can always be written back', () => {
  assert.deepEqual([...sleepWrite(45).slice(5, 7)], [45, 0]);
  assert.throws(() => sleepWrite(70000), RangeError);
});

test('sleep choices outside the official range are refused', () => {
  for (const bad of [0, 59, 65534.5, 65536, -1, '300', NaN]) assert.throws(() => validateSleep(bad), RangeError, String(bad));
  for (const ok of [60, 120, 1800, 65534, NEVER]) assert.doesNotThrow(() => validateSleep(ok));
  assert.deepEqual(SLEEP_PRESETS.map(p => p.seconds), [120, 300, 600, 1800, 65535]);
});

test('only the exact word RESET confirms', () => {
  assert.equal(confirmReset('RESET'), true);
  for (const bad of ['reset', 'Reset', 'RESET ', ' RESET', '', undefined, 'RESETT']) assert.equal(confirmReset(bad), false, String(bad));
});

test('the factory reset report is 06 0F FF', () => {
  assert.deepEqual([...resetWrite().slice(0, 3)], [6, 15, 255]);
});
