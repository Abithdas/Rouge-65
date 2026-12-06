const report = bytes => { const d = new Uint8Array(64); d.set(bytes); return d; };
const pair = (r, i) => r[i] | (r[i + 1] << 8);

// Reply to `06 05`: little-endian pairs from offset 5 (version, pid, firmware).
export function decodeInfo(reply) {
  return { version: pair(reply, 5), pid: pair(reply, 7), firmware: pair(reply, 9) };
}

export async function readInfo(device) {
  const [reply] = await device.send([report([6, 5])]);
  return decodeInfo(reply);
}
