import { encode, decode, readRequests, normalise, replyCommand } from './protocol.js';
import { keymapReadRequests, decodeKeymap, describeEntry } from './keymap.js';
import { infoRequest, decodeInfo, resetWrite, confirmReset } from './settings.js';
import { macroReadRequests, decodeMacroArea, decodeMacros } from './macros.js';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Another program using the keyboard can steal or inject replies, so two reads must agree.
export async function readState(device, { keymap = false, macros = false, sleep = false } = {}) {
  const read = async () => decode(await device.send(readRequests({ keymap, macros, sleep }), { replyFor: replyCommand }), { keymap, macros, sleep });
  const first = await read();
  const second = await read();
  if (!same(first, second)) throw new Error('The keyboard gave two different answers. Close the official Lethal Black app, then reconnect');
  return first;
}

// Runs every keyboard operation one at a time. History moves only after the keyboard accepts a write.
export function createController({ device, history, backupRequired = false, firmware = null }) {
  let backedUp = !backupRequired;
  let queue = Promise.resolve();
  let unsure = false; // a write failed, so the keyboard's key colours may differ from history

  const enqueue = (job, { gated = false } = {}) => {
    const result = queue.then(() => {
      if (gated && !backedUp) throw new Error('Take a backup first');
      return job();
    });
    queue = result.catch(() => {});
    return result;
  };

  async function write(next) {
    const before = unsure ? null : history.current;
    try {
      await device.send(encode(next, before), { replyFor: replyCommand });
      await verifyKeymap(next, before);
      await verifyMacros(next, before);
      await verifySleep(next, before);
    } catch (error) {
      unsure = true;
      throw error;
    }
    unsure = false;
  }

  async function verifySleep(next, before) {
    if (next.sleep == null || next.sleep === before?.sleep) return;
    const [reply] = await device.send([infoRequest()], { replyFor: replyCommand });
    const actual = decodeInfo(reply).sleep;
    if (actual === next.sleep) return;
    history.commit({ ...structuredClone(next), sleep: actual });
    throw new Error(`The keyboard saved a different sleep time (${actual} seconds)`);
  }

  // Reads the whole macro area back and compares it with what was asked for.
  async function verifyMacros(next, before) {
    if (!next.macros || same(next.macros, before?.macros)) return;
    let actual;
    try {
      actual = decodeMacros(decodeMacroArea(await device.send(macroReadRequests(), { replyFor: replyCommand })));
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      throw new Error('The keyboard saved its macros in a form this app cannot read');
    }
    const slot = next.macros.findIndex((m, i) => !same(m, actual[i]));
    if (slot < 0) return;
    history.commit({ ...structuredClone(next), macros: actual });
    throw new Error(`The keyboard saved something different in macro ${slot}`);
  }

  // Reads back every layer that was written and compares it with what was asked for.
  async function verifyKeymap(next, before) {
    if (!next.keymap) return;
    for (const [layer, entries] of next.keymap.entries()) {
      if (before?.keymap && same(entries, before.keymap[layer])) continue;
      const actual = decodeKeymap(await device.send(keymapReadRequests(layer), { replyFor: replyCommand }));
      const slot = entries.findIndex((e, i) => !same(e, actual[i]));
      if (slot < 0) continue;
      const fixed = structuredClone(next);
      fixed.keymap[layer] = actual;
      history.commit(fixed);
      throw new Error(`The keyboard saved something different for ${describeEntry(entries[slot])} on layer ${layer}`);
    }
  }

  const change = async requested => {
    const next = normalise(requested, history.current);
    if (!unsure && same(next, history.current)) return;
    await write(next);
    if (!same(next, history.current)) history.commit(next);
  };

  const step = (peek, move) => async () => {
    const target = history[peek]();
    if (!target) return;
    await write(target);
    history[move]();
  };

  return {
    // `next` is a state, or a function that edits a copy of the state current at write time.
    apply: next => enqueue(() => change(typeof next === 'function' ? next(history.current) : next), { gated: true }),
    undo: () => enqueue(step('peekUndo', 'undo'), { gated: true }),
    redo: () => enqueue(step('peekRedo', 'redo'), { gated: true }),
    restoreOriginal: () => enqueue(() => {
      if (!history.original) throw new Error('There is no original snapshot to restore');
      return change(history.original);
    }, { gated: true }),
    markBackedUp: () => { backedUp = true; },
    // Wipes the keyboard. Only the typed word RESET gets this far; the state is then unknown until refresh().
    factoryReset: text => enqueue(async () => {
      if (!confirmReset(text)) throw new Error('Type RESET to confirm');
      unsure = true;
      await device.send([resetWrite()], { replyFor: replyCommand });
    }, { gated: true }),
    // One undoable step. A backup from other firmware still applies, with a warning.
    restoreBackup: backup => enqueue(async () => {
      await change(backup.state);
      return backup.firmware !== firmware
        ? { warning: `This backup came from firmware ${backup.firmware}; the connected keyboard has ${firmware}` }
        : {};
    }),
    // Reads the keyboard and records anything that differs, e.g. an Fn shortcut.
    refresh: () => enqueue(async () => {
      const state = await readState(device, { keymap: Boolean(history.current.keymap), macros: Boolean(history.current.macros), sleep: history.current.sleep != null });
      unsure = false;
      if (!same(state, history.current)) history.commit(state);
    }),
  };
}
