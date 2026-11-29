// Port of vietify/core/pipeline.py: the one word-spelling pipeline every input kind ends in.
//
// IPA text, pinyin, Hepburn and Hangul each have their own front end (inputs/*/frontend.js)
// that cuts the input into syllables of IPA slots {stress, onset, medial, vowel, offglide, coda,
// long}. From there it is the same work, done here once:
//
//   slots -> phonotactic repair -> spell each syllable (rules/lookup.js) -> Quốc Ngữ spelling
//         rules -> per-language decoration -> join with `-`
//
// A language that adds something to a spelled syllable (a Mandarin tone mark) passes a `decorate`
// hook; a language that changes how syllables are spelled (Russian capitals, the long-vowel colon)
// is a flag of the context or of its rule table. Nothing here knows a language by name.
//
// Every syllable is spelled as a `Tagged` string: the letters also know which part of the IPA
// wrote them (core/trace.js); the plain spelling is `.text`.

import { getRules } from "../rules/index.js";
import { spell } from "../rules/lookup.js";
import { repair } from "./repair.js";
import * as spelling from "./spelling.js";
import { ConversionError } from "./errors.js";
import { EPENTHETIC, Tagged, emit } from "./trace.js";

const MODE_ALIASES = { weak: "close", strong: "native" };

/** Map a mode name (or legacy alias) to "close" or "native". */
export function normalizeMode(mode) {
  mode = MODE_ALIASES[mode] ?? mode;
  if (mode !== "close" && mode !== "native") {
    throw new ConversionError(`mode must be 'close' or 'native' (aliases 'weak', 'strong'), got ${JSON.stringify(mode)}`);
  }
  return mode;
}

/** Insert the epenthetic vowel into syllables whose vowel is missing. */
const applyVowelEpenthesis = (vie, vowel) => vie.replace(/._/gu, (match) => spelling.kCQu(match[0], vowel));

const VIE_VOWELS = new Set([..."aăâeêioôơuưyöüäAĂÂEÊIOÔƠUƯYÖÜÄ"]);

/** Close writes a long vowel with a colon right after its vowel letter (JA-105, DE-107). */
function markLongVowel(vie) {
  for (let index = vie.length - 1; index >= 0; index--) {
    if (VIE_VOWELS.has(vie[index])) return vie.slice(0, index + 1) + ":" + vie.slice(index + 1);
  }
  return vie + ":";
}

/** Upper case the Latin letters only; an IPA letter that close keeps (U+0250-02AF) stays (RU-108). */
const upperLatin = (text) => [...text].map((c) => (c >= "ɐ" && c <= "ʯ" ? c : c.toUpperCase())).join("");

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

/** Spell one syllable of IPA slots as Vietnamese; the Tagged result also says where each letter came from. */
export function spellSyllable(syllable, ctx, isLastSyllable = false, hasFollowingConsonant = false) {
  const rules = getRules(ctx.mode, ctx.language);
  const [head, vie, isNull, segs] = spell(rules, syllable, { final: !hasFollowingConsonant });
  let t = tagSegments(vie, segs, syllable.pc);
  t = t.map((v) => spelling.gi(spelling.gh(spelling.glideVowels(v), head), head));

  if (isNull) {
    if (ctx.mode === "native") {
      const { skipAll, skipLast } = ctx.vowelEpenthesis;
      if (skipAll || (skipLast && isLastSyllable)) return new Tagged("", t.tags ? [] : null);
      t = t.map((v) => applyVowelEpenthesis(v, ctx.vowelEpenthesis.replacement ?? "ơ"));
      t = t.map(spelling.initialK); // a bare k + ơ is still cơ (GEN-017)
    } else {
      t = t.map((v) => v.replaceAll(rules.NULL_MAPPING, ""));
    }
  } else {
    t = t.map(spelling.initialYe).map(spelling.initialK).map(spelling.finalConsonant);
    // a long vowel is written with a colon in close (JA-105, DE-107); not before an r, which
    // German vocalizes into the vowel (DE-105)
    if (rules.MARK_LONG && syllable.long && syllable.coda !== "r") t = t.map(markLongVowel);
  }

  if (ctx.uppercaseStress && syllable.stress) return t.map(upperLatin);
  return t;
}

/** Is the next syllable a bare consonant (no vowel)? Then this one is not the last of its word-part. */
export const hasFollowingConsonant = (slots, index) =>
  index + 1 < slots.length && Boolean(slots[index + 1].onset) && !slots[index + 1].vowel;

/**
 * Repair the slots of one word, spell every syllable, join them with `-`. The repair policy is
 * the rule table's, overridden by `ctx.repair`. `decorate(syllable, tagged)` may add to a spelled
 * syllable. Returns { vie, slots (after repair), violations, source, unknown }.
 */
export function spellWord(slots, ctx, { decorate = null, source = "", unknown = [] } = {}) {
  const rules = getRules(ctx.mode, ctx.language);
  const policy = { ...rules.REPAIR_POLICY, ...ctx.repair };
  const { syllables, violations } = repair(slots, policy, rules.SPLIT_CODAS, rules.SILENT_CODAS);

  const parts = [];
  syllables.forEach((syllable, index) => {
    let tagged = spellSyllable(syllable, ctx, index === syllables.length - 1, hasFollowingConsonant(syllables, index));
    if (decorate) tagged = decorate(syllable, tagged);
    emit(tagged);
    parts.push(tagged.text);
  });
  return { vie: parts.filter(Boolean).join("-"), slots: syllables, violations, source, unknown };
}
