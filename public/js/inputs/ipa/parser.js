// Port of vietify/inputs/ipa/parser.py: IPA word -> syllables
// {stress, onset, medial, vowel, offglide, coda, long}.
//
// The PEG rule structure is transcribed by hand (ordered choice commits to the
// first alternative that matches, like parsimonious); every symbol list comes
// from the Python inventory through rules.generated.js (INVENTORY).

import { INVENTORY as INV } from "../../rules/generated.js";

const byLength = (symbols) => [...symbols].sort((a, b) => b.length - a.length);

// A literal matcher: (text, i) -> end index, or -1.
const literals = (symbols) => {
  const sorted = byLength(symbols);
  return (text, i) => {
    for (const symbol of sorted) if (text.startsWith(symbol, i)) return i + symbol.length;
    return -1;
  };
};

const LONG = INV.LENGTH_MARK;
const withLong = (matcher) => (text, i) => {
  const end = matcher(text, i);
  if (end < 0) return -1;
  return text.startsWith(LONG, end) ? end + LONG.length : end;
};

const stress = literals(INV.STRESS);
const initialConsonant = literals(INV.ONSETS);
const apprxEnding = literals(INV.FOREIGN_CODAS);
const glide = literals(INV.GLIDES);
const nasalVowel = withLong(literals(INV.NASAL_VOWELS));
const vowel = withLong(literals(INV.VOWELS));
const trueDiphthong = withLong(
  literals([...Object.keys(INV.CLOSING_DIPHTHONGS), ...INV.CENTERING_DIPHTHONGS]),
);
const diphthongBeforeVowelCore = literals(
  Object.keys(INV.CLOSING_DIPHTHONGS).filter((k) => !k.endsWith("j")),
);

const optStress = (text, i) => {
  const end = stress(text, i);
  return end < 0 ? i : end;
};

// EndingConsonant: the native finals, each with the guard Python writes in the
// grammar. The guards are matched by hand here; fail loudly if they change.
const EXPECTED_GUARDS = {
  "tʃ": "",
  t: '!"ʃ" !"ʰ" !("s" Vowel)',
  k: '!(Stress? "w") !"ʰ"',
  p: '!"ʰ"',
  m: "",
  n: "",
  "ŋ": "",
};
for (const [symbol, guard] of INV.NATIVE_CODAS) {
  if (EXPECTED_GUARDS[symbol] !== guard) {
    throw new Error(`native final ${symbol} changed its guard; update ipaParser.js`);
  }
}
const nativeCodas = byLength(INV.NATIVE_CODAS.map(([symbol]) => symbol));

function guardHolds(symbol, text, after) {
  if (symbol === "t") {
    return !text.startsWith("ʃ", after) && !text.startsWith("ʰ", after)
      && !(text.startsWith("s", after) && vowel(text, after + 1) >= 0);
  }
  if (symbol === "k") {
    return !text.startsWith("w", optStress(text, after)) && !text.startsWith("ʰ", after);
  }
  if (symbol === "p") return !text.startsWith("ʰ", after);
  return true;
}

function endingConsonant(text, i) {
  for (const symbol of nativeCodas) {
    if (text.startsWith(symbol, i) && guardHolds(symbol, text, i + symbol.length)) {
      return i + symbol.length;
    }
  }
  return -1;
}

const anyEnding = (text, i) => {
  const end = endingConsonant(text, i);
  return end >= 0 ? end : apprxEnding(text, i);
};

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

// NasalVowelNucleus = Glide NasalVowel / NasalVowel
function nasalVowelNucleus(text, i) {
  const g = glide(text, i);
  if (g >= 0) {
    const end = nasalVowel(text, g);
    if (end >= 0) return end;
  }
  return nasalVowel(text, i);
}

// A final belongs to this syllable only if no vowel follows it.
const noVowelAhead = (text, i) =>
  diphthong(text, i) < 0 && nasalVowelNucleus(text, i) < 0 && vowel(text, i) < 0;

// nucleus matcher + final: { end, nucleus, ending } or null
function withCoda(nucleusMatcher, text, i) {
  const n = nucleusMatcher(text, i);
  if (n < 0) return null;
  const c = anyEnding(text, n);
  if (c < 0 || !noVowelAhead(text, c)) return null;
  return { end: c, nucleus: text.slice(i, n), ending: text.slice(n, c) };
}

// DiphthongBeforeVowel = Glide? (non-j closing diphthong) Long?
function diphthongBeforeVowel(text, i) {
  const g = glide(text, i);
  const end = diphthongBeforeVowelCore(text, g >= 0 ? g : i);
  if (end < 0) return -1;
  return text.startsWith(LONG, end) ? end + LONG.length : end;
}

// SyllableEnding = DiphthongWithEnding / VowelWithEnding / BareDiphthong / BareVowel
function syllableEnding(text, i) {
  let r = withCoda(diphthong, text, i) ?? withCoda(nasalVowelNucleus, text, i);
  if (r) return r;
  const nasal = nasalVowelNucleus(text, i);
  if (nasal >= 0) return { end: nasal, nucleus: text.slice(i, nasal), ending: null };

  r = withCoda(vowel, text, i);
  if (r) return r;

  // BareDiphthong = Diphthong !Vowel / DiphthongBeforeVowel
  const d = diphthong(text, i);
  if (d >= 0 && vowel(text, d) < 0) return { end: d, nucleus: text.slice(i, d), ending: null };
  const b = diphthongBeforeVowel(text, i);
  if (b >= 0) return { end: b, nucleus: text.slice(i, b), ending: null };

  const v = vowel(text, i);
  if (v >= 0) return { end: v, nucleus: text.slice(i, v), ending: null };
  return null;
}

