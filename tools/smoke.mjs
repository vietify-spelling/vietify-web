// Browser smoke test: drives the page in headless Chrome through the main flows.
//   npm run test:browser          (needs Chrome; set CHROME_PATH if it is not in the usual place)
// The unit tests (npm test) do not touch the page code in public/js/ui/app.js; this does.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const ROOT = fileURLToPath(new URL("../public/", import.meta.url));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".wasm": "application/wasm", ".txt": "text/plain" };
const CHROME = [process.env.CHROME_PATH, "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find((path) => path && existsSync(path));
if (!CHROME) { console.error("Chrome not found: set CHROME_PATH"); process.exit(2); }

const server = createServer(async (request, response) => {
  const path = normalize(decodeURIComponent(new URL(request.url, "http://x").pathname)).replace(/^(\.\.[/\\])+/, "");
  try {
    const file = join(ROOT, path.endsWith("/") ? `${path}index.html` : path);
    response.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" });
    response.end(await readFile(file));
  } catch { response.writeHead(404).end("not found"); }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}/`;

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox", "--disable-gpu"] });
let failed = 0;
const results = [];

async function scenario(name, run, url = base, { before = null } = {}) {
  const context = await browser.createBrowserContext(); // fresh storage: a scenario does not see the settings of another
  const page = await context.newPage();
  const errors = [];
  page.requests = []; // what the page downloads, to see what is loaded lazily
  page.on("request", (request) => page.requests.push(new URL(request.url()).pathname));
  if (before) await before(page);
  page.setDefaultTimeout(10000);
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.goto(url);
    await page.waitForFunction(() => document.getElementById("status").textContent);
    await run(page);
    assert.deepEqual(errors, [], "uncaught errors in the page");
    results.push(`ok   ${name}`);
    console.log(`ok   ${name}`);
  } catch (error) {
    failed++;
    results.push(`FAIL ${name}`);
    console.log(`FAIL ${name}\n     ${String(error.message).split("\n").join("\n     ")}`);
  } finally {
    await context.close();
  }
}

const text = (page, selector) => page.$eval(selector, (node) => node.textContent);
const count = (page, selector) => page.$$eval(selector, (nodes) => nodes.length);
const tags = (page, selector) => page.$$eval(selector, (nodes) => nodes.map((node) => node.textContent));
const typeText = async (page, value) => page.$eval("#text", (el, v) => { el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); }, value);
const setLanguage = (page, code) => page.$eval("#language", (el, v) => { el.value = v; el.dispatchEvent(new Event("change")); }, code);
const rows = (page) => page.waitForFunction(() => document.querySelectorAll("#results .result > .line:not(.print-only)").length === 3);

await scenario("examples: shown, one click converts, then hidden", async (page) => {
  assert.equal(await page.$eval("#examples", (el) => el.hidden), false);
  await setLanguage(page, "fr");
  assert.equal(await text(page, "#examples .link"), "Bonjour tout le monde.");
  await page.click("#examples .link");
  await rows(page);
  assert.equal(await page.$eval("#examples", (el) => el.hidden), true);
  assert.equal(await page.$eval("#view-switch", (el) => el.hidden), false);
  assert.ok((await page.evaluate(() => location.hash)).includes("l=fr"));
});

await scenario("result card: three coloured rows, chips hide and move a line", async (page) => {
  await setLanguage(page, "fr");
  await typeText(page, "Bonjour tout le monde.");
  await rows(page);
  assert.deepEqual(await tags(page, "#results .result > .line:not(.print-only) > .tag"), ["💯 IPA", "🤪 Thuần Việt", "🤓 Sát âm"]);
  await page.evaluate(() => [...document.querySelectorAll("#modes .tag")].find((n) => n.textContent.includes("Sát")).click());
  assert.deepEqual(await tags(page, "#results .result > .line:not(.print-only) > .tag"), ["💯 IPA", "🤪 Thuần Việt"]);
  await page.evaluate(() => document.querySelectorAll("#modes .il-chip")[0].querySelectorAll(".btn")[1].click());
  assert.deepEqual(await tags(page, "#results .result > .line:not(.print-only) > .tag"), ["🤪 Thuần Việt", "💯 IPA"]);
  assert.equal(await page.evaluate(() => localStorage.getItem("vietify.shown")), '["ipa","native"]');
});

await scenario("typing converts after a pause; clearing the box clears the result", async (page) => {
  await setLanguage(page, "fr");
  await typeText(page, "Merci beaucoup.");
  await rows(page);
  assert.ok((await text(page, "#results .line.close output")).length > 0);
  await typeText(page, "");
  await page.waitForFunction(() => document.querySelectorAll("#results .result").length === 0);
});

await scenario("hover card in the interface language; hint goes after the first hover", async (page) => {
  await setLanguage(page, "fr");
  await typeText(page, "Bonjour");
  await rows(page);
  assert.equal(await page.$eval("#hover-hint", (el) => el.hidden), false);
  await page.select("#ui-language", "en");
  await page.hover("#results .line.ipa .u");
  await page.waitForFunction(() => document.querySelector(".tip") && !document.querySelector(".tip").hidden);
  const card = await text(page, ".tip");
  assert.ok(card.includes("Close") && card.includes("Native"), card);
  assert.equal(await page.$eval("#hover-hint", (el) => el.hidden), true);
  assert.equal(await text(page, "#guide-open"), "Guide");
});

await scenario("selecting a word lights up the same word in the other lines", async (page) => {
  await setLanguage(page, "fr");
  await typeText(page, "Bonjour tout le monde");
  await rows(page);
  await page.evaluate(() => {
    const word = document.querySelector("#results .line.ipa .w");
    const range = document.createRange();
    range.selectNodeContents(word);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
  });
  await page.waitForFunction(() => document.querySelectorAll("#results .w.hl").length >= 2);
});

await scenario("sentence view: pairs, order chips, speak selection, back to the whole text", async (page) => {
  await setLanguage(page, "fr");
  await typeText(page, "Bonjour tout le monde. Ça va bien ?");
  await rows(page);
  await page.click('#view-switch [data-view="sentences"]');
  await page.waitForFunction(() => document.querySelectorAll("#results .pair").length === 2);
  assert.equal(await count(page, "#results .play"), 2);
  assert.deepEqual(await tags(page, "#results .pair:first-child .tag"), ["Gốc", "💯 IPA", "🤓 Sát âm", "🤪 Thuần Việt"]);
  await page.evaluate(() => document.querySelectorAll("#modes .il-chip")[2].querySelectorAll(".btn")[0].click());
  assert.deepEqual(await tags(page, "#results .pair:first-child .tag"), ["Gốc", "💯 IPA", "🤪 Thuần Việt", "🤓 Sát âm"]);
  await page.evaluate(() => {
    const source = document.querySelectorAll("#results .pair")[1].querySelector(".line.src .text");
    const range = document.createRange();
    range.setStart(source.firstChild, 0);
    range.setEnd(source.firstChild, 1);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
  });
  await page.waitForFunction(() => document.getElementById("speak-label").textContent === "Đọc phần chọn");
  await page.click('#view-switch [data-view="all"]');
  await rows(page);
});

await scenario("a sentence: Tab to it and Enter reads it, lit while it is read; Escape stops", async (page) => {
  await setLanguage(page, "fr");
  await typeText(page, "Bonjour tout le monde. Ça va bien ?");
  await rows(page);
  await page.click('#view-switch [data-view="sentences"]');
  await page.waitForFunction(() => document.querySelectorAll("#results .pair").length === 2);
  await page.focus("#results .pair:nth-child(2)");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelector("#results .pair:nth-child(2).reading"));
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("#results .pair.reading"));
});

await scenario("the clear icon empties the box and the result, and the examples come back", async (page) => {
  await setLanguage(page, "fr");
  assert.equal(await page.$eval("#text-clear", (el) => el.hidden), true);
  await typeText(page, "Bonjour");
  await rows(page);
  assert.equal(await page.$eval("#text-clear", (el) => el.hidden), false);
  await page.click("#text-clear");
  assert.equal(await page.$eval("#text", (el) => el.value), "");
  assert.equal(await count(page, "#results .result"), 0);
  assert.equal(await page.$eval("#examples", (el) => el.hidden), false);
  assert.equal(await page.$eval("#text-clear", (el) => el.hidden), true);
});

await scenario("print: only the results, with the original text", async (page) => {
  await setLanguage(page, "fr");
  await typeText(page, "Bonjour tout le monde.");
  await rows(page);
  await page.emulateMediaType("print");
  const shown = (selector) => page.$eval(selector, (el) => getComputedStyle(el).display !== "none");
  assert.equal(await shown(".card"), false);
  assert.equal(await shown(".top"), false);
  assert.equal(await shown("#results .line.src"), true);
  assert.equal(await shown("#results .line.ipa"), true);
  await page.emulateMediaType("screen");
  assert.equal(await shown("#results .line.src"), false);
});

await scenario("changing the language converts again", async (page) => {
  await setLanguage(page, "fr");
  await typeText(page, "Bonjour");
  await rows(page);
  const before = await text(page, "#results .line.close output");
  await setLanguage(page, "de");
  await page.waitForFunction((was) => document.querySelector("#results .line.close output")?.textContent !== was, {}, before);
});

await scenario("wrong script and invalid input: a short message, the detail folded", async (page) => {
  await setLanguage(page, "ch");
  await typeText(page, "こんにちは");
  await page.waitForFunction(() => document.getElementById("status").textContent.includes("kana"));
  await page.click("#convert");
  assert.ok((await text(page, "#hint")).includes("pinyin"));
  await setLanguage(page, "ja");
  await typeText(page, "xyzq");
  await page.click("#convert");
  await page.waitForFunction(() => document.querySelector("#notes details pre"));
  assert.ok((await text(page, "#notes details pre")).includes("xyzq"));
});

await scenario("a shared link opens converted", async (page) => {
  assert.equal(await page.$eval("#text", (el) => el.value), "Bonjour tout le monde");
  assert.equal(await page.$eval("#language", (el) => el.value), "fr");
  await rows(page);
}, `${base}#l=fr&t=Bonjour%20tout%20le%20monde`);

await scenario("a file: line list, show more, file over 1000 lines goes stale on a language change", async (page) => {
  const lines = Array.from({ length: 1100 }, (_, i) => `Bonjour ${i}`).join("\n");
  await page.$eval("#file", (input, content) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([content], "long.txt", { type: "text/plain" }));
    input.files = transfer.files;
    input.dispatchEvent(new Event("change"));
  }, lines);
  await page.waitForFunction(() => document.getElementById("file-label").textContent.includes("long.txt"));
  await setLanguage(page, "fr");
  await page.click("#convert");
  await page.waitForFunction(() => document.querySelectorAll("#results .batch-line").length === 200);
  await page.click("#results .result > .btn");
  await page.waitForFunction(() => document.querySelectorAll("#results .batch-line").length === 400);
  await setLanguage(page, "de");
  await page.waitForFunction(() => document.getElementById("results").classList.contains("stale"));
});

