// Assembles v2/, the folder GitHub Pages serves the rewrite from, and writes
// its release.json. Nothing in v2/ is edited by hand: the sources are shell/
// (the hand-written page, start script and worker) and the two Kotlin builds
// (the app in app/, and the logic-only module in spike/logic).
//
//   node tools/assemble-v2.mjs            after ./gradlew …wasmJsBrowserDistribution
//   node tools/assemble-v2.mjs --prebuilt v2 --out /tmp/v2
//                                         the shell as it is now, around the app
//                                         files of an earlier build (for working
//                                         on shell/ where Compose cannot be built)
//
// Other arguments, used by the tests: --app and --logic name a build folder
// (--logic none leaves that module out), --standin accepts an app without the
// Skia runtime, --shell names another copy of shell/, --seq, --version and
// --commit set what would otherwise be read from git and gradle.properties,
// and --quick skips the slow Brotli pass. With --prebuilt, --app and --logic
// still win for the build they name.
//
// What it does, in order:
//   1. gathers shell/ (without its probe sources), the app's files (following
//      the imports from its entry module, so that only files the browser will
//      ask for are shipped) and the logic-only build;
//   2. applies the Safari workaround to the Skia runtime's loader, gives
//      Compose scattered numbers to tell objects apart by, and names the other
//      addresses a build may come from in the page's policy (see below for all
//      three);
//   3. names every file after its content, and rewrites the references between
//      them to match (see "names" below);
//   4. hashes every file, figure and thumbnail, measures them compressed, and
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
// --prebuilt <folder>: take the app and the logic-only build from an assembled
// v2 folder. Its Skia loader has been rewritten already, which is checked
// instead of redone.
const PREBUILT = args.prebuilt ? inRoot(args.prebuilt) : null;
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

function listFiles(dir, base = dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...listFiles(full, base));
    else out.push(posix(path.relative(base, full)));
  }
  return out.sort();
}

