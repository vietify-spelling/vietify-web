// Browser voice choice, chunking and the speaker (public/js/speech/webspeech.js), with a fake synth.
import test from "node:test";
import assert from "node:assert/strict";
import { SPEECH_LANGS, MAX_CHUNK, MAX_CHUNK_CHINESE, chunkSentences, chunkText, createWebSpeech, isLinuxDesktop, pickVoice, scoreVoice, stripMarkers } from "../public/js/speech/webspeech.js";
import { LANGUAGES } from "../public/js/core/languages.js";

const v = (name, lang, localService) => ({ name, lang, localService });

test("pickVoice: Natural beats Google beats local; a local voice alone is refused", () => {
  const voices = [v("French (France)", "fr-FR", true), v("Google français", "fr-FR", false), v("Microsoft Denise Online (Natural) - French (France)", "fr-FR", false)];
  assert.match(pickVoice(voices, "fr").name, /Natural/);
  assert.equal(pickVoice(voices.slice(0, 2), "fr").name, "Google français");
  assert.equal(pickVoice(voices.slice(0, 1), "fr"), null);
});

test("pickVoice: region is respected and Android underscores work", () => {
  const voices = [v("Google US English", "en_US", false), v("Google UK English Female", "en-GB", false)];
  assert.equal(pickVoice(voices, "en-gb").lang, "en-GB");
  assert.equal(pickVoice(voices, "en-us").lang, "en_US");
  assert.equal(pickVoice(voices, "de"), null);
});

test("pickVoice: es-419 takes a Latin American voice before Spain's", () => {
  const voices = [v("Google español", "es-ES", false), v("Google español de Estados Unidos", "es-US", false)];
  assert.equal(pickVoice(voices, "es-419").lang, "es-US");
  assert.equal(pickVoice(voices, "es-es").lang, "es-ES");
});

test("no browser voice for ipa; ch and ja have one, for the original script", () => {
  assert.equal(SPEECH_LANGS.ipa, undefined);
  assert.equal(pickVoice([v("Google 日本語", "ja-JP", false)], "ja").lang, "ja-JP");
  assert.equal(pickVoice([v("Google 日本語", "ja-JP", false)], "ch"), null);
  const voices = [v("Google 國語（臺灣）", "zh-TW", false), v("Google 普通话（中国大陆）", "zh-CN", false)];
  assert.equal(pickVoice(voices, "ch").lang, "zh-CN");
  for (const code of Object.keys(SPEECH_LANGS)) assert.ok(LANGUAGES.has(code), code);
});

test("scoreVoice: a local voice scores below the bar", () => {
  assert.ok(scoreVoice(v("espeak", "fr", true), ["fr-FR"]) < 20);
});

test("chunkText: sentences stay whole, long ones are cut under the limit", () => {
  assert.deepEqual(chunkText("Bonjour. Ça va ?", "fr"), ["Bonjour.", "Ça va ?"]);
  const long = Array.from({ length: 60 }, (_, i) => `mot${i}`).join(" ") + ".";
  const pieces = chunkText(long, "fr");
  assert.ok(pieces.length > 1);
  for (const piece of pieces) assert.ok(piece.length <= MAX_CHUNK, piece.length);
  assert.equal(pieces.join(" "), long);
  assert.equal(chunkText("x".repeat(400), "en-us").every((p) => p.length <= MAX_CHUNK), true);
});

test("chunkText: Chinese is cut at its own commas, in short pieces", () => {
  const clause = "我今天早上去了很远的地方看望我的老朋友";
  const text = `${[clause, clause, clause, clause].join("，")}。`;
  const pieces = chunkText(text, "ch");
  assert.ok(pieces.length > 1);
  for (const piece of pieces) assert.ok(piece.length <= MAX_CHUNK_CHINESE, piece.length);
  assert.ok(pieces.slice(0, -1).every((piece) => piece.endsWith("，")), pieces.join(" | "));
  assert.deepEqual(chunkText("你好。我很好！", "ch"), ["你好。", "我很好！"]);
});

