// Port of vietify/converter.py: slots -> Vietnamese spelling, for IPA, pinyin,
// Hepburn and Hangul input.

import { LANG } from "./rules.generated.js";
import { getRules } from "./rules.js";
import { parseWithDiagnostics } from "./ipaParser.js";
import { repair } from "./repair.js";
import { spell } from "./lookup.js";
import * as spelling from "./spelling.js";
import { RU_STRESS_SIGN } from "./langs.js";
import { pinyinToSlots } from "./pinyin.js";
import { hepburnToSlots, parseHepburn, HepburnParseError } from "./hepburn.js";
import * as hangul from "./hangul.js";
import { EPENTHETIC, Tagged, addPiece, alignMap, bindSlots, current, emit, writeSlots } from "./trace.js";

export const COMBINE_ACUTE = "́"; // sắc
export const COMBINE_GRAVE = "̀"; // huyền
export const COMBINE_HOOK_ABOVE = "̉"; // hỏi
export const COMBINE_MACRON = "̄"; // 1st tone

const MODE_ALIASES = { weak: "close", strong: "native" };

/** Map a mode name (or legacy alias) to "close" or "native". */
export function normalizeMode(mode) {
  mode = MODE_ALIASES[mode] ?? mode;
  if (mode !== "close" && mode !== "native") {
    throw new Error(`mode must be 'close' or 'native' (aliases 'weak', 'strong'), got ${JSON.stringify(mode)}`);
  }
  return mode;
}

const rulesFor = (mode, language) => getRules(normalizeMode(mode), language);

function applyVowelEpenthesis(vie, options) {
  const replacement = options.vowelEpenthesis?.replacement ?? "ơ";
  return vie.replace(/._/gu, (match) => spelling.kCQu(match[0], replacement));
}

function shouldSkipVowelEpenthesis(options, isLastSyllable) {
  const v = options.vowelEpenthesis ?? {};
  return Boolean(v.skipAll || (v.skipLast && isLastSyllable));
}

/** Upper case the Latin letters only; an IPA letter close keeps (U+0250-02AF) stays (RU-108). */
function upperLatin(text) {
  return [...text].map((c) => (c >= "ɐ" && c <= "ʯ" ? c : c.toUpperCase())).join("");
}

/** Letters of a spelled syllable with the pieces (slot ids, `syllable.pc`) each came from. */
function tagSegments(vie, segs, pc) {
  if (!pc) return new Tagged(vie, null);
  const tags = [];
  for (const [text, slots] of segs) {
    const tag = [];
    for (const slot of slots) {
      if (slot === "epen") tag.push(EPENTHETIC);
      else if (pc[slot] !== undefined && pc[slot] !== null) tag.push(pc[slot]);
    }
    for (let i = 0; i < text.length; i++) tags.push(tag);
  }
  return new Tagged(vie, tags);
}

/** Convert one slot syllable into Vie spelling; the Tagged result also says where each letter came from. */
export function syllableToVieTagged(syllable, options = {}, isLastSyllable = false, { mode, hasFollowingConsonant = false }) {
  mode = normalizeMode(mode);
  const rules = rulesFor(mode, options.language);
  const [head, vie, isNull, segs] = spell(rules, syllable, { final: !hasFollowingConsonant });
  let t = tagSegments(vie, segs, syllable.pc);
  t = t.map((v) => spelling.gi(spelling.gh(spelling.glideVowels(v), head), head));

  if (isNull) {
    if (mode === "native") {
      if (shouldSkipVowelEpenthesis(options, isLastSyllable)) return new Tagged("", t.tags ? [] : null);
      t = t.map((v) => applyVowelEpenthesis(v, options));
      t = t.map(spelling.initialK); // a bare k + ơ is still cơ (GEN-017)
    } else {
      t = t.map((v) => v.replaceAll(rules.NULL_MAPPING, ""));
    }
  } else {
    t = t.map(spelling.initialYe).map(spelling.initialK).map(spelling.finalConsonant);
  }

  if (options.uppercaseStress && syllable.stress) return t.map(upperLatin);
  return t;
}

