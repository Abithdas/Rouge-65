import { readState } from './app.js';
import { validateState } from './protocol.js';

const APP = 'rogue65-backup';
const PID = 0x02a4;

export function createBackup(state, { firmware, pid }, now = new Date()) {
  return { app: APP, version: 1, createdAt: now.toISOString(), firmware, pid, state: structuredClone(state) };
}

// Strict: a file that is not exactly a Rogue 65 backup throws and nothing is returned.
export function parseBackup(json) {
  let data;
  try { data = JSON.parse(json); } catch { throw new RangeError('That file is not a backup'); }
  if (data?.app !== APP) throw new RangeError('That file is not a Rogue 65 backup');
  if (data.pid !== PID) throw new RangeError('That backup is for a different keyboard');
  const { state } = data;
  if (!state?.keys || !state.keymap) throw new RangeError('That backup is incomplete');
  try { validateState(state); } catch (e) { throw new RangeError(`That backup is damaged: ${e.message}`); }
  return { state, firmware: data.firmware, pid: data.pid, createdAt: data.createdAt };
}

export const readFullState = device => readState(device, { keymap: true, macros: true, sleep: true });
