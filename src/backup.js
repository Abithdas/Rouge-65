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

// Plain-language warnings for a backup that holds things the official app never writes.
export function backupWarnings(state) {
  const warnings = [];
  const { effect, keymap, sleep } = state;
  if (effect.brightness > 4 || effect.speed > 4) warnings.push('Its brightness or speed is above the 0-4 the official app uses.');
  if (sleep != null && sleep !== 65535 && sleep < 60) warnings.push(`Its sleep time is ${sleep} seconds, shorter than the 60 the official app allows.`);
  if (keymap) {
    const fn = keymap[0][71];
    if (!(fn.type === 32 && fn.value2 === 255)) warnings.push('Its Fn key (slot 71, layer 0) is not the usual Fn, so the Fn layer may be unreachable.');
    if (!keymap[0].some((e, i) => i !== 71 && e.type === 32 && e.value2 !== 255)) warnings.push('Layer 0 has no normal typing keys, so the keyboard could not type.');
  }
  return warnings;
}

export const readFullState = device => readState(device, { keymap: true, macros: true, sleep: true });
