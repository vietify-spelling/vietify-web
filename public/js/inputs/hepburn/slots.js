// Port of vietify/inputs/hepburn/slots.py: Hepburn syllable -> IPA slots (GEN-012, JA-xxx).

import { HEPBURN, KEY } from "../../rules/generated.js";

const firstVowel = (nucleus) => HEPBURN.LONG[nucleus[0]] ?? nucleus[0];

export function hepburnToSlots(syllable, { kunrei = false } = {}) {
  const initial = syllable.initial || "";
  const nucleus = syllable.nucleus || "";
  const ending = syllable.ending || "";

  let coda = null;
  if (ending === "n") coda = HEPBURN.NASAL[syllable.nasal_realization || "nasalized"];
  else if (ending) coda = HEPBURN.SOKUON[ending];

  if (!nucleus) { // a moraic nasal on its own: the nasal is the syllable
    return { stress: null, onset: coda, medial: null, vowel: null, offglide: null, coda: null, long: false };
  }

  const vowelKey = firstVowel(nucleus);
  let [onset, medial] = initial ? HEPBURN.INITIALS[initial] : [null, null];
  const pair = initial + KEY + vowelKey;
  if (kunrei && Object.hasOwn(HEPBURN.KUNREI, pair)) {
    onset = HEPBURN.KUNREI[pair];
    medial = null;
  } else if (Object.hasOwn(HEPBURN.CONTEXTUAL, pair)) {
    onset = HEPBURN.CONTEXTUAL[pair];
    medial = null;
  }

  let vowel, offglide = null, long = false;
  if (Object.hasOwn(HEPBURN.DIPHTHONGS, nucleus)) {
    [vowel, offglide, long] = HEPBURN.DIPHTHONGS[nucleus];
  } else if (Object.hasOwn(HEPBURN.LONG, nucleus)) {
    vowel = HEPBURN.VOWELS[HEPBURN.LONG[nucleus]];
    long = true;
  } else {
    vowel = HEPBURN.VOWELS[nucleus];
  }

  // wo is the particle を, written o (JA-Q2)
  if (initial === "w" && vowel === "o" && offglide === null) medial = null;

  return { stress: null, onset, medial, vowel, offglide, coda, long };
}
