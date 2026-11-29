import { loadEspeak, VOICES } from "../espeak/engine.js";
import { createWebSpeech, stripMarkers } from "../speech/webspeech.js";
import { LANGUAGES, PHONEMIZED_LANGUAGES, formatBatch, processLines, textToVietify, textToVietifyAll, textToVietifyTrace } from "../api.js";
import { columnContent, createExplainer, ipaContent } from "./explain-ui.js";
import { interleaveRows } from "./interleave.js";
import { DEFAULT_UI_LANGUAGE, LANGUAGE_NAMES, MODES, OPTION_LABELS, UI_LANGUAGES, translate } from "./i18n.js";
import { getLanguage } from "../core/languages.js";
import { CHOICES, DEFAULTS } from "../core/options.js";

// an option belongs to the languages of the family its name starts with (`fr.liaison` -> French)
const optionApplies = (name, language) => getLanguage(language).family === name.split(".")[0];

const $ = (id) => document.getElementById(id);
const els = {
  text: $("text"), language: $("language"), modes: $("modes"), convert: $("convert"),
  status: $("status"), results: $("results"), notes: $("notes"), speak: $("speak"),
  speakLabel: $("speak-label"), file: $("file"), browse: $("browse"), clear: $("clear"),
  fileLabel: $("file-label"), explain: $("explain"), guide: $("guide-drawer"), guideFrame: $("guide-frame"), guideClose: $("guide-close"), guideOpen: $("guide-open"), guideTitle: $("guide-title"), guideLink: $("guide-link"), langOptions: $("lang-options"), ilOpen: $("interleave-open"), ilQuit: $("interleave-quit"), il: $("interleave"), ilBody: $("interleave-body"), drop: $("drop"), uiLanguage: $("ui-language"),
};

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
}

// ---- engine --------------------------------------------------------------
function ensureEngine() {
  state.enginePromise ??= loadEspeak().then(
    (engine) => { state.engine = engine; return engine; },
    (error) => { state.engineError = error; throw error; },
  );
  return state.enginePromise;
}

// ---- rendering of static controls ----------------------------------------
function currentLanguage() { return els.language.value; }
function currentMode() { return els.modes.querySelector("input:checked")?.value ?? "all"; }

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
      });
      field.append(label, select);
      return field;
    });
  els.langOptions.replaceChildren(...fields);
  els.langOptions.hidden = fields.length === 0;
}

function renderStaticText() {
  document.documentElement.lang = state.ui;
  document.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = t(el.dataset.i18n); });
  els.text.placeholder = t("text_placeholder");

  const language = currentLanguage() || "en-us";
  els.language.replaceChildren(
    ...LANGUAGES.map((code) => new Option(LANGUAGE_NAMES[state.ui][code], code, false, code === language)),
  );

  const mode = currentMode();
  els.modes.replaceChildren(
    ...Object.entries(MODES).map(([value, [emoji, en, vi]]) => {
      const label = document.createElement("label");
      label.className = "mode";
      const input = Object.assign(document.createElement("input"), {
        type: "radio", name: "mode", value, checked: value === mode,
      });
      label.append(input, document.createTextNode(`${emoji} ${state.ui === "vi" ? vi : en}`));
      return label;
    }),
  );
  renderOptions();
  applyFileModeUi();
  updateSpeakButton();
  if (state.statusKey) setStatus(state.statusKey, state.statusValues, state.statusIsError);
  if (!els.il.hidden && state.lastSource) renderInterleave();
  if (state.lastBatch) renderBatch(state.lastBatch);
  else if (state.lastSingle) renderSingle(state.lastSingle);
}

function applyFileModeUi() {
  els.modes.classList.toggle("disabled", Boolean(state.file));
  els.modes.querySelectorAll("input").forEach((i) => { i.disabled = Boolean(state.file); });
  els.fileLabel.textContent = state.file ? t("file_label", { name: state.file.name }) : t("drop_hint");
  els.text.readOnly = Boolean(state.file);
}

