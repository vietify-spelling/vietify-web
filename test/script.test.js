// The script pre-step (public/js/script/): Chinese characters -> pinyin, and that pinyin through the converter.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { textToVietifyAll } from "../public/js/api.js";
import { PINYIN_PRO_URL, hasHan, loadPinyin, needsDictionary, needsRomanization, romanize } from "../public/js/script/index.js";
import { ER_SYLLABLE_WORDS, romanizeHanzi } from "../public/js/script/chinese.js";
import { alignOriginal } from "../public/js/ui/align.js";
import { interleaveRows } from "../public/js/ui/interleave.js";

const pinyin = async (text) => (await romanize(text, "ch")).text;

test("needs the pre-step only for Chinese characters under ch", () => {
  assert.equal(hasHan("你好"), true);
  assert.equal(needsRomanization("ch", "你好"), true);
  assert.equal(needsRomanization("ch", "nǐ hǎo"), false);
  assert.equal(needsRomanization("fr", "你好"), false);
  assert.equal(needsRomanization("ja", "日本語"), true);
  assert.equal(needsRomanization("ja", "にほんご"), true);
  assert.equal(needsRomanization("ja", "nihongo"), false);
  assert.equal(needsDictionary("ja", "日本語"), true);
  assert.equal(needsDictionary("ja", "にほんご"), false); // kana need no dictionary
  assert.equal(needsDictionary("ch", "你好"), false);
});

test("the vendored pinyin-pro is the version of package.json", () => {
  const { dependencies } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.ok(PINYIN_PRO_URL.includes(`pinyin-pro@${dependencies["pinyin-pro"]}/`), PINYIN_PRO_URL);
  assert.ok(existsSync(new URL(PINYIN_PRO_URL)), "run npm run vendor");
  assert.ok(existsSync(new URL("LICENSE", PINYIN_PRO_URL)));
});

test("a text with no characters gives null; the library loads once", async () => {
  assert.equal(await romanize("nǐ hǎo", "ch"), null);
  assert.equal(await loadPinyin(), await loadPinyin());
});

test("words, tone marks, punctuation", async () => {
  assert.equal(await pinyin("你好，世界！"), "nǐhǎo, shìjiè!");
  assert.equal(await pinyin("银行行长重庆很重要"), "yínháng hángzhǎng chóngqìng hěn zhòngyào"); // 行 is read by its word
  assert.equal(await pinyin("“你好”，他说。《红楼梦》很好看"), "“nǐhǎo”, tā shuō. “hónglóumèng” hěnhǎo kàn");
  assert.equal(await pinyin("們說東京國語"), "mén shuō dōngjīng guóyǔ"); // traditional characters
});

test("an apostrophe before a syllable that starts with a, e, o (ZH-109)", async () => {
  assert.equal(await pinyin("西安"), "xī'ān");
  assert.equal(await pinyin("你好吗"), "nǐhǎo ma");
});

test("tone sandhi is left to ZH-108: the tones are as written", async () => {
  assert.equal(await pinyin("一个不是"), "yīgè bùshì");
});

test("erhua: 儿 ends a word -> r; in a word of its own it stays a syllable", async () => {
  assert.equal(await pinyin("花儿"), "huār");
  assert.equal(await pinyin("有点儿累"), "yǒudiǎnr lèi");
  assert.equal(await pinyin("女儿"), "nǚ'ér");
  assert.equal(await pinyin("我女儿"), "wǒ nǚ'ér");
  assert.equal(await pinyin("儿子和儿童"), "érzi hé értóng");
  assert.equal(await pinyin("儿"), "ér");
  for (const word of ER_SYLLABLE_WORDS.filter((w) => w.length > 1)) assert.match(await pinyin(word), /['ēéěè]?[eé]r$|'ér$/u, word); // the 儿 of these words is a syllable
});

test("numbers and words that are not pinyin are left out with a warning; typed pinyin is kept", async () => {
  const r = await romanize("2026年3月，我在 Paris 学习 hello。我想 xiang 你 ni3", "ch");
  assert.equal(r.text, "nián yuè, wǒzài xuéxí. wǒxiǎng xiang nǐ ni3");
  assert.deepEqual(r.warnings, ["numbers are not read, left out: 2026, 3", "not pinyin, left out: Paris, hello"]);
  textToVietifyAll(r.text, "ch", null, {}); // and the rest converts
  assert.equal((await romanize("我用 iPhone，很好", "ch")).text, "wǒ yòng, hěnhǎo");
});

test("a character with no reading is left out with a warning, the rest converts", async () => {
  const r = await romanize("你乥好", "ch");
  assert.match(r.warnings[0], /no pinyin for 乥/);
  assert.equal(textToVietifyAll(r.text, "ch", null, {}).close.length > 0, true);
});

test("lines stay lines; sentences pair the characters with their pinyin", async () => {
  const r = await romanize("你好。我很好！\n谢谢", "ch");
  assert.equal(r.text, "nǐhǎo. wǒ hěnhǎo!\nxièxie");
  assert.deepEqual(r.sentences.map((s) => s.original), ["你好。", "我很好！", "谢谢"]);
  assert.deepEqual(r.sentences.map((s) => s.text), ["nǐhǎo.", "wǒ hěnhǎo!", "xièxie"]);
  assert.deepEqual(r.tokens.map((token) => token.src).join(""), "你好我很好谢谢");
});

test("the pinyin is the pinyin one would type, and converts (close and native)", async () => {
  for (const [hanzi, typed] of [["你好", "nǐhǎo"], ["我爱你", "wǒ'àinǐ"], ["西安", "xī'ān"], ["花儿", "huār"], ["北京欢迎你", "běijīng huānyíng nǐ"]]) {
    const r = await romanize(hanzi, "ch");
    assert.equal(r.text, typed);
    const got = textToVietifyAll(r.text, "ch", null, {});
    assert.ok(got.close && got.native && got.ipa, hanzi);
  }
});

test("every common character gives pinyin the converter reads", async () => {
  const lib = await loadPinyin();
  const bad = [];
  const chars = [];
  for (let code = 0x4e00; code <= 0x9fa5; code++) chars.push(String.fromCodePoint(code));
  for (let i = 0; i < chars.length; i += 4) {
    const word = chars.slice(i, i + 4).join("");
    const r = romanizeHanzi(word, lib);
    if (r.warnings.some((w) => !w.startsWith("no pinyin for"))) bad.push([word, r.warnings]); // a reading the converter cannot read
    else textToVietifyAll(r.text, "ch", null, {});
  }
  assert.deepEqual(bad.slice(0, 5), []);
});

test("sentence rows: the characters, then the pinyin that is converted", async () => {
  const r = await romanize("你好。我很好！", "ch");
  const rows = interleaveRows(r.text, "ch", null, {}, { sentences: r.sentences });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].original, "你好。");
  assert.equal(rows[0].romanized, "nǐhǎo.");
  assert.deepEqual(rows[0].src.map((token) => token.text), ["nǐhǎo."]);
  assert.ok(rows[0].close.length && rows[0].native.length);
});

