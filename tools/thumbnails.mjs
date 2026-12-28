// Makes the thumbnails for v2's grid: img/thumb/<id>.webp, a small copy of
// each figure in img/gen/.
//
// A figure is 768 pixels square. Decoded it takes 2.3 MB of memory, and the
// grid shows 122 of them: milestone 0 measured 250 MiB for the lot
// (docs/rewrite/M0.md). A thumbnail is 480 pixels square, as large as the
// figure in a tile gets on a large phone with three pixels to a point.
//
// The app decodes each exactly as large as its tile shows it, which a WebP
// file allows (docs/rewrite/M4.md, "A figure made smaller"). The decoder then
// takes the mean of the colours that a pixel covers, and the mean of how much
// of each is there, apart from each other. So the colours count under the
// empty parts of a figure as well, and a browser leaves black there: the edges
// would come out with dark specks. In a thumbnail the colours of the figure
// therefore go on beyond its edges.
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
const SIZE = 480;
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

// Runs in the page. Gives the small copy of a figure twice, as the browser
// encodes it: as it is, and with colours everywhere and nothing empty.
async function smallCopies([b64, size, quality]) {
  const img = new Image();
  img.src = "data:image/webp;base64," + b64;
  await img.decode();
  if (img.naturalWidth !== img.naturalHeight) throw new Error("not square: " + img.naturalWidth + "×" + img.naturalHeight);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = "high";
  g.drawImage(img, 0, 0, size, size);
  const encoded = () => {
    const url = canvas.toDataURL("image/webp", quality);
    if (!url.startsWith("data:image/webp")) throw new Error("this browser does not encode WebP");
    return url.slice(url.indexOf(",") + 1);
  };
  const asItIs = encoded();
  const picture = g.getImageData(0, 0, size, size), pixels = picture.data;
  // The figures have a transparent background, and the thumbnails must too.
  const corner = pixels[3];

  // The picture at half its size, at a quarter and so on, down to one pixel.
  // Each pixel is the sum of the four under it: their colours, as far as they
  // are there, and how much of them is there.
  const steps = [{ side: size, sums: new Float32Array(size * size * 4) }];
  for (let i = 0; i < pixels.length; i += 4) {
    const there = pixels[i + 3] / 255;
    for (let c = 0; c < 3; c++) steps[0].sums[i + c] = pixels[i + c] * there;
    steps[0].sums[i + 3] = there;
  }
  while (steps.at(-1).side > 1) {
    const { side, sums } = steps.at(-1), half = Math.ceil(side / 2), next = new Float32Array(half * half * 4);
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) for (let c = 0; c < 4; c++) next[4 * ((y >> 1) * half + (x >> 1)) + c] += sums[4 * (y * side + x) + c];
    steps.push({ side: half, sums: next });
  }
  // And back from the smallest. As far as a pixel is empty, it takes the
  // colour that the step before has around that place.
  let from = null;
  for (const { side, sums } of steps.reverse()) {
    const colours = new Float32Array(side * side * 3);
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
      const at = y * side + x, there = sums[4 * at + 3], own = from ? Math.min(there, 1) : 1;
      for (let c = 0; c < 3; c++) {
        let around = 0;
        if (from && own < 1) {
          const line = v => Math.min(Math.max((v + 0.5) / 2 - 0.5, 0), from.side - 1), left = line(x), top = line(y);
          const x0 = Math.floor(left), y0 = Math.floor(top), x1 = Math.min(x0 + 1, from.side - 1), y1 = Math.min(y0 + 1, from.side - 1), h = left - x0, v = top - y0;
          const is = (px, py) => from.colours[3 * (py * from.side + px) + c];
          around = (is(x0, y0) * (1 - h) + is(x1, y0) * h) * (1 - v) + (is(x0, y1) * (1 - h) + is(x1, y1) * h) * v;
        }
        colours[3 * at + c] = (there > 0 ? (sums[4 * at + c] / there) * own : 0) + around * (1 - own);
      }
    }
    from = { side, colours };
  }
  for (let i = 0; i < size * size; i++) {
    for (let c = 0; c < 3; c++) pixels[4 * i + c] = from.colours[3 * i + c];
    pixels[4 * i + 3] = 255;
  }
  g.putImageData(picture, 0, 0);
  return { asItIs, filled: encoded(), corner };
}

// The parts of a WebP file, by name. https://developers.google.com/speed/webp/docs/riff_container
function parts(file) {
  const found = {};
  for (let at = 12; at + 8 <= file.length;) {
    const long = file.readUInt32LE(at + 4);
    found[file.toString("latin1", at, at + 4)] = file.subarray(at + 8, at + 8 + long);
    at += 8 + long + (long & 1);
  }
  return found;
}

const part = (name, bytes) => {
  const head = Buffer.alloc(8);
  head.write(name, 0, "latin1");
  head.writeUInt32LE(bytes.length, 4);
  return Buffer.concat([head, bytes, Buffer.alloc(bytes.length & 1)]);
};

// One file with the transparency of the first and the colours of the second.
function together(asItIs, filled, name) {
  const alpha = parts(asItIs).ALPH, colours = parts(filled)["VP8 "];
  if (!alpha || !colours) throw new Error(name + ": this browser writes WebP files of another kind");
  const about = Buffer.alloc(10);
  about[0] = 0x10; // has transparency
  about.writeUIntLE(SIZE - 1, 4, 3);
  about.writeUIntLE(SIZE - 1, 7, 3);
  return part("RIFF", Buffer.concat([Buffer.from("WEBP", "latin1"), part("VP8X", about), part("ALPH", alpha), part("VP8 ", colours)]));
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
      const out = await page.evaluate(smallCopies, [figure.toString("base64"), SIZE, QUALITY]);
      const thumb = together(Buffer.from(out.asItIs, "base64"), Buffer.from(out.filled, "base64"), name);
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
