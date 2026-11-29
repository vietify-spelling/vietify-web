// Port of vietify/engines/base.py: the shared engines, raw IPA and text that eSpeak phonemizes.
//
// An engine is the behaviour around the common pipeline for one way of typing text (see
// engines/index.js). `Engine` is the base; `IpaEngine` converts IPA word by word; `EspeakEngine`
// first gets the IPA from the phonemizer.

import { cleanIpa } from "../rules/index.js";
import { ConversionError } from "../core/errors.js";
import { languageOf, warn } from "../core/context.js";
import { splitEdges, splitWords } from "../core/tokens.js";
import { current } from "../core/trace.js";
import { convert as convertIpa } from "../inputs/ipa/frontend.js";

// Characters eSpeak emits when it cannot encode a symbol (e.g. "hamb??k").
export const ESPEAK_UNDECODABLE = ["?", "�"];

/** Convert one punctuation-delimited IPA word: [spelling, its items]. `offset` is for the trace. */
export function convertWord(word, ctx, offset = 0) {
  const [leading, core, trailing] = splitEdges(word);
  if (!core) return [word.replaceAll("ː", ""), []];

  let pronunciation = core;
  const trace = current();
  if (trace) {
    trace.base = offset + leading.length;
    trace.lang = ctx.language;
  }

  if (pronunciation.includes("(") || pronunciation.includes(")")) {
    warn(ctx, "language-switch", `language-switch markers in "${word}" (non-pure input); left unconverted`, word);
    return [word.replaceAll("ː", ""), []];
  }
  if (ESPEAK_UNDECODABLE.some((c) => pronunciation.includes(c))) {
    warn(ctx, "undecodable", `eSpeak output contains undecodable characters in "${word}"; ignored them`, word);
    pronunciation = [...pronunciation].filter((c) => !ESPEAK_UNDECODABLE.includes(c)).join("");
    if (!pronunciation) return [leading + trailing, []];
  }

  const results = convertIpa(pronunciation, ctx);
  if (!results.length) throw new ConversionError(`could not convert IPA text: ${JSON.stringify(pronunciation)}`);
  return [leading + results.map((r) => r.vie).join("-") + trailing, results];
}

/**
 * Convert the words of a sentence one by one with `convertToken(word, k) -> [spelling, items]`,
 * keeping the trace informed of which processed word is being written.
 */
export function convertWords(words, convertToken, { sources = null, moved = new Map() } = {}) {
  const trace = current();
  if (trace) {
    trace.sources = sources?.length ? sources : words.map((_, i) => [i]); // the IPA words each processed word comes from
    trace.moved = moved; // processed word -> liaison consonant moved to its start
    trace.words = words;
  }
  const spelled = [];
  const items = [];
  words.forEach((word, k) => {
    if (trace) trace.word = k;
    const [vie, found] = convertToken(word, k);
    spelled.push(vie);
    items.push(...found);
  });
  return { spelled, items };
}

/** Base: input that is its own pronunciation and needs no clean-up. */
export class Engine {
  pronounce(text, ctx) { return text; }
  normalize(pronunciation, ctx) { return pronunciation; }
  plan(text, normalized, ctx) { return null; }
  displayIpa(pronunciation, ctx) { return pronunciation; }
  convert(normalized, ctx, plan, text) { throw new ConversionError("not implemented"); }
}

/** Raw IPA typed by the user (`-l ipa`): cleaned up with every language's rules, then converted word by word. */
export class IpaEngine extends Engine {
  normalize(pronunciation, ctx) { return cleanIpa(pronunciation, languageOf(ctx).code); }

  words(normalized, sources) { return splitWords(normalized); }

  convert(normalized, ctx) {
    const sources = [];
    const words = this.words(normalized, current() ? sources : null);
    const { spelled, items } = convertWords(words, (word) => convertWord(word, ctx), { sources });
    return { vie: spelled.join(" "), words: items };
  }
}

/** Text that eSpeak phonemizes. */
export class EspeakEngine extends IpaEngine {
  // eSpeak sometimes runs words together (`I am` -> `aɪæm`): then each word is said alone, so the
  // output has the words of the text (French keeps the context: liaison)
  separateWords = true;

  pronounce(text, ctx) {
    const language = languageOf(ctx);
    let pronunciation = ctx.phonemizer([text], language)[0];
    const tokens = splitWords(text);
    if (this.separateWords && tokens.length > 1 && splitWords(pronunciation).length !== tokens.length) {
      pronunciation = ctx.phonemizer(tokens, language).join(" ");
    }
    return pronunciation;
  }

  /** The IPA shown to the user: eSpeak is asked for stress marks (EN-114 uses them) but the IPA line never shows them. */
  displayIpa(pronunciation, ctx) {
    if (languageOf(ctx).ipaLineDropsStress) return pronunciation.replaceAll("ˈ", "").replaceAll("ˌ", "");
    return pronunciation;
  }
}
