// The order of the three result lines (IPA, close, native): the user moves them to compare.
// The main results and the sentence comparison keep their own order (their defaults differ).

export const MODE_IDS = ["ipa", "close", "native"];
export const DEFAULT_MAIN_ORDER = ["ipa", "native", "close"];
export const DEFAULT_COMPARE_ORDER = ["ipa", "close", "native"];

/** `value` if it is a permutation of the three modes, else `fallback`. */
export function normalizeOrder(value, fallback) {
  return Array.isArray(value) && value.length === MODE_IDS.length && MODE_IDS.every((id) => value.includes(id))
    ? [...value] : [...fallback];
}

/** A new order with `mode` moved by `delta` places (-1 earlier, +1 later), stopping at the ends. */
export function moveMode(order, mode, delta) {
  const from = order.indexOf(mode);
  const to = Math.max(0, Math.min(order.length - 1, from + delta));
  if (from < 0 || to === from) return [...order];
  const next = [...order];
  next.splice(from, 1);
  next.splice(to, 0, mode);
  return next;
}

/** The modes to show: a non-empty list of known modes, else all three. */
export function normalizeShown(value) {
  const kept = Array.isArray(value) ? MODE_IDS.filter((id) => value.includes(id)) : [];
  return kept.length ? kept : [...MODE_IDS];
}

/** `shown` with `mode` switched on or off; the last visible mode cannot be switched off. */
export function toggleShown(shown, mode) {
  if (!shown.includes(mode)) return MODE_IDS.filter((id) => id === mode || shown.includes(id));
  return shown.length > 1 ? shown.filter((id) => id !== mode) : [...shown];
}
