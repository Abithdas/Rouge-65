import { encode, decode, readRequests, normalise, replyCommand } from './protocol.js';
import { keymapReadRequests, decodeKeymap, describeEntry } from './keymap.js';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Another program using the keyboard can steal or inject replies, so two reads must agree.
export async function readState(device, { keymap = false } = {}) {
  const read = async () => decode(await device.send(readRequests({ keymap }), { replyFor: replyCommand }), { keymap });
  const first = await read();
  const second = await read();
  if (!same(first, second)) throw new Error('The keyboard gave two different answers. Close the official Lethal Black app, then reconnect');
  return first;
}

// Runs every keyboard operation one at a time. History moves only after the keyboard accepts a write.
export function createController({ device, history }) {
  let queue = Promise.resolve();
  let unsure = false; // a write failed, so the keyboard's key colours may differ from history

  const enqueue = job => {
    const result = queue.then(job);
    queue = result.catch(() => {});
    return result;
  };

  async function write(next) {
    const before = unsure ? null : history.current;
    try {
      await device.send(encode(next, before), { replyFor: replyCommand });
      await verifyKeymap(next, before);
    } catch (error) {
      unsure = true;
      throw error;
    }
    unsure = false;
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
    apply: next => enqueue(() => change(typeof next === 'function' ? next(history.current) : next)),
    undo: () => enqueue(step('peekUndo', 'undo')),
    redo: () => enqueue(step('peekRedo', 'redo')),
    restoreOriginal: () => enqueue(() => {
      if (!history.original) throw new Error('There is no original snapshot to restore');
      return change(history.original);
    }),
    // Reads the keyboard and records anything that differs, e.g. an Fn shortcut.
    refresh: () => enqueue(async () => {
      const state = await readState(device, { keymap: Boolean(history.current.keymap) });
      unsure = false;
      if (!same(state, history.current)) history.commit(state);
    }),
  };
}
