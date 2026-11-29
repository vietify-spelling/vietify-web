import { groupsFor, loadEspeak, VOICES } from "../espeak/engine.js";
import { createWebSpeech, stripMarkers } from "../speech/webspeech.js";
import { LANGUAGES, PHONEMIZED_LANGUAGES, formatBatch, processLines, textToVietifyTrace } from "../api.js";
import { columnContent, columnSlice, createExplainer, ipaContent, ipaSlice } from "./explain-ui.js";
import { wordSpans } from "./explain.js";
import { EXAMPLES, HINTED } from "./examples.js";
import { scriptProblem } from "./scripts.js";
import { dictionarySize, hasOriginalScript, stripMarks, isLoaded as scriptLoaded, needsDictionary, needsRomanization, romanize } from "../script/index.js";
import { decodeHash, encodeHash } from "./url.js";
import { DEFAULT_COMPARE_ORDER, DEFAULT_MAIN_ORDER, moveMode, normalizeOrder, normalizeShown, toggleShown } from "./order.js";
import { interleaveRows } from "./interleave.js";
import { DEFAULT_UI_LANGUAGE, LANGUAGE_NAMES, MODE_EMOJI, OPTION_LABELS, UI_LANGUAGES, translate } from "./i18n.js";
import { getLanguage } from "../core/languages.js";
import { InputError, PhonemizerError } from "../core/errors.js";
import { CHOICES, DEFAULTS } from "../core/options.js";

// an option belongs to the languages of the family its name starts with (`fr.liaison` -> French)
const optionApplies = (name, language) => getLanguage(language).family === name.split(".")[0];

const $ = (id) => document.getElementById(id);
const els = {
  text: $("text"), language: $("language"), modes: $("modes"), convert: $("convert"), convertHint: $("convert-hint"),
  status: $("status"), results: $("results"), notes: $("notes"), speak: $("speak"), speakLabel: $("speak-label"),
  file: $("file"), browse: $("browse"), textClear: $("text-clear"), fileLabel: $("file-label"), hint: $("hint"), examples: $("examples"),
  viewSwitch: $("view-switch"), copyLink: $("copy-link"), linkNote: $("link-note"), hoverHint: $("hover-hint"),
  guide: $("guide-drawer"), guideFrame: $("guide-frame"), guideClose: $("guide-close"), guideOpen: $("guide-open"), guideLink: $("guide-link"),
  langOptions: $("lang-options"), optionsBox: $("lang-options-box"), optionsSummary: $("lang-options-summary"),
  drop: $("drop"), uiLanguage: $("ui-language"),
};

function readJson(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}

const store = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* storage unavailable */ } },
};

const state = {
  ui: store.get("vietify.ui") in UI_LANGUAGES ? store.get("vietify.ui") : DEFAULT_UI_LANGUAGE,
  engine: null,
  enginePromise: null,
  engineError: null,
  file: null, // { name, text } when a file is loaded (batch mode)
  statusKey: null,
  statusValues: {},
  statusIsError: false,
  lastBatch: null,
  lastSource: null, // { text, language } of the last successful conversion
  audio: null, // { ctx, source }
  speaking: false, // the browser voice is reading
  orderMain: normalizeOrder(readJson("vietify.order.main"), DEFAULT_MAIN_ORDER), // order of the result boxes
  orderCompare: normalizeOrder(readJson("vietify.order.compare"), DEFAULT_COMPARE_ORDER), // order of the lines in the sentence comparison
  ilCache: null, // { source, rows }: the sentences of the conversion, kept while only the order or the labels change
  view: store.get("vietify.view") === "sentences" ? "sentences" : "all", // whole text, or sentence by sentence
  convertRun: 0, // a newer conversion makes an older one stop
  batchLimit: 200, // lines of a file shown so far
  pickFrom: "input", // where the text to speak was last highlighted: "input" or "results"
  shown: normalizeShown(readJson("vietify.shown")), // the lines to show, in the results and the comparison
  lastSingle: null, // { source, values, warnings, trace }: the whole-text view of the last conversion
  noteData: { warnings: [], errors: [] }, // what the last conversion found
  errorDetail: null, // the technical detail of the status error, shown in the notes box
  ilPlaying: null, // position of the sentence being read with its own button
  ilSelected: "", // the source text selected in the comparison (kept when a button click drops the selection)
};

// Browser voices (Chrome Google, Edge Natural) are used where there is one; eSpeak is the fallback.
const webSpeech = createWebSpeech();
let speechRun = 0;

const t = (key, values) => translate(state.ui, key, values);

// ---- status --------------------------------------------------------------
function setStatus(key, values = {}, isError = false) {
  state.statusKey = key;
  state.statusValues = values;
  state.statusIsError = isError;
  els.status.textContent = t(key, values);
  els.status.classList.toggle("error", isError);
  state.errorDetail = values.error ?? null; // a short message in the status, the detail in the notes
  drawNotes();
}

// ---- engine --------------------------------------------------------------
/** The eSpeak engine with the data a conversion of `text` in `language` needs (loaded once, then kept). */
async function ensureEngine(language, text = "") {
  state.enginePromise ??= loadEspeak().then(
    (engine) => { state.engine = engine; return engine; },
    (error) => { state.engineError = error; state.enginePromise = null; throw error; },
  );
  const engine = await state.enginePromise;
  await engine.prepare(language, text);
  return engine;
}

/** True when that conversion can run now: the engine and the data of the language are loaded. */
const engineReady = (language, text = "") => Boolean(state.engine) && groupsFor(language, text).every((name) => state.engine.loadedGroups.includes(name));

const idle = (callback) => (window.requestIdleCallback ? requestIdleCallback(callback, { timeout: 3000 }) : setTimeout(callback, 1500));

