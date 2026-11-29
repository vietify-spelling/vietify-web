// The text, language and options in the URL hash, so a result can be shared as a link (no server).
//   #l=fr&t=Bonjour&o.fr.liaison=arrow

export const MAX_SHARED_TEXT = 1500; // longer text is not put in the link

/** The hash for a conversion ("" when the text is empty or too long to share). */
export function encodeHash({ language, text, options = {} }) {
  if (!text.trim() || text.length > MAX_SHARED_TEXT) return "";
  const params = new URLSearchParams({ l: language, t: text });
  for (const [name, value] of Object.entries(options)) params.set(`o.${name}`, value);
  return `#${params}`;
}

/**
 * Read a hash back: { language, text, options } or null. A language or option value that is not
 * known is dropped (`languages`: the language codes, `choices`: option name -> allowed values).
 */
export function decodeHash(hash, { languages, choices }) {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const text = params.get("t");
  const language = params.get("l");
  if (!text || !text.trim() || text.length > MAX_SHARED_TEXT || !languages.includes(language)) return null;
  const options = {};
  for (const [key, value] of params) {
    const name = key.startsWith("o.") ? key.slice(2) : null;
    if (name && Object.hasOwn(choices, name) && choices[name].includes(value)) options[name] = value;
  }
  return { language, text, options };
}
