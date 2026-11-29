// Chinese characters -> pinyin text that the pinyin front end reads (inputs/pinyin). Web only (the
// Python version reads pinyin only, ZH-Q11). pinyin-pro gives the reading of each character from
// its dictionary of words (so 银行 is *háng*, 行走 is *xíng*); the words come from the browser's own
// segmenter (`Intl.Segmenter`, no download). Design and open points: devDoc/hanzi_kana_input.md.
//
// Conventions of the pinyin written here:
// - tone marks, tones as they are written: pinyin-pro's own 一/不 sandhi is off, ZH-108 does it
//   (and `zh.sandhi=off` keeps meaning "the tones as written");
// - a yi1 or bu4 that is not 一 or 不 (衣, 部) carries an invisible mark so that ZH-108 leaves its tone;
// - one written word per segmented word, syllables joined, an apostrophe before a syllable that
//   starts with a, e, o (xī'ān, ZH-109);
// - erhua: 儿 at the end of a word is the suffix `r` of the syllable before (huār), except in the
//   words where it is a syllable of its own (女儿 nǚ'ér);
// - full-width punctuation becomes the punctuation the pipeline knows; digits are not read; typed
//   pinyin beside the characters is kept, other words (Latin names, kana) are left out, with a warning.

import { FIXED_TONE, parseToken } from "../inputs/pinyin/parser.js";
import { createWriter, droppedWarnings, newDropped, otherText } from "./text.js";

const HAN_RUN = /\p{Script=Han}+/gu;
const PINYIN_LETTERS = /^[\p{Script=Latin}̀-ͯ]+$/u;
/** True if the text has a Chinese character. */
export const hasHan = (text) => /\p{Script=Han}/u.test(text);

/**
 * 儿 is not the suffix in these words, it is a syllable of its own (ZH decision, heuristic: only the
 * characters can tell, and the list is small and hand-made, like ERHUA_STANDARD in the Python repo).
 */
export const ER_SYLLABLE_WORDS = [
  "女儿", "婴儿", "幼儿", "孤儿", "胎儿", "男儿", "小儿", "健儿", "育儿", "产儿", "孩儿", "新生儿", "混血儿", "宠儿", "弃儿", "托儿", "幸运儿",
  "女兒", "嬰兒", "幼兒", "孤兒", "胎兒", "男兒", "小兒", "健兒", "育兒", "產兒", "孩兒", "新生兒", "混血兒", "寵兒", "棄兒", "托兒", "幸運兒",
];
/** The characters that, before a two-character word ending in 儿, make one written word with it: 有点儿, 一会儿, 好玩儿, 这会儿, 那会儿. */
const ERHUA_PREFIXES = "一有好这那";
const isEr = (char) => char === "儿" || char === "兒";

const stripMarks = (syllable) => syllable.normalize("NFD").replace(/[̀-ͯ]/gu, "");
const startsWithVowel = (syllable) => /^[aeo]/iu.test(stripMarks(syllable));

let segmenter;
/** `Intl.Segmenter` for Chinese words, or null where the browser has none. */
function wordSegmenter() {
  if (segmenter === undefined) {
    try { segmenter = typeof Intl?.Segmenter === "function" ? new Intl.Segmenter("zh", { granularity: "word" }) : null; } catch { segmenter = null; }
  }
  return segmenter;
}

/** [start, end) of each word of a run of characters (indexes of its code points); without a segmenter, each character. */
function wordBounds(run) {
  const count = [...run].length;
  const seg = wordSegmenter();
  if (!seg) return Array.from({ length: count }, (_, i) => [i, i + 1]);
  const bounds = [];
  let at = 0;
  for (const { segment } of seg.segment(run)) {
    const length = [...segment].length;
    bounds.push([at, at + length]);
    at += length;
  }
  return bounds;
}

/** One reading per character of the run, as pinyin-pro gives them in the context of the whole run. */
function readings(run, lib, toneType) {
  const options = { type: "array", toneType, toneSandhi: false, v: false };
  const chars = [...run];
  const all = lib.pinyin(run, options);
  if (Array.isArray(all) && all.length === chars.length) return all;
  return chars.map((char) => lib.pinyin(char, options)[0] ?? char); // a run the library counted differently
}

/** The apostrophe goes before a syllable that starts with a, e, o after another syllable. */
const joinSyllables = (syllables, separator = (s) => (startsWithVowel(s) ? "'" : "")) => syllables.map((s, i) => (i ? separator(s) + s : s)).join("");

/** True if the pinyin parser reads `text` as exactly `count` syllables. */
function parsesAs(text, count) {
  try { return parseToken(text).length === count; } catch { return false; }
}

/**
 * The words of a run of characters: [{ src, rom }] where `rom` is the pinyin. A character with no
 * reading is left out, with a warning.
 */