// ————— references between files —————
// Every place where a script or a page names another file by a relative
// address: static and dynamic imports, new URL(…, import.meta.url),
// import.meta.resolve(…), a bare "name.wasm" (Emscripten's loader names its
// binary that way), and in a page the src of a script and the href of a link.
// Each is { start, end, spec }: where the address stands in the text.
const IN_SCRIPT = [
  /\bimport\s*(?:[\w*{}\s,$]+?\bfrom\s*)?["'](\.{1,2}\/[^"']+)["']/dg,
  /\bexport\s*[\w*{}\s,$]+?\bfrom\s*["'](\.{1,2}\/[^"']+)["']/dg,
  /\bimport\s*\(\s*(?:\/\*[^*]*\*\/\s*)?["'](\.{1,2}\/[^"']+)["']\s*\)/dg,
  /\bnew URL\(\s*["']((?:\.{1,2}\/)?[^"':]+)["']\s*,\s*import\.meta\.url\s*\)/dg,
  /\bimport\.meta\.resolve\(\s*["'](\.{1,2}\/[^"']+)["']\s*\)/dg,
];
const BARE_WASM = /["']([\w.-]+\.wasm)["']/dg;
const IN_PAGE = [
  /<script\b[^>]*?\bsrc\s*=\s*["']([^"'?#:]+)["']/dg,
  /<link\b[^>]*?\bhref\s*=\s*["']([^"'?#:]+)["']/dg,
];
const isScript = file => /\.m?js$/.test(file);
const isPage = file => /\.html$/.test(file);

function addressesIn(file, text) {
  const found = new Map();                          // start → { start, end, spec, bare }
  const collect = (patterns, bare = false) => {
    for (const re of patterns) {
      re.lastIndex = 0;
      for (const m of text.matchAll(re)) {
        const [start, end] = m.indices[1];
        if (!found.has(start)) found.set(start, { start, end, spec: m[1], bare });
      }
    }
  };
  if (isScript(file)) { collect(IN_SCRIPT); collect([BARE_WASM], true); }
  else if (isPage(file)) collect(IN_PAGE);
  return [...found.values()].sort((a, b) => a.start - b.start);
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
    if (!isScript(file)) continue;
    for (const a of addressesIn(file, read(file).toString("utf8"))) {
      const target = path.resolve(path.dirname(file), a.spec);
      if (!a.bare || exists(target)) queue.push(target);
    }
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

// ————— the numbers Compose tells objects apart by —————
// Compose keeps a derived value (the items of a lazy grid, whether the player
// is open) for as long as nothing it was worked out from has changed. It sees
// that by one number, which it makes of every record the value was read from:
//
//   number = 31 * (31 * number + the record's identity number) + its snapshot
//
// On the JVM an identity number is any of hundreds of millions. On the web
// Compose counts them: 1, 2, 3. Two records of one thing are used in turn, and
// with numbers that lie, say, 4 apart they come out alike whenever 124 (4 × 31)
// snapshots were taken between them. The value is then held for the old one,
// and the change is not drawn: a grid kept yesterday's ticks that way
// (docs/rewrite/M3.md, "A change that was taken for none").
//
// The numbers are kept in a WeakMap that Kotlin's glue makes, and Compose
// counts on when the map has none for an object. The map that it is handed
// here has one for every object, spread by the golden ratio over all there
// are, so Compose never counts by itself. Two numbers made d apart then need
// at least a hundred million / d snapshots between their records to come out
// alike, where it was 31 × d.
//
// If the glue's shape ever changes, this fails the build. Remove it when
// Compose spreads its numbers itself: the first half of
// tests/v2/numbers.spec.cjs fails when it does.
const COMPOSE_MAP = "androidx.compose.runtime.internal.weakMap_js_code";
const SCATTER = "Math.imul(++made, 0x9E3779B1)";    // 2 to the 32nd, divided by the golden ratio, as an odd number
function withScatteredNumbers(source) {
  const made = `'${COMPOSE_MAP}' : () => (new WeakMap()),`;
  const asked = [
    "'androidx.compose.runtime.internal.set_$external_fun' : (_this, p0, p1) => _this.set(p0, p1),",
    "'androidx.compose.runtime.internal.get_$external_fun' : (_this, p0) => _this.get(p0),",
  ];
  for (const line of [made, ...asked]) {
    if (source.split(line).length !== 2) throw new Error(`the app's glue does not have this line once: ${line} Check how Compose numbers objects now, then update withScatteredNumbers().`);
  }
  return source.replace(made, () => `'${COMPOSE_MAP}' : () => { `
    + "const numbers = new WeakMap(); let made = 0; "
    + "return { get(it) { let n = numbers.get(it); if (n === undefined) numbers.set(it, n = " + SCATTER + "); return n }, set(it, n) { numbers.set(it, n) } } },");
}

// ————— the other addresses a build may come from —————
// shell/elsewhere.js lists them, with the keys that a build from there has to
// be signed with. A page asks nobody whom its policy does not name, and that
// line is in the page (shell/index.html), so what the one lists is written
// into the other here. Both are files of the build, so a new address or a new
// key is a new build.
//
// What is wrong in the lists stops the build. An address that is not https, or
// has a character in it that ends the line, would open the policy to more than
// it says.
async function withOtherAddresses(page, source, { local = false } = {}) {
  const { SIGNERS, MIRRORS, STORES } = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));
  for (const line of SIGNERS) {
    const [, base64] = line.match(/^ssh-ed25519 ([A-Za-z0-9+/]{68})( [^\n]*)?$/) || [];
    if (!base64 || !Buffer.from(base64, "base64").subarray(4, 15).equals(Buffer.from("ssh-ed25519"))) throw new Error(`shell/elsewhere.js: this is not the line of an Ed25519 key's .pub file: ${line}`);
  }
  const addresses = [...MIRRORS, ...STORES];
  for (const at of addresses) {
    const right = local ? /^https?:\/\/[a-z0-9.:-]+\/([\w./~%-]+\/)?$/ : /^https:\/\/[a-z0-9.-]+\/([\w./~%-]+\/)?$/;
    if (!right.test(at) || new URL(at).href !== at) throw new Error(`shell/elsewhere.js: an address begins with https:// and ends with a slash, and this one does not, or has something in it that has no place there: ${at}`);
  }
  if (addresses.length && !SIGNERS.length) throw new Error("shell/elsewhere.js lists other addresses and no key to tell a build by");
  const line = "connect-src 'self'";
  if (page.split(line).length !== 2) throw new Error("shell/index.html does not say once what the page may ask (connect-src)");
  return page.replace(line, () => [line, ...addresses].join(" "));
}

