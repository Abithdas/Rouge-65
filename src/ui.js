import { connect } from './device.js';
import { createController } from './app.js';
import { createHistory, saveProfile, loadProfiles, exportProfiles, importProfiles } from './history.js';
import { decode, readRequests, validateState } from './protocol.js';
import { EFFECTS, KEYS, CUSTOM } from './keyboard.js';
import { rgbToHex, hexToRgb, hexToHsv, hsvToHex } from './color.js';

const $ = id => document.getElementById(id);
const CLOSE_HINT = 'Close the official Lethal Black app, then reconnect';

let device = null;
let controller = null;
let history = null; // kept across reconnects so undo and the original survive a replug
let painting = null; // slot indexes under the current drag

function showError(error) {
  const text = error.message.includes('Lethal Black') || error instanceof RangeError || error instanceof SyntaxError
    ? error.message
    : `${error.message}. If this keeps happening: ${CLOSE_HINT}.`;
  $('banner').textContent = text;
  $('banner').hidden = false;
}

async function run(action) {
  $('banner').hidden = true;
  try {
    await action();
  } catch (error) {
    showError(error);
  }
  render();
}

// Every change from a control goes through here.
const edit = change => run(() => controller.apply(state => {
  change(state.effect, state);
  state.effect.type = 1;
  state.effect.colorIndex = 0;
  if (state.effect.mode === 0) state.effect.color = 0;
  return state;
}));

function button(label, onClick, pressed) {
  const el = document.createElement('button');
  el.type = 'button';
  el.textContent = label;
  if (pressed !== undefined) el.setAttribute('aria-pressed', pressed);
  el.onclick = onClick;
  return el;
}

function render() {
  const connected = Boolean(controller);
  const state = history?.current;
  $('panel').hidden = !connected;
  $('connect').textContent = connected ? 'Reconnect' : 'Connect keyboard';
  $('undo').disabled = !connected || !history.canUndo;
  $('redo').disabled = !connected || !history.canRedo;
  $('restore').disabled = !connected || !history.original;
  if (!connected || !state) return;

  const { effect, keys } = state;
  const info = EFFECTS.find(e => e.mode === effect.mode) ?? EFFECTS[0];

  $('effects').replaceChildren(...EFFECTS.map(e => button(e.name, () => edit(s => {
    // Coming from Off, the colour flag is 0; start with the saved colour instead of rainbow.
    if (s.mode === 0 && e.color) s.color = 1;
    s.mode = e.mode;
  }), e.mode === effect.mode)));

  for (const name of ['brightness', 'speed']) {
    $(`${name}-row`).hidden = !info[name];
    $(name).value = effect[name];
    $(name).nextElementSibling.textContent = effect[name];
  }
  $('direction-row').hidden = !info.direction;
  $('directions').replaceChildren(...(info.direction ?? []).map((label, value) =>
    button(label, () => edit(s => { s.direction = value; }), effect.direction === value)));
  $('rainbow-row').hidden = !info.color;
  $('rainbow').checked = effect.color === 0;
  $('color-row').hidden = !info.color || effect.color === 0;
  $('color').value = hsvToHex(effect);

  renderBoard(effect, keys, info);
  renderProfiles();
}

function renderBoard(effect, keys, info) {
  const single = info.color && effect.color ? hsvToHex(effect) : null;
  for (const el of $('board').children) {
    const index = Number(el.dataset.index);
    let colour = 'var(--line)';
    if (effect.mode === CUSTOM) colour = rgbToHex(keys[index]);
    else if (single) colour = single;
    else if (effect.mode !== 0) colour = `hsl(${(Number(el.dataset.x) / 16) * 330} 90% 60%)`;
    el.style.borderColor = colour;
    el.style.boxShadow = effect.mode === 0 ? 'none' : `0 0 8px -2px ${colour}`;
  }
  $('preview-note').textContent = effect.mode === CUSTOM || effect.mode <= 1
    ? 'Preview of your colours.'
    : 'Colours only. The animation shows on the keyboard.';
}

function renderProfiles() {
  const profiles = Object.entries(loadProfiles(localStorage));
  $('profiles').replaceChildren(...profiles.map(([name, state]) => button(name, () => run(async () => {
    validateState(state);
    await controller.apply(state);
  }))));
}