/** A visitor who saves data or is on a 2G connection gets the engine when a conversion needs it, not in advance. */
function slowConnection() {
  const connection = navigator.connection;
  return Boolean(connection && (connection.saveData || /(^|-)2g$/.test(connection.effectiveType ?? "")));
}

/** When the browser is idle, load the engine and the data of the selected language (nothing for a written language). */
function preloadEngine() {
  const language = currentLanguage();
  if (!PHONEMIZED_LANGUAGES.has(language) || slowConnection() || engineReady(language)) return;
  idle(() => ensureEngine(language).catch(() => {}));
}

// ---- rendering of static controls ----------------------------------------
function currentLanguage() { return els.language.value; }

// ---- per-language options (the CLI's -o name=value) ------------------------
function savedOptions() {
  try { return JSON.parse(store.get("vietify.options") ?? "{}"); } catch { return {}; }
}
/** The options that belong to the selected language, as {name: value}. */
function currentOptions() {
  const language = currentLanguage();
  const saved = savedOptions();
  const chosen = {};
  for (const name of Object.keys(CHOICES)) {
    if (!optionApplies(name, language)) continue;
    chosen[name] = CHOICES[name].includes(saved[name]) ? saved[name] : DEFAULTS[name];
  }
  return chosen;
}

function renderOptions() {
  const language = currentLanguage();
  const idx = state.ui === "vi" ? 1 : 0;
  const fields = Object.keys(CHOICES)
    .filter((name) => optionApplies(name, language))
    .map((name) => {
      const [en, vi, values] = OPTION_LABELS[name].length === 3 ? OPTION_LABELS[name] : [name, name, {}];
      const field = document.createElement("div");
      field.className = "field";
      const id = `opt-${name.replace(".", "-")}`;
      const label = Object.assign(document.createElement("label"), { htmlFor: id, textContent: idx ? vi : en });
      const select = Object.assign(document.createElement("select"), { id });
      const current = currentOptions()[name];
      select.replaceChildren(...CHOICES[name].map((value) => new Option(values[value]?.[idx] ?? value, value, false, value === current)));
      select.addEventListener("change", () => {
        store.set("vietify.options", JSON.stringify({ ...savedOptions(), [name]: select.value }));
        updateOptionsSummary();
        refreshResults();
      });
      field.append(label, select);
      return field;
    });
  els.langOptions.replaceChildren(...fields);
  els.optionsBox.hidden = fields.length === 0;
  updateOptionsSummary();
}

/** "Options (4)", with a dot when a value is not the default. */
function updateOptionsSummary() {
  const chosen = currentOptions();
  const names = Object.keys(chosen);
  const changed = names.some((name) => chosen[name] !== DEFAULTS[name]);
  els.optionsSummary.textContent = `${t("options")} (${names.length})${changed ? " •" : ""}`;
}

/** The one-line hint for languages that do not take plain text, and sample sentences while the box is empty. */
function renderInputHelp() {
  els.textClear.hidden = !els.text.value;
  els.textClear.title = els.textClear.ariaLabel = t("clear_text");
  const language = currentLanguage();
  els.hint.hidden = !HINTED.has(language);
  els.hint.textContent = HINTED.has(language) ? t(`hint_${language}`) : "";
  const empty = !els.text.value.trim() && !state.file;
  els.examples.hidden = !empty;
  els.examples.replaceChildren();
  if (!empty) return;
  els.examples.append(Object.assign(document.createElement("span"), { className: "muted", textContent: t("try_example") }));
  for (const example of EXAMPLES[language] ?? []) {
    const button = Object.assign(document.createElement("button"), { type: "button", className: "link", textContent: example });
    button.addEventListener("click", () => {
      els.text.value = example;
      state.pickFrom = "input";
      renderInputHelp();
      updateSpeakButton();
      convert();
    });
    els.examples.append(button);
  }
}

function renderStaticText() {
  document.documentElement.lang = state.ui;
  document.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = t(el.dataset.i18n); });
  els.text.placeholder = t("text_placeholder");

  const language = currentLanguage() || "en-us";
  els.language.replaceChildren(
    ...LANGUAGES.map((code) => new Option(LANGUAGE_NAMES[state.ui][code], code, false, code === language)),
  );

  renderModeChips();
  renderOptions();
  applyFileModeUi();
  updateSpeakButton();
  if (state.statusKey) setStatus(state.statusKey, state.statusValues, state.statusIsError);
  renderInputHelp();
  rerenderResults();
}

/** "Ctrl+Enter", "⌘+Enter" on a Mac, nothing on a touch screen. */
function convertShortcut() {
  if (matchMedia("(pointer: coarse)").matches) return "";
  return /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? "⌘+Enter" : "Ctrl+Enter";
}

function applyFileModeUi() {
  els.fileLabel.textContent = state.file ? t("file_label", { name: state.file.name }) : t("drop_hint");
  els.text.readOnly = Boolean(state.file);
}

// ---- results -------------------------------------------------------------
/** The coloured label of a line: emoji and name. */
const modeLabel = (mode) => `${MODE_EMOJI[mode]} ${t(`tag_${mode}`)}`;

/** Lines to show, in the order of `order`. */
const visible = (order) => order.filter((mode) => state.shown.includes(mode));

/** The order the chips edit: the whole-text view and the sentence view keep their own. */
const activeOrder = () => (state.view === "sentences" ? state.orderCompare : state.orderMain);

function renderModeChips() {
  els.modes.replaceChildren(...modeChips(activeOrder(), (next) => {
    if (state.view === "sentences") {
      state.orderCompare = next;
      store.set("vietify.order.compare", JSON.stringify(next));
    } else {
      state.orderMain = next;
      store.set("vietify.order.main", JSON.stringify(next));
    }
    renderModeChips();
    rerenderResults();
  }));
}

