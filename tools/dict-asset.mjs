// The Japanese dictionary (12 files, 18 MB) is not in git: it is a GitHub Release asset, put in
// public/vendor/ when the site is built (.github/workflows/pages.yml). Run from the repo root.
//
//   node tools/dict-asset.mjs pack    make dist-assets/kuromoji-dict-<v>.tar from public/vendor (after
//                                     `npm run vendor`), write its sha256 to tools/dict-asset.json,
//                                     print the command that uploads it (nothing is uploaded here)
//   node tools/dict-asset.mjs fetch   download the asset, check its sha256 and the size of every
//                                     file (dict/files.json is in git), unpack into public/vendor/
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const { dependencies } = JSON.parse(readFileSync(`${root}package.json`, "utf8")); // not node_modules: CI has none
const version = dependencies.kuromoji;
const REPO = "vietify-spelling/vietify-web";
const TAG = `kuromoji-dict-${version}`;
const FILE = `${TAG}.tar`;
const DICT = `${root}public/vendor/kuromoji@${version}/dict`;
const RECORD = `${root}tools/dict-asset.json`;
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

function run(command, args, options = {}) {
  const done = spawnSync(command, args, { stdio: "inherit", ...options });
  if (done.status !== 0) throw new Error(`${command} ${args.join(" ")} failed`);
}

const [action] = process.argv.slice(2);
if (action === "pack") {
  const files = readdirSync(DICT).filter((name) => name.endsWith(".dat.gz")).sort();
  if (files.length !== 12) throw new Error(`expected 12 dictionary files in ${DICT}, found ${files.length}: run npm run vendor`);
  mkdirSync(`${root}dist-assets`, { recursive: true });
  run("tar", ["-cf", `${root}dist-assets/${FILE}`, "-C", DICT, ...files]); // plain tar: the files are gzip already
  const hash = sha256(readFileSync(`${root}dist-assets/${FILE}`));
  writeFileSync(RECORD, `${JSON.stringify({ repo: REPO, tag: TAG, file: FILE, sha256: hash }, null, 2)}\n`);
  console.log(`dist-assets/${FILE}  sha256 ${hash}  (written to tools/dict-asset.json: commit it)`);
  console.log(`\nUpload it once, before the site is deployed:\n  gh release create ${TAG} dist-assets/${FILE} --repo ${REPO} --title "kuromoji dictionary ${version}" --notes "mecab-ipadic dictionary of kuromoji ${version} (see public/NOTICE.txt)"`);
} else if (action === "fetch") {
  const record = JSON.parse(readFileSync(RECORD, "utf8"));
  const sizes = JSON.parse(readFileSync(`${DICT}/files.json`, "utf8"));
  if (Object.keys(sizes).every((name) => existsSync(`${DICT}/${name}`) && statSync(`${DICT}/${name}`).size === sizes[name])) {
    console.log("dictionary already in place");
  } else {
    const url = process.env.DICT_ASSET_URL ?? `https://github.com/${record.repo}/releases/download/${record.tag}/${record.file}`; // the variable: tests
    console.log(`downloading ${url}`);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: ${response.status}. Was the release uploaded? (node tools/dict-asset.mjs pack)`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (sha256(bytes) !== record.sha256) throw new Error(`${record.file}: sha256 differs from tools/dict-asset.json`);
    mkdirSync(DICT, { recursive: true });
    mkdirSync(`${root}dist-assets`, { recursive: true });
    writeFileSync(`${root}dist-assets/${record.file}`, bytes);
    run("tar", ["-xf", `${root}dist-assets/${record.file}`, "-C", DICT]);
    for (const [name, size] of Object.entries(sizes)) {
      if (!existsSync(`${DICT}/${name}`) || statSync(`${DICT}/${name}`).size !== size) throw new Error(`${name}: missing or the wrong size`);
    }
    console.log("dictionary unpacked into public/vendor/");
  }
} else {
  console.error("usage: node tools/dict-asset.mjs pack|fetch");
  process.exit(2);
}
