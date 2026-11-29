// Order of the result lines, hover explanations in the sentence comparison, word slices of a trace.
import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_COMPARE_ORDER, DEFAULT_MAIN_ORDER, moveMode, normalizeOrder } from "../public/js/ui/order.js";
import { sliceIpa, sliceParts, wordSpans } from "../public/js/ui/explain.js";
import { interleaveRows } from "../public/js/ui/interleave.js";
import { alignSentence } from "../public/js/ui/align.js";
import { getEngine } from "./helpers.js";

test("order: a permutation is kept, anything else gives the default", () => {
  assert.deepEqual(normalizeOrder(["native", "ipa", "close"], DEFAULT_MAIN_ORDER), ["native", "ipa", "close"]);
  assert.deepEqual(normalizeOrder(["ipa", "ipa", "close"], DEFAULT_MAIN_ORDER), DEFAULT_MAIN_ORDER);
  assert.deepEqual(normalizeOrder(null, DEFAULT_COMPARE_ORDER), DEFAULT_COMPARE_ORDER);
  assert.deepEqual(normalizeOrder(["ipa", "close"], DEFAULT_COMPARE_ORDER), DEFAULT_COMPARE_ORDER);
});

test("order: moveMode moves one place and stops at the ends", () => {
  assert.deepEqual(moveMode(["ipa", "close", "native"], "native", -1), ["ipa", "native", "close"]);
  assert.deepEqual(moveMode(["ipa", "close", "native"], "ipa", -1), ["ipa", "close", "native"]);
  assert.deepEqual(moveMode(["ipa", "close", "native"], "native", 1), ["ipa", "close", "native"]);
  assert.deepEqual(moveMode(["ipa", "close", "native"], "ipa", 1), ["close", "ipa", "native"]);
  const order = ["ipa", "close", "native"];
  moveMode(order, "ipa", 1);
  assert.deepEqual(order, ["ipa", "close", "native"]); // the input is not changed
});

test("slices: parts and IPA units cut to a word", () => {
  const parts = [{ t: "bon", keys: ["0-1"] }, { t: " ", keys: [] }, { t: "jua", keys: ["2-3"] }];
  assert.deepEqual(sliceParts(parts, 4, 7).map((p) => p.t), ["jua"]);
  assert.deepEqual(sliceParts(parts, 1, 5).map((p) => p.t), ["on", " ", "j"]);
  const ipa = { text: "ab cd", units: [{ key: "0-1", a: 0, b: 1 }, { key: "3-5", a: 3, b: 5 }] };
  assert.deepEqual(sliceIpa(ipa, 0, 2), [{ t: "a", keys: ["0-1"] }, { t: "b", keys: [] }]);
  assert.deepEqual(sliceIpa(ipa, 3, 5), [{ t: "cd", keys: ["3-5"] }]);
  assert.deepEqual(wordSpans(" ab  cd "), [[1, 3], [5, 7]]);
});

test("comparison with trace: tokens carry offsets that cut the words, and the trace", async () => {
  const engine = await getEngine();
  for (const [text, lang] of [["Bonjour tout le monde", "fr"], ["Hello, world!", "en-us"], ["I have 19,99 dollars", "en-us"]]) {
    const plain = alignSentence(text, lang, engine);
    const traced = alignSentence(text, lang, engine, {}, { trace: true });
    assert.ok(traced.trace, text);
    for (const mode of ["ipa", "close", "native"]) {
      assert.deepEqual(traced[mode].map(({ text: w, group }) => [w, group]), plain[mode].map(({ text: w, group }) => [w, group]), `${text} ${mode}`);
      const line = mode === "ipa" ? traced.trace.ipa.text : traced.trace[mode].text;
      for (const token of traced[mode]) assert.equal(line.slice(token.a, token.b), token.text, `${text} ${mode}`);
    }
    // a word's slice keeps the sound keys of the trace
    const first = traced.ipa[0];
    const keys = sliceIpa(traced.trace.ipa, first.a, first.b).flatMap((p) => p.keys);
    assert.ok(keys.length > 0, text);
  }
  const rows = interleaveRows("Hello world. Water.", "en-us", engine, {}, { trace: true });
  assert.ok(rows.every((r) => r.trace && !r.error));
});

import { normalizeShown, toggleShown } from "../public/js/ui/order.js";

test("shown modes: toggle keeps at least one, keeps the canonical order", () => {
  assert.deepEqual(normalizeShown(null), ["ipa", "close", "native"]);
  assert.deepEqual(normalizeShown(["native", "x"]), ["native"]);
  assert.deepEqual(normalizeShown([]), ["ipa", "close", "native"]);
  assert.deepEqual(toggleShown(["ipa", "close", "native"], "close"), ["ipa", "native"]);
  assert.deepEqual(toggleShown(["ipa", "native"], "close"), ["ipa", "close", "native"]);
  assert.deepEqual(toggleShown(["ipa"], "ipa"), ["ipa"]);
});
