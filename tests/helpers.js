// A stand-in for the keyboard itself: it keeps lighting, key colours and both key maps,
// and answers the same commands the real one does.
export function fakeKeyboard({ corruptKeys = false, corruptMacros = false, corruptSleep = false } = {}) {
  const kb = {
    light: [1, 0, 1, 3, 2, 1, 1, 0, 0, 255, 255],
    colours: Array(225).fill(0),
    keymap: [0, 1].map(layer => Array.from({ length: 75 }, (_, i) => [32, 0, 4 + ((i + layer) % 20), 0])),
    macroArea: Array(4096).fill(255),
    sleep: 45,
    resets: 0,
    sent: [],
    fail: null,
  };
  const reply = (command, data = [], at = 1) => {
    const r = new Uint8Array(64);
    r[0] = 0xaa;
    r[1] = command;
    r.set(data, at);
    return r;
  };
  const offset = req => req[3] | (req[4] << 8);

  function handle(req) {
    kb.sent.push([...req]);
    switch (req[1]) {
      case 5: return reply(5, [0x10, 0, 0, 1, 0, 0xa4, 0x02, 115, 0, 1, 1, 0, 3, 1, 0, 2, 0, kb.sleep & 255, kb.sleep >> 8], 2);
      case 0xfc: kb.sleep = (req[5] | (req[6] << 8)) + (corruptSleep ? 1 : 0); return reply(0xfc);
      case 0x0f: if (req[2] === 255) kb.resets += 1; return reply(0x0f);
      case 10: return reply(10, [11, 0, 0, ...kb.light], 2);
      case 0x0b: kb.light = [...req.slice(5, 16)]; return reply(0x0b);
      case 0x13: return reply(0x13, [0x3a, req[3], req[4], 0, 0, 0, ...kb.colours.slice(offset(req), offset(req) + 56)], 2);
      case 0x12: {
        const length = req[2] === 59 ? 56 : req[2] - 3;
        kb.colours.splice(offset(req), length, ...req.slice(8, 8 + length));
        return reply(0x12);
      }
      case 8: {
        const flat = kb.keymap[req[6]].flat();
        return reply(7, [0x3a, req[3], req[4], 0, 0, 0, ...flat.slice(offset(req), offset(req) + 56)], 2);
      }
      case 0x10: {
        const entry = [...req.slice(8, 12)];
        if (corruptKeys) entry[2] += 1;
        kb.keymap[req[6]][offset(req) / 4] = entry;
        return reply(0x10);
      }
      case 0x0c: return reply(0x0c, [req[2], req[3], req[4], 0, 0, 0, ...kb.macroArea.slice(offset(req), offset(req) + req[2])], 2);
      case 0x0d: {
        const data = [...req.slice(5, 5 + req[2])];
        if (corruptMacros === 'table' && offset(req) === 0) data[0] ^= 1; // points the table off an event boundary
        kb.macroArea.splice(offset(req), data.length, ...data);
        if (corruptMacros === 'event' && offset(req) <= 64 && offset(req) + data.length > 64) kb.macroArea[64] ^= 1;
        return reply(0x0d);
      }
      default: return reply(req[1]);
    }
  }

  kb.handle = handle;
  kb.device = {
    async send(reports) {
      await new Promise(r => setTimeout(r, 0));
      if (kb.fail) throw new Error(kb.fail);
      return reports.map(handle);
    },
  };
  return kb;
}

export const entry = (type, value1, value2, value3 = 0) => ({ type, value1, value2, value3 });
