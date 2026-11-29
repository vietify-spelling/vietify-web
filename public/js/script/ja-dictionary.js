// The Japanese dictionary and tokenizer, loaded only when kanji are typed (and the user agreed:
// the dictionary is about 18 MB). The files are in public/vendor/kuromoji@x/ (same origin: nothing is
// uploaded anywhere); the service worker keeps them, so the download happens once.
//
//   loadTokenizer({ onStatus }) -> async (texts) => [tokens of each text]
//
// `onStatus({ stage: "download", percent })` while the files come, `{ stage: "build" }` while the
// worker builds the tokenizer. The first call downloads (with progress, so it can be shown: kuromoji
// itself has none), the worker then reads the same files from the cache.

import { VietifyError } from "../core/errors.js";

const BASE = new URL("../../vendor/kuromoji@0.1.2/", import.meta.url);
const DICTIONARY = new URL("dict/", BASE);

let loading = null;
let loaded = false;

/** True once the tokenizer is built in this page. */
export const isLoaded = () => loaded;

/** Size of the dictionary in bytes, from the list the vendor tool wrote; null if it cannot be read. */
export async function dictionarySize() {
  try {
    const files = await (await fetch(new URL("files.json", DICTIONARY))).json();
    return Object.values(files).reduce((sum, size) => sum + size, 0);
  } catch { return null; }
}

/** Download the files, counting the bytes. The responses are kept by the service worker. */
async function download(onStatus) {
  const files = await (await fetch(new URL("files.json", DICTIONARY))).json();
  const total = Object.values(files).reduce((sum, size) => sum + size, 0);
  let done = 0;
  onStatus({ stage: "download", percent: 0 });
  await Promise.all(Object.keys(files).map(async (name) => {
    const response = await fetch(new URL(name, DICTIONARY));
    if (!response.ok) throw new VietifyError(`could not download the Japanese dictionary (${name}: ${response.status})`);
    const reader = response.body.getReader();
    for (;;) {
      const { done: end, value } = await reader.read();
      if (end) break;
      done += value.length;
      onStatus({ stage: "download", percent: Math.min(100, Math.floor((done / total) * 100)) });
    }
  }));
}

/** Messages to the worker, answered by id. A crash of the worker (memory) fails everything waiting. */
function connect(worker) {
  let next = 0;
  const waiting = new Map();
  const fail = (message) => { for (const { reject } of waiting.values()) reject(new VietifyError(message)); waiting.clear(); };
  worker.onmessage = ({ data }) => {
    const entry = waiting.get(data.id);
    if (!entry) return;
    waiting.delete(data.id);
    if (data.ok) entry.resolve(data.result);
    else entry.reject(new VietifyError(explain(data.error)));
  };
  worker.onerror = (event) => fail(`the Japanese tokenizer stopped (${event.message || "out of memory?"}); type romaji instead`);
  return (message) => new Promise((resolve, reject) => {
    const id = next++;
    waiting.set(id, { resolve, reject });
    worker.postMessage({ id, ...message });
  });
}

/** A dictionary file that arrives decoded already (a server that adds Content-Encoding: gzip) fails like this. */
const explain = (error) => (/signature|gzip|header/i.test(error)
  ? `${error}: the server sends the dictionary files with Content-Encoding: gzip, they must be sent as they are`
  : error);

/** The tokenizer, built once; later calls share it. */
export function loadTokenizer({ onStatus = () => {} } = {}) {
  loading ??= (async () => {
    await download(onStatus);
    onStatus({ stage: "build" });
    const worker = new Worker(new URL("./ja-worker.js", import.meta.url));
    const send = connect(worker);
    await send({ type: "init", script: new URL("kuromoji.js", BASE).href, dictPath: DICTIONARY.pathname });
    loaded = true;
    return (texts) => send({ type: "tokenize", texts });
  })().catch((error) => {
    loading = null; // try again next time
    throw error;
  });
  return loading;
}
