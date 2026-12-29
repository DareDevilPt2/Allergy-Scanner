// Everything is stored only on this device, in localStorage.
// If localStorage is unavailable (some private-browsing modes), settings are
// kept in memory for this visit only.

const KEY_ALLERGENS = 'allergenScanner.allergens.v1';
const KEY_DISCLAIMER = 'allergenScanner.disclaimerAccepted.v1';
const memory = {};

function get(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return key in memory ? memory[key] : null;
  }
}

function set(key, value) {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    memory[key] = value;
    return false;
  }
}

export function storageWorks() {
  try {
    const k = '__test__';
    window.localStorage.setItem(k, '1');
    window.localStorage.removeItem(k);
    return true;
  } catch {
    return false;
  }
}

export function loadSelection() {
  try {
    const raw = JSON.parse(get(KEY_ALLERGENS) || 'null');
    if (!raw) return null;
    return {
      selected: Array.isArray(raw.selected) ? raw.selected.filter((x) => typeof x === 'string') : [],
      custom: Array.isArray(raw.custom)
        ? raw.custom
            .filter((c) => c && typeof c.name === 'string' && c.name.trim())
            .map((c) => ({
              id: String(c.id || c.name),
              name: c.name.trim(),
              aliases: Array.isArray(c.aliases) ? c.aliases.filter((a) => typeof a === 'string' && a.trim()) : [],
            }))
        : [],
    };
  } catch {
    return null;
  }
}

export function saveSelection(selection) {
  return set(KEY_ALLERGENS, JSON.stringify(selection));
}

export function isEmptySelection(sel) {
  return !sel || ((sel.selected || []).length === 0 && (sel.custom || []).length === 0);
}

export function disclaimerAccepted() {
  return get(KEY_DISCLAIMER) === 'yes';
}

export function acceptDisclaimer() {
  return set(KEY_DISCLAIMER, 'yes');
}
