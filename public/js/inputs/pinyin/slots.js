// Port of vietify/inputs/pinyin/slots.py: pinyin syllable -> IPA slots (ZH-001..109).
// The tables come from rules/generated.js.

import { KEY, PINYIN } from "../../rules/generated.js";

/**
 * Is the erhua r of this syllable written? (`zh.erhua`, ZH-112) `er` itself is always shown; a
 * suffix `r` is shown by `written` and `beijing`; `south` only in the standard words.
 */
export function erhuaShown(syllable, style = "written") {
  if (!syllable.rhotic) return false;
  if (syllable.pinyin === "er") return true;
  if (style === "south") return PINYIN.ERHUA_STANDARD.includes(syllable.word);
  return true;
}

/**
 * The IPA slots of one parsed pinyin syllable. `tone` (5 = neutral) and `rhotic` (is the erhua r
 * written) ride along: they are not sounds the shared rules spell, the decoration writes them.
 * With `erhua: "beijing"` a syllable that takes the suffix loses its final n and offglide i
 * (diǎnr [tjɐɻ], kuàir [kʰwɐɻ], ZH-112).
 */
export function pinyinToSlots(syllable, { erhua = "written" } = {}) {
  const nucleus = syllable.nucleus || "";
  let ending = syllable.ending || "";
  const beijing = erhua === "beijing" && syllable.rhotic && syllable.pinyin !== "er";
  if (beijing && ending === "n") ending = "";
  let [medial, vowel, offglide] = PINYIN.WITH_ENDING[nucleus + KEY + ending] ?? PINYIN.NUCLEI[nucleus];
  const initial = syllable.initial || "";
  if (beijing && offglide === "ɪ") offglide = "";
  return {
    stress: null,
    onset: initial ? PINYIN.INITIALS[initial] : null,
    medial: medial || null,
    vowel,
    offglide: offglide || null,
    coda: PINYIN.CODAS[ending] ?? null,
    long: false,
    tone: syllable.tone ?? 5,
    rhotic: erhuaShown(syllable, erhua),
  };
}
