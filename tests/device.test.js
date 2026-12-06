import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connect } from '../src/device.js';

// Stand-in for navigator.hid: the keyboard is hardware, so only this edge is faked.
function fakeHid({ openFails = false, sendFails = false, silent = false, noise = false } = {}) {
  const hid = new EventTarget();
  const dev = {
    vendorId: 0x35ae, productId: 0x02a4, collections: [{ usagePage: 0xff00, usage: 2 }],
    opened: false,
    sent: [],
    async open() { if (openFails) throw new Error('denied'); this.opened = true; },
    async close() { this.opened = false; },
    async sendReport(id, data) {
      if (sendFails) throw new Error('write failed');
      this.sent.push([id, data.length, data[1]]);
      const emit = bytes => {
        const r = new Uint8Array(64);
        r.set(bytes);
        this.oninputreport({ data: new DataView(r.buffer) });
      };
      queueMicrotask(() => {
        if (noise) { emit([0xaa, 0xfa]); emit([0xaa, 99]); }
        if (!silent) emit([0xaa, data[1], 42]);
      });
    },
  };
  hid.paired = [];
  hid.asked = 0;
  hid.getDevices = async () => hid.paired;
  hid.requestDevice = async options => { hid.asked += 1; hid.options = options; return [dev]; };
  hid.dev = dev;
  return hid;
}
const report = command => Uint8Array.from({ length: 64 }, (_, i) => [6, command][i] ?? 0);

test('only the settings interface is offered', async () => {
  const hid = fakeHid();
  await connect(hid);
  assert.deepEqual(hid.options.filters, [{ vendorId: 0x35ae, productId: 0x02a4, usagePage: 0xff00, usage: 2 }]);
});

test('choosing nothing is an error', async () => {
  const hid = fakeHid();
  hid.requestDevice = async () => [];
  await assert.rejects(connect(hid), /No keyboard chosen/);
});

test('a failed open says to close the official app', async () => {
  await assert.rejects(connect(fakeHid({ openFails: true })), /Close the official Lethal Black app, then reconnect/);
});

test('send returns the matching reply for each report', async () => {
  const hid = fakeHid({ noise: true });
  let external = 0;
  const device = await connect(hid);
  device.onExternalChange = () => external++;
  const replies = await device.send([report(10), report(11)]);
  assert.deepEqual(replies.map(r => [r[1], r[2]]), [[10, 42], [11, 42]]);
  assert.deepEqual(hid.dev.sent, [[0, 64, 10], [0, 64, 11]]);
  assert.equal(external, 2);
});

test('a missing reply times out and requires a reconnect', async () => {
  const device = await connect(fakeHid({ silent: true }));
  await assert.rejects(device.send([report(10)], { timeoutMs: 10 }), /did not reply/);
  await assert.rejects(device.send([report(10)]), /Reconnect/);
});

test('a failed write propagates', async () => {
  const device = await connect(fakeHid({ sendFails: true }));
  await assert.rejects(device.send([report(11)]), /write failed/);
});

test('unplugging fails the pending write and notifies', async () => {
  const hid = fakeHid({ silent: true });
  const device = await connect(hid);
  let gone = false;
  device.onDisconnect = () => { gone = true; };
  const pending = device.send([report(11)]);
  hid.dispatchEvent(Object.assign(new Event('disconnect'), { device: hid.dev }));
  await assert.rejects(pending, /disconnected/);
  assert.equal(gone, true);
});

test('replyFor lets a request wait for a different reply command', async () => {
  const hid = fakeHid();
  hid.dev.sendReport = async function (id, data) {
    const r = new Uint8Array(64);
    r.set([0xaa, 7, 9]);
    queueMicrotask(() => this.oninputreport({ data: new DataView(r.buffer) }));
  };
  const dev = await connect(hid);
  const [r] = await dev.send([report(8)], { replyFor: () => 7 });
  assert.equal(r[2], 9);
});

test('an already approved keyboard connects without the picker', async () => {
  const hid = fakeHid();
  hid.paired = [hid.dev];
  const dev = await connect(hid);
  assert.equal(hid.asked, 0);
  assert.equal(hid.dev.opened, true);
  assert.ok(dev.send);
});

test('another approved device or interface is ignored', async () => {
  const hid = fakeHid();
  hid.paired = [{ ...hid.dev, productId: 0x1234 }, { ...hid.dev, collections: [{ usagePage: 1, usage: 6 }] }];
  await connect(hid);
  assert.equal(hid.asked, 1);
});

test('without permission to ask, nothing approved means no connection and no picker', async () => {
  const hid = fakeHid();
  assert.equal(await connect(hid, { ask: false }), null);
  assert.equal(hid.asked, 0);
});