/**
 * The chips that set which lines show and in which order: each is ◀ [label, a switch] ▶.
 * `setOrder(next)` saves the order and redraws; the switch saves `state.shown` and redraws everything.
 */
function modeChips(order, setOrder) {
  return order.map((mode, i) => {
    const name = t(`tag_${mode}`);
    const chip = document.createElement("span");
    chip.className = "il-chip";
    const arrow = (glyph, delta, can, key) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn move";
      button.textContent = glyph;
      button.disabled = !can;
      button.title = button.ariaLabel = t(key, { name });
      button.addEventListener("click", () => setOrder(moveMode(order, mode, delta)));
      return button;
    };
    const on = state.shown.includes(mode);
    const toggle = Object.assign(document.createElement("button"), { type: "button", className: `tag ${mode}`, textContent: modeLabel(mode) });
    toggle.setAttribute("aria-pressed", String(on));
    toggle.disabled = on && state.shown.length === 1;
    toggle.addEventListener("click", () => {
      state.shown = toggleShown(state.shown, mode);
      store.set("vietify.shown", JSON.stringify(state.shown));
      renderModeChips();
      rerenderResults();
    });
    chip.append(arrow("◀", -1, i > 0, "move_earlier"), toggle, arrow("▶", 1, i < order.length - 1, "move_later"));
    return chip;
  });
}

function copyButton(value, out, label = "copy") {
  const copy = document.createElement("button");
  copy.type = "button";
  copy.className = "btn";
  copy.textContent = t(label);
  copy.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(value); } catch { if (out) selectText(out); }
    copy.textContent = t("copied");
    setTimeout(() => { copy.textContent = t(label); }, 1200);
  });
  return copy;
}

function selectText(node) {
  const range = document.createRange();
  range.selectNodeContents(node);
  const selection = getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

/** Keep what the last conversion found, and draw it with the detail of a status error. */
function renderNotes({ warnings = [], errors = [] }) {
  state.noteData = { warnings, errors };
  drawNotes();
}

function drawNotes() {
  const { warnings, errors } = state.noteData;
  const uniqueWarnings = [...new Set(warnings.map((w) => w.message ?? w))];
  els.notes.hidden = !uniqueWarnings.length && !errors.length && !state.errorDetail;
  els.notes.classList.toggle("has-errors", errors.length > 0 || Boolean(state.errorDetail));
  els.notes.replaceChildren();
  for (const [key, items] of [["errors", errors], ["warnings", uniqueWarnings]]) {
    if (!items.length) continue;
    const h = document.createElement("h2");
    h.textContent = t(key);
    const ul = document.createElement("ul");
    ul.replaceChildren(...items.slice(0, 50).map((text) => Object.assign(document.createElement("li"), { textContent: text })));
    els.notes.append(h, ul);
  }
  if (state.errorDetail) { // the technical message stays folded away
    const details = document.createElement("details");
    details.append(Object.assign(document.createElement("summary"), { textContent: t("details") }), Object.assign(document.createElement("pre"), { textContent: state.errorDetail }));
    els.notes.append(details);
  }
}

/** The view switch and the link button show once there is a result. */
function updateViewSwitch() {
  const has = Boolean(state.lastSource);
  els.viewSwitch.hidden = !has;
  els.viewSwitch.querySelectorAll("button").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.view === state.view)));
  els.copyLink.hidden = !has || state.lastSource.file || !location.hash;
  els.linkNote.hidden = els.copyLink.hidden;
  // "hover a sound" until the user has done it once; a file list has no sounds to hover
  els.hoverHint.hidden = !has || (state.lastSource.file && state.view === "all") || store.get("vietify.hoverSeen") === "1";
}

/** The lines of a trace as words, so a selected word lights up its counterparts, or null when the word counts differ. */
function groupedWords(trace) {
  const counts = [trace.ipa.text, trace.native.text, trace.close.text].map((text) => wordSpans(text).length);
  return counts.every((n) => n === counts[0]);
}

function lineContent(trace, mode, grouped) {
  if (!grouped) return mode === "ipa" ? ipaContent(trace) : columnContent(trace[mode]);
  const text = mode === "ipa" ? trace.ipa.text : trace[mode].text;
  const fragment = document.createDocumentFragment();
  let at = 0;
  wordSpans(text).forEach(([from, to], i) => {
    if (from > at) fragment.append(text.slice(at, from));
    const w = Object.assign(document.createElement("span"), { className: "w" });
    w.dataset.g = i;
    w.append(mode === "ipa" ? ipaSlice(trace, from, to) : columnSlice(trace[mode], from, to));
    fragment.append(w);
    at = to;
  });
  if (at < text.length) fragment.append(text.slice(at));
  return fragment;
}

/** The i18n key for the romanization of the language of the result: `tag_rom` (pinyin), `tag_rom_ja` (rōmaji). */
const romKey = (name) => (state.lastSource?.language === "ja" ? `${name}_ja` : name);

/** The pinyin or rōmaji made from the original script: [tag] text [copy] [edit]. Edit puts it in the text box, to correct a reading. */
function romanizationRow(romanized) {
  const row = document.createElement("div");
  row.className = "line rom";
  const out = Object.assign(document.createElement("output"), { textContent: romanized.display, tabIndex: 0 });
  const edit = Object.assign(document.createElement("button"), { type: "button", className: "btn", textContent: t(romKey("edit_rom")), title: t("edit_rom_hint") });
  edit.hidden = Boolean(state.file);
  edit.addEventListener("click", () => {
    els.text.value = romanized.display;
    state.pickFrom = "input";
    renderInputHelp();
    updateSpeakButton();
    convert();
    els.text.focus();
  });
  const buttons = document.createElement("span");
  buttons.className = "row-buttons";
  buttons.append(copyButton(romanized.display, out), edit);
  row.append(Object.assign(document.createElement("span"), { className: "tag rom", textContent: t(romKey("tag_rom")) }), out, buttons);
  return row;
}

