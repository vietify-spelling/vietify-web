// Japanese (kanji and kana) -> Hepburn romaji that the Hepburn front end reads (inputs/hepburn).
// Web only (the Python version reads romaji only, JA-117). Two ways:
//
// - with a kuromoji tokenizer (the dictionary, ja-dictionary.js): each token's `pronunciation`
//   (katakana, long vowels with ー, は read wa, を read o) is written in Hepburn, and the tokens are
//   grouped into written words;
// - without it, for text that is only kana: each run of kana is written as it is spelled (は stays
//   `ha`, へ `he`, no spaces between words). Kanji always need the dictionary.
//
// Hepburn written here, as the converter reads it:
// - modified Hepburn: shi chi tsu fu ji, and the loan sounds as written (ti di tu du fa va she je …, JA-109/JA-114);
// - long vowels with a macron (ō ū ā ē ī, JA-105); `ei` and `ou` are left as the kana spell them: the converter reads them long;
// - doubled consonants as the Hepburn spelling doubles them (tchi, ssh, tts, JA-108);
// - the moraic n before a vowel or y as `n'` (JA-106).
//
// Words (the tokens are grouped like this; a space in the romaji becomes a word of the output):
// - particles are words of their own, a run of particles is one word (`dewa`, `niwa`);
// - auxiliary verbs follow the verb or adjective before them (`tabemashita`), but not a noun
//   (`gakusei desu`), and です, だ always start a word (`ii desu`, `deshita`); suffixes, the て/で of a verb (`tabete`) and what follows a prefix (お) join the word before;
// - everything else is a word of its own (`iru` after `tabete`, nouns).

import { parseHepburn } from "../inputs/hepburn/parser.js";
import { JAPANESE_READINGS } from "./custom-words.js";
import { createWriter, droppedWarnings, newDropped, otherText } from "./text.js";

const HAN_OR_KANA = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}々〆ー]/u;
const KANA_RUN = /[\p{Script=Hiragana}\p{Script=Katakana}ー]+/gu;

/** True if the text has Japanese characters (kanji or kana). */
export const hasJapanese = (text) => /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}々〆]/u.test(text);
/** True if the text has kanji: they need the dictionary. */
export const hasKanji = (text) => /[\p{Script=Han}々〆]/u.test(text);
export { HAN_OR_KANA };

// ---- kana -> Hepburn ------------------------------------------------------------------------

const BASIC = new Map(`
ア a イ i ウ u エ e オ o ヴ vu
カ ka キ ki ク ku ケ ke コ ko ガ ga ギ gi グ gu ゲ ge ゴ go
サ sa シ shi ス su セ se ソ so ザ za ジ ji ズ zu ゼ ze ゾ zo
タ ta チ chi ツ tsu テ te ト to ダ da ヂ ji ヅ zu デ de ド do
ナ na ニ ni ヌ nu ネ ne ノ no
ハ ha ヒ hi フ fu ヘ he ホ ho バ ba ビ bi ブ bu ベ be ボ bo パ pa ピ pi プ pu ペ pe ポ po
マ ma ミ mi ム mu メ me モ mo
ヤ ya ユ yu ヨ yo
ラ ra リ ri ル ru レ re ロ ro
ワ wa ヲ o ヰ i ヱ e ヵ ka ヶ ke
`.trim().split(/\s+/).reduce((pairs, item, i, all) => (i % 2 ? pairs : [...pairs, [item, all[i + 1]]]), []));

