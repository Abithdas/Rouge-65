const FILTER = { vendorId: 0x35ae, productId: 0x02a4, usagePage: 0xff00, usage: 2 };

const isOurs = d => d.vendorId === FILTER.vendorId && d.productId === FILTER.productId &&
  Boolean(d.collections?.some(c => c.usagePage === FILTER.usagePage && c.usage === FILTER.usage));

// A keyboard the browser already approved connects without the picker. With ask: false and
// nothing approved this returns null instead of opening the picker.
export async function connect(hid = navigator.hid, { ask = true } = {}) {
  let raw = (await hid.getDevices?.() ?? []).find(isOurs);
  if (!raw && !ask) return null;
  if (!raw) [raw] = await hid.requestDevice({ filters: [FILTER] });
  if (!raw) throw new Error('No keyboard chosen');
  try {
    if (!raw.opened) await raw.open();
  } catch (cause) {
    throw new Error('Close the official Lethal Black app, then reconnect', { cause });
  }
  return createDevice(raw, hid);
}

function createDevice(raw, hid) {
  let waiting = null;
  let dead = null; // reason no further reports may be sent

  const device = {
    onExternalChange: () => {},
    onDisconnect: () => {},

    async send(reports, { timeoutMs = 1000, replyFor = request => request[1] } = {}) {
      const replies = [];
      for (const data of reports) replies.push(await exchange(data, timeoutMs, replyFor(data)));
      return replies;
    },

    async close() {
      dead ??= 'Reconnect the keyboard';
      hid.removeEventListener('disconnect', unplugged);
      raw.oninputreport = null;
      await raw.close();
    },
  };

  function exchange(data, timeoutMs, command) {
    if (dead) return Promise.reject(new Error(dead));
    return new Promise((resolve, reject) => {
      const finish = (fn, value) => {
        clearTimeout(timer);
        waiting = null;
        fn(value);
      };
      // A late reply could be mistaken for the next one, so a timeout ends this connection.
      const timer = setTimeout(() => {
        dead = 'Reconnect the keyboard';
        finish(reject, new Error('The keyboard did not reply. Reconnect it and try again'));
      }, timeoutMs);
      waiting = {
        command,
        resolve: reply => finish(resolve, reply),
        reject: error => finish(reject, error),
      };
      // Report ID 0.
      raw.sendReport(0, data).catch(error => waiting?.reject(error));
    });
  }

  raw.oninputreport = event => {
    const reply = new Uint8Array(event.data.buffer.slice(0));
    if (reply[0] !== 0xaa) return;
    if (reply[1] === 0xfa) device.onExternalChange();
    else if (reply[1] === waiting?.command) waiting.resolve(reply);
  };

  function unplugged(event) {
    if (event.device !== raw) return;
    dead = 'The keyboard was disconnected';
    waiting?.reject(new Error(dead));
    hid.removeEventListener('disconnect', unplugged);
    device.onDisconnect();
  }
  hid.addEventListener('disconnect', unplugged);

  return device;
}
