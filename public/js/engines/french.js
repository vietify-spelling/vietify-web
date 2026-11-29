// Port of vietify/engines/french.py: French-only text processing around eSpeak (decisions FR-112,
// FR-115, FR-117) and its engine.
//
// - `normalize`: clean the IPA of a French sentence. English words that eSpeak marks as
//   `(en)…(fr)` are cleaned with the English rules, the rest with the French ones; a French r next
//   to a voiceless consonant is devoiced.
// - `planLiaisons`: find the real liaisons, by comparing every word said alone with the same word in
//   context (eSpeak gives *deux* `dø` alone but `døz` before *amis*).

import { INVENTORY } from "../rules/generated.js";
import { cleanIpa } from "../rules/index.js";
import { languageOf, warn, withLanguage } from "../core/context.js";
import { core, splitEdges, splitWords } from "../core/tokens.js";
import { untraced } from "../core/trace.js";
import { EspeakEngine, convertWord, convertWords } from "./base.js";
import { convertText } from "./index.js";

export const MARKER = /(\(en\)|\(fr\))/u;

const VOICELESS = "ptkfsʃ";
const DEVOICE_R = new RegExp(`(?<=[${VOICELESS}])ʁ|ʁ(?=[${VOICELESS}])`, "gu");

const firsts = [...INVENTORY.VOWELS, ...INVENTORY.NASAL_VOWELS].map((s) => s[0]);
const VOWEL_START = new Set([...firsts, ...INVENTORY.GLIDES]);
const VOWEL_LETTERS = new Set([...firsts, "ɚ", "ɜ"]);

/** Clean a French sentence's IPA (English islands cleaned as English). */
export function normalize(pronunciation, options, clean = cleanIpa) {
  const out = [];
  let english = false;
  for (const part of pronunciation.split(MARKER)) {
    if (part === "(en)") { english = true; out.push(part); }
    else if (part === "(fr)") { english = false; out.push(part); }
    else if (english) out.push(clean(part, "en-us", { preserveNasalization: false }));
    else {
      let text = clean(part, "fr", { preserveNasalization: true });
      if (options["fr.r"] === "devoiced") text = text.replace(DEVOICE_R, "x");
      out.push(text);
    }
  }
  return out.join("");
}

/** True if the word's first sound is a vowel or a glide. */
export function startsWithVowel(ipa) {
  const text = core(ipa).replace(/^[ˈˌ]+/u, "");
  return text.length > 0 && VOWEL_START.has(text[0]);
}

/** The consonant `inContext` has and `alone` does not, if any (the nasal tilde is ignored). */
export function liaisonConsonant(alone, inContext) {
  alone = alone.replaceAll("̃", "");
  inContext = inContext.replaceAll("̃", "");
  if (inContext.length <= alone.length || !inContext.startsWith(alone)) return null;
  const extra = inContext.slice(alone.length);
  if ([...extra].some((char) => VOWEL_LETTERS.has(char))) return null;
  return extra;
}

/** [the word without its last consonant, that consonant] when a single consonant follows a vowel at the end; else null. */
export function finalConsonant(alone) {
  const text = alone.replaceAll("̃", "~").replace(/ː+$/u, ""); // the tilde stays with its vowel
  if (text.length < 2 || VOWEL_LETTERS.has(text.at(-1)) || text.at(-1) === "~") return null;
  if (!VOWEL_LETTERS.has(text.at(-2)) && text.at(-2) !== "~") return null;
  return [text.slice(0, -1).replaceAll("~", "̃"), text.at(-1)];
}

/**
 * Map word index -> [word said alone, consonant, enchaînement?]. `aloneWords[i]` is null where a
 * word cannot be compared. A liaison needs the next word to start with a vowel. With
 * `enchainement`, a word that already ends in a consonant when said alone (*il*, *avec*) gives that
 * consonant to the next word as well (*il est* is said [i.lɛ], FR-117); the third item is then true.
 */
export function planLiaisons(contextWords, aloneWords, enchainement = false) {
  const plan = new Map();
  for (let index = 0; index < contextWords.length - 1; index++) {
    const alone = aloneWords[index];
    // an English island `(en)…(fr)` on either side: its edge is not a French sound
    if (alone === null || alone === undefined || contextWords[index].includes("(") || contextWords[index + 1].includes("(")) continue;
    if (!startsWithVowel(contextWords[index + 1])) continue;
    const consonant = liaisonConsonant(core(alone), core(contextWords[index]));
    if (consonant) plan.set(index, [core(alone), consonant, false]);
    else if (enchainement && core(alone) === core(contextWords[index])) {
      const split = finalConsonant(core(alone));
      if (split) plan.set(index, [split[0], split[1], true]);
    }
  }
  return plan;
}

/**
 * The words after the liaisons of `planLiaisons`, the indexes of the words that get an arrow
 * (`fr.liaison=arrow`: the consonant stays, an arrow follows) and the words that received a
 * consonant (index -> consonant, for the trace).
 */
