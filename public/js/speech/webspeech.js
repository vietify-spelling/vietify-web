// Speech through the browser's own voices (Web Speech API). In Chrome the voices are the network
// "Google ..." ones, in Edge the "Microsoft ... Online (Natural)" ones: far more natural than eSpeak.
// Local OS voices are not used: on Linux they are eSpeak through speech-dispatcher (robotic).
// Design and open points: devDoc/webspeech.md.

import { splitSentences } from "../ui/sentences.js";

/**
 * Vietify language code -> BCP-47 tags to try, best first. Not listed (ipa): no browser voice.
 * `ch` and `ja` read the original script (Chinese characters, kanji and kana); there is no voice for
 * pinyin or romaji (the app asks for the original text).
 */
export const SPEECH_LANGS = {
  "en-gb": ["en-GB"],
  "en-us": ["en-US"],
  fr: ["fr-FR", "fr"],
  de: ["de-DE", "de"],
  "es-es": ["es-ES"],
  "es-419": ["es-MX", "es-US", "es-419", "es-AR", "es-CO"],
  ru: ["ru-RU", "ru"],
  ko: ["ko-KR", "ko"],
  ch: ["zh-CN", "zh"],
  ja: ["ja-JP", "ja"],
};

/** Longest piece given to one utterance. Chrome's Google voices stop after ~15 s of speech. */
export const MAX_CHUNK = 180;
/** The same in Chinese and Japanese: a character is a whole syllable or more, so 180 of them are far more than 15 s. */
export const MAX_CHUNK_CHINESE = 50;

const CJK = new Set(["ch", "ja"]);
const maxChunk = (language) => (CJK.has(language) ? MAX_CHUNK_CHINESE : MAX_CHUNK);

const norm = (tag) => String(tag).replace("_", "-").toLowerCase(); // Android reports en_US
const primary = (tag) => norm(tag).split("-")[0];

/** How good a voice is: higher is better, below 20 means a local (robotic) voice. */
export function scoreVoice(voice, tags) {
  const name = voice.name ?? "";
  let score = 0;
  if (/natural/i.test(name)) score += 100;
  if (/online/i.test(name)) score += 50;
  if (/^google/i.test(name)) score += 30;
  if (voice.localService === false) score += 20;
  const rank = tags.findIndex((tag) => norm(tag) === norm(voice.lang));
  if (rank >= 0) score += 10 - rank; // the first wanted region wins
  return score;
}

/** True on desktop Linux, where local voices are eSpeak (robotic). Android and ChromeOS have good ones. */
export function isLinuxDesktop(userAgent = globalThis.navigator?.userAgent ?? "") {
  return /Linux|X11/.test(userAgent) && !/Android|CrOS/.test(userAgent);
}

/** Drop the `<fr>`/`</fr>` markers of English text (EN-118): they must not be read aloud. */
export const stripMarkers = (text) => text.replace(/<\/?fr>/gi, "");

/**
 * The best voice for a Vietify language, or null. A network, Google or Natural voice always counts;
 * a local one only with `allowLocal` (everywhere except desktop Linux, decision 2).
 */
export function pickVoice(voices, language, allowLocal = false) {
  const tags = SPEECH_LANGS[language];
  if (!tags) return null;
  const wanted = primary(tags[0]);
  let best = null;
  let bestScore = allowLocal ? -1 : 19; // below 20 is a local voice
  for (const voice of voices) {
    if (primary(voice.lang) !== wanted) continue;
    const score = scoreVoice(voice, tags);
    if (score > bestScore) { best = voice; bestScore = score; }
  }
  return best;
}

/**
 * Cut text into pieces of at most `max` characters, at sentence ends, then at commas, then spaces:
 * [{ text, sentence }], `sentence` the position of the sentence the piece belongs to.
 */