/** Convert one slot syllable into Vie spelling. */
export function syllableToVie(syllable, options = {}, isLastSyllable = false, context = {}) {
  return syllableToVieTagged(syllable, options, isLastSyllable, context).text;
}

const followingConsonant = (slots, idx) =>
  idx + 1 < slots.length && Boolean(slots[idx + 1].onset) && !slots[idx + 1].vowel;

// ---- IPA input -----------------------------------------------------------------

const cleanIpaItem = (item) => item.replaceAll("ɝˈ", "əˈɹ").replaceAll("ɝ", "əɹ");

function normalizeStress(ast) {
  const stressCount = ast.filter((s) => s.stress).length;
  const vowelCount = ast.filter((s) => s.vowel).length;
  if (stressCount !== vowelCount) return;
  const secondary = ast.find((s) => s.stress === 2);
  if (secondary) secondary.stress = null;
}

function stressedNucleus(ipa) {
  const position = ipa.indexOf(RU_STRESS_SIGN);
  if (position < 0) return null;
  const prefix = ipa.slice(0, position).replaceAll(RU_STRESS_SIGN, "");
  const { syllables } = parseWithDiagnostics(prefix);
  return syllables.filter((s) => s.vowel).length - 1;
}

function setStressedNucleus(ast, index) {
  const nuclei = ast.filter((s) => s.vowel);
  if (index >= 0 && index < nuclei.length) nuclei[index].stress = 1;
}

function dropLoneStress(ast) {
  if (ast.filter((s) => s.vowel).length < 2) ast.forEach((s) => { s.stress = null; });
}

function moveStressFromEmptySyllables(ast) {
  ast.forEach((syllable, idx) => {
    if (syllable.stress && !syllable.vowel && idx + 1 < ast.length) {
      ast[idx + 1].stress = syllable.stress;
      syllable.stress = null;
    }
  });
}

function convertAstToVie(ast, options, mode) {
  const parts = [];
  ast.forEach((syllable, idx) => {
    const tagged = syllableToVieTagged(syllable, options, idx === ast.length - 1, {
      mode,
      hasFollowingConsonant: followingConsonant(ast, idx),
    });
    emit(tagged);
    if (idx !== 0 && tagged.text) parts.push("-");
    parts.push(tagged.text);
  });
  return parts.join("");
}

/**
 * Trace: register the onset, nucleus and final of every syllable as pieces of the word being
 * converted (`item` is the IPA text given to the parser, `parsedText` its NFC form) and note
 * them in `syllable.pc`.
 */
function registerPieces(ast, parsedText, item) {
  const trace = current();
  const toItem = alignMap(parsedText, item);
  const place = (span) => (span ? [trace.base + toItem[span[0]], trace.base + toItem[span[1] - 1] + 1] : null);
  for (const syllable of ast) {
    const pc = { onset: null, nucleus: null, coda: null };
    const make = (kind, span, slot) => {
      const [a, b] = place(span) ?? [];
      if (a === undefined) return null;
      return addPiece({ kind, a, b, norm: parsedText.slice(span[0], span[1]), slot });
    };
    if (syllable.onset) pc.onset = make("onset", syllable.span.onset, { onset: syllable.onset });
    if (syllable.medial || syllable.vowel || syllable.offglide) {
      const { medial, vowel, offglide, long } = syllable;
      pc.nucleus = make("nucleus", syllable.span.nucleus, { medial, vowel, offglide, long });
    }
    if (syllable.coda) pc.coda = make("coda", syllable.span.coda, { coda: syllable.coda });
    syllable.pc = pc;
  }
}

