// Desktop app only: gives the page the same `navigator.hid` it has in Chrome, backed by the app's Rust code.
// In a normal browser window.__TAURI__ does not exist and this does nothing.
(() => {
  const tauri = window.__TAURI__;
  if (!tauri?.core) return;
  const { invoke } = tauri.core;
  const target = new EventTarget();
  const raw = {
    vendorId: 0x35ae, productId: 0x02a4, collections: [{ usagePage: 0xff00, usage: 2 }],
    opened: false, oninputreport: null,
    async open() { await invoke('hid_open'); this.opened = true; },
    async close() { this.opened = false; await invoke('hid_close'); },
    async sendReport(_id, data) { await invoke('hid_write', { data: Array.from(data) }); },
  };
  const present = () => invoke('hid_present').catch(() => false);
  const fire = (type) => { const event = new Event(type); event.device = raw; target.dispatchEvent(event); };

  tauri.event.listen('hid-input', e => raw.oninputreport?.({ data: new DataView(Uint8Array.from(e.payload).buffer) }));
  tauri.event.listen('hid-disconnect', () => { raw.opened = false; fire('disconnect'); });

  // Plugging the cable in later connects by itself, like Chrome's "connect" event.
  let seen = false;
  setInterval(async () => {
    const now = await present();
    if (now && !seen) fire('connect');
    if (!now && seen && raw.opened) { raw.opened = false; fire('disconnect'); }
    seen = now;
  }, 1500);

  Object.defineProperty(navigator, 'hid', {
    configurable: true,
    value: Object.assign(target, {
      getDevices: async () => ((await present()) ? [raw] : []),
      requestDevice: async () => ((await present()) ? [raw] : []),
    }),
  });
})();
