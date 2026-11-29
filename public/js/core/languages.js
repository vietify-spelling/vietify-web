// Port of vietify/core/languages.py: the one list of input languages. The data is
// generated from the Python registry (tools/export_rules.py -> REGISTRY); every place
// that needs a language list (the UI menu, the eSpeak voices, the engines) reads it.

import { InputError } from "./errors.js";
import { REGISTRY } from "../rules/generated.js";

/** Language code -> { code, family, inputKind, espeakVoice, withStress, ... }, in menu order. */
export const LANGUAGES = new Map(REGISTRY.map((language) => [language.code, Object.freeze(language)]));

const ALIASES = new Map(REGISTRY.flatMap((language) => language.aliases.map((alias) => [alias, language.code])));

/** The codes the UI and the CLI offer, in order. */
export const LANGUAGE_CODES = [...LANGUAGES.keys()];

/** The language with this code or alias (`zh` is `ch`). Throws for an unknown one. */
export function getLanguage(code) {
  const language = LANGUAGES.get(ALIASES.get(code) ?? code);
  if (!language) throw new InputError(`unknown language ${JSON.stringify(code)}; choose from ${LANGUAGE_CODES.join(", ")}`);
  return language;
}

/** True if eSpeak turns the text into IPA (the input is text, not a romanization or IPA). */
export const isPhonemized = (language) => language.espeakVoice !== null;

/** True if the input is a romanization or Hangul (no eSpeak, no IPA input). */
export const isWritten = (language) => ["pinyin", "hepburn", "hangul"].includes(language.inputKind);

/** The language families that have a rule layer, in registry order. */
export const FAMILIES = [...new Set(REGISTRY.filter((l) => l.family !== "ipa").map((l) => l.family))];