const stressValue = (s) => (s === "ˈ" ? 1 : s === "ˌ" ? 2 : null);
const removeStress = (s) => s.replaceAll("ˈ", "").replaceAll("ˌ", "");

// Syllable = SyllableWithEnding / SyllableWithConsonant / SyllableBare
// `span` holds the text offsets of the slots: { onset, nucleus, coda } as [start, end] or null.
function endingSpans(nucleusStart, ending) {
  const nucleusEnd = nucleusStart + ending.nucleus.length;
  return {
    nucleus: [nucleusStart, nucleusEnd],
    coda: ending.ending ? [nucleusEnd, ending.end] : null,
  };
}

function syllable(text, i) {
  const s1end = optStress(text, i);
  const s1 = text.slice(i, s1end);
  const ic = initialConsonant(text, s1end);
  if (ic >= 0) {
    const initial = removeStress(text.slice(s1end, ic));
    const s2end = optStress(text, ic);
    const s2 = text.slice(ic, s2end);
    const ending = syllableEnding(text, s2end);
    if (ending) {
      return {
        end: ending.end,
        value: {
          stress: stressValue(s1 || s2), initial, nucleus: ending.nucleus, ending: ending.ending,
          span: { onset: [s1end, ic], ...endingSpans(s2end, ending) },
        },
      };
    }
    return {
      end: ic,
      value: {
        stress: stressValue(s1), initial, nucleus: null, ending: null,
        span: { onset: [s1end, ic], nucleus: null, coda: null },
      },
    };
  }
  const ending = syllableEnding(text, s1end);
  if (ending) {
    return {
      end: ending.end,
      value: {
        stress: stressValue(s1), initial: null, nucleus: ending.nucleus, ending: ending.ending,
        span: { onset: null, ...endingSpans(s1end, ending) },
      },
    };
  }
  return null;
}

const skipSpaces = (text, i) => {
  while (text[i] === " ") i++;
  return i;
};

/** Match as much of `text` as the Word rule can: { syllables, end }. */
function matchWord(text) {
  let i = skipSpaces(text, 0);
  if (text[i] === "/") i++;
  const syllables = [];
  for (;;) {
    const s = syllable(text, i);
    if (!s || s.end === i) break;
    syllables.push(s.value);
    i = s.end;
  }
  if (text[i] === "/") i++;
  i = skipSpaces(text, i);
  return { syllables, end: i };
}

// ---- slots (parser.split_nucleus / to_slots) --------------------------------

function splitNucleus(nucleus) {
  if (!nucleus) return { medial: null, vowel: null, offglide: null, long: false };
  const long = nucleus.includes(LONG);
  let rest = nucleus.replaceAll(LONG, "");
  let medial = null;
  if (INV.GLIDES.includes(rest[0]) && rest.length > 1) {
    medial = rest[0];
    rest = rest.slice(1);
  }
  const closing = INV.CLOSING_DIPHTHONGS[rest];
  const [vowelSlot, offglide] = closing ? closing : [rest, null];
  return { medial, vowel: vowelSlot, offglide, long };
}

function toSlots(raw) {
  const slots = {
    stress: raw.stress,
    onset: raw.initial,
    ...splitNucleus(raw.nucleus),
    coda: raw.ending,
    span: { ...raw.span },
  };
  if ((slots.onset === "j" || slots.onset === "w") && slots.vowel !== null && slots.medial === null) {
    slots.medial = slots.onset;
    slots.onset = null;
    // the glide, now part of the nucleus, still stands where it was in the text
    slots.span = { ...slots.span, nucleus: [slots.span.onset[0], slots.span.nucleus[1]], onset: null };
  }
  return slots;
}

const isMark = (char) => /\p{Mn}/u.test(char);

/**
 * Parse IPA into slot syllables; an unknown symbol is dropped, not fatal
 * (GEN-008). Returns { syllables, unknown, text }: `text` is the NFC form of
 * the input, and every syllable's `span` counts offsets in it.
 */
export function parseWithDiagnostics(input) {
  const whole = input.normalize("NFC");
  let text = whole;
  let origin = Array.from({ length: text.length + 1 }, (_, k) => k);
  const unknown = [];
  for (;;) {
    const { syllables, end } = matchWord(text);
    if (end >= text.length) {
      const back = (span) => (span ? [origin[span[0]], origin[span[1] - 1] + 1] : null);
      const slots = syllables.map(toSlots);
      for (const slot of slots) {
        slot.span = { onset: back(slot.span.onset), nucleus: back(slot.span.nucleus), coda: back(slot.span.coda) };
      }
      return { syllables: slots, unknown, text: whole };
    }
    const pos = Math.min(end, text.length - 1);
    let stop = pos + 1;
    while (stop < text.length && isMark(text[stop])) stop++;
    unknown.push(text.slice(pos, stop));
    text = text.slice(0, pos) + text.slice(stop);
    origin = [...origin.slice(0, pos), ...origin.slice(stop)];
  }
}

/** Parse IPA into slot syllables, dropping unknown symbols. */
export function parse(text) {
  return parseWithDiagnostics(text).syllables;
}
