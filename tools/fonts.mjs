#!/usr/bin/env node
// Cuts the app's two font files out of the whole typeface.
//
//   node tools/fonts.mjs [folder] --check     are the files in shell/fonts/ what this script cuts?
//   node tools/fonts.mjs [folder]             cut them again, after a change to the list below
//
// v2 draws its text with the two files in shell/fonts/ and asks the device
// for no font (tools/glyphs.mjs says why, and holds the app's texts to these
// files). They are Inter 4.0, cut down to the characters listed here: the
// whole typeface is 2,926 drawings and 600 kB a weight, the cut 310 and
// 50 kB. A character that the app's texts gain and the files lack is either
// drawn by the app (`drawn` in app/src/wasmJsMain/kotlin/exercises/app/Words.kt)
// or, where the typeface has it, added to the list and cut in.
//
// [folder] holds Inter-Regular.otf and Inter-SemiBold.otf of Inter 4.0, as
// https://github.com/rsms/inter publishes them and as Debian's and Ubuntu's
// package fonts-inter installs them, which is where this looks without a
// folder. The cutting is done by pyftsubset of fonttools (`pip install
// fonttools`). Neither is needed to build or to test the app: the cut files
// are committed.
//
// The same typeface, list and fonttools give the same bytes on another day,
// so --check can say that nothing but the list has changed. These files were
// cut with fonttools 4.69.1. Another version may write the same font in other
// bytes: then cut both again and look at what changed (this script says which
// characters and how many drawings each file holds).

import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const fail = why => { console.error(`fonts: ${why}`); process.exit(1); };

// What the app can write. A pair is a run of characters, first to last.
const CHARACTERS = [
  [0x20, 0x7e],                     // what a keyboard has
  [0xa0, 0xac], [0xae, 0xff],       // Latin with its accents, Portuguese among them, without the soft hyphen
  0x2013, 0x2014,                   // – —
  0x2018, 0x2019, 0x201c, 0x201d,   // ‘ ’ “ ”
  0x2022, 0x2026,                   // • …
  0x202f,                           // the narrow space: French sets the thousands of a number apart with it, and English the hour from AM and PM
  0x20ac,                           // €
  [0x2190, 0x2193],                 // ← ↑ → ↓
  0x2212,                           // − the minus sign: what is left of a série, "−25:30"
  0x221e,                           // ∞ a sum with no end, as every language writes it
  0x2713,                           // ✓
];

// What is kept of the typeface beside the drawings. The features: the
// figures of one width for a clock (tnum), punctuation that fits capitals
// (case), the forms that follow from their neighbours (calt, ccmp, locl), and
// the spacing of pairs (kern). The names a font has to carry and its licence.
// No hints, which a canvas does not use. And the box for a character that
// the font lacks, with its drawing, so that such a character shows.
const OPTIONS = [
  '--layout-features=calt,case,ccmp,locl,tnum,kern',
  '--name-IDs=1,2,3,4,6,13,14',
  '--no-hinting',
  '--notdef-outline',
];

const FILES = ['Inter-Regular.otf', 'Inter-SemiBold.otf'];

const args = process.argv.slice(2);
const check = args.includes('--check');
const from = args.find(a => !a.startsWith('--')) ?? '/usr/share/fonts/opentype/inter';
for (const file of FILES) {
  if (!existsSync(join(from, file))) fail(`${join(from, file)} is not there. Give the folder that holds Inter 4.0: node tools/fonts.mjs <folder>`);
}

const codes = CHARACTERS.flatMap(c => Array.isArray(c) ? Array.from({ length: c[1] - c[0] + 1 }, (_, i) => c[0] + i) : [c]);
if (new Set(codes).size !== codes.length) fail('a character stands in the list twice.');
const unicodes = codes.map(c => c.toString(16).toUpperCase()).join(',');

const out = mkdtempSync(join(tmpdir(), 'exv2-fonts-'));
let differ = 0;
try {
  for (const file of FILES) {
    const cut = join(out, file);
    try {
      execFileSync('pyftsubset', [join(from, file), `--unicodes=${unicodes}`, ...OPTIONS, `--output-file=${cut}`], { stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
      fail(e.code === 'ENOENT' ? 'pyftsubset is not installed: pip install fonttools' : `pyftsubset could not cut ${file}: ${String(e.stderr || e.message).trim().split('\n').pop()}`);
    }
    const bytes = readFileSync(cut);
    const kept = join(root, 'shell', 'fonts', file);
    const same = existsSync(kept) && Buffer.compare(bytes, readFileSync(kept)) === 0;
    if (check) {
      console.log(`shell/fonts/${file}: ${same ? 'is what this script cuts' : 'IS NOT what this script cuts'} (${codes.length} characters, ${bytes.length} bytes)`);
      if (!same) differ++;
    } else {
      if (!same) copyFileSync(cut, kept);
      console.log(`shell/fonts/${file}: ${same ? 'as it was' : 'written'} (${codes.length} characters, ${bytes.length} bytes)`);
    }
  }
} finally {
  rmSync(out, { recursive: true, force: true });
}
if (differ) fail('a file in shell/fonts/ is not what this script cuts from this typeface with this fonttools. Read the head of tools/fonts.mjs.');
if (!check) console.log('Now run node tools/glyphs.mjs, which reads what the files hold.');
