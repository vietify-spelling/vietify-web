// Sentence-by-sentence comparison: original / IPA / close / native for each sentence.

import { splitSentences } from "./sentences.js";
import { alignSentence } from "./align.js";

/**
 * Returns one entry per sentence: { original, src, ipa, close, native, aligned }
 * where each line is a list of {text, group}. A sentence that fails to convert
 * carries `error` instead. With `trace` each row also has the trace and the word offsets (see alignSentence).
 */
export function interleaveRows(text, language, engine, options = {}, { trace = false } = {}) {
  return splitSentences(text, language).map((original) => {
    try {
      return { original, ...alignSentence(original, language, engine, options, { trace }) };
    } catch (error) {
      return { original, error: error.message };
    }
  });
}