const pinyinTags = (page) => tags(page, "#results .result > .line:not(.print-only) > .tag");

await scenario("Chinese characters: pinyin row, three converted rows, edit puts the pinyin in the box", async (page) => {
  await setLanguage(page, "ch");
  assert.ok(!page.requests.some((path) => path.includes("pinyin-pro")), "pinyin-pro is not loaded before it is needed");
  await typeText(page, "我喜欢北京的花儿。2026年");
  await page.waitForFunction(() => document.querySelectorAll("#results .result > .line:not(.print-only)").length === 4);
  assert.deepEqual(await pinyinTags(page), ["Pinyin", "💯 IPA", "🤪 Thuần Việt", "🤓 Sát âm"]);
  assert.equal(await text(page, "#results .line.rom output"), "wǒ xǐhuan běijīng de huār. nián");
  assert.ok(page.requests.some((path) => path.includes("pinyin-pro@")), "pinyin-pro is loaded by the first conversion");
  assert.ok((await text(page, "#notes")).includes("2026"), "the numbers that are not read are in the notes");
  assert.ok((await page.evaluate(() => location.hash)).includes("t=%E6%88%91"), "the link holds the characters");
  await page.click("#results .line.rom .btn:last-child");
  await page.waitForFunction(() => document.getElementById("text").value.startsWith("wǒ xǐhuan"));
  await page.waitForFunction(() => document.querySelectorAll("#results .result > .line:not(.print-only)").length === 3);
  assert.equal(await page.$eval("#speak", (el) => el.disabled), true, "there is no voice for pinyin");
});

