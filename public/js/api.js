// Port of vietify/main.py: text -> eSpeak IPA -> normalised IPA -> Vietnamese.
//
// `engine` is an Espeak instance (js/espeak.js); it is only touched for the
// languages that eSpeak phonemizes.

import { phonemize } from "./phonemize.js";
import { cleanIpa } from "./core/rules.js";
import { resolveOptions } from "./core/options.js";
import * as french from "./core/french.js";
import {
  convertTonalAstToVie, hangulToIpa, hangulToVie, hepburnToIpa, hepburnToVie, ipaToVie, normalizeMode,
} from "./core/converter.js";
import { parse as parsePinyin } from "./core/pinyinParser.js";
import { applyToneSandhi, pinyinToSlots } from "./core/pinyin.js";
import {
  EPENTHETIC, alignMap, bindSlots, current as currentTrace, partsOf, withTrace, writeSlots,
} from "./core/trace.js";

export const PHONEMIZER_LANGUAGES = new Set(["en-gb", "en-us", "fr", "de", "es-es", "es-419", "ru"]);
export const PHONEMIZED_LANGUAGES = PHONEMIZER_LANGUAGES;
export const LANGUAGES = ["en-gb", "en-us", "fr", "de", "es-es", "es-419", "ru", "ch", "ja", "ko", "ipa"];
export const MODES = ["close", "native", "ipa"];

const NON_WORD = "[^\\p{L}\\p{N}_\\u0300-\\u036f]";
const PUNCTUATION_EDGES = new RegExp(`^(${NON_WORD}*)(.*?)(${NON_WORD}*)$`, "u");
const UNDECODABLE = ["?", "�"];
const FRENCH_TAG = /<fr>(.*?)<\/fr>/gisu;

const splitWords = (text) => text.split(/\s+/u).filter(Boolean);

// ---- <fr> pieces inside English text (EN-118) -----------------------------

function splitFrench(text, language) {
  if (!language.startsWith("en") || !new RegExp(FRENCH_TAG.source, "isu").test(text)) return null;
  const pieces = [];
  text.split(new RegExp(FRENCH_TAG.source, "isu")).forEach((part, index) => {
    if (part.trim()) pieces.push([index % 2 ? "fr" : language, part]);
  });
  return pieces;
}

function joinPieces(pieces, results) {
  let out = "";
  let previous = "";
  pieces.forEach(([, piece], i) => {
    const result = results[i].trim();
    if (out && (/\s$/u.test(previous) || /^\s/u.test(piece))) out += " ";
    out += result;
    previous = piece;
  });
  return out;
}

// ---- phonemize / normalize ---------------------------------------------------

function phonemizeEspeak(engine, text, language) {
  if (!engine) throw new Error("the eSpeak engine is not loaded");
  engine.setLanguage(language);
  // English, German and Russian ask for stress marks: lang_en.prepare uses them
  // to find the aspirated t (EN-114, DE-110) and drops them; Russian shows the
  // stress (RU-108).
  const withStress = language.startsWith("en") || language === "de" || language === "ru";
  return phonemize(engine, text, { withStress });
}

