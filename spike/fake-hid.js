// Dev only: a fake keyboard for trying the page without hardware.
// In the browser console: (await import('/spike/fake-hid.js')).install()
import { fakeKeyboard } from '../tests/helpers.js';

export function install(options) {
  const kb = fakeKeyboard(options);
  const raw = {
    vendorId: 0x35ae, productId: 0x02a4, collections: [{ usagePage: 0xff00, usage: 2 }],
    opened: false,
    async open() { this.opened = true; },
    async close() { this.opened = false; },
    async sendReport(_id, data) {
      const reply = kb.handle(data);
      queueMicrotask(() => this.oninputreport({ data: new DataView(reply.buffer) }));
    },
  };
  const hid = Object.assign(new EventTarget(), { requestDevice: async () => { window.pickerShown = (window.pickerShown ?? 0) + 1; return [raw]; }, getDevices: async () => (options?.approved ? [raw] : []) });
  Object.defineProperty(navigator, 'hid', { value: hid, configurable: true });
  document.getElementById('connect').disabled = false;
  window.fakeKeyboard = kb;
  return kb;
}