// ————— 0. a clean output folder —————
// Only ever wipe a folder this script made.
if (exists(OUT)) {
  const marker = path.join(OUT, "release.json");
  const ours = exists(marker) && JSON.parse(read(marker)).name === NAME;
  if (!ours && fs.readdirSync(OUT).length) throw new Error(`${OUT} exists and is not a v2 build: not touching it`);
}

// ————— 1. gather —————
// Every file under the name its source has ("boot.js", "app/app.mjs"), before
// any of them is named after its content. `as` is set for a file whose name is
// already settled.
const gathered = new Map();                         // source name → { bytes, as }
const gather = (name, bytes, as) => gathered.set(name, { bytes, as });

// The page keeps its name because it is the address people open. The worker
// keeps its name because the browser fetches it by that name, by itself.
const KEEPS_ITS_NAME = new Set(["index.html", "sw.js"]);
const SHELL = inRoot(args.shell || "shell");       // --shell: another copy of it, for experiments
const NOT_SHIPPED = /^probes\//;                  // sources of the tiny test modules embedded in the scripts
for (const rel of listFiles(SHELL)) {
  if (!NOT_SHIPPED.test(rel)) gather(rel, read(path.join(SHELL, rel)), KEEPS_ITS_NAME.has(rel) ? rel : undefined);
}
const page = gathered.get("index.html").bytes.toString("utf8");
gather("index.html", Buffer.from(await withOtherAddresses(page, gathered.get("elsewhere.js").bytes, { local: args.standin }), "utf8"), "index.html");

// A prebuilt folder is either one this script assembled (its release.json says
// which file is which) or one from milestone 0, whose files have plain names.
const earlier = PREBUILT && exists(path.join(PREBUILT, "release.json")) ? JSON.parse(read(path.join(PREBUILT, "release.json"))) : null;
if (PREBUILT && (!earlier || earlier.name !== NAME)) throw new Error(`${PREBUILT} is not an assembled v2 folder`);
const settled = !!(earlier && earlier.names);      // its files are named after their content already
let patchedWrappers = 0;
let scattered = 0;                                 // files whose numbers for objects are scattered

