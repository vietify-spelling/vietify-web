// Port of vietify/core/context.py: what one conversion needs to know, built once and passed down.
//
// A context is { language, mode, options, uppercaseStress, vowelEpenthesis, repair, phonemizer,
// warnings }. `options` are the user options (`fr.liaison` ...); the other fields are internal
// flags. `phonemizer` turns texts into IPA. `warnings` is one list shared by every context made
// from this one.

import { espeakPhonemizer } from "../espeak/phonemize.js";
import { getLanguage } from "./languages.js";
import { resolveOptions } from "./options.js";

/**
 * The context of a conversion of `language` (a code of languages.js). `phonemizer` is an eSpeak
 * engine (espeak/engine.js) or a function (texts, language) -> IPA strings (a test's own).
 */
export function makeContext(language, { mode = "close", options = {}, phonemizer = null } = {}) {
  const ctx = {
    language,
    mode,
    options: resolveOptions(options),
    uppercaseStress: getLanguage(language).uppercaseStress, // Russian shows the stressed syllable in capitals (RU-108)
    vowelEpenthesis: {}, // { replacement, skipAll, skipLast }: the epenthetic vowel of native mode
    repair: {}, // per-call override of the repair policy {rule id: policy} (GEN-006)
    phonemizer: null,
    warnings: [],
  };
  ctx.phonemizer = typeof phonemizer === "function"
    ? phonemizer
    : espeakPhonemizer(phonemizer, (message) => warn(ctx, "language-switch", message));
  return ctx;
}

/** The same conversion in another mode (the warnings list is shared). */
export const withMode = (ctx, mode) => ({ ...ctx, mode });

/** The same conversion for another language (an English island in French text). */
export function withLanguage(ctx, language) {
  return { ...ctx, language, uppercaseStress: getLanguage(language).uppercaseStress };
}

/** Remember something worth telling the user that did not stop the conversion. */
export function warn(ctx, code, message, token = "") {
  ctx.warnings.push({ code, message, token });
}

/** The language record of a context (languages.js). */
export const languageOf = (ctx) => getLanguage(ctx.language ?? "ipa");
