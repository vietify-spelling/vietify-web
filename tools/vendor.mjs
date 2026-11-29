// Copies the libraries the page loads from node_modules to public/vendor/<name>@<version>/
// (the page has no bundler). The version is in the folder name, so a cached copy is never stale.
// Run `npm install` then `npm run vendor`, and commit public/vendor/.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

// name -> [from, to] pairs, relative to the package and to the vendor folder
const LIBRARIES = {
  "pinyin-pro": [["dist/esm", "."], ["LICENSE", "LICENSE"]],
  // the browser build, the dictionary (gzip files, 18 MB: loaded only when Japanese kanji are typed),
  // and the notices the licence asks for
  kuromoji: [["build/kuromoji.js", "kuromoji.js"], ["dict", "dict"], ["LICENSE-2.0.txt", "LICENSE-2.0.txt"], ["NOTICE.md", "NOTICE.md"]],
};

for (const [name, pairs] of Object.entries(LIBRARIES)) {
  const dir = `${root}node_modules/${name}`;
  if (!existsSync(dir)) throw new Error(`${name} is not installed: run npm install`);
  const { version } = JSON.parse(readFileSync(`${dir}/package.json`, "utf8"));
  const target = `${root}public/vendor/${name}@${version}`;
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  for (const [from, to] of pairs) cpSync(`${dir}/${from}`, `${target}/${to}`, { recursive: true });
  if (name === "kuromoji") { // the sizes, so the page can show the progress of the download
    const files = Object.fromEntries(readdirSync(`${target}/dict`).sort().map((file) => [file, statSync(`${target}/dict/${file}`).size]));
    writeFileSync(`${target}/dict/files.json`, `${JSON.stringify(files)}\n`);
  }
  console.log(`${name}@${version} -> public/vendor/${name}@${version}/`);
}
