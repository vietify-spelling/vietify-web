// The trace must not change the output, and its units and parts must be consistent.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { textToVietifyTrace } from "../public/js/pipeline.js";
import { getEngine } from "./helpers.js";

const golden = JSON.parse(readFileSync(new URL("./golden.json", import.meta.url), "utf8"));
const engine = await getEngine();

const byLang = Object.groupBy(golden.filter((c) => !c.error), (c) => c.lang);
for (const [lang, cases] of Object.entries(byLang)) {
  test(`trace: ${lang} (${cases.length} cases)`, () => {
    const problems = [];
    let unitCount = 0;
    let bound = 0;
    for (const c of cases) {
      const r = textToVietifyTrace(c.text, lang, engine, c.options);
      const note = (what) => problems.push({ text: c.text, options: c.options, what });
      for (const field of ["ipa", "native", "close"]) {
        const text = r[field].text ?? r[field];
        if (text !== c[field]) note(`${field} differs: ${text} != ${c[field]}`);
      }
      const keys = new Set(r.ipa.units.map((u) => u.key));
      unitCount += keys.size;
      for (const unit of r.ipa.units) {
        if (!(unit.a >= 0 && unit.b > unit.a && unit.b <= r.ipa.text.length)) note(`unit ${unit.key} outside the IPA`);
      }
      for (const mode of ["close", "native"]) {
        const column = r[mode];
        if (column.parts.map((p) => p.t).join("") !== column.text) note(`${mode} parts do not make the text`);
        for (const part of column.parts) {
          for (const key of part.keys) {
            bound++;
            if (!keys.has(key)) note(`${mode} part ${part.t} names a missing unit ${key}`);
          }
        }
      }
    }
    assert.deepEqual(problems.slice(0, 10), [], `${problems.length} problems`);
    assert.ok(unitCount > 0 || lang === "ipa", "no units were traced");
    assert.ok(bound > 0 || lang === "ipa", "no part is tied to a unit");
  });
}