// ---- results -------------------------------------------------------------
function resultBox(titleKeyOrText, value, { emoji, content } = {}) {
  const box = document.createElement("article");
  box.className = "result";
  const head = document.createElement("div");
  head.className = "row-head";
  const h = document.createElement("h3");
  h.textContent = `${emoji ? emoji + " " : ""}${titleKeyOrText}`;
  const copy = document.createElement("button");
  copy.type = "button";
  copy.className = "btn";
  copy.textContent = t("copy");
  copy.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(value); } catch { selectText(out); }
    copy.textContent = t("copied");
    setTimeout(() => { copy.textContent = t("copy"); }, 1200);
  });
  head.append(h, copy);
  const out = document.createElement("output");
  if (content) {
    out.append(content);
    out.classList.add("explained");
    out.tabIndex = 0;
  } else {
    out.textContent = value;
  }
  box.append(head, out);
  return box;
}

function selectText(node) {
  const range = document.createRange();
  range.selectNodeContents(node);
  const selection = getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

function renderNotes({ warnings = [], errors = [] }) {
  const uniqueWarnings = [...new Set(warnings.map((w) => w.message ?? w))];
  els.notes.hidden = !uniqueWarnings.length && !errors.length;
  els.notes.classList.toggle("has-errors", errors.length > 0);
  els.notes.replaceChildren();
  for (const [key, items] of [["errors", errors], ["warnings", uniqueWarnings]]) {
    if (!items.length) continue;
    const h = document.createElement("h2");
    h.textContent = t(key);
    const ul = document.createElement("ul");
    ul.replaceChildren(...items.slice(0, 50).map((text) => Object.assign(document.createElement("li"), { textContent: text })));
    els.notes.append(h, ul);
  }
}

function renderSingle(single) {
  state.lastSingle = single;
  state.lastBatch = null;
  const { trace } = single;
  const boxes = single.rows.map(({ mode, value }) =>
    resultBox(mode === "ipa" ? t("result_ipa") : mode === "native" ? t("result_native") : t("result_close"), value, {
      emoji: MODES[mode][0],
      content: trace ? (mode === "ipa" ? ipaContent(trace) : columnContent(trace[mode])) : null,
    }),
  );
  els.results.replaceChildren(...boxes);
  bindExplainer(trace ?? null);
  renderNotes({ warnings: single.warnings });
}

function renderBatch(batch) {
  state.lastBatch = batch;
  state.lastSingle = null;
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

  const LIMIT = 200;
  for (const entry of batch.entries.slice(0, LIMIT)) {
    const line = document.createElement("div");
    line.className = "batch-line";
    const src = document.createElement("p");
    src.className = "src";
    src.textContent = `${t("line", { n: entry.line })}: ${entry.text}`;
    const dl = document.createElement("dl");
    for (const [label, value] of [["IPA", entry.ipa], [t("result_native"), entry.native], [t("result_close"), entry.close]]) {
      const dt = Object.assign(document.createElement("dt"), { textContent: label });
      const dd = Object.assign(document.createElement("dd"), { textContent: value });
      dl.append(dt, dd);
    }
    line.append(src, dl);
    box.append(line);
  }
  if (batch.entries.length > LIMIT) {
    box.append(Object.assign(document.createElement("p"), {
      className: "muted", textContent: `… +${batch.entries.length - LIMIT}`,
    }));
  }
  els.results.replaceChildren(box);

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

// ---- convert -------------------------------------------------------------
async function convert() {
  const language = currentLanguage();
  const source = state.file ? state.file.text : els.text.value;
  if (!source.trim()) { setStatus("nothing", {}, true); return; }

  if (PHONEMIZED_LANGUAGES.has(language) && !state.engine) {
    setStatus("loading_engine");
    try { await ensureEngine(); } catch (error) { setStatus("engine_failed", { error: error.message }, true); return; }
  }
  setStatus("working");
  els.convert.disabled = true;
  await new Promise((resolve) => setTimeout(resolve)); // let "Working…" paint
  try {
    if (state.file) {
      const entries = processLines(source, language, state.engine, currentOptions());
      const failed = entries.filter((e) => e.errors.length).length;
      renderBatch({ name: state.file.name, entries, output: formatBatch(entries) });
      state.lastSource = { text: source, language, options: currentOptions() };
      els.ilOpen.hidden = false;
      setStatus(failed ? "lines_failed" : "lines_done", { count: failed || entries.length }, failed > 0);
    } else {
      const mode = currentMode();
      let rows, warnings;
      let trace = null;
      if (mode === "all") {
        const explain = els.explain.checked;
        const all = explain
          ? textToVietifyTrace(source, language, state.engine, currentOptions())
          : textToVietifyAll(source, language, state.engine, currentOptions());
        if (explain) trace = all;
        const text = (column) => (typeof column === "string" ? column : column.text);
        rows = [{ mode: "ipa", value: text(all.ipa) }, { mode: "native", value: text(all.native) }, { mode: "close", value: text(all.close) }];
        warnings = all.warnings;
      } else {
        const one = textToVietify(source, language, mode, state.engine, currentOptions());
        rows = [{ mode, value: one.output }];
        warnings = one.warnings;
      }
      renderSingle({ rows, warnings, trace });
      state.lastSource = { text: source, language, options: currentOptions() };
      els.ilOpen.hidden = false;
      setStatus("done");
    }
  } catch (error) {
    console.error(error);
    setStatus("failed", { error: error.message }, true);
  } finally {
    els.convert.disabled = false;
  }
}

// ---- sentence-by-sentence comparison ---------------------------------------
let ilOpener = null;
function renderInterleave() {
  const { text, language, options } = state.lastSource;
  const rows = interleaveRows(text, language, state.engine, options);
  const lineEl = (cls, tokens) => {
    const row = document.createElement("div");
    row.className = "line";
    const text = document.createElement("span");
    text.className = "text";
    tokens.forEach(({ text: word, group }, i) => {
      if (i) text.append(" ");
      const w = document.createElement("span");
      w.className = "w";
      if (group !== null) w.dataset.g = group;
      w.textContent = word;
      text.append(w);
    });
    row.append(Object.assign(document.createElement("span"), { className: `tag ${cls}`, textContent: t(`tag_${cls}`) }), text);
    return row;
  };
  els.ilBody.replaceChildren(...rows.map((r) => {
    const pair = document.createElement("div");
    pair.className = "pair";
    if (r.error) {
      pair.append(lineEl("src", [{ text: r.original, group: null }]));
      pair.append(Object.assign(document.createElement("div"), { className: "err", textContent: r.error }));
    } else {
      pair.append(lineEl("src", r.src), lineEl("ipa", r.ipa), lineEl("close", r.close), lineEl("native", r.native));
    }
    return pair;
  }));
}
function openInterleave() {
  if (!state.lastSource) return;
  ilOpener = document.activeElement;
  renderInterleave();
  els.il.hidden = false;
  document.body.classList.add("noscroll");
  els.ilBody.scrollTop = 0;
  els.ilQuit.focus();
}
function closeInterleave() {
  els.il.hidden = true;
  document.body.classList.remove("noscroll");
  ilOpener?.focus?.();
}
// Selecting words in any line highlights the corresponding words in all lines of that sentence.
function syncSelection() {
  els.ilBody.querySelectorAll(".w.hl").forEach((w) => w.classList.remove("hl"));
  const sel = getSelection();
  if (els.il.hidden || !sel.rangeCount || sel.isCollapsed) return;
  const range = sel.getRangeAt(0);
  const probe = document.createRange();
  for (const pair of els.ilBody.querySelectorAll(".pair")) {
    const words = [...pair.querySelectorAll(".w[data-g]")];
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
els.ilOpen.addEventListener("click", openInterleave);
els.ilQuit.addEventListener("click", closeInterleave);
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !els.il.hidden) closeInterleave(); });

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
  setStatus(file.size > 2_000_000 ? "file_too_large" : "file_mode", { mb: (file.size / 1e6).toFixed(1) });
}

