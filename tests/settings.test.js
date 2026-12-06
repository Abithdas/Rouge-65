import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeInfo, readInfo } from '../src/settings.js';

const reply = Uint8Array.from([0xaa, 5, 0, 0, 0, 1, 0, 0xa4, 0x02, 115, 0]);

test('info shows pid and firmware', () => {
  assert.deepEqual(decodeInfo(reply), { version: 1, pid: 0x02a4, firmware: 115 });
});
test('readInfo sends 06 05', async () => {
  let sent;
  const device = { send: async r => { sent = r; return [reply]; } };
  assert.equal((await readInfo(device)).firmware, 115);
  assert.deepEqual([...sent[0].slice(0, 2)], [6, 5]);
});