export function chunkSentences(text, language, max = maxChunk(language)) {
  const pieces = [];
  splitSentences(text, language).forEach((sentence, index) => {
    let rest = sentence.trim();
    while (rest.length > max) {
      const head = rest.slice(0, max);
      let cut = Math.max(head.lastIndexOf(", "), head.lastIndexOf("; "), head.lastIndexOf(": "), head.lastIndexOf("，"), head.lastIndexOf("、"), head.lastIndexOf("；"), head.lastIndexOf("：")) + 1; // CJK commas have no space after them
      if (cut < max / 2) cut = Math.max(cut, head.lastIndexOf(" ") + 1);
      if (cut < (CJK.has(language) ? 2 : max / 4)) cut = max; // no good place: cut hard (Chinese, Japanese: any comma will do, there are no spaces)
      pieces.push({ text: rest.slice(0, cut).trim(), sentence: index });
      rest = rest.slice(cut).trim();
    }
    if (rest) pieces.push({ text: rest, sentence: index });
  });
  return pieces;
}

/** The texts of `chunkSentences`. */
export const chunkText = (text, language, max = maxChunk(language)) => chunkSentences(text, language, max).map((piece) => piece.text);

/** The voice list. Chrome fills it late, so wait for `voiceschanged` (at most `timeout` ms). */
export function loadVoices(synth, timeout = 1500) {
  const now = synth.getVoices();
  if (now.length) return Promise.resolve(now);
  return new Promise((resolve) => {
    const done = () => { synth.removeEventListener?.("voiceschanged", done); clearTimeout(timer); resolve(synth.getVoices()); };
    const timer = setTimeout(done, timeout);
    synth.addEventListener?.("voiceschanged", done);
  });
}

/**
 * Speaker for one page. `synth` and `Utterance` are parameters so tests need no browser.
 * `speak` resolves when the text has been read (or stopped) and rejects with the voice's error.
 */
export function createWebSpeech(synth = globalThis.speechSynthesis, Utterance = globalThis.SpeechSynthesisUtterance, allowLocal = !isLinuxDesktop()) {
  let voices = [];
  let session = 0; // a new speak() or stop() ends the one before
  let held = []; // a reference to every live utterance: Chrome may collect one and never fire `end`

  return {
    /** True if the browser has the Web Speech API at all. */
    available: Boolean(synth && Utterance),

    /** Load the voice list; call once at start-up and after `voiceschanged`. */
    async refresh() {
      if (!synth) return;
      voices = await loadVoices(synth);
    },

    /** True if there is a good voice for this language right now. */
    canSpeak(language) {
      return Boolean(synth && Utterance && pickVoice(voices.length ? voices : synth.getVoices(), language, allowLocal));
    },

    voiceFor(language) { return pickVoice(voices.length ? voices : synth.getVoices(), language, allowLocal); },

    /** `onChunk(sentence)` is called before each piece is spoken, and with null at the end. */
    async speak(text, language, onChunk = null) {
      const voice = this.voiceFor(language);
      if (!voice) throw new Error(`no network voice for ${language}`);
      const mine = ++session;
      synth.cancel();
      const chunks = chunkSentences(text, language);
      held = chunks.map((chunk) => {
        const utterance = new Utterance(chunk.text);
        utterance.sentence = chunk.sentence;
        utterance.voice = voice;
        utterance.lang = voice.lang;
        return utterance;
      });
      for (const utterance of held) {
        if (mine !== session) return; // stopped or replaced
        onChunk?.(utterance.sentence);
        await new Promise((resolve, reject) => {
          utterance.onend = resolve;
          utterance.onerror = (event) => {
            // cancel() reports "canceled"/"interrupted": that is a stop, not a failure
            if (event?.error === "canceled" || event?.error === "interrupted") resolve();
            else reject(new Error(event?.error ?? "speech error"));
          };
          synth.speak(utterance);
        });
      }
      if (mine === session) { held = []; onChunk?.(null); }
    },

    stop() {
      session++;
      held = [];
      synth?.cancel();
    },

    get speaking() { return held.length > 0; },
  };
}