function convertIpaItem(item, options, mode) {
  let cleaned = cleanIpaItem(item);
  if (/^\p{Nd}+(?:[.,]\p{Nd}+)*$/u.test(cleaned)) return { ipa: item, ast: [], vie: item, unknown: [] };

  const stressed = stressedNucleus(cleaned);
  cleaned = cleaned.replaceAll(RU_STRESS_SIGN, "");

  let { syllables: ast, unknown, text: parsedText } = parseWithDiagnostics(cleaned);
  if (current()) registerPieces(ast, parsedText, item);
  if (stressed !== null) setStressedNucleus(ast, stressed);

  normalizeStress(ast);
  moveStressFromEmptySyllables(ast);
  if (options.uppercaseStress) dropLoneStress(ast);

  const rules = rulesFor(mode, options.language);
  const policy = { ...rules.REPAIR_POLICY, ...(options.repair ?? {}) };
  const repaired = repair(ast, policy, rules.SPLIT_CODAS, rules.SILENT_CODAS);
  const vie = convertAstToVie(repaired.syllables, options, mode);
  return { ipa: item, ast: repaired.syllables, vie, unknown };
}

/** Convert comma-separated IPA items into [{ipa, ast, vie}]. */
export function ipaToVie(ipa, options = {}, mode) {
  mode = normalizeMode(mode);
  return ipa.split(", ").map((item) => convertIpaItem(item, options, mode));
}

// ---- tone marks on Vietnamese spelling (pinyin) -----------------------------------

const VOWEL_LETTERS = "aeiouyäöü";
const DIACRITIC_VOWELS = "âăêôơư";

function vowelRun(vie) {
  const lower = vie.toLowerCase();
  const letters = VOWEL_LETTERS + DIACRITIC_VOWELS;
  let start = 0;
  if ((lower.startsWith("qu") || lower.startsWith("gi")) && lower.length > 2 && letters.includes(lower[2])) start = 2;
  else if (lower.startsWith("y") && lower.length > 1 && letters.includes(lower[1])) start = 1;
  while (start < lower.length && !letters.includes(lower[start])) start++;
  let end = start;
  while (end < lower.length && letters.includes(lower[end])) end++;
  return [start, end];
}

/** Put the tone mark on the main vowel, as Quốc Ngữ does (ZH-108). */
export function addTonalMarkToVowel(vie, tonalMark) {
  const [start, end] = vowelRun(vie);
  const run = vie.slice(start, end);
  if (!run) return vie;
  const lowerRun = run.toLowerCase();

  let index;
  const marked = [...lowerRun].map((c, i) => (DIACRITIC_VOWELS.includes(c) ? i : -1)).filter((i) => i >= 0);
  if (marked.length) index = marked[marked.length - 1];
  else if (run.length >= 2 && "ouü".includes(lowerRun[0]) && "aey".includes(lowerRun[1])) index = 1;
  else if (lowerRun === "iao" || (lowerRun.startsWith("ia") && end < vie.length)) index = 1;
  else index = 0;

  const position = start + index;
  return vie.slice(0, position) + (vie[position] + tonalMark).normalize("NFC") + vie.slice(position + 1);
}

const TONE_MARKS = { 1: COMBINE_MACRON, 2: COMBINE_ACUTE, 3: COMBINE_HOOK_ABOVE, 4: COMBINE_GRAVE, 5: "" };

/** Convert parsed pinyin syllables and attach their tone marks. */
export function convertTonalAstToVie(ast, options, mode) {
  const parts = [];
  ast.forEach((syllable, idx) => {
    const tone = syllable.tone ?? 5;
    if (!Object.hasOwn(TONE_MARKS, tone)) throw new Error(`invalid Chinese tone: ${tone}`);

    let tagged = syllableToVieTagged(syllable.slots ?? pinyinToSlots(syllable), options, idx === ast.length - 1, {
      mode,
      hasFollowingConsonant: idx + 1 < ast.length && Boolean(ast[idx + 1].initial) && !ast[idx + 1].nucleus,
    });

    const mark = TONE_MARKS[tone];
    if (mark) {
      const original = tagged.text;
      tagged = tagged.map((v) => addTonalMarkToVowel(v, mark));
      if (tagged.text === original && !/[aeiouyâăêôơưü]/iu.test(tagged.text)) {
        throw new Error(`cannot apply tone ${tone} to syllable ${JSON.stringify(tagged.text)}`);
      }
    }
    // erhua and er: close keeps an r at the end, native writes none
    if (syllable.rhotic) tagged = tagged.map((v) => v + LANG.ch.RHOTIC_SUFFIX[mode]);
    emit(tagged);
    const vie = tagged.text;
    if (idx !== 0 && vie) parts.push("-");
    parts.push(vie);
  });
  return parts.join("");
}

