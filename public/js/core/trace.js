// Trace support: which part of the IPA became which letters of the spelling.
//
// A syllable is spelled as before; on the side every letter of its spelling
// keeps the list of *pieces* it comes from. A piece is one slot of one
// syllable of the IPA: its onset, its nucleus (glide + vowel + offglide) or its
// final. The conversion code only pays for this when a trace is active.

/** Tag in a letter's list: the letter is an inserted vowel (no IPA of its own). */
export const EPENTHETIC = -2;

let active = null;

/** The active trace, or null. */
export const current = () => active;

/** Run `fn` with a fresh trace; returns { value, trace }. */
export function withTrace(fn, seed = {}) {
  const previous = active;
  active = {
    pieces: [], // { kind, sym, lang, slot, word, a, b }  (a, b: offsets inside `word`'s text)
    fragments: [], // Tagged strings in the order they appear in the output
    words: [], // the text of every processed word, in order
    word: 0, // index of the word being converted
    base: 0, // offset of the converted string inside that word
    lang: "",
    ...seed,
  };
  try {
    const value = fn();
    return { value, trace: active };
  } finally {
    active = previous;
  }
}

/** Run `fn` with no trace active (text converted from another source than the shown IPA). */
export function untraced(fn) {
  const previous = active;
  active = null;
  try {
    return fn();
  } finally {
    active = previous;
  }
}

/** Register a piece of the IPA; returns its id. */
export function addPiece(piece) {
  active.pieces.push({ word: active.word, lang: active.lang, ...piece });
  return active.pieces.length - 1;
}

// ---- strings whose letters know their pieces ---------------------------------------------

const union = (lists) => {
  const out = [];
  for (const list of lists) for (const tag of list) if (!out.includes(tag)) out.push(tag);
  return out;
};

/** A string plus, per UTF-16 unit, the tags (piece ids) of that letter; tags may be null (not traced). */
export class Tagged {
  constructor(text, tags = null) {
    this.text = text;
    this.tags = tags;
  }

  /** Apply a string function; letters that survive keep their tags, changed ones take the tags of what they replaced. */
  map(fn) {
    const next = fn(this.text);
    if (next === this.text) return this;
    if (!this.tags) return new Tagged(next, null);
    const old = this.text;
    let p = 0;
    while (p < old.length && p < next.length && old[p] === next[p]) p++;
    let s = 0;
    while (s < old.length - p && s < next.length - p && old[old.length - 1 - s] === next[next.length - 1 - s]) s++;
    const oldMid = this.tags.slice(p, old.length - s);
    const newLen = next.length - p - s;
    let mid;
    if (oldMid.length === newLen) mid = oldMid;
    else {
      let tag = union(oldMid);
      if (!tag.length) tag = p > 0 ? this.tags[p - 1] : (this.tags[old.length - s] ?? []);
      mid = Array.from({ length: newLen }, () => tag);
    }
    return new Tagged(next, [...this.tags.slice(0, p), ...mid, ...this.tags.slice(old.length - s)]);
  }

  /** Same letters, but text replaced by a string of equal length (e.g. upper case). */
  static same(tagged, text) {
    return new Tagged(text, tagged.tags);
  }
}

/** Record a finished syllable spelling so the trace can place it in the output. */
export function emit(tagged) {
  if (active && tagged.tags) active.fragments.push(tagged);
}

/**
 * Cut the final output into parts, one per run of letters with the same tags.
 * The fragments were emitted in output order, so each is searched for after the
 * previous one; everything between fragments (hyphens, spaces, punctuation,
 * an arrow) is a part without tags. Returns [{ t, tags }].
 */
export function partsOf(text, fragments) {
  const lower = text.toLowerCase();
  const tags = new Array(text.length).fill(null);
  let cursor = 0;
  for (const fragment of fragments) {
    const needle = fragment.text.toLowerCase();
    if (!needle) continue;
    const at = lower.indexOf(needle, cursor);
    if (at < 0) continue; // an untraced piece of text; leave it plain
    for (let i = 0; i < needle.length; i++) tags[at + i] = fragment.tags[i];
    cursor = at + needle.length;
  }
  const parts = [];
  for (let i = 0; i < text.length; i++) {
    const tag = tags[i];
    const last = parts[parts.length - 1];
    if (last && last.tags === tag) last.t += text[i];
    else parts.push({ t: text[i], tags: tag });
  }
  return parts;
}

// ---- alignment of two close strings --------------------------------------------------------

const BAND = 48;

