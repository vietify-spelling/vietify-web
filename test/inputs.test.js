// Input helpers of the page: wrong-script check, example sentences, shareable link.
import test from "node:test";
import assert from "node:assert/strict";
import { scriptProblem } from "../public/js/ui/scripts.js";
import { EXAMPLES, HINTED } from "../public/js/ui/examples.js";
import { MAX_SHARED_TEXT, decodeHash, encodeHash } from "../public/js/ui/url.js";
import { LANGUAGE_CODES } from "../public/js/core/languages.js";
import { CHOICES } from "../public/js/core/options.js";
import { textToVietifyTrace } from "../public/js/api.js";
import { STRINGS } from "../public/js/ui/i18n.js";
import { romanize } from "../public/js/script/index.js";
import { getEngine, getTokenize } from "./helpers.js";

test("script check: Chinese, Japanese, Korean and Latin languages", () => {
  assert.equal(scriptProblem("ch", "你好"), null); // Chinese characters are romanized first (script/)
  assert.equal(scriptProblem("ch", "nǐ hǎo"), null);
  assert.equal(scriptProblem("ch", "こんにちは"), "script_ch");
  assert.equal(scriptProblem("ch", "안녕"), "script_ch");
  assert.equal(scriptProblem("ja", "こんにちは"), null); // kanji and kana are romanized first (script/)
  assert.equal(scriptProblem("ja", "日本語"), null);
  assert.equal(scriptProblem("ja", "한국"), "script_ja");
  assert.equal(scriptProblem("ja", "konnichiwa"), null);
  assert.equal(scriptProblem("ko", "hello"), "script_ko");
  assert.equal(scriptProblem("ko", "안녕하세요, 123"), null);
  assert.equal(scriptProblem("fr", "你好"), "script_latin");
  assert.equal(scriptProblem("fr", "Bonjour"), null);
  assert.equal(scriptProblem("ru", "Привет"), null);
  assert.equal(scriptProblem("ipa", "bɔ̃ʒuʁ"), null);
});

test("examples: every language has some, and every one converts", async () => {
  const engine = await getEngine();
  assert.deepEqual(Object.keys(EXAMPLES).sort(), [...LANGUAGE_CODES].sort());
  for (const [language, samples] of Object.entries(EXAMPLES)) {
    assert.ok(samples.length >= 2, language);
    for (const text of samples) {
      assert.equal(scriptProblem(language, text), null, `${language} ${text}`);
      const written = (await romanize(text, language, { tokenize: await getTokenize() }))?.text ?? text; // characters become pinyin / romaji first
      const r = textToVietifyTrace(written, language, engine, {});
      assert.ok(r.native.text && r.close.text, `${language} ${text}`);
    }
  }
});

test("hints exist in both interface languages for the hinted languages", () => {
  for (const code of HINTED) for (const ui of ["en", "vi"]) assert.ok(STRINGS[ui][`hint_${code}`], `${ui} hint_${code}`);
  for (const key of ["script_ch", "script_ja", "script_ko", "script_latin"]) for (const ui of ["en", "vi"]) assert.ok(STRINGS[ui][key], `${ui} ${key}`);
});

test("shareable link: round trip, limits, unknown values dropped", () => {
  const ctx = { languages: LANGUAGE_CODES, choices: CHOICES };
  const hash = encodeHash({ language: "fr", text: "Bonjour, tout le monde & co.", options: { "fr.liaison": "arrow" } });
  assert.deepEqual(decodeHash(hash, ctx), { language: "fr", text: "Bonjour, tout le monde & co.", options: { "fr.liaison": "arrow" } });
  assert.equal(encodeHash({ language: "fr", text: "  " }), "");
  assert.equal(encodeHash({ language: "fr", text: "x".repeat(MAX_SHARED_TEXT + 1) }), "");
  assert.equal(decodeHash("#l=xx&t=hi", ctx), null);
  assert.equal(decodeHash("", ctx), null);
  assert.deepEqual(decodeHash("#l=fr&t=hi&o.fr.liaison=nope&o.bad=1", ctx).options, {});
});
