// Port of vietify/hangulParser.py, hangul_rules.py and hangul_slots.py (KO-xxx).

import { HANGUL } from "./rules.generated.js";

const { INITIALS, VOWELS, FINALS } = HANGUL;
const FINAL_LIST = FINALS; // index 0 is "no final"

export const WORD = /[가-힣]+/gu;

/** One Hangul syllable block -> {onset, vowel, coda}. */
export function decompose(char) {
  const code = char.codePointAt(0) - 0xac00;
  if (!(code >= 0 && code < 11172)) throw new Error(`not a Hangul syllable: ${JSON.stringify(char)}`);
  const initial = Math.floor(code / (21 * 28));
  const rest = code % (21 * 28);
  const vowel = Math.floor(rest / 28);
  const final = rest % 28;
  return { onset: INITIALS[initial], vowel: VOWELS[vowel], coda: [...FINAL_LIST[final]] };
}

/** A run of Hangul blocks -> syllables. */
export const parseWord = (word) => [...word].map(decompose);

// ---- the pronunciation rules (hangul_rules.py) ------------------------------

const TENSE = { "ㄱ": "ㄲ", "ㄷ": "ㄸ", "ㅂ": "ㅃ", "ㅅ": "ㅆ", "ㅈ": "ㅉ" };
const NASAL = { "ㄱ": "ㅇ", "ㄷ": "ㄴ", "ㅂ": "ㅁ" };
const VELAR = "ㄱㄲㅋ", CORONAL = "ㄷㅅㅆㅈㅊㅌ", LABIAL = "ㅂㅍ";
const ASPIRATED = { "ㄱ": "ㅋ", "ㄷ": "ㅌ", "ㅂ": "ㅍ", "ㅈ": "ㅊ" };
const ASPIRATE_OF = {
  ...Object.fromEntries([...VELAR].map((c) => [c, "ㅋ"])),
  ...Object.fromEntries([..."ㄷㅅㅆㅌ"].map((c) => [c, "ㅌ"])),
  "ㅈ": "ㅊ", "ㅊ": "ㅊ",
  ...Object.fromEntries([...LABIAL].map((c) => [c, "ㅍ"])),
};

const has = (set, c) => c !== undefined && c !== null && c !== "" && set.includes(c);

export function reduceFinal(coda, nextOnset = null) {
  if (!coda.length) return [];
  if (coda.length === 2) {
    const [first, second] = coda;
    let kept;
    if (first === "ㄹ" && second === "ㄱ") kept = nextOnset === "ㄱ" ? "ㄹ" : "ㄱ";
    else if (first === "ㄹ" && second === "ㅁ") kept = "ㅁ";
    else if (first === "ㄹ" && second === "ㅍ") kept = "ㅂ";
    else if (first === "ㄹ") kept = "ㄹ";
    else kept = first;
    coda = [kept];
  }
  const final = coda[0];
  if (has(VELAR, final)) return ["ㄱ"];
  if (has(CORONAL, final)) return ["ㄷ"];
  if (has(LABIAL, final)) return ["ㅂ"];
  if (final === "ㅎ") return [];
  return [final];
}

function link(left, right, tense = true) {
  let coda = [...left.coda];
  if (!coda.length) return;
  let onset = right.onset;

  if (onset === "ㅇ") { // 1. liaison
    if (coda.length === 1 && coda[0] === "ㅇ") return;
    let moved = null;
    if (coda[coda.length - 1] === "ㅎ") coda = coda.slice(0, -1);
    else if (coda.length === 2) { moved = coda[1]; coda = coda.slice(0, 1); }
    else { moved = coda[0]; coda = []; }
    if (moved !== null) {
      if ((moved === "ㄷ" || moved === "ㅌ") && right.vowel === "ㅣ") moved = moved === "ㄷ" ? "ㅈ" : "ㅊ";
      right.onset = moved;
    }
    left.coda = coda;
    return;
  }

  if (onset === "ㅎ") { // 2. an obstruent + ㅎ
    const last = coda[coda.length - 1];
    if (Object.hasOwn(ASPIRATE_OF, last)) {
      let aspirated = ASPIRATE_OF[last];
      if (right.vowel === "ㅣ" && (last === "ㄷ" || last === "ㅌ")) aspirated = "ㅊ";
      right.onset = aspirated;
      left.coda = coda.slice(0, -1);
      return;
    }
  }

  if (coda[coda.length - 1] === "ㅎ") { // 2. ㅎ + a consonant
    coda = coda.slice(0, -1);
    if (Object.hasOwn(ASPIRATED, onset)) right.onset = ASPIRATED[onset];
    else if (onset === "ㅅ") right.onset = "ㅆ";
    else if (!coda.length && "ㄴㅁㄹ".includes(onset)) coda = ["ㄷ"];
    else if (!coda.length) coda = ["ㄷ"];
    left.coda = coda;
    if (!coda.length) return;
  }

  coda = reduceFinal(coda, onset); // 3. one final
  if (!coda.length) { left.coda = coda; return; }
  let final = coda[0];

  if (onset === "ㄹ") { // 4. ㄹ
    if (final === "ㄴ" || final === "ㄹ") final = "ㄹ";
    else { right.onset = onset = "ㄴ"; }
  } else if (onset === "ㄴ" && final === "ㄹ") {
    right.onset = onset = "ㄹ";
  }

  if (Object.hasOwn(NASAL, final) && "ㄴㅁ".includes(onset)) final = NASAL[final]; // 5. nasalization
  else if (tense && Object.hasOwn(NASAL, final) && Object.hasOwn(TENSE, onset)) right.onset = TENSE[onset]; // 6. tensing
  left.coda = [final];
}

/** The syllables of one word as they are said (modifies and returns them). */
export function applyRules(syllables, boundaries = new Set()) {
  for (let index = 1; index < syllables.length; index++) {
    link(syllables[index - 1], syllables[index], !boundaries.has(index));
  }
  const last = syllables[syllables.length - 1];
  last.coda = reduceFinal(last.coda);
  return syllables;
}

// ---- slots (hangul_slots.py) -------------------------------------------------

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
    if (syllable.vowel === "ㅢ" && onset !== null) { vowel = "i"; offglide = null; }
    const coda = syllable.coda.length ? HANGUL.CODAS[syllable.coda[0]] : null;
    slots.push({ stress: null, onset, medial, vowel, offglide, coda, long: false });
  });
  return slots;
}
