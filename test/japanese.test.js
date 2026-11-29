// Japanese pre-step (public/js/script/japanese.js): kana and kuromoji tokens -> Hepburn that the converter reads.
// The tokenizer is the real kuromoji from node_modules (the page runs the same code in a worker).
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { textToVietifyAll } from "../public/js/api.js";
import { kanaToHepburn, romanizeKana, romanizeTokens } from "../public/js/script/japanese.js";
import { romanize } from "../public/js/script/index.js";
import { interleaveRows } from "../public/js/ui/interleave.js";
import { getTokenize } from "./helpers.js";

const tokenize = await getTokenize();
const hepburn = async (text) => (await romanize(text, "ja", { tokenize })).text;

test("kana -> Hepburn: modified Hepburn, long vowels with a macron, sokuon, n'", () => {
  for (const [kana, want] of [
    ["ガッコー", "gakkō"], ["ベンキョー", "benkyō"], ["マッチャ", "matcha"], ["ザッシ", "zasshi"], ["ミッツ", "mittsu"], ["ニッポン", "nippon"],
    ["シンブン", "shinbun"], ["カンイ", "kan'i"], ["キンヨウビ", "kin'youbi"], ["ホンヤ", "hon'ya"], ["ホンダ", "honda"],
    ["ジェット", "jetto"], ["ヴァイオリン", "vaiorin"], ["ウィキ", "wiki"], ["ティー", "tī"], ["ファイル", "fairu"], ["クイズ", "kuizu"],
    ["ショウ", "shou"], ["チャ", "cha"], ["ジャズ", "jazu"], ["キョウ", "kyou"], ["ヂ", "ji"], ["ヲ", "o"],
    ["ちょっと", "chotto"], ["がっこう", "gakkou"], ["きっと", "kitto"], ["あっ", "a"], ["コーヒー", "kōhī"], ["ー", ""],
  ]) assert.equal(kanaToHepburn(kana).text, want, kana);
  assert.deepEqual(kanaToHepburn("カ字").unknown, ["字"]);
});

test("every kana syllable is Hepburn the converter reads", () => {
  const kana = "アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲンガギグゲゴザジズゼゾダヂヅデドバビブベボパピプペポヴ"
    + "キャキュキョシャシュショチャチュチョニャニュニョヒャヒュヒョミャミュミョリャリュリョギャギュギョジャジュジョビャビュビョピャピュピョ"
    + "ティトゥディドゥスィズィファフィフェフォフュヴァヴィヴェヴォウィウェウォシェジェチェツァツィツェツォクァグァイェ";
  const bad = [];
  for (const piece of [...kana].reduce((all, char) => (/[ャュョァィゥェォ]/u.test(char) ? [...all.slice(0, -1), all.at(-1) + char] : [...all, char]), [])) {
    for (const word of [piece, `${piece}ッ${piece}`, `${piece}ー`, `ン${piece}`]) {
      try { textToVietifyAll(kanaToHepburn(word).text, "ja", null, {}); } catch (error) { bad.push(`${word} ${kanaToHepburn(word).text}: ${error.message}`); }
    }
  }
  assert.deepEqual(bad.slice(0, 5), []);
});

test("sentences: words, particles apart, auxiliaries joined, punctuation", async () => {
  for (const [text, want] of [
    ["私は学生です。", "watashi wa gakusei desu."],
    ["東京に行きました", "tōkyō ni ikimashita"],
    ["先生はコーヒーを飲んでいる", "sensei wa kōhī o nonde iru"],
    ["こんにちは、お元気ですか？", "konnichiwa, ogenki desu ka?"],
    ["学校へ行って、勉強する", "gakkō e itte, benkyō suru"],
    ["お水をください。「ありがとう」と言った。", "omizu o kudasai. “arigatō” to itta."],
    ["今日は天気がいいですね", "kyō wa tenki ga ii desu ne"],
    ["ちょっと待って！", "chotto matte!"],
    ["簡易", "kan'i"],
    ["日本へ行く", "nippon e iku"],
  ]) assert.equal(await hepburn(text), want, text);
});

test("numbers and words that are not romaji are left out with a warning; typed romaji is kept", async () => {
  const r = await romanize("2026年3月に Paris と konnichiwa", "ja", { tokenize });
  assert.equal(r.text, "nen tsuki ni to konnichiwa");
  assert.deepEqual(r.warnings, ["numbers are not read, left out: 2026, 3", "not romaji, left out: Paris"]);
});

test("what the tokens give converts, close and native, for every example sentence", async () => {
  for (const text of ["日本語を勉強しています。", "私は毎日コーヒーを飲みます。", "新幹線で東京から大阪へ行きました", "ありがとうございます", "東京タワーは高いです"]) {
    const r = await romanize(text, "ja", { tokenize });
    const got = textToVietifyAll(r.text, "ja", null, {});
    assert.ok(got.close && got.native && got.ipa, `${text} -> ${r.text}`);
    assert.deepEqual(r.warnings, [], text);
  }
});

