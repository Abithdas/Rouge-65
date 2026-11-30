import { encode, decode, readRequests, normalise } from './protocol.js';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Another program using the keyboard can steal or inject replies, so two reads must agree.
export async function readState(device) {
  const first = decode(await device.send(readRequests()));
  const second = decode(await device.send(readRequests()));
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
    try {
      await device.send(encode(next, unsure ? null : history.current));
    } catch (error) {
      unsure = true;
      throw error;
    }
    unsure = false;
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
      const state = await readState(device);
      unsure = false;
      if (!same(state, history.current)) history.commit(state);
    }),
  };
}
