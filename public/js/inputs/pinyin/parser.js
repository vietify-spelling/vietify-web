// Port of vietify/pinyinParser.py: pinyin text -> syllables
// {initial, nucleus, ending, tone, pinyin, rhotic}.
//
// Only one syllable is ever parsed by the PEG (the segmentation below cuts
// written words into syllables first), so the grammar is ported as a single
// `syllable` matcher that must consume the whole string.

const INITIALS = ["zh", "ch", "sh", "b", "p", "m", "f", "d", "t", "n", "l", "g", "k", "h", "j", "q", "x", "r", "z", "c", "s"];
const ENDINGS = ["ng", "n"];
const VOWELS = ["a", "u", "o", "i", "e", "ê", "ü", "v"];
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

const VOWEL_LETTERS = "aeiouüêv";
const MAX_SYLLABLE = 6; // zhuang, chuang, shuang

/** Spelling conventions of pinyin -> the letters the grammar reads. */
function normalizeSyllable(text) {
  text = text.replace(/(?<=[jqx])u/gu, "ü");
  text = text.replace(/^yue$/u, "üe").replace(/^yuan$/u, "üan").replace(/^yun$/u, "ün").replace(/^yu$/u, "ü");
  text = text.replace(/^([bpmf])o$/u, "$1uo");
  text = text.replace(/^(zh|ch|sh|[zcsr])i$/u, "$1v");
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

function oneSyllableUncached(text) {
  if (text === "er") return { initial: null, nucleus: "e", ending: null };
  const normalized = normalizeSyllable(text);
  if (!normalized || /[\s/]/u.test(normalized)) return null;
  const s = syllable(normalized, 0);
  if (!s || s.end !== normalized.length || !s.nucleus) return null;
  const spelled = (s.initial || "") + s.nucleus + (s.ending || "");
  if (spelled !== normalized) return null;
  // without an initial, pinyin writes i/u/ü as y/w
  if (!s.initial && "iuüv".includes(text[0])) return null;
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
  if (found === null) throw new Error(`could not parse pinyin input: ${JSON.stringify(letters)}`);
  return found;
}

/** One written pinyin word (any number of syllables) -> syllable objects. */
export function parseToken(input) {
  const text = input.normalize("NFC").toLowerCase();
  const letters = [];
  const tones = new Map();
  const breaks = new Set();

  const mark = (index, tone) => {
    if (tones.has(index)) throw new Error("a pinyin syllable can have only one tone mark");
    tones.set(index, tone);
  };

  for (const char of text) {
    if (char === "'" || char === "’") {
      breaks.add(letters.length);
    } else if ("012345".includes(char)) {
      if (!letters.length) throw new Error(`tone number without a syllable: ${JSON.stringify(text)}`);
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
    if (found.length > 1) throw new Error("use either a pinyin tone mark or tone number, not both");
    const textForm = joined.slice(start, stop);
    return { ...syl, tone: found.length ? found[0] : 5, pinyin: textForm, rhotic: rhotic || textForm === "er" };
  });
}

/** Parse pinyin text (words separated by spaces) into syllable objects. */
export function parse(text) {
  const result = [];
  for (const token of text.split(/\s+/u).filter(Boolean)) result.push(...parseToken(token));
  return result;
}
