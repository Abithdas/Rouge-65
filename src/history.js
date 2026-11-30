const KEY = 'rogue65.profiles';
const copy = v => structuredClone(v);
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

export function createHistory(initial = null) {
  const original = copy(initial);
  let current = copy(initial);
  let past = [];
  let future = [];
  return {
    get current() { return copy(current); },
    get original() { return copy(original); },
    get canUndo() { return past.length > 0; },
    get canRedo() { return future.length > 0; },
    commit(state) {
      if (current !== null) past.push(current);
      current = copy(state);
      future = [];
    },
    peekUndo() { return copy(past.at(-1) ?? null); },
    peekRedo() { return copy(future.at(-1) ?? null); },
    undo() {
      if (!past.length) return;
      future.push(current);
      current = past.pop();
    },
    redo() {
      if (!future.length) return;
      past.push(current);
      current = future.pop();
    },
  };
}

export function loadProfiles(store) {
  try {
    const data = JSON.parse(store.getItem(KEY));
    return isObject(data) ? data : {};
  } catch {
    return {};
  }
}

export function saveProfile(store, name, state) {
  store.setItem(KEY, JSON.stringify({ ...loadProfiles(store), [name]: state }));
}

export function exportProfiles(store) {
  return JSON.stringify(loadProfiles(store), null, 1);
}

// All or nothing: one bad profile rejects the whole file.
export function importProfiles(store, json, validate = () => {}) {
  const data = JSON.parse(json);
  if (!isObject(data) || !Object.values(data).every(isObject)) throw new Error('Not a Rogue 65 profile file');
  Object.values(data).forEach(s => validate(s));
  store.setItem(KEY, JSON.stringify({ ...loadProfiles(store), ...data }));
}
