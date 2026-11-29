// Port of vietify/inputs/hangul/frontend.py: Korean (Hangul input), the front end of the shared
// pipeline. No eSpeak.
//
// Hangul -> parser (a run of blocks is one word) -> rules (the written form becomes the spoken
// one) -> slots (IPA slots, GEN-012) -> core/pipeline `spellWord`.

import { spellWord } from "../../core/pipeline.js";
import { bindSlots, writeSlots } from "../../core/trace.js";
import { WORD, parseWord } from "./parser.js";
import { applyRules } from "./rules.js";
import { hangulToSlots } from "./slots.js";

const LANGUAGE = "ko";
const HANGUL_PHRASE = /[가-힣]+(?: [가-힣]+)*/gu;

/**
 * [{start, end, words: [[slots]]}] for every Hangul chunk of `text`: one word, or with
 * `ko.phrase=phrase` the words separated by one space (no punctuation), over which the sound
 * rules run once (KO-112).
 */
function chunks(text, options) {
  const phrase = (options["ko.phrase"] ?? "word") === "phrase";
  const found = [];
  for (const match of text.matchAll(phrase ? HANGUL_PHRASE : WORD)) {
    const words = match[0].split(" ").map((w) => parseWord(w));
    const boundaries = new Set();
    let total = 0;
    words.forEach((word, index) => { if (index) boundaries.add(total); total += word.length; });
    const chain = applyRules(words.flat(), boundaries);
    const slots = hangulToSlots(chain, boundaries);
    const spoken = [];
    let cursor = 0;
    for (const word of words) { spoken.push(slots.slice(cursor, cursor + word.length)); cursor += word.length; }
    found.push({ start: match.index, end: match.index + match[0].length, words: spoken });
  }
  return found;
}

/** The spoken IPA of Hangul text (KO-109): the pronunciation rules applied, the rest copied. */
export function toIpa(text, options) {
  let out = "";
  let cursor = 0;
  chunks(text, options).forEach(({ start, end, words }, c) => {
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
export function convert(text, ctx) {
  ctx = { ...ctx, language: LANGUAGE };
  let out = "";
  let cursor = 0;
  const words = [];
  chunks(text, ctx.options).forEach(({ start, end, words: chunk }, c) => {
    out += text.slice(cursor, start);
    const spelled = chunk.map((word, w) => spellWord(bindSlots(word, `${c}.${w}`), ctx, { source: text.slice(start, end) }));
    words.push(...spelled);
    out += spelled.map((word) => word.vie).join(" ");
    cursor = end;
  });
  return { vie: out + text.slice(cursor), words };
}
