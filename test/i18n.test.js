// The interface text: both languages have the same keys, and English is English.
import test from "node:test";
import assert from "node:assert/strict";
import { STRINGS, translate } from "../public/js/ui/i18n.js";

test("i18n: English and Vietnamese have the same keys", () => {
  const en = Object.keys(STRINGS.en).sort();
  const vi = Object.keys(STRINGS.vi).sort();
  assert.deepEqual(en.filter((k) => !vi.includes(k)), [], "missing in vi");
  assert.deepEqual(vi.filter((k) => !en.includes(k)), [], "missing in en");
});

test("i18n: no English text has Vietnamese letters, no key is defined twice", async () => {
  const vietnamese = /[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i;
  for (const [key, value] of Object.entries(STRINGS.en)) {
    if (typeof value === "string") assert.ok(!vietnamese.test(value), `en.${key} looks Vietnamese: ${value}`);
  }
  const { readFileSync } = await import("node:fs");
  const source = readFileSync(new URL("../public/js/ui/i18n.js", import.meta.url), "utf8");
  for (const block of source.slice(source.indexOf("export const STRINGS")).split(/\n  (?=en: \{|vi: \{)/).slice(1)) {
    const keys = [...block.matchAll(/^ {4}(\w+):/gm)].map((m) => m[1]);
    assert.deepEqual(keys.filter((k, i) => keys.indexOf(k) !== i), [], "duplicate keys");
  }
});

test("i18n: translate fills values and falls back to the key", () => {
  assert.equal(translate("en", "line", { n: 3 }), "Line 3");
  assert.equal(translate("vi", "nothing_such_key"), "nothing_such_key");
});
