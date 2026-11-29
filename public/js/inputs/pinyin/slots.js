// Pinyin syllable -> IPA slots (pinyin_slots.py, ZH-001..109) and tone sandhi
// (pinyin_tones.py, ZH-108). The tables come from rules.generated.js.

import { KEY, PINYIN } from "./rules.generated.js";

/** The IPA slots of one parsed pinyin syllable (its tone stays outside). */
export function pinyinToSlots(syllable) {
  const nucleus = syllable.nucleus || "";
  const ending = syllable.ending || "";
  const [medial, vowel, offglide] = PINYIN.WITH_ENDING[nucleus + KEY + ending] ?? PINYIN.NUCLEI[nucleus];
  const initial = syllable.initial || "";
  return {
    stress: null,
    onset: initial ? PINYIN.INITIALS[initial] : null,
    medial: medial || null,
    vowel,
    offglide: offglide || null,
    coda: PINYIN.CODAS[ending] ?? null,
    long: false,
  };
}

/** The same syllables with their tones changed by sandhi (inputs untouched). */
export function applyToneSandhi(syllables) {
  const original = syllables.map((s) => s.tone ?? 5);
  const result = syllables.map((s) => ({ ...s }));
  result.slice(0, -1).forEach((syllable, index) => {
    const tone = original[index];
    const following = original[index + 1];
    const text = syllable.pinyin ?? "";
    if (tone === 3 && following === 3) syllable.tone = 2;
    else if (text === "bu" && tone === 4 && following === 4) syllable.tone = 2;
    else if (text === "yi" && tone === 1) {
      if (following === 4) syllable.tone = 2;
      else if (following === 1 || following === 2 || following === 3) syllable.tone = 4;
    }
  });
  return result;
}
