// Port of vietify/api.py: the public API, text in, Vietnamese spelling out.
//
// `engine` is an eSpeak engine (espeak/engine.js), or a function (texts, language) -> IPA strings;
// it is only touched for the languages that eSpeak phonemizes. The language-specific work is in
// engines/; this module runs its steps in order, handles the `<fr>` pieces of English text
// (EN-118) and the batch.
//
//   convert / convertAll   -> a Conversion: the spelling, the IPA line, the words it is made of
//                             (syllables, violations, unknown symbols) and the warnings
//   textToVietify*         -> shortcuts the UI uses ({ output, warnings } and { ipa, native, close, warnings })
//   textToVietifyTrace     -> which part of the IPA wrote which letters (the hover explanations)
//   processLines           -> the batch (a file)

import { LANGUAGE_CODES, getLanguage, isPhonemized } from "./core/languages.js";
import { makeContext, withMode } from "./core/context.js";
import { normalizeMode } from "./core/pipeline.js";
import { splitEdges, splitWords } from "./core/tokens.js";
import { EPENTHETIC, alignMap, partsOf, withTrace } from "./core/trace.js";
import { engineFor } from "./engines/index.js";

export { LANGUAGE_CODES as LANGUAGES };
export const PHONEMIZED_LANGUAGES = new Set(LANGUAGE_CODES.filter((code) => isPhonemized(getLanguage(code))));
export const MODES = ["close", "native", "ipa"];

const FRENCH_TAG = /<fr>(.*?)<\/fr>/gisu;
const WRITTEN_KINDS = ["pinyin", "hepburn", "hangul"];

// ---- <fr> pieces inside English text (EN-118) -----------------------------