// ---- slots of any language ----------------------------------------------------------

/** Repair and spell the slots of one word with the shared rules, hyphenated. */
export function spellSlots(slots, language, mode, { markLong = false } = {}) {
  const options = { language };
  const rules = rulesFor(mode, language);
  const repaired = repair(slots, rules.REPAIR_POLICY, rules.SPLIT_CODAS, rules.SILENT_CODAS).syllables;
  const parts = repaired.map((syllable, idx) => {
    let tagged = syllableToVieTagged(syllable, options, idx === repaired.length - 1, {
      mode,
      hasFollowingConsonant: followingConsonant(repaired, idx),
    });
    if (markLong && syllable.long && mode === "close") tagged = tagged.map(markLongVowel);
    emit(tagged);
    return tagged.text;
  });
  return parts.filter(Boolean).join("-");
}

const VIE_VOWELS = new Set([..."aăâeêioôơuưyAĂÂEÊIOÔƠUƯY"]);

/** Close writes a Japanese long vowel with a colon right after its vowel letter (JA-105). */
function markLongVowel(vie) {
  for (let index = vie.length - 1; index >= 0; index--) {
    if (VIE_VOWELS.has(vie[index])) return vie.slice(0, index + 1) + ":" + vie.slice(index + 1);
  }
  return vie + ":";
}

// ---- Japanese (Hepburn) -----------------------------------------------------------------

