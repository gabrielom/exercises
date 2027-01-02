#!/usr/bin/env node
// Differential test data for the Kotlin core (roadmap section 09, milestone 1).
//
// The classic app is the specification for stored data. This script runs the
// classic app's own JavaScript on generated inputs and writes down what it
// did. The Kotlin tests in core/ then do the same things and must end up with
// the same characters in every key.
//
//   node tools/diff-gen.mjs --out <folder> [--fixture <file.kt>]
//                           [--cases 10000] [--seed 1] [--export <backup.json>]
//                           [--helpers <one for each processor>]
//   node tools/diff-gen.mjs --explain <case id> [--seed 1]
//
// Gradle runs it before the core's tests (task generateDiffCases), so nothing
// here is checked in. It needs Node 20 or newer and nothing else. The cases are
// made in several processes (tools/diff/helper.mjs) and written in their order:
// the files are the same, byte for byte, with one helper and with eight.
//
// What it writes:
//   <folder>/values.tsv        numbers as text, JSON, JavaScript's own rules, times as the classic app writes them, what its Routine and History screens write, and what a pasted setup code goes through
//   <folder>/store.jsonl.gz    cases on the data functions: 60% of --cases
//   <folder>/app.jsonl.gz      cases on the whole app: the other 40%
//   <folder>/grid.jsonl.gz     cases on the Exercises screen: a tenth of --cases more
//   <folder>/player.jsonl.gz   cases on the player: another tenth of --cases
//   <folder>/viewer.jsonl.gz   cases on the image viewer: another tenth of --cases
//   <folder>/routine.jsonl.gz  cases on the Routine screen: another tenth of --cases
//   <folder>/history.jsonl.gz  cases on the History screen: another tenth of --cases
//   <folder>/settings.jsonl.gz  cases on Settings: another tenth of --cases
//   <folder>/sync.jsonl.gz     cases on sync, with every request to GitHub in them: another tenth of --cases
//   <folder>/corpo.jsonl.gz    the whole Corpo routine, straight through and with a reload in every slot
//   <folder>/backup.jsonl.gz   cases that start from a backup file made here, by the classic app's own export
//   <folder>/export.jsonl.gz   only with --export: the same, starting from that backup file
//   <folder>/export-grid.jsonl.gz  only with --export: the Exercises screen, starting from that backup file
//   <folder>/export-player.jsonl.gz  only with --export: the player, starting from that backup file
//   <folder>/export-viewer.jsonl.gz  only with --export: the image viewer, starting from that backup file
//   <folder>/export-routine.jsonl.gz  only with --export: the Routine screen, starting from that backup file
//   <folder>/export-history.jsonl.gz  only with --export: the History screen, starting from that backup file
//   <folder>/export-settings.jsonl.gz  only with --export: Settings, starting from that backup file
//   <folder>/summary.json      how many of each
//   <file.kt>                  a small share of the above as Kotlin source, for the
//                              targets that cannot read files (WebAssembly), and the
//                              time zones of the cases: when their clocks were set, and to what
//
// --explain prints one case with every text in full instead of fingerprints:
// what to read when a Kotlin test names a case that disagrees.

import { fork } from 'node:child_process';
import { createWriteStream, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join } from 'node:path';
import { createGzip } from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { rng } from './diff/rng.mjs';
import { valueVectors } from './diff/values.mjs';
import { loadClassic } from './diff/classic.mjs';
import { makeCase, zoneTable } from './diff/cases.mjs';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? fallback : args[i + 1];
};
const seed = Number(opt('seed', '1'));
const classic = loadClassic();

const explain = opt('explain');
if (explain) {
  const backup = opt('export');
  const c = await makeCase(classic, seed, explain[0], Number(explain.slice(1)), { verbose: true, backup: backup ? readFileSync(backup, 'utf8') : undefined });
  console.log(JSON.stringify({ ...c, ops: undefined }, null, 1));
  for (const [i, op] of c.ops.entries()) console.log(`${i}\t${JSON.stringify(op)}`);
  process.exit(0);
}

const out = opt('out');
if (!out) {
  console.error('usage: node tools/diff-gen.mjs --out <folder> [--fixture <file.kt>] [--cases 10000] [--seed 1] [--export <backup.json>] [--helpers <n>]');
  process.exit(2);
}
const cases = Number(opt('cases', '10000'));
const fixture = opt('fixture');
const exportFile = opt('export');
const started = Date.now();

mkdirSync(out, { recursive: true });

