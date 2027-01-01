// Player choices, kept in this browser. Anything broken or missing falls back to the default.
const KEY = 'buzzkill.settings';
const GRAPHICS = ['high', 'low'];
const asks = q => typeof matchMedia === 'function' && matchMedia(q).matches;

export function readStore(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
export function writeStore(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full or blocked: play on without saving */ }
}

export function createSettings() {
  const listeners = new Set(), raw = readStore(KEY), saved = {};
  if (raw && typeof raw === 'object') {
    for (const k of ['sound', 'confirm', 'reducedMotion', 'autoLow', 'tips']) if (typeof raw[k] === 'boolean') saved[k] = raw[k];
    if (GRAPHICS.includes(raw.graphics)) saved.graphics = raw.graphics;
  }
  const defaults = { sound: true, confirm: null, reducedMotion: asks('(prefers-reduced-motion: reduce)'), graphics: 'high', tips: true, autoLow: false }; // autoLow: has the game turned graphics down by itself before?
  return {
    // confirm is null until the player chooses: then it goes by how they tap
    get: k => saved[k] ?? defaults[k],
    set(k, v) {
      saved[k] = v; // only what the player changed is stored, so defaults still follow the device
      writeStore(KEY, saved);
      for (const f of listeners) f(k, v);
    },
    onChange(f) { listeners.add(f); return () => listeners.delete(f); },
  };
}
