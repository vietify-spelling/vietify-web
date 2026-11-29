// Port of vietify/inputs/pinyin/frontend.py: Mandarin (pinyin input), the front end of the shared
// pipeline.
//
// pinyin text -> parser (cuts written words into syllables, reads tone marks and digits, erhua
// `r`) -> tone sandhi (ZH-108) -> slots (IPA slots, GEN-012) -> core/pipeline `spellWord` with the
// tone mark and the erhua suffix as the `decorate` hook (ZH-107, ZH-112).

import { LANG } from "../../rules/generated.js";
import { ConversionError } from "../../core/errors.js";
import { spellWord } from "../../core/pipeline.js";
import { splitEdges } from "../../core/tokens.js";
import { bindSlots, current, writeSlots } from "../../core/trace.js";
import { parse as parsePinyin } from "./parser.js";
import { pinyinToSlots } from "./slots.js";
import { applyToneSandhi } from "./tones.js";

const LANGUAGE = "ch";

export const COMBINE_ACUTE = "́"; // sắc
export const COMBINE_GRAVE = "̀"; // huyền
export const COMBINE_HOOK_ABOVE = "̉"; // hỏi
export const COMBINE_MACRON = "̄"; // 1st tone

// tone 1 keeps the macron in both modes: it must differ from thanh ngang (ZH-107)
const TONE_MARKS = { 1: COMBINE_MACRON, 2: COMBINE_ACUTE, 3: COMBINE_HOOK_ABOVE, 4: COMBINE_GRAVE, 5: "" };

const VOWEL_LETTERS = "aeiouyäöü";
const DIACRITIC_VOWELS = "âăêôơư";

/** (start, end) of the vowel letters of the syllable, onset letters excluded. */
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

/** Put the tone mark on the main vowel, as Quốc Ngữ does (ZH-107). */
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

/** The tone mark on the main vowel, then the erhua suffix (ZH-107, ZH-112). */
function decorate(mode) {
  return (syllable, tagged) => {
    const tone = syllable.tone;
    if (!tone) return tagged; // the tail `repair` splits off a final has no tone
    if (!Object.hasOwn(TONE_MARKS, tone)) throw new ConversionError(`invalid Chinese tone: ${tone}`);

    const mark = TONE_MARKS[tone];
    if (mark) {
      const original = tagged.text;
      tagged = tagged.map((v) => addTonalMarkToVowel(v, mark));
      if (tagged.text === original && !/[aeiouyâăêôơưü]/iu.test(tagged.text)) {
        throw new ConversionError(`cannot apply tone ${tone} to syllable ${JSON.stringify(tagged.text)}`);
      }
    }
    // erhua and er: `'r` in native, `#` in close (ZH-112)
    if (syllable.rhotic) tagged = tagged.map((v) => v + LANG.zh.RHOTIC_SUFFIX[mode]);
    return tagged;
  };
}

/** [{ lead, core, trail, syllables }] of the written words of `text`, tone sandhi applied (ZH-108). */
function tokensOf(text, sandhi) {
  const tokens = text.split(/\s+/u).filter(Boolean).map((word) => {
    const [lead, core, trail] = splitEdges(word);
    return { lead, core, trail, syllables: core ? parsePinyin(core) : [] };
  });
  if (sandhi) {
    // the stretches of syllables with no punctuation in between
    let run = [];
    const runs = [];
    for (const { lead, core, trail, syllables } of tokens) {
      if (lead || !core) {
        if (run.length) runs.push(run);
        run = [];
      }
      run.push(...syllables);
      if (trail) {
        runs.push(run);
        run = [];
      }
    }
    if (run.length) runs.push(run);
    for (const stretch of runs) {
      const changed = applyToneSandhi(stretch);
      stretch.forEach((syllable, i) => { syllable.tone = changed[i].tone; });
    }
  }
  return tokens;
}

/** Pinyin text -> { vie, words }: words separated by spaces, punctuation kept. */
export function convert(text, ctx) {
  ctx = { ...ctx, language: LANGUAGE };
  const erhua = ctx.options["zh.erhua"];
  const out = [];
  const words = [];
  tokensOf(text, ctx.options["zh.sandhi"] !== "off").forEach(({ lead, core, trail, syllables }, index) => {
    let vie = "";
    if (syllables.length) {
      const slots = syllables.map((s) => pinyinToSlots(s, { erhua }));
      if (current()) bindSlots(slots, String(index));
      const word = spellWord(slots, ctx, { decorate: decorate(ctx.mode), source: core });
      words.push(word);
      vie = word.vie;
    }
    out.push(lead + vie + trail);
  });
  return { vie: out.join(" "), words };
}

/** The IPA of pinyin text (GEN-020): each word as the IPA of its slots, tones not shown. */
export function toIpa(text, options) {
  const erhua = options["zh.erhua"];
  let out = "";
  text.split(/\s+/u).filter(Boolean).forEach((word, index) => {
    const [lead, core, trail] = splitEdges(word);
    const syllables = core ? parsePinyin(core) : [];
    if (index) out += " ";
    out += lead;
    const slots = syllables.map((s) => pinyinToSlots(s, { erhua }));
    out += writeSlots(slots, { rhotic: slots.map((s) => s.rhotic), base: out.length, key: String(index) });
    out += trail;
  });
  return out;
}