/** The processes that the cases are made in. Each makes a run of them at a time, and takes the next run that is waiting. */
const helpers = (() => {
  const count = Math.max(1, Number(opt('helpers', availableParallelism())));
  const waiting = [];
  const idle = [];
  const give = () => {
    while (idle.length && waiting.length) {
      const helper = idle.pop();
      helper.job = waiting.shift();
      helper.send(helper.job.run);
    }
  };
  const all = Array.from({ length: count }, () => {
    const helper = fork(fileURLToPath(new URL('./diff/helper.mjs', import.meta.url)), [String(seed), ...(exportFile ? [exportFile] : [])], { serialization: 'advanced' });
    helper.on('message', ({ made, failed }) => {
      const { yes, no } = helper.job;
      helper.job = null;
      if (failed) no(new Error(failed));
      else yes(made);
      idle.push(helper);
      give();
    });
    // One that ends before it was sent home has broken. Its run cannot come any more, and neither can the files.
    helper.on('exit', (code, signal) => {
      if (code === 0) return;
      console.error(`a helper of the generator ended by itself (${signal ?? code})`);
      process.exit(1);
    });
    return helper;
  });
  idle.push(...all);
  return {
    count,
    make(run) {
      const made = new Promise((yes, no) => waiting.push({ run, yes, no }));
      // It is waited for in its turn. Until then a failure is nobody's news.
      made.catch(() => {});
      give();
      return made;
    },
    /** With nobody left to talk to, a helper ends. */
    end: () => all.forEach(helper => helper.disconnect()),
  };
})();

// The classic app's own ways of writing a time and a day, from a page that is opened for nothing else. The routine's
// are not exported, and one of them reads the clock: it is asked with the page's clock set to the moment in question.
const own = await (async () => {
  const world = new classic.World({ now: 0 });
  const files = await world.load();
  const { fmtLong, fmtLeft, agoShort } = files.routine.inside;
  const { dateOf, monthIdx, monthName, dayLabel } = files.app.inside;
  return {
    fmtTime: files.app.exports.fmtTime,
    fmtLong,
    fmtLeft,
    agoShort(now, stored) {
      world.enter();
      world.now = now;
      return agoShort(typeof stored === 'string' ? world.value(stored) : stored);
    },
    monthName,
    /** What the History screen makes of a stored day, on the first day of 1970. */
    dayTexts(text) {
      world.enter();
      world.now = 0;
      const d = dateOf(text);
      return {
        day: Number.isNaN(d.getTime()) ? null : [d.getFullYear(), d.getMonth() + 1, d.getDate()],
        month: monthIdx(text), name: monthName(monthIdx(text)), row: dayLabel(text),
      };
    },
  };
})();

// The low layer. Its size follows the number of cases, so a quick run stays quick.
const values = valueVectors(rng(seed), Math.max(10, Math.round(cases / 4)), own);
writeFileSync(join(out, 'values.tsv'), values.join('\n') + '\n');

const summary = { seed, values: values.length, cut: 0 };
const built = { cases: [], corpo: [] };

/** How many cases a helper makes at a time, and how many such runs for each helper may lie ready before they are written. */
const RUN = 16;
const AHEAD = 4;

/** Makes `count` cases of one family and writes them, in their order, as one gzipped line each. */
async function family(letter, count, file, { keep, fromBackup = false } = {}) {
  let steps = 0;
  let made = 0;
  async function* lines() {
    const runs = [];
    for (let from = 0; from < count || runs.length;) {
      while (from < count && runs.length < helpers.count * AHEAD) {
        runs.push(helpers.make({ letter, from, to: Math.min(from + RUN, count), fromBackup }));
        from += RUN;
      }
      for (const c of await runs.shift()) {
        if (c.cut) {
          // The classic app itself broke here. The steps before it still count.
          summary.cut += 1;
          if (summary.cut <= 5) console.error(`case ${c.id} was cut short: ${c.cut}`);
        }
        steps += c.steps;
        made += 1;
        keep?.(c, c.line);
        yield c.line + '\n';
      }
    }
  }
  await pipeline(Readable.from(lines()), createGzip({ level: 6 }), createWriteStream(join(out, file)));
  summary[file] = { cases: made, steps };
}

