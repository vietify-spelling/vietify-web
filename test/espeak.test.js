// eSpeak data is loaded per language (public/espeak/data), not all at once (wasm/data-groups.json).
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { textToVietifyAll } from "../public/js/api.js";
import { GROUP_OF, VOICES, groupsFor } from "../public/js/espeak/engine.js";
import { LANGUAGE_CODES, getLanguage } from "../public/js/core/languages.js";
import { newEngine } from "./helpers.js";

const dataDir = new URL("../public/espeak/data/", import.meta.url);
const groups = JSON.parse(readFileSync(new URL("groups.json", dataDir), "utf8"));
const golden = JSON.parse(readFileSync(new URL("./golden.json", import.meta.url), "utf8"));

test("only the languages eSpeak phonemizes have a voice and a data group", () => {
  for (const code of LANGUAGE_CODES) {
    const phonemized = getLanguage(code).espeakVoice !== null;
    assert.equal(code in VOICES, phonemized, code);
    assert.equal(code in GROUP_OF, phonemized, code);
  }
  for (const group of Object.values(GROUP_OF)) assert.ok(group in groups, group);
});

test("every file of every group is there, and nothing else is", () => {
  for (const [group, files] of Object.entries(groups)) for (const file of files) assert.ok(existsSync(new URL(file, dataDir)), `${group}/${file}`);
  assert.ok(!existsSync(new URL("../espeak.data", dataDir)), "the old single data pack");
  for (const dropped of ["cmn_dict", "ja_dict", "ko_dict"]) assert.ok(!existsSync(new URL(dropped, dataDir)), dropped);
});

test("groupsFor: the language, English with it, French for <fr> pieces", () => {
  assert.deepEqual(groupsFor("fr").sort(), ["en", "fr"]);
  assert.deepEqual(groupsFor("de").sort(), ["de", "en"]);
  assert.deepEqual(groupsFor("en-us"), ["en"]);
  assert.deepEqual(groupsFor("en-gb", "a <fr>b</fr>").sort(), ["en", "fr"]);
  assert.deepEqual(groupsFor("ru").sort(), ["en", "ru"]);
  assert.deepEqual(groupsFor("ch"), []);
  assert.deepEqual(groupsFor("ko"), []);
});

test("a language needs its data loaded first", async () => {
  const engine = await newEngine();
  assert.deepEqual(engine.loadedGroups, []);
  assert.throws(() => engine.setLanguage("fr"), /not loaded/);
  await engine.prepare("fr");
  assert.deepEqual(engine.loadedGroups.sort(), ["en", "fr"]);
  engine.setLanguage("fr");
  assert.throws(() => engine.setLanguage("ru"), /not loaded/);
  assert.throws(() => engine.setLanguage("ch"), /no eSpeak voice/);
  await Promise.all([engine.prepare("ru"), engine.prepare("ru")]); // one download for two calls
  engine.setLanguage("ru");
});

test("each language converts as before with only its own data loaded", async () => {
  const phonemized = new Set(Object.keys(GROUP_OF));
  const cases = golden.filter((c) => phonemized.has(c.lang) && !c.error);
  const engines = new Map();
  const failures = [];
  for (const c of cases) {
    if (!engines.has(c.lang)) engines.set(c.lang, await newEngine());
    const engine = engines.get(c.lang);
    await engine.prepare(c.lang, c.text);
    const got = textToVietifyAll(c.text, c.lang, engine, c.options);
    for (const field of ["ipa", "native", "close"]) if (got[field] !== c[field]) failures.push({ lang: c.lang, text: c.text, field, want: c[field], got: got[field] });
  }
  assert.deepEqual(failures.slice(0, 5), []);
  for (const [lang, engine] of engines) {
    const own = new Set(groupsFor(lang, "<fr>"));
    assert.ok(engine.loadedGroups.every((g) => own.has(g)), `${lang} loaded ${engine.loadedGroups}`);
    assert.ok(!engine.loadedGroups.includes("ru") || lang === "ru", `${lang} loaded ru`);
  }
});