/** One card, one row per shown line: [tag] text [copy]. */
function renderSingle(single) {
  const { values, trace } = single;
  const card = document.createElement("article");
  card.className = "result";
  card.dataset.scope = "1";
  const grouped = groupedWords(trace);
  const printed = document.createElement("div"); // the original text, only on paper
  printed.className = "line src print-only";
  const { original, romanized } = state.lastSource;
  printed.append(Object.assign(document.createElement("span"), { className: "tag src", textContent: t("tag_src") }), Object.assign(document.createElement("output"), { textContent: original ?? state.lastSource.text }));
  card.append(printed);
  if (romanized) card.append(romanizationRow(romanized));
  for (const mode of visible(state.orderMain)) {
    const row = document.createElement("div");
    row.className = `line ${mode}`;
    const out = document.createElement("output");
    out.append(lineContent(trace, mode, grouped));
    out.tabIndex = 0;
    row.append(Object.assign(document.createElement("span"), { className: `tag ${mode}`, textContent: modeLabel(mode) }), out, copyButton(values[mode], out));
    card.append(row);
  }
  const all = [original ?? state.lastSource.text, romanized?.display, values.ipa, values.native, values.close].filter((line) => line != null).join("\n");
  card.append(Object.assign(document.createElement("div"), { className: "card-foot" }));
  card.lastChild.append(copyButton(all, null, "copy_all"));
  els.results.replaceChildren(card);
  state.ilSelected = "";
  bindExplainer(trace);
  renderNotes({ warnings: single.warnings });
}

const BATCH_PAGE = 200;

function renderBatch(batch) {
  const box = document.createElement("article");
  box.className = "result";
  const head = document.createElement("div");
  head.className = "row-head";
  const h = document.createElement("h3");
  h.textContent = `${batch.name} — ${t("lines_done", { count: batch.entries.length })}`;
  const download = document.createElement("button");
  download.type = "button";
  download.className = "btn";
  download.textContent = t("download");
  download.addEventListener("click", () => downloadText(batch.output, batch.name.replace(/\.[^.]*$/, "") + ".vietify.txt"));
  head.append(h, download);
  box.append(head);

  for (const entry of batch.entries.slice(0, state.batchLimit)) {
    const line = document.createElement("div");
    line.className = "batch-line";
    const src = document.createElement("p");
    src.className = "src";
    src.textContent = `${t("line", { n: entry.line })}: ${entry.text}`;
    const dl = document.createElement("dl");
    for (const [label, value] of visible(state.orderMain).map((mode) => [modeLabel(mode), entry[mode]])) {
      const dt = Object.assign(document.createElement("dt"), { textContent: label });
      const dd = Object.assign(document.createElement("dd"), { textContent: value });
      dl.append(dt, dd);
    }
    line.append(src, dl);
    box.append(line);
  }
  const rest = batch.entries.length - state.batchLimit;
  if (rest > 0) {
    const more = Object.assign(document.createElement("button"), { type: "button", className: "btn", textContent: t("show_more", { count: rest }) });
    more.addEventListener("click", () => { state.batchLimit += BATCH_PAGE; renderBatch(batch); });
    box.append(more);
  }
  els.results.replaceChildren(box);
  bindExplainer(null);

  const errors = batch.entries.flatMap((e) => e.errors.map((m) => `${t("line", { n: e.line })} ${m}`));
  renderNotes({ warnings: batch.entries.flatMap((e) => e.warnings), errors });
}

function downloadText(text, filename) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---- what a view needs, made once per conversion ----------------------------
function singleFor() {
  if (state.lastSingle?.source === state.lastSource) return state.lastSingle;
  const { text, language, options } = state.lastSource;
  const all = textToVietifyTrace(text, language, state.engine, options);
  const warnings = [...(state.lastSource.romanized?.warnings ?? []), ...all.warnings];
  state.lastSingle = { source: state.lastSource, values: { ipa: all.ipa.text, native: all.native.text, close: all.close.text }, warnings, trace: all };
  return state.lastSingle;
}

function batchFor() {
  if (state.lastBatch?.source === state.lastSource) return state.lastBatch;
  const { text, language, options, name } = state.lastSource;
  const entries = processLines(text, language, state.engine, options);
  const { original } = state.lastSource;
  if (original) { // a text of Chinese characters: the line is shown as "你好 (nǐhǎo)", with the characters the user wrote
    const written = original.replace(/\r\n?/g, "\n").split("\n");
    const shown = state.lastSource.romanized.display.split("\n");
    for (const entry of entries) entry.text = `${written[entry.line - 1]} (${shown[entry.line - 1]})`;
  }
  state.lastBatch = { source: state.lastSource, name, entries, output: formatBatch(entries) };
  return state.lastBatch;
}

/** The sentences of the conversion with the trace of each (for the hover cards), kept per conversion. */
function ilRows() {
  if (state.ilCache?.source === state.lastSource) return state.ilCache.rows;
  const { text, language, options } = state.lastSource;
  const rows = interleaveRows(text, language, state.engine, options, { trace: true, sentences: state.lastSource.romanized?.sentences ?? null });
  state.ilCache = { source: state.lastSource, rows };
  return rows;
}

/** Draw the result of the last conversion in the current view. */
function rerenderResults() {
  updateViewSwitch();
  if (!state.lastSource) return;
  try {
    if (state.view === "sentences") renderSentences();
    else if (state.lastSource.file) renderBatch(batchFor());
    else renderSingle(singleFor());
  } catch (error) {
    showError(error);
  }
}

