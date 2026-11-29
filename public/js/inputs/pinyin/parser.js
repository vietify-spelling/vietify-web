// Port of vietify/inputs/pinyin/parser.py: pinyin text -> syllables
// {initial, nucleus, ending, tone, pinyin, word, rhotic}.
//
// Only one syllable is ever parsed by the PEG (the segmentation below cuts
// written words into syllables first), so the grammar is ported as a single
// `syllable` matcher that must consume the whole string.

import { InputError } from "../../core/errors.js";

const INITIALS = ["zh", "ch", "sh", "b", "p", "m", "f", "d", "t", "n", "l", "g", "k", "h", "j", "q", "x", "r", "z", "c", "s"];
const ENDINGS = ["ng", "n"];
const VOWELS = ["a", "u", "o", "i", "e", "ê", "ü", "ɨ"];
const GLIDES = ["yu", "w", "y"];
const TRUE_DIPHTHONGS = ["ei", "iao", "uai", "ou", "ai", "ao", "iu", "ua", "üa", "üe", "ie", "io", "ia", "uo", "ui"];

const lit = (list) => (text, i) => {
  for (const s of list) if (text.startsWith(s, i)) return i + s.length;
  return -1;
};
const initial = lit(INITIALS);
const ending = lit(ENDINGS);
const vowel = lit(VOWELS);
const glide = lit(GLIDES);
const trueDiphthong = lit(TRUE_DIPHTHONGS);

// Diphthong = Glide TrueDiphthong / Glide Vowel / TrueDiphthong
function diphthong(text, i) {
  const g = glide(text, i);
  if (g >= 0) {
    let end = trueDiphthong(text, g);
    if (end >= 0) return end;
    end = vowel(text, g);
    if (end >= 0) return end;
  }
  return trueDiphthong(text, i);
}

const noVowelAhead = (text, i) => diphthong(text, i) < 0 && vowel(text, i) < 0;

function withEnding(nucleusMatcher, text, i) {
  const n = nucleusMatcher(text, i);
  if (n < 0) return null;
  const e = ending(text, n);
  if (e < 0 || !noVowelAhead(text, e)) return null;
  return { end: e, nucleus: text.slice(i, n), ending: text.slice(n, e) };
}

// SyllableEnding = DiphthongWithEnding / VowelWithEnding / BareDiphthong / BareVowel
function syllableEnding(text, i) {
  let r = withEnding(diphthong, text, i);
  if (r) return r;
  r = withEnding(vowel, text, i);
  if (r) return r;
  const d = diphthong(text, i);
  if (d >= 0 && vowel(text, d) < 0) return { end: d, nucleus: text.slice(i, d), ending: null };
  const v = vowel(text, i);
  if (v >= 0) return { end: v, nucleus: text.slice(i, v), ending: null };
  return null;
}

// Syllable = SyllableWithEnding / SyllableWithConsonant / SyllableBare
function syllable(text, i) {
  const ic = initial(text, i);
  if (ic >= 0) {
    const e = syllableEnding(text, ic);
    if (e) return { end: e.end, initial: text.slice(i, ic), nucleus: e.nucleus, ending: e.ending };
    return { end: ic, initial: text.slice(i, ic), nucleus: null, ending: null };
  }
  const e = syllableEnding(text, i);
  if (e) return { end: e.end, initial: null, nucleus: e.nucleus, ending: e.ending };
  return null;
}

export const TONE_MARKS = {
  "ā": ["a", 1], "á": ["a", 2], "ǎ": ["a", 3], "à": ["a", 4],
  "ē": ["e", 1], "é": ["e", 2], "ě": ["e", 3], "è": ["e", 4],
  "ī": ["i", 1], "í": ["i", 2], "ǐ": ["i", 3], "ì": ["i", 4],
  "ō": ["o", 1], "ó": ["o", 2], "ǒ": ["o", 3], "ò": ["o", 4],
  "ū": ["u", 1], "ú": ["u", 2], "ǔ": ["u", 3], "ù": ["u", 4],
  "ǖ": ["ü", 1], "ǘ": ["ü", 2], "ǚ": ["ü", 3], "ǜ": ["ü", 4],
};

const VOWEL_LETTERS = "aeiouüêɨ";
const MAX_SYLLABLE = 6; // zhuang, chuang, shuang

/** Spelling conventions of pinyin -> the letters the grammar reads. */
function normalizeSyllable(text) {
  text = text.replace(/(?<=[jqx])u/gu, "ü");
  text = text.replace(/^yue$/u, "üe").replace(/^yuan$/u, "üan").replace(/^yun$/u, "ün").replace(/^yu$/u, "ü");
  text = text.replace(/^([bpmf])o$/u, "$1uo");
  text = text.replace(/^(zh|ch|sh|[zcsr])i$/u, "$1ɨ");
  return text;
}

const oneCache = new Map();

/** The grammar's syllable for `text` if it is exactly one pinyin syllable, else null. */
function oneSyllable(text) {
  if (oneCache.has(text)) return oneCache.get(text);
  const result = oneSyllableUncached(text);
  oneCache.set(text, result);
  return result;
}

// Syllabic nasals (嗯 ńg, 呣 m̀, 哼 hng, hm): a nasal with no vowel. They get the buzzing-vowel
// slot, so ng → `ưng`, m → `ưm`, hng → `hưng` (ZH-113).
const SYLLABIC_NASALS = { ng: [null, "ng"], m: [null, "m"], hm: ["h", "m"], hng: ["h", "ng"] };

