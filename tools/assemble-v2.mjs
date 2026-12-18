// Assembles v2/, the folder GitHub Pages serves the rewrite from, and writes
// its release.json. Nothing in v2/ is edited by hand: the sources are shell/
// (the hand-written page, start script and worker) and the two Kotlin builds.
//
//   node tools/assemble-v2.mjs            after ./gradlew …wasmJsBrowserDistribution
//   node tools/assemble-v2.mjs --prebuilt v2 --out /tmp/v2
//                                         the shell as it is now, around the app
//                                         files of an earlier build (for working
//                                         on shell/ where Compose cannot be built)
//
// What it does, in order:
//   1. copies shell/ (without its probe sources);
//   2. copies the app's files, following the imports from its entry module, so
//      that only files the browser will ask for are shipped;
//   3. applies the Safari workaround to the Skia runtime's loader (see below);
//   4. copies the logic-only build beside it, as optional files;
//   5. hashes every file and every figure, measures them compressed, and
//      writes release.json. Its id is derived from those hashes and its
//      sequence number from the commit, so the same commit gives the same file.
//
// No dependencies: Node's own modules only.

import { createHash } from "node:crypto";
import { brotliCompressSync, constants as zlib, gzipSync } from "node:zlib";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const NAME = "exercises-v2";

// ————— arguments —————
const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (!a.startsWith("--")) throw new Error("unexpected argument " + a);
  const [k, v] = a.slice(2).split("=");
  args[k] = v !== undefined ? v : (process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[++i] : true);
}
const inRoot = p => path.resolve(ROOT, p);
// --prebuilt <folder>: take app/ and logic/ from an assembled v2 folder. Its
// Skia loader has been rewritten already, which is checked instead of redone.
const PREBUILT = args.prebuilt ? inRoot(args.prebuilt) : null;
const APP = PREBUILT ? path.join(PREBUILT, "app") : inRoot(args.app || "spike/compose/build/dist/wasmJs/productionExecutable");
const LOGIC = args.logic === "none" ? null
  : PREBUILT ? path.join(PREBUILT, "logic") : inRoot(args.logic || "spike/logic/build/dist/wasmJs/productionExecutable");
const OUT = inRoot(args.out || "v2");
if (PREBUILT && OUT === PREBUILT) throw new Error("--prebuilt and --out are the same folder");
const QUICK = !!args.quick;                       // local test runs: skip the slow Brotli pass

const git = (...a) => execFileSync("git", a, { cwd: ROOT, encoding: "utf8" }).trim();
const property = name => {
  const line = fs.readFileSync(inRoot("gradle.properties"), "utf8").split("\n").find(l => l.startsWith(name + "="));
  if (!line) throw new Error(`gradle.properties has no ${name}`);
  return line.slice(name.length + 1).trim();
};
const VERSION = args.version || property("exercises.v2.version");
const COMMIT = args.commit || git("rev-parse", "HEAD");
const SEQ = Number(args.seq || git("log", "-1", "--format=%ct", "HEAD"));
if (!Number.isInteger(SEQ) || SEQ <= 0) throw new Error("no usable sequence number");

// ————— helpers —————
const read = file => fs.readFileSync(file);
const exists = file => fs.existsSync(file);
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const posix = p => p.split(path.sep).join("/");

function put(rel, bytes) {
  const to = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.writeFileSync(to, bytes);
}

function listFiles(dir, base = dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...listFiles(full, base));
    else out.push(posix(path.relative(base, full)));
  }
  return out.sort();
}

