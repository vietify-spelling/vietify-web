// Port of vietify/rules/lookup.py: spell one IPA syllable
// (onset, medial, vowel, offglide, coda) as Vietnamese.

import { INVENTORY } from "./rules.generated.js";
import { comboKey } from "./rules.js";

const NASAL_VOWELS = new Set(INVENTORY.NASAL_VOWELS);

// /ɛ/ + a k-like or ŋ final is spelled ach / anh (VI-001)
const OPEN_E_CODAS = new Set(["k", "ɡ", "ŋ"]);
const OPEN_E_FINALS = { c: "ach", ng: "anh" };

// spelled centering diphthongs change when a final consonant follows
const CENTERING_WITH_FINAL = { ia: "iê", ua: "uô", "ưa": "ươ" };
const CENTERING_NUCLEI = new Set(["iə", "ɪə", "jə", "jiə", "jɪə", "uə", "wiə"]);

export function spellNucleus(rules, medial, rest, long = false) {
  const whole = medial + rest;
  if (long && rules.LONG_NUCLEUS_MAPPING.has(whole)) return rules.LONG_NUCLEUS_MAPPING.get(whole);
  if (rules.NUCLEUS_MAPPING.has(whole)) return rules.NUCLEUS_MAPPING.get(whole);
  if (medial && rules.MEDIAL_MAPPING.has(medial) && rules.NUCLEUS_MAPPING.has(rest)) {
    let glide = rules.MEDIAL_MAPPING.get(medial);
    const vowel = rules.NUCLEUS_MAPPING.get(rest);
    // GEN-017: the glide's letter is not written twice (jɪə: i + ia → ia)
    if (glide && vowel && glide[glide.length - 1] === vowel[0]) glide = glide.slice(0, -1);
    return glide + vowel;
  }
  return null;
}

/** [head, medial, vowel+offglide, coda] after the bare-glide policy. */
export function effectiveSlots(rules, syllable) {
  let head = syllable.onset || "";
  let medial = syllable.medial || "";
  const rest = (syllable.vowel || "") + (syllable.offglide || "");
  const coda = syllable.coda || "";
  if (!head && (medial === "j" || medial === "w")) {
    const withGlide = spellNucleus(rules, medial, rest);
    if (withGlide === null || withGlide === spellNucleus(rules, "", rest)) {
      head = medial;
      medial = "";
    }
  }
  return [head, medial, rest, coda];
}

// A spelled tail is { text, segs }: segs cut `text` into [letters, slots] pieces, the slots
// ("nucleus", "coda", "epen") naming which part of the IPA wrote those letters. The trace uses
// them; the spelling itself is only `text`.
const tail = (text, ...slots) => ({ text, segs: [[text, slots]] });
const plain = (text, segs) => ({ text, segs });

