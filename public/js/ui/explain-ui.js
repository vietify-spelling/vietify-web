// The "explain on hover" view: the IPA line and the spelling lines are built from the trace
// (pipeline.textToVietifyTrace), so hovering a sound shows what it became and why.

import { loadGuide, recordsFor, specialRecord } from "../explain.js";

const MODE_NAMES = { close: "Sát âm", native: "Thuần Việt" };
const CLASS_NAMES = { matched: "Khớp", adapted: "Thích nghi" };
const ADAPTED_NOTE = "Tiếng Việt không có âm hay cách ghép tương đương.";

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

function recordHtml(record) {
  const note = record.cls === "adapted" ? `<p class="tip-note">${ADAPTED_NOTE}</p>` : "";
  const badge = record.cls === "general" ? "" : `<span class="badge ${record.cls}">${CLASS_NAMES[record.cls]}</span>`;
  return `<div class="tip-record">${badge}${note}<p class="tip-sum">${record.summary}</p>`
    + `<button type="button" class="tip-more" data-file="${record.file}" data-anchor="${record.anchor}">${record.id} ›</button></div>`;
}

function cardHtml(trace, index, keys, epen) {
  const rows = [];
  if (epen) {
    const record = specialRecord(index, "epen");
    rows.push(`<div class="tip-unit"><strong>ơ</strong> <span class="muted">nguyên âm chêm, không có âm IPA</span></div>`
      + (record ? recordHtml(record) : ""));
  }
  for (const key of keys.slice(0, 2)) {
    const unit = trace.ipa.units.find((u) => u.key === key);
    if (!unit) continue;
    const shown = trace.ipa.text.slice(unit.a, unit.b);
    const outputs = Object.keys(MODE_NAMES).map((mode) => {
      const written = writtenFor(trace, mode, key);
      return `<span class="tip-out c-${mode}"><small>${MODE_NAMES[mode]}</small> ${written ? `<b>${escapeHtml(written)}</b>` : "<em>bỏ</em>"}</span>`;
    });
    const records = index ? recordsFor(index, unit) : [];
    const shownRecords = records.slice(0, 2).map(recordHtml).join("");
    const more = records.length > 2 ? `<p class="muted">+${records.length - 2}</p>` : "";
    const none = records.length || !index ? "" : '<p class="muted">Chưa có giải thích cho âm này.</p>';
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
 * Make the units inside `root` answer to hover, focus and tap. Returns `bind(trace)`: call it
 * each time the lines are rebuilt from a trace (or with null when they are plain text).
 * `openGuide(file, anchor)` shows a section of the guide.
 */
export function createExplainer(root, openGuide) {
  let current = null; // { trace, byKey }
  let index = null;
  loadGuide().then((loaded) => { index = loaded; });

  const bind = (trace) => {
    hideTip();
    if (!trace) { current = null; return; }
    const byKey = new Map();
    root.querySelectorAll(".u").forEach((node) => {
      for (const key of node.dataset.k.split(" ").filter(Boolean)) {
        if (!byKey.has(key)) byKey.set(key, []);
        byKey.get(key).push(node);
      }
    });
    current = { trace, byKey };
  };

  const show = (node) => {
    if (!current) return;
    clearTimeout(hideTimer);
    document.querySelectorAll(".u.hl").forEach((n) => n.classList.remove("hl"));
    const keys = node.dataset.k.split(" ").filter(Boolean);
    for (const key of keys) for (const other of current.byKey.get(key) ?? []) other.classList.add("hl");
    const card = ensureTip();
    card.innerHTML = cardHtml(current.trace, index, keys, Boolean(node.dataset.epen));
    place(card, node);
  };

  root.addEventListener("mouseover", (event) => {
    const node = event.target.closest?.(".u");
    if (node) show(node);
  });
  root.addEventListener("mouseout", (event) => {
    if (event.target.closest?.(".u")) scheduleHide();
  });
  root.addEventListener("click", (event) => {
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