function clearResults() {
  state.lastSource = state.lastSingle = state.lastBatch = state.ilCache = null;
  els.results.replaceChildren();
  els.results.classList.remove("stale");
  renderNotes({});
  syncHash();
  updateViewSwitch();
  setStatus("ready");
}

/** A short message in the status, the technical detail folded in the notes. */
function showError(error) {
  console.error(error);
  const language = currentLanguage();
  const detail = { error: error.message };
  if (error instanceof InputError) setStatus("err_input", { ...detail, language: LANGUAGE_NAMES[state.ui][language], example: EXAMPLES[language]?.[0] ?? "" }, true);
  else if (error instanceof PhonemizerError) setStatus("err_engine", detail, true);
  else setStatus("err_internal", detail, true);
}

// ---- the Japanese dictionary: asked for before the download ----------------------
const DICT_CONSENT = "vietify.jaDict";

/** In place of a result: what the dictionary is, how big, and the button that downloads it (remembered). */
async function askForDictionary() {
  state.lastSource = state.lastSingle = state.lastBatch = state.ilCache = null;
  updateViewSwitch();
  const bytes = await dictionarySize();
  const box = document.createElement("article");
  box.className = "result dict-ask";
  const download = Object.assign(document.createElement("button"), { type: "button", className: "btn primary", textContent: t("dict_download") });
  const later = Object.assign(document.createElement("button"), { type: "button", className: "btn", textContent: t("dict_later") });
  download.addEventListener("click", () => { store.set(DICT_CONSENT, "1"); convert(); });
  later.addEventListener("click", () => { clearResults(); els.text.focus(); });
  box.append(
    Object.assign(document.createElement("h3"), { textContent: t("dict_title") }),
    Object.assign(document.createElement("p"), { textContent: t("dict_text", { mb: bytes ? Math.round(bytes / 1e6) : 18 }) }),
    Object.assign(document.createElement("div"), { className: "row-buttons" }),
  );
  box.lastChild.append(download, later);
  els.results.classList.remove("stale");
  els.results.replaceChildren(box);
  renderNotes({});
  setStatus("dict_title");
}

// ---- convert -------------------------------------------------------------
const LIVE_LIMIT = 500; // up to this many characters convert while typing
let liveTimer = 0;

/** `silent`: a conversion made while typing, with no "working" message and no disabled button. */
async function convert({ silent = false } = {}) {
  const run = ++state.convertRun;
  const language = currentLanguage();
  const source = state.file ? state.file.text : els.text.value;
  if (!source.trim()) { if (silent) clearResults(); else setStatus("nothing", {}, true); return; }
  const problem = state.file ? null : scriptProblem(language, source);
  if (problem) { setStatus(problem, {}, true); return; }

  if (PHONEMIZED_LANGUAGES.has(language) && !engineReady(language, source)) {
    setStatus("loading_engine");
    try { await ensureEngine(language, source); } catch (error) { showError(new PhonemizerError(error.message)); return; }
    if (run !== state.convertRun) return;
  }
  // Chinese characters and Japanese become pinyin / rōmaji first (the library loads the first time;
  // the Japanese dictionary only after the user agrees), the converter reads the romanization
  let romanized = null;
  if (needsRomanization(language, source)) {
    if (needsDictionary(language, source) && !scriptLoaded(language) && store.get(DICT_CONSENT) !== "1") { await askForDictionary(); return; }
    if (!scriptLoaded(language) && language === "ch") setStatus("loading_pinyin");
    const onStatus = ({ stage, percent }) => { if (run === state.convertRun) setStatus(stage === "download" ? "downloading_dict" : "building_dict", { percent }); };
    // once the dictionary is agreed, kana use it too (particles, spaces)
    try { romanized = await romanize(source, language, { onStatus, useDictionary: store.get(DICT_CONSENT) === "1" }); } catch (error) { showError(error); return; }
    if (run !== state.convertRun) return;
  }
  if (!silent) {
    setStatus("working");
    els.convert.disabled = true;
    await new Promise((resolve) => setTimeout(resolve)); // let "Working…" paint
  }
  try {
    if (run !== state.convertRun) return;
    state.lastSource = { text: romanized ? romanized.text : source, original: romanized ? source : null, romanized, language, options: currentOptions(), file: Boolean(state.file), name: state.file?.name };
    state.lastSingle = state.lastBatch = state.ilCache = null;
    state.batchLimit = BATCH_PAGE;
    els.results.classList.remove("stale");
    state.errorDetail = null;
    rerenderResults();
    if (!state.lastSource) return;
    if (state.errorDetail) return; // rerenderResults reported an error
    syncHash();
    updateViewSwitch();
    if (state.lastBatch && state.view === "all") {
      const failed = state.lastBatch.entries.filter((e) => e.errors.length).length;
      setStatus(failed ? "lines_failed" : "lines_done", { count: failed || state.lastBatch.entries.length }, failed > 0);
    } else {
      setStatus("done");
    }
  } catch (error) {
    showError(error);
  } finally {
    if (!silent || run === state.convertRun) els.convert.disabled = false;
  }
}

const STALE_FILE_LINES = 1000; // a file longer than this is not converted again on every change of language or option

/** Convert again after the language or an option changed, when there is a result to keep up to date. */
function refreshResults() {
  if (!state.lastSource || !(state.file || els.text.value.trim())) return;
  if (state.file && state.file.text.split("\n").length > STALE_FILE_LINES) {
    els.results.classList.add("stale"); // too long to redo at every change: wait for the Convert button
    setStatus("stale_file");
    return;
  }
  convert();
}