await scenario("Chinese sentence view: characters, pinyin, then the converted lines", async (page) => {
  await setLanguage(page, "ch");
  await typeText(page, "你好。我很好！");
  await page.waitForFunction(() => document.querySelectorAll("#results .result > .line:not(.print-only)").length === 4);
  await page.click('#view-switch [data-view="sentences"]');
  await page.waitForFunction(() => document.querySelectorAll("#results .pair").length === 2);
  assert.deepEqual(await tags(page, "#results .pair:first-child .tag"), ["Gốc", "Pinyin", "💯 IPA", "🤓 Sát âm", "🤪 Thuần Việt"]);
  assert.equal(await text(page, "#results .pair:first-child .line.src .text"), "你好。");
  assert.equal(await text(page, "#results .pair:first-child .line.rom .text"), "nǐhǎo.");
  await page.evaluate(() => { // select the characters: the pinyin and the converted words light up
    const word = document.querySelector("#results .pair .line.src .w");
    const range = document.createRange();
    range.selectNodeContents(word);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
  });
  await page.waitForFunction(() => document.querySelectorAll("#results .pair:first-child .line:not(.src) .w.hl").length >= 3);
});

await scenario("a file of Chinese characters: each line shows the characters and their pinyin", async (page) => {
  await setLanguage(page, "ch");
  await page.$eval("#file", (input) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(["你好\n\n谢谢你"], "hanzi.txt", { type: "text/plain" }));
    input.files = transfer.files;
    input.dispatchEvent(new Event("change"));
  });
  await page.waitForFunction(() => document.getElementById("file-label").textContent.includes("hanzi.txt"));
  await page.click("#convert");
  await page.waitForFunction(() => document.querySelectorAll("#results .batch-line").length === 2);
  assert.deepEqual(await tags(page, "#results .batch-line .src"), ["Dòng 1: 你好 (nǐhǎo)", "Dòng 3: 谢谢你 (xièxie nǐ)"]);
});

