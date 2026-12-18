// Makes the thumbnails for v2's grid: img/thumb/<id>.webp, a small copy of
// each figure in img/gen/.
//
// A figure is 768 pixels square. Decoded it takes 2.3 MB of memory, and the
// grid shows 122 of them: milestone 0 measured 250 MiB for the lot
// (docs/rewrite/M0.md). A thumbnail is 320 pixels square, a sixth of that, and
// enough for a tile: the widest tile is about 180 points across.
//
// A thumbnail is made again only when its figure has changed. sources.json
// notes, for each one, the hash of the figure it was made from, and the build
// (tools/assemble-v2.mjs) stops if the two folders disagree. Thumbnails that
// are already there therefore stay as they are when the browser that encodes
// them is updated, and a build made from the same commit is the same build.
//
// Headless Chromium is the encoder, as in tools/optimize.mjs: no native image
// libraries.
//
// Usage: node tools/thumbnails.mjs          makes what is missing or out of date
//        node tools/thumbnails.mjs --all    makes every one again

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const FROM = join(ROOT, "img", "gen");
const TO = join(ROOT, "img", "thumb");
const NOTES = join(TO, "sources.json");
const SIZE = 320;
const QUALITY = 0.8;
const ALL = process.argv.includes("--all");

const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const kb = n => (n / 1000).toFixed(1) + " kB";

function loadChromium() {
  // The tests' own copy first (tests/package.json), then one installed for the machine.
  for (const from of [join(ROOT, "tests", "package.json"), import.meta.url]) {
    try { return createRequire(from)("playwright").chromium; } catch { /* next */ }
  }
  throw new Error("Playwright is not installed. Run: cd tests && npm ci && npx playwright install chromium");
}

const figures = readdirSync(FROM).filter(n => n.endsWith(".webp")).sort();
if (!figures.length) throw new Error("no figures in img/gen/");
mkdirSync(TO, { recursive: true });
const made = existsSync(NOTES) ? JSON.parse(readFileSync(NOTES, "utf8")) : {};

// What is there without a figure goes.
for (const name of readdirSync(TO).filter(n => n.endsWith(".webp"))) {
  if (!figures.includes(name)) { unlinkSync(join(TO, name)); delete made[name]; console.log(name + ": its figure is gone, removed"); }
}
for (const name of Object.keys(made)) if (!figures.includes(name)) delete made[name];

const todo = figures.filter(name => ALL || !existsSync(join(TO, name)) || made[name] !== sha256(readFileSync(join(FROM, name))));
if (todo.length) {
  const browser = await loadChromium().launch();
  try {
    const page = await browser.newPage();
    for (const name of todo) {
      const figure = readFileSync(join(FROM, name));
      const out = await page.evaluate(async ([b64, size, quality]) => {
        const img = new Image();
        img.src = "data:image/webp;base64," + b64;
        await img.decode();
        if (img.naturalWidth !== img.naturalHeight) throw new Error("not square: " + img.naturalWidth + "×" + img.naturalHeight);
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = size;
        const g = canvas.getContext("2d");
        g.imageSmoothingEnabled = true;
        g.imageSmoothingQuality = "high";
        g.drawImage(img, 0, 0, size, size);
        // The figures have a transparent background, and the thumbnails must too.
        const corner = g.getImageData(0, 0, 1, 1).data[3];
        const url = canvas.toDataURL("image/webp", quality);
        if (!url.startsWith("data:image/webp")) throw new Error("this browser does not encode WebP");
        return { b64: url.slice(url.indexOf(",") + 1), corner };
      }, [figure.toString("base64"), SIZE, QUALITY]);
      const thumb = Buffer.from(out.b64, "base64");
      writeFileSync(join(TO, name), thumb);
      made[name] = sha256(figure);
      console.log(`${name}: ${kb(figure.length)} → ${kb(thumb.length)}` + (out.corner ? "  (corner is not transparent)" : ""));
    }
  } finally {
    await browser.close();
  }
}

// One order, so that the file changes only where a thumbnail did.
writeFileSync(NOTES, JSON.stringify(Object.fromEntries(Object.keys(made).sort().map(n => [n, made[n]])), null, 1) + "\n");
const total = figures.reduce((n, name) => n + readFileSync(join(TO, name)).length, 0);
console.log(`${todo.length} made, ${figures.length - todo.length} already there · ${figures.length} thumbnails, ${kb(total)} in all`);