// ---- the link ----------------------------------------------------------------
function syncHash() {
  const source = state.lastSource;
  const hash = source && !source.file ? encodeHash({ language: source.language, text: source.original ?? source.text, options: source.options }) : "";
  try { history.replaceState(null, "", hash || `${location.pathname}${location.search}`); } catch { /* not allowed here */ }
}

/** A shared link: put its text, language and options in the form (the saved options change too). */
function applyHash() {
  const shared = decodeHash(location.hash, { languages: LANGUAGES, choices: CHOICES });
  if (!shared) return false;
  els.language.value = shared.language;
  els.text.value = shared.text;
  store.set("vietify.options", JSON.stringify({ ...savedOptions(), ...shared.options }));
  return true;
}

// ---- the sentence view --------------------------------------------------------
let ilTraces = []; // the trace of each sentence, by its position (for the hover cards)

const SPEAKER = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M3 9v6h4l5 4V5L7 9H3zm13.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4z"/></svg>';

/** The button after a source sentence: read that sentence (again: stop). */
function playButton(n) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn play";
  button.innerHTML = SPEAKER;
  button.title = button.ariaLabel = t("speak_sentence");
  button.disabled = !canSpeakIn(state.lastSource.language, state.ilCache.rows[n].original);
  button.addEventListener("click", () => {
    if (state.ilPlaying === n && (state.audio || state.speaking)) { stopSpeech(); return; }
    stopSpeech();
    state.ilPlaying = n;
    setReading(n);
    const row = state.ilCache.rows[n];
    speakText(stripMarkers(row.original).trim(), state.lastSource.language);
  });
  return button;
}

function renderSentences() {
  const rows = ilRows();
  ilTraces = rows.map((r) => r.trace ?? null);
  state.ilSelected = "";
  const lineEl = (cls, tokens, trace, playFor = null) => {
    const row = document.createElement("div");
    row.className = `line ${cls}`;
    const text = document.createElement("span");
    text.className = "text";
    tokens.forEach((token, i) => {
      if (i && !token.tight) text.append(" ");
      const w = document.createElement("span");
      w.className = "w";
      if (token.group !== null) w.dataset.g = token.group;
      if (trace && token.a !== undefined && cls !== "src") {
        w.append(cls === "ipa" ? ipaSlice(trace, token.a, token.b) : columnSlice(trace[cls], token.a, token.b));
      } else {
        w.textContent = cls === "rom" ? stripMarks(token.text) : token.text; // no invisible mark in what can be copied
      }
      text.append(w);
    });
    const label = cls === "src" ? t("tag_src") : cls === "rom" ? t(romKey("tag_rom")) : modeLabel(cls);
    row.append(Object.assign(document.createElement("span"), { className: `tag ${cls}`, textContent: label }), text);
    if (cls === "src" && playFor !== null) text.append(playButton(playFor));
    return row;
  };
  const card = document.createElement("article");
  card.className = "result sentences";
  card.append(...rows.map((r, n) => {
    const pair = document.createElement("div");
    pair.className = "pair";
    pair.dataset.i = n;
    pair.dataset.scope = "1";
    pair.tabIndex = 0; // Tab to a sentence, Enter reads it
    pair.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.target.closest("button")) return;
      event.preventDefault();
      pair.querySelector(".play")?.click();
    });
    const romanized = r.romanized !== undefined; // Chinese characters, then their pinyin (the aligned row), then the converted lines
    if (r.error) {
      pair.append(lineEl("src", [{ text: r.original, group: null }], null, n));
      pair.append(Object.assign(document.createElement("div"), { className: "err", textContent: r.error }));
    } else if (romanized) {
      pair.append(lineEl("src", r.origin ?? [{ text: r.original, group: null }], null, n), lineEl("rom", r.src, null), ...visible(state.orderCompare).map((mode) => lineEl(mode, r[mode], r.trace)));
    } else {
      pair.append(lineEl("src", r.src, null, n), ...visible(state.orderCompare).map((mode) => lineEl(mode, r[mode], r.trace)));
    }
    return pair;
  }));
  els.results.replaceChildren(card);
  bindExplainer(null);
  renderNotes({ warnings: rows.flatMap((r) => r.warnings ?? []) });
  updateSpeakButton();
}

/** The source text of the highlighted sentences: the exact part where the source line is touched, else the sentence. */
function selectedSource(range) {
  if (!els.results.contains(range.commonAncestorContainer)) return "";
  const probe = document.createRange();
  const pieces = [];
  for (const pair of els.results.querySelectorAll(".pair")) {
    if (!range.intersectsNode(pair)) continue;
    const source = pair.querySelector(".line.src .text");
    let piece = "";
    if (range.intersectsNode(source)) {
      probe.selectNodeContents(source);
      const cut = range.cloneRange();
      if (range.compareBoundaryPoints(Range.START_TO_START, probe) < 0) cut.setStart(probe.startContainer, probe.startOffset);
      if (range.compareBoundaryPoints(Range.END_TO_END, probe) > 0) cut.setEnd(probe.endContainer, probe.endOffset);
      piece = cut.toString().trim();
    }
    pieces.push(piece || source.textContent);
  }
  return pieces.join("\n");
}