function fakeSynth(voices) {
  const spoken = [];
  const synth = {
    spoken, cancelled: 0,
    getVoices: () => voices,
    cancel() { this.cancelled++; },
    speak(utterance) { spoken.push(utterance); queueMicrotask(() => utterance.onend()); },
  };
  return synth;
}
class FakeUtterance { constructor(text) { this.text = text; } }

test("speak: one utterance per sentence, with the chosen voice, in order", async () => {
  const synth = fakeSynth([v("Google français", "fr-FR", false)]);
  const speech = createWebSpeech(synth, FakeUtterance);
  await speech.refresh();
  assert.ok(speech.canSpeak("fr"));
  assert.ok(!speech.canSpeak("de"));
  await speech.speak("Un. Deux.", "fr");
  assert.deepEqual(synth.spoken.map((u) => u.text), ["Un.", "Deux."]);
  assert.equal(synth.spoken[0].voice.name, "Google français");
  assert.equal(synth.spoken[0].lang, "fr-FR");
  assert.equal(speech.speaking, false);
});

test("speak: stop ends the run, a 'canceled' error is not a failure, a real error rejects", async () => {
  const voices = [v("Google français", "fr-FR", false)];
  const synth = fakeSynth(voices);
  synth.speak = function (u) { this.spoken.push(u); queueMicrotask(() => { speech.stop(); u.onerror({ error: "canceled" }); }); };
  const speech = createWebSpeech(synth, FakeUtterance);
  await speech.speak("Un. Deux. Trois.", "fr");
  assert.equal(synth.spoken.length, 1); // stopped after the first
  const bad = fakeSynth(voices);
  bad.speak = (u) => queueMicrotask(() => u.onerror({ error: "network" }));
  await assert.rejects(createWebSpeech(bad, FakeUtterance).speak("Un.", "fr"), /network/);
  await assert.rejects(createWebSpeech(fakeSynth([]), FakeUtterance).speak("Un.", "fr"), /no network voice/);
});

test("local voices: refused on desktop Linux, allowed elsewhere, network still preferred", () => {
  const local = v("French (France)", "fr-FR", true);
  assert.equal(pickVoice([local], "fr"), null);
  assert.equal(pickVoice([local], "fr", true), local);
  const google = v("Google français", "fr-FR", false);
  assert.equal(pickVoice([local, google], "fr", true), google);
  assert.equal(pickVoice([local], "de", true), null);
  assert.equal(isLinuxDesktop("Mozilla/5.0 (X11; Linux x86_64) Chrome/120"), true);
  assert.equal(isLinuxDesktop("Mozilla/5.0 (Linux; Android 14) Chrome/120"), false);
  assert.equal(isLinuxDesktop("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605"), false);
  assert.equal(isLinuxDesktop("Mozilla/5.0 (X11; CrOS x86_64 14541) Chrome/120"), false);
});

test("stripMarkers removes <fr> tags only", () => {
  assert.equal(stripMarkers("a <fr>bonjour</fr> b"), "a bonjour b");
  assert.equal(stripMarkers("1 < 2"), "1 < 2");
});

test("chunkSentences: each piece knows its sentence, a long sentence stays one sentence", () => {
  const long = Array.from({ length: 60 }, (_, i) => `mot${i}`).join(" ") + ".";
  const pieces = chunkSentences(`Un. ${long[0].toUpperCase()}${long.slice(1)} Trois.`, "fr");
  assert.equal(pieces[0].sentence, 0);
  assert.ok(pieces.filter((p) => p.sentence === 1).length > 1);
  assert.equal(pieces.at(-1).sentence, 2);
  assert.deepEqual(chunkText("Un. Deux.", "fr"), ["Un.", "Deux."]);
});

test("speak: onChunk gets the sentence before each piece and null at the end", async () => {
  const synth = fakeSynth([v("Google français", "fr-FR", false)]);
  const speech = createWebSpeech(synth, FakeUtterance);
  await speech.refresh();
  const seen = [];
  await speech.speak("Un. Deux. Trois.", "fr", (sentence) => seen.push(sentence));
  assert.deepEqual(seen, [0, 1, 2, null]);
});
