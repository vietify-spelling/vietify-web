// Wrong-script input: Chinese takes pinyin, Japanese takes Hepburn, Korean takes Hangul, and the
// Latin-script languages take letters. Caught before converting, with a message that says what to type.

const HAN_OR_KANA = /[぀-ヿ㐀-鿿豈-﫿]/u;
const KANA = /[぀-ヿ]/u;
const HANGUL = /[ᄀ-ᇿ㄰-㆏가-힯]/u;
const LATIN_LETTER = /\p{Script=Latin}/u;
const LATIN_LANGUAGES = new Set(["en-us", "en-gb", "fr", "de", "es-es", "es-419"]);

/** The i18n key of the problem with the script of `text` for `language`, or null if it is fine. */
export function scriptProblem(language, text) {
  if (language === "ch") return KANA.test(text) || HANGUL.test(text) ? "script_ch" : null; // Chinese characters are romanized first (script/)
  if (language === "ja") return HANGUL.test(text) ? "script_ja" : null; // kanji and kana are romanized first (script/)
  if (language === "ko") return LATIN_LETTER.test(text) ? "script_ko" : null;
  if (LATIN_LANGUAGES.has(language)) return HAN_OR_KANA.test(text) || HANGUL.test(text) ? "script_latin" : null;
  return null;
}