// the loan sounds: a kana and a small kana (JA-109, JA-114: ti di tu du are read as written)
const EXTENDED = {
  "ティ": "ti", "トゥ": "tu", "ディ": "di", "ドゥ": "du", "スィ": "si", "ズィ": "zi", "テュ": "tyu", "デュ": "dyu",
  "ファ": "fa", "フィ": "fi", "フェ": "fe", "フォ": "fo", "フュ": "fyu",
  "ヴァ": "va", "ヴィ": "vi", "ヴェ": "ve", "ヴォ": "vo", "ヴュ": "vyu",
  "ウィ": "wi", "ウェ": "we", "ウォ": "wo", "イェ": "ye",
  "シェ": "she", "ジェ": "je", "チェ": "che", "ツァ": "tsa", "ツィ": "tsi", "ツェ": "tse", "ツォ": "tso",
  "クァ": "kwa", "クィ": "kwi", "クェ": "kwe", "クォ": "kwo", "グァ": "gwa", "グィ": "gwi", "グェ": "gwe", "グォ": "gwo",
};
const SMALL_YA = { "ャ": "a", "ュ": "u", "ョ": "o" };
const SMALL_VOWEL = { "ァ": "a", "ィ": "i", "ゥ": "u", "ェ": "e", "ォ": "o" };
const VOWELS = "aeiou";
const MACRON = { a: "ā", i: "ī", u: "ū", e: "ē", o: "ō" };

const toKatakana = (text) => text.replace(/[ぁ-ゖ]/gu, (char) => String.fromCharCode(char.charCodeAt(0) + 0x60));

/** The doubled consonant of a small tsu: the first letter again; tch, ssh, tts (JA-108). Nothing before a vowel, n, m, r, w, y. */
function doubled(syllable) {
  if (syllable.startsWith("ch")) return `t${syllable}`;
  return "kgsztdpbfhj".includes(syllable[0]) ? syllable[0] + syllable : syllable; // the others cannot be doubled in Hepburn: nothing
}

/**
 * Kana (hiragana or katakana, with ー and っ) -> Hepburn { text, unknown }; `unknown` lists the
 * characters that are not kana (they are left out).
 */
export function kanaToHepburn(kana) {
  const chars = [...toKatakana(kana)];
  const pieces = []; // { r, nasal }
  const unknown = [];
  let sokuon = false;
  for (let i = 0; i < chars.length; i++) {
    const char = chars[i];
    if (char === "ッ") { sokuon = true; continue; }
    if (char === "ー") { // a long vowel: the vowel before it gets the macron
      const last = pieces.at(-1);
      if (last && !last.nasal && VOWELS.includes(last.r.at(-1))) last.r = last.r.slice(0, -1) + MACRON[last.r.at(-1)];
      continue;
    }
    if (char === "ン") { pieces.push({ r: "n", nasal: true }); sokuon = false; continue; }
    let r;
    const pair = char + (chars[i + 1] ?? "");
    if (EXTENDED[pair]) { r = EXTENDED[pair]; i += 1; }
    else if (BASIC.has(char)) {
      r = BASIC.get(char);
      const next = chars[i + 1];
      if (SMALL_YA[next] && r.endsWith("i")) { // kya sha cha ja ...
        r = (["shi", "chi", "ji"].includes(r) ? r.slice(0, -1) : `${r.slice(0, -1)}y`) + SMALL_YA[next];
        i += 1;
      } else if (SMALL_VOWEL[next]) { // a loan sound that the table above does not list
        r = (r.endsWith("i") && next === "ェ" ? `${r.slice(0, -1)}y` : r.slice(0, -1)) + SMALL_VOWEL[next];
        i += 1;
      }
    } else if (SMALL_VOWEL[char]) r = SMALL_VOWEL[char];
    else if (SMALL_YA[char]) r = `y${SMALL_YA[char]}`;
    else { unknown.push(char); continue; }
    if (sokuon) { r = doubled(r); sokuon = false; }
    pieces.push({ r, nasal: false });
  }
  // the moraic n before a vowel or y: n'
  const text = pieces.map((piece, i) => {
    const next = pieces[i + 1];
    return piece.nasal && next && (VOWELS.includes(next.r[0]) || "āēīōū".includes(next.r[0]) || next.r[0] === "y") ? "n'" : piece.r;
  }).join("");
  return { text, unknown };
}