function oneSyllableUncached(text) {
  if (text === "er") return { initial: null, nucleus: "e", ending: null };
  if (Object.hasOwn(SYLLABIC_NASALS, text)) {
    const [initial, ending] = SYLLABIC_NASALS[text];
    return { initial, nucleus: "ɨ", ending };
  }
  const normalized = normalizeSyllable(text);
  if (!normalized || /[\s/]/u.test(normalized)) return null;
  const s = syllable(normalized, 0);
  if (!s || s.end !== normalized.length || !s.nucleus) return null;
  const spelled = (s.initial || "") + s.nucleus + (s.ending || "");
  if (spelled !== normalized) return null;
  // without an initial, pinyin writes i/u/ü as y/w
  if (!s.initial && "iuüɨ".includes(text[0])) return null;
  return { initial: s.initial, nucleus: s.nucleus, ending: s.ending };
}

function isSyllable(letters, start, end, breaks) {
  const text = letters.slice(start, end);
  const s = oneSyllable(text);
  if (s === null) return null;
  // a syllable that starts with a, o, e needs an apostrophe after another one
  if (!s.initial && "aoeê".includes(text[0]) && start !== 0 && !breaks.has(start)) return null;
  return s;
}

/** Split a run of pinyin letters into syllables: [{start, stop, syllable, rhotic}]. */
export function segment(letters, breaks = new Set()) {
  const size = letters.length;
  const memo = new Map();

  function best(start) {
    if (start === size) return [];
    if (memo.has(start)) return memo.get(start);
    let result = null;
    for (let end = Math.min(size, start + MAX_SYLLABLE); end > start; end--) {
      let crossesBreak = false;
      for (const b of breaks) if (start < b && b < end) { crossesBreak = true; break; }
      if (crossesBreak) continue;
      const syl = isSyllable(letters, start, end, breaks);
      if (syl === null) continue;
      // erhua: an r that is not the initial of a following syllable
      const options = [[end, false]];
      if (end < size && letters[end] === "r" && !breaks.has(end)
        && (end + 1 === size || !VOWEL_LETTERS.includes(letters[end + 1]))) {
        options.unshift([end + 1, true]);
      }
      for (const [stop, rhotic] of options) {
        const rest = best(stop);
        if (rest !== null) {
          result = [{ start, stop, syllable: syl, rhotic }, ...rest];
          break;
        }
      }
      if (result !== null) break;
    }
    memo.set(start, result);
    return result;
  }

  const found = best(0);
  if (found === null) throw new InputError(`could not parse pinyin input: ${JSON.stringify(letters)}`, { language: "ch", token: letters });
  return found;
}

/**
 * An invisible mark (COMBINING GRAPHEME JOINER, it stays inside the word) after a syllable that
 * looks like 一 `yi1` or 不 `bu4` but is another character (衣, 部): tone sandhi (ZH-108) must not change
 * it. Only the Chinese-characters step writes it (script/chinese.js); typed pinyin cannot tell.
 */
export const FIXED_TONE = "͏";

/** One written pinyin word (any number of syllables) -> syllable objects. */
export function parseToken(input) {
  // `v` is how keyboards type ü (nv3 = nǚ, lve4 = lüè); the buzzing vowel of zi ci si ... is the
  // internal letter ɨ, never typed (ZH-110)
  const text = input.normalize("NFC").toLowerCase().replaceAll("v", "ü");
  const letters = [];
  const tones = new Map();
  const breaks = new Set();
  const fixed = new Set(); // letters followed by FIXED_TONE: that syllable is not 一 / 不, so ZH-108 leaves it (web only)

  const mark = (index, tone) => {
    if (tones.has(index)) throw new InputError("a pinyin syllable can have only one tone mark", { language: "ch", token: text });
    tones.set(index, tone);
  };

  for (const char of text) {
    if (char === FIXED_TONE) {
      if (letters.length) fixed.add(letters.length - 1);
    } else if (char === "'" || char === "’") {
      breaks.add(letters.length);
    } else if ("012345".includes(char)) {
      if (!letters.length) throw new InputError(`tone number without a syllable: ${JSON.stringify(text)}`, { language: "ch", token: text });
      mark(letters.length - 1, char === "0" ? 5 : Number(char));
    } else if (Object.hasOwn(TONE_MARKS, char)) {
      const [letter, tone] = TONE_MARKS[char];
      mark(letters.length, tone);
      letters.push(letter);
    } else {
      letters.push(char);
    }
  }

  const joined = letters.join("");
  return segment(joined, breaks).map(({ start, stop, syllable: syl, rhotic }) => {
    const found = [];
    for (let i = start; i < stop; i++) if (tones.has(i)) found.push(tones.get(i));
    if (found.length > 1) throw new InputError("use either a pinyin tone mark or tone number, not both", { language: "ch", token: text });
    const textForm = joined.slice(start, stop);
    return {
      ...syl,
      tone: found.length ? found[0] : 5,
      pinyin: textForm,
      fixed: [...fixed].some((i) => i >= start && i < stop),
      word: joined, // the whole written word, toneless (ZH-112)
      rhotic: rhotic || textForm === "er",
    };
  });
}

/** Parse pinyin text (words separated by spaces) into syllable objects. */
export function parse(text) {
  const result = [];
  for (const token of text.split(/\s+/u).filter(Boolean)) result.push(...parseToken(token));
  return result;
}

/** The syllable for `text` if it is exactly one pinyin syllable (toneless, no erhua), else null. */
export function oneSyllableOf(text) {
  const s = oneSyllable(text);
  return s === null ? null : { initial: s.initial, nucleus: s.nucleus, ending: s.ending, tone: 5, pinyin: text, word: text, rhotic: false };
}