// Selecting words in any line lights up the corresponding words in the other lines (of that sentence, or of the text).
function syncSelection() {
  els.results.querySelectorAll(".w.hl").forEach((w) => w.classList.remove("hl"));
  const sel = getSelection();
  if (state.view === "sentences" && state.lastSource) {
    // a click on a button drops the selection from the page, not the one we keep for speaking
    if (sel.rangeCount && !sel.isCollapsed) {
      const picked = selectedSource(sel.getRangeAt(0));
      if (picked) { state.ilSelected = picked; state.pickFrom = "results"; }
    } else if (sel.rangeCount && els.results.contains(sel.anchorNode)) {
      state.ilSelected = "";
    }
    updateSpeakButton();
  }
  if (!sel.rangeCount || sel.isCollapsed) return;
  const range = sel.getRangeAt(0);
  const probe = document.createRange();
  for (const scope of els.results.querySelectorAll("[data-scope]")) {
    const words = [...scope.querySelectorAll(".w[data-g]")];
    const groups = new Set();
    for (const w of words) {
      probe.selectNodeContents(w);
      // strict overlap: selection ends after the word starts and starts before it ends
      if (range.compareBoundaryPoints(Range.START_TO_END, probe) > 0 && range.compareBoundaryPoints(Range.END_TO_START, probe) < 0) {
        groups.add(w.dataset.g);
      }
    }
    if (groups.size) words.forEach((w) => w.classList.toggle("hl", groups.has(w.dataset.g)));
  }
}
document.addEventListener("selectionchange", syncSelection);

// ---- files ---------------------------------------------------------------
async function loadFile(file) {
  if (!file) return;
  let text;
  try {
    text = await file.text();
    if (text.includes("�")) throw new Error("not utf-8");
  } catch {
    setStatus("file_read_failed", {}, true);
    return;
  }
  state.file = { name: file.name, text: text.replace(/^﻿/, "") };
  els.text.value = state.file.text;
  applyFileModeUi();
  renderInputHelp();
  setStatus(file.size > 2_000_000 ? "file_too_large" : "file_mode", { mb: (file.size / 1e6).toFixed(1) });
}

function clearFile() {
  state.file = null;
  els.text.value = "";
  els.file.value = "";
  applyFileModeUi();
  renderInputHelp();
  clearResults();
}

// ---- speech --------------------------------------------------------------
/** The part of the input that is highlighted, or "" (the textarea keeps its selection when it loses focus). */
function inputSelection() {
  const { selectionStart: a, selectionEnd: b, value } = els.text;
  return a === b ? "" : value.slice(a, b).trim();
}

/** Chinese and Japanese are read from the original script: a browser voice reads it well, pinyin and romaji badly, and eSpeak has no voice for them here. */
const READ_FROM_ORIGINAL = new Set(["ch", "ja"]);
const canSpeakIn = (language, text = "") => language in VOICES || (webSpeech.canSpeak(language) && (!READ_FROM_ORIGINAL.has(language) || hasOriginalScript(language, text)));

/** The text to read instead of everything: the highlighted source text of the sentence view, else the highlight in the input. */
function speechSelection() {
  return state.view === "sentences" && state.pickFrom === "results" && state.ilSelected ? state.ilSelected : inputSelection();
}

function updateSpeakButton() {
  const playing = Boolean(state.audio) || state.speaking;
  els.speak.setAttribute("aria-pressed", String(playing));
  els.speakLabel.textContent = playing ? t("stop") : speechSelection() ? t("speak_selection") : t("speak");
  const language = currentLanguage();
  els.speak.disabled = !canSpeakIn(language, speechSelection() || els.text.value);
  els.speak.title = !els.speak.disabled ? "" : READ_FROM_ORIGINAL.has(language) && webSpeech.canSpeak(language) ? t(`no_voice_${language}`) : t("no_voice");
}

/** Mark the sentence being read in the sentence view (null: none). */
function setReading(n) {
  els.results.querySelectorAll(".pair.reading").forEach((pair) => pair.classList.remove("reading"));
  const pair = n === null || n === undefined ? null : els.results.querySelector(`.pair[data-i="${n}"]`);
  if (!pair) return;
  pair.classList.add("reading");
  pair.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

function stopSpeech() {
  state.ilPlaying = null;
  setReading(null);
  if (state.speaking) { state.speaking = false; webSpeech.stop(); updateSpeakButton(); }
  if (!state.audio) return;
  const { ctx, source } = state.audio;
  state.audio = null;
  try { source.onended = null; source.stop(); } catch { /* already stopped */ }
  ctx.close().catch(() => {});
  updateSpeakButton();
}

async function speakWithBrowser(text, language, track = false) {
  const mine = ++speechRun;
  state.speaking = true;
  updateSpeakButton();
  setStatus("speaking_voice", { language: LANGUAGE_NAMES[state.ui][language], voice: webSpeech.voiceFor(language).name });
  try {
    await webSpeech.speak(text, language, track ? setReading : null);
    if (state.statusKey === "speaking_voice") setStatus("ready");
  } catch (error) {
    console.error(error);
    if (mine !== speechRun) return;
    state.speaking = false;
    // offline or blocked voice: read it with eSpeak instead (decision 3), when it has this language
    if (language in VOICES) { await speakWithEspeak(text, language); setStatus("speech_fallback", { error: error.message }, true); }
    else setStatus("speech_failed", { error: error.message }, true);
  } finally {
    if (mine === speechRun) { state.speaking = false; state.ilPlaying = null; setReading(null); updateSpeakButton(); } // not a newer run's state
  }
}

async function speakWithEspeak(text, language) {
  if (!engineReady(language, text)) {
    setStatus("loading_engine");
    try { await ensureEngine(language, text); } catch (error) { setStatus("engine_failed", { error: error.message }, true); return; }
  }
  try {
    state.engine.setLanguage(language);
    const { samples, sampleRate } = state.engine.synthesize(text);
    if (!samples.length) throw new Error("no audio");
    const ctx = new AudioContext({ sampleRate });
    const buffer = ctx.createBuffer(1, samples.length, sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) channel[i] = samples[i] / 32768;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.onended = stopSpeech;
    state.audio = { ctx, source };
    source.start();
    updateSpeakButton();
    setStatus("speaking", { language: LANGUAGE_NAMES[state.ui][language] });
  } catch (error) {
    console.error(error);
    setStatus("speech_failed", { error: error.message }, true);
  }
}

/** Read aloud: the highlighted part (of the input, or of the sentence view) if there is one, else all the text; always the original text. */
async function toggleSpeech() {
  if (state.audio || state.speaking) { stopSpeech(); return; }
  state.ilPlaying = null;
  const picked = speechSelection();
  await speakText(stripMarkers(picked || els.text.value).trim(), currentLanguage(), { track: state.view === "sentences" && !picked });
}

/** `track`: light up the sentence being read in the sentence view (only when all the text is read). */
async function speakText(text, language, { track = false } = {}) {
  if (!text) { setStatus("paste_to_hear"); return; }
  if (webSpeech.canSpeak(language)) await speakWithBrowser(text, language, track);
  else if (language in VOICES) await speakWithEspeak(text, language);
  else setStatus("speech_failed", { error: t("no_voice") }, true);
}

// ---- the guide drawer -----------------------------------------------------
const bindExplainer = createExplainer([els.results], openGuide, (node) => ilTraces[node.closest(".pair")?.dataset.i], t);

function openGuide(file = "chung.html", anchor = "") {
  const url = `guide/${file}`;
  els.guideFrame.src = `${url}?embed=1${anchor ? `#${anchor}` : ""}`;
  els.guideLink.href = `${url}${anchor ? `#${anchor}` : ""}`;
  els.guide.hidden = false;
  els.guideClose.focus();
}
function closeGuide() { els.guide.hidden = true; els.guideFrame.removeAttribute("src"); }
els.guideOpen.addEventListener("click", () => openGuide());
els.guideClose.addEventListener("click", closeGuide);
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (!els.guide.hidden) closeGuide();
  else if (state.audio || state.speaking) stopSpeech();
});