function clearFile() {
  state.file = null;
  state.lastBatch = null;
  els.text.value = "";
  els.file.value = "";
  applyFileModeUi();
  setStatus("ready");
}

// ---- speech --------------------------------------------------------------
function updateSpeakButton() {
  const playing = Boolean(state.audio) || state.speaking;
  els.speak.setAttribute("aria-pressed", String(playing));
  els.speakLabel.textContent = playing ? t("stop") : t("speak");
  els.speak.disabled = !(currentLanguage() in VOICES || webSpeech.canSpeak(currentLanguage()));
  els.speak.title = els.speak.disabled ? t("no_voice") : "";
}

function stopSpeech() {
  if (state.speaking) { state.speaking = false; webSpeech.stop(); updateSpeakButton(); }
  if (!state.audio) return;
  const { ctx, source } = state.audio;
  state.audio = null;
  try { source.onended = null; source.stop(); } catch { /* already stopped */ }
  ctx.close().catch(() => {});
  updateSpeakButton();
}

async function speakWithBrowser(text, language) {
  const mine = ++speechRun;
  state.speaking = true;
  updateSpeakButton();
  setStatus("speaking_voice", { language: LANGUAGE_NAMES[state.ui][language], voice: webSpeech.voiceFor(language).name });
  try {
    await webSpeech.speak(text, language);
    if (state.statusKey === "speaking_voice") setStatus("ready");
  } catch (error) {
    console.error(error);
    if (mine !== speechRun) return;
    state.speaking = false;
    // offline or blocked voice: read it with eSpeak instead (decision 3), when it has this language
    if (language in VOICES) { await speakWithEspeak(text, language); setStatus("speech_fallback", { error: error.message }, true); }
    else setStatus("speech_failed", { error: error.message }, true);
  } finally {
    if (mine === speechRun) { state.speaking = false; updateSpeakButton(); } // not a newer run's state
  }
}

