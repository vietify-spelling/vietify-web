// Port of vietify/inputs/hangul/parser.py: Hangul syllable blocks -> jamo (KO-109, KO-110).
// A block is 0xAC00 + (initial * 21 + vowel) * 28 + final, so it splits by arithmetic.

import { InputError } from "../../core/errors.js";
import { HANGUL } from "../../rules/generated.js";

const { INITIALS, VOWELS, FINALS } = HANGUL;
const FINAL_LIST = FINALS; // index 0 is "no final"

export const WORD = /[가-힣]+/gu;

/** One Hangul syllable block -> {onset, vowel, coda}. */
export function decompose(char) {
  const code = char.codePointAt(0) - 0xac00;
  if (!(code >= 0 && code < 11172)) throw new InputError(`not a Hangul syllable: ${JSON.stringify(char)}`, { language: "ko", token: char });
  const initial = Math.floor(code / (21 * 28));
  const rest = code % (21 * 28);
  const vowel = Math.floor(rest / 28);
  const final = rest % 28;
  return { onset: INITIALS[initial], vowel: VOWELS[vowel], coda: [...FINAL_LIST[final]] };
}

/** A run of Hangul blocks -> syllables. */
export const parseWord = (word) => [...word].map(decompose);