function fixLetterKa(text, pronunciation) {
  const written = splitWords(text);
  const spoken = splitWords(pronunciation);
  if (written.length !== spoken.length) return pronunciation;
  written.forEach((word, index) => {
    if (word.toLowerCase().replace(/^[.,;:!?"'()«»—–]+|[.,;:!?"'()«»—–]+$/gu, "") === "к") {
      spoken[index] = spoken[index].replace(/kˈ?ɑ/u, "k");
    }
  });
  return spoken.join(" ");
}

function textToPronunciation(text, language, engine, warnings) {
  if (["ch", "ja", "ko", "ipa"].includes(language)) return text;
  const { ipa, languageSwitchLines } = phonemizeEspeak(engine, text, language);
  if (languageSwitchLines.length) {
    warnings.push(`${languageSwitchLines.length} chunk(s) contain eSpeak language switches "(xx)"`);
  }
  return language === "ru" ? fixLetterKa(text, ipa) : ipa;
}

function displayIpa(pronunciation, language, options) {
  if (language === "ko") return hangulToIpa(pronunciation, options);
  if (language === "ja") return hepburnToIpa(pronunciation, options); // GEN-020
  if (language === "ch") return pinyinToIpa(pronunciation); // GEN-020
  if (language.startsWith("en") || language === "de") return pronunciation.replaceAll("ˈ", "").replaceAll("ˌ", "");
  return pronunciation;
}

/** eSpeak quirks -> canonical IPA the grammar understands (main.normalize_phonemized_ipa). */
export function normalizePhonemizedIpa(ipa, language, { preserveNasalization = false } = {}) {
  return cleanIpa(ipa, language, { preserveNasalization });
}

function normalizePronunciation(pronunciation, language, options) {
  options = resolveOptions(options);
  if (language === "fr") return french.normalize(pronunciation, options, normalizePhonemizedIpa);
  if (!["ch", "ja", "ko"].includes(language)) return normalizePhonemizedIpa(pronunciation, language);
  return pronunciation;
}

/** French liaisons: Map word index -> [word said alone, liaison consonant] (FR-112). */
function liaisonPlan(text, normalized, language, engine, warnings) {
  if (language !== "fr") return new Map();
  const tokens = splitWords(text);
  const contextWords = splitWords(normalized);
  if (tokens.length !== contextWords.length || tokens.length < 2) return new Map();

  const cores = tokens.map(french.core);
  const wanted = cores.map((word, index) => (word ? index : -1)).filter((index) => index >= 0);
  const spoken = [];
  try {
    for (const index of wanted) spoken.push(phonemizeEspeak(engine, cores[index], language).ipa);
  } catch (error) {
    warnings.push(`liaison detection skipped: ${error.message}`);
    return new Map();
  }
  const alone = new Array(tokens.length).fill(null);
  wanted.forEach((index, i) => {
    alone[index] = french.core(normalizePronunciation(spoken[i], language));
  });
  return french.planLiaisons(contextWords, alone);
}

// ---- convert -------------------------------------------------------------------

function convertWord(word, language, mode, warnings, offset = 0) {
  const match = PUNCTUATION_EDGES.exec(word);
  if (!match || !match[2]) return word.replaceAll("ː", "");

  const [, leading, , trailing] = match;
  let pronunciation = match[2];
  const trace = currentTrace();
  if (trace) {
    trace.base = offset + leading.length;
    trace.lang = language;
  }

  if (pronunciation.includes("(") || pronunciation.includes(")")) {
    warnings.push(`language-switch markers in "${word}" (non-pure input); left unconverted`);
    return word.replaceAll("ː", "");
  }
  if (UNDECODABLE.some((c) => pronunciation.includes(c))) {
    warnings.push(`eSpeak output contains undecodable characters in "${word}"; ignored them`);
    pronunciation = [...pronunciation].filter((c) => !UNDECODABLE.includes(c)).join("");
    if (!pronunciation) return leading + trailing;
  }

  // Russian shows the stressed syllable in capitals (RU-108)
  const wordOptions = { language };
  if (language === "ru") wordOptions.uppercaseStress = true;
  const results = ipaToVie(pronunciation, wordOptions, mode);
  if (!results.length) throw new Error(`could not convert IPA text: ${JSON.stringify(pronunciation)}`);
  return leading + results.map((r) => r.vie).join("-") + trailing;
}

function convertFrenchToken(token, mode, options, english, warnings) {
  if (!token.includes("(en)") && !token.includes("(fr)") && !english) {
    return [convertWord(token, "fr", mode, warnings), english];
  }
  if (options["fr.english"] === "keep") {
    warnings.push(`language-switch markers in "${token}"; left unconverted`);
    if (token.includes("(en)") || token.includes("(fr)")) english = token.lastIndexOf("(en)") > token.lastIndexOf("(fr)");
    return [token.replaceAll("ː", ""), english];
  }
  const pieces = [];
  let offset = 0;
  for (const part of token.split(french.MARKER)) {
    if (part === "(en)") english = true;
    else if (part === "(fr)") english = false;
    else if (part) pieces.push(convertWord(part, english ? "en-us" : "fr", mode, warnings, offset));
    offset += part.length;
  }
  return [pieces.filter(Boolean).join("-"), english];
}

/** The IPA of pinyin text (GEN-020): each word as the IPA of its slots, tones not shown. */
function pinyinToIpa(text) {
  let out = "";
  splitWords(text).forEach((word, index) => {
    const match = PUNCTUATION_EDGES.exec(word);
    const [lead, core, trail] = match ? [match[1], match[2], match[3]] : ["", word, ""];
    const syllables = core ? parsePinyin(core) : [];
    if (index) out += " ";
    out += lead;
    out += writeSlots(syllables.map((s) => pinyinToSlots(s)), {
      rhotic: syllables.map((s) => Boolean(s.rhotic)), base: out.length, key: String(index),
    });
    out += trail;
  });
  return out;
}

/** Pinyin text -> spelling. Tone sandhi runs over a stretch of words without punctuation (ZH-108). */
function convertChinese(text, mode, options) {
  const tokens = splitWords(text).map((word) => {
    const match = PUNCTUATION_EDGES.exec(word);
    const [lead, core, trail] = match ? [match[1], match[2], match[3]] : ["", word, ""];
    return { lead, core, trail, syllables: core ? parsePinyin(core) : [] };
  });

  if (options["zh.sandhi"] !== "off") {
    let run = [];
    const runs = [];
    for (const { lead, core, trail, syllables } of tokens) {
      if (lead || !core) {
        if (run.length) runs.push(run);
        run = [];
      }
      run.push(...syllables);
      if (trail) {
        runs.push(run);
        run = [];
      }
    }
    if (run.length) runs.push(run);
    for (const r of runs) {
      const changed = applyToneSandhi(r);
      r.forEach((syllable, i) => { syllable.tone = changed[i].tone; });
    }
  }
  return tokens
    .map(({ lead, trail, syllables }, index) => {
      if (syllables.length && currentTrace()) {
        const bound = bindSlots(syllables.map((s) => pinyinToSlots(s)), String(index));
        syllables.forEach((s, i) => { s.slots = bound[i]; });
      }
      return lead + (syllables.length ? convertTonalAstToVie(syllables, { language: "ch" }, mode) : "") + trail;
    })
    .join(" ");
}

const RU_VOWELS = new Set([..."aɑæeɛiɪoɔɵuʊʉyɨʌəɐ"]);
const RU_VOICED = { k: "ɡ", s: "z", f: "v", p: "b", t: "d" };
const RU_VOICELESS = Object.fromEntries(Object.entries(RU_VOICED).map(([k, v]) => [v, k]));
const RU_TRIGGER_VOICED = new Set([..."bdɡzʒʐʑ"]);
const RU_TRIGGER_VOICELESS = new Set([..."ptkfsʃʂɕx"]);

/** Voice or devoice a one-consonant preposition by the sound after it (RU-112). */
function assimilateProclitic(consonant, nextWord) {
  const first = nextWord.replace(/^[ˈˌ]+/u, "").slice(0, 1);
  if (RU_TRIGGER_VOICED.has(first)) return RU_VOICED[consonant] ?? consonant;
  if (RU_TRIGGER_VOICELESS.has(first)) return RU_VOICELESS[consonant] ?? consonant;
  return consonant;
}

/** Russian one-consonant words (в, с, к, ...) are said with the next word (RU-112). */
function attachProclitics(words, sources = null) {
  const out = [];
  const from = [];
  let carry = null;
  let carryFrom = [];
  words.forEach((original, index) => {
    let word = original;
    const [, lead, core, trail] = PUNCTUATION_EDGES.exec(word);
    if (carry !== null && lead) {
      out.push(carry);
      from.push(carryFrom);
      carry = null;
    }
    let mine = [index];
    if (carry !== null) {
      word = assimilateProclitic(carry, core) + word;
      mine = [...carryFrom, index];
      carry = null;
    }
    if (core && ![...core].some((c) => RU_VOWELS.has(c)) && !trail) {
      carry = word;
      carryFrom = mine;
      return;
    }
    out.push(word);
    from.push(mine);
  });
  if (carry !== null) {
    out.push(carry);
    from.push(carryFrom);
  }
  if (sources) sources.push(...from);
  return out;
}

function convertPronunciation(pronunciation, language, mode, options, liaisons, warnings) {
  options = resolveOptions(options);
  if (language === "ja") return hepburnToVie(pronunciation, options, mode).vie;
  if (language === "ko") return hangulToVie(pronunciation, options, mode).vie;
  if (language === "ch") return convertChinese(pronunciation, mode, options);

  let words = splitWords(pronunciation);
  const arrowAfter = new Set();
  const trace = currentTrace();
  const sources = []; // trace: the IPA words (indexes) each processed word comes from
  const moved = new Map(); // trace: processed word -> liaison consonant moved to its start

  if (language === "ru") words = attachProclitics(words, trace ? sources : null);
  if (trace) {
    if (language !== "ru") words.forEach((_, i) => sources.push([i]));
    trace.sources = sources;
    trace.moved = moved;
  }

  if (language === "fr" && liaisons && liaisons.size && words.length) {
    for (const [index, [alone, consonant]] of liaisons) {
      if (index + 1 >= words.length) continue;
      if (options["fr.liaison"] === "arrow") {
        arrowAfter.add(index);
        continue;
      }
      // move: say the word alone, the consonant opens the next word
      let [, lead, , trail] = PUNCTUATION_EDGES.exec(words[index]);
      words[index] = lead + alone + trail;
      let ipa;
      [, lead, ipa, trail] = PUNCTUATION_EDGES.exec(words[index + 1]);
      words[index + 1] = lead + consonant + ipa + trail;
      moved.set(index + 1, consonant);
    }
  }
  if (trace) trace.words = words;

  const converted = [];
  let english = false;
  words.forEach((word, k) => {
    if (trace) trace.word = k;
    let vie;
    if (language === "fr") [vie, english] = convertFrenchToken(word, mode, options, english, warnings);
    else vie = convertWord(word, language, mode, warnings);
    converted.push(vie);
  });
  for (const index of arrowAfter) {
    if (index + 1 < converted.length && converted[index] && converted[index + 1]) converted[index] += " →";
  }
  return converted.join(" ");
}

// ---- public API ------------------------------------------------------------------

/** Convert one text. mode: "close" | "native" | "ipa" (weak/strong still accepted). Returns { output, warnings }. */
export function textToVietify(text, language, mode, engine, options = {}) {
  const warnings = [];
  const pieces = splitFrench(text, language);
  if (pieces) {
    const parts = pieces.map(([lang, piece]) => textToVietify(piece, lang, mode, engine, options));
    parts.forEach((p) => warnings.push(...p.warnings));
    return { output: joinPieces(pieces, parts.map((p) => p.output)), warnings };
  }
  options = resolveOptions(options);
  const pronunciation = textToPronunciation(text, language, engine, warnings);
  if (mode === "ipa") return { output: displayIpa(pronunciation, language, options), warnings };

  mode = normalizeMode(mode);
  const normalized = normalizePronunciation(pronunciation, language, options);
  const liaisons = liaisonPlan(text, normalized, language, engine, warnings);
  return { output: convertPronunciation(normalized, language, mode, options, liaisons, warnings), warnings };
}

/** IPA, native and close for one text, phonemizing once: { ipa, native, close, warnings }. */
export function textToVietifyAll(text, language, engine, options = {}) {
  const warnings = [];
  const pieces = splitFrench(text, language);
  if (pieces) {
    const parts = pieces.map(([lang, piece]) => textToVietifyAll(piece, lang, engine, options));
    parts.forEach((p) => warnings.push(...p.warnings));
    const joined = Object.fromEntries(
      ["ipa", "native", "close"].map((column) => [column, joinPieces(pieces, parts.map((p) => p[column]))]),
    );
    return { ...joined, warnings };
  }
  options = resolveOptions(options);
  const pronunciation = textToPronunciation(text, language, engine, warnings);
  const normalized = normalizePronunciation(pronunciation, language, options);
  const liaisons = liaisonPlan(text, normalized, language, engine, warnings);
  return {
    ipa: displayIpa(pronunciation, language, options),
    native: convertPronunciation(normalized, language, "native", options, liaisons, warnings),
    close: convertPronunciation(normalized, language, "close", options, liaisons, warnings),
    warnings,
  };
}

// ---- trace: which part of the IPA wrote which letters ---------------------------------------

/** Global offsets (in the shown IPA) of every character of each processed word. */
function wordOffsets(trace, shown, normalizedCount) {
  const shownWords = [...shown.matchAll(/\S+/gu)];
  if (shownWords.length !== normalizedCount) return null;
  const offsets = trace.words.map((word, k) => {
    const sources = trace.sources[k] ?? [];
    if (!sources.length) return [];
    // the shown text this word came from, with the real offset of each of its characters
    let joined = "";
    const globalOf = [];
    sources.forEach((index, n) => {
      if (n) { globalOf.push(shownWords[index].index - 1); joined += " "; }
      for (let c = 0; c < shownWords[index][0].length; c++) globalOf.push(shownWords[index].index + c);
      joined += shownWords[index][0];
    });
    const map = alignMap(word, joined);
    const result = Array.from(map, (i) => (i < 0 ? -1 : globalOf[i]));
    // a liaison consonant moved onto this word is written at the end of the word before
    const consonant = trace.moved.get(k);
    if (consonant) {
      const leading = PUNCTUATION_EDGES.exec(word)[1].length;
      const before = shownWords[(trace.sources[k - 1] ?? []).at(-1)];
      const at = before ? before[0].lastIndexOf(consonant) : -1;
      if (at >= 0) for (let c = 0; c < consonant.length; c++) result[leading + c] = before.index + at + c;
    }
    return result;
  });
  return offsets;
}

/** The pieces of one run as units of the shown IPA: id -> key, plus the units themselves. */
function resolvePieces(trace, offsets, shown) {
  const keys = new Map();
  const units = new Map();
  trace.pieces.forEach((piece, id) => {
    let a;
    let b;
    if (piece.abs) [a, b] = [piece.a, piece.b];
    else {
      const map = offsets?.[piece.word];
      if (!map || map[piece.a] === undefined || map[piece.b - 1] === undefined) return;
      [a, b] = [map[piece.a], map[piece.b - 1] + 1];
      if (map[piece.a] < 0 || map[piece.b - 1] < 0) return;
    }
    while (b < shown.length && /\p{Mn}/u.test(shown[b])) b++; // a tilde or other mark belongs to its sound
    const key = `${a}-${b}`;
    keys.set(id, key);
    if (!units.has(key)) units.set(key, { key, a, b, kind: piece.kind, norm: piece.norm, slot: piece.slot, lang: piece.lang });
  });
  return { keys, units };
}

/** A column of the trace: the text and its parts, each with the unit keys it comes from. */
function columnOf(text, trace, keys) {
  const parts = partsOf(text, trace.fragments).map(({ t, tags }) => {
    const ids = tags ?? [];
    return {
      t,
      keys: [...new Set(ids.filter((id) => id >= 0 && keys.has(id)).map((id) => keys.get(id)))],
      epen: ids.includes(EPENTHETIC),
    };
  });
  return { text, parts };
}

/**
 * Like textToVietifyAll, with the trace of the spelling: { ipa: {text, units}, close, native,
 * warnings }. A column is { text, parts: [{ t, keys, epen }] }; `keys` name units of the IPA
 * line (`units`: { key, a, b, kind, norm, slot, lang }, a and b offsets in the IPA text).
 */
export function textToVietifyTrace(text, language, engine, options = {}) {
  const warnings = [];
  const pieces = splitFrench(text, language);
  if (pieces) {
    const parts = pieces.map(([lang, piece]) => textToVietifyTrace(piece, lang, engine, options));
    parts.forEach((p) => warnings.push(...p.warnings));
    return { ...joinTraces(pieces, parts), warnings };
  }
  options = resolveOptions(options);
  const pronunciation = textToPronunciation(text, language, engine, warnings);
  const normalized = normalizePronunciation(pronunciation, language, options);
  const liaisons = liaisonPlan(text, normalized, language, engine, warnings);

  const written = ["ch", "ja", "ko"].includes(language);
  let shown;
  let seed = {};
  if (written) {
    const run = withTrace(() => displayIpa(pronunciation, language, options), { lang: language });
    shown = run.value;
    seed = { pieces: run.trace.pieces, pieceByKey: run.trace.pieceByKey };
  } else {
    shown = displayIpa(pronunciation, language, options);
  }

  const units = new Map();
  const columns = {};
  for (const mode of ["native", "close"]) {
    const run = withTrace(
      () => convertPronunciation(normalized, language, mode, options, liaisons, warnings),
      { ...seed, lang: language },
    );
    const offsets = written ? null : wordOffsets(run.trace, shown, splitWords(normalized).length);
    const resolved = resolvePieces(run.trace, offsets, shown);
    for (const [key, unit] of resolved.units) if (!units.has(key)) units.set(key, unit);
    columns[mode] = columnOf(run.value, run.trace, resolved.keys);
  }
  return {
    ipa: { text: shown, units: [...units.values()].sort((x, y) => x.a - y.a) },
    close: columns.close,
    native: columns.native,
    warnings,
  };
}

const WHITESPACE_START = /^\s+/u;
const WHITESPACE_END = /\s+$/u;

/** The parts of a column without the whitespace at either end (like String.trim). */
function trimParts(parts) {
  const out = parts.map((part) => ({ ...part }));
  while (out.length) {
    out[0].t = out[0].t.replace(WHITESPACE_START, "");
    if (out[0].t) break;
    out.shift();
  }
  while (out.length) {
    const last = out[out.length - 1];
    last.t = last.t.replace(WHITESPACE_END, "");
    if (last.t) break;
    out.pop();
  }
  return out;
}

/** Join the traces of <fr> pieces the way joinPieces joins their texts. */
function joinTraces(pieces, traces) {
  const result = { ipa: { text: "", units: [] }, close: { text: "", parts: [] }, native: { text: "", parts: [] } };
  let previous = "";
  pieces.forEach(([, piece], i) => {
    const separate = (out) => out && (/\s$/u.test(previous) || /^\s/u.test(piece));
    const ipa = result.ipa;
    const text = traces[i].ipa.text;
    if (separate(ipa.text)) ipa.text += " ";
    const shift = ipa.text.length - (text.length - text.trimStart().length);
    const rekey = (key) => {
      const [a, b] = key.split("-").map(Number);
      return `${a + shift}-${b + shift}`;
    };
    for (const unit of traces[i].ipa.units) {
      ipa.units.push({ ...unit, a: unit.a + shift, b: unit.b + shift, key: rekey(unit.key) });
    }
    ipa.text += text.trim();

    for (const name of ["close", "native"]) {
      const column = result[name];
      if (separate(column.text)) { column.text += " "; column.parts.push({ t: " ", keys: [], epen: false }); }
      column.text += traces[i][name].text.trim();
      column.parts.push(...trimParts(traces[i][name].parts).map((part) => ({ ...part, keys: part.keys.map(rekey) })));
    }
    previous = piece;
  });
  return result;
}

/**
 * Like textToVietifyAll, plus per-word arrays for aligning the three lines.
 * `aligned` is true when the IPA, native and close lines have the same number of
 * words (not so with a French arrow or a liaison that moves a consonant).
 */
export function textToVietifyWords(text, language, engine, options = {}) {
  const all = textToVietifyAll(text, language, engine, options);
  const ipaWords = splitWords(all.ipa);
  const closeWords = splitWords(all.close);
  const nativeWords = splitWords(all.native);
  const aligned = closeWords.length === ipaWords.length && nativeWords.length === ipaWords.length;
  return { ...all, ipaWords, closeWords, nativeWords, aligned };
}

/**
 * Batch mode (main.process_text_file): every non-empty line becomes
 * {text, ipa, native, close, errors}. A failing step leaves that field blank
 * and records an error; the rest of the batch still runs.
 */
export function processLines(input, language, engine, options = {}) {
  options = resolveOptions(options);
  const entries = [];
  const lines = input.replace(/\r\n?/g, "\n").split("\n");
  lines.forEach((raw, i) => {
    if (!raw.trim()) return;
    const entry = { line: i + 1, text: raw, ipa: "", native: "", close: "", errors: [], warnings: [] };
    entries.push(entry);

    try {
      entry.ipa = textToPronunciation(raw, language, engine, entry.warnings);
    } catch (error) {
      entry.errors.push(`IPA: ${error.message}`);
      entry.ipa = raw;
      return;
    }
    let normalized, liaisons;
    try {
      normalized = normalizePronunciation(entry.ipa, language, options);
      liaisons = liaisonPlan(raw, normalized, language, engine, entry.warnings);
    } catch (error) {
      entry.errors.push(`normalization: ${error.message}`);
      return;
    }
    for (const mode of ["native", "close"]) {
      try {
        entry[mode] = convertPronunciation(normalized, language, mode, options, liaisons, entry.warnings);
      } catch (error) {
        entry.errors.push(`${mode}: ${error.message}`);
      }
    }
  });
  return entries;
}

/** Serialise batch results like the CLI's --output-file (text, ipa, native, close, blank). */
export function formatBatch(entries) {
  return entries.flatMap((e) => [e.text, e.ipa, e.native, e.close, "\n"]).join("\n") + "\n";
}
