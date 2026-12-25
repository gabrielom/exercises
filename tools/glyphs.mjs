#!/usr/bin/env node
// Holds every text the app can show to the font the app brings along.
//
//   node tools/glyphs.mjs
//
// v2 draws its text on a canvas, with the font files in shell/fonts/ and no
// other: it asks the device for none. A character that those files do not
// hold is drawn as a small box that says "no glyph". The classic app writes
// with the device's own font and never meets this, so a name in its catalog
// can hold a character that v2 cannot write. One does: "Lunge ⇄ Half-split
// Flow". The app draws such a character itself (`drawn` in
// app/src/wasmJsMain/kotlin/exercises/app/Words.kt), and this script fails
// when a text holds one that is neither in the font nor drawn.
//
// What is read:
//   - each font file's own table of the characters it has (cmap);
//   - every text of the classic app's catalog (js/data.js), which is where
//     the names, the groups and the cues on the screens come from, as it is
//     written and in capitals, because the head of a group is drawn in
//     capitals;
//   - everything between double quotes in the Kotlin sources that core/ and
//     app/ are built from, lines that are nothing but a comment left out. That is more than
//     is ever shown, and it is checked all the same: a text that is not shown
//     today costs nothing here, and one that is shown is never missed;
//   - the characters that the app draws.
//
// A text that is stored on a device is not read here and cannot be. The app
// stores numbers, dates and the catalog's own ids, and nothing a person types.

import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const fail = why => { console.error(`glyphs: ${why}`); process.exit(1); };

// ---- the characters a font file has ----------------------------------------

/** The code points that the font in [bytes] has a drawing for, from its cmap table. */
function charactersOf(bytes, name) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = at => String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));
  let cmap = -1;
  for (let i = 0, n = view.getUint16(4); i < n; i++) {
    if (tag(12 + 16 * i) === 'cmap') cmap = view.getUint32(12 + 16 * i + 8);
  }
  if (cmap < 0) fail(`${name} has no cmap table. Is it a font?`);

  const has = new Set();
  let read = 0;
  for (let i = 0, n = view.getUint16(cmap + 2); i < n; i++) {
    const table = cmap + view.getUint32(cmap + 4 + 8 * i + 4);
    const format = view.getUint16(table);
    if (format === 4) {
      read++;
      const segments = view.getUint16(table + 6) / 2;
      const ends = table + 14, starts = ends + 2 * segments + 2, deltas = starts + 2 * segments, offsets = deltas + 2 * segments;
      for (let s = 0; s < segments; s++) {
        const start = view.getUint16(starts + 2 * s), end = view.getUint16(ends + 2 * s);
        const delta = view.getUint16(deltas + 2 * s), offset = view.getUint16(offsets + 2 * s);
        for (let c = start; c <= end && c !== 0xffff; c++) {
          let glyph;
          if (offset === 0) glyph = (c + delta) & 0xffff;
          else {
            glyph = view.getUint16(offsets + 2 * s + offset + 2 * (c - start));
            if (glyph !== 0) glyph = (glyph + delta) & 0xffff;
          }
          if (glyph !== 0) has.add(c);
        }
      }
    } else if (format === 12) {
      read++;
      for (let g = 0, groups = view.getUint32(table + 12); g < groups; g++) {
        const start = view.getUint32(table + 16 + 12 * g), end = view.getUint32(table + 16 + 12 * g + 4);
        for (let c = start; c <= end; c++) has.add(c);
      }
    }
  }
  if (!read) fail(`${name} lists its characters in a way this script does not read (cmap formats 4 and 12 are read).`);
  return has;
}

const fontFolder = join(root, 'shell/fonts');
const fonts = readdirSync(fontFolder).filter(f => /\.(otf|ttf)$/.test(f)).sort()
  .map(f => ({ name: `shell/fonts/${f}`, has: charactersOf(readFileSync(join(fontFolder, f)), `shell/fonts/${f}`) }));
if (!fonts.length) fail('no font file in shell/fonts/.');

// ---- the characters the app draws ------------------------------------------

const wordsFile = 'app/src/wasmJsMain/kotlin/exercises/app/Words.kt';
const drawn = new Set();
for (const m of readFileSync(join(root, wordsFile), 'utf8').matchAll(/^\s*"(.)" to Icons\.\w+,\s*$/gmu)) drawn.add(m[1].codePointAt(0));
if (!drawn.size) fail(`${wordsFile} names no character that the app draws. This script reads them from the lines of its map, written as  "x" to Icons.name,`);