// Every file a module asks for by a relative address: static and dynamic
// imports, new URL(…, import.meta.url), import.meta.resolve(…), and a bare
// "name.wasm" where a file of that name sits beside it (Emscripten's loader
// names its binary that way).
function referencesOf(file, text) {
  const found = new Set();
  const dir = path.dirname(file);
  const patterns = [
    /\bimport\s*(?:[\w*{}\s,$]+?\bfrom\s*)?["'](\.{1,2}\/[^"']+)["']/g,
    /\bexport\s*[\w*{}\s,$]+?\bfrom\s*["'](\.{1,2}\/[^"']+)["']/g,
    /\bimport\s*\(\s*(?:\/\*[^*]*\*\/\s*)?["'](\.{1,2}\/[^"']+)["']\s*\)/g,
    /\bnew URL\(\s*["']((?:\.{1,2}\/)?[^"':]+)["']\s*,\s*import\.meta\.url\s*\)/g,
    /\bimport\.meta\.resolve\(\s*["'](\.{1,2}\/[^"']+)["']\s*\)/g,
  ];
  for (const re of patterns) for (const m of text.matchAll(re)) found.add(path.resolve(dir, m[1]));
  for (const m of text.matchAll(/["']([\w.-]+\.wasm)["']/g)) {
    const beside = path.resolve(dir, m[1]);
    if (exists(beside)) found.add(beside);
  }
  return [...found];
}

// The files reachable from an entry module, as paths relative to its folder.
function reachable(dir, entry) {
  const seen = new Set();
  const queue = [path.join(dir, entry)];
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    if (!exists(file)) throw new Error(`${posix(path.relative(ROOT, file))} is imported but was not built`);
    if (path.relative(dir, file).startsWith("..")) throw new Error(`${file} is outside ${dir}`);
    seen.add(file);
    if (/\.m?js$/.test(file)) queue.push(...referencesOf(file, read(file).toString("utf8")));
  }
  return [...seen].map(f => posix(path.relative(dir, f))).sort();
}

// ————— the Safari 27.2 workaround (WebKit bug 329421) —————
// Skia's loader exports each native function as a wrapper of this shape:
//
//   export let f = (...a) => (f = loadedWasm._["f"])(...a)
//
// Kotlin's module imports those wrappers and calls them for every drawing
// operation. The wrapper's last act is a call into WebAssembly, and in a module
// (strict mode) Safari makes that a proper tail call. Safari 27.2 has a bug on
// exactly that path: once the wrapper is optimised, a float parameter of the
// WebAssembly function arrives as NaN when the caller passed the integer 0 or 1.
// Colours, scales and coordinates go wrong at random. It is fixed in WebKit
// (3 November 2026) but not in the 27.2 releases.
//
// A call inside a try block is not a tail call. The rewrite puts the same call
// there and changes nothing else:
//
//   export let f = (...a) => { try { return (f = loadedWasm._["f"])(...a) } catch (e) { throw e } }
//
// If the loader's shape ever changes, this fails the build rather than ship an
// unpatched or half-patched file. Remove it when the fixed Safari is the floor.
function withoutTailCalls(source) {
  const shape = /^export let (\w+) = \(\.\.\.a\) => \(\1 = loadedWasm\._\["\1"\]\)\(\.\.\.a\)$/;
  let patched = 0;
  const lines = source.split("\n").map(line => {
    const m = line.match(shape);
    if (!m) return line;
    patched++;
    return `export let ${m[1]} = (...a) => { try { return (${m[1]} = loadedWasm._["${m[1]}"])(...a) } catch (e) { throw e } }`;
  });
  const out = lines.join("\n");
  const exported = (source.match(/^export let /gm) || []).length;
  if (!patched) throw new Error("skiko.mjs: no wrapper of the expected shape. Check whether the Safari workaround is still needed, then update withoutTailCalls().");
  if (patched !== exported) throw new Error(`skiko.mjs: ${exported} exported wrappers but only ${patched} have the expected shape`);
  if (/=>\s*\([^\n]*loadedWasm\._\[[^\n]*\)\(\.\.\.a\)\s*$/m.test(out)) throw new Error("skiko.mjs: a wrapper still ends in a tail call");
  return { text: out, patched };
}

// For --prebuilt: the same file after the rewrite. Every wrapper must have the
// rewritten shape.
function alreadyWithoutTailCalls(source) {
  const shape = /^export let (\w+) = \(\.\.\.a\) => \{ try \{ return \(\1 = loadedWasm\._\["\1"\]\)\(\.\.\.a\) \} catch \(e\) \{ throw e \} \}$/;
  const wrappers = source.split("\n").filter(l => l.startsWith("export let "));
  if (!wrappers.length || !wrappers.every(l => shape.test(l))) throw new Error("skiko.mjs in the prebuilt folder does not have the Safari workaround");
  return { text: source, patched: wrappers.length };
}

// ————— 0. a clean output folder —————
// Only ever wipe a folder this script made.
if (exists(OUT)) {
  const marker = path.join(OUT, "release.json");
  const ours = exists(marker) && JSON.parse(read(marker)).name === NAME;
  if (!ours && fs.readdirSync(OUT).length) throw new Error(`${OUT} exists and is not a v2 build: not touching it`);
  fs.rmSync(OUT, { recursive: true, force: true });
}
fs.mkdirSync(OUT, { recursive: true });

// ————— 1. the shell —————
const SHELL = inRoot(args.shell || "shell");       // --shell: another copy of it, for experiments
const NOT_SHIPPED = /^probes\//;                  // sources of the tiny test modules embedded in the scripts
for (const rel of listFiles(SHELL)) {
  if (!NOT_SHIPPED.test(rel)) put(rel, read(path.join(SHELL, rel)));
}

// ————— 2 and 3. the app —————
if (!exists(path.join(APP, "app.mjs"))) throw new Error(`no app.mjs in ${APP}: build it first, or pass --app`);
const appFiles = reachable(APP, "app.mjs");
// --standin: a test double for the app, which has no Skia runtime.
if (!appFiles.includes("skiko.mjs") && !args.standin) throw new Error("the app does not import skiko.mjs: is this the Compose build?");
let patchedWrappers = 0;
for (const rel of appFiles) {
  let bytes = read(path.join(APP, rel));
  if (rel === "skiko.mjs") {
    const fixed = (PREBUILT ? alreadyWithoutTailCalls : withoutTailCalls)(bytes.toString("utf8"));
    patchedWrappers = fixed.patched;
    bytes = Buffer.from(fixed.text, "utf8");
  }
  put("app/" + rel, bytes);
}
// What the build produced and is deliberately left out. Anything else that is
// new stops the build, so that it gets looked at once.
const KNOWN_UNUSED = [
  /\.map$/,                                       // source maps
  /^META-INF\//,
  /^skikod8\.mjs$/,                               // Skia's loader for the d8 command-line shell
  /^js-skiko-reexport-symbols\.mjs$/,             // puts every Skia function on window, for non-module pages
  /^importmap-loader\.js$/,                       // an import map; checked below to be empty
];
for (const rel of listFiles(APP)) {
  if (appFiles.includes(rel) || KNOWN_UNUSED.some(re => re.test(rel))) continue;
  throw new Error(`the app build has a file nothing imports and this script does not know: ${rel}`);
}
for (const dir of [APP, LOGIC].filter(Boolean)) {
  const loader = path.join(dir, "importmap-loader.js");
  if (exists(loader) && !/"imports"\s*:\s*\{\s*\}/.test(read(loader).toString("utf8"))) {
    throw new Error(`${posix(path.relative(ROOT, loader))} maps bare imports: the page would need that import map`);
  }
}

// ————— 4. the logic-only build (option B in miniature) —————
let logicFiles = [];
if (LOGIC && exists(path.join(LOGIC, "logic.mjs"))) {
  logicFiles = reachable(LOGIC, "logic.mjs");
  for (const rel of logicFiles) put("logic/" + rel, read(path.join(LOGIC, rel)));
} else if (LOGIC) {
  throw new Error(`no logic.mjs in ${LOGIC}: build it first, or pass --logic none`);
}

// ————— 5. release.json —————
function describe(bytes) {
  const d = { size: bytes.length, sha256: sha256(bytes), gzip: gzipSync(bytes, { level: 9 }).length };
  if (!QUICK) {
    d.br = brotliCompressSync(bytes, {
      params: { [zlib.BROTLI_PARAM_QUALITY]: 11, [zlib.BROTLI_PARAM_LGWIN]: 24, [zlib.BROTLI_PARAM_SIZE_HINT]: bytes.length },
    }).length;
  }
  return d;
}

const NOT_LISTED = new Set(["sw.js", "release.json"]);   // the worker and the list are always fetched from the server
const files = {}, optional = {};
for (const rel of listFiles(OUT)) {
  if (NOT_LISTED.has(rel)) continue;
  (rel.startsWith("logic/") ? optional : files)[rel] = describe(read(path.join(OUT, rel)));
}

const FIGURES = inRoot("img/gen");
const figures = {};
for (const name of fs.readdirSync(FIGURES).filter(n => n.endsWith(".webp")).sort()) {
  const bytes = read(path.join(FIGURES, name));
  figures[name] = { size: bytes.length, sha256: sha256(bytes) };
}

const fonts = {};
for (const [weight, file] of [["400", "fonts/Inter-Regular.otf"], ["600", "fonts/Inter-SemiBold.otf"]]) {
  if (!files[file]) throw new Error(`shell/${file} is missing`);
  fonts[weight] = file;
}

const sum = (group, key) => Object.values(group).reduce((n, f) => n + (f[key] || 0), 0);
const total = group => ({
  files: Object.keys(group).length, size: sum(group, "size"), gzip: sum(group, "gzip"),
  ...(QUICK ? {} : { br: sum(group, "br") }),
});

const entry = "app/app.mjs";
if (!files[entry]) throw new Error("the entry module was not copied");

// The id names the content: the same files give the same id on any machine.
const id = sha256(JSON.stringify([
  entry, fonts,
  Object.entries(files).map(([p, f]) => [p, f.sha256]),
  Object.entries(optional).map(([p, f]) => [p, f.sha256]),
  Object.entries(figures).map(([p, f]) => [p, f.sha256]),
])).slice(0, 12);

const release = {
  format: 1,
  name: NAME,
  about: "Generated by tools/assemble-v2.mjs from shell/ and the Kotlin builds. Do not edit: nothing in this folder is written by hand.",
  version: VERSION,
  id,
  seq: SEQ,
  commit: COMMIT,
  entry,
  fonts,
  totals: {
    start: total(files),
    optional: total(optional),
    figures: { files: Object.keys(figures).length, size: sum(figures, "size") },
  },
  files,
  optional,
  figures: { base: "../img/gen/", files: figures },
};
put("release.json", JSON.stringify(release, null, 1) + "\n");

// ————— report —————
const kb = n => (n / 1000).toFixed(1).padStart(9) + " kB";   // 1 kB = 1000 bytes
const line = (p, f) => `  ${p.padEnd(34)}${kb(f.size)}${kb(f.gzip)}${f.br ? kb(f.br) : ""}`;
console.log(`v2 ${VERSION} · ${id} · seq ${SEQ} · commit ${COMMIT.slice(0, 7)}`);
console.log(`  ${"file".padEnd(34)}${"size".padStart(12)}${"gzip".padStart(12)}${QUICK ? "" : "Brotli".padStart(12)}`);
for (const [p, f] of Object.entries(files)) console.log(line(p, f));
console.log(line("to start, in all", { ...release.totals.start }));
for (const [p, f] of Object.entries(optional)) console.log(line(p, f));
console.log(`  figures: ${release.totals.figures.files} files, ${kb(release.totals.figures.size).trim()}`);
console.log(`  Safari workaround applied to ${patchedWrappers} Skia wrappers`);
