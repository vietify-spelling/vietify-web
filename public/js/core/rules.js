// Port of vietify/rules/__init__.py: rule sets per mode and language, and the
// IPA clean-up. The tables come from rules.generated.js; the per-language
// functions (prepare, mark_stress) are in langs.js.

import { INVENTORY, KEY, LANG, RULE_ALIAS, RULESETS } from "./rules.generated.js";
import { prepareDe, prepareEn, prepareEs, prepareRu, markStressRu } from "./langs.js";

const toMap = (object) => new Map(Object.entries(object));

const cache = new Map();

/** Merged rule table for one mode ("close" | "native") and language code. */
export function getRules(mode, language = "ipa") {
  const key = `${mode}:${language ?? "ipa"}`;
  if (cache.has(key)) return cache.get(key);
  const target = RULE_ALIAS[key] ?? key;
  const raw = RULESETS[target];
  if (!raw) throw new Error(`no rule table for ${mode} / ${language}`);
  const rules = {
    LETTER_MAPPING: toMap(raw.LETTER_MAPPING),
    NUCLEUS_MAPPING: toMap(raw.NUCLEUS_MAPPING),
    LONG_NUCLEUS_MAPPING: toMap(raw.LONG_NUCLEUS_MAPPING),
    ENDING_CONSONANT_MAPPING: toMap(raw.ENDING_CONSONANT_MAPPING),
    MEDIAL_MAPPING: toMap(raw.MEDIAL_MAPPING),
    BARE_NUCLEUS_MAPPING: toMap(raw.BARE_NUCLEUS_MAPPING),
    NUCLEUS_FAMILIES: toMap(raw.NUCLEUS_FAMILIES),
    NASAL_CODA_ABSORBED: raw.NASAL_CODA_ABSORBED,
    NASAL_CODA_ONSETS: toMap(raw.NASAL_CODA_ONSETS),
    COMBINATION_OVERRIDES: toMap(raw.COMBINATION_OVERRIDES), // key: nucleus KEY coda
    FINAL_COMBINATION_OVERRIDES: toMap(raw.FINAL_COMBINATION_OVERRIDES),
    REPAIR_POLICY: raw.REPAIR_POLICY,
    SPLIT_CODAS: new Set(raw.SPLIT_CODAS),
    SILENT_CODAS: new Set(raw.SILENT_CODAS),
    NULL_MAPPING: raw.NULL_MAPPING,
  };
  cache.set(key, rules);
  return rules;
}

export const comboKey = (nucleus, coda) => nucleus + KEY + coda;

// ----- IPA clean-up -----------------------------------------------------------

const LANGUAGE_MODULE = {
  "en-gb": "en", "en-us": "en", fr: "fr", de: "de", "es-es": "es", "es-419": "es",
  ru: "ru", ch: "ch", ja: "ja", ko: "ko",
};

const COMMON_REPLACEMENTS = [["ɜ", "ə"], ["ᵻ", "ɪ"]];
const LANGUAGES_OF = new Set(INVENTORY.LANGUAGES_OF);
const VOWEL_LETTERS = new Set([...INVENTORY.VOWELS.join(""), ...INVENTORY.NASAL_VOWELS.join(""), "ɚ", "ɜ", "ᵻ"]);

/** Keep a length mark only when it follows a vowel (GEN-007). */
function keepVowelLength(text) {
  const out = [];
  for (const char of text) {
    if (char === INVENTORY.LENGTH_MARK) {
      let base = "";
      for (let i = out.length - 1; i >= 0; i--) {
        const code = out[i].codePointAt(0);
        if (!(code >= 0x300 && code <= 0x36f)) { base = out[i]; break; }
      }
      if (!VOWEL_LETTERS.has(base)) continue;
    }
    out.push(char);
  }
  return out.join("");
}

/** eSpeak IPA -> the canonical IPA the parser reads (rules.clean_ipa). */
export function cleanIpa(ipa, language, { preserveNasalization = false } = {}) {
  let text = ipa.replaceAll('"', "").replaceAll("ʔ", "");
  if (language.startsWith("en")) text = prepareEn(text);
  else if (language === "de") text = prepareDe(text);
  else if (language.startsWith("es-")) text = prepareEs(text);
  for (const consonant of ["n", "m", "l", "ŋ"]) {
    // syllabic consonant (combining vertical line below) -> schwa + consonant
    text = text.replaceAll(consonant + "̩", "ə" + consonant);
  }
  if (!preserveNasalization) text = text.replaceAll("̃", "");

  if (language === "ru") {
    text = markStressRu(text);
    for (const [from, to] of LANG.ru.PRE_REPLACEMENTS) text = text.replaceAll(from, to);
    text = prepareRu(text);
  }
  if (language === "de") {
    for (const [from, to] of LANG.de.PRE_REPLACEMENTS) text = text.replaceAll(from, to);
  }
  for (const [from, to] of COMMON_REPLACEMENTS) text = text.replaceAll(from, to);

  const modules = language === "ipa" ? ["en", "fr", "de", "ru"] : LANGUAGE_MODULE[language] ? [LANGUAGE_MODULE[language]] : [];
  for (const name of modules) {
    for (const [from, to] of LANG[name].IPA_REPLACEMENTS) {
      if (language === "ipa" && LANGUAGES_OF.has(from)) continue;
      text = text.replaceAll(from, to);
    }
  }
  return keepVowelLength(text);
}
