// What the script pre-steps (Chinese, Japanese) share: the text between the words that are
// romanized, written as the converter reads it.
//
// - full-width punctuation -> the punctuation the pipeline knows (NFKC does most, the rest is here);
// - digits are left out (they would read as tone digits / are not romaji) and so are words that the
//   language's front end cannot read (a Latin name, an iPhone): the converter would stop on them.
//   Both are listed, to become warnings;
// - the words and the punctuation are joined with the spaces a person would type.

const NUMBER = /(?<![A-Za-züÜ])\d+(?:[.,]\d+)*(?![A-Za-zü])/gu;
const OPENING = "“‘([«¿¡";
const WORD_CHAR = /[\p{L}\p{N}̀-ͯ]/u;

/** Punctuation that NFKC leaves alone -> what the pipeline reads. */
export const PUNCTUATION = {
  "。": ".", "、": ",",
  "《": "“", "》": "”", "〈": "“", "〉": "”", "「": "“", "」": "”", "『": "‘", "』": "’",
  "【": "[", "】": "]", "〔": "[", "〕": "]",
  "・": " ", "·": " ", "〜": "~",
};

/** A place to list what was left out: `dropped.numbers`, `dropped.words`. */
export const newDropped = () => ({ numbers: [], words: [] });

/**
 * The text between the romanized words: punctuation mapped, numbers and the words `isWord` does
 * not accept left out (listed in `dropped`).
 */
export function otherText(text, dropped, isWord) {
  const mapped = [...text].map((char) => PUNCTUATION[char] ?? char).join("").replace(/([.,;:!?])(?=[“‘[(])/gu, "$1 ");
  return mapped
    .replace(NUMBER, (number) => { dropped.numbers.push(number); return ""; })
    .replace(/[\p{L}\p{M}][\p{L}\p{M}\p{N}'’]*/gu, (word) => {
      if (isWord(word)) return word;
      dropped.words.push(word);
      return "";
    });
}

/** The warnings for what was left out. `kind` is what the words should have been ("pinyin", "romaji"). */
export function droppedWarnings(dropped, kind) {
  const warnings = [];
  if (dropped.numbers.length) warnings.push(`numbers are not read, left out: ${dropped.numbers.join(", ")}`);
  if (dropped.words.length) warnings.push(`not ${kind}, left out: ${dropped.words.join(", ")}`);
  return warnings;
}

/** Builds the text: `push(piece)` adds a word or punctuation with the right space before it; `text()` is the result. */
export function createWriter() {
  let out = "";
  return {
    push(piece) {
      if (!piece) return;
      const first = piece[0];
      const wordLike = WORD_CHAR.test(first) || OPENING.includes(first);
      if (wordLike && out && !/[\s]$/u.test(out) && !OPENING.includes(out.at(-1))) out += " ";
      out += piece;
    },
    text: () => out.replace(/ {2,}/gu, " ").replace(/ ([.,;:!?])/gu, "$1").trim(),
  };
}
