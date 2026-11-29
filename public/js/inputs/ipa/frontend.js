// Port of vietify/inputs/ipa/frontend.py: IPA text, the front end of the shared pipeline
// (core/pipeline.js `spellWord`).
//
// IPA -> parser (syllables of IPA slots, GEN-012) -> stress handling -> spellWord.

import { RU_STRESS_SIGN } from "../../rules/langs.js";
import { parseWithDiagnostics } from "./parser.js";
import { spellWord } from "../../core/pipeline.js";
import { warn } from "../../core/context.js";
import { addPiece, alignMap, current } from "../../core/trace.js";

const cleanIpaItem = (item) => item.replaceAll("ɝˈ", "əˈɹ").replaceAll("ɝ", "əɹ");

/** Remove secondary stress when every vowel already has stress. */
function normalizeStress(ast) {
  const stressCount = ast.filter((s) => s.stress).length;
  const vowelCount = ast.filter((s) => s.vowel).length;
  if (stressCount !== vowelCount) return;
  const secondary = ast.find((s) => s.stress === 2);
  if (secondary) secondary.stress = null;
}

/** Which vowel carries the Russian stress sign (0 = the first), if any. */
function stressedNucleus(ipa) {
  const position = ipa.indexOf(RU_STRESS_SIGN);
  if (position < 0) return null;
  const prefix = ipa.slice(0, position).replaceAll(RU_STRESS_SIGN, "");
  const { syllables } = parseWithDiagnostics(prefix);
  return syllables.filter((s) => s.vowel).length - 1;
}

function setStressedNucleus(ast, index) {
  const nuclei = ast.filter((s) => s.vowel);
  if (index >= 0 && index < nuclei.length) nuclei[index].stress = 1;
}

/** A word with one vowel has nothing to point at: no capitals (RU-108). */
function dropLoneStress(ast) {
  if (ast.filter((s) => s.vowel).length < 2) ast.forEach((s) => { s.stress = null; });
}

/** Move stress from a syllable without vowel onto the following syllable. */
function moveStressFromEmptySyllables(ast) {
  ast.forEach((syllable, idx) => {
    if (syllable.stress && !syllable.vowel && idx + 1 < ast.length) {
      ast[idx + 1].stress = syllable.stress;
      syllable.stress = null;
    }
  });
}

/**
 * Trace: register the onset, nucleus and final of every syllable as pieces of the word being
 * converted (`item` is the IPA text given to the parser, `parsedText` its NFC form) and note
 * them in `syllable.pc`.
 */
function registerPieces(ast, parsedText, item) {
  const trace = current();
  const toItem = alignMap(parsedText, item);
  const place = (span) => (span ? [trace.base + toItem[span[0]], trace.base + toItem[span[1] - 1] + 1] : null);
  for (const syllable of ast) {
    const pc = { onset: null, nucleus: null, coda: null };
    const make = (kind, span, slot) => {
      const [a, b] = place(span) ?? [];
      if (a === undefined) return null;
      return addPiece({ kind, a, b, norm: parsedText.slice(span[0], span[1]), slot });
    };
    if (syllable.onset) pc.onset = make("onset", syllable.span.onset, { onset: syllable.onset });
    if (syllable.medial || syllable.vowel || syllable.offglide) {
      const { medial, vowel, offglide, long } = syllable;
      pc.nucleus = make("nucleus", syllable.span.nucleus, { medial, vowel, offglide, long });
    }
    if (syllable.coda) pc.coda = make("coda", syllable.span.coda, { coda: syllable.coda });
    syllable.pc = pc;
  }
}

/** Parse and convert one IPA item: { source, vie, slots, violations, unknown }. */
export function convertIpaItem(item, ctx) {
  let cleaned = cleanIpaItem(item);
  // keep numbers unchanged
  if (/^\p{Nd}+(?:[.,]\p{Nd}+)*$/u.test(cleaned)) return { source: item, vie: item, slots: [], violations: [], unknown: [] };

  const stressed = stressedNucleus(cleaned);
  cleaned = cleaned.replaceAll(RU_STRESS_SIGN, "");

  const { syllables: ast, unknown, text: parsedText } = parseWithDiagnostics(cleaned);
  if (unknown.length) warn(ctx, "unknown-symbol", `unknown IPA symbols dropped from "${item}": ${unknown.join(" ")}`, item);
  if (current()) registerPieces(ast, parsedText, item);
  if (stressed !== null) setStressedNucleus(ast, stressed);

  normalizeStress(ast);
  moveStressFromEmptySyllables(ast);
  if (ctx.uppercaseStress) dropLoneStress(ast);

  return spellWord(ast, ctx, { source: item, unknown });
}

/** Convert comma-separated IPA items; one result per item (see convertIpaItem). */
export function convert(ipa, ctx) {
  return ipa.split(", ").map((item) => convertIpaItem(item, ctx));
}