export function applyLiaisons(words, plan, arrow) {
  words = [...words];
  const arrowAfter = new Set();
  const moved = new Map();
  // last word first: a word that receives a consonant from the one before it (*les enfants ont*,
  // *il est arrivé*) must still give its own away
  for (const [index, [alone, consonant, enchainement]] of [...plan].sort((a, b) => b[0] - a[0])) {
    if (index + 1 >= words.length) continue;
    if (arrow && !enchainement) {
      arrowAfter.add(index);
      continue;
    }
    // move: say the word alone, the consonant opens the next word
    let [lead, , trail] = splitEdges(words[index]);
    words[index] = lead + alone + trail;
    let ipa;
    [lead, ipa, trail] = splitEdges(words[index + 1]);
    words[index + 1] = lead + consonant + ipa + trail;
    moved.set(index + 1, consonant);
  }
  return { words, arrowAfter, moved };
}

export class FrenchEngine extends EspeakEngine {
  separateWords = false;

  normalize(pronunciation, ctx) {
    return normalize(pronunciation, ctx.options);
  }

  /** French liaisons (decision FR-112): empty when the words of the text and of eSpeak's output cannot be matched one to one. */
  plan(text, normalized, ctx) {
    const tokens = splitWords(text);
    const contextWords = splitWords(normalized);
    if (tokens.length !== contextWords.length || tokens.length < 2) return new Map();

    const cores = tokens.map(core);
    const wanted = cores.map((word, index) => (word ? index : -1)).filter((index) => index >= 0);
    let spoken;
    try {
      spoken = ctx.phonemizer(wanted.map((index) => cores[index]), languageOf(ctx));
    } catch (error) {
      warn(ctx, "liaison-skipped", `liaison detection skipped: ${error.message}`);
      return new Map();
    }
    const alone = new Array(tokens.length).fill(null);
    wanted.forEach((index, i) => { alone[index] = core(this.normalize(spoken[i], ctx)); });
    return planLiaisons(contextWords, alone, ctx.options["fr.enchainement"] === "move");
  }

  convert(normalized, ctx, plan, text) {
    let words = splitWords(normalized);
    let arrowAfter = new Set();
    let moved = new Map();
    if (plan && plan.size && words.length) {
      ({ words, arrowAfter, moved } = applyLiaisons(words, plan, ctx.options["fr.liaison"] === "arrow"));
    }

    let sourceWords = text ? splitWords(text) : [];
    if (sourceWords.length !== words.length) sourceWords = words.map(() => null);

    let english = false;
    const { spelled, items } = convertWords(words, (word, k) => {
      const [vie, found, still] = this.#convertToken(word, ctx, english, sourceWords[k]);
      english = still;
      return [vie, found];
    }, { moved });
    for (const index of arrowAfter) {
      if (index + 1 < spelled.length && spelled[index] && spelled[index + 1]) spelled[index] += " →";
    }
    return { vie: spelled.join(" "), words: items };
  }

  /**
   * Convert a French token that may hold `(en)`/`(fr)` markers. `source` is the written word the
   * token comes from, when the words of the text and of eSpeak's output match one to one. A token
   * that is wholly English is then converted from the written word with the English voice (FR-115),
   * not from the French voice's IPA of it. Returns [spelling, its items, still inside an English
   * island after this token].
   */
  #convertToken(token, ctx, english, source) {
    if (!token.includes("(en)") && !token.includes("(fr)") && !english) {
      const [vie, items] = convertWord(token, ctx);
      return [vie, items, english];
    }
    if (ctx.options["fr.english"] === "keep") {
      warn(ctx, "language-switch", `language-switch markers in "${token}"; left unconverted`, token);
      if (token.includes("(en)") || token.includes("(fr)")) english = token.lastIndexOf("(en)") > token.lastIndexOf("(fr)");
      return [token.replaceAll("ː", ""), [], english];
    }

    const parts = []; // [IPA, said by the English voice, offset in the token]
    let at = 0;
    for (const part of token.split(MARKER)) {
      if (part === "(en)") english = true;
      else if (part === "(fr)") english = false;
      else if (part) parts.push([part, english, at]);
      at += part.length;
    }

    if (source && parts.length && parts.every(([, isEnglish]) => isEnglish)) {
      const [lead, coreText, trail] = splitEdges(source);
      if (coreText) {
        // spelled from the written word: its IPA is not the shown one, so no trace
        const spelled = untraced(() => convertText(coreText, withLanguage(ctx, "en-us")));
        return [lead + spelled.vie + trail, spelled.words, english];
      }
    }

    let out = "";
    const items = [];
    for (const [part, isEnglish, offset] of parts) {
      const [piece, found] = convertWord(part, withLanguage(ctx, isEnglish ? "en-us" : "fr"), offset);
      if (!piece) continue;
      items.push(...found);
      // syllables are joined with `-`; punctuation is attached without it
      out += (out && /[\p{L}\p{N}]/u.test(piece[0]) ? "-" : "") + piece;
    }
    return [out, items, english];
  }
}
