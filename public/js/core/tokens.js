// Port of vietify/core/tokens.py: split a word from the punctuation around it, in one place.
// Every language path keeps the punctuation at the edges of a word as it is and converts only
// the core: `«mot»,` -> ["«", "mot", "»,"]. A combining mark (U+0300..U+036F) belongs to the word.

const NON_WORD = "[^\\p{L}\\p{N}_\\u0300-\\u036f]";
const EDGES = new RegExp(`^(${NON_WORD}*)(.*?)(${NON_WORD}*)$`, "su");

/** [leading punctuation, core, trailing punctuation]; joined they give the word back. */
export function splitEdges(word) {
  const match = EDGES.exec(word);
  return [match[1], match[2], match[3]];
}

/** The word without the punctuation at its edges. */
export const core = (word) => splitEdges(word)[1];

/** The words of a text, split on whitespace (Python's str.split()). */
export const splitWords = (text) => text.split(/\s+/u).filter(Boolean);