const HEPBURN_WORD = /[A-Za-zĀĒĪŌŪāēīōūÂÊÎÔÛâêîôû]+(?:['’][A-Za-zĀĒĪŌŪāēīōūÂÊÎÔÛâêîôû]+)?/gu;

function hepburnNasalRealization(following) {
  if (!following) return "nasalized";
  const initial = following.initial || "";
  if (["p", "b", "m"].includes(initial)) return "bilabial";
  if (["k", "g", "ky", "gy"].includes(initial)) return initial === "k" || initial === "g" ? "velar" : "dorso_palatal";
  if (["ch", "j", "ny", "jy"].includes(initial)) return "dorso_palatal";
  if (["t", "d", "ts", "z", "n", "ty", "dy"].includes(initial)) return "alveolar";
  if (initial === "r") return "apical";
  // JA-101: no closure before a vowel, y, w, s, sh: the lightest nasal, n
  if (["", "y", "w", "s", "sh", "sy"].includes(initial)) return "weak";
  return "nasalized";
}

const isUpper = (s) => s === s.toUpperCase() && s !== s.toLowerCase();

/** Cut Hepburn text into words and syllables; a moraic n takes the sound after it, also across one space. */
function parseHepburnText(hepburn, options) {
  const longStyle = options["ja.long"] ?? "macron";

  const matches = [...hepburn.matchAll(HEPBURN_WORD)];
  const parsedWords = matches.map((match) => {
    try {
      return parseHepburn(match[0], longStyle);
    } catch (error) {
      if (error instanceof HepburnParseError) throw new Error(`could not parse Hepburn input: ${JSON.stringify(match[0])}`);
      throw error;
    }
  });

  parsedWords.forEach((wordAst, wordIndex) => {
    let nextWordAst = null;
    if (wordIndex + 1 < parsedWords.length) {
      const gap = hepburn.slice(matches[wordIndex].index + matches[wordIndex][0].length, matches[wordIndex + 1].index);
      if (/^\s+$/u.test(gap)) nextWordAst = parsedWords[wordIndex + 1];
    }
    wordAst.forEach((syllable, syllableIndex) => {
      if (syllable.ending !== "n") return;
      let following = wordAst.slice(syllableIndex + 1).find((s) => s.initial || s.nucleus) ?? null;
      if (following === null && nextWordAst) following = nextWordAst.find((s) => s.initial || s.nucleus) ?? null;
      syllable.nasal_realization = hepburnNasalRealization(following);
    });
  });
  return { matches, parsedWords };
}

/** Convert Hepburn text, with nasal context across adjacent words. */
export function hepburnToVie(hepburn, options, mode) {
  mode = normalizeMode(mode);
  options = options ?? {};
  const kunrei = (options["ja.input"] ?? "hepburn") === "kunrei";
  const { matches, parsedWords } = parseHepburnText(hepburn, options);

  let out = "";
  let cursor = 0;
  matches.forEach((match, i) => {
    out += hepburn.slice(cursor, match.index);
    const word = match[0];
    const slots = bindSlots(parsedWords[i].map((s) => hepburnToSlots(s, { kunrei })), String(i));
    let vie = spellSlots(slots, "ja", mode, { markLong: true });
    if (isUpper(word)) vie = vie.toUpperCase();
    else if (isUpper(word[0])) vie = vie.slice(0, 1).toUpperCase() + vie.slice(1);
    out += vie;
    cursor = match.index + word.length;
  });
  out += hepburn.slice(cursor);
  return { hepburn, vie: out };
}

/** The IPA of Hepburn text: every word as the IPA of its slots, the rest copied (GEN-020). */
export function hepburnToIpa(hepburn, options) {
  options = options ?? {};
  const kunrei = (options["ja.input"] ?? "hepburn") === "kunrei";
  const { matches, parsedWords } = parseHepburnText(hepburn, options);
  let out = "";
  let cursor = 0;
  matches.forEach((match, i) => {
    out += hepburn.slice(cursor, match.index);
    out += writeSlots(parsedWords[i].map((s) => hepburnToSlots(s, { kunrei })), { base: out.length, key: String(i) });
    cursor = match.index + match[0].length;
  });
  return out + hepburn.slice(cursor);
}

// ---- Korean (Hangul) ----------------------------------------------------------------------

const HANGUL_PHRASE = /[가-힣]+(?: [가-힣]+)*/gu;

/** [{start, end, words: [[slots]]}] for every Hangul chunk (KO-Q16: a phrase over one space). */
function koreanChunks(text, options) {
  const phrase = (options?.["ko.phrase"] ?? "word") === "phrase";
  const pattern = phrase ? HANGUL_PHRASE : hangul.WORD;
  const chunks = [];
  for (const match of text.matchAll(pattern)) {
    const words = match[0].split(" ").map((w) => hangul.parseWord(w));
    const boundaries = new Set();
    let total = 0;
    words.forEach((word, index) => { if (index) boundaries.add(total); total += word.length; });
    const chain = hangul.applyRules(words.flat(), boundaries);
    const slots = hangul.hangulToSlots(chain, boundaries);
    const spoken = [];
    let cursor = 0;
    for (const word of words) { spoken.push(slots.slice(cursor, cursor + word.length)); cursor += word.length; }
    chunks.push({ start: match.index, end: match.index + match[0].length, words: spoken });
  }
  return chunks;
}

/** The spoken IPA of Hangul text (KO-Q12). */
export function hangulToIpa(text, options) {
  let out = "";
  let cursor = 0;
  koreanChunks(text, options).forEach(({ start, end, words }, c) => {
    out += text.slice(cursor, start);
    words.forEach((word, w) => {
      if (w) out += " ";
      out += writeSlots(word, { base: out.length, key: `${c}.${w}` });
    });
    cursor = end;
  });
  return out + text.slice(cursor);
}

/** Convert Hangul text (KO-109): each run of blocks is one word, the pronunciation rules apply (KO-110). */
export function hangulToVie(text, options, mode) {
  mode = normalizeMode(mode);
  let out = "";
  let cursor = 0;
  koreanChunks(text, options).forEach(({ start, end, words }, c) => {
    out += text.slice(cursor, start);
    out += words.map((word, w) => spellSlots(bindSlots(word, `${c}.${w}`), "ko", mode)).join(" ");
    cursor = end;
  });
  return { hangul: text, vie: out + text.slice(cursor) };
}
