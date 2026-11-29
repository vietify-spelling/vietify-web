// The per-language text functions of vietify/rules/lang_*.py (the tables are in
// rules.generated.js). Each cites the decision it implements.

import { LANG } from "./generated.js";

// ---- English (EN-114): mark the aspirated t p k from the stress marks, drop them
const STRESSED_T = /(?<![sʃ])t(?=[wjl]?[ˈˌ])/gu;
// the same for p and k (VI-013: close marks them with an apostrophe); a following r
// does not stop the aspiration, `kw` is not marked
const STRESSED_PK = /(?<![sʃ])(?:(p)(?=[wjlɹ]?[ˈˌ])|(k)(?=[jlɹ]?[ˈˌ]))/gu;

export function prepareEn(ipa) {
  ipa = ipa.replace(STRESSED_T, "tʰ");
  ipa = ipa.replace(STRESSED_PK, (_m, p, k) => `${p ?? k}ʰ`);
  return ipa.replaceAll("ˈ", "").replaceAll("ˌ", "");
}

// ---- German (DE-108, DE-110)
const DE_VOWELS = "aeiouyɛɪɔʊəɐøœɑæʌɒʏɜ";
const FINAL_TS = new RegExp(`([${DE_VOWELS}]ː?)ts(?![${DE_VOWELS}ː])`, "gu");
const FINAL_PF = new RegExp(`([${DE_VOWELS}]ː?)pf(?![${DE_VOWELS}ː])`, "gu"); // DE-103: ƥ
const UR = /(?<=[^\s?!.,;:])\?\?(?=[^\s?!.,;:])/gu;

export function prepareDe(ipa) {
  ipa = ipa.replace(UR, "ʊɾ");
  ipa = prepareEn(ipa).replace(FINAL_TS, "$1ʦ");
  return ipa.replace(FINAL_PF, "$1ƥ");
}

// ---- Spanish (ES-002 .. ES-106)
const ES_VOWELS = "aeiouɛɔ";
const FINAL_TAP = new RegExp(`ɾ(?![${ES_VOWELS}jw])`, "gu");
const PLAIN_TRILL = new RegExp(`(?<![${ES_VOWELS}])r(?=[${ES_VOWELS}jw])`, "gu");
const FINAL_THETA = new RegExp(`θ(?![${ES_VOWELS}jw])`, "gu");
const N_BEFORE_VELAR = /n(?=[kɡx])/gu;
const N_BEFORE_LABIAL = /n(?=[pbmf])/gu;
// an unstressed u between a consonant and a vowel is the glide w (ES-004)
const GLIDE_U = new RegExp(`(?<=[^ˈˌ${ES_VOWELS}\\s])u(?=[ˈˌ]?[${ES_VOWELS}])`, "gu");
const D_AFTER_LATERAL = /(?<=[lnm])ð/gu; // ES-101: a stop after l, n, m

export function prepareEs(ipa) {
  ipa = ipa.replace(GLIDE_U, "w");
  ipa = ipa.replaceAll("ˈ", "").replaceAll("ˌ", "");
  ipa = ipa.replace(/jj|jʝ|ʎ/gu, "ʝ");
  ipa = ipa.replaceAll("oɪ", "oj").replaceAll("eʊ", "ew");
  ipa = ipa.replaceAll("ɛ", "e").replaceAll("ɔ", "o");
  ipa = ipa.replace(FINAL_TAP, "r");
  ipa = ipa.replace(PLAIN_TRILL, "ɾ");
  ipa = ipa.replace(FINAL_THETA, "θ̟");
  ipa = ipa.replace(N_BEFORE_VELAR, "ŋ");
  ipa = ipa.replace(N_BEFORE_LABIAL, "m");
  return ipa.replace(D_AFTER_LATERAL, "d");
}

// ---- Russian (RU-102, RU-103, RU-108)
export const RU_STRESS_SIGN = "́";
const RU_VOWELS = "aɑæeɛoɔɵuʊʉʌəɐ";
const RU_CONSONANT = "[^aɑæeɛiɪoɔɵuʊʉyɨʌəɐjʲː\\s]";
const RU_HARD = /((?<![td])[ʂʐʃʒ]|ts)ʲ/gu;
const RU_DOUBLE = new RegExp(`(${RU_CONSONANT})(ʲ?)\\1\\2`, "gu");
const RU_SOFT_N = new RegExp(`nʲ(?=[iɪ${RU_VOWELS}])`, "gu");
const RU_BEFORE_I = /ʲ(?=[iɪ])/gu;
const RU_BEFORE_YO = /ʲ(?=ɵ)/gu;
const RU_BEFORE_VOWEL = new RegExp(`ʲ(?=[${RU_VOWELS}])`, "gu");

/** Move eSpeak's primary mark onto the vowel it stands before (RU-108). */
export function markStressRu(ipa) {
  ipa = ipa.replaceAll("ˌ", "");
  return ipa.replace(/ˈ(j?\S)/gu, `$1${RU_STRESS_SIGN}`).replaceAll("ˈ", "");
}

export function prepareRu(ipa) {
  ipa = ipa.replaceAll("^", "");
  ipa = ipa.replace(RU_HARD, "$1");
  ipa = ipa.replaceAll("ʲj", "j").replaceAll("jj", "j");
  ipa = ipa.replace(RU_DOUBLE, "$1$2");
  ipa = ipa.replace(RU_SOFT_N, "ɲ");
  ipa = ipa.replace(RU_BEFORE_YO, "");
  ipa = ipa.replace(RU_BEFORE_I, "");
  ipa = ipa.replace(RU_BEFORE_VOWEL, "j");
  return ipa.replaceAll("ʲ", "");
}

const replaceAll = (text, pairs) => pairs.reduce((out, [from, to]) => out.replaceAll(from, to), text);

/**
 * The clean-up hooks of each family (`cleanIpa` in rules.js documents the order):
 * prepareEarly runs before the syllabic consonants and nasal vowels are handled,
 * prepareLate after.
 */
export const LAYER_HOOKS = {
  en: { prepareEarly: prepareEn },
  de: { prepareEarly: prepareDe, prepareLate: (ipa) => replaceAll(ipa, LANG.de.PRE_REPLACEMENTS) },
  es: { prepareEarly: prepareEs },
  // the stress mark rides on its vowel (RU-108), then PRE_REPLACEMENTS, then prepareRu
  ru: { prepareLate: (ipa) => prepareRu(replaceAll(markStressRu(ipa), LANG.ru.PRE_REPLACEMENTS)) },
};
