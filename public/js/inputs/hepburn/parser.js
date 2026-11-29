// Port of vietify/inputs/hepburn/parser.py: one romanized Japanese word -> syllables
// {initial, nucleus, ending, nasal_realization} (JA-xxx).

import { InputError } from "../../core/errors.js";

const VOWELS = new Set([..."aāeēiīoōuū"]);
const DIPHTHONGS = new Set(["ai", "au", "ei", "oi", "ou", "ui"]);
const ONSETS = [
  "ch", "sh", "ts", "kw", "gw",
  "by", "dy", "fy", "gy", "hy", "jy", "ky", "my", "ny", "py", "ry", "sy", "ty", "vy", "zy",
  "b", "d", "f", "g", "h", "j", "k", "m", "n", "p", "r", "s", "t", "v", "w", "y", "z",
];
const GEMINATE = new Set([..."kgsztdpbfhj"]);
const CIRCUMFLEX = { "â": "ā", "ê": "ē", "î": "ī", "ô": "ō", "û": "ū" };
const OH = /oh(?![aeiouāēīōūy'])/gu;
const TRADITIONAL_M = /^m(?=[bmp])/u;
const NOT_HEPBURN = new Set(["w\tu", "y\ti"]);
const DOUBLE_VOWEL = /([aiueo])\1/gu;
const LONG_OF = { a: "ā", i: "ī", u: "ū", e: "ē", o: "ō" };

export class HepburnParseError extends InputError {}

function appendMoraicNasal(syllables) {
  const last = syllables[syllables.length - 1];
  if (last && last.nucleus && !last.ending) {
    last.ending = "n";
    return;
  }
  syllables.push({ initial: null, nucleus: null, ending: "n", nasal_realization: null });
}

/** Lower case, NFC, and the long-vowel spellings other than the macron (JA-105, JA-115). */
export function normalize(text, longStyle = "macron") {
  let word = text.normalize("NFC").toLowerCase().replaceAll("’", "'");
  word = word.replace(/[âêîôû]/gu, (c) => CIRCUMFLEX[c]);
  word = word.replace(OH, "ō");
  if (longStyle === "wapuro") word = word.replace(DOUBLE_VOWEL, (m, v) => LONG_OF[v]);
  return word.replaceAll("ii", "ī");
}

/** One Hepburn word -> {initial, nucleus, ending, nasal_realization} syllables. */
export function parseHepburn(text, longStyle = "macron") {
  const word = normalize(text, longStyle);
  if (!word) throw new HepburnParseError("Hepburn input cannot be empty", { language: "ja" });
  const syllables = [];
  let index = 0;
  while (index < word.length) {
    if ((word[index] === "n" || TRADITIONAL_M.test(word.slice(index))) && (
      index + 1 === word.length || word[index + 1] === "'"
      || !(VOWELS.has(word[index + 1]) || word[index + 1] === "y")
    )) {
      appendMoraicNasal(syllables);
      index += 1;
      if (index < word.length && word[index] === "'") index += 1;
      continue;
    }

    // sokuon: the doubled consonant closes the previous syllable
    const double = (GEMINATE.has(word[index]) && word.startsWith(word[index].repeat(2), index))
      || word.startsWith("tch", index);
    if (double) {
      const last = syllables[syllables.length - 1];
      if (!last || !last.nucleus || last.ending) {
        throw new HepburnParseError(`doubled consonant needs a vowel before it in ${JSON.stringify(word)}`, { language: "ja" });
      }
      last.ending = word[index];
      index += 1;
      continue;
    }

    let onset = ONSETS.find((candidate) => word.startsWith(candidate, index)) ?? "";
    if (onset) index += onset.length;
    else if (VOWELS.has(word[index])) onset = "";
    else throw new HepburnParseError(`invalid Hepburn sequence at position ${index}: ${JSON.stringify(word.slice(index))}`, { language: "ja" });

    if (index >= word.length || !VOWELS.has(word[index])) {
      throw new HepburnParseError(`expected a vowel after ${onset || "word start"} in ${JSON.stringify(word)}`, { language: "ja" });
    }
    if (NOT_HEPBURN.has(`${onset}\t${word[index]}`)) {
      throw new HepburnParseError(`${onset}${word[index]} is not a Hepburn syllable in ${JSON.stringify(word)}`, { language: "ja" });
    }

    let nucleus = word[index];
    if (index + 1 < word.length && DIPHTHONGS.has(nucleus + word[index + 1])) {
      nucleus += word[index + 1];
      index += 1;
    }
    index += 1;
    syllables.push({ initial: onset || null, nucleus, ending: null, nasal_realization: null });
  }
  return syllables;
}
