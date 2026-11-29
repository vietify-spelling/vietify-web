// The Japanese tokenizer (kuromoji) in a Web Worker: building it takes seconds and 100–200 MB, which
// must not freeze the page. Classic worker (importScripts: the kuromoji build is a plain script).
// Messages: { id, type: "init", script, dictPath } -> { id, ok }; { id, type: "tokenize", texts } ->
// { id, ok, result: [tokens of each text] }. See ja-dictionary.js.

let tokenizer = null;

self.onmessage = async ({ data }) => {
  const { id, type } = data;
  try {
    if (type === "init") {
      importScripts(data.script);
      tokenizer = await new Promise((resolve, reject) => {
        self.kuromoji.builder({ dicPath: data.dictPath }).build((error, built) => (error ? reject(error) : resolve(built)));
      });
      self.postMessage({ id, ok: true });
    } else if (type === "tokenize") {
      const result = data.texts.map((text) => tokenizer.tokenize(text).map((token) => ({
        surface_form: token.surface_form, pronunciation: token.pronunciation, reading: token.reading,
        pos: token.pos, pos_detail_1: token.pos_detail_1, basic_form: token.basic_form,
      })));
      self.postMessage({ id, ok: true, result });
    }
  } catch (error) {
    self.postMessage({ id, ok: false, error: String(error?.message ?? error) });
  }
};
