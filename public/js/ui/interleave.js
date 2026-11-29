// Sentence-by-sentence comparison: original / IPA / close / native for each sentence.

import { splitSentences } from "./sentences.js";
import { alignOriginal, alignSentence } from "./align.js";

/**
 * Returns one entry per sentence: { original, src, ipa, close, native, aligned }
 * where each line is a list of {text, group}. A sentence that fails to convert
 * carries `error` instead. With `trace` each row also has the trace and the word offsets (see alignSentence).
 * `sentences` ([{ original, text, tokens }], from script/): the sentences of a text that was romanized
 * first; `original` is what the user wrote, `text` its romanization, which is what `src` holds and
 * what is converted; the row's `romanized` is that text, and its `origin` is the original as words
 * ({text, group}, `tight`: no space between them) whose groups are those of `src`.
 */
export function interleaveRows(text, language, engine, options = {}, { trace = false, sentences = null } = {}) {
  const pairs = sentences ?? splitSentences(text, language).map((sentence) => ({ original: sentence, text: sentence }));
  return pairs.map(({ original, text: written, tokens }) => {
    const extra = sentences ? { romanized: written } : {};
    try {
      const row = { original, ...extra, ...alignSentence(written, language, engine, options, { trace }) };
      if (sentences) row.origin = alignOriginal(original, tokens ?? [], row.src);
      return row;
    } catch (error) {
      return { original, ...extra, error: error.message };
    }
  });
}