// Marks that the clean-up adds or removes freely (stress, palatalisation, length, tilde, accents)
// are cheap to leave unmatched, so they do not pull the letters beside them out of line.
const MARKS = /[ˈˌʲːˑʰʷ̩̃\p{Mn}]/u;
const gap = (unit) => (MARKS.test(unit) ? 0.2 : 1);

/**
 * For every unit of `next`, the index of the unit of `old` it corresponds to
 * (-1: none). The two strings differ by small local edits, so a banded edit
 * distance with its traceback is enough; matches are preferred to edits.
 */
export function alignMap(next, old) {
  const n = next.length;
  const m = old.length;
  const map = new Int32Array(n).fill(-1);
  if (next === old) {
    for (let i = 0; i < n; i++) map[i] = i;
    return map;
  }
  if (Math.abs(n - m) > BAND) return map;
  const width = 2 * BAND + 1;
  const inf = 1e9;
  const eps = 1e-9;
  // cost[i][j - i + BAND]: first i units of next against the first j units of old
  const cost = Array.from({ length: n + 1 }, () => new Float64Array(width).fill(inf));
  const get = (i, j) => {
    const d = j - i + BAND;
    return j < 0 || d < 0 || d >= width ? inf : cost[i][d];
  };
  const swap = (i, j) => (next[i - 1] === old[j - 1] ? 0 : 1);
  cost[0][BAND] = 0;
  for (let i = 0; i <= n; i++) {
    for (let j = Math.max(0, i - BAND); j <= Math.min(m, i + BAND); j++) {
      if (i === 0 && j === 0) continue;
      let best = inf;
      if (i > 0 && j > 0) best = get(i - 1, j - 1) + swap(i, j);
      if (i > 0) best = Math.min(best, get(i - 1, j) + gap(next[i - 1])); // a unit of next without partner
      if (j > 0) best = Math.min(best, get(i, j - 1) + gap(old[j - 1])); // a unit of old dropped
      cost[i][j - i + BAND] = Math.min(best, inf);
    }
  }
  if (get(n, m) >= inf) return map;
  let i = n;
  let j = m;
  while (i > 0 && j > 0) {
    const here = get(i, j);
    if (Math.abs(here - (get(i - 1, j - 1) + swap(i, j))) < eps) {
      map[i - 1] = j - 1;
      i--;
      j--;
    } else if (Math.abs(here - (get(i - 1, j) + gap(next[i - 1]))) < eps) i--;
    else j--;
  }
  // a unit without partner takes the origin of its neighbour, so spans stay whole
  for (let k = 1; k < n; k++) if (map[k] < 0) map[k] = map[k - 1];
  for (let k = n - 2; k >= 0; k--) if (map[k] < 0) map[k] = map[k + 1];
  return map;
}

// ---- written input (pinyin, Hepburn, Hangul) ------------------------------------------------
//
// These languages have no IPA text to cut up: the IPA line is *built* from the slots of their
// syllables. The builder registers the pieces under keys ("chunk.word.syllable"); the spelling
// runs later (once per mode) and binds the same keys to the slots it builds again.

/**
 * The IPA of one word's slots, joined; when a trace is active the pieces are registered with
 * offsets in the whole IPA text (`base` is where this word starts in it).
 */
export function writeSlots(slots, { rhotic = [], base = 0, key = "" } = {}) {
  let out = "";
  const trace = active;
  slots.forEach((s, i) => {
    const pc = { onset: null, nucleus: null, coda: null };
    const put = (kind, text, slot) => {
      const a = base + out.length;
      out += text;
      if (trace) pc[kind] = addPiece({ kind, a, b: base + out.length, abs: true, norm: text, slot });
    };
    if (s.onset) put("onset", s.onset, { onset: s.onset });
    const nucleus = (s.medial || "") + (s.vowel || "") + (s.offglide || "") + (s.long ? "ː" : "");
    if (nucleus) put("nucleus", nucleus, { medial: s.medial, vowel: s.vowel, offglide: s.offglide, long: s.long });
    if (s.coda) put("coda", s.coda, { coda: s.coda });
    if (rhotic[i]) out += "˞";
    if (trace) {
      trace.pieceByKey ??= new Map();
      trace.pieceByKey.set(`${key}.${i}`, pc);
    }
  });
  return out;
}

/** Give slots built again by the spelling the pieces `writeSlots` registered; returns the slots. */
export function bindSlots(slots, key) {
  const registry = active?.pieceByKey;
  if (registry) slots.forEach((slot, i) => { slot.pc = registry.get(`${key}.${i}`) ?? null; });
  return slots;
}
