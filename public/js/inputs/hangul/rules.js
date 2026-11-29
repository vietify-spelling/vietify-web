// Port of vietify/inputs/hangul/rules.py: the standard Korean pronunciation rules, applied to the
// jamo (KO-110): liaison, ㅎ, final neutralization, ㄹ, nasalization, tensing.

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
  let onset = right.onset; // read once, as the Python does: later rules see the original

  if (onset === "ㅇ") { // 1. liaison
    if (coda.length === 1 && coda[0] === "ㅇ") return;
    let moved = null;
    if (coda[coda.length - 1] === "ㅎ") {
      coda = coda.slice(0, -1); // ㅎ is silent: 좋아 [조아]
      if (coda.length) { moved = coda[0]; coda = []; } // ㄶ ㅀ: the ㄴ ㄹ moves, 많이 [마니]
    } else if (coda.length === 2) {
      moved = coda[1];
      coda = coda.slice(0, 1);
      if (moved === "ㅅ") moved = "ㅆ"; // ㄳ ㅄ ㄽ: 값이 [갑씨] (KO-106)
    } else { moved = coda[0]; coda = []; }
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
    coda = coda.slice(0, -1); // (ㄶ ㅀ keep ㄴ ㄹ)
    if (Object.hasOwn(ASPIRATED, onset)) right.onset = ASPIRATED[onset];
    else if (onset === "ㅅ") right.onset = "ㅆ";
    else if (!coda.length) coda = ["ㄷ"]; // 놓는 [논는]: ㅎ is ㄷ, then nasal
    left.coda = coda;
    if (!coda.length) return;
  }

  const cluster = coda;
  coda = reduceFinal(coda, onset); // 3. one final
  if (!coda.length) { left.coda = coda; return; }
  let final = coda[0];

  if (onset === "ㄹ") { // 4. ㄹ
    if (final === "ㄴ" || final === "ㄹ") final = "ㄹ";
    else { right.onset = onset = "ㄴ"; }
  } else if (onset === "ㄴ" && final === "ㄹ") {
    right.onset = onset = "ㄹ";
  }

  // 읽고 [일꼬], ㄾ + ㄷ [lt͈] (KO-106)
  if (cluster.length === 2 && cluster[0] === "ㄹ" && (cluster[1] === "ㄱ" || cluster[1] === "ㅌ")
    && onset === (cluster[1] === "ㄱ" ? "ㄱ" : "ㄷ")) {
    right.onset = TENSE[onset];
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