// ---- the texts --------------------------------------------------------------

/** Every text with where it stands: [text, place]. */
const texts = [];

const source = readFileSync(join(root, 'js/data.js'), 'utf8');
// data.js imports nothing, so it loads from its text whatever Node thinks of .js files.
const data = await import('data:text/javascript,' + encodeURIComponent(source));
// The catalog names an exercise in its list and again by its id. Each is read once.
const seen = new Set();
(function gather(value, place) {
  if (typeof value === 'string') {
    texts.push([value, place]);
    texts.push([value.toUpperCase(), `${place}, in capitals`]);
  } else if (value && typeof value === 'object') {
    if (seen.has(value)) return;
    seen.add(value);
    if (Array.isArray(value)) value.forEach((v, i) => gather(v, `${place}[${v && typeof v.id === 'string' ? v.id : i}]`));
    else for (const [k, v] of Object.entries(value)) gather(v, place.endsWith(': ') ? place + k : `${place}.${k}`);
  }
})({ ...data }, 'js/data.js: ');

function kotlinFiles(folder) {
  const out = [];
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const full = join(folder, entry.name);
    if (entry.isDirectory()) out.push(...kotlinFiles(full));
    else if (entry.name.endsWith('.kt')) out.push(full);
  }
  return out.sort();
}
const unescaped = text => text.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
// The sources that are built into the app: a test's texts are shown to nobody.
const built = module => readdirSync(join(root, module, 'src')).filter(set => set.endsWith('Main')).sort()
  .flatMap(set => kotlinFiles(join(root, module, 'src', set)));
for (const file of [...built('core'), ...built('app')]) {
  const lines = readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, i) => {
    if (/^\s*(\/\/|\/\*|\*)/.test(line)) return;
    for (const m of line.matchAll(/"((?:[^"\\]|\\.)*)"/g)) texts.push([unescaped(m[1]), `${relative(root, file)}:${i + 1}`]);
  });
}

// ---- the check --------------------------------------------------------------

const hex = c => 'U+' + c.toString(16).toUpperCase().padStart(4, '0');
const missing = new Map();   // code point -> { fonts: Set, places: [] }
const beyondAscii = new Set();
for (const [text, place] of texts) {
  for (const ch of text) {
    const c = ch.codePointAt(0);
    // A control character or a space is not drawn. Half of a pair is what an escape leaves of an emoji: the whole one is checked where it is written out.
    if (c < 0x21 || c === 0x7f || (c >= 0xd800 && c <= 0xdfff)) continue;
    if (c > 0x7e) beyondAscii.add(c);
    if (drawn.has(c)) continue;
    const without = fonts.filter(f => !f.has.has(c));
    if (!without.length) continue;
    const entry = missing.get(c) ?? { fonts: new Set(), places: [] };
    without.forEach(f => entry.fonts.add(f.name));
    if (!entry.places.includes(place)) entry.places.push(place);
    missing.set(c, entry);
  }
}

if (missing.size) {
  console.error('glyphs: the app cannot write these characters. Its font does not have them, and the app does not draw them:');
  for (const [c, entry] of [...missing].sort((a, b) => a[0] - b[0])) {
    console.error(`  ${String.fromCodePoint(c)}  ${hex(c)}  not in ${[...entry.fonts].join(', ')}`);
    for (const place of entry.places.slice(0, 4)) console.error(`      ${place}`);
    if (entry.places.length > 4) console.error(`      and ${entry.places.length - 4} more`);
  }
  console.error(`Cut it into the font files where the typeface has it (tools/fonts.mjs), give the app a drawing for it (${wordsFile}), or write the text without it.`);
  process.exit(1);
}

const list = set => [...set].sort((a, b) => a - b).map(c => String.fromCodePoint(c)).join(' ');
console.log(`glyphs: ${texts.length} texts hold ${beyondAscii.size} different characters beyond the plain ones.`);
console.log(`  ${fonts.map(f => `${f.name} has ${f.has.size} characters`).join(', ')}.`);
console.log(`  The app draws ${drawn.size} itself: ${list(drawn)}. Every other one is in ${fonts.length === 1 ? 'the font' : 'each font'}.`);