function gatherBuild(folder, entry, source, { skia = false, prebuilt = false } = {}) {
  if (prebuilt && settled) {
    // Taken as they are: a set of files that only refer to each other, under
    // names that already say what is in them.
    const mine = Object.entries(earlier.names).filter(([name]) => name.startsWith(folder + "/"));
    if (!mine.some(([name]) => name === folder + "/" + entry)) return false;
    for (const [name, as] of mine) {
      const bytes = read(path.join(PREBUILT, as));
      if (skia && name === folder + "/skiko.mjs") patchedWrappers = alreadyWithoutTailCalls(bytes.toString("utf8")).patched;
      if (isScript(name) && bytes.includes(COMPOSE_MAP) && bytes.includes(SCATTER)) scattered++;
      gather(name, bytes, as);
    }
    return true;
  }
  if (!exists(path.join(source, entry))) return false;
  const files = reachable(source, entry);
  // --standin: a test double for the app, which has no Skia runtime.
  if (skia && !files.includes("skiko.mjs") && !args.standin) throw new Error("the app does not import skiko.mjs: is this the Compose build?");
  for (const rel of files) {
    let bytes = read(path.join(source, rel));
    // The same commit has to give the same files wherever it is built: a
    // file's name is its content, and the build's id is made of the names.
    // The Kotlin compiler writes the place of a source file into what it
    // builds wherever a property of a private class is handed to a delegate,
    // and left to itself it writes the whole path, which begins with wherever
    // this checkout lies. A module is told to write it from the checkout's
    // folder on (app/build.gradle.kts). One that was not stops here.
    if (bytes.includes(ROOT + path.sep)) {
      throw new Error(`${folder}/${rel} holds the path of this checkout (${ROOT}), so the same commit would be another build elsewhere. `
        + "Its module needs -Xklib-relative-path-base, as app/build.gradle.kts has it.");
    }
    if (skia && rel === "skiko.mjs") {
      const fixed = (prebuilt ? alreadyWithoutTailCalls : withoutTailCalls)(bytes.toString("utf8"));
      patchedWrappers = fixed.patched;
      bytes = Buffer.from(fixed.text, "utf8");
    }
    if (isScript(rel) && bytes.includes(COMPOSE_MAP)) {
      bytes = Buffer.from(withScatteredNumbers(bytes.toString("utf8")), "utf8");
      scattered++;
    }
    gather(folder + "/" + rel, bytes);
  }
  if (skia && !args.standin && scattered !== 1) throw new Error(`the app's glue makes Compose's map of numbers in ${scattered} files, and not in one: is withScatteredNumbers() still what is needed?`);
  // What the build produced and is deliberately left out. Anything else that is
  // new stops the build, so that it gets looked at once.
  const KNOWN_UNUSED = [
    /\.map$/,                                       // source maps
    /^META-INF\//,
    /^skikod8\.mjs$/,                               // Skia's loader for the d8 command-line shell
    /^js-skiko-reexport-symbols\.mjs$/,             // puts every Skia function on window, for non-module pages
    /^importmap-loader\.js$/,                       // an import map; checked below to be empty
  ];
  for (const rel of listFiles(source)) {
    if (files.includes(rel) || KNOWN_UNUSED.some(re => re.test(rel))) continue;
    throw new Error(`the ${folder} build has a file nothing imports and this script does not know: ${rel}`);
  }
  const loader = path.join(source, "importmap-loader.js");
  if (exists(loader) && !/"imports"\s*:\s*\{\s*\}/.test(read(loader).toString("utf8"))) {
    throw new Error(`${posix(path.relative(ROOT, loader))} maps bare imports: the page would need that import map`);
  }
  return true;
}

// Each build comes from the folder named for it, else from the prebuilt folder,
// else from where Gradle puts it.
const from = (given, folder, built) => (given ? { source: inRoot(given), prebuilt: false }
  : PREBUILT ? { source: path.join(PREBUILT, folder), prebuilt: true } : { source: inRoot(built), prebuilt: false });
const APP = from(args.app, "app", "app/build/dist/wasmJs/productionExecutable");
if (!gatherBuild("app", "app.mjs", APP.source, { skia: true, prebuilt: APP.prebuilt })) throw new Error(`no app.mjs in ${APP.source}: build it first, or pass --app`);

// The logic-only build (option B in miniature), as optional files.
if (args.logic !== "none") {
  const LOGIC = from(args.logic, "logic", "spike/logic/build/dist/wasmJs/productionExecutable");
  if (!gatherBuild("logic", "logic.mjs", LOGIC.source, { prebuilt: LOGIC.prebuilt })) throw new Error(`no logic.mjs in ${LOGIC.source}: build it first, or pass --logic none`);
}

