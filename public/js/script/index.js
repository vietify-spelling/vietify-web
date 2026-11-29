// Script pre-step: text in the script of a language -> the romanization the converter reads
// (Chinese characters -> pinyin, Japanese kanji and kana -> Hepburn). It runs before `convert`,
// which stays synchronous and the same as the Python version; this step is web only for now. The
// libraries load when first needed (pinyin-pro: a few hundred KB; the Japanese dictionary: about
// 18 MB, only for kanji, and the page asks first: ja-dictionary.js).

import { splitSentences } from "../ui/sentences.js";
import { VietifyError } from "../core/errors.js";
import { FIXED_TONE } from "../inputs/pinyin/parser.js";
import { hasHan, romanizeHanzi } from "./chinese.js";
import { hasJapanese, hasKanji, romanizeKana, romanizeTokens } from "./japanese.js";
import * as dictionary from "./ja-dictionary.js";
import { applyChineseWords } from "./custom-words.js";

export { hasHan, hasJapanese, hasKanji };

/** pinyin-pro, in a folder named with its version (tools/vendor.mjs copies it from node_modules). */
export const PINYIN_PRO_URL = new URL("../../vendor/pinyin-pro@3.29.5/index.mjs", import.meta.url).href;

/** A text longer than this has no sentence pairs for the Japanese sentence view (it would be tokenized twice). */
const SENTENCES_UP_TO = 20000;

let pinyinPro = null;
let loadedPinyin = null;
/** pinyin-pro, loaded on first use (a few hundred KB). */
export function loadPinyin() {
  pinyinPro ??= import(PINYIN_PRO_URL).then((lib) => (loadedPinyin = lib), (error) => {
    pinyinPro = null; // try again next time
    throw new VietifyError(`could not load the pinyin library (${error.message})`);
  });
  return pinyinPro;
}

/** True if the text has characters of the original script of the language (hanzi under `ch`, kanji or kana under `ja`). */
export function hasOriginalScript(language, text) {
  if (language === "ch") return hasHan(text);
  if (language === "ja") return hasJapanese(text);
  return false;
}

/** True if the text of this language is in a script that needs a pre-step. */
export const needsRomanization = hasOriginalScript;

/** True if the pre-step needs the 18 MB dictionary: Japanese with kanji. */
export const needsDictionary = (language, text) => language === "ja" && hasKanji(text);

/** True once the library for this language is loaded (the first conversion waits for it). */
export const isLoaded = (language) => (language === "ch" ? loadedPinyin !== null : language !== "ja" || dictionary.isLoaded());

export { dictionarySize } from "./ja-dictionary.js";

const NO_DICTIONARY = "read without the dictionary: は and へ are written ha and he, words are not separated; the dictionary gives the spoken forms and the spaces";

/** The text to show, copy and edit: without the invisible marks the converter reads (script/chinese.js). */
export const stripMarks = (text) => text.replaceAll(FIXED_TONE, "");

const linesOf = (text) => text.replace(/\r\n?/g, "\n").split("\n");

async function chinese(original, { lib }) {
  const pinyin = lib ?? await loadPinyin();
  applyChineseWords(pinyin);
  const tokens = [];
  const warnings = [];
  const lines = linesOf(original).map((line) => {
    const done = romanizeHanzi(line, pinyin);
    tokens.push(...done.tokens);
    warnings.push(...done.warnings);
    return done.text;
  });
  let sentences = null;
  const text = lines.join("\n");
  return {
    original, text, display: stripMarks(text), tokens, warnings: [...new Set(warnings)],
    get sentences() {
      sentences ??= splitSentences(original, "ch").map((sentence) => ({ original: sentence, ...romanizeHanzi(sentence, pinyin) }));
      return sentences;
    },
  };
}

async function japanese(original, { tokenize, onStatus, useDictionary }) {
  // the dictionary: for kanji, and for kana once the user has agreed to it (it knows the particles and the
  // spaces); kana alone are read without it only before that
  const tokenizer = tokenize ?? (needsDictionary("ja", original) || useDictionary || dictionary.isLoaded() ? await dictionary.loadTokenizer({ onStatus }) : null);
  const lines = linesOf(original);
  const sentenceTexts = original.length <= SENTENCES_UP_TO ? splitSentences(original, "ja") : null;
  const texts = [...lines, ...(sentenceTexts ?? [])].map((text) => text.normalize("NFKC"));
  const tokenLists = tokenizer ? await tokenizer(texts) : null;
  const romanized = texts.map((text, i) => (tokenLists ? romanizeTokens(tokenLists[i]) : romanizeKana(text)));
  const warnings = romanized.slice(0, lines.length).flatMap((done) => done.warnings);
  if (!tokenizer) warnings.push(NO_DICTIONARY);
  const text = romanized.slice(0, lines.length).map((done) => done.text).join("\n");
  return {
    original,
    text,
    display: text,
    tokens: romanized.slice(0, lines.length).flatMap((done) => done.tokens),
    warnings: [...new Set(warnings)],
    sentences: sentenceTexts ? sentenceTexts.map((sentence, i) => ({ original: sentence, ...romanized[lines.length + i] })) : null,
  };
}

/**
 * -> { original, text, sentences, tokens, warnings } or null when the text needs nothing.
 * `text` is what the converter reads (the lines of the original, romanized), `display` the same
 * to show, copy and edit; `sentences` is
 * [{ original, text, tokens }] for the sentence-by-sentence view (null for a very long Japanese text);
 * `tokens` is [{ src, rom }] per word. `lib` (pinyin-pro) and `tokenize` (kuromoji tokens of
 * texts) are for tests; `onStatus({ stage, percent })` hears about the download of the dictionary;
 * `useDictionary`: the user agreed to it, so kana use it too.
 */
export async function romanize(original, language, { lib, tokenize, onStatus, useDictionary = false } = {}) {
  if (!needsRomanization(language, original)) return null;
  return language === "ch" ? chinese(original, { lib }) : japanese(original, { tokenize, onStatus, useDictionary });
}
