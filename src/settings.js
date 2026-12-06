const report = bytes => { const d = new Uint8Array(64); d.set(bytes); return d; };
const pair = (r, i) => r[i] | (r[i + 1] << 8);

export const NEVER = 65535;
// The official app stores the sleep time in seconds: these four, "never", or a custom 60 to 65534.
export const SLEEP_PRESETS = [
  { label: '2 minutes', seconds: 120 }, { label: '5 minutes', seconds: 300 },
  { label: '10 minutes', seconds: 600 }, { label: '30 minutes', seconds: 1800 },
  { label: 'Never', seconds: NEVER },
];
export const SLEEP_MIN = 60;
export const SLEEP_MAX = 65534;

// What a person may choose. Whatever the keyboard already holds (this one reports 45) is still read, restored and undone.
export function validateSleep(seconds) {
  const ok = Number.isInteger(seconds) && ((seconds >= SLEEP_MIN && seconds <= SLEEP_MAX) || seconds === NEVER);
  if (!ok) throw new RangeError(`Sleep time must be ${SLEEP_MIN} to ${SLEEP_MAX} seconds, or never`);
}

export const infoRequest = () => report([6, 5]);

// Reply to `06 05`: little-endian pairs from offset 5. Sleep is present when the length byte is 16 or more.
export function decodeInfo(reply) {
  return {
    version: pair(reply, 5), pid: pair(reply, 7), firmware: pair(reply, 9),
    workMode: reply[11], linkStatus: reply[12], battery: reply[13], charge: reply[14],
    profileCount: reply[15], profile: reply[16], layerCount: reply[17], layer: reply[18],
    sleep: reply[2] >= 16 ? pair(reply, 19) : null,
  };
}

export async function readInfo(device) {
  const [reply] = await device.send([infoRequest()]);
  return decodeInfo(reply);
}

export function sleepWrite(seconds) {
  if (!Number.isInteger(seconds) || seconds < 0 || seconds > 65535) throw new RangeError('Sleep time must fit in two bytes');
  return report([6, 0xfc, 2, 0, 0, seconds & 255, seconds >> 8]);
}

// Typing the exact word is the only way to a factory reset.
export const confirmReset = text => text === 'RESET';
export const resetWrite = () => report([6, 0x0f, 0xff]);
