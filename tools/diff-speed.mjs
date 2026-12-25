#!/usr/bin/env node
// Measures, and judges nothing: how long the classic app's data functions take
// on a log of 20,000 sets, about two years of heavy use. The same data and the
// same steps as core/src/commonTest/kotlin/exercises/core/SpeedTest.kt, so the
// two sets of numbers can stand side by side in docs/rewrite/M1.md.
//
//   node tools/diff-speed.mjs
//
// Storage here is a Map in memory, as it is in the Kotlin test. What a browser
// adds for reading and writing localStorage is in neither number.

import { performance } from 'node:perf_hooks';
import { loadClassic } from './diff/classic.mjs';

const SETS = 20000;
const START = 1735689600000;      // 1 January 2025
const APART = 3000000;            // 50 minutes between sets
const DAY = 86400000;

const classic = loadClassic();
const ids = classic.data.EXERCISES.map(e => e.id);

function entry(i) {
  const t = START + i * APART + (i % 7);
  const e = { t, d: new Date(t - 180 * 60000).toISOString().slice(0, 10), ex: ids[i % ids.length], mode: i % 3 === 0 ? 'time' : 'reps', v: i % 3 === 0 ? 45 : 12 };
  if (i % 2 === 0) e.w = 42.5;
  if (i % 5 === 0) e.side = i % 10 === 0 ? 'L' : 'R';
  if (i % 4 === 0) e.routine = true;
  return e;
}

/** The middle one of several runs, in milliseconds, after two runs that do not count. */
async function measure(block, runs = 7) {
  for (let i = 0; i < 2; i++) await block();
  const took = [];
  for (let i = 0; i < runs; i++) {
    const from = performance.now();
    await block();
    took.push(performance.now() - from);
  }
  took.sort((a, b) => a - b);
  return took[runs >> 1];
}

const logText = JSON.stringify(Array.from({ length: SETS }, (_, i) => entry(i)));
const w = new classic.World({
  storage: { 'exercises.log': logText, 'exercises.v': '1', 'exercises.sync': JSON.stringify({ token: 'ghp_notARealToken', gistId: 'g1', auto: false }) },
  now: START + SETS * APART + 60000,
  zone: 'Etc/GMT+3',
  userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
  maxTouchPoints: 0,
});
const f = await w.load({ app: false });
const store = f.store.exports;
const sync = f.sync.exports;
const ex = ids[3];
const today = store.localDate();

// The classic app has no "first read": every read parses the stored text again.
let read = [];
const readAgain = await measure(() => { read = store.getLog(); });
if (read.length !== SETS) throw new Error(`read ${read.length} sets`);

const logged = await measure(() => {
  w.now += 60000;
  store.logSets({ ex, mode: 'reps', v: 12, w: 42.5 }, 3);
});
if (store.getLog().length !== SETS + 27) throw new Error('the sets were not logged');

let todays = 0;
const todayFor = await measure(() => { todays = store.todayFor(ex).length; });
if (!todays) throw new Error('nothing was logged today');

let removed = [];
const deleted = await measure(() => {
  store.restoreEntries(removed);
  removed = store.deleteEntries(e => e.d === today && e.ex === ex);
});
if (removed.length !== todays) throw new Error('the delete took something else');
store.restoreEntries(removed);

const theirs = [...store.getLog(), ...Array.from({ length: 50 }, (_, i) => entry(SETS + 100 + i))].sort((a, b) => a.t - b.t);
w.gist = JSON.stringify({ app: 'exercises', v: 1, log: theirs, prefs: {}, deleted: store.get('deleted', []), wlog: [], devices: {} });
const first = await sync.syncNow();
if (first.pulled !== 50) throw new Error(`the first sync pulled ${first.pulled}`);
w.pushed = [];
const synced = await measure(async () => { await sync.syncNow(); });
if (w.pushed.length) throw new Error('a second sync against the same file sent something');

let exported = '';
const exportMs = await measure(() => { exported = store.exportData(); });
if (exported.length <= logText.length) throw new Error('the export is too short');

// The Exercises screen on that log: every tile of the grid, as the classic app makes it for one
// drawing. It makes HTML, and asks the log once for each tile whether a set of it was logged today.
// The core makes the same tiles as values from one look at the log (Grid.cells). What a browser
// adds to put either on the screen is in neither number.
const page = new classic.World({
  storage: { 'exercises.log': logText, 'exercises.v': '1' },
  now: START + SETS * APART + 60000,
  zone: 'Etc/GMT+3',
  userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
  maxTouchPoints: 0,
});
const app = (await page.load({ app: true })).app.inside;
const tilesIn = html => (html.match(/class="gcard"/g) ?? []).length;
let tiles = 0;
const grid = await measure(() => { tiles = tilesIn(app.gridCells()); });
if (tiles !== ids.length) throw new Error(`the grid has ${tiles} tiles`);
// One sub-group of Gym, as after a tap on its chip.
app.state.cat = 'gym';
app.state.group = Object.keys(classic.data.GYM_GROUPS)[0];
let few = 0;
const group = await measure(() => { few = tilesIn(app.gridCells()); });
if (!few || few >= tiles) throw new Error(`a sub-group has ${few} tiles`);

// The History screen on that log and on a weight that was changed every other day: the days, a day
// that is opened, and the list of the weight changes, each made as HTML. Every drawing reads the
// stored log again, which the core does not.
page.storage.setItem('exercises.wlog', JSON.stringify(Array.from({ length: 300 }, (_, i) => {
  const t = START + i * 2 * DAY + 5;
  return { t, d: new Date(t - 180 * 60000).toISOString().slice(0, 10), ex: ids[i % 40], from: 40 + (i % 7), to: 41 + (i % 7) };
})));
app.state.tab = 'history';
const view = () => String(page.page.document.getElementById('view').innerHTML);
const history = await measure(() => { app.renderHistory(); });
const listed = [...view().matchAll(/data-day="([^"]*)"/g)].map(m => m[1]);
if (listed.length !== 30) throw new Error(`History lists ${listed.length} days`);
app.state.openDay = listed[3];
const opened = await measure(() => { app.renderHistory(); });
const rows = (view().match(/class="x-row"/g) ?? []).length;
if (rows <= 20) throw new Error(`the open day has ${rows} exercises`);
app.state.openDay = null;
app.state.hView = 'weights';
const weights = await measure(() => { app.renderHistory(); });
const changes = (view().match(/class="w-row"/g) ?? []).length;
if (changes <= 300) throw new Error(`History lists ${changes} weight changes`);

const ms = n => (Math.round(n * 10) / 10).toString();
console.log(
  `classic speed on ${SETS} sets (${Math.floor(logText.length / 1000)} kB of log), Node ${process.versions.node}: every read ${ms(readAgain)} ms, ` +
  `log 3 sets ${ms(logged)} ms, today's sets of one exercise ${ms(todayFor)} ms, delete them and put them back ${ms(deleted)} ms, ` +
  `sync with nothing new ${ms(synced)} ms, export ${ms(exportMs)} ms, ` +
  `all ${tiles} tiles of the grid ${ms(grid)} ms, the ${few} tiles of one sub-group ${ms(group)} ms, ` +
  `the days of History ${ms(history)} ms, a day of ${rows} exercises opened ${ms(opened)} ms, ${changes} weight changes ${ms(weights)} ms`,
);
