// Port of vietify/inputs/pinyin/tones.py: Mandarin tone sandhi on a run of pinyin syllables (ZH-108).
//
// Applied to the written (citation) tones of consecutive syllables:
// - 3 + 3  -> 2 + 3 (every non-final third tone before another third tone);
// - 不 bù (4) before a 4th tone -> 2 (bú);
// - 一 yī (1) before a 4th tone -> 2 (yí), before a 1st, 2nd or 3rd tone -> 4 (yì).
// Switch off with the option `zh.sandhi=off`. A syllable marked `fixed` (a yi or bu that is not 一 or 不,
// known when the text came from Chinese characters) is left as it is.

/** The same syllables with their tones changed by sandhi (inputs untouched). */
export function applyToneSandhi(syllables) {
  const original = syllables.map((s) => s.tone ?? 5);
  const result = syllables.map((s) => ({ ...s }));
  result.slice(0, -1).forEach((syllable, index) => {
    const tone = original[index];
    const following = original[index + 1];
    const text = syllable.pinyin ?? "";
    if (tone === 3 && following === 3) syllable.tone = 2;
    else if (syllable.fixed) { /* not 一 / 不: the characters said so (script/chinese.js) */ }
    else if (text === "bu" && tone === 4 && following === 4) syllable.tone = 2;
    else if (text === "yi" && tone === 1) {
      if (following === 4) syllable.tone = 2;
      else if (following === 1 || following === 2 || following === 3) syllable.tone = 4;
    }
  });
  return result;
}