// ---- tokens -> words ----------------------------------------------------------------------------

const VERBAL = new Set(["動詞", "形容詞", "助動詞"]);
const COPULA = new Set(["です", "だ"]); // a word of its own after anything

/** Does this token join the word of the token before it? (see the top of the file) */
function joinsBefore(token, previous) {
  if (previous.pos === "接頭詞") return true; // お水, ご飯
  if (token.pos_detail_1 === "接尾") return true; // さん, 的, 達
  if (token.pos === "助動詞") return VERBAL.has(previous.pos) && !COPULA.has(token.basic_form); // tabemashita, but gakusei desu, ii desu
  if (token.pos === "助詞" && token.pos_detail_1 === "接続助詞") return VERBAL.has(previous.pos); // tabete, yonde
  if (token.pos === "助詞") return previous.pos === "助詞"; // dewa, niwa
  return token.pos === "名詞" && token.pos_detail_1 === "数" && previous.pos === "名詞" && previous.pos_detail_1 === "数";
}

const readingOf = (token) => {
  if (Object.hasOwn(JAPANESE_READINGS, token.surface_form)) return JAPANESE_READINGS[token.surface_form]; // the owner's list
  const reading = token.pronunciation && token.pronunciation !== "*" ? token.pronunciation : token.reading;
  return reading && reading !== "*" ? reading : null;
};

const isHepburn = (word) => {
  try { return parseHepburn(word.toLowerCase()).length > 0; } catch { return false; }
};

/**
 * One line of Japanese text and its kuromoji tokens -> { text, tokens, warnings }: `text` is Hepburn
 * (words separated by a space, the punctuation kept), `tokens` is [{ src, rom }] per word.
 */
export function romanizeTokens(tokens) {
  const warnings = [];
  const dropped = newDropped();
  const items = [];
  let previous = null; // the token before, when it ended in a word
  for (const token of tokens) {
    const reading = token.pos === "記号" ? null : readingOf(token);
    if (reading) {
      const last = items.at(-1);
      if (previous && last?.kana !== undefined && joinsBefore(token, previous)) {
        last.kana += reading;
        last.src += token.surface_form;
      } else {
        items.push({ kana: reading, src: token.surface_form });
      }
      previous = token;
    } else {
      items.push({ other: token.surface_form });
      previous = null;
    }
  }
  const writer = createWriter();
  const words = [];
  for (const item of items) {
    if (item.other !== undefined) { writer.push(otherText(item.other, dropped, isHepburn)); continue; }
    const { text, unknown } = kanaToHepburn(item.kana);
    if (unknown.length) warnings.push(`no romaji for ${unknown.join("")} in ${item.src}: left out`);
    if (!text) continue;
    writer.push(text);
    words.push({ src: item.src, rom: text });
  }
  warnings.push(...droppedWarnings(dropped, "romaji"));
  return { text: writer.text(), tokens: words, warnings: [...new Set(warnings)] };
}

/**
 * Text that is only kana (no dictionary) -> { text, tokens, warnings }. Each run of kana is one word,
 * written as spelled. Kanji cannot be read: they are left out, with a warning.
 */
export function romanizeKana(text) {
  const warnings = [];
  const dropped = newDropped();
  const writer = createWriter();
  const words = [];
  let last = 0;
  const other = (piece) => writer.push(otherText(piece.replace(/[\p{Script=Han}々〆]+/gu, (kanji) => { dropped.words.push(kanji); return ""; }), dropped, isHepburn));
  for (const match of text.matchAll(KANA_RUN)) {
    other(text.slice(last, match.index));
    const { text: rom } = kanaToHepburn(match[0]);
    writer.push(rom);
    words.push({ src: match[0], rom });
    last = match.index + match[0].length;
  }
  other(text.slice(last));
  warnings.push(...droppedWarnings(dropped, "romaji"));
  return { text: writer.text(), tokens: words, warnings: [...new Set(warnings)] };
}
