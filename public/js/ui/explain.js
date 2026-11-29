// Explanations for the units of a trace: which records of the guide (userGuide/phoneme_mapping,
// built into public/guide/) say why a piece of IPA is written the way it is.
//
// The build (tools/build_guide.py) joins the `Covers:` lines of the decision records with the
// sections of the guide into guide/index.json:
//   { fr: { title, file, records: { "FR-103": { title, cls, summary, anchor } }, covers: { "onset ʁ": ["FR-103"] } },
//     chung: { ..., special: { epen: "VI-004", ... } } }

const GUIDE_OF = {
  "en-us": "en", "en-gb": "en", fr: "fr", de: "de", "es-es": "es", "es-419": "es",
  ru: "ru", ch: "zh", ja: "ja", ko: "ko",
};

/** The guide file (code) of a language, or null (raw IPA has none). */
export const guideOf = (language) => GUIDE_OF[language] ?? null;

/**
 * The index keys of a unit, most specific first. A nucleus is looked up whole (glide + vowel +
 * offglide), then without the glide, then as the vowel alone; its glide is looked up on its own.
 */
export function unitKeys(unit) {
  const slot = unit.slot ?? {};
  if (unit.kind === "onset") return [`onset ${slot.onset}`];
  if (unit.kind === "coda") return [`coda ${slot.coda}`];
  const medial = slot.medial ?? "";
  const vowel = slot.vowel ?? "";
  const rest = vowel + (slot.offglide ?? "");
  const keys = [];
  if (medial) keys.push(`medial ${medial}`);
  for (const form of [medial + rest, rest, vowel]) {
    if (form && !keys.includes(`nucleus ${form}`)) keys.push(`nucleus ${form}`);
  }
  return keys;
}

let loading = null;

/** Fetch the guide index once. Resolves to null when it cannot be read (the hover then shows the bare mapping). */
export function loadGuide(url = "guide/index.json") {
  loading ??= fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return loading;
}

/**
 * The records that explain a unit, adapted ones first: [{ id, title, cls, summary, anchor, file }].
 * `index` is the loaded guide index; a unit of another language than the line's (an English
 * word inside French) is looked up in its own guide.
 */
export function recordsFor(index, unit) {
  const code = guideOf(unit.lang);
  const guides = [code && index?.[code], index?.chung].filter(Boolean);
  const seen = new Set();
  const found = [];
  // the language's own records first, then the general ones (z, ts, aspiration ...) that every language shares
  for (const guide of guides) {
    for (const key of unitKeys(unit)) {
      for (const id of guide.covers[key] ?? []) {
        if (seen.has(id)) continue;
        seen.add(id);
        found.push({ id, ...guide.records[id], file: guide.file });
      }
    }
  }
  // an adapted sound is the one worth explaining: it goes first
  return found.sort((a, b) => (a.cls === "adapted" ? 0 : 1) - (b.cls === "adapted" ? 0 : 1));
}

/** The general section for a special case ("epen", "silent", "unknown"), or null. */
export function specialRecord(index, name) {
  const id = index?.chung?.special?.[name];
  const record = id && index.chung.records[id];
  return record ? { id, ...record, file: index.chung.file } : null;
}

/** The parts of a column that fall in [a, b) of its text, each cut to that range. */
export function sliceParts(parts, a, b) {
  const out = [];
  let at = 0;
  for (const part of parts) {
    const from = at;
    at += part.t.length;
    const lo = Math.max(a, from);
    const hi = Math.min(b, at);
    if (lo < hi) out.push({ ...part, t: part.t.slice(lo - from, hi - from) });
  }
  return out;
}

/** The IPA line in [a, b) as pieces { t, keys }: a unit has its key, the rest (stress marks, ...) none. */
export function sliceIpa(ipa, a, b) {
  const out = [];
  let at = a;
  for (const unit of ipa.units) {
    if (unit.b <= a || unit.a >= b || unit.a < at) continue; // outside the range, or overlaps the last unit
    const from = Math.max(unit.a, a);
    const to = Math.min(unit.b, b);
    if (from > at) out.push({ t: ipa.text.slice(at, from), keys: [] });
    out.push({ t: ipa.text.slice(from, to), keys: [unit.key] });
    at = to;
  }
  if (at < b) out.push({ t: ipa.text.slice(at, b), keys: [] });
  return out;
}

/** The [start, end) offsets of the whitespace-separated words of a line (the words `splitWords` gives). */
export const wordSpans = (text) => [...text.matchAll(/\S+/gu)].map((m) => [m.index, m.index + m[0].length]);
