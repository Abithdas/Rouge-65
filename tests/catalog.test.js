import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG } from '../src/catalog.js';

const all = CATALOG.flatMap(g => g.keycodes);
const find = name => all.find(k => k.name === name);

test('six groups with the official ids', () => {
  assert.deepEqual(CATALOG.map(g => g.id), [50, 51, 52, 53, 54, 55]);
  assert.deepEqual(CATALOG.map(g => g.label), ['Basic', 'Media', 'Mouse', 'Shortcut', 'Custom', 'Macro']);
});

test('every key code has a name, a type and three byte values', () => {
  for (const k of all) {
    assert.equal(typeof k.name, 'string');
    assert.ok(k.name.length > 0);
    assert.ok([16, 17, 31, 32, 48, 96].includes(k.type), k.name);
    for (const v of [k.value1, k.value2, k.value3]) assert.ok(Number.isInteger(v) && v >= 0 && v <= 255, k.name);
  }
});

test('known keys match the keyboard', () => {
  assert.deepEqual(find('Esc'), { name: 'Esc', type: 32, value1: 0, value2: 41, value3: 0 });
  assert.equal(find('Mute').type, 48);
  assert.equal(find('Mute').value1, 226);
  assert.equal(CATALOG[5].keycodes.length, 16);
});

test('no non-English names remain', () => {
  assert.ok(all.every(k => ![...k.name].some(c => c.codePointAt(0) > 0x2fff)));
});