// ————— 3. names —————
// Every file except the page and the worker gets a name that carries the
// start of its SHA-256: "boot.js" is served as "boot.3f9a1c0d2e4b5a67.js". A
// name then means one content for ever, on the server, in every cache between
// the server and the device, and in the device's store. A page can only be
// handed files of its own build, because no other build has files of that
// name, whatever a worker or a cache remembers.
//
// A file that refers to another has to say its new name, so the content of the
// one depends on the name of the other: files are named leaves first. Two
// files that import each other cannot be named this way, and stop the build.
const named = new Map();                            // source name → { path, bytes }
const withHash = (name, hash) => name.replace(/(\.[^./]+)$/, "." + hash + "$1");

function referencesIn(name, text) {
  const dir = path.posix.dirname(name);
  const refs = [];
  for (const a of addressesIn(name, text)) {
    const target = path.posix.normalize(path.posix.join(dir, a.spec));
    if (gathered.has(target)) refs.push({ ...a, target });
    else if (isScript(name) && !a.bare) throw new Error(`${name} refers to ${a.spec}, which is not part of the build`);
  }
  return refs;
}

function settle(name, trail = []) {
  if (named.has(name)) return named.get(name);
  if (trail.includes(name)) throw new Error("these files refer to each other in a circle, so none of them can be named after its content: " + [...trail, name].join(" → "));
  const { bytes, as } = gathered.get(name);
  let out = bytes;
  const taken = as !== undefined && as !== name;    // from a prebuilt folder, as it is
  if (!taken && (isScript(name) || isPage(name))) {
    const text = bytes.toString("utf8");
    const refs = referencesIn(name, text);
    if (refs.length) {
      let rewritten = "", at = 0;
      for (const r of refs) {
        const target = settle(r.target, [...trail, name]);
        const old = path.posix.basename(r.target);
        rewritten += text.slice(at, r.start) + r.spec.slice(0, r.spec.length - old.length) + path.posix.basename(target.path);
        at = r.end;
      }
      rewritten += text.slice(at);
      // Nothing may still point at a name that no longer exists.
      const dir = path.posix.dirname(name);
      const left = addressesIn(name, rewritten).filter(a => {
        const target = named.get(path.posix.normalize(path.posix.join(dir, a.spec)));
        return target && target.path !== path.posix.normalize(path.posix.join(dir, a.spec));
      });
      if (left.length) throw new Error(`${name} still refers to ${left.map(a => a.spec).join(", ")} after renaming`);
      out = Buffer.from(rewritten, "utf8");
    }
  }
  const result = { path: as !== undefined ? as : withHash(name, sha256(out).slice(0, 16)), bytes: out };
  named.set(name, result);
  return result;
}
for (const name of gathered.keys()) settle(name);

// ————— write —————
if (exists(OUT)) fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
for (const { path: rel, bytes } of named.values()) {
  const to = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.writeFileSync(to, bytes);
}

// ————— 4. release.json —————
function describe(bytes) {
  const d = { size: bytes.length, sha256: sha256(bytes), gzip: gzipSync(bytes, { level: 9 }).length };
  if (!QUICK) {
    d.br = brotliCompressSync(bytes, {
      params: { [zlib.BROTLI_PARAM_QUALITY]: 11, [zlib.BROTLI_PARAM_LGWIN]: 24, [zlib.BROTLI_PARAM_SIZE_HINT]: bytes.length },
    }).length;
  }
  return d;
}

const NOT_LISTED = new Set(["sw.js"]);            // the worker is always fetched from the server, by the browser
const files = {}, optional = {}, names = {};
for (const name of [...gathered.keys()].sort()) {
  if (NOT_LISTED.has(name)) continue;
  const { path: rel, bytes } = named.get(name);
  (name.startsWith("logic/") ? optional : files)[rel] = describe(bytes);
  names[name] = rel;
}