await scenario("Japanese kanji: the page asks before it downloads the dictionary, then converts; kana need no dictionary", async (page) => {
  await setLanguage(page, "ja");
  await typeText(page, "ありがとうございます");
  await page.waitForFunction(() => document.querySelectorAll("#results .result > .line:not(.print-only)").length === 4); // kana only: no dictionary, no question
  assert.ok(!page.requests.some((path) => path.includes("kuromoji")), "nothing of kuromoji for kana");
  assert.ok((await text(page, "#notes")).includes("without the dictionary"));
  await typeText(page, "私は学生です。");
  await page.waitForSelector("#results .dict-ask");
  assert.ok(!page.requests.some((path) => path.endsWith(".dat.gz") || path.endsWith("kuromoji.js")), "asked first: nothing downloaded but the size list");
  await page.click("#results .dict-ask .btn.primary");
  await page.waitForFunction(() => document.querySelectorAll("#results .result > .line:not(.print-only)").length === 4, { timeout: 60000 });
  assert.equal(await text(page, "#results .line.rom output"), "watashi wa gakusei desu.");
  assert.deepEqual(await pinyinTags(page), ["Rōmaji", "💯 IPA", "🤪 Thuần Việt", "🤓 Sát âm"]);
  assert.equal(await page.evaluate(() => localStorage.getItem("vietify.jaDict")), "1");
  assert.ok(page.requests.filter((path) => path.includes("/dict/") && path.endsWith(".dat.gz")).length >= 12);
  await page.click('#view-switch [data-view="sentences"]');
  await page.waitForFunction(() => document.querySelectorAll("#results .pair").length === 1);
  assert.deepEqual(await tags(page, "#results .pair .tag"), ["Gốc", "Rōmaji", "💯 IPA", "🤓 Sát âm", "🤪 Thuần Việt"]);
  assert.equal(await text(page, "#results .pair .line.src .text"), "私は学生です。");
});

