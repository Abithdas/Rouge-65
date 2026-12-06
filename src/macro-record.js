import { CATALOG } from "./catalog.js";
// Turns what a page can see (key, mouse and wheel events) into macro events.
// The key table is the official app's: browser `code` to USB usage.
export const HID = {
  Digit1: 30,
  Digit2: 31,
  Digit3: 32,
  Digit4: 33,
  Digit5: 34,
  Digit6: 35,
  Digit7: 36,
  Digit8: 37,
  Digit9: 38,
  Digit0: 39,
  KeyA: 4,
  KeyB: 5,
  KeyC: 6,
  KeyD: 7,
  KeyE: 8,
  KeyF: 9,
  KeyG: 10,
  KeyH: 11,
  KeyI: 12,
  KeyJ: 13,
  KeyK: 14,
  KeyL: 15,
  KeyM: 16,
  KeyN: 17,
  KeyO: 18,
  KeyP: 19,
  KeyQ: 20,
  KeyR: 21,
  KeyS: 22,
  KeyT: 23,
  KeyU: 24,
  KeyV: 25,
  KeyW: 26,
  KeyX: 27,
  KeyY: 28,
  KeyZ: 29,
  Comma: 54,
  Period: 55,
  Semicolon: 51,
  Quote: 52,
  BracketLeft: 47,
  BracketRight: 48,
  Backspace: 42,
  Backquote: 53,
  Slash: 56,
  Backslash: 49,
  Minus: 45,
  Equal: 46,
  AltLeft: 226,
  AltRight: 230,
  CapsLock: 57,
  ControlLeft: 224,
  ControlRight: 228,
  MetaLeft: 227,
  MetaRight: 231,
  ShiftLeft: 225,
  ShiftRight: 229,
  ContextMenu: 101,
  Enter: 40,
  Space: 44,
  Tab: 43,
  Delete: 76,
  End: 77,
  Home: 74,
  Insert: 73,
  PageDown: 78,
  PageUp: 75,
  ArrowDown: 81,
  ArrowLeft: 80,
  ArrowRight: 79,
  ArrowUp: 82,
  Escape: 41,
  PrintScreen: 70,
  ScrollLock: 71,
  AudioVolumeUp: 169,
  AudioVolumeDown: 170,
  AudioVolumeMute: 168,
  Pause: 72,
  F1: 58,
  F2: 59,
  F3: 60,
  F4: 61,
  F5: 62,
  F6: 63,
  F7: 64,
  F8: 65,
  F9: 66,
  F10: 67,
  F11: 68,
  F12: 69,
  F13: 104,
  F14: 105,
  F15: 106,
  F16: 107,
  F17: 108,
  F18: 109,
  F19: 110,
  F20: 111,
  F21: 112,
  F22: 113,
  F23: 114,
  F24: 115,
  NumLock: 83,
  Numpad0: 98,
  Numpad1: 89,
  Numpad2: 90,
  Numpad3: 91,
  Numpad4: 92,
  Numpad5: 93,
  Numpad6: 94,
  Numpad7: 95,
  Numpad8: 96,
  Numpad9: 97,
  NumpadAdd: 87,
  NumpadDecimal: 99,
  NumpadDivide: 84,
  NumpadEnter: 88,
  NumpadEqual: 103,
  NumpadMultiply: 85,
  NumpadSubtract: 86,
};

export const MAX_DELAY = 10000; // the official editor's limit

const BUTTONS = { 0: 1, 1: 4, 2: 2, 3: 16, 4: 8 }; // DOM button -> macro mouse code

// One DOM event -> {type, code, down} or null when it cannot be a macro event.
export function inputFromEvent(e) {
  if (e.type === 'wheel') {
    if (e.deltaX === 0 && e.deltaY !== 0) return { type: 3, code: e.deltaY < 0 ? 1 : 255, down: false };
    if (e.deltaY === 0 && e.deltaX !== 0) return { type: 4, code: e.deltaX > 0 ? 255 : 1, down: false };
    return null;
  }
  if (e.type === 'mousedown' || e.type === 'mouseup') {
    const code = BUTTONS[e.button];
    return code ? { type: 1, code, down: e.type === 'mousedown' } : null;
  }
  if ((e.type === 'keydown' || e.type === 'keyup') && !e.repeat && HID[e.code] !== undefined) {
    return { type: 2, code: HID[e.code], down: e.type === 'keydown' };
  }
  return null;
}

// A log of {type, code, down, time} in ms becomes events; each delay is the wait before the next one.
export function eventsFromInput(log) {
  return log.map((entry, i) => ({
    type: entry.type, code: entry.code, down: entry.down,
    delay: i === log.length - 1 ? 0 : Math.max(0, Math.min(MAX_DELAY, Math.round(log[i + 1].time - entry.time))),
  }));
}

const MOUSE_NAMES = { 1: 'Left click', 2: 'Right click', 4: 'Middle click', 8: 'Mouse forward', 16: 'Mouse back' };
const WHEEL_NAMES = { 3: { 1: 'Scroll up', 255: 'Scroll down' }, 4: { 1: 'Scroll right', 255: 'Scroll left' } };

const MODIFIERS = { 224: 'Left Ctrl', 225: 'Left Shift', 226: 'Left Alt', 227: 'Left Win', 228: 'Right Ctrl', 229: 'Right Shift', 230: 'Right Alt', 231: 'Right Win' };

// Short text for one macro event, e.g. "A" or "Left click".
export function describeEvent(e) {
  if (e.type === 1) return MOUSE_NAMES[e.code] ?? `Mouse ${e.code}`;
  if (e.type === 3 || e.type === 4) return WHEEL_NAMES[e.type][e.code] ?? `Scroll ${e.code}`;
  if (e.type === 2 && MODIFIERS[e.code]) return MODIFIERS[e.code];
  const hit = CATALOG.flatMap(g => g.keycodes).find(k => k.type === 32 && k.value1 === 0 && k.value2 === e.code);
  return hit?.name ?? `Key ${e.code}`;
}