function romanizeRun(run, lib, warnings) {
  const chars = [...run];
  const marked = readings(run, lib, "symbol");
  const numbered = readings(run, lib, "num");
  const bounds = wordBounds(run);
  // a yi1 that is not 一 and a bu4 that is not 不 (衣, 部): ZH-108 must not change their tones
  chars.forEach((char, i) => {
    if ((numbered[i] === "yi1" && char !== "一") || (numbered[i] === "bu4" && char !== "不")) {
      marked[i] += FIXED_TONE;
      numbered[i] += FIXED_TONE;
    }
  });

  // which 儿 is the suffix of the syllable before
  const suffix = new Set();
  for (const [start, end] of bounds) {
    for (let i = start; i < end; i++) {
      if (!isEr(chars[i]) || i === 0 || i !== end - 1) continue; // a 儿 that ends its word (or is one), after a character
      const through = chars.slice(0, i + 1).join("");
      if (!ER_SYLLABLE_WORDS.some((word) => through.endsWith(word))) suffix.add(i);
    }
  }

  const all = [];
  for (const [start, end] of bounds) {
    const syllables = [];
    const numbers = [];
    let src = "";
    let erhua = false;
    for (let i = start; i < end; i++) {
      src += chars[i];
      if (suffix.has(i)) {
        const into = syllables.length ? { syllables, numbers } : all.at(-1)?.parts;
        if (into) {
          into.syllables[into.syllables.length - 1] += "r";
          into.numbers[into.numbers.length - 1] += "r";
          if (syllables.length) erhua = true;
          else { all.at(-1).src += chars[i]; all.at(-1).erhua = true; } // a 儿 that was a word of its own
          continue;
        }
      }
      syllables.push(marked[i]);
      numbers.push(numbered[i]);
    }
    all.push({ src, erhua, parts: { syllables, numbers } });
  }

  // 有点儿, 一会儿, 好玩儿 …: the erhua word joins the one character before it, so the written word is
  // the one ZH-112 knows for `zh.erhua=south` (youdianr, yihuir, haowanr)
  const words = [];
  for (const word of all.filter((w) => w.parts.syllables.length)) {
    const before = words.at(-1);
    if (word.erhua && [...word.src].length === 2 && before && !before.erhua && ERHUA_PREFIXES.includes(before.src)) {
      before.src += word.src;
      before.erhua = true;
      before.parts.syllables.push(...word.parts.syllables);
      before.parts.numbers.push(...word.parts.numbers);
    } else words.push(word);
  }

  const done = [];
  for (const word of words) {
    // a character with no reading is left out (a rare character: pinyin-pro has none), with a warning
    const keep = word.parts.syllables.map((s) => PINYIN_LETTERS.test(s));
    if (keep.includes(false)) warnings.push(`no pinyin for ${[...word.src].filter((_, i) => !keep[i]).join("")}: left out`);
    const syllables = word.parts.syllables.filter((_, i) => keep[i]);
    const numbers = word.parts.numbers.filter((_, i) => keep[i]);
    if (!syllables.length) continue; // nothing left (or a 儿 that went into the word before)
    const marks = joinSyllables(syllables);
    if (parsesAs(marks, syllables.length)) { done.push({ src: word.src, rom: marks }); continue; }
    const digits = joinSyllables(numbers, () => "'"); // tone digits and an apostrophe between all: no way to cut it wrongly
    if (parsesAs(digits, syllables.length)) done.push({ src: word.src, rom: digits });
    else warnings.push(`the pinyin of ${word.src} (${marks}) is not a pinyin the converter reads: left out`);
  }
  return done;
}

/** True if the pinyin front end reads this word (typed pinyin beside the characters is kept). */
function isPinyin(word) {
  try { return parseToken(word).length > 0; } catch { return false; }
}

/**
 * Chinese text -> { text, tokens, warnings }: `text` is pinyin (words separated by a space, the
 * punctuation of the text kept), `tokens` is [{ src, rom }] for each word, `lib` is pinyin-pro.
 * Text that is not Chinese characters (pinyin typed beside them, Latin words) is kept.
 */
export function romanizeHanzi(text, lib) {
  const source = text.normalize("NFKC");
  const warnings = [];
  const dropped = newDropped();
  const tokens = [];
  const writer = createWriter();

  let last = 0;
  for (const match of source.matchAll(HAN_RUN)) {
    writer.push(otherText(source.slice(last, match.index), dropped, isPinyin));
    for (const word of romanizeRun(match[0], lib, warnings)) {
      writer.push(word.rom);
      tokens.push(word);
    }
    last = match.index + match[0].length;
  }
  writer.push(otherText(source.slice(last), dropped, isPinyin));
  warnings.push(...droppedWarnings(dropped, "pinyin"));
  return { text: writer.text(), tokens, warnings: [...new Set(warnings)] };
}