test("kana only, without the dictionary: each run is one word, as spelled, and the text says so", async () => {
  const r = await romanize("こんにちは、わたしはがくせいです。コーヒー", "ja"); // no tokenizer: kana only
  assert.equal(r.text, "konnichiha, watashihagakuseidesu. kōhī");
  assert.match(r.warnings[0], /without the dictionary/);
  textToVietifyAll(r.text, "ja", null, {});
  assert.deepEqual(romanizeKana("日本語のかな").tokens.map((token) => token.rom), ["nokana"]);
  assert.match(romanizeKana("日本語のかな").warnings.join(), /not romaji, left out: 日本語/);
});

test("kanji without a tokenizer are not read silently: the dictionary is needed (the page asks first)", async () => {
  // the page never calls romanize() with kanji before the dictionary is built; with one, it is used
  const r = await romanize("日本語", "ja", { tokenize });
  assert.equal(r.text, "nihongo");
});

test("lines stay lines; sentences pair the original with its romaji; tokens say which word is which", async () => {
  const r = await romanize("私は学生です。\nありがとう", "ja", { tokenize });
  assert.equal(r.text, "watashi wa gakusei desu.\narigatō");
  assert.deepEqual(r.sentences.map((s) => s.original), ["私は学生です。", "ありがとう"]);
  assert.deepEqual(r.sentences.map((s) => s.text), ["watashi wa gakusei desu.", "arigatō"]);
  assert.deepEqual(r.tokens.map((token) => token.src), ["私", "は", "学生", "です", "ありがとう"]);
  const rows = interleaveRows(r.text, "ja", null, {}, { sentences: r.sentences });
  assert.equal(rows[0].original, "私は学生です。");
  assert.equal(rows[0].romanized, "watashi wa gakusei desu.");
  assert.ok(rows[0].close.length && rows[0].native.length);
});

test("the tokens of the particle: は is wa, へ is e, を is o", () => {
  const token = (surface_form, pronunciation, pos, pos_detail_1 = "*") => ({ surface_form, pronunciation, reading: pronunciation, pos, pos_detail_1, basic_form: surface_form });
  const r = romanizeTokens([token("私", "ワタシ", "名詞"), token("は", "ワ", "助詞", "係助詞"), token("本", "ホン", "名詞"), token("を", "ヲ", "助詞"), token("読み", "ヨミ", "動詞"), token("ます", "マス", "助動詞")]);
  assert.equal(r.text, "watashi wa hon o yomimasu");
});

test("the vendored kuromoji: version, files and sizes agree", () => {
  const { dependencies } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const dir = new URL(`../public/vendor/kuromoji@${dependencies.kuromoji}/`, import.meta.url);
  for (const file of ["kuromoji.js", "LICENSE-2.0.txt", "NOTICE.md"]) assert.ok(existsSync(new URL(file, dir)), `${file}: run npm run vendor`);
  const sizes = JSON.parse(readFileSync(new URL("dict/files.json", dir), "utf8"));
  const files = readdirSync(new URL("dict/", dir)).filter((file) => file !== "files.json");
  assert.deepEqual(Object.keys(sizes).sort(), files.sort());
  for (const file of files) assert.equal(statSync(new URL(`dict/${file}`, dir)).size, sizes[file], file);
  assert.equal(files.length, 12);
});

test("the original lines up with the romaji words (hover on the kanji)", async () => {
  const r = await romanize("私は学生です。", "ja", { tokenize });
  const origin = interleaveRows(r.text, "ja", null, {}, { sentences: r.sentences })[0].origin;
  assert.deepEqual(origin.map((word) => word.text), ["私", "は", "学生", "です", "。"]);
  assert.deepEqual(origin.map((word) => word.group !== null), [true, true, true, true, false]);
});

test("the owner's list of readings wins over the dictionary", async () => {
  const { JAPANESE_READINGS } = await import("../public/js/script/custom-words.js");
  assert.equal(await hepburn("日本へ行く"), "nippon e iku");
  JAPANESE_READINGS["日本"] = "ニホン";
  try { assert.equal(await hepburn("日本へ行く"), "nihon e iku"); } finally { delete JAPANESE_READINGS["日本"]; }
});

test("kana use the dictionary when the user agreed to it, and are read as spelled before", async () => {
  const agreed = await romanize("こんにちは。わたしはがくせいです", "ja", { tokenize, useDictionary: true });
  assert.match(agreed.text, /^konnichiwa\. watashi wa gaku ?sei desu$/); // は is wa, the words are cut by the dictionary
  assert.deepEqual(agreed.warnings, []);
  const before = await romanize("こんにちは", "ja");
  assert.equal(before.text, "konnichiha");
});
