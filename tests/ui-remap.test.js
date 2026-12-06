import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planRemap, FN_SLOT, filterCatalog, withEntry } from '../src/ui-remap.js';
import { fakeKeyboard, entry } from './helpers.js';
import { readFullState } from '../src/backup.js';

const stateOf = () => readFullState(fakeKeyboard().device);

test('a normal remap has no warnings', async () => {
  assert.deepEqual(planRemap(await stateOf(), 0, 20, entry(32, 0, 5)).warnings, []);
});

test('changing the Fn key warns, on either layer', async () => {
  const s = await stateOf();
  for (const layer of [0, 1]) {
    const { warnings } = planRemap(s, layer, FN_SLOT, entry(32, 0, 4));
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /Fn/);
  }
});

test('changing a protected entry warns and names the slot', async () => {
  const s = await stateOf();
  s.keymap[1][63] = entry(19, 0, 0);
  assert.match(planRemap(s, 1, 63, entry(32, 0, 4)).warnings[0], /63/);
});

test('removing the last standard key from layer 0 warns', async () => {
  const s = await stateOf();
  s.keymap[0] = s.keymap[0].map((e, i) => (i === 0 ? e : entry(48, 205, 0)));
  s.keymap[0][0] = entry(32, 0, 4);
  assert.match(planRemap(s, 0, 0, entry(48, 205, 0)).warnings.join(' '), /standard key/);
});

test('withEntry copies the state and changes one slot', async () => {
  const s = await stateOf();
  const n = withEntry(s, 1, 14, entry(48, 205, 0));
  assert.deepEqual(n.keymap[1][14], entry(48, 205, 0));
  assert.notDeepEqual(s.keymap[1][14], n.keymap[1][14]);
});

test('the picker search matches names, ignores case and never offers type 19', () => {
  const all = filterCatalog('');
  assert.ok(all.every(g => g.keycodes.every(k => k.type !== 19)));
  const hits = filterCatalog('play').flatMap(g => g.keycodes);
  assert.ok(hits.length > 0 && hits.every(k => k.name.toLowerCase().includes('play')));
});
