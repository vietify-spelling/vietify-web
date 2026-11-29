// The shape of a conversion and what it reports, without eSpeak: the phonemizer is a plain function
// (the web's DictPhonemizer, see tests/engines in the Python repo).
import test from "node:test";
import assert from "node:assert/strict";
import { convert, convertAll, processLines, textToVietify } from "../public/js/api.js";
import { BatchError, ConversionError, InputError, PhonemizerError } from "../public/js/core/errors.js";

const dictionary = (table) => (texts) => texts.map((text) => {
  if (!(text in table)) throw new PhonemizerError(`no IPA for ${JSON.stringify(text)}`);
  return table[text];
});
const FRENCH = dictionary({
  "deux amis": "døz ami", deux: "dø", amis: "ami",
  "trop aimable": "tʁop ɛmabl", trop: "tʁo", aimable: "ɛmabl",
});

test("french liaison with a function as the phonemizer", () => {
  assert.equal(convert("deux amis", "fr", "native", FRENCH).vie, "đơ za-mi");
  assert.equal(convert("deux amis", "fr", "native", FRENCH, { "fr.liaison": "arrow" }).vie, "đơt → a-mi");
});

test("french liaison survives fr.r=plain (the word said alone is cleaned with the user's option)", () => {
  const plain = convert("trop aimable", "fr", "native", FRENCH, { "fr.r": "plain" }).vie;
  assert.equal(plain.split(" ")[1][0], "p");
});

test("a Conversion carries the IPA line, its words and warnings", () => {
  const result = convert("deux amis", "fr", "native", FRENCH);
  assert.deepEqual([result.language, result.mode, result.ipa], ["fr", "native", "døz ami"]);
  assert.deepEqual(result.words.map((w) => w.source), ["dø", "zami"]);
  assert.ok(result.words.every((w) => w.slots.length));
  assert.deepEqual(result.warnings, []);
  assert.equal(convert("deux amis", "fr", "ipa", FRENCH).vie, "døz ami");
});

test("convertAll reports a finding once, not once per mode", () => {
  const all = convertAll("pʘt", "ipa", null);
  assert.deepEqual(all.warnings.map((w) => w.code), ["unknown-symbol"]);
  assert.equal(all.native.warnings.length, 1);
  assert.equal(all.close.warnings.length, 1);
  assert.equal(all.native.words[0].unknown[0], "ʘ");
});

test("warnings: language-switch markers and a failing liaison step", () => {
  assert.deepEqual(convert("(en)hɛlo(fr)", "ipa", "native", null).warnings.map((w) => w.code), ["language-switch"]);
  const partial = dictionary({ "deux amis": "døz ami" });
  assert.deepEqual(convert("deux amis", "fr", "native", partial).warnings.map((w) => w.code), ["liaison-skipped"]);
});

test("errors have types: input, phonemizer, batch", () => {
  for (const [text, language, token] of [["kyyy", "ja", "kyyy"], ["xyz!", "ch", "xyz"]]) {
    assert.throws(() => textToVietify(text, language, "native", null), (error) => {
      assert.ok(error instanceof InputError);
      assert.equal(error.language, language);
      assert.ok(error.token.includes(token));
      return true;
    });
  }
  assert.throws(() => convert("inconnu", "fr", "native", FRENCH), PhonemizerError);
  assert.throws(() => convert("hello", "en-us", "native", null), PhonemizerError);   // no engine
  assert.ok(new BatchError([{ line: 2, stage: "IPA", message: "x" }]).message.includes("line 2 IPA: x"));
  assert.ok(ConversionError.prototype instanceof Error);
});

test("batch: a failing line is reported with its step and the others are converted", () => {
  const entries = processLines("deux amis\ninconnu\n", "fr", FRENCH);
  assert.deepEqual(entries.map((e) => e.errors.length), [0, 1]);
  assert.match(entries[1].errors[0], /^IPA:/);
  assert.equal(entries[0].native, "đơ za-mi");
});