test("the original as words that line up with the romanized ones (hover on the characters)", async () => {
  const r = await romanize("我喜欢北京。", "ch");
  const rows = interleaveRows(r.text, "ch", null, {}, { sentences: r.sentences });
  const origin = rows[0].origin;
  assert.equal(origin.map((word) => word.text).join(""), "我喜欢北京。");
  assert.ok(origin.every((word) => word.tight));
  const grouped = origin.filter((word) => word.group !== null);
  assert.deepEqual(grouped.map((word) => word.text).join(""), "我喜欢北京");
  for (const word of grouped) assert.ok(rows[0].src.some((src) => src.group === word.group), word.text); // the same group is in the pinyin row
  assert.equal(alignOriginal("你好", [{ src: "再见", rom: "zàijiàn" }], [{ text: "nǐhǎo", group: 0 }])[0].group, null); // not found: the whole sentence, no group
});

test("yi and bu that are not 一 and 不 keep their tones in sandhi (ZH-108 only for the real ones)", async () => {
  const close = async (text, options = {}) => textToVietifyAll((await romanize(text, "ch")).text, "ch", null, options).close;
  const typed = (pinyin, options = {}) => textToVietifyAll(pinyin, "ch", null, options).close;
  // typed pinyin cannot tell: yī before a 4th tone always changes
  assert.notEqual(typed("yījià"), typed("yījià", { "zh.sandhi": "off" }));
  assert.notEqual(typed("bùjiàn"), typed("bùjiàn", { "zh.sandhi": "off" }));
  // from the characters: 一 and 不 change, 衣 and 部 do not
  assert.equal(await close("一架"), typed("yījià"));
  assert.equal(await close("衣架"), typed("yījià", { "zh.sandhi": "off" }));
  assert.equal(await close("不对"), typed("bùduì"));
  assert.equal(await close("部件"), typed("bùjiàn", { "zh.sandhi": "off" }));
  assert.equal(await close("不见"), typed("bùjiàn"));
  // the text to show has no invisible mark
  const r = await romanize("衣架", "ch");
  assert.ok(r.text.includes("\u034f") && !r.display.includes("\u034f"));
  assert.equal(r.display, "yījià");
});

test("custom Chinese words: neutral tones as spoken, every line of the list gives what it says", async () => {
  const lib = await loadPinyin();
  const { CHINESE_WORDS } = await import("../public/js/script/custom-words.js");
  assert.equal(await pinyin("谢谢你"), "xièxie nǐ");
  assert.equal(await pinyin("朋友"), "péngyou");
  for (const [word, want] of Object.entries(CHINESE_WORDS)) {
    assert.equal(lib.pinyin(word, { type: "array", toneType: "symbol", toneSandhi: false }).join(" "), want, word);
  }
});

test("erhua: the word joins the one character before it, as ZH-112 south knows it", async () => {
  for (const [text, want] of [["有点儿累", "yǒudiǎnr lèi"], ["一会儿", "yīhuìr"], ["好玩儿", "hǎowánr"], ["他花儿", "tā huār"], ["哪儿", "nǎr"]]) assert.equal(await pinyin(text), want, text);
  const south = (text) => romanize(text, "ch").then((r) => textToVietifyAll(r.text, "ch", null, { "zh.erhua": "south" }).close);
  assert.ok((await south("有点儿")).includes("#"), "有点儿 keeps its erhua with south");
});
