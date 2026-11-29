// Port of vietify/inputs/hepburn/frontend.py: Japanese (Hepburn input), the front end of the
// shared pipeline.
//
// Hepburn text -> parser (long-vowel spellings, syllables incl. doubled consonants and the
// moraic n) -> nasal realization by the next sound (JA-101) -> slots (IPA slots, GEN-012) ->
// core/pipeline `spellWord`. The whole string is converted at once, not word by word: a moraic
// `n` takes the place of the next sound, also across a single space.

import { InputError } from "../../core/errors.js";
import { spellWord } from "../../core/pipeline.js";
import { bindSlots, writeSlots } from "../../core/trace.js";
import { HepburnParseError, parseHepburn } from "./parser.js";
import { hepburnToSlots } from "./slots.js";

const LANGUAGE = "ja";

// The particles は へ を typed as kana-style romaji (`ha he wo`) are said `wa e o`
// (option `ja.particles=spoken`, JA-118).
const SPOKEN_PARTICLES = { ha: "wa", he: "e", wo: "o" };

const HEPBURN_WORD = /[A-Za-zĀĒĪŌŪāēīōūÂÊÎÔÛâêîôû]+(?:['’][A-Za-zĀĒĪŌŪāēīōūÂÊÎÔÛâêîôû]+)?/gu;

function nasalRealization(following) {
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
function parseText(hepburn, options) {
  const longStyle = options["ja.long"] ?? "macron";
  const spoken = (options["ja.particles"] ?? "typed") === "spoken";

  const matches = [...hepburn.matchAll(HEPBURN_WORD)];
  const parsedWords = matches.map((match) => {
    let word = match[0];
    if (spoken) word = SPOKEN_PARTICLES[word.toLowerCase()] ?? word;
    try {
      return parseHepburn(word, longStyle);
    } catch (error) {
      if (error instanceof HepburnParseError) {
        throw new InputError(`could not parse Hepburn input: ${JSON.stringify(match[0])}`, {
          language: LANGUAGE, token: match[0], position: match.index,
        });
      }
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
      syllable.nasal_realization = nasalRealization(following);
    });
  });
  return { matches, parsedWords };
}

/** Convert Hepburn text with nasal context across adjacent words: { vie, words }. */
export function convert(hepburn, ctx) {
  ctx = { ...ctx, language: LANGUAGE };
  const kunrei = (ctx.options["ja.input"] ?? "hepburn") === "kunrei";
  const { matches, parsedWords } = parseText(hepburn, ctx.options);

  let out = "";
  let cursor = 0;
  const words = [];
  matches.forEach((match, i) => {
    out += hepburn.slice(cursor, match.index);
    const word = match[0];
    const slots = bindSlots(parsedWords[i].map((s) => hepburnToSlots(s, { kunrei })), String(i));
    const result = spellWord(slots, ctx, { source: word });
    words.push(result);
    let vie = result.vie;
    if (isUpper(word)) vie = vie.toUpperCase();
    else if (isUpper(word[0])) vie = vie.slice(0, 1).toUpperCase() + vie.slice(1);
    out += vie;
    cursor = match.index + word.length;
  });
  return { vie: out + hepburn.slice(cursor), words };
}

/** The IPA of Hepburn text: every word as the IPA of its slots, the rest copied (GEN-020). */
export function toIpa(hepburn, options) {
  const kunrei = (options["ja.input"] ?? "hepburn") === "kunrei";
  const { matches, parsedWords } = parseText(hepburn, options);
  let out = "";
  let cursor = 0;
  matches.forEach((match, i) => {
    out += hepburn.slice(cursor, match.index);
    out += writeSlots(parsedWords[i].map((s) => hepburnToSlots(s, { kunrei })), { base: out.length, key: String(i) });
    cursor = match.index + match[0].length;
  });
  return out + hepburn.slice(cursor);
}
