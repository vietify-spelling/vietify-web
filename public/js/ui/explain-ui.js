// The "explain on hover" view: the IPA line and the spelling lines are built from the trace
// (pipeline.textToVietifyTrace), so hovering a sound shows what it became and why.

import { loadGuide, recordsFor, sliceIpa, sliceParts, specialRecord } from "./explain.js";

const OUTPUT_MODES = ["close", "native"]; // the spelling lines a card compares (IPA is the sound itself)

const span = (text, keys, epen = false) => {
  const node = document.createElement("span");
  node.className = "u";
  node.dataset.k = keys.join(" ");
  node.tabIndex = -1;
  if (epen) node.dataset.epen = "1";
  node.textContent = text;
  return node;
};

/** The IPA line: every unit a span, the rest (stress marks, punctuation, spaces) plain text. */
export function ipaContent(trace) {
  const fragment = document.createDocumentFragment();
  const { text, units } = trace.ipa;
  let at = 0;
  for (const unit of units) {
    if (unit.a < at) continue; // overlapping span: keep the first
    if (unit.a > at) fragment.append(text.slice(at, unit.a));
    fragment.append(span(text.slice(unit.a, unit.b), [unit.key]));
    at = unit.b;
  }
  fragment.append(text.slice(at));
  return fragment;
}

/** A spelling line: every part with unit keys a span. */
export function columnContent(column) {
  const fragment = document.createDocumentFragment();
  for (const part of column.parts) {
    if (part.keys.length || part.epen) fragment.append(span(part.t, part.keys, part.epen));
    else fragment.append(part.t);
  }
  return fragment;
}

/** Pieces { t, keys, epen } -> text and unit spans. */
function piecesContent(pieces) {
  const fragment = document.createDocumentFragment();
  for (const piece of pieces) {
    if (piece.keys.length || piece.epen) fragment.append(span(piece.t, piece.keys, piece.epen));
    else fragment.append(piece.t);
  }
  return fragment;
}

/** One word of the IPA line (the text between offsets a and b), its sounds as spans. */
export const ipaSlice = (trace, a, b) => piecesContent(sliceIpa(trace.ipa, a, b));

/** One word of a spelling line (offsets a and b of its text), its parts as spans. */
export const columnSlice = (column, a, b) => piecesContent(sliceParts(column.parts, a, b));

// ---- the card ---------------------------------------------------------------------------------

let tip = null;
let hideTimer = 0;

function ensureTip() {
  if (tip) return tip;
  tip = document.createElement("div");
  tip.className = "tip";
  tip.setAttribute("role", "tooltip");
  tip.hidden = true;
  tip.addEventListener("mouseenter", () => clearTimeout(hideTimer));
  tip.addEventListener("mouseleave", () => scheduleHide());
  document.body.append(tip);
  return tip;
}

function scheduleHide() {
  clearTimeout(hideTimer);
  hideTimer = setTimeout(hideTip, 160);
}

function hideTip() {
  if (tip) tip.hidden = true;
  document.querySelectorAll(".u.hl").forEach((n) => n.classList.remove("hl"));
}

/** What a mode wrote for a unit: the text of the parts that come from it ("" when it wrote nothing). */
function writtenFor(trace, mode, key) {
  const pieces = [];
  for (const part of trace[mode].parts) {
    if (part.keys.includes(key) && pieces.at(-1) !== part.t) pieces.push(part.t);
  }
  return pieces.join("");
}

function recordHtml(record, t) {
  const note = record.cls === "adapted" ? `<p class="tip-note">${t("u_adapted_note")}</p>` : "";
  const badge = record.cls === "general" ? "" : `<span class="badge ${record.cls}">${t(record.cls === "adapted" ? "u_adapted" : "u_matched")}</span>`;
  return `<div class="tip-record">${badge}${note}<p class="tip-sum">${record.summary}</p>`
    + `<button type="button" class="tip-more" data-file="${record.file}" data-anchor="${record.anchor}">${record.id} ›</button></div>`;
}

