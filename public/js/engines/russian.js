// Port of vietify/engines/russian.py: Russian text processing around eSpeak (decisions RU-108,
// RU-112, RU-114) and its engine.
//
// eSpeak reads each word on its own; Russian says a one-consonant word (в, с, к) as part of the
// next word and changes the voicing of some prepositions. These functions fix the IPA of a
// sentence for that. The sounds themselves are in rules/generated.js (the Russian layer).

import { core as edgeCore, splitEdges, splitWords } from "../core/tokens.js";
import { EspeakEngine } from "./base.js";

const VOWELS = new Set([..."aɑæeɛiɪoɔɵuʊʉyɨʌəɐ"]);
// RU-112: the preposition takes the voicing of the next sound (к дому [ɡdomu], в школе [fʂkolʲɪ]);
// sonorants, vowels and v change nothing.
const VOICED = { k: "ɡ", s: "z", f: "v", p: "b", t: "d" };
const VOICELESS = Object.fromEntries(Object.entries(VOICED).map(([k, v]) => [v, k]));
const TRIGGER_VOICED = new Set([..."bdɡzʒʐʑ"]);
const TRIGGER_VOICELESS = new Set([..."ptkfsʃʂɕx"]);

// Russian prepositions that have a vowel and end in a consonant that changes with the next sound
// (RU-114): из дома [iz doma], от бабушки [ɐd babuʂkʲi]. eSpeak, given the words apart, writes the
// devoiced consonant; it is the voiced one before a voiced obstruent. The words stay apart (they
// have a vowel, unlike в, с, к: RU-112).
const PREPOSITIONS = new Set(["из", "от", "об", "без", "под", "над", "пред", "через", "перед", "ото", "подо", "надо"]);

/** eSpeak reads the one-letter preposition к as the letter name `ka`; it is the consonant [k] (RU-112). */
export function fixLetterKa(text, pronunciation) {
  const written = splitWords(text);
  const spoken = splitWords(pronunciation);
  if (written.length !== spoken.length) return pronunciation;
  written.forEach((word, index) => {
    if (edgeCore(word).toLowerCase() === "к") spoken[index] = spoken[index].replace(/kˈ?ɑ/u, "k");
  });
  return spoken.join(" ");
}

/** Voice or devoice a one-consonant preposition by the sound after it (RU-112). */
export function assimilateProclitic(consonant, nextWord) {
  const first = nextWord.replace(/^[ˈˌ]+/u, "").slice(0, 1);
  if (TRIGGER_VOICED.has(first)) return VOICED[consonant] ?? consonant;
  if (TRIGGER_VOICELESS.has(first)) return VOICELESS[consonant] ?? consonant;
  return consonant;
}

/** Voice or devoice the last consonant of the prepositions of PREPOSITIONS by the next word (RU-114). */
export function voicePrepositions(text, pronunciation) {
  const written = splitWords(text);
  const spoken = splitWords(pronunciation);
  if (written.length !== spoken.length) return pronunciation;
  written.slice(0, -1).forEach((word, index) => {
    if (!PREPOSITIONS.has(word.toLowerCase())) return; // a word with punctuation is left alone
    const ipa = spoken[index];
    const last = ipa.slice(-1);
    if (Object.hasOwn(VOICED, last) || Object.hasOwn(VOICELESS, last)) {
      spoken[index] = ipa.slice(0, -1) + assimilateProclitic(last, spoken[index + 1]);
    }
  });
  return spoken.join(" ");
}

/**
 * Russian one-consonant words (в, с, к, ...) are said with the next word (RU-112): the consonant
 * moves onto the start of the next word, as a French liaison consonant does. `sources`, when
 * given, receives for every returned word the indexes of the words it came from (the trace).
 */
export function attachProclitics(words, sources = null) {
  const out = [];
  const from = [];
  let carry = null;
  let carryFrom = [];
  words.forEach((original, index) => {
    let word = original;
    const [lead, core, trail] = splitEdges(word);
    if (carry !== null && lead) {
      out.push(carry);
      from.push(carryFrom);
      carry = null;
    }
    let mine = [index];
    if (carry !== null) {
      word = assimilateProclitic(carry, core) + word;
      mine = [...carryFrom, index];
      carry = null;
    }
    if (core && ![...core].some((c) => VOWELS.has(c)) && !trail) {
      carry = word;
      carryFrom = mine;
      return;
    }
    out.push(word);
    from.push(mine);
  });
  if (carry !== null) {
    out.push(carry);
    from.push(carryFrom);
  }
  if (sources) sources.push(...from);
  return out;
}

export class RussianEngine extends EspeakEngine {
  pronounce(text, ctx) {
    const pronunciation = fixLetterKa(text, super.pronounce(text, ctx));
    return voicePrepositions(text, pronunciation);
  }

  words(normalized, sources) {
    return attachProclitics(splitWords(normalized), sources);
  }
}
