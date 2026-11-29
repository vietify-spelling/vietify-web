import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { loadEspeak } from "../public/js/espeak/engine.js";

const espeakDir = new URL("../public/espeak/", import.meta.url);

let engine;
const locateFile = (file) => fileURLToPath(new URL(file, espeakDir));

/** Shared eSpeak WASM engine for tests, the data of every language loaded (from disk, no server needed). */
export async function getEngine() {
  if (!engine) {
    engine = await loadEspeak({ locateFile });
    await engine.prepareAll();
  }
  return engine;
}

let tokenizer;
/** The kuromoji tokenizer of the Japanese pre-step, from node_modules (the page runs it in a worker): async (texts) => tokens of each text. */
export async function getTokenize() {
  if (!tokenizer) {
    const kuromoji = createRequire(import.meta.url)("kuromoji");
    const dicPath = fileURLToPath(new URL("../node_modules/kuromoji/dict", import.meta.url));
    const built = await new Promise((resolve, reject) => kuromoji.builder({ dicPath }).build((error, result) => (error ? reject(error) : resolve(result))));
    tokenizer = async (texts) => texts.map((text) => built.tokenize(text));
  }
  return tokenizer;
}

/** A new engine that has only the base tables: for tests of what a language needs. */
export const newEngine = () => loadEspeak({ locateFile });
