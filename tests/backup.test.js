import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBackup, parseBackup, readFullState } from '../src/backup.js';
import { createController } from '../src/app.js';
import { createHistory } from '../src/history.js';
import { fakeKeyboard, entry } from './helpers.js';

const info = { firmware: 115, pid: 0x02a4 };
async function stateOf(kb) { return readFullState(kb.device); }

test('a backup survives a round trip through text', async () => {
  const s = await stateOf(fakeKeyboard());
  const parsed = parseBackup(JSON.stringify(createBackup(s, info)));
  assert.deepEqual(parsed.state, s);
  assert.equal(parsed.firmware, 115);
});

test('bad backups are rejected and return nothing', async () => {
  const s = await stateOf(fakeKeyboard());
  const good = () => JSON.parse(JSON.stringify(createBackup(s, info)));
  const bad = [
    'not json',
    '{"app":"x"}',
    JSON.stringify({ ...good(), pid: 1 }),
    (() => { const b = good(); b.state.keymap[0].pop(); return JSON.stringify(b); })(),
    (() => { const b = good(); b.state.keymap[1][3].value2 = 300; return JSON.stringify(b); })(),
    (() => { const b = good(); delete b.state.keymap; return JSON.stringify(b); })(),
  ];
  for (const text of bad) assert.throws(() => parseBackup(text), Error);
});

test('two reads that disagree ask to close the official app', async () => {
  const kb = fakeKeyboard();
  let reads = 0;
  const send = kb.device.send;
  kb.device.send = async (reports, options) => {
    const replies = await send(reports, options);
    if (reports[0][1] === 10 && ++reads === 2) replies[0][7] ^= 1;
    return replies;
  };
  await assert.rejects(readFullState(kb.device), /Close the official Lethal Black app/);
});

async function gated() {
  const kb = fakeKeyboard();
  const history = createHistory(await stateOf(kb));
  const c = createController({ device: kb.device, history, backupRequired: true, firmware: 115 });
  return { kb, history, c };
}
const remap = s => { const n = structuredClone(s); n.keymap[1][14] = entry(48, 205, 0); return n; };

test('nothing changes until a backup has been taken', async () => {
  const { c, kb, history } = await gated();
  kb.sent.length = 0;
  await assert.rejects(c.apply(remap), /Take a backup first/);
  await assert.rejects(c.undo(), /Take a backup first/);
  await assert.rejects(c.redo(), /Take a backup first/);
  await assert.rejects(c.restoreOriginal(), /Take a backup first/);
  assert.equal(kb.sent.length, 0);
  c.markBackedUp();
  await c.apply(remap);
  assert.equal(history.canUndo, true);
});

test('restoring a backup is one undoable step', async () => {
  const { c, history } = await gated();
  c.markBackedUp();
  const backup = parseBackup(JSON.stringify(createBackup(history.current, info)));
  await c.apply(remap);
  const result = await c.restoreBackup(backup);
  assert.equal(result.warning, undefined);
  assert.deepEqual(history.current, backup.state);
  await c.undo();
  assert.deepEqual(history.current.keymap[1][14], entry(48, 205, 0));
});

test('a backup from other firmware is applied with a warning naming both versions', async () => {
  const { c, history } = await gated();
  const b = parseBackup(JSON.stringify(createBackup(history.current, { firmware: 120, pid: 0x02a4 })));
  const { warning } = await c.restoreBackup(b);
  assert.match(warning, /120/);
  assert.match(warning, /115/);
});

test('a backup keeps the macros and a bad macro in a file is refused', async () => {
  const s = await stateOf(fakeKeyboard());
  s.macros[1] = { events: [{ type: 2, code: 4, down: true, delay: 5 }] };
  const parsed = parseBackup(JSON.stringify(createBackup(s, info)));
  assert.deepEqual(parsed.state.macros[1], s.macros[1]);
  const bad = JSON.parse(JSON.stringify(createBackup(s, info)));
  bad.state.macros[1].events[0].delay = 99999;
  assert.throws(() => parseBackup(JSON.stringify(bad)), RangeError);
});

import { backupWarnings } from '../src/backup.js';
import { effectInfo } from '../src/keyboard.js';
test('a backup with values the official app never writes gets warnings', () => {
  const key = v => ({ type: 32, value1: 0, value2: v, value3: 0 });
  const layer = () => Array.from({ length: 75 }, (_, i) => (i === 71 ? key(255) : key(4)));
  const ok = { effect: { brightness: 4, speed: 2 }, keymap: [layer(), layer()], sleep: 300 };
  assert.deepEqual(backupWarnings(ok), []);
  const bad = structuredClone(ok);
  bad.effect.brightness = 100;
  bad.sleep = 5;
  bad.keymap[0][71] = key(4);
  assert.equal(backupWarnings(bad).length, 3);
  const mute = structuredClone(ok);
  mute.keymap[0] = mute.keymap[0].map((e, i) => (i === 71 ? e : { type: 48, value1: 0, value2: 0, value3: 0 }));
  assert.match(backupWarnings(mute)[0], /no normal typing keys/);
});

test('an effect number the app does not list is shown, not rejected', () => {
  assert.equal(effectInfo(17).name, 'Unknown effect 17');
  assert.equal(effectInfo(17).brightness, false);
  assert.equal(effectInfo(1).name, 'Static');
});
