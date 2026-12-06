import { KEYS } from './keyboard.js';
import { describeEntry, isProtected } from './keymap.js';
import { planRemap, withEntry, filterCatalog, shortName, FN_SLOT, changedSlots, withLayer } from './ui-remap.js';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const toEntry = k => ({ type: k.type, value1: k.value1, value2: k.value2, value3: k.value3 });

// The Keys tab. `host` supplies state, the stored backup and a way to write one change.
export function createKeysTab({ $, host }) {
  let layer = 0;
  let target = null; // slot being edited

  const board = $('keymap-board');
  board.replaceChildren(...KEYS.map(key => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'key keycap';
    el.dataset.slot = key.index;
    el.style.left = `calc(var(--u) * ${key.x})`;
    el.style.top = `calc(var(--u) * ${key.y})`;
    el.style.width = `calc(var(--u) * ${key.w} - 4px)`;
    el.style.height = 'calc(var(--u) - 4px)';
    el.onclick = () => openPicker(key);
    return el;
  }));

  function render() {
    const state = host.state();
    if (!state?.keymap) return;
    const saved = host.backupState()?.keymap?.[layer];
    $('layers').replaceChildren(...['Layer 0: normal', 'Layer 1: hold Fn'].map((label, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.setAttribute('aria-pressed', i === layer);
      b.onclick = () => { layer = i; render(); };
      return b;
    }));
    const changed = changedSlots(state, host.backupState(), layer);
    $('layer-reset').disabled = !changed.length;
    $('layer-changed').textContent = changed.length ? `${changed.length} key${changed.length === 1 ? ' differs' : 's differ'} from your backup on this layer (marked with a dot).` : 'This layer matches your backup.';
    for (const el of board.children) {
      const slot = Number(el.dataset.slot);
      const entry = state.keymap[layer][slot];
      const key = KEYS.find(k => k.index === slot);
      el.replaceChildren(
        Object.assign(document.createElement('span'), { textContent: shortName(entry) }),
        Object.assign(document.createElement('small'), { textContent: key.label }));
      el.title = `${key.label}: ${describeEntry(entry)}`;
      el.classList.toggle('changed', Boolean(saved) && !same(entry, saved[slot]));
      el.classList.toggle('special', isProtected(entry) || slot === FN_SLOT);
    }
  }

  function fillPicker() {
    const list = $('picker-list');
    list.replaceChildren(...filterCatalog($('picker-search').value).flatMap(group => {
      const head = Object.assign(document.createElement('h3'), { textContent: group.label });
      const row = document.createElement('div');
      row.append(...group.keycodes.map(k => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = k.name;
        b.onclick = () => choose(toEntry(k));
        return b;
      }));
      return [head, row];
    }));
  }

  function openPicker(key) {
    target = key;
    const entry = host.state().keymap[layer][key.index];
    $('picker-title').textContent = `${key.label} on layer ${layer}: now ${describeEntry(entry)}`;
    $('picker-search').value = '';
    const saved = host.backupState()?.keymap?.[layer]?.[key.index];
    $('picker-reset').disabled = !saved || same(saved, entry);
    fillPicker();
    $('picker').showModal();
    $('picker-search').focus();
  }

  async function choose(entry) {
    const { index } = target;
    $('picker').close();
    const { warnings } = planRemap(host.state(), layer, index, entry);
    if (warnings.length && !confirm(`${warnings.join('\n\n')}\n\nChange it anyway?`)) return;
    await host.change(layer, index, entry);
  }

  $('layer-reset').onclick = async () => {
    const count = changedSlots(host.state(), host.backupState(), layer).length;
    if (!count || !confirm(`Put ${count} key${count === 1 ? '' : 's'} on layer ${layer} back to your backup? You can undo this.`)) return;
    await host.resetLayer(layer);
  };
  $('picker-search').oninput = fillPicker;
  $('picker-reset').onclick = () => choose(host.backupState().keymap[layer][target.index]);
  return { render };
}
