// Port of vietify/spelling.py: Quốc Ngữ spelling rules (VI-001), applied to a
// syllable after the sound-by-sound conversion.

// The "gi" that comes from ʒ and dʒ is the letter gi, not g + i.
const GI_ONSETS = new Set(["ʒ", "dʒ", "ʐ", "ʑ", "dʑ"]);
const E_CIRCUMFLEX = new Set([..."êềếểễệ"]);

// the letter without its diacritic (ê → e)
const base = (char) => char.normalize("NFD")[0];

export function kCQu(consonant, vowel) {
  if (!vowel) return consonant + vowel;
  const first = base(vowel[0]);
  const second = vowel.length > 1 ? base(vowel[1]) : "";

  if ((consonant === "k" || consonant === "c") && vowel.length > 1) {
    if (first === "o" && (second === "a" || second === "e")) return "qu" + vowel.slice(1);
    if (first === "u" && ["a", "e", "ê", "i", "o", "u", "y", "œ", "ø", "ä", "ö", "ü"].includes(second)) {
      return "qu" + vowel.slice(1);
    }
  }
  if (consonant === "k" && ["a", "o", "u", "ä", "ü"].includes(first)) return "c" + vowel;
  if (consonant === "c" && ["e", "ê", "i", "œ", "ø"].includes(first)) return "k" + vowel;
  return consonant + vowel;
}

export function initialK(vie) {
  if (vie.length > 2 && (vie.slice(0, 2) === "kk" || vie.slice(0, 2) === "cc")) {
    const letter = ["e", "i", "y"].includes(base(vie[2])) ? "kk" : "cc";
    return letter + vie.slice(2);
  }
  if (vie.length < 2 || (vie[0] !== "k" && vie[0] !== "c")) return vie;
  const spelled = kCQu(vie[0], vie.slice(1));
  return spelled === "qui" ? "quy" : spelled;
}

const GLIDE_VOWELS = { wi: "uy", wa: "oa", "wâ": "uâ", we: "oe", "wơ": "uơ" };
const GLIDE_PATTERN = new RegExp(Object.keys(GLIDE_VOWELS).join("|"), "gu");

export const glideVowels = (vie) => vie.replace(GLIDE_PATTERN, (m) => GLIDE_VOWELS[m]);

export const initialYe = (vie) => (vie.startsWith("iê") ? "yê" + vie.slice(2) : vie);

const GH_PATTERN = /^(n?g)(?=[eêi])/u;

export function gh(vie, head) {
  if (GI_ONSETS.has(head)) return vie;
  return vie.replace(GH_PATTERN, (m, g) => g + "h");
}

export function gi(vie, head) {
  if (GI_ONSETS.has(head) && vie.startsWith("gii")) return "gi" + vie.slice(3);
  return vie;
}

export function finalNh(vie) {
  if (vie.length < 3 || !vie.endsWith("ng")) return vie;
  if (E_CIRCUMFLEX.has(vie[vie.length - 3])) {
    if (vie.length > 3 && (vie[vie.length - 4] === "i" || vie[vie.length - 4] === "y")) return vie;
    return vie.slice(0, -2) + "nh";
  }
  if (base(vie[vie.length - 3]) === "y" && vie.length > 3 && base(vie[vie.length - 4]) === "u") {
    return vie.slice(0, -2) + "nh"; // uynh: quynh, huynh
  }
  if ([..."iìíỉĩị"].includes(vie[vie.length - 3])) return vie.slice(0, -2) + "nh";
  return vie;
}

export function finalCh(vie) {
  if (vie.length < 2 || !vie.endsWith("c")) return vie;
  if (base(vie[vie.length - 2]) === "y" && vie.length > 2 && base(vie[vie.length - 3]) === "u") {
    return vie.slice(0, -1) + "ch"; // uych: huých
  }
  if (!["e", "ê", "i"].includes(base(vie[vie.length - 2]))) return vie;
  if (E_CIRCUMFLEX.has(vie[vie.length - 2]) && vie.length > 2 && (vie[vie.length - 3] === "i" || vie[vie.length - 3] === "y")) {
    return vie;
  }
  return vie.slice(0, -1) + "ch";
}

export const finalConsonant = (vie) => finalCh(finalNh(vie));