// Pictures live beside the classic app's and keep their plain names: the
// classic app uses the figures too. A thumbnail is a small copy of a figure,
// for the grid (tools/thumbnails.mjs).
function pictures(folder) {
  const dir = inRoot(folder), out = {};
  if (!exists(dir)) return out;
  for (const name of fs.readdirSync(dir).filter(n => n.endsWith(".webp")).sort()) {
    const bytes = read(path.join(dir, name));
    out[name] = { size: bytes.length, sha256: sha256(bytes) };
  }
  return out;
}
const figures = pictures("img/gen");
const thumbs = pictures("img/thumb");
if (Object.keys(thumbs).length) {
  // Each thumbnail was made from one figure. If that figure has changed since,
  // or has none, the grid would show something else than the player.
  const made = JSON.parse(read(inRoot("img/thumb/sources.json")));
  const stale = Object.keys(figures).filter(n => !thumbs[n] || made[n] !== figures[n].sha256);
  const extra = Object.keys(thumbs).filter(n => !figures[n]);
  if (stale.length || extra.length) {
    throw new Error("img/thumb/ does not match img/gen/ (" + [...stale, ...extra].slice(0, 5).join(", ") + "). Run: node tools/thumbnails.mjs");
  }
}

const fonts = {};
for (const [weight, file] of [["400", "fonts/Inter-Regular.otf"], ["600", "fonts/Inter-SemiBold.otf"]]) {
  if (!names[file]) throw new Error(`shell/${file} is missing`);
  fonts[weight] = names[file];
}

const sum = (group, key) => Object.values(group).reduce((n, f) => n + (f[key] || 0), 0);
const total = group => ({
  files: Object.keys(group).length, size: sum(group, "size"), gzip: sum(group, "gzip"),
  ...(QUICK ? {} : { br: sum(group, "br") }),
});
const count = group => ({ files: Object.keys(group).length, size: sum(group, "size") });

const entry = names["app/app.mjs"];
if (!files[entry]) throw new Error("the entry module was not copied");

// The id names the content: the same files give the same id on any machine.
const hashes = group => Object.entries(group).map(([p, f]) => [p, f.sha256]);
const id = sha256(JSON.stringify([entry, fonts, hashes(files), hashes(optional), hashes(figures), hashes(thumbs)])).slice(0, 12);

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
    figures: count(figures),
    ...(Object.keys(thumbs).length ? { thumbs: count(thumbs) } : {}),
  },
  // Which served file is which source file: "boot.js" → "boot.<hash>.js".
  names,
  files,
  optional,
  figures: { base: "../img/gen/", files: figures },
  ...(Object.keys(thumbs).length ? { thumbs: { base: "../img/thumb/", files: thumbs } } : {}),
};
fs.writeFileSync(path.join(OUT, "release.json"), JSON.stringify(release, null, 1) + "\n");

// ————— report —————
const kb = n => (n / 1000).toFixed(1).padStart(9) + " kB";   // 1 kB = 1000 bytes
const line = (p, f) => `  ${p.padEnd(42)}${kb(f.size)}${kb(f.gzip)}${f.br ? kb(f.br) : ""}`;
console.log(`v2 ${VERSION} · ${id} · seq ${SEQ} · commit ${COMMIT.slice(0, 7)}`);
console.log(`  ${"file".padEnd(42)}${"size".padStart(12)}${"gzip".padStart(12)}${QUICK ? "" : "Brotli".padStart(12)}`);
for (const [p, f] of Object.entries(files)) console.log(line(p, f));
console.log(line("to start, in all", { ...release.totals.start }));
for (const [p, f] of Object.entries(optional)) console.log(line(p, f));
console.log(`  figures: ${release.totals.figures.files} files, ${kb(release.totals.figures.size).trim()}`);
if (release.totals.thumbs) console.log(`  thumbnails: ${release.totals.thumbs.files} files, ${kb(release.totals.thumbs.size).trim()}`);
console.log(`  Safari workaround applied to ${patchedWrappers} Skia wrappers`);
if (!args.standin) console.log(scattered ? "  Compose tells objects apart by scattered numbers" : "  Compose counts its objects: this prebuilt app is from before that was cured");