// ---- wiring --------------------------------------------------------------
els.uiLanguage.replaceChildren(...Object.entries(UI_LANGUAGES).map(([v, name]) => new Option(name, v, false, v === state.ui)));
els.uiLanguage.addEventListener("change", () => {
  state.ui = els.uiLanguage.value;
  store.set("vietify.ui", state.ui);
  renderStaticText();
});
els.convert.addEventListener("click", convert);
els.text.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); convert(); } });
els.language.addEventListener("change", () => { stopSpeech(); updateSpeakButton(); renderOptions(); renderInputHelp(); store.set("vietify.lang", currentLanguage()); preloadEngine(); refreshResults(); });
els.speak.addEventListener("click", toggleSpeech);
for (const type of ["select", "keyup", "mouseup", "focus"]) {
  els.text.addEventListener(type, () => { state.pickFrom = "input"; updateSpeakButton(); });
}
// converting while typing: short text, after a pause; longer text waits for the button
els.text.addEventListener("input", () => {
  state.pickFrom = "input";
  updateSpeakButton();
  renderInputHelp();
  if (state.file) return;
  clearTimeout(liveTimer);
  const text = els.text.value;
  if (!text.trim()) { clearResults(); return; }
  if (text.length > LIVE_LIMIT) { els.results.classList.toggle("stale", Boolean(state.lastSource)); return; }
  liveTimer = setTimeout(() => convert({ silent: true }), 400);
});
els.results.addEventListener("mouseover", (event) => {
  if (event.buttons || !event.target.closest?.(".u") || store.get("vietify.hoverSeen") === "1") return;
  store.set("vietify.hoverSeen", "1");
  els.hoverHint.hidden = true;
});
els.viewSwitch.addEventListener("click", (event) => {
  const view = event.target.closest("button")?.dataset.view;
  if (!view || view === state.view) return;
  stopSpeech();
  state.view = view;
  store.set("vietify.view", view);
  renderModeChips();
  rerenderResults();
});
els.copyLink.addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(location.href); } catch { return; }
  els.copyLink.textContent = t("link_copied");
  setTimeout(() => { els.copyLink.textContent = t("copy_link"); }, 1200);
});
els.browse.addEventListener("click", () => els.file.click());
els.file.addEventListener("change", () => loadFile(els.file.files[0]));
els.textClear.addEventListener("click", () => {
  if (state.file) clearFile();
  else {
    els.text.value = "";
    renderInputHelp();
    updateSpeakButton();
    clearResults();
  }
  els.text.focus();
});
for (const type of ["dragenter", "dragover"]) {
  els.drop.addEventListener(type, (e) => { e.preventDefault(); els.drop.classList.add("over"); });
}
for (const type of ["dragleave", "drop"]) {
  els.drop.addEventListener(type, (e) => { e.preventDefault(); els.drop.classList.remove("over"); });
}
els.drop.addEventListener("drop", (e) => loadFile(e.dataTransfer?.files?.[0]));

webSpeech.refresh().then(updateSpeakButton);
if (webSpeech.available) speechSynthesis.addEventListener("voiceschanged", () => webSpeech.refresh().then(updateSpeakButton));

els.convertHint.textContent = convertShortcut();
els.convertHint.hidden = !els.convertHint.textContent;

renderStaticText();
const savedLanguage = store.get("vietify.lang");
if (LANGUAGES.includes(savedLanguage)) els.language.value = savedLanguage;
const shared = applyHash(); // a shared link beats the saved language
renderOptions();
renderInputHelp();
updateSpeakButton();
setStatus("ready");
// the eSpeak engine and the data of the selected language load when the browser is idle (not on a slow
// connection, not for a language eSpeak does not read), or when a conversion needs them
preloadEngine();
if (shared) convert();

// keep the engine and the page for the next visit, and offline
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