function spellTail(rules, medial, rest, coda, { final = false, long = false } = {}) {
  const nucleus = medial + rest;
  const key = comboKey(nucleus, coda);
  const both = coda ? ["nucleus", "coda"] : ["nucleus"];

  if (final && rules.FINAL_COMBINATION_OVERRIDES.has(key)) return tail(rules.FINAL_COMBINATION_OVERRIDES.get(key), ...both);
  if (rules.COMBINATION_OVERRIDES.has(key)) return tail(rules.COMBINATION_OVERRIDES.get(key), ...both);

  // a glide before a vowel + r (German Jörg): look the pair up without the glide
  if (coda === "r" && rules.MEDIAL_MAPPING.has(medial)) {
    const inner = comboKey(rest, coda);
    const table = final && rules.FINAL_COMBINATION_OVERRIDES.has(inner)
      ? rules.FINAL_COMBINATION_OVERRIDES
      : rules.COMBINATION_OVERRIDES;
    if (table.has(inner)) return tail(rules.MEDIAL_MAPPING.get(medial) + table.get(inner), ...both);
  }

  if (!coda) {
    if (!nucleus) return null;
    const spelled = spellNucleus(rules, medial, rest, long);
    return spelled === null ? null : tail(spelled, "nucleus");
  }

  // a nasal vowel, alone or after a glide (French brillante)
  if ((NASAL_VOWELS.has(nucleus) || (medial && NASAL_VOWELS.has(rest))) && rules.NUCLEUS_MAPPING.has(rest)) {
    const spelled = NASAL_VOWELS.has(nucleus)
      ? rules.NUCLEUS_MAPPING.get(nucleus)
      : spellNucleus(rules, medial, rest);
    if (spelled !== null && spelled !== undefined) {
      if (rules.NASAL_CODA_ABSORBED.includes(coda)) return tail(spelled, "nucleus", "coda");
      if (rules.NASAL_CODA_ONSETS.has(coda)) {
        const letters = rules.NASAL_CODA_ONSETS.get(coda);
        return plain(spelled + "-" + letters + "ơ", [
          [spelled, ["nucleus"]], ["-", []], [letters, ["coda"]], ["ơ", ["epen", "coda"]],
        ]);
      }
    }
  }

  if (!rules.ENDING_CONSONANT_MAPPING.has(coda)) return null;
  const ending = rules.ENDING_CONSONANT_MAPPING.get(coda);

  // VI-001: Hanoi ach anh are underlyingly /ɛk/ /ɛŋ/
  if (nucleus === "ɛ" && OPEN_E_CODAS.has(coda) && Object.hasOwn(OPEN_E_FINALS, ending)) {
    return tail(OPEN_E_FINALS[ending], "nucleus", "coda");
  }

  const join = (head, headSlot) => plain(head + ending, [[head, [headSlot]], [ending, ["coda"]]]);
  if (rules.NUCLEUS_FAMILIES.has(nucleus)) return join(rules.NUCLEUS_FAMILIES.get(nucleus), "nucleus");

  let base = spellNucleus(rules, medial, rest, long);
  if (base === null) return null;
  // VI-001: ia / ua / ưa end a syllable; before a final they are iê / uô / ươ
  if (ending && Object.hasOwn(CENTERING_WITH_FINAL, base) && CENTERING_NUCLEI.has(medial + rest)) {
    base = CENTERING_WITH_FINAL[base];
  }
  return join(base, "nucleus");
}

// a syllable-initial glide `i` before another vowel is written `y` (ya, yô, yê)
function initialGlideI(text) {
  if (text.length > 1 && text[0] === "i" && "aăâeêoôơuưy".includes(text[1])) return "y" + text.slice(1);
  return text;
}

/**
 * [head, vie, isNull, segs] for one syllable; segs cut `vie` into [letters, slots] pieces
 * (slots: "onset", "nucleus", "coda", "epen") for the trace.
 */
export function spell(rules, syllable, { final = false } = {}) {
  const [head, medial, rest, coda] = effectiveSlots(rules, syllable);
  // the head letter is the onset's, or the glide's (a nucleus) when the syllable had no onset
  const headSlot = syllable.onset ? "onset" : "nucleus";
  if (!head && !medial && !coda && rules.BARE_NUCLEUS_MAPPING.has(rest)) {
    const bare = rules.BARE_NUCLEUS_MAPPING.get(rest);
    return [head, bare, false, [[bare, ["nucleus"]]]];
  }
  let spelled = spellTail(rules, medial, rest, coda, { final, long: Boolean(syllable.long) });
  if (!head && medial === "j" && spelled) {
    const changed = initialGlideI(spelled.text);
    if (changed !== spelled.text) {
      // one letter replaced by one letter: the cuts stay where they were
      let at = 0;
      const segs = spelled.segs.map(([text, slots]) => {
        const cut = changed.slice(at, at + text.length);
        at += text.length;
        return [cut, slots];
      });
      spelled = { text: changed, segs };
    }
  }
  const letters = rules.LETTER_MAPPING.get(head) ?? "";
  const segs = [];
  if (letters) segs.push([letters, [headSlot]]);
  if (spelled !== null) segs.push(...spelled.segs);
  else segs.push([rules.NULL_MAPPING, ["epen", headSlot]]);
  const vie = letters + (spelled !== null ? spelled.text : rules.NULL_MAPPING);
  return [head, vie, spelled === null, segs];
}