function splitFrench(text, language) {
  if (getLanguage(language).family !== "en" || !new RegExp(FRENCH_TAG.source, "isu").test(text)) return null;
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

/** One Conversion from the conversions of the `<fr>` pieces of a text. */
function joinConversions(text, language, mode, pieces, parts) {
  return {
    text,
    language,
    mode,
    ipa: joinPieces(pieces, parts.map((p) => p.ipa)),
    vie: joinPieces(pieces, parts.map((p) => p.vie)),
    words: parts.flatMap((p) => p.words),
    warnings: parts.flatMap((p) => p.warnings),
  };
}

const uniqueWarnings = (warnings) => [...new Map(warnings.map((w) => [JSON.stringify(w), w])).values()];

// ---- convert ------------------------------------------------------------------------

/**
 * Convert one text: a Conversion { text, language, mode, ipa, vie, words, warnings }. `mode` is
 * "close", "native" or "ipa" (weak/strong are accepted); with "ipa" `vie` is the IPA line.
 */
export function convert(text, language, mode, engine, options = {}) {
  const code = getLanguage(language).code;
  const pieces = splitFrench(text, code);
  if (pieces) {
    return joinConversions(text, code, mode, pieces, pieces.map(([lang, piece]) => convert(piece, lang, mode, engine, options)));
  }
  const ctx = makeContext(code, { mode: mode === "ipa" ? "close" : normalizeMode(mode), options, phonemizer: engine });
  const worker = engineFor(getLanguage(code));
  const pronunciation = worker.pronounce(text, ctx);
  const ipa = worker.displayIpa(pronunciation, ctx);
  if (mode === "ipa") return { text, language: code, mode, ipa, vie: ipa, words: [], warnings: ctx.warnings };

  const normalized = worker.normalize(pronunciation, ctx);
  const plan = worker.plan(text, normalized, ctx);
  const converted = worker.convert(normalized, ctx, plan, text);
  return { text, language: code, mode, ipa, vie: converted.vie, words: converted.words, warnings: ctx.warnings };
}

/**
 * IPA, native and close of one text, phonemizing once: { text, language, ipa, native, close,
 * warnings }; `native` and `close` are Conversions. A finding is reported once, not per mode.
 */
export function convertAll(text, language, engine, options = {}) {
  const code = getLanguage(language).code;
  const pieces = splitFrench(text, code);
  if (pieces) {
    const parts = pieces.map(([lang, piece]) => convertAll(piece, lang, engine, options));
    return {
      text,
      language: code,
      ipa: joinPieces(pieces, parts.map((p) => p.ipa)),
      native: joinConversions(text, code, "native", pieces, parts.map((p) => p.native)),
      close: joinConversions(text, code, "close", pieces, parts.map((p) => p.close)),
      warnings: uniqueWarnings(parts.flatMap((p) => p.warnings)),
    };
  }
  const ctx = makeContext(code, { mode: "native", options, phonemizer: engine });
  const worker = engineFor(getLanguage(code));
  const pronunciation = worker.pronounce(text, ctx);
  const ipa = worker.displayIpa(pronunciation, ctx);
  const normalized = worker.normalize(pronunciation, ctx);
  const plan = worker.plan(text, normalized, ctx);
  const before = [...ctx.warnings]; // what the steps before spelling found
  const native = worker.convert(normalized, ctx, plan, text);
  const closeCtx = { ...withMode(ctx, "close"), warnings: [...before] };
  const close = worker.convert(normalized, closeCtx, plan, text);
  return {
    text,
    language: code,
    ipa,
    native: { text, language: code, mode: "native", ipa, vie: native.vie, words: native.words, warnings: [...ctx.warnings] },
    close: { text, language: code, mode: "close", ipa, vie: close.vie, words: close.words, warnings: closeCtx.warnings },
    warnings: uniqueWarnings([...ctx.warnings, ...closeCtx.warnings]),
  };
}

/** Convert one text: { output, warnings } (the shortcut the UI uses). */
export function textToVietify(text, language, mode, engine, options = {}) {
  const result = convert(text, language, mode, engine, options);
  return { output: result.vie, warnings: result.warnings };
}

/** IPA, native and close for one text, phonemizing once: { ipa, native, close, warnings }. */
export function textToVietifyAll(text, language, engine, options = {}) {
  const result = convertAll(text, language, engine, options);
  return { ipa: result.ipa, native: result.native.vie, close: result.close.vie, warnings: result.warnings };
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
      const leading = splitEdges(word)[0].length;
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
  const code = getLanguage(language).code;
  const pieces = splitFrench(text, code);
  if (pieces) {
    const parts = pieces.map(([lang, piece]) => textToVietifyTrace(piece, lang, engine, options));
    return { ...joinTraces(pieces, parts), warnings: parts.flatMap((p) => p.warnings) };
  }
  const ctx = makeContext(code, { mode: "native", options, phonemizer: engine });
  const worker = engineFor(getLanguage(code));
  const pronunciation = worker.pronounce(text, ctx);
  const normalized = worker.normalize(pronunciation, ctx);
  const plan = worker.plan(text, normalized, ctx);

  const written = WRITTEN_KINDS.includes(getLanguage(code).inputKind);
  let shown;
  let seed = {};
  if (written) {
    const run = withTrace(() => worker.displayIpa(pronunciation, ctx), { lang: code });
    shown = run.value;
    seed = { pieces: run.trace.pieces, pieceByKey: run.trace.pieceByKey };
  } else {
    shown = worker.displayIpa(pronunciation, ctx);
  }

  const units = new Map();
  const columns = {};
  for (const mode of ["native", "close"]) {
    const run = withTrace(() => worker.convert(normalized, withMode(ctx, mode), plan, text).vie, { ...seed, lang: code });
    const offsets = written ? null : wordOffsets(run.trace, shown, splitWords(normalized).length);
    const resolved = resolvePieces(run.trace, offsets, shown);
    for (const [key, unit] of resolved.units) if (!units.has(key)) units.set(key, unit);
    columns[mode] = columnOf(run.value, run.trace, resolved.keys);
  }
  return {
    ipa: { text: shown, units: [...units.values()].sort((x, y) => x.a - y.a) },
    close: columns.close,
    native: columns.native,
    warnings: ctx.warnings,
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
  return withWords(textToVietifyAll(text, language, engine, options));
}

/** `all` ({ipa, native, close} strings) plus the word arrays and `aligned` (see textToVietifyWords). */
export function withWords(all) {
  const ipaWords = splitWords(all.ipa);
  const closeWords = splitWords(all.close);
  const nativeWords = splitWords(all.native);
  const aligned = closeWords.length === ipaWords.length && nativeWords.length === ipaWords.length;
  return { ...all, ipaWords, closeWords, nativeWords, aligned };
}

/**
 * Batch mode (api.process_text_file): every non-empty line becomes {text, ipa, native, close,
 * errors, warnings}. A failing step leaves that field blank and records an error; the rest of the
 * batch still runs.
 */
export function processLines(input, language, engine, options = {}) {
  const code = getLanguage(language).code;
  const worker = engineFor(getLanguage(code));
  const entries = [];
  input.replace(/\r\n?/g, "\n").split("\n").forEach((raw, i) => {
    if (!raw.trim()) return;
    const ctx = makeContext(code, { mode: "native", options, phonemizer: engine });
    const entry = { line: i + 1, text: raw, ipa: "", native: "", close: "", errors: [], warnings: ctx.warnings };
    entries.push(entry);

    let pronunciation;
    try {
      pronunciation = worker.pronounce(raw, ctx);
      entry.ipa = pronunciation;
    } catch (error) {
      entry.errors.push(`IPA: ${error.message}`);
      entry.ipa = raw;
      return;
    }
    let normalized, plan;
    try {
      normalized = worker.normalize(pronunciation, ctx);
      plan = worker.plan(raw, normalized, ctx);
    } catch (error) {
      entry.errors.push(`normalization: ${error.message}`);
      return;
    }
    for (const mode of ["native", "close"]) {
      try {
        entry[mode] = worker.convert(normalized, withMode(ctx, mode), plan, raw).vie;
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