await scenario("Japanese: once agreed, kanji convert at once (no question)", async (page) => {
  await page.waitForFunction(() => document.querySelectorAll("#results .result > .line:not(.print-only)").length === 4, { timeout: 60000 });
  assert.equal(await text(page, "#results .line.rom output"), "nippon e iku");
  assert.equal(await page.$$eval("#results .dict-ask", (nodes) => nodes.length), 0);
}, `${base}#l=ja&t=${encodeURIComponent("日本へ行く")}`, { before: (page) => page.evaluateOnNewDocument(() => localStorage.setItem("vietify.jaDict", "1")) });

await scenario("a shared link with Chinese characters opens converted", async (page) => {
  assert.equal(await page.$eval("#text", (el) => el.value), "你好");
  await page.waitForFunction(() => document.querySelectorAll("#results .result > .line:not(.print-only)").length === 4);
}, `${base}#l=ch&t=${encodeURIComponent("你好")}`);

await scenario("eSpeak: nothing downloaded for a written language, only the data of the language otherwise", async (page) => {
  await page.waitForFunction(() => document.getElementById("language").value === "ch");
  await new Promise((resolve) => setTimeout(resolve, 3500)); // past the idle preload
  assert.deepEqual(page.requests.filter((path) => path.startsWith("/espeak/")), [], "ch, ja, ko are not read by eSpeak");
  await setLanguage(page, "fr");
  await page.waitForFunction(() => document.querySelector("#examples .link"));
  await page.waitForFunction(() => performance.getEntriesByType("resource").some((entry) => entry.name.includes("fr_dict")), { timeout: 8000 });
  const loaded = page.requests.filter((path) => path.includes("/espeak/data/"));
  assert.ok(loaded.some((path) => path.endsWith("fr_dict")) && loaded.some((path) => path.endsWith("en_dict")), loaded.join(" "));
  assert.ok(!loaded.some((path) => path.endsWith("ru_dict") || path.endsWith("cmn_dict")), loaded.join(" "));
}, base, { before: (page) => page.evaluateOnNewDocument(() => localStorage.setItem("vietify.lang", "ch")) });

await scenario("eSpeak: a visitor who saves data gets the engine when a conversion needs it", async (page) => {
  await new Promise((resolve) => setTimeout(resolve, 3500));
  assert.deepEqual(page.requests.filter((path) => path.startsWith("/espeak/")), [], "no preload with Save-Data");
  await typeText(page, "Bonjour");
  await rows(page);
  assert.ok(page.requests.some((path) => path.endsWith("fr_dict")));
}, base, { before: async (page) => {
  await page.evaluateOnNewDocument(() => { localStorage.setItem("vietify.lang", "fr"); Object.defineProperty(navigator, "connection", { value: { saveData: true, effectiveType: "4g" } }); });
} });

await scenario("the service worker registers", async (page) => {
  await page.waitForFunction(async () => Boolean(await navigator.serviceWorker.getRegistration()));
});

await browser.close();
server.close();
console.log(failed ? `\n${failed} scenario(s) failed` : `\nall ${results.length} scenarios passed`);
process.exit(failed ? 1 : 0);
