// Port of vietify/inputs/hangul/slots.py: spoken Hangul syllable -> IPA slots (GEN-012, KO-xxx).

import { HANGUL } from "../../rules/generated.js";

/** IPA slots of the spoken syllables of one word or phrase. */
export function hangulToSlots(syllables, boundaries = new Set()) {
  const slots = [];
  syllables.forEach((syllable, index) => {
    const onsetJamo = syllable.onset;
    const previous = index ? syllables[index - 1] : null;
    const voiced = previous !== null && (
      (!previous.coda.length && !boundaries.has(index))
      || (previous.coda.length && HANGUL.SONORANT_CODAS.includes(previous.coda[0]))
    );
    let onset;
    if (onsetJamo === "ㅇ") onset = null;
    else if (Object.hasOwn(HANGUL.PLAIN_VOICED, onsetJamo)) {
      onset = (voiced ? HANGUL.PLAIN_VOICED : HANGUL.PLAIN_VOICELESS)[onsetJamo];
    } else if (onsetJamo === "ㄹ") {
      // the geminate ㄹㄹ is [ll]; elsewhere between vowels the flap
      onset = previous && previous.coda.length === 1 && previous.coda[0] === "ㄹ" ? "l" : "ɾ";
    } else onset = HANGUL.OTHER_ONSETS[onsetJamo];

    let [medial, vowel, offglide] = HANGUL.VOWEL_SLOTS[syllable.vowel];
    if ("ㅅㅆ".includes(onsetJamo) && HANGUL.PALATALIZING_VOWELS.includes(syllable.vowel)) {
      onset = onsetJamo === "ㅆ" ? "ɕ͈" : "ɕ";
      medial = null;
    }
    if (syllable.vowel === "ㅢ" && (onset !== null || (index > 0 && !boundaries.has(index)))) {
      vowel = "i"; // 희 [hi]; 주의 [주이] (not the first syllable of a word, KO-105)
      offglide = null;
    }
    const coda = syllable.coda.length ? HANGUL.CODAS[syllable.coda[0]] : null;
    slots.push({ stress: null, onset, medial, vowel, offglide, coda, long: false });
  });
  return slots;
}
