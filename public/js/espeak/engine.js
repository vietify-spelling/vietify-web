// Loader and thin wrapper for the eSpeak NG WebAssembly build (see wasm/). The files it loads are
// in public/espeak/.

// Language code (CLI/UI) -> eSpeak voice identifier. These are the identifiers
// phonemizer resolves for fr-fr, en-us, ... on eSpeak NG 1.51. Only the languages eSpeak
// phonemizes: Mandarin, Japanese and Korean are read from pinyin / Hepburn / Hangul and have no
// offline voice (browser voices only).
export const VOICES = {
  "en-gb": "gmw/en",
  "en-us": "gmw/en-US",
  fr: "roa/fr",
  de: "gmw/de",
  "es-es": "roa/es",
  "es-419": "roa/es-419",
  ru: "zle/ru",
};

// The data of a language is a group of files (public/espeak/data/groups.json, made by
// wasm/build.sh from wasm/data-groups.json); the browser loads `base` and the groups it needs.
export const GROUP_OF = { "en-gb": "en", "en-us": "en", fr: "fr", de: "de", "es-es": "es", "es-419": "es", ru: "ru" };

/**
 * The data groups a conversion of `text` in `language` needs. English is always loaded with it:
 * eSpeak switches to the English voice for a word in another script (`(en)` in the output of
 * French, German, Spanish and Russian; without its data the output differs). English text can hold
 * `<fr>…</fr>` pieces that are converted as French (EN-118).
 */
export function groupsFor(language, text = "") {
  const group = GROUP_OF[language];
  if (!group) return [];
  const groups = new Set([group, "en"]);
  if (group === "en" && /<fr>/i.test(text)) groups.add("fr");
  return [...groups];
}

const MOUNT = "/espeak-ng-data";

/** Read one file of the data folder: fetch in the browser, the file system in Node (tests). */
async function readDataFile(base, path) {
  const url = new URL(`data/${path}`, base);
  if (url.protocol === "file:") {
    const { readFile } = await import("node:fs/promises");
    return new Uint8Array(await readFile(url));
  }
  const response = await fetch(url);
  if (!response.ok) throw new Error(`eSpeak data ${path}: ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

export class Espeak {
  #m;
  #voice = null;
  #groups;
  #read;
  #loaded = new Set();
  #loading = new Map();
  #cwrap(name, ret, args) {
    return this.#m.cwrap(name, ret, args);
  }

  /** `module` is the Emscripten module with the base group already in its file system. */
  constructor(module, { groups, read, loaded = [] }) {
    this.#m = module;
    this.#groups = groups;
    this.#read = read;
    for (const name of loaded) this.#loaded.add(name);
    this._phonemize = this.#cwrap("vf_phonemize", "string", ["string"]);
    this._setVoice = this.#cwrap("vf_set_voice", "number", ["string"]);
    this._synth = this.#cwrap("vf_synth", "number", ["string"]);
    this._pcm = this.#cwrap("vf_pcm", "number", []);
    const rate = this.#cwrap("vf_init", "number", ["string"])("/");
    if (rate <= 0) throw new Error(`eSpeak failed to initialise (${rate})`);
    this.sampleRate = rate;
  }

  /** The groups that are in the file system. */
  get loadedGroups() {
    return [...this.#loaded];
  }

  /** Load one data group once (concurrent calls share the download). */
  #load(name) {
    if (this.#loaded.has(name)) return Promise.resolve();
    if (!this.#loading.has(name)) {
      const files = this.#groups[name];
      if (!files) return Promise.reject(new Error(`unknown eSpeak data group '${name}'`));
      const done = Promise.all(files.map(async (file) => [file, await this.#read(file)])).then((all) => {
        for (const [file, bytes] of all) writeFile(this.#m, file, bytes);
        this.#loaded.add(name);
      }).finally(() => this.#loading.delete(name));
      this.#loading.set(name, done);
    }
    return this.#loading.get(name);
  }

  /** Load the data a conversion of `text` in `language` needs. Call it before setLanguage / speaking. */
  async prepare(language, text = "") {
    await Promise.all(groupsFor(language, text).map((name) => this.#load(name)));
  }

  /** Load the data of every language (tests). */
  async prepareAll() {
    await Promise.all(Object.keys(this.#groups).map((name) => this.#load(name)));
  }

  /** Select the voice for a Vietify language code (its data must be loaded: `prepare`). */
  setLanguage(language) {
    const voice = VOICES[language];
    if (!voice) throw new Error(`no eSpeak voice for language '${language}'`);
    if (!this.#loaded.has(GROUP_OF[language])) throw new Error(`eSpeak data for '${language}' is not loaded`);
    if (voice === this.#voice) return;
    const status = this._setVoice(voice);
    if (status !== 0) throw new Error(`eSpeak voice '${voice}' not found (${status})`);
    this.#voice = voice;
  }

  /** Raw IPA with "_" between phonemes (what phonemizer reads from eSpeak). */
  textToPhonemes(text) {
    return this._phonemize(text);
  }

  /** Speak text with the current voice -> { samples: Int16Array, sampleRate }. */
  synthesize(text) {
    const count = this._synth(text);
    if (count < 0) throw new Error("eSpeak could not synthesise this text");
    const start = this._pcm() >> 1;
    return { samples: this.#m.HEAP16.slice(start, start + count), sampleRate: this.sampleRate };
  }
}

function writeFile(module, file, bytes) {
  const path = `${MOUNT}/${file}`;
  module.FS.mkdirTree(path.slice(0, path.lastIndexOf("/")));
  module.FS.writeFile(path, bytes);
}

/**
 * Load the module and the base tables. In the browser, files resolve next to this script; in Node
 * (tests) pass `locateFile` returning filesystem paths for the .wasm. The data of a language comes
 * with `engine.prepare(language, text)`.
 */
export async function loadEspeak({ locateFile } = {}) {
  const base = new URL("../../espeak/", import.meta.url);
  const read = (path) => readDataFile(base, path);
  const [{ default: createEspeak }, groups] = await Promise.all([
    import(new URL("espeak.js", base).href),
    read("groups.json").then((bytes) => JSON.parse(new TextDecoder().decode(bytes))),
  ]);
  const module = await createEspeak({ locateFile: locateFile ?? ((file) => new URL(file, base).href) });
  await Promise.all(groups.base.map(async (file) => writeFile(module, file, await read(file))));
  const { base: _base, ...languages } = groups;
  return new Espeak(module, { groups: languages, read, loaded: [] });
}