const dataCases = Math.round(cases * 0.6);
const appCases = cases - dataCases;
// The Kotlin fixture takes the first small cases of each family: those that are no longer than a number of
// characters, which is the family's own. A field that is new in every step makes every case longer, and a
// family whose cases have grown past its number drops out of the fixture without a word, while the others
// fill the count. So what the fixture holds of each family is written into the summary, and looked at below.
const kept = {};
const keepSmall = (letter, most, longest) => {
  const its = kept[letter] = { holds: 0, most, longest };
  return (c, line) => {
    if (fixture && its.holds < most && line.length <= longest && !c.cut) { built.cases.push(line); its.holds += 1; }
  };
};
await family('S', dataCases, 'store.jsonl.gz', { keep: keepSmall('S', Math.min(150, Math.ceil(dataCases / 10)), 5000) });
await family('A', appCases, 'app.jsonl.gz', { keep: keepSmall('A', Math.min(100, Math.ceil(appCases / 10)), 7000) });
const gridCases = Math.max(4, Math.round(cases / 10));
await family('G', gridCases, 'grid.jsonl.gz', { keep: keepSmall('G', Math.min(40, Math.ceil(gridCases / 10)), 16000) });
await family('P', gridCases, 'player.jsonl.gz', { keep: keepSmall('P', Math.min(30, Math.ceil(gridCases / 10)), 14000) });
await family('V', gridCases, 'viewer.jsonl.gz', { keep: keepSmall('V', Math.min(8, Math.ceil(gridCases / 10)), 30000) });
await family('R', gridCases, 'routine.jsonl.gz', { keep: keepSmall('R', Math.min(20, Math.ceil(gridCases / 10)), 30000) });
await family('L', gridCases, 'history.jsonl.gz', { keep: keepSmall('L', Math.min(12, Math.ceil(gridCases / 10)), 24000) });
await family('D', gridCases, 'settings.jsonl.gz', { keep: keepSmall('D', Math.min(12, Math.ceil(gridCases / 10)), 24000) });
await family('N', gridCases, 'sync.jsonl.gz', { keep: keepSmall('N', Math.min(12, Math.ceil(gridCases / 10)), 24000) });
await family('C', 2, 'corpo.jsonl.gz', { keep: (c, line) => { if (c.id === 'C00000') built.corpo.push(line); } });
await family('B', Math.min(40, Math.max(4, Math.round(cases / 250))), 'backup.jsonl.gz');
if (exportFile) {
  const fromBackup = true;
  await family('E', 40, 'export.jsonl.gz', { fromBackup });
  await family('H', 40, 'export-grid.jsonl.gz', { fromBackup });
  await family('Q', 40, 'export-player.jsonl.gz', { fromBackup });
  await family('W', 40, 'export-viewer.jsonl.gz', { fromBackup });
  await family('T', 40, 'export-routine.jsonl.gz', { fromBackup });
  await family('K', 40, 'export-history.jsonl.gz', { fromBackup });
  await family('F', 40, 'export-settings.jsonl.gz', { fromBackup });
}
helpers.end();

if (fixture) {
  const small = valueVectors(rng(seed + 1), 10, own);
  mkdirSync(dirname(fixture), { recursive: true });
  writeFileSync(fixture, kotlinFixture({ values: small, zones: zoneTable(), cases: built.cases, corpo: built.corpo }));
  summary.fixture = {
    values: small.length, cases: built.cases.length, corpo: built.corpo.length,
    families: Object.fromEntries(Object.entries(kept).map(([letter, its]) => [letter, its.holds])),
  };
}

summary.seconds = Math.round((Date.now() - started) / 1000);
writeFileSync(join(out, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify(summary));
if (summary.cut > Math.max(1, cases / 2000)) {
  console.error(`${summary.cut} cases were cut short because the classic app broke on them. The generator should stay inside what the classic app can do.`);
  process.exit(1);
}
// Of a full set every family has several times as many short cases as the fixture takes. A small set can hold
// fewer than it was asked for by chance, so nothing is asked of it.
const thin = fixture && cases >= 5000
  ? Object.entries(kept).filter(([, its]) => its.holds < its.most / 2)
  : [];
if (thin.length) {
  for (const [letter, its] of thin) {
    console.error(`the fixture for the tests as WebAssembly holds ${its.holds} of the ${its.most} cases of family ${letter} that it should: `
      + `too few of that family's cases are ${its.longest} characters or shorter now. Raise its number (keepSmall in tools/diff-gen.mjs).`);
  }
  process.exit(1);
}

// ————— the Kotlin fixture —————

function kotlinFixture(lists) {
  const literal = text => {
    let s = '';
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      const c = text.charCodeAt(i);
      if (ch === '\\') s += '\\\\';
      else if (ch === '"') s += '\\"';
      else if (ch === '$') s += '\\$';
      else if (ch === '\n') s += '\\n';
      else if (ch === '\t') s += '\\t';
      else if (c < 32 || c > 126) s += '\\u' + c.toString(16).padStart(4, '0');
      else s += ch;
    }
    return `"${s}"`;
  };
  let src = '// Generated by tools/diff-gen.mjs from the classic app\'s JavaScript. Not checked in.\n\n';
  src += 'package exercises.core\n\n';
  const chunkNames = {};
  let n = 0;
  for (const [name, lines] of Object.entries(lists)) {
    chunkNames[name] = [];
    // One string constant may not pass 65,535 bytes in a class file, where a
    // character takes up to three. So the text is cut every 20,000 characters,
    // wherever that falls, and put together again when it is first read.
    const text = lines.join('\n');
    for (let at = 0; at < text.length; at += 20000) {
      const id = `chunk${n++}`;
      chunkNames[name].push(id);
      src += `private val ${id} = ${literal(text.slice(at, at + 20000))}\n`;
    }
  }
  src += '\ninternal object DiffFixture {\n';
  for (const [name, ids] of Object.entries(chunkNames)) {
    src += ids.length
      ? `    val ${name}: List<String> by lazy { buildString { ${ids.map(id => `append(${id})`).join('; ')} }.split('\\n') }\n`
      : `    val ${name}: List<String> = emptyList()\n`;
  }
  src += '}\n';
  return src;
}
