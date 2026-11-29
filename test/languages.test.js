// The language registry (public/js/core/languages.js, generated from Python's core/languages.py)
// and what must exist for every language: an engine, a rule table, labels in the UI.
import test from "node:test";
import assert from "node:assert/strict";
import { FAMILIES, LANGUAGES, LANGUAGE_CODES, getLanguage, isPhonemized, isWritten } from "../public/js/core/languages.js";
import { engineFor } from "../public/js/engines/index.js";
import { getRules } from "../public/js/rules/index.js";
import { CHOICES } from "../public/js/core/options.js";
import { LANGUAGE_NAMES, OPTION_LABELS, UI_LANGUAGES } from "../public/js/ui/i18n.js";
import { VOICES } from "../public/js/espeak/engine.js";

test("registry: aliases resolve, an unknown code is an InputError", () => {
  assert.equal(getLanguage("zh"), getLanguage("ch"));
  assert.throws(() => getLanguage("xx"), { name: "InputError" });
  assert.deepEqual(LANGUAGE_CODES, [...LANGUAGES.keys()]);
});

test("registry: every language has an engine, both rule tables and a UI name", () => {
  for (const language of LANGUAGES.values()) {
    assert.ok(engineFor(language), language.code);
    for (const mode of ["close", "native"]) assert.ok(getRules(mode, language.code), `${mode} ${language.code}`);
    for (const ui of Object.keys(UI_LANGUAGES)) assert.ok(LANGUAGE_NAMES[ui][language.code], `${ui} name of ${language.code}`);
  }
});

test("registry: phonemized languages have an eSpeak voice, written ones and raw IPA do not", () => {
  for (const language of LANGUAGES.values()) {
    assert.equal(isPhonemized(language), language.inputKind === "text", language.code);
    if (isPhonemized(language)) assert.ok(VOICES[language.code], `eSpeak voice of ${language.code}`);
    assert.equal(isWritten(language), ["pinyin", "hepburn", "hangul"].includes(language.inputKind));
  }
});

test("options: every option belongs to a family and has a label for each of its values", () => {
  for (const [name, values] of Object.entries(CHOICES)) {
    assert.ok(FAMILIES.includes(name.split(".")[0]), name);
    const label = OPTION_LABELS[name];
    assert.ok(label, `no label for ${name}`);
    for (const value of values) assert.ok(label[2][value], `no label for ${name}=${value}`);
  }
});
