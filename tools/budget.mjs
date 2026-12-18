// Holds a build of v2 to its size budget (roadmap, section 11), and fails if it
// is over. It reads release.json only: every file is listed there with its
// size as it is and as gzip sends it, which is what GitHub Pages does.
//
//   first install      the files needed to start         4.5 MB gzip at most
//   code-only update   what is new since another build   1.5 MB gzip at most,
//                      when the Skia runtime is unchanged
//
// The runtime (skiko.wasm) is two thirds of the download and changes only with
// the toolchain. An update that brings a new runtime is a full download, and is
// reported as one instead of being judged as a code-only update.
//
// Usage: node tools/budget.mjs [--release v2/release.json] [--against <an older release.json>]

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const START = 4_500_000;
const UPDATE = 1_500_000;
const RUNTIME = "app/skiko.wasm";

const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (!a.startsWith("--")) throw new Error("unknown argument " + a);
  args[a.slice(2)] = process.argv[++i];
}
const read = file => JSON.parse(readFileSync(file, "utf8"));
const mb = n => (n / 1e6).toFixed(2) + " MB";
const kb = n => (n / 1e3).toFixed(1) + " kB";

const release = read(args.release || join(ROOT, "v2", "release.json"));
if (release.format !== 1 || !release.files || !release.totals) throw new Error("not a release.json this script knows");
const older = args.against && existsSync(args.against) ? read(args.against) : null;

// A file under its source name, whatever name it is served under.
const served = (r, plain) => r.files[(r.names && r.names[plain]) || plain];
const pictures = r => Object.values(r).filter(g => g && typeof g.base === "string" && g.files).flatMap(g => Object.values(g.files));

let over = false;
const judge = (what, bytes, limit) => {
  const ok = bytes <= limit;
  if (!ok) over = true;
  console.log(`${ok ? "within" : "OVER  "}  ${what.padEnd(34)}${mb(bytes).padStart(10)} gzip   (${mb(limit)} at most, ${Math.round((100 * bytes) / limit)}%)`);
};

console.log(`v2 ${release.version} · ${release.id}`);
judge("first install", release.totals.start.gzip, START);
const figures = release.totals.figures, thumbs = release.totals.thumbs;
console.log(`        pictures, after the start         ${mb(figures.size + (thumbs ? thumbs.size : 0)).padStart(10)}        (${figures.files} figures${thumbs ? `, ${thumbs.files} thumbnails of ${kb(thumbs.size)}` : ""})`);

if (!older) {
  console.log(args.against ? `        no build at ${args.against} to compare with` : "        no older build given (--against): the update is not judged");
} else if (older.id === release.id) {
  console.log(`        the same build as ${older.version} · ${older.id}: nothing to update`);
} else {
  const had = new Set([...Object.values(older.files), ...Object.values(older.optional || {})].map(f => f.sha256));
  const fresh = Object.entries(release.files).filter(([, f]) => !had.has(f.sha256));
  const bytes = fresh.reduce((n, [, f]) => n + f.gzip, 0);
  const sameRuntime = !!served(release, RUNTIME) && !!served(older, RUNTIME) && served(release, RUNTIME).sha256 === served(older, RUNTIME).sha256;
  const hadPictures = new Set(pictures(older).map(f => f.sha256));
  const freshPictures = pictures(release).filter(f => !hadPictures.has(f.sha256));
  const what = `update from ${older.version} · ${older.id}`;
  if (sameRuntime) judge(what, bytes, UPDATE);
  else console.log(`        ${what.padEnd(34)}${mb(bytes).padStart(10)} gzip   (a new Skia runtime: a full download, not judged as a code-only update)`);
  for (const [path, f] of fresh.sort((a, b) => b[1].gzip - a[1].gzip).slice(0, 6)) console.log(`          ${path.padEnd(44)}${kb(f.gzip).padStart(11)}`);
  if (fresh.length > 6) console.log(`          and ${fresh.length - 6} smaller ${fresh.length === 7 ? "file" : "files"}`);
  if (freshPictures.length) console.log(`        pictures new in this build        ${mb(freshPictures.reduce((n, f) => n + f.size, 0)).padStart(10)}        (${freshPictures.length} files)`);
}

if (over) {
  console.error("\nOver budget. The budget is in the roadmap, section 11: change the build, or change the roadmap first.");
  process.exit(1);
}