function buildBoard() {
  $('board').replaceChildren(...KEYS.map(key => {
    const el = button(key.label, null);
    el.className = 'key';
    el.dataset.index = key.index;
    el.dataset.x = key.x;
    el.style.left = `calc(var(--u) * ${key.x})`;
    el.style.top = `calc(var(--u) * ${key.y})`;
    el.style.width = `calc(var(--u) * ${key.w} - 4px)`;
    el.style.height = 'calc(var(--u) - 4px)';
    // detail 0 means the key was activated from the keyboard, not a pointer.
    el.onclick = event => { if (event.detail === 0) paint([key.index]); };
    return el;
  }));
}

function paint(indexes) {
  const colour = hexToRgb($('paint').value);
  edit((effect, state) => {
    // Outside Custom the stored key colours are not what is showing, but they are kept for other keys.
    for (const i of indexes) state.keys[i] = colour;
    effect.mode = CUSTOM;
  });
}

function markUnderPointer(event) {
  const el = document.elementFromPoint(event.clientX, event.clientY)?.closest('.key');
  if (!painting || !el) return;
  painting.add(Number(el.dataset.index));
  el.style.borderColor = $('paint').value;
}

// A whole drag is one write and one undo step.
$('board').onpointerdown = event => {
  if (event.button !== 0) return;
  event.preventDefault();
  painting = new Set();
  markUnderPointer(event);
};
window.addEventListener('pointermove', markUnderPointer);
window.addEventListener('pointerup', () => {
  if (painting?.size) paint([...painting]);
  painting = null;
});
window.addEventListener('pointercancel', () => { painting = null; render(); });

$('connect').onclick = () => run(async () => {
  await device?.close().catch(() => {});
  device = controller = null;
  const next = await connect();
  try {
    if (history) {
      const resumed = createController({ device: next, history });
      await resumed.refresh();
      controller = resumed;
    } else {
      history = createHistory(decode(await next.send(readRequests())));
      controller = createController({ device: next, history });
    }
  } catch (error) {
    await next.close().catch(() => {});
    throw error;
  }
  device = next;
  device.onDisconnect = () => {
    device = controller = null;
    $('status').textContent = 'Keyboard disconnected. Plug it in and connect again.';
    render();
  };
  // The keyboard announces Fn lighting shortcuts; read them so undo stays accurate.
  let pending;
  device.onExternalChange = () => {
    clearTimeout(pending);
    pending = setTimeout(() => controller && run(() => controller.refresh()), 300);
  };
  $('status').textContent = 'Connected. Your lighting at first connection is saved as the original while this page stays open.';
});

$('undo').onclick = () => run(() => controller.undo());
$('redo').onclick = () => run(() => controller.redo());
$('restore').onclick = () => run(() => controller.restoreOriginal());
window.addEventListener('keydown', event => {
  if (!controller || !(event.ctrlKey || event.metaKey) || event.target.matches?.('input:not([type]), textarea')) return;
  const key = event.key.toLowerCase();
  const redo = key === 'y' || (key === 'z' && event.shiftKey);
  if (!redo && key !== 'z') return;
  event.preventDefault();
  run(() => (redo ? controller.redo() : controller.undo()));
});

// "change" fires when a slider or colour picker is released, so each adjustment is one write.
for (const name of ['brightness', 'speed']) {
  $(name).oninput = () => { $(name).nextElementSibling.textContent = $(name).value; };
  $(name).onchange = () => { const value = Number($(name).value); edit(s => { s[name] = value; }); };
}
$('rainbow').onchange = () => { const on = $('rainbow').checked; edit(s => { s.color = on ? 0 : 1; }); };
$('color').onchange = () => { const hsv = hexToHsv($('color').value); edit(s => Object.assign(s, hsv, { color: 1 })); };
$('paint-all').onclick = () => paint(KEYS.map(k => k.index));

$('save-form').onsubmit = event => {
  event.preventDefault();
  const name = $('profile-name').value.trim();
  if (!name) return;
  run(() => {
    if (name in loadProfiles(localStorage) && !confirm(`Replace the profile "${name}"?`)) return;
    saveProfile(localStorage, name, history.current);
    $('profile-name').value = '';
  });
};
$('export').onclick = () => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([exportProfiles(localStorage)], { type: 'application/json' }));
  link.download = 'rogue65-profiles.json';
  link.click();
  URL.revokeObjectURL(link.href);
};
$('import').onchange = () => run(async () => {
  const [file] = $('import').files;
  $('import').value = '';
  if (file) importProfiles(localStorage, await file.text(), validateState);
});

buildBoard();
if (!navigator.hid) {
  $('connect').disabled = true;
  $('status').textContent = 'Use Chrome or Edge on a desktop computer.';
}
render();