function cardHtml(trace, index, keys, epen, t) {
  const rows = [];
  if (epen) {
    const record = specialRecord(index, "epen");
    rows.push(`<div class="tip-unit"><strong>ơ</strong> <span class="muted">${t("u_epen")}</span></div>`
      + (record ? recordHtml(record, t) : ""));
  }
  for (const key of keys.slice(0, 2)) {
    const unit = trace.ipa.units.find((u) => u.key === key);
    if (!unit) continue;
    const shown = trace.ipa.text.slice(unit.a, unit.b);
    const outputs = OUTPUT_MODES.map((mode) => {
      const written = writtenFor(trace, mode, key);
      return `<span class="tip-out c-${mode}"><small>${t(`tag_${mode}`)}</small> ${written ? `<b>${escapeHtml(written)}</b>` : `<em>${t("u_dropped")}</em>`}</span>`;
    });
    const records = index ? recordsFor(index, unit) : [];
    const shownRecords = records.slice(0, 2).map((r) => recordHtml(r, t)).join("");
    const more = records.length > 2 ? `<p class="muted">+${records.length - 2}</p>` : "";
    const none = records.length || !index ? "" : `<p class="muted">${t("u_no_record")}</p>`;
    rows.push(`<div class="tip-unit"><b class="c-ipa">${escapeHtml(shown)}</b> → ${outputs.join(" ")}</div>${shownRecords}${more}${none}`);
  }
  return rows.join('<hr class="tip-sep">');
}

const escapeHtml = (text) => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

function place(card, target) {
  card.hidden = false;
  card.style.left = "0px";
  card.style.top = "0px";
  const rect = target.getBoundingClientRect();
  const width = card.offsetWidth;
  const height = card.offsetHeight;
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
  const below = rect.bottom + 6;
  const top = below + height > window.innerHeight - 8 && rect.top - height - 6 > 8 ? rect.top - height - 6 : below;
  card.style.left = `${left}px`;
  card.style.top = `${top}px`;
}

// ---- wiring -------------------------------------------------------------------------------------

/**
 * Make the units inside `roots` answer to hover, focus and tap. Returns `bind(trace)`: call it
 * each time the main lines are rebuilt from a trace (or with null when they are plain text).
 * `traceFor(node)` gives the trace of a unit in a root with several sentences (the comparison);
 * without it every unit belongs to the bound trace. Units that share a key are highlighted
 * together inside the nearest `[data-scope]` (one sentence), or inside the root.
 * `t(key)` gives the card's text in the interface language. `openGuide(file, anchor)` shows a section of the guide.
 */
export function createExplainer(roots, openGuide, traceFor = null, t = (key) => key) {
  let current = null; // the trace bound to the main lines
  let index = null;
  loadGuide().then((loaded) => { index = loaded; });
  const list = Array.isArray(roots) ? roots : [roots];

  const bind = (trace) => {
    hideTip();
    current = trace ?? null;
  };

  const traceOf = (node) => (traceFor ? traceFor(node) : null) ?? current;
  const scopeOf = (node) => node.closest("[data-scope]") ?? node.closest("[data-explain-root]") ?? document;

  const show = (node) => {
    const trace = traceOf(node);
    if (!trace) return;
    clearTimeout(hideTimer);
    document.querySelectorAll(".u.hl").forEach((n) => n.classList.remove("hl"));
    const keys = node.dataset.k.split(" ").filter(Boolean);
    scopeOf(node).querySelectorAll(".u").forEach((other) => {
      const own = other.dataset.k.split(" ");
      if (keys.some((key) => own.includes(key))) other.classList.add("hl");
    });
    const card = ensureTip();
    card.innerHTML = cardHtml(trace, index, keys, Boolean(node.dataset.epen), t);
    place(card, node);
  };

  for (const root of list) {
    root.dataset.explainRoot = "1";
    root.addEventListener("mouseover", (event) => {
      if (event.buttons) return; // a button is down: the user is selecting text, no card in the way
      const node = event.target.closest?.(".u");
      if (node) show(node);
    });
    root.addEventListener("mousedown", () => hideTip());
    root.addEventListener("mouseout", (event) => {
      if (event.target.closest?.(".u")) scheduleHide();
    });
    root.addEventListener("click", (event) => {
      if (!getSelection().isCollapsed) return; // the click ended a selection
      const node = event.target.closest?.(".u");
      if (node) show(node);
    });
    root.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      const nodes = [...event.currentTarget.querySelectorAll(".u")];
      const at = nodes.indexOf(document.activeElement);
      const next = nodes[Math.max(0, Math.min(nodes.length - 1, at + (event.key === "ArrowRight" ? 1 : -1)))];
      if (next) { next.focus(); show(next); event.preventDefault(); }
    });
  }
  ensureTip().addEventListener("click", (event) => {
    const button = event.target.closest(".tip-more");
    if (button) openGuide(button.dataset.file, button.dataset.anchor);
  });
  document.addEventListener("keydown", (event) => { if (event.key === "Escape") hideTip(); });
  document.addEventListener("click", (event) => {
    if (!event.target.closest(".u, .tip")) hideTip();
  });
  return bind;
}

export { hideTip };
