// Port of vietify/engines/__init__.py: one engine per way of getting from the user's text to
// Vietnamese.
//
// The steps are the same for every language (api.js runs them, once); each takes the context of the
// conversion (language, options, phonemizer, warnings; the mode only matters to `convert`):
//
//   pronounce    the text -> its pronunciation (eSpeak IPA, or the text itself)
//   normalize    eSpeak quirks -> the canonical IPA the parser reads
//   plan         what needs the whole sentence (French liaisons)
//   convert      the pronunciation -> { vie, words }
//   displayIpa   the IPA line shown for `-m ipa`
//
// An engine is chosen from the language (`engineFor`): by its family when the family has its own
// (french.js, russian.js), else by what the user types (`inputKind`): base.js for IPA and eSpeak
// text, written.js for pinyin, Hepburn and Hangul. Language facts that are plain data (voice,
// stress, capitals) are in core/languages.js; the sounds are in rules/; here is only the
// behaviour around eSpeak that differs.

import { languageOf } from "../core/context.js";
import { Engine, EspeakEngine, IpaEngine, convertWord } from "./base.js";
import { FrenchEngine } from "./french.js";
import { RussianEngine } from "./russian.js";
import { HangulEngine, HepburnEngine, PinyinEngine } from "./written.js";

export { Engine, convertWord };

// an engine of a language family, else the engine of what the user types
const FAMILY_ENGINES = { fr: new FrenchEngine(), ru: new RussianEngine() };
const KIND_ENGINES = {
  text: new EspeakEngine(),
  ipa: new IpaEngine(),
  pinyin: new PinyinEngine(),
  hepburn: new HepburnEngine(),
  hangul: new HangulEngine(),
};

export const engineFor = (language) => FAMILY_ENGINES[language.family] ?? KIND_ENGINES[language.inputKind];

/** The whole pipeline for one text, without the `<fr>` tags and the IPA mode of the public API. */
export function convertText(text, ctx) {
  const engine = engineFor(languageOf(ctx));
  const normalized = engine.normalize(engine.pronounce(text, ctx), ctx);
  const plan = engine.plan(text, normalized, ctx);
  return engine.convert(normalized, ctx, plan, text);
}