async function speakWithEspeak(text, language) {
  if (!state.engine) {
    setStatus("loading_engine");
    try { await ensureEngine(); } catch (error) { setStatus("engine_failed", { error: error.message }, true); return; }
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

async function toggleSpeech() {
  if (state.audio || state.speaking) { stopSpeech(); return; }
  const text = stripMarkers(els.text.value).trim();
  if (!text) { setStatus("paste_to_hear"); return; }
  const language = currentLanguage();
  if (webSpeech.canSpeak(language)) await speakWithBrowser(text, language);
  else await speakWithEspeak(text, language);
}

// ---- the guide drawer and the explain toggle -----------------------------------------------------
const bindExplainer = createExplainer(els.results, openGuide);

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
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !els.guide.hidden) closeGuide(); });

els.explain.checked = store.get("vietify.explain") !== "0";
els.explain.addEventListener("change", () => {
  store.set("vietify.explain", els.explain.checked ? "1" : "0");
  if (state.lastSource && state.lastSingle && currentMode() === "all") convert();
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
els.language.addEventListener("change", () => { stopSpeech(); updateSpeakButton(); renderOptions(); store.set("vietify.lang", currentLanguage()); });
els.speak.addEventListener("click", toggleSpeech);
els.browse.addEventListener("click", () => els.file.click());
els.file.addEventListener("change", () => loadFile(els.file.files[0]));
els.clear.addEventListener("click", clearFile);
for (const type of ["dragenter", "dragover"]) {
  els.drop.addEventListener(type, (e) => { e.preventDefault(); els.drop.classList.add("over"); });
}
for (const type of ["dragleave", "drop"]) {
  els.drop.addEventListener(type, (e) => { e.preventDefault(); els.drop.classList.remove("over"); });
}
els.drop.addEventListener("drop", (e) => loadFile(e.dataTransfer?.files?.[0]));

webSpeech.refresh().then(updateSpeakButton);
if (webSpeech.available) speechSynthesis.addEventListener("voiceschanged", () => webSpeech.refresh().then(updateSpeakButton));

const savedLanguage = store.get("vietify.lang");
renderStaticText();
if (LANGUAGES.includes(savedLanguage)) { els.language.value = savedLanguage; updateSpeakButton(); renderOptions(); }
setStatus("loading_engine");
ensureEngine().then(
  () => { if (state.statusKey === "loading_engine") setStatus("ready"); },
  (error) => setStatus("engine_failed", { error: error.message }, true),
);
