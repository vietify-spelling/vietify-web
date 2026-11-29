// The guide (public/guide/index.json, built by tools/build_guide.py) must explain every sound
// the corpus produces, and every record it names must exist.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { textToVietifyTrace } from "../public/js/pipeline.js";
import { guideOf, recordsFor, specialRecord, unitKeys } from "../public/js/explain.js";
import { getEngine } from "./helpers.js";

const index = JSON.parse(readFileSync(new URL("../public/guide/index.json", import.meta.url), "utf8"));
const golden = JSON.parse(readFileSync(new URL("./golden.json", import.meta.url), "utf8"));
const engine = await getEngine();

test("guide index: every covered record has a section with a summary", () => {
  for (const [page, guide] of Object.entries(index)) {
    for (const [key, ids] of Object.entries(guide.covers)) {
      for (const id of ids) {
        assert.ok(guide.records[id], `${page}: ${key} names ${id}, which has no section`);
        assert.ok(guide.records[id].summary, `${page}: ${id} has no summary`);
      }
    }
    for (const [id, record] of Object.entries(guide.records)) {
      assert.match(record.cls, /^(matched|adapted|general)$/, `${page}: ${id}`);
      assert.ok(record.anchor, `${page}: ${id} has no anchor`);
    }
  }
});

test("guide index: the special cases of the hover exist", () => {
  for (const name of ["epen", "unknown", "silent"]) assert.ok(specialRecord(index, name), `no section for ${name}`);
});

test("guide: unit keys name the glide and the vowel of a nucleus", () => {
  const keys = unitKeys({ kind: "nucleus", slot: { medial: "w", vowel: "a", offglide: null } });
  assert.deepEqual(keys, ["medial w", "nucleus wa", "nucleus a"]);
  assert.equal(guideOf("es-419"), "es");
  assert.equal(guideOf("ipa"), null);
});

test("guide: every sound of the corpus has a record", () => {
  const missing = new Map();
  for (const c of golden.filter((x) => !x.error)) {
    const r = textToVietifyTrace(c.text, c.lang, engine, c.options);
    for (const unit of r.ipa.units) {
      if (!guideOf(unit.lang)) continue;
      if (!recordsFor(index, unit).length) missing.set(`${unit.lang} ${unitKeys(unit).join(" | ")}`, c.text);
    }
  }
  assert.deepEqual([...missing].slice(0, 10), [], `${missing.size} sounds without a record`);
});
