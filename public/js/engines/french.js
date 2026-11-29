// Port of vietify/french.py: French-only text processing around eSpeak
// (decisions FR-112, FR-115, FR-Q3): IPA clean-up per language island, and the
// liaison plan.

import { INVENTORY } from "./rules.generated.js";

export const MARKER = /(\(en\)|\(fr\))/u;

const VOICELESS = "ptkfsʃ";
const DEVOICE_R = new RegExp(`(?<=[${VOICELESS}])ʁ|ʁ(?=[${VOICELESS}])`, "gu");

const EDGE_PUNCTUATION = /^[^\p{L}\p{N}_̀-ͯ]+|[^\p{L}\p{N}_̀-ͯ]+$/gu;
const firsts = [...INVENTORY.VOWELS, ...INVENTORY.NASAL_VOWELS].map((s) => s[0]);
const VOWEL_START = new Set([...firsts, ...INVENTORY.GLIDES]);
const VOWEL_LETTERS = new Set([...firsts, "ɚ", "ɜ"]);

/** The word without punctuation at its edges. */
export const core = (word) => word.replace(EDGE_PUNCTUATION, "");

/** Clean a French sentence's IPA (English islands cleaned as English). */
export function normalize(pronunciation, options, clean) {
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

/** The consonant `inContext` has and `alone` does not, if any. */
export function liaisonConsonant(alone, inContext) {
  alone = alone.replaceAll("̃", "");
  inContext = inContext.replaceAll("̃", "");
  if (inContext.length <= alone.length || !inContext.startsWith(alone)) return null;
  const extra = inContext.slice(alone.length);
  if ([...extra].some((char) => VOWEL_LETTERS.has(char))) return null;
  return extra;
}

/** Map index -> [word said alone, liaison consonant]. */
export function planLiaisons(contextWords, aloneWords) {
  const plan = new Map();
  for (let index = 0; index < contextWords.length - 1; index++) {
    const alone = aloneWords[index];
    if (alone === null || alone === undefined || contextWords[index].includes("(")) continue;
    if (!startsWithVowel(contextWords[index + 1])) continue;
    const consonant = liaisonConsonant(core(alone), core(contextWords[index]));
    if (consonant) plan.set(index, [core(alone), consonant]);
  }
  return plan;
}
