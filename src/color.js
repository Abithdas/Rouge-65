// The keyboard stores hue, saturation and value as 0-255 each.
export const rgbToHex = rgb => '#' + rgb.map(c => c.toString(16).padStart(2, '0')).join('');
export const hexToRgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

export function hexToHsv(hex) {
  const [r, g, b] = hexToRgb(hex);
  const max = Math.max(r, g, b);
  const delta = max - Math.min(r, g, b);
  let turn = 0;
  if (delta) {
    if (max === r) turn = (g - b) / delta;
    else if (max === g) turn = (b - r) / delta + 2;
    else turn = (r - g) / delta + 4;
    turn = (turn / 6 + 1) % 1;
  }
  return { h: Math.round(turn * 255) % 256, s: max ? Math.round((delta / max) * 255) : 0, v: max };
}

export function hsvToHex({ h, s, v }) {
  const channel = n => {
    const k = (n + (h / 255) * 6) % 6;
    return Math.round(v * (1 - (s / 255) * Math.max(0, Math.min(k, 4 - k, 1))));
  };
  return rgbToHex([channel(5), channel(3), channel(1)]);
}

// A smooth brightness: the colour's value byte (0-255) shown as 1-100 percent.
export const valueToPercent = v => Math.max(1, Math.min(100, Math.round((v * 100) / 255)));
export const percentToValue = p => Math.round((Math.max(1, Math.min(100, p)) * 255) / 100);

// Custom mode has no brightness setting on the keyboard, so brightness is the brightest channel across all keys.
// `slots` limits it to keys that are on the board; slots that are not drawn cannot be seen or painted.
const pick = (keys, slots) => (slots ? slots.map(i => keys[i]) : keys);
export const keysPercent = (keys, slots) => {
  const max = Math.max(0, ...pick(keys, slots).flat());
  return max ? valueToPercent(max) : 100;
};

// Scales every key so the brightest channel matches `percent`, keeping the colours in proportion.
export function scaleKeys(keys, percent, slots) {
  const max = Math.max(0, ...pick(keys, slots).flat());
  if (!max) return keys.map(k => [...k]);
  const factor = percentToValue(percent) / max;
  const shown = slots ? new Set(slots) : null;
  return keys.map((k, i) => (shown && !shown.has(i) ? [...k] : k.map(c => Math.min(255, Math.round(c * factor)))));
}
