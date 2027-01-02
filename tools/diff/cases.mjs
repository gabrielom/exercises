// Differential cases: what the classic app does, written down step by step.
//
// A case is a stored state, a time zone and a list of steps. Each step was
// done to the classic app's real code (see classic.mjs), and the case records
// what came of it: which keys changed and to what, how many change events
// went out, every chime and vibration, what the call returned. The Kotlin
// tests replay the steps on the same state and must get the same.
//
// The families, named by the first letter of a case's id:
//   S  the data functions alone (js/store.js, js/sync.js). Cheap, so most
//      cases are these, and their logs can be long.
//   A  the whole app: quick log, the player, the Corpo routine, History's
//      delete and undo, driven through the buttons the classic app draws.
//   C  the whole Corpo routine, every hold and rest of all four séries:
//      C00000 straight through, C00001 with a reload and a resume in every slot.
//   B  starts from a backup file made here, by the classic app's own export
//      of generated data: imports it, exports it again and goes on like S or A.
//   E  the same from a real backup file, given with --export.
//   G  the Exercises screen: the whole app as in A, and mostly taps on the
//      two filter bars, on tiles and their ticks, scrolling, the theme
//      button, values stored for a tile that only an edited backup file
//      could hold, and looks at everything the grid shows.
//   H  the same from a real backup file, given with --export.
//   P  the player: the whole app as in A, opened mostly by a tap on a tile
//      and then mostly used, every button of it, the short tap and the long
//      press on the weight, the dimmed edge around it, storage that is full,
//      and values stored for the exercise on screen that only an edited
//      backup file could hold.
//   Q  the same from a real backup file, given with --export.
//   V  the image viewer: the player as in P, and from it the figure full
//      screen. Fingers go down, move and lift one event at a time, so that
//      taps, double taps, drags and pinches come about as they do on a
//      screen, with the wheel, Escape, the cross, a phone that is turned,
//      and time passing in between.
//   W  the same from a real backup file, given with --export.
//   R  the Routine screen: the whole app as in A, started mostly with
//      something of the routine stored (a série in flight, often a few
//      seconds before its end, séries done today, days or months ago, and
//      positions, phases and moments that only an edited backup file could
//      hold), and then mostly used: the buttons on the cards, the routine's
//      buttons in the bar, the two after a série, time that passes awake
//      and asleep through holds, rests and the ends of séries and of the
//      cycle, tabs tapped while they are there and where they were, and
//      other screens that the classic app draws over the routine's.
//   T  the same from a real backup file, given with --export.
//   L  the History screen: the whole app as in A, started mostly on the log
//      of somebody who trains (weeks, months or years of it, a few sets, or
//      weight changes and no set), a third of them in a time zone whose
//      clocks are put forward and back, often within days of that, and some
//      with days, weights, counts and ids that only an edited backup file
//      could hold. Then mostly used: days opened and closed, the tile for
//      the weight changes, Settings and the way back, rows pulled aside by a
//      finger or a mouse (far enough and not, back again, up or down first)
//      and deleted with the button that comes out from under them, or tapped
//      back, the Undo under any tab, time that passes midnight, sets logged
//      under the screen, and the player opened over it and closed.
//   K  the same from a real backup file, given with --export.
//
// Every step of a whole-app case also says where the app stands afterwards:
// the player, the routine, and the screens (which tab, which category and
// sub-group, how far the page is scrolled and what is remembered of both).
// It says what the app said meanwhile in the message at the foot of its
// screen, word for word. And while the player is open it says everything
// that stands on the player's page: every word, every button and what a
// screen reader is told for it, as the page was drawn and as the classic app
// has changed it in place since (readPlayer). In the viewer's cases every
// step also says what the viewer keeps between two events, number for number
// (js/app.js's `vw`), and while the viewer is open what stands in it: the
// figure, how large it is laid out, the transform the page took, and where
// that puts the figure's box (readViewer). These are numbers that come out
// of a division and a square root, so they are written in full and compared
// as numbers, within a millionth.
//
// And every step of a whole-app case says what the bar at the foot of the
// screen holds (readBar): the three tabs with the one that is chosen, or the
// routine's buttons, with what a screen reader is told for each. While the
// Routine tab is the chosen one it says everything that stands on the
// Routine screen as well (readRoutine): one of its three pages, word for
// word, with the width of every bar and the turn of the ring as a browser
// takes them from what the classic app wrote, at the drawing and at every
// change in place since. These numbers are the classic app's own sums, which
// the core makes in the same order, so they are compared as they are
// written, to the last digit. Where the classic app has drawn another screen
// over the routine's, the step says that and no more (`ro`).
//
// While the History tab is the chosen one, a step says everything that
// stands on the History screen (readHistory): the three tiles, every square
// of the heat map with the day and the count that it is titled with, every
// day with its line and its chips, the exercises of the day that is open
// with the six bars of each, or the weight changes month by month. Where a
// step has drawn the grid over it, it says that and no more (`ho`). Days and
// numbers are written there in the words of the device. The stand-in page
// writes them in English (classic.mjs). While a row of the screen lies aside,
// a step says which one and how far (`hr`), and a pull says where the row
// stood after the finger came down, after every move and after the lift.
//
// What the cases stay away from, because the classic app itself breaks or its
// result depends on the JavaScript engine (docs/rewrite/M1.md lists these):
// a log that is not a list, an entry that is not an object, an entry whose
// time is not a number, an exercise id that is the name of something every
// JavaScript object has, a routine position that is not a whole number, and
// a saved rest on the last slot of a série. For the Exercises screen
// (docs/rewrite/M3.md): settings that are not an object, a theme that is the
// name of something every JavaScript object has, a scroll in the 140 ms
// after the classic app has put a view back where it was, and a tap on a
// chip or a tile while the grid stands under another tab, where only a
// step that calls the app's functions directly can have put it. For the
// player: a long press that no click follows. The classic app notes a long
// press so as to keep the click that a browser sends after it from the
// button. Where none comes, the note stays until the next press on the weight
// begins, and a click that comes without a press, as a short tap of these
// cases does, is kept from the button in its place. A long press in these
// cases is followed by its click. For the viewer: a window that is lower
// than the figure is high in it. There the classic app lets the figure hang
// out below, where part of it cannot be reached at any zoom, and v2 fits
// the figure into the window (docs/rewrite/M3.md). And nothing is sent to a
// hidden viewer that a browser would not send there: a finger that goes
// down, the wheel, a tap on the cross. Where a step finds the viewer gone
// by the time it comes, it is marked absent and nothing is sent. For the
// Routine screen: a tap on a tab while a série is live, when the bar holds
// the routine's buttons and no tab, and a tap on one of those buttons once
// the série has ended and the tabs are back. Such a step is marked absent
// and nothing is tapped. What the bar holds is asked at the moment of the
// tap, after the step's wait, because the last hold of a série can end in
// that wait. And while a série runs, time passes for four minutes at most
// with the page awake: a clock that was stored with no end in sight would
// tick four times a second all the way. For the History screen: a set or a
// weight change whose day is no text, over which the classic app breaks and
// shows nothing, and a delete of a day or an exercise with a colon in its
// name, which the classic app cannot find again by the address it gave the
// row. And two things of a swipe that v2 does otherwise on purpose
// (docs/rewrite/M5.md): a row that lies aside already is not pulled a little
// further to the right and let go, and a second finger never comes down
// beside the one that pulls. A third is a step of its own. After a finger's
// pull the classic app swallows the next tap on the screen, wherever it lands,
// and v2 does not. The tap that is lost is written down ("lost"), so that the
// check in a browser makes it, and the core is not told of it.

import { rng } from './rng.mjs';
import { button, click, AS_IT_STANDS, NOT_READ, NO_ANSWER } from './classic.mjs';
import { anyJson } from './values.mjs';

const DAY = 86400000;

/** A short fingerprint of a text. The Kotlin tests compute the same one. */
export function hash(text) {
  let a = 0x811c9dc5 | 0;
  let b = 0x9747b28c | 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b + c, 0x5bd1e995);
    b ^= b >>> 15;
  }
  const hex = n => (n >>> 0).toString(16).padStart(8, '0');
  return `${hex(a)}${hex(b)}/${text.length}`;
}

// Time zones without daylight saving, with their minutes east of UTC.
const ZONES = [['Etc/GMT+3', -180], ['Etc/GMT', 0], ['Etc/GMT-14', 840], ['Etc/GMT+12', -720], ['Asia/Kolkata', 330], ['Asia/Kathmandu', 345], ['Etc/GMT-1', 60]];

// Zones whose clocks are put forward and back, where one day of the year has 23 hours and another 25. In Santiago
// and in Cairo that happens at midnight, so one day of the year begins at one o'clock, and on Lord Howe it is half
// an hour. The History screen counts from midnight to midnight, and in steps of 24 hours.
const TURNING_ZONES = ['America/New_York', 'Europe/Lisbon', 'America/Santiago', 'Africa/Cairo', 'Australia/Lord_Howe'];

const turnsKnown = new Map();

/**
 * What a zone's clocks were set to, and when: { first, turns }, the
 * milliseconds east of UTC at the beginning of 1850, and then every moment
 * at which that changed, as [the moment, the milliseconds from then on], up
 * to 2060. Asked of this engine's own calendar, which is the one the classic
 * app's code runs on here. The Kotlin tests have no calendar of the world's
 * zones on every target, and are handed this table (zoneTable).
 */
function turnsOf(zone) {
  if (turnsKnown.has(zone)) return turnsKnown.get(zone);
  const before = process.env.TZ;
  process.env.TZ = zone;
  const east = ms => {
    const d = new Date(ms);
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds()) - ms;
  };
  const from = Date.UTC(1850, 0, 1);
  const to = Date.UTC(2060, 0, 1);
  const first = east(from);
  const turns = [];
  // Looked at every ten days: no zone of these lists goes forward and back within less.
  for (let at = from, now = first; at < to; at += 10 * DAY) {
    const next = east(at + 10 * DAY);
    if (next === now) continue;
    let low = at, high = at + 10 * DAY;
    while (high - low > 1) { const middle = Math.floor((low + high) / 2); if (east(middle) === now) low = middle; else high = middle; }
    turns.push([high, next]);
    now = next;
  }
  if (before === undefined) delete process.env.TZ; else process.env.TZ = before;
  const known = { first, turns };
  turnsKnown.set(zone, known);
  return known;
}

/** Every zone of the cases, one to a line: its name, its milliseconds east of UTC at first, and every turn as "moment:milliseconds". */
export function zoneTable() {
  return [...ZONES.map(([zone]) => zone), ...TURNING_ZONES].map(zone => {
    const { first, turns } = turnsOf(zone);
    return [zone, first, ...turns.map(([at, east]) => `${at}:${east}`)].join('\t');
  });
}

/** How far a zone is from UTC at a moment, in minutes. */
function eastAt(zone, ms) {
  const { first, turns } = turnsOf(zone);
  let east = first;
  for (const [at, next] of turns) { if (at > ms) break; east = next; }
  return east / 60000;
}

export const AGENTS = [
  ['Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Mobile/15E148 Safari/604.1', 5],
  ['Mozilla/5.0 (iPod touch; CPU iPhone OS 15_8 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Mobile/15E148 Safari/604.1', 5],
  ['Mozilla/5.0 (iPad; CPU OS 12_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1 Mobile/15E148 Safari/604.1', 5],
  ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Safari/605.1.15', 5],
  ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Safari/605.1.15', 0],
  ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Safari/605.1.15', 1],
  ['Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36', 5],
  ['Mozilla/5.0 (Linux; Android 16; Pixel Tablet) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36', 5],
  ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36', 0],
  ['Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0', 0],
  ['Mozilla/5.0 (X11; CrOS x86_64 16433.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36', 0],
  ['Mozilla/5.0 (compatible; SomethingElse/1.0)', 0],
  ['', 0],
];

const ODD_IDS = ['old-move', 'x1', '', '7', '12', 'ação 日本'];
const ODD_TEXT = ['', ' ', 'ação', '日本語', '💪', 'a"b\\c', 'line\nbreak', '\u2028', 'x'.repeat(60), '\ud83d', '0', 'null'];
const NOT_JSON = ['{{', '', 'undefined', '[1,2', 'NaN', "{'a':1}"];
const DEVICE_NAMES = ['iPhone', 'iPhone', 'iPad', 'Mac', 'Android phone', 'Windows PC', 'Linux', 'This device', 'Gabriel’s 💪 phone'];

// Steps that are about time themselves. Every other step of the whole-app family may have a moment pass before it.
const PASSES_TIME = new Set(['advance', 'sleep', 'type', 'load']);

const short = text => (text.length <= 160 ? text : `#${hash(text)}`);
const list = x => (Array.isArray(x) ? x : []);

// ————— stored states —————

function environment(r, classic, index) {
  const [zone, offset] = r.weighted([[5, ZONES[0]], [5, r.pick(ZONES)]]);
  // Mostly an ordinary moment; sometimes seconds before local midnight, where the day turns.
  let now = Date.UTC(2024, 0, 1) + r.int(7 * 365 * DAY);
  if (r.chance(0.2)) now = Math.floor((now + offset * 60000) / DAY) * DAY - offset * 60000 + DAY - r.between(1, 90000);
  const data = classic.data;
  const ids = data.EXERCISES.map(e => e.id);
  const gym = data.EXERCISES.filter(e => e.weight !== undefined).map(e => e.id);
  const series = data.ROUTINE.series.map(s => ({ id: s.id, last: data.seriesSlots(s).length - 1 }));
  return {
    index, zone, offset, now, data, ids, gym, series,
    byId: data.byId,
    agent: r.pick(AGENTS),
    // A handful of exercises turn up again and again, as in a real log.
    favorites: Array.from({ length: 6 }, () => r.pick(ids)),
  };
}

/** The calendar day of a moment, in the case's time zone unless another offset is given. */
function dayOf(env, ms, off = env.turning ? eastAt(env.zone, ms) : env.offset) {
  return new Date(ms + off * 60000).toISOString().slice(0, 10);
}

function someId(r, env) {
  return r.weighted([[60, r.pick(env.favorites)], [34, r.pick(env.ids)], [6, r.pick(ODD_IDS)]]);
}

function someWeight(r, info) {
  return r.weighted([[4, info?.weight ?? 20], [3, 0.5 * r.between(0, 240)], [1, r.pick([0, 999, 72.5, 0.1 + 0.2])]]);
}

/** What one tap records, before the time and day are put in front. */
function someSet(r, env, ex = someId(r, env)) {
  const info = env.byId[ex];
  const mode = r.chance(0.85) ? (info?.mode ?? 'reps') : r.pick(['reps', 'time']);
  const e = { ex, mode, v: mode === 'reps' ? r.between(1, 40) : r.pick([15, 30, 45, 60, 90, 120, 600]) };
  if (info?.weight !== undefined ? r.chance(0.85) : r.chance(0.02)) e.w = someWeight(r, info);
  // A side is "L" or "R". Anything empty counts as no side in a set's identity, and any other text is a side.
  if (r.chance(0.12)) e.side = r.weighted([[12, r.pick(['L', 'R'])], [1, r.pick(['', null, 0, 'both'])]]);
  if (r.chance(0.12)) e.routine = true;
  if (r.chance(0.03)) e.note = r.pick(ODD_TEXT);
  if (r.chance(0.02)) e.extra = { a: [1, 2.5, { b: null }], big: 1e21, small: 1e-7, list: [] };
  return e;
}

function someDay(r, env, t) {
  // Now and then a day written in another time zone: a trip, or another device.
  return r.chance(0.05) ? dayOf(env, t, r.pick(ZONES)[1]) : dayOf(env, t);
}

function someLog(r, env, n, newest = env.now) {
  const log = [];
  let t = newest - r.between(0, 3 * DAY);
  while (log.length < n) {
    const sets = Math.min(n - log.length, r.weighted([[5, 1], [3, r.between(2, 4)]]));
    const e = someSet(r, env);
    const d = someDay(r, env, t);
    for (let i = 0; i < sets; i++) log.push({ t: t + i, d, ...e });
    t -= r.weighted([[5, r.between(1000, 600000)], [3, r.between(1, 3) * DAY + r.int(DAY)], [1, r.between(0, 5)]]);
  }
  log.sort((a, b) => a.t - b.t);
  if (log.length > 2 && r.chance(0.05)) {
    const i = r.int(log.length), j = r.int(log.length);
    [log[i], log[j]] = [log[j], log[i]];   // a clock that went backwards
  }
  return log;
}

const logKey = e => `${e.t}|${e.ex}|${e.side || ''}`;

function someDeleted(r, env, log) {
  const out = [];
  const n = r.weighted([[5, 0], [4, r.between(1, 4)], [1, r.between(5, 30)]]);
  for (let i = 0; i < n; i++) {
    out.push(log.length && r.chance(0.25)
      ? logKey(r.pick(log))
      : `${env.now - r.int(30 * DAY)}|${someId(r, env)}|${r.pick(['', '', 'L', 'R'])}`);
  }
  if (out.length && r.chance(0.1)) out.push(out[0]);
  return out;
}

function someWeightLog(r, env, n) {
  const out = [];
  const seen = new Set();
  for (let i = 0; i < n; i++) {
    const t = env.now - r.int(20 * DAY);
    const d = someDay(r, env, t);
    const ex = r.chance(0.9) ? r.pick(r.chance(0.6) ? env.favorites : env.gym) : someId(r, env);
    // One record per exercise and day, apart from the odd damaged store.
    if (seen.has(`${ex}|${d}`) && r.chance(0.95)) continue;
    seen.add(`${ex}|${d}`);
    const from = someWeight(r, env.byId[ex]);
    out.push(r.chance(0.25) ? { t, d, ex, deleted: true } : { t, d, ex, from, to: from + r.pick([-5, -1, 1, 2.5, 10]) });
  }
  out.sort((a, b) => a.t - b.t);
  return out;
}

function somePref(r, env) {
  const p = {};
  if (r.chance(0.3)) p.mode = r.weighted([[8, r.pick(['reps', 'time'])], [1, r.pick(['weird', ''])]]);
  if (r.chance(0.4)) p.weight = r.weighted([[10, 0.5 * r.between(0, 300)], [1, r.pick(['42.5', null, 0])]]);
  if (r.chance(0.3)) p.time = r.weighted([[10, 15 * r.between(1, 40)], [1, r.pick([0, '90', 7, 601, null])]]);
  if (r.chance(0.4)) p.reps = r.weighted([[10, r.between(1, 99)], [1, r.pick([0, '12', 150, null, 2.5])]]);
  if (r.chance(0.3)) p.sets = r.weighted([[10, r.between(1, 10)], [1, r.pick([0, '3', 2.5, null, 12, -1])]]);
  if (r.chance(0.9)) p._ts = env.now - r.int(30 * DAY);
  return p;
}

function somePrefs(r, env, n) {
  const prefs = {};
  for (let i = 0; i < n; i++) prefs[someId(r, env)] = somePref(r, env);
  return prefs;
}

/** Where a série in flight stands, never a rest on its last slot (the classic app cannot leave one). */
function someProgress(r, last) {
  const p = {};
  const i = r.weighted([[10, r.between(0, last)], [1, r.pick([last + 3, -2, String(r.between(0, last)), null, undefined])]]);
  if (i !== undefined) p.i = i;
  const phase = r.weighted([[12, r.pick(['hold', 'rest'])], [1, r.pick([null, 'weird', undefined])]]);
  if (phase !== undefined) p.phase = phase;
  const remaining = r.weighted([[12, r.between(0, 60)], [1, r.pick([null, undefined, '12', -5, 0.4, 1e6])]]);
  if (remaining !== undefined) p.remaining = remaining;
  const at = Math.min(Math.max(i === undefined ? 0 : i, 0), last);
  if (at === last && p.phase !== 'hold' && p.phase !== undefined) p.phase = 'hold';
  return p;
}

function someRoutine(r, env) {
  if (r.chance(0.1)) {
    // The format before séries: one position over the old flat order of 80 slots.
    const i = r.between(0, 79);
    const [id, local] =
      i < 21 ? ['feet', i] : i < 41 ? ['psoas', i - 21] : i < 53 ? ['split', i - 41] :
      i < 67 ? ['pancake', i - 53] : i < 75 ? ['split', 12 + (i - 67)] : ['pancake', 14 + (i - 75)];
    const last = env.series.find(s => s.id === id).last;
    const flat = { i, phase: local >= last ? 'hold' : r.pick(['hold', 'rest']), remaining: r.between(0, 60), started: env.now - r.int(DAY) };
    // The classic app tells the old format by a number under "i" and anything at all under "started".
    const how = r.weighted([[7, 'old'], [1, 'unmarked'], [1, 'empty mark'], [1, 'text']]);
    if (how === 'unmarked') delete flat.started;
    if (how === 'empty mark') flat.started = null;
    if (how === 'text') flat.i = String(i);
    return flat;
  }
  const p = {};
  // Now and then an empty entry, which reads as a série that was not begun.
  for (const s of env.series) if (r.chance(0.35)) p[s.id] = r.chance(0.96) ? someProgress(r, s.last) : r.pick([null, 0, '']);
  return p;
}

function someDevices(r, env, me, shared = false) {
  const out = {};
  // The two limits of the device list are met to the millisecond, and one to either side:
  // 30 minutes before this device's own record is refreshed, 90 days before a silent device is dropped.
  const HALF_HOUR = 30 * 60000;
  if (me?.id && r.chance(0.7)) {
    out[me.id] = { id: me.id, name: r.chance(0.8) ? me.name : 'Old name', seen: env.now - r.pick([0, 60000, 29 * 60000, HALF_HOUR - 1, HALF_HOUR, HALF_HOUR + 1, 31 * 60000, 5 * DAY]) };
  }
  const n = r.between(0, 3);
  for (let i = 0; i < n; i++) {
    const id = `d${r.int(1e6).toString(36)}`;
    const d = { id, name: r.pick(DEVICE_NAMES) };
    if (r.chance(0.92)) d.seen = env.now - r.weighted([[6, r.int(10 * DAY)], [2, 89 * DAY + r.int(2 * DAY)], [2, 90 * DAY + r.pick([-1, 0, 1])], [2, 120 * DAY]]);
    out[r.chance(0.95) ? id : `other-${id}`] = d;
  }
  if (r.chance(0.04)) out.nameless = { name: 'No id' };
  // An empty entry in the shared file is dropped by the merge. In this device's own list the classic app's settings screen breaks on it.
  if (shared && r.chance(0.04)) out.empty = null;
  return out;
}

function someSync(r, env) {
  return { token: 'ghp_notARealToken', gistId: `g${r.int(1e9).toString(16)}`, lastSync: env.now - r.int(DAY), auto: r.chance(0.8) };
}

export function initialState(r, env) {
  const s = {};
  const put = (k, v) => { s[`exercises.${k}`] = JSON.stringify(v); };
  if (!r.chance(0.12)) {
    if (r.chance(0.92)) put('v', r.chance(0.95) ? 1 : r.pick([2, '1', null]));
    const log = someLog(r, env, r.weighted([[15, 0], [35, r.between(1, 5)], [40, r.between(6, 40)], [10, r.between(41, env.bigLogs ? 300 : 60)]]));
    if (log.length || r.chance(0.5)) put('log', log);
    const deleted = someDeleted(r, env, log);
    if (deleted.length || r.chance(0.3)) put('deleted', deleted);
    const wlog = someWeightLog(r, env, r.weighted([[4, 0], [4, r.between(1, 5)], [2, r.between(6, 30)]]));
    if (wlog.length || r.chance(0.3)) put('wlog', wlog);
    const prefs = somePrefs(r, env, r.weighted([[3, 0], [5, r.between(1, 6)], [2, r.between(7, 30)]]));
    if (Object.keys(prefs).length || r.chance(0.3)) put('prefs', prefs);
    if (r.chance(0.45)) put('routine', someRoutine(r, env));
    if (r.chance(0.4)) {
      const done = {};
      const all = r.chance(0.2);
      for (const x of env.series) if (all || r.chance(0.3)) done[x.id] = env.now - r.int(20 * DAY);
      put('routineDone', done);
    }
    if (r.chance(0.3)) put('settings', { theme: r.pick(['dark', 'light', 'auto']) });
    let me = null;
    if (r.chance(0.6)) { me = { id: `me${r.int(1e6).toString(36)}`, name: r.pick(DEVICE_NAMES) }; put('device', me); }
    else if (r.chance(0.08)) put('device', r.pick([{ name: 'No id yet' }, null, {}]));
    if (r.chance(0.5)) put('devices', someDevices(r, env, me));
    if (r.chance(0.55)) put('sync', someSync(r, env));
    if (r.chance(0.05)) put('wdeleted', ['pec-deck|2026-01-01']);
    if (r.chance(0.05)) {
      // A key whose text is not JSON reads as empty, in both apps.
      const keys = Object.keys(s).filter(k => k !== 'exercises.sync');
      if (keys.length) s[r.pick(keys)] = r.pick(NOT_JSON);
    }
  }
  // Other apps on the same origin, and keys of this app that are not its data.
  if (r.chance(0.6)) s['espanol.progress'] = '{"unit":3}';
  if (r.chance(0.3)) s['exv2.launch'] = '1';
  if (r.chance(0.3)) s['exercises-other'] = 'not ours';
  if (r.chance(0.2)) s['exdiag.classic'] = '{"build":"v100","ms":180}';
  if (r.chance(0.1)) s['exercises.reloadedFor'] = 'v101';
  return s;
}

/**
 * What another device holds that has shared its data with this one, by a sync
 * or by a file: some of what is here, some of its own, some of it deleted on
 * either side, and of what both have an older or a newer version.
 */
function siblingOf(r, env, mine) {
  const log = [];
  for (const e of mine.log) if (r.chance(0.6)) log.push(r.chance(0.05) ? { ...e, v: 99 } : e);
  // What was deleted here can still be there.
  for (const k of mine.deleted) {
    const [t, ex, side] = String(k).split('|');
    if (!r.chance(0.3) || !Number(t)) continue;
    log.push({ t: Number(t), d: dayOf(env, Number(t)), ex, mode: 'reps', v: r.between(1, 40), ...(side ? { side } : {}) });
  }
  log.push(...someLog(r, env, r.weighted([[3, 0], [5, r.between(1, 4)], [2, r.between(5, 25)]])));
  log.sort((a, b) => a.t - b.t);

  const prefs = {};
  for (const [id, p] of Object.entries(mine.prefs)) {
    if (!r.chance(0.5) || !p || typeof p !== 'object') continue;
    const theirs = { ...p, ...somePref(r, env) };
    const ts = r.pick([p._ts, (p._ts || 0) + 1000, (p._ts || 0) - 1000, undefined]);
    if (ts === undefined) delete theirs._ts; else theirs._ts = ts;
    prefs[id] = theirs;
  }
  Object.assign(prefs, somePrefs(r, env, r.between(0, 3)));

  const deleted = [];
  for (const e of mine.log) if (r.chance(0.12)) deleted.push(logKey(e));
  for (const k of mine.deleted) if (r.chance(0.5)) deleted.push(k);
  deleted.push(...someDeleted(r, env, log));

  const wlog = [];
  for (const e of mine.wlog) {
    if (!r.chance(0.6) || !e || typeof e !== 'object') continue;
    const t = r.pick([e.t, e.t + 5000, e.t - 5000]);
    // Deleted there, changed there after it was deleted here, the same as here, or another weight.
    wlog.push(r.chance(0.3) ? { t, d: e.d, ex: e.ex, deleted: true }
      : e.deleted && r.chance(0.6) ? { t, d: e.d, ex: e.ex, from: 20, to: 22.5 }
        : r.chance(0.5) ? { ...e, t } : { ...e, t, to: 77 });
  }
  wlog.push(...someWeightLog(r, env, r.between(0, 4)));
  wlog.sort((a, b) => a.t - b.t);
  return { log, prefs, deleted, wlog };
}

/** What this device holds of the four that are shared. */
function sharedOf(local) {
  return { log: list(local('log')), prefs: local('prefs') ?? {}, deleted: list(local('deleted')), wlog: list(local('wlog')) };
}

/** The shared file as another device might have left it. */
function remoteText(r, env, stored) {
  const kind = r.weighted([[68, 'sibling'], [8, 'none'], [5, 'empty'], [6, 'unreadable'], [4, 'foreign'], [9, 'same']]);
  if (kind === 'none') return null;
  if (kind === 'unreadable') return r.pick(['', 'not json', '{"app":"exercises","log":[', 'null', '5', '[]', '"exercises"', 'true']);
  if (kind === 'foreign') return JSON.stringify({ app: r.pick(['other', 'Exercises', 1, null]), log: someLog(r, env, 2) });
  if (kind === 'empty') return JSON.stringify(r.pick([{ app: 'exercises', v: 1, log: [], prefs: {} }, { app: 'exercises' }]));
  const local = k => { try { return JSON.parse(stored.get(`exercises.${k}`) ?? 'null'); } catch { return null; } };
  const mine = { ...sharedOf(local), devices: local('devices') ?? {} };
  if (kind === 'same') {
    // Half the time one part alone differs, so that each reason to write the file back is met by itself.
    const part = r.chance(0.5) ? r.pick(['log', 'prefs', 'deleted', 'wlog', 'devices']) : null;
    const theirs = { ...mine };
    if (part === 'log') theirs.log = r.chance(0.5) ? mine.log.slice(1) : [...mine.log, ...someLog(r, env, 1)].sort((a, b) => a.t - b.t);
    if (part === 'deleted') theirs.deleted = r.chance(0.5) ? mine.deleted.slice(1) : [...mine.deleted, `${env.now - r.int(DAY)}|never-logged|`];
    if (part === 'wlog') theirs.wlog = r.chance(0.5) ? mine.wlog.slice(1) : [...mine.wlog, ...someWeightLog(r, env, 1)].sort((a, b) => a.t - b.t);
    if (part === 'prefs') theirs.prefs = { ...mine.prefs, [someId(r, env)]: somePref(r, env) };
    if (part === 'devices') theirs.devices = { ...mine.devices, ...someDevices(r, env, null, true) };
    return JSON.stringify({ app: 'exercises', v: 1, ...theirs });
  }

  const out = { app: 'exercises', v: 1 };
  const { log, prefs, deleted, wlog } = siblingOf(r, env, mine);
  if (!r.chance(0.04)) out.log = log;
  if (!r.chance(0.04)) out.prefs = prefs;
  if (r.chance(0.85)) out.deleted = deleted;
  if (r.chance(0.85)) out.wlog = wlog;

  const me = local('device');
  const devices = someDevices(r, env, me, true);
  for (const [id, d] of Object.entries(mine.devices)) {
    if (!d || typeof d !== 'object' || !r.chance(0.5)) continue;
    // The same record, an older one, a newer one, or one seen at the same moment that says something else.
    devices[id] = r.pick([d, d, { ...d, seen: (d.seen || 0) - 60000 }, { ...d, seen: (d.seen || 0) + 60000 }, { ...d, name: 'Renamed elsewhere' }]);
  }
  if (r.chance(0.85)) out.devices = devices;
  return JSON.stringify(out);
}

// ————— one case being recorded —————

class Recording {
  constructor(classic, r, env, id, { app, verbose, exact = false, wholePixels = false, viewer = false, network = false }) {
    this.classic = classic;
    // What each request that waits for an answer belongs to, in the order they wait (World.held): { act }, the button of
    // Settings that was tapped, or "itself" for a sync that nobody asked for. And what the last answer belonged to.
    this.chains = [];
    this.answered = null;
    // The button of Settings that was tapped last and asks GitHub.
    this.tapped = null;
    // The viewer's cases: every step says what the viewer keeps and shows.
    this.viewerCases = viewer;
    // The fingers that went down in the viewer and have not lifted: which one, and where it is.
    this.fingers = new Map();
    // What is left to do of the gesture that was begun: see viewerStep.
    this.plan = [];
    // How long before the next step, in ms, where the step says so itself. Null: as chance has it.
    this.pause = null;
    this.r = r;
    this.env = env;
    this.app = app;
    this.verbose = verbose;
    this.exact = exact;      // time passes only where a step says so
    // A page scrolls to whole pixels only. A phone's does not, and the cases do not either, but the
    // desktop browser that the cases are checked in does (tests/classic-harness.test.cjs).
    this.wholePixels = wholePixels;
    this.initial = initialState(r, env);
    this.w = new classic.World({
      storage: this.initial, now: env.now, zone: env.zone, random: () => r.float(),
      userAgent: env.agent[0], maxTouchPoints: env.agent[1], network,
    });
    this.ops = [];
    this.cut = null;
    this.results = new Map();    // step number -> what a delete returned, for a later undo
    this.exports = [];           // backups of this device from earlier in the case, for an import
    this.undo = null;
    this.gone = new Set();       // the sets whose deletion has gone out in a sync, since the page was loaded
    this.case = { id, seed: env.seed, zone: env.zone, offset: env.offset, initial: this.initial };
    // Cases named S are on the data functions alone. Any other case runs the whole app unless it says so.
    if (!app && id[0] !== 'S') this.case.app = false;
    // With `verbose` a case holds whole texts where it otherwise holds fingerprints, and what a
    // browser needs to go through the same steps: the device it is, the random number behind a
    // new device's id, and where a tap on the routine landed (tests/classic-harness.test.cjs).
    if (verbose) this.case.agent = env.agent;
  }

  get store() { return this.f.store.exports; }
  get sync() { return this.f.sync.exports; }
  get inside() { return this.f.app.inside; }
  get routine() { return this.f.routine.inside; }

  stored(k) {
    try { return JSON.parse(this.w.storage.map.get(`exercises.${k}`) ?? 'null'); } catch { return null; }
  }

  text(t) { return this.verbose ? t : short(t); }

  /**
   * Does one step to the classic app and writes down what came of it.
   * `run` returns what the step gives back, as text, or nothing.
   */
  async step(op, run) {
    if (this.cut) return null;
    const w = this.w;
    const before = new Map(w.storage.map);
    const from = w.now;
    let ret;
    let err = null;
    const pause = this.pause;
    this.pause = null;
    try {
      // In the app a moment passes between two taps, and the timers go on ticking through it. A
      // finger of the viewer says itself how long after the event before it comes.
      if (this.app && this.f && !this.exact && !PASSES_TIME.has(op.op)) {
        if (pause !== null) {
          if (pause > 0) await w.advance(pause);
        } else if (this.r.chance(0.5)) {
          await w.advance(this.r.weighted([[4, this.r.between(1, 40)], [5, this.r.between(40, 1500)], [1, this.r.between(1500, 6000)]]));
        }
      }
      ret = await run();
    } catch (e) {
      err = e;
    }
    if (this.app) await this.classic.flush();
    const took = w.take();
    const expected = op.op === 'import' && err && (err.name === 'SyntaxError' || NOT_TAKEN.includes(err.message));
    if ((err && !expected) || took.errors.length) {
      // The classic app itself broke. Nothing to compare from here on.
      const e = err || took.errors[0];
      this.cut = `${op.op}: ${e?.stack?.split('\n').slice(0, 3).join(' | ') ?? e}`;
      return null;
    }
    const x = { ...op, at: w.now };
    if (took.ticks.length) {
      // The clock's ticks, each as its kind and the milliseconds since `t0`.
      x.t0 = from;
      x.ticks = took.ticks.map(([at, kind]) => `${kind}${at - from}`).join(',');
    }
    const k = {};
    for (const [key, text] of w.storage.map) if (before.get(key) !== text) k[key] = this.verbose ? text : hash(text);
    for (const key of before.keys()) if (!w.storage.map.has(key)) k[key] = null;
    if (Object.keys(k).length) x.k = k;
    if (took.randoms.length) {
      // The classic app builds a new device's id from the clock and Math.random, and
      // nothing else in it draws a random number. The replay is handed the same id.
      if (took.randoms.length > 1) throw new Error(`${op.op} drew ${took.randoms.length} random numbers`);
      x.newId = `${w.now.toString(36)}${took.randoms[0].toString(36).slice(2, 8)}`;
      if (this.verbose) x.rnd = took.randoms[0];
    }
    if (took.events) x.ev = took.events;
    if (took.effects.length) x.fx = took.effects;
    // What the app said in its toast, every message of the step in the order it came.
    if (took.said.length) x.say = took.said.map(t => this.text(t));
    if (err) x.err = err.name === 'SyntaxError' ? 'SyntaxError' : err.message;
    if (ret !== undefined && ret !== null) x.ret = ret;
    if (w.network) this.noteTheNetwork(op, took.sent, x);
    if (this.app) {
      x.ps = this.playerSummary();
      x.rs = this.routineSummary();
      x.gs = this.screenSummary();
      // While the player is open: everything on its page.
      const page = this.playerPage();
      if (page) x.pp = this.text(JSON.stringify(page));
      // While the Routine screen shows: everything on it. And what the bar at the foot holds.
      const routine = this.routinePage();
      if (routine === 'over') x.ro = 1;
      else if (routine) x.rp = this.text(JSON.stringify(routine));
      // While the History screen shows: everything on it.
      const history = this.historyPage();
      if (history === 'over') x.ho = 1;
      else if (history) x.hp = this.text(history);
      // While the sheet of an exercise lies over it, or over any other screen: everything on that.
      const sheet = this.sheetPage();
      if (sheet) x.hs = this.text(sheet);
      // While a row of the History screen lies aside: which one, and how far.
      const aside = this.rowAside();
      if (aside) x.hr = JSON.stringify(aside);
      x.tb = this.text(JSON.stringify(this.barOnThePage()));
      if (this.viewerCases) {
        // What the viewer keeps, and while it is open what stands in it. Never a fingerprint: these are compared as numbers.
        x.vs = JSON.stringify(this.viewerState());
        const shown = this.viewerPage();
        if (shown) x.vv = JSON.stringify(shown);
      }
    }
    this.ops.push(x);
    return { ret, err, index: this.ops.length - 1 };
  }

  /**
   * What the app asked of GitHub in this step, every request with its
   * headers and its body. How many wait for an answer after it, in how many
   * milliseconds the next sync begins by itself, and which button of
   * Settings is at work: [its name, what it says meanwhile, 1 if it is still
   * on the page and 0 if the screen was drawn again since].
   */
  noteTheNetwork(op, sent, x) {
    const w = this.w;
    const chain = op.op === 'answer' ? this.answered : { act: op.op === 'h' ? op.act : 'itself' };
    for (const _ of sent) this.chains.push(chain);
    for (const [, , , body] of sent) {
      if (body === null) continue;
      // A device that leaves writes the shared file back as it found it, which can be without a list.
      const [file] = Object.values(JSON.parse(body).files);
      for (const key of JSON.parse(file.content).deleted ?? []) this.gone.add(key);
    }
    if (this.chains.length !== w.held.length) throw new Error(`${w.held.length} requests wait, and ${this.chains.length} are known of`);
    if (sent.length) x.net = this.text(JSON.stringify(sent));
    if (w.held.length) x.held = w.held.length;
    if (w.syncsAt !== null) x.due = w.syncsAt - w.now;
    const b = this.tapped;
    if (!b) return;
    const there = b.drawn === w.page.drawings;
    if (!this.chains.some(c => c.act === b.dataset.act)) {
      if (b.disabled && there) throw new Error(`the button "${b.dataset.act}" stays switched off`);
      this.tapped = null;
    } else {
      if (!b.disabled) throw new Error(`the button "${b.dataset.act}" is at work and can be tapped`);
      x.work = [b.dataset.act, b.textContent ?? '', there ? 1 : 0];
    }
  }

  async load() {
    // Whoever asked GitHub is gone.
    this.chains = [];
    this.tapped = null;
    this.gone = new Set();
    // The toast of the page before is gone, and its Undo with it.
    this.undo = null;
    this.fingers.clear();
    this.plan = [];
    await this.step({ op: 'load' }, async () => { this.f = await this.w.load({ app: this.app }); });
    if (!this.exports.length && this.f) this.exports.push(this.store.exportData());
    if (!this.case.deviceName && this.f) this.case.deviceName = this.f.store.inside.guessDeviceName();
  }

  finish() {
    return { ...this.case, ...(this.cut ? { cut: this.cut } : {}), ops: this.ops };
  }

  // — what the app shows —

  playerEl() { return this.w.page.document.getElementById('player'); }
  viewEl() { return this.w.page.document.getElementById('view'); }

  /** The buttons the player is showing, read from the HTML the classic app drew. */
  playerButtons() {
    const el = this.playerEl();
    if (el.hidden !== false) return [];
    const out = [];
    for (const m of String(el.innerHTML).matchAll(/<button\b[^>]*\bdata-p="(\w+)"[^>]*>/g)) {
      if (m[0].includes('visibility:hidden')) continue;
      const mode = m[0].match(/data-mode="(\w+)"/)?.[1];
      out.push(mode ? { act: m[1], mode } : { act: m[1] });
    }
    return out;
  }

  /** What stands on the player's page, or null while the player is closed. */
  playerPage() {
    const el = this.playerEl();
    if (el.hidden !== false) return null;
    return readPlayer(String(el.innerHTML), this.w.page.inPlace);
  }

  /**
   * What stands on the Routine screen, or null while another screen shows.
   *
   * The classic app can draw another screen over it. The Undo of a delete draws History wherever
   * the app is by then. And a case calls two functions directly that draw their own screen: a
   * delete, which draws History, and a tick, which draws the grid. The Routine tab is still the
   * chosen one, and the routine draws over that screen again at its next drawing. For as long as
   * the other screen stands there this gives 'over', and nothing of the screen is compared.
   */
  routinePage() {
    if (this.inside.state.tab !== 'routine') return null;
    const html = String(this.viewEl().innerHTML);
    if (!/^\s*<div class="routine-wrap[ "]/.test(html)) {
      if (!/^\s*<div class="(history-wrap|settings-wrap|topbar)">/.test(html)) throw new Error(`under the Routine tab stands something that is not the routine, History or the grid: ${html.slice(0, 300)}`);
      return 'over';
    }
    return readRoutine(html, this.w.page.viewInPlace);
  }

  /**
   * What stands on the History screen, as the text of its list, or null
   * while another tab is the chosen one.
   *
   * One thing draws another screen over it: a tick on a tile, which the
   * cases also make as a call of the app's function, on whatever screen the
   * app is. It draws the grid. Until the History screen is drawn again this
   * gives 'over', and nothing of the screen is compared.
   */
  historyPage() {
    if (this.inside.state.tab !== 'history') return null;
    const html = String(this.viewEl().innerHTML);
    const inPlace = this.w.page.viewInPlace;
    // The page is the same one until it is drawn again, and most steps draw nothing.
    if (this.historyRead?.html === html && this.historyRead.inPlace === inPlace) return this.historyRead.list;
    const list = /^\s*<div class="topbar">/.test(html) ? 'over' : JSON.stringify(readHistory(html, inPlace));
    this.historyRead = { html, inPlace, list };
    return list;
  }

  /** The row of the History screen that lies aside or is being pulled, as the stand-in page has it (historyRows in classic.mjs), or null. */
  rowAside() {
    const rows = this.w.page.rows.aside();
    if (rows.length > 1) throw new Error(`more than one row of History lies aside: ${JSON.stringify(rows)}`);
    return rows[0] ?? null;
  }

  sheetEl() { return this.w.page.document.getElementById('sheet'); }

  /** What stands on the sheet of an exercise, as the text of its list, or null while there is none. It is drawn once, as it opens. */
  sheetPage() {
    const el = this.sheetEl();
    const html = String(el.innerHTML);
    if (el.hidden !== false) {
      if (html !== '' || this.inside.sheetFor) throw new Error(`the sheet is hidden and still holds ${html || JSON.stringify(this.inside.sheetFor)}`);
      return null;
    }
    if (this.sheetRead?.html !== html) this.sheetRead = { html, list: JSON.stringify(readSheet(html)) };
    return this.sheetRead.list;
  }

  /** What the bar at the foot of the screen holds. */
  barOnThePage() {
    return readBar(String(this.w.page.tabBar.innerHTML), this.w.page.bar, this.inside.state.tab);
  }

  /** What stands in the viewer, or null while it is hidden. */
  viewerPage() {
    const v = this.w.page.viewer;
    if (v.hidden) {
      if (v.html !== '') throw new Error(`the viewer is hidden and still holds ${v.html}`);
      return null;
    }
    return readViewer(v.html, v.figure, v.zoomed);
  }

  /**
   * What the viewer keeps between two events, js/app.js's `vw`: the scale and
   * the shift, where each finger is that it holds (in the order they came
   * down), the pinch and the drag that are going on, when the last tap was
   * and whether the fingers have moved since they came down. A number that
   * is none is written as its name.
   */
  viewerState() {
    const s = this.inside.vw;
    const n = x => (Number.isFinite(x) ? x : String(x));
    return [
      n(s.s), n(s.x), n(s.y),
      [...s.pts.values()].map(p => [p.x, p.y]),
      s.pinch && [n(s.pinch.d), n(s.pinch.s), s.pinch.m.x, s.pinch.m.y],
      s.drag && [s.drag.x, s.drag.y, n(s.drag.ox), n(s.drag.oy)],
      s.lastTap, s.moved ? 1 : 0,
    ];
  }

  /** The routine's buttons: on its own screen, and in the tab bar while a série is live. */
  routineButtons() {
    const read = html => [...String(html).matchAll(/<button\b[^>]*\bdata-r="(\w+)"(?:[^>]*\bdata-s="(\w+)")?[^>]*>/g)]
      .map(m => (m[2] ? { act: m[1], s: m[2] } : { act: m[1] }));
    const onScreen = this.inside.state.tab === 'routine' ? read(this.viewEl().innerHTML).map(b => ({ ...b, where: 'view' })) : [];
    const inBar = read(this.w.page.tabBar.innerHTML).map(b => ({ ...b, where: 'bar' }));
    return [...onScreen, ...inBar];
  }

  tabsShowing() {
    return /data-tab="/.test(String(this.w.page.tabBar.innerHTML));
  }

  playerSummary() {
    const p = this.inside.player;
    if (!p.open) return '-';
    const html = String(this.playerEl().innerHTML);
    const finished = html.includes('p-done-screen');
    const done = finished ? html.match(/(\d+)\/\d+ exercises logged today/)[1] : '';
    // A timer is started with what is stored for the exercise, as it is stored, and the classic app only
    // ever counts with it: what is written here is the number it stands for.
    const timer = p.timer ? `${String(Number(p.timer.remaining))}:${p.timer.running ? 1 : 0}` : '';
    return [p.idx, String(p.reps), p.editing ? 1 : 0, finished ? `fin${done}` : '', timer].join('|');
  }

  routineSummary() {
    const R = this.routine;
    const st = R.st;
    const live = st ? [R.active.id, st.i, st.phase === 'hold' ? 'hold' : 'rest', String(Number(st.remaining)), st.running ? 1 : 0].join('|') : '-';
    // What the overview is drawn from: saved position, finished at, holds done.
    const rows = R.SERIES.map(s => {
      const done = R.doneMap[s.id];
      const p = R.progress[s.id];
      return [p || null, done || null, Number(done ? s.slots.length : p ? p.i : 0)];
    });
    return `${live}|${this.text(JSON.stringify(rows))}`;
  }

  /**
   * Where the app is: the tab, the category and sub-group, how far the page
   * is scrolled, every view that is remembered somewhere other than its top,
   * and every category that is remembered on one of its sub-groups.
   */
  screenSummary() {
    const i = this.inside;
    const inOrder = o => Object.entries(o).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    const scrolled = inOrder(i.scrollMem).filter(([, y]) => y).map(([view, y]) => `${view}=${y}`).join(',');
    const groups = inOrder(i.groupMem).filter(([, group]) => group !== 'all').map(([cat, group]) => `${cat}=${group}`).join(',');
    return `${i.state.tab}|${i.state.cat}|${i.state.group}|${this.w.scrollY}|${this.text(scrolled)}|${groups}`;
  }

  /** The grid is on the screen: the Exercises tab is chosen and the classic app has drawn it. */
  gridShowing() {
    return this.inside.state.tab === 'exercises' && this.gridOnPage();
  }

  /** The grid is on the page, under whichever tab. */
  gridOnPage() {
    return /class="grid"/.test(String(this.viewEl().innerHTML));
  }
}

// ————— steps on the data functions (both families) —————

function existing(rec, k) {
  return list(rec.stored(k)).filter(e => e && typeof e === 'object');
}

/** What the classic app says of a file that it does not take, or not all of it. Of one that is no JSON it says what the browser found wrong. */
export const NOT_TAKEN = ['Not an Exercises backup file', 'This backup file is damaged', 'No room left on this device'];

/**
 * What a file holds that somebody picks for "Import": a backup of a device
 * that shares its data with this one, or of one that never did, whole or in
 * part, this device's own from earlier or from now, a damaged one, or
 * something that is no backup.
 */
function someFile(rec, r, env) {
  const own = rec.store.exportData();
  const earlier = r.pick(rec.exports);
  rec.exports.push(own);
  const kind = r.weighted([[36, 'sibling'], [18, 'stranger'], [8, 'partial'], [11, 'earlier'], [4, 'own'], [12, 'damaged'], [6, 'syntax'], [5, 'foreign']]);
  if (kind === 'own') return own;
  if (kind === 'earlier') return earlier;
  if (kind === 'syntax') return r.pick(['', '{', 'not a backup', '{"app":"exercises",}', '\u0000']);
  if (kind === 'foreign') return r.pick(['null', '5', '[]', '{}', '{"app":"other"}', '"exercises"', 'false', '{"app":null}']);
  const now = rec.w.now;
  const other = initialState(r, { ...env, now: now - r.int(40 * DAY) });
  let data = { app: 'exercises', exported: new Date(now).toISOString() };
  for (const k of ['v', 'prefs', 'log', 'routine', 'settings', 'deleted', 'wlog']) {
    let v = null;
    try { v = JSON.parse(other[`exercises.${k}`] ?? 'null'); } catch { /* stays null */ }
    if (kind === 'partial' && r.chance(0.4)) continue;
    data[k] = v;
  }
  if (kind === 'sibling' || (kind === 'damaged' && r.chance(0.5))) Object.assign(data, siblingOf(r, { ...env, now }, sharedOf(k => rec.stored(k))));
  if (r.chance(0.1)) data.device = { id: 'not-taken-over', name: 'Other phone' };
  let endless = false;
  if (kind === 'damaged') ({ data, endless } = damaged(r, { ...env, now }, data));
  const text = r.chance(0.5) ? JSON.stringify(data, null, 2) : JSON.stringify(data);
  // A number that no JavaScript number can hold is read as one without an end.
  return endless ? text.replace('"endless"', '1e999') : text;
}

/** A backup with one thing in it that the app never writes there. */
function damaged(r, env, data) {
  const out = { ...data };
  const part = r.weighted([[5, 'log'], [4, 'wlog'], [2, 'deleted'], [3, 'prefs'], [1, 'routine'], [1, 'settings']]);
  const noList = [{}, 'none', 5, true, false, 0, '', { length: 1 }];
  const noObject = [[], 'none', 5, true, false, 0, ''];
  // In among sound ones, wherever that is.
  const within = (all, one) => { const at = r.int(all.length + 1); return [...all.slice(0, at), one, ...all.slice(at)]; };
  let endless = false;
  if (part === 'log' || part === 'wlog') {
    if (r.chance(0.2)) out[part] = r.pick(noList);
    else {
      const [good] = part === 'log' ? someLog(r, env, 1) : [{ t: env.now, d: dayOf(env, env.now), ex: r.pick(env.favorites), from: 10, to: 12 }];
      const wrong = r.weighted([
        [2, () => r.pick([null, 5, 'x', [], [good], true])],
        [4, () => ({ ...good, t: r.pick([String(good.t), null, 'endless', true, [good.t], undefined]) })],
        [4, () => ({ ...good, d: r.pick([null, '', good.d.slice(0, 9), `${good.d} `, `${good.d}T10:00`, good.d.replaceAll('-', '/'), good.d.replace('2', '２'), Number(good.d.replaceAll('-', '')), [good.d], undefined]) })],
        [2, () => ({ ...good, ex: r.pick([null, 5, true, ['x'], undefined]) })],
      ])();
      endless = wrong?.t === 'endless';
      out[part] = within(list(out[part]), wrong);
    }
  } else if (part === 'deleted') {
    out.deleted = r.chance(0.4) ? r.pick(noList) : within(list(out.deleted), r.pick([null, 5, ['a|b|'], {}, true]));
  } else if (part === 'prefs') {
    out.prefs = r.chance(0.4) ? r.pick(noObject) : { ...(out.prefs ?? {}), [someId(r, env)]: r.pick([null, 5, 'x', [], true]) };
  } else {
    out[part] = r.pick(noObject);
  }
  return { data: out, endless };
}

/** A sync that the step asks for itself, with a file that is made up on the spot. */
const A_SYNC = [10, async (rec, r, env) => {
  // A sync needs the connection's settings. Without them the classic app does nothing.
  const connected = () => { const cfg = rec.stored('sync'); return !!cfg && typeof cfg === 'object' && !Array.isArray(cfg); };
  if (!connected()) {
    const v = someSync(r, env);
    await rec.step({ op: 'set', key: 'sync', v }, () => { rec.store.set('sync', v); });
    if (!connected()) return;      // storage is full: the settings could not be kept, so there is no sync
  }
  const fail = r.chance(0.08);
  const op = { op: 'sync', remote: null, fail };
  await rec.step(op, async () => {
    // The shared file is made up at the moment the sync runs, so that what it says about time is exact.
    const remote = remoteText(r, { ...env, now: rec.w.now }, rec.w.storage.map);
    op.remote = remote;
    rec.w.gist = remote;
    rec.w.pushFails = fail;
    rec.w.pushed = [];
    let result;
    try {
      result = await rec.sync.syncNow();
      result = result ? String(result.pulled) : 'none';
    } catch (e) {
      // GitHub refused the write. What the app tried to send is still checked.
      if (!/^GitHub error/.test(e.message)) throw e;
      result = 'fail';
    } finally {
      rec.w.pushFails = false;
    }
    const pushed = rec.w.pushed.length ? rec.w.pushed[0] : null;
    return `${result}|${pushed === null ? '' : rec.verbose ? pushed : hash(pushed)}`;
  });
}];
/** Storage has room for less, or for more. */
const LESS_ROOM = [1.5, async (rec, r) => {
  // Storage fills up, or frees again.
  let size = 0;
  for (const [k, v] of rec.w.storage.map) size += k.length + v.length;
  const quota = r.weighted([[5, size + r.between(0, 200)], [2, size + r.between(200, 5000)], [2, Math.max(0, size - r.between(1, 50))], [3, null]]);
  await rec.step({ op: 'quota', quota }, () => { rec.w.storage.quota = quota; });
}];
/** Everything is deleted. */
const ALL_GONE = [0.7, async rec => {
  await rec.step({ op: 'resetAll' }, () => { rec.store.resetAll(); });
}];

/**
 * A sync has taken along that one of these sets was deleted. An Undo that
 * comes after it does not hold in the classic app: the next sync takes the
 * set away again. In v2 it comes back as a new one (Store.restoreEntries), so
 * no case goes that way, and GistSyncTest and WeeksTest hold what v2 does.
 */
const isOut = (rec, entries) => entries.some(e => rec.gone.has(logKey(e)));

const DATA_STEPS = [
  [18, async (rec, r, env) => {
    const entry = r.chance(0.97) ? someSet(r, env) : { ...someSet(r, env), t: 5, d: 'x' };
    const n = r.weighted([[10, 1], [8, r.between(2, 5)], [1, r.pick([0, 2.5, 12, -1])]]);
    await rec.step({ op: 'logSets', entry, n }, () => { rec.store.logSets(rec.w.value(JSON.stringify(entry)), n); });
  }],
  [8, async (rec, r, env) => {
    const log = existing(rec, 'log');
    const e = log.length && r.chance(0.85) ? r.pick(log) : { d: dayOf(env, rec.w.now), ex: someId(r, env) };
    const pred = r.chance(0.4) ? { d: e.d } : { d: e.d, ex: e.ex };
    const done = await rec.step({ op: 'deleteEntries', ...pred }, () => {
      const removed = rec.store.deleteEntries('ex' in pred ? x => x.d === pred.d && x.ex === pred.ex : x => x.d === pred.d);
      rec.last = removed;
      return rec.text(JSON.stringify(removed));
    });
    if (done) rec.results.set(done.index, { kind: 'entries', value: rec.last });
  }],
  [4, async (rec, r, env) => {
    const kept = [...rec.results].filter(([, v]) => v.kind === 'entries');
    if (kept.length && r.chance(0.7)) {
      const [from, v] = r.pick(kept);
      if (isOut(rec, v.value)) return;
      await rec.step({ op: 'restoreEntries', from }, () => { rec.store.restoreEntries(v.value); });
    } else if (r.chance(0.5)) {
      const entries = someLog(r, env, r.between(1, 3), rec.w.now);
      if (isOut(rec, entries)) return;
      await rec.step({ op: 'restoreEntries', list: entries }, () => { rec.store.restoreEntries(rec.w.value(JSON.stringify(entries))); });
    } else {
      const none = r.pick(['null', 'empty']);
      await rec.step({ op: 'restoreEntries', none }, () => { rec.store.restoreEntries(none === 'null' ? null : []); });
    }
  }],
  [3, async (rec, r, env) => {
    const ex = someId(r, env);
    await rec.step({ op: 'todayFor', ex }, () => rec.text(JSON.stringify(rec.store.todayFor(ex))));
  }],
  [3, async (rec, r) => {
    const what = r.pick(['log', 'wlog', 'liveWlog']);
    await rec.step({ op: 'read', what }, () => {
      const v = what === 'log' ? rec.store.getLog() : what === 'wlog' ? rec.store.getWeightLog() : rec.store.liveWeightLog();
      return rec.text(JSON.stringify(v));
    });
  }],
  [8, async (rec, r, env) => {
    const ex = r.chance(0.8) ? r.pick(env.favorites) : someId(r, env);
    const from = r.weighted([[12, 0.5 * r.between(0, 200)], [1, null], [1, undefined], [1, '40']]);
    const to = r.weighted([[10, 0.5 * r.between(0, 200)], [3, from], [1, null], [1, undefined]]);
    const op = { op: 'logWeightChange', ex };
    if (from !== undefined) op.a = from;
    if (to !== undefined) op.b = to;
    await rec.step(op, () => { rec.store.logWeightChange(ex, from, to); });
  }],
  [4, async (rec, r, env) => {
    const wlog = existing(rec, 'wlog');
    const e = wlog.length && r.chance(0.85) ? r.pick(wlog) : { d: dayOf(env, rec.w.now), ex: someId(r, env) };
    const done = await rec.step({ op: 'deleteWeightChanges', d: e.d, ex: e.ex }, () => {
      const removed = rec.store.deleteWeightChanges(x => x.d === e.d && x.ex === e.ex);
      rec.last = removed;
      return rec.text(JSON.stringify(removed));
    });
    if (done) rec.results.set(done.index, { kind: 'weights', value: rec.last });
  }],
  [1, async rec => {
    await rec.step({ op: 'clearWeightChanges' }, () => String(rec.store.clearWeightChanges()));
  }],
  [2, async (rec, r, env) => {
    const kept = [...rec.results].filter(([, v]) => v.kind === 'weights');
    if (kept.length && r.chance(0.75)) {
      const [from, v] = r.pick(kept);
      await rec.step({ op: 'restoreWeightChanges', from }, () => { rec.store.restoreWeightChanges(v.value); });
    } else if (r.chance(0.6)) {
      const entries = someWeightLog(r, env, r.between(1, 3));
      await rec.step({ op: 'restoreWeightChanges', list: entries }, () => { rec.store.restoreWeightChanges(rec.w.value(JSON.stringify(entries))); });
    } else {
      await rec.step({ op: 'restoreWeightChanges', none: 'null' }, () => { rec.store.restoreWeightChanges(null); });
    }
  }],
  [3, async (rec, r, env) => {
    const ex = someId(r, env);
    await rec.step({ op: 'getPref', ex }, () => rec.text(JSON.stringify(rec.store.getPref(ex))));
  }],
  [10, async (rec, r, env) => {
    const ex = someId(r, env);
    const patch = r.chance(0.9) ? somePref(r, env) : { note: r.pick(ODD_TEXT), _ts: 1 };
    delete patch._ts;
    await rec.step({ op: 'setPref', ex, patch }, () => { rec.store.setPref(ex, rec.w.value(JSON.stringify(patch))); });
  }],
  [2, async rec => {
    await rec.step({ op: 'device' }, () => JSON.stringify(rec.store.device()));
  }],
  [3, async rec => {
    await rec.step({ op: 'export' }, () => rec.text(rec.store.exportData()));
  }],
  [3, async (rec, r, env) => {
    const text = someFile(rec, r, env);
    await rec.step({ op: 'import', text }, () => String(rec.store.importData(text)));
  }],
  ALL_GONE,
  A_SYNC,
  [2, async rec => {
    await rec.step({ op: 'devices' }, () => rec.text(JSON.stringify(rec.sync.devices())));
  }],
  [1.5, async (rec, r) => {
    const key = r.pick(['settings', 'custom', 'v', 'missing', 'log', 'device']);
    await rec.step({ op: 'get', key }, () => rec.text(JSON.stringify(rec.store.get(key))));
  }],
  [1.5, async (rec, r) => {
    const [key, v] = r.chance(0.5) ? ['settings', { theme: r.pick(['dark', 'light', 'auto']) }] : ['custom', anyJson(r)];
    await rec.step({ op: 'set', key, v }, () => { rec.store.set(key, rec.w.value(JSON.stringify(v))); });
  }],
  [0.6, async (rec, r) => {
    const key = r.pick(['custom', 'settings', 'wdeleted', 'missing']);
    await rec.step({ op: 'remove', key }, () => { rec.store.remove(key); });
  }],
  LESS_ROOM,
  [2.5, async (rec, r, env) => {
    // Another tab, or the classic app beside v2, writes while this page is open.
    const k = r.pick(['log', 'log', 'prefs', 'wlog', 'deleted', 'v', 'routine']);
    let text = rec.w.storage.map.get(`exercises.${k}`) ?? null;
    const choice = r.int(4);
    if (choice === 0) text = null;
    else if (choice === 1) text = r.pick(NOT_JSON);
    else if (k === 'log') text = JSON.stringify([...existing(rec, 'log'), ...someLog(r, env, r.between(1, 3), rec.w.now)]);
    else if (k === 'prefs') text = JSON.stringify({ ...(rec.stored('prefs') ?? {}), ...somePrefs(r, env, 2) });
    else if (k === 'wlog') text = JSON.stringify(someWeightLog(r, env, r.between(0, 4)));
    else if (k === 'deleted') text = JSON.stringify(someDeleted(r, env, existing(rec, 'log')));
    else if (k === 'routine') text = JSON.stringify(someRoutine(r, env));
    else text = '1';
    await rec.step({ op: 'outside', key: `exercises.${k}`, text }, () => {
      if (text === null) rec.w.storage.map.delete(`exercises.${k}`);
      else rec.w.storage.map.set(`exercises.${k}`, text);
    });
  }],
  [0.5, async (rec, r) => {
    const [zone, offset] = r.pick(ZONES);
    await rec.step({ op: 'zone', zone, offset }, () => { rec.w.setZone(zone); rec.env.offset = offset; rec.env.turning = false; });
  }],
  [0.6, async (rec, r) => {
    const [ua, touch] = r.pick(AGENTS);
    await rec.step({ op: 'guessName', ua, touch }, () => {
      const nav = rec.w.navigator;
      const [oldUa, oldTouch] = [nav.userAgent, nav.maxTouchPoints];
      nav.userAgent = ua; nav.maxTouchPoints = touch;
      try { return rec.f.store.inside.guessDeviceName(); } finally { nav.userAgent = oldUa; nav.maxTouchPoints = oldTouch; }
    });
  }],
];

// ————— family S: the data functions alone —————

async function storeCase(classic, r, env, id, options) {
  env.bigLogs = true;
  const rec = new Recording(classic, r, env, id, { app: false, ...options });
  await rec.load();
  await storeSteps(rec, r, env, r.between(4, 40));
  return rec.finish();
}

async function storeSteps(rec, r, env, steps) {
  for (let n = 0; n < steps && !rec.cut; n++) {
    // Time goes by between steps: nothing, a moment, a minute, hours, days.
    rec.w.now += r.weighted([[4, 0], [3, r.between(1, 5)], [3, r.between(250, 90000)], [2, r.between(1, 6) * 3600000], [1, r.between(1, 9) * DAY]]);
    if (r.chance(0.03)) await rec.load();
    else await r.weighted(DATA_STEPS)(rec, r, env);
  }
}

// ————— family A: the whole app —————

const PLAYER_ACTS = ['close', 'prev', 'plus', 'minus', 'pausetime', 'edit', 'wminus', 'wplus', 'sminus', 'splus', 'tminus', 'tplus', 'done'];
const PLAYER_WEIGHTS = { done: 22, plus: 6, minus: 5, edit: 10, mode: 8, pausetime: 8, wplus: 6, wminus: 5, splus: 4, sminus: 3, tplus: 4, tminus: 3, prev: 5, close: 5 };

/** What a click on one of the player's buttons lands on. The weight between its two buttons is asked for by name as well. */
function playerHit(b) {
  const hits = { '[data-p]': { dataset: { p: b.act, mode: b.mode } } };
  if (b.act === 'wtype') hits['[data-p="wtype"]'] = {};
  return hits;
}

async function press(rec, b) {
  const el = rec.playerEl();
  const op = { op: 'p', act: b.act };
  if (b.mode) op.mode = b.mode;
  await rec.step(op, () => {
    // A moment may have passed since the button was picked, and a countdown that ran out in it
    // has put another screen up. A tap lands only on a button that is there.
    if (!rec.playerButtons().some(x => x.act === b.act && x.mode === b.mode)) { op.absent = true; return; }
    rec.w.page.fire(el, 'click', click(el, playerHit(b)));
  });
}

/**
 * A long press on the weight, answered with `input`: a text, null where the question is waved away, or AS_IT_STANDS
 * for OK with nothing typed. The step holds the answer as the text it was, and answers what was asked.
 */
async function typeWeight(rec, input) {
  const op = { op: 'type', input: input === AS_IT_STANDS ? null : input };
  await rec.step(op, async () => {
    const el = rec.playerEl();
    rec.w.promptAnswer = input;
    rec.w.asked = null;
    rec.w.page.fire(el, 'pointerdown', { type: 'pointerdown', target: { closest: sel => (sel === '[data-p="wtype"]' ? {} : null) } });
    await rec.w.advance(500);
    if (input === AS_IT_STANDS && rec.w.asked) op.input = rec.w.asked[1];
    // The finger lifts, and the click that follows a long press is kept from the button by the app itself.
    rec.w.page.fire(el, 'pointerup', { type: 'pointerup' });
    rec.w.page.fire(el, 'click', click(el, playerHit({ act: 'wtype' })));
    return JSON.stringify(rec.w.asked);
  });
}

/**
 * What the browser's question is answered with. v2 asks with a keypad of its own, and the replay types every answer
 * on it that its keys can make: a number, with a point or a comma, with zeros in front and with nothing behind the
 * point. The rest takes a keyboard, and the classic app reads a number out of some of that as well, a comma in it
 * as a point: the keypad writes a point for either, so that reading is held by these alone. One answer is
 * left out, a point with nothing around it: the keypad shows "0." for it, which is a weight of nothing, and the
 * classic app takes "." for no number.
 */
const someTypedWeight = r => r.weighted([[7, String(0.5 * r.between(0, 300))], [3, `${r.between(1, 150)},${r.pick([0, 5, 25, 75])}`],
  [3, r.pick(['007', '0', '00', '00.5', '5.', ',5', '.5', '0.', '0,', '999.99', '12.34', '0.24', '0.25',
    '1234', '12.345', '1000', 'abc', ' 72.5kg', ' 72,5', '72,5kg', '1e3', '-4', '0x10', '1,5,7', 'Infinity'])],
  [1.5, null], [1.5, AS_IT_STANDS], [1, '']]);

async function playerStep(rec, r, env) {
  if (r.chance(0.04)) {
    // Another device's choice arrives by sync, or another tab makes one: what is stored for the
    // exercise on screen changes, and the screen stays as it was drawn.
    const ex = rec.inside.player.list[rec.inside.player.idx];
    const patch = r.chance(0.7) ? { mode: r.pick(['reps', 'time']) } : somePref(r, env);
    delete patch._ts;
    return rec.step({ op: 'setPref', ex, patch }, () => { rec.store.setPref(ex, rec.w.value(JSON.stringify(patch))); });
  }
  const buttons = rec.playerButtons().filter(b => b.act !== 'zoom');
  const roll = r.float();
  if (roll < 0.06) {
    // A button that is not there. Nothing may happen.
    const absent = PLAYER_ACTS.filter(a => !buttons.some(b => b.act === a));
    if (absent.length) return rec.step({ op: 'p', act: r.pick(absent), absent: true }, () => {});
  }
  if (roll < 0.22) return passTime(rec, r);
  const typing = buttons.find(b => b.act === 'wtype');
  if (typing && r.chance(0.12)) return typeWeight(rec, someTypedWeight(r));
  const usable = buttons.filter(b => b.act !== 'wtype');
  if (!usable.length) return passTime(rec, r);
  return press(rec, r.weighted(usable.map(b => [PLAYER_WEIGHTS[b.act] ?? 1, b])));
}

async function passTime(rec, r) {
  const R = rec.routine;
  const live = R.st?.running || rec.inside.player.timer?.running;
  const kind = r.weighted([[10, 'short'], [live ? 6 : 1, 'sleep'], [live ? 1 : 0.2, 'long']]);
  if (kind === 'sleep') {
    const ms = r.weighted([[4, r.between(5000, 40000)], [4, r.between(40000, 130000)], [1, r.between(1, 30) * 3600000]]);
    return rec.step({ op: 'sleep', ms }, () => rec.w.sleep(ms));
  }
  const ms = kind === 'long' ? r.between(15000, 62000) : r.weighted([[5, r.between(1, 900)], [5, r.between(900, 5000)]]);
  return rec.step({ op: 'advance', ms }, () => rec.w.advance(ms));
}

async function routineStep(rec, r, env) {
  const R = rec.routine;
  const buttons = rec.routineButtons();
  const roll = r.float();
  if (R.st && roll < 0.45) return passTime(rec, r);
  if (R.st && roll < 0.53) {
    const state = rec.w.page.visibility === 'visible' ? 'hidden' : 'visible';
    return rec.step({ op: 'vis', state }, () => rec.w.visibility(state));
  }
  // Mostly a button that is showing. Otherwise the same function the buttons call, called directly.
  if (buttons.length && r.chance(0.85)) {
    const weights = { start: 5, resume: 9, overview: 1, playpause: 8, skip: 6, back: 3, exit: 2 };
    const b = r.weighted(buttons.map(x => [weights[x.act] ?? 1, x]));
    const op = { op: 'r', act: b.act };
    if (b.s) op.s = b.s;
    if (rec.verbose) op.via = b.where;
    return rec.step(op, () => {
      const hit = { 'button[data-r]': { dataset: { r: b.act, s: b.s } } };
      if (b.where === 'view') rec.viewEl().onclick(click(rec.viewEl(), hit));
      else rec.w.page.fire(rec.w.page.tabBar, 'click', click(rec.w.page.tabBar, hit));
    });
  }
  const act = r.weighted([[4, 'start'], [6, 'resume'], [3, 'playpause'], [3, 'skip'], [2, 'back'], [2, 'exit']]);
  const op = { op: 'r', act };
  if (act === 'start' || act === 'resume') op.s = r.chance(0.95) ? r.pick(env.series).id : 'nope';
  return rec.step(op, () => { rec.f.routine.exports.routineControl(act, op.s); });
}

async function appCase(classic, r, env, id, options) {
  const rec = new Recording(classic, r, env, id, { app: true, ...options });
  await rec.load();
  await appSteps(rec, r, env, r.between(6, 45));
  return rec.finish();
}

// With `grid`, the visit is mostly about the Exercises screen. Without it, no step here touches that screen's
// filters, and what is drawn from the random numbers is what it was before the screen had cases of its own.
async function appSteps(rec, r, env, steps, grid = false) {
  // What this visit is mostly about.
  const bent = grid ? 'grid' : r.weighted([[4, 'player'], [4, 'routine'], [2, 'mixed']]);
  for (let n = 0; n < steps && !rec.cut; n++) {
    const playerOpen = rec.inside.player.open;
    const live = !!rec.routine.st;
    const roll = r.float();

    // A page that is opened again has forgotten its filters, so the cases of the Exercises screen do that less often.
    if (roll < (grid ? 0.012 : 0.03)) {
      // The page goes away and comes back: a reload, or the app reopened.
      if (r.chance(0.8)) await rec.step({ op: 'pagehide' }, () => rec.w.pagehide());
      if (r.chance(0.3)) {
        const ms = 3600000 * r.between(1, 30);
        await rec.step({ op: 'sleep', ms }, () => rec.w.sleep(ms));
      }
      await rec.load();
      continue;
    }
    // The cases of the Exercises screen do not stay in the player or in a série for long: they end it and go on with the grid.
    if (grid && playerOpen && r.chance(0.3)) { await press(rec, { act: 'close' }); continue; }
    if (grid && live && !playerOpen && r.chance(0.3)) {
      await rec.step({ op: 'r', act: 'exit' }, () => { rec.f.routine.exports.routineControl('exit'); });
      continue;
    }
    if (playerOpen && roll < (live ? 0.6 : 0.9)) { await playerStep(rec, r, env); continue; }
    if (live && roll < 0.9) { await routineStep(rec, r, env); continue; }

    const next = r.weighted(grid ? [
      [36, 'grid'], [2, 'open'], [1, 'quick'], [1, 'rules'], [1.5, 'setWeight'], [1, 'setTime'],
      [0.7, 'routine'], [1.5, 'tab'], [1.5, 'del'], [1.5, 'undo'], [1.5, 'time'], [3, 'data'],
    ] : [
      [bent === 'routine' ? 1 : 6, 'open'], [bent === 'routine' ? 1 : 4, 'quick'], [2, 'rules'], [1.5, 'setWeight'], [1, 'setTime'],
      [bent === 'player' ? 1 : 7, 'routine'], [1.5, 'tab'], [2, 'del'], [1.5, 'undo'], [2, 'time'], [3, 'data'],
    ]);
    if (next === 'grid') {
      await gridStep(rec, r, env);
    } else if (next === 'open') {
      const length = r.weighted([[3, 1], [5, r.between(2, 4)], [2, r.between(5, 12)]]);
      const ids = r.chance(0.5) ? r.shuffle(env.favorites).slice(0, Math.min(length, 6)) : Array.from({ length }, () => r.pick(env.ids));
      const idx = r.chance(0.7) ? 0 : r.int(ids.length);
      await rec.step({ op: 'open', list: ids, idx }, () => { rec.inside.openPlayer(ids, idx); });
    } else if (next === 'quick') {
      const ex = r.chance(0.7) ? r.pick(env.favorites) : r.pick(env.ids);
      await rec.step({ op: 'quickLog', ex }, () => { rec.inside.quickLog(env.byId[ex]); });
    } else if (next === 'rules') {
      await look(rec, env, r.chance(0.6) ? r.pick(env.favorites) : r.pick(env.ids));
    } else if (next === 'setWeight') {
      const ex = r.chance(0.85) ? r.pick(env.gym) : r.pick(env.ids);
      const w = r.weighted([[8, 0.5 * r.between(0, 300)], [3, r.between(0, 2000) / 7], [1, r.pick([-3, 1200, 0.25, 0.75, 72.25])], [1, r.pick(['abc', '12', null])]]);
      await rec.step({ op: 'setWeight', ex, w }, () => { rec.inside.setWeight(env.byId[ex], w); });
      // Often the next thing is the same exercise again: what it now prescribes, or a tick on it.
      if (r.chance(0.4)) await look(rec, env, ex);
      else if (r.chance(0.2)) await rec.step({ op: 'quickLog', ex }, () => { rec.inside.quickLog(env.byId[ex]); });
    } else if (next === 'setTime') {
      const ex = r.pick(env.ids);
      const t = r.weighted([[8, 15 * r.between(0, 45)], [3, r.between(0, 700)], [1, r.pick([7.5, 22.5, -10, 1e4])], [1, r.pick(['abc', '45', null])]]);
      await rec.step({ op: 'setTime', ex, t }, () => { rec.inside.setTime(env.byId[ex], t); });
      if (r.chance(0.4)) await look(rec, env, ex);
    } else if (next === 'routine') {
      // Mostly go to the routine's own screen first, as a person would.
      if (rec.inside.state.tab !== 'routine' && rec.tabsShowing() && r.chance(0.75)) await tab(rec, 'routine');
      await routineStep(rec, r, env);
    } else if (next === 'tab') {
      if (rec.tabsShowing()) await tab(rec, r.pick(['exercises', 'routine', 'history']));
    } else if (next === 'del') {
      // In the app a delete is a swipe on the History screen. The cases of the Exercises screen go there for it.
      if (grid && rec.inside.state.tab !== 'history') {
        if (!rec.tabsShowing()) continue;
        await tab(rec, 'history');
      }
      const kind = r.pick(['day', 'ex', 'ex', 'wc']);
      const from = kind === 'wc' ? existing(rec, 'wlog') : existing(rec, 'log');
      const e = from.length && r.chance(0.9) ? r.pick(from) : { d: dayOf(env, rec.w.now), ex: r.pick(env.favorites) };
      // The target is "kind:day:exercise", so an id with a colon cannot be named. Neither can a day that is not text.
      if (typeof e.d !== 'string' || typeof e.ex !== 'string' || e.d.includes(':') || e.ex.includes(':')) continue;
      const target = kind === 'day' ? `day:${e.d}` : `${kind}:${e.d}:${e.ex}`;
      rec.w.page.lastUndo = null;
      const done = await rec.step({ op: 'del', target }, () => { rec.inside.deleteTarget(target); });
      // A delete that removed something shows a toast with Undo. Only the newest toast can be pressed.
      if (done) rec.undo = rec.w.page.lastUndo ? { from: done.index, run: rec.w.page.lastUndo } : null;
    } else if (next === 'undo') {
      if (!rec.undo) continue;
      const { from, run } = rec.undo;
      rec.undo = null;
      await rec.step({ op: 'undo', from }, () => { run(); });
    } else if (next === 'time') {
      await passTime(rec, r);
    } else {
      await r.weighted(DATA_STEPS)(rec, r, env);
    }
  }
}

/** What an exercise prescribes right now. */
async function look(rec, env, ex) {
  await rec.step({ op: 'rules', ex }, () => {
    const e = env.byId[ex];
    const i = rec.inside;
    return rec.text(JSON.stringify({ mode: i.modeFor(e), sets: i.setsFor(e), weight: i.weightFor(e), time: i.timeFor(e), has: i.hasWeight(e), done: i.doneToday(ex) }));
  });
}

async function tab(rec, name) {
  const bar = rec.w.page.tabBar;
  await rec.step({ op: 'tab', name }, () => { rec.w.page.fire(bar, 'click', click(bar, { 'button[data-tab]': { dataset: { tab: name } } })); });
}

// ————— family G: the Exercises screen —————

// Settings as only a backup file or another build could have left them. The theme button has to cope with each.
const ODD_SETTINGS = [
  { theme: 'weird' }, { theme: '' }, { theme: 0 }, { theme: null }, { theme: 5 }, { theme: true }, { theme: ['dark'] },
  { theme: ['light', 'dark'] }, { theme: { a: 1 } }, {}, { other: 1 }, { other: { x: [1] }, theme: 'dark', z: 'last' },
  { 2: 'two', theme: 'light', 1: 'one' },
];

// What an exercise can have stored that the classic app itself never writes: text in place of a
// number, written another way than the number writes itself ("3.0", "07.5"), and values that are
// neither. A tile that writes "what is stored" is told apart by these from one that writes "the
// number that is stored". The counts stay small: the classic app logs as many sets as it is told.
const ODD_TILE_PREFS = {
  sets: ['3.0', ' 2', '1e1', '02', 'two', '', true, [3], 2.5, 0, 1],
  weight: ['07.5', '0', '0.0', ' ', 'heavy', '', true, false, [40], 0, 62.25],
  reps: ['012', '0', ' ', 'many', '', true, [8], 0, 7.5],
  time: ['090', '1e2', ' 45', 'long', '', true, [45], 0, -5, 59.5, 3599.5, 3600],
  mode: ['time', 'reps', 'weird', '', 'Time', ['time'], true, 1],
};

const CHIP = /<button class="chip (on)?" data-(cat|group)="([^"]*)">([^<]*)<\/button>/g;
const CELL = new RegExp(
  '<div class="group-head">([^<]*)</div>' +
  '|<div class="gcard" data-ex="([^"]*)"[^>]*>\\s*<div class="g-img">\\s*<img [^>]*>\\s*' +
  '<button class="qlog (logged)?" data-q="([^"]*)" aria-label="([^"]*)">[\\s\\S]*?</button>\\s*</div>\\s*' +
  '<span class="g-name">([^<]*)</span>\\s*<span class="g-meta">(?:<span class="kg">([^<]*)</span>)?\\s*<span>([^<]*)</span></span>\\s*</div>',
  'g');

/** The chips of one filter bar as the classic app's HTML has them: [id, label, 1 if it is the chosen one]. */
export function readChips(html, kind) {
  const chips = [];
  const rest = html.replace(CHIP, (all, on, k, id, label) => {
    if (k !== kind) throw new Error(`a chip of the wrong bar: ${all}`);
    chips.push([id, label, on ? 1 : 0]);
    return '';
  });
  if (rest.trim()) throw new Error(`a filter bar holds something this does not read: ${rest.slice(0, 200)}`);
  return chips;
}

/**
 * The grid as the classic app's HTML has it, cell by cell: the name of a
 * sub-group, or a tile as [id, 1 if ticked, its weight or null, the rest of
 * its line, its name].
 */
export function readCells(html) {
  const cells = [];
  const rest = html.replace(CELL, (all, head, ex, logged, q, label, name, kg, line) => {
    if (head !== undefined) {
      cells.push(head);
    } else {
      // The tick carries the same exercise as its tile, and says what a tap on it will do.
      if (q !== ex || (label === 'Undo today’s set') !== !!logged) throw new Error(`a tile that does not hang together: ${all}`);
      cells.push([ex, logged ? 1 : 0, kg ?? null, line, name]);
    }
    return '';
  });
  if (rest.trim()) throw new Error(`the grid holds something this does not read: ${rest.slice(0, 200)}`);
  return cells;
}

// ————— the player's page —————

// A drawing on a button. What it shows is not read.
const DRAWING = '<svg [^>]*>(?:<path [^>]*/>)+</svg>';

// The page of one exercise, as renderPlayer of js/app.js writes it. Every tag of it is here, so
// that a page with anything else on it is not read at all.
const PLAYER_PAGE = new RegExp('^\\s*' + [
  '<div class="p-card">',
  '<div class="p-top">',
  `<button class="iconbtn" data-p="close" aria-label="(?<close>[^"]*)">\\s*${DRAWING}\\s*</button>`,
  '<span class="p-count">(?<count>[^<]*)</span>',
  `<button class="iconbtn" data-p="prev" aria-label="(?<prev>[^"]*)" (?<prevHidden>style="visibility:hidden")?>\\s*${DRAWING}\\s*</button>`,
  '</div>',
  '<div class="p-segments (?<many>many)?">(?<lit>(?:<i class="done"></i>)*)(?<unlit>(?:<i class=""></i>)*)</div>',
  '<div class="p-body (?<slide>slide)?">',
  '<button class="p-img" data-p="zoom" aria-label="(?<zoom>[^"]*)"><img src="(?<img>[^"]*)" alt=""></button>',
  '<div class="p-name">(?<name>[^<]*)</div>',
  '(?:<div class="p-pt">(?<pt>[^<]*)</div>)?',
  '(?:<p class="p-cue">(?<cue>[^<]*)</p>)?',
  '<div class="p-badges">',
  // The weight: between its two buttons, or as a badge, or not at all.
  '(?:<div class="wedit">\\s*' +
    '<button class="wbtn" data-p="wminus" aria-label="(?<wminus>[^"]*)">[^<]*</button>\\s*' +
    '<button class="wval" data-p="wtype" aria-label="(?<wtype>[^"]*)"><b id="pWeight">(?<weightEdited>[^<]*)</b>(?<weightEditedUnit>[^<]*)</button>\\s*' +
    '<button class="wbtn" data-p="wplus" aria-label="(?<wplus>[^"]*)">[^<]*</button>\\s*' +
    '</div>|<span class="kg"><b id="pWeight">(?<weightShown>[^<]*)</b>(?<weightShownUnit>[^<]*)</span>)?',
  // The sets, the same three ways.
  '(?:<div class="wedit">\\s*' +
    '<button class="wbtn" data-p="sminus" aria-label="(?<sminus>[^"]*)">[^<]*</button>\\s*' +
    '<span class="wval flat"><b id="pSets">(?<setsEdited>[^<]*)</b>(?<setsEditedWord>[^<]*)</span>\\s*' +
    '<button class="wbtn" data-p="splus" aria-label="(?<splus>[^"]*)">[^<]*</button>\\s*' +
    '</div>|<span class="bside">(?<setsShown>[^<]* sets)</span>)?',
  '(?:<span class="bside">(?<side>[^<]*)</span>)?',
  `<button class="editbtn (?<editOn>on)?" data-p="edit" aria-label="(?<edit>[^"]*)">\\s*(?<editDrawing>${DRAWING})?(?<editWord>[^<]*)</button>`,
  '</div>',
  '<div class="seg" role="group" aria-label="(?<seg>[^"]*)">',
  '<button data-p="mode" data-mode="reps" class="(?<repsOn>on)?">(?<repsWord>[^<]*)</button>',
  '<button data-p="mode" data-mode="time" class="(?<timeOn>on)?">(?<timeWord>[^<]*)</button>',
  '</div>',
  // The count of reps with or without its two buttons, the timer's length between its two, or the countdown.
  '(?:<div class="stepper">\\s*' +
    '(?:<button data-p="minus" aria-label="(?<minus>[^"]*)">[^<]*</button>\\s*)?' +
    '<div class="val"><b id="pReps">(?<reps>[^<]*)</b><span>(?<repsLabel>[^<]*)</span></div>\\s*' +
    '(?:<button data-p="plus" aria-label="(?<plus>[^"]*)">[^<]*</button>\\s*)?' +
    '</div>' +
    '|<div class="stepper">\\s*' +
    '<button data-p="tminus" aria-label="(?<tminus>[^"]*)">[^<]*</button>\\s*' +
    '<div class="val"><b id="pDur">(?<length>[^<]*)</b><span>(?<lengthLabel>[^<]*)</span></div>\\s*' +
    '<button data-p="tplus" aria-label="(?<tplus>[^"]*)">[^<]*</button>\\s*' +
    '</div>' +
    '|<button class="p-clock" data-p="pausetime" aria-label="(?<pausetime>[^"]*)">\\s*' +
    '<b id="pTime">(?<clock>[^<]*)</b><span>(?<clockLabel>[^<]*)</span>\\s*' +
    '</button>)',
  '</div>',
  '<button class="donebtn" data-p="done">(?<done>[^<]*)</button>',
  '<p class="p-nextline">(?:(?<nextWord>[^<]*)<b>(?<next>[^<]*)</b>|(?<last>[^<]*))</p>',
  '</div>',
].join('\\s*') + '\\s*$');

// The page after the last exercise of a list, as renderPlayerDone writes it.
const PLAYER_CLOSING = new RegExp('^\\s*' + [
  '<div class="p-card">',
  '<div class="p-top">',
  `<button class="iconbtn" data-p="close" aria-label="(?<close>[^"]*)">\\s*${DRAWING}\\s*</button>`,
  '<span class="p-count">(?<count>[^<]*)</span><span style="width:34px"></span>',
  '</div>',
  '<div class="p-body p-done-screen">',
  '<h2>(?<title>[^<]*)</h2>',
  '<p>(?<line>[^<]*)</p>',
  '<button class="donebtn" data-p="close">(?<back>[^<]*)</button>',
  '</div>',
  '</div>',
].join('\\s*') + '\\s*$');

/**
 * Everything that stands on the player's page, in the order it stands there:
 * the HTML the classic app drew, with what the app has changed in place since
 * (`inPlace`, as the stand-in page keeps it). Each thing is a short list that
 * begins with what it is. A button is called by what it does (its data-p),
 * and its second entry is what a screen reader is told for it:
 *
 *   ["close", label]  ["count", "3 / 12"]  ["prev", label, 1 if it shows]
 *   ["marks", lit, all, 1 if they stand close]  ["body", 1 if it slid in]
 *   ["zoom", label, the figure]  ["name", text]  ["pt", text]  ["cue", text]
 *   ["wminus", label] ["wtype", label, weight, " kg"] ["wplus", label]   or   ["kg", weight, " kg"]
 *   ["sminus", label] ["sets", sets, " sets"] ["splus", label]           or   ["badge", "3 sets"]
 *   ["badge", "per side"]  ["edit", label, "OK" or "Edit", 1 while editing]
 *   ["seg", label]  ["mode", "reps", "Reps", 1 if chosen]  ["mode", "time", "Timer", 1 if chosen]
 *   ["minus", label] ["reps", count, "reps"] ["plus", label]             or   ["reps", count, "reps"]
 *   or ["tminus", label] ["length", "1:00", "timer"] ["tplus", label]
 *   or ["pausetime", label, "1:00", "tap to pause", 1 if paused]
 *   ["done", "Done"]  ["next", "Next · ", name] or ["next", "Last one"]
 *
 * and after the last exercise:
 *
 *   ["close", label]  ["count", ""]  ["title", "Done."]  ["line", "2/3 exercises logged today. 💪"]  ["back", "Back to the list"]
 *
 * tests/classic-harness.test.cjs reads the same from a real page, element by
 * element, and the Kotlin tests make the same from what the core says.
 */
export function readPlayer(html, inPlace = []) {
  const unread = what => new Error(`the player's page ${what}`);
  const closing = html.match(PLAYER_CLOSING);
  if (closing) {
    if (inPlace.length) throw unread(`was changed in place after its last exercise: ${JSON.stringify(inPlace)}`);
    const g = closing.groups;
    return [['close', g.close], ['count', g.count], ['title', g.title], ['line', g.line], ['back', g.back]];
  }
  const g = html.match(PLAYER_PAGE)?.groups;
  if (!g) throw unread(`holds something this does not read: ${html}`);

  const weight = g.weightEdited !== undefined ? { text: g.weightEdited, unit: g.weightEditedUnit, edited: true }
    : g.weightShown !== undefined ? { text: g.weightShown, unit: g.weightShownUnit, edited: false } : null;
  const sets = g.setsEdited !== undefined ? { text: g.setsEdited, word: g.setsEditedWord, edited: true }
    : g.setsShown !== undefined ? { text: g.setsShown, edited: false } : null;
  if ((g.minus === undefined) !== (g.plus === undefined)) throw unread('has one of the two buttons beside the reps');
  const counter = g.reps !== undefined ? { kind: 'reps', text: g.reps, label: g.repsLabel }
    : g.length !== undefined ? { kind: 'length', text: g.length, label: g.lengthLabel }
    : { kind: 'clock', text: g.clock, label: g.clockLabel, paused: false };

  // What was written into the page since it was drawn, in the order it was written.
  for (const [part, what, value] of inPlace) {
    const rewritten = part === '#pSets.parentElement' && what === 'innerHTML' && String(value).match(/^<b id="pSets">([^<]*)<\/b>([^<]*)$/);
    if (part === '#pReps' && what === 'textContent' && counter.kind === 'reps') counter.text = String(value);
    else if (part === '#pWeight' && what === 'textContent' && weight) weight.text = String(value);
    else if (rewritten && sets?.edited) [, sets.text, sets.word] = rewritten;
    else if (part === '#pDur' && what === 'textContent' && counter.kind === 'length') counter.text = String(value);
    else if (part === '#pTime' && what === 'textContent' && counter.kind === 'clock') counter.text = String(value);
    else if (part === '#pTime.classList.toggle' && what === '()' && counter.kind === 'clock' && value.length === 2 && value[0] === 'paused') counter.paused = !!value[1];
    else throw unread(`was changed in a way this does not read: ${part} ${what} ${JSON.stringify(value)}`);
  }

  // The button that opens and closes the steppers says which of the two it will do, three times over.
  const editing = g.editOn !== undefined;
  if (editing !== (g.editDrawing === undefined) || editing !== (g.editWord.trim() === 'OK')) throw unread(`has an edit button that does not hang together: ${html}`);

  const lit = g.lit.length / '<i class="done"></i>'.length;
  const all = lit + g.unlit.length / '<i class=""></i>'.length;
  const page = [
    ['close', g.close], ['count', g.count], ['prev', g.prev, g.prevHidden ? 0 : 1],
    ['marks', lit, all, g.many ? 1 : 0], ['body', g.slide ? 1 : 0], ['zoom', g.zoom, g.img], ['name', g.name],
  ];
  if (g.pt !== undefined) page.push(['pt', g.pt]);
  if (g.cue !== undefined) page.push(['cue', g.cue]);
  if (weight?.edited) page.push(['wminus', g.wminus], ['wtype', g.wtype, weight.text, weight.unit], ['wplus', g.wplus]);
  else if (weight) page.push(['kg', weight.text, weight.unit]);
  if (sets?.edited) page.push(['sminus', g.sminus], ['sets', sets.text, sets.word], ['splus', g.splus]);
  else if (sets) page.push(['badge', sets.text]);
  if (g.side !== undefined) page.push(['badge', g.side]);
  page.push(['edit', g.edit, g.editWord.trim(), editing ? 1 : 0], ['seg', g.seg]);
  page.push(['mode', 'reps', g.repsWord, g.repsOn ? 1 : 0], ['mode', 'time', g.timeWord, g.timeOn ? 1 : 0]);
  if (counter.kind === 'reps') {
    if (g.minus !== undefined) page.push(['minus', g.minus]);
    page.push(['reps', counter.text, counter.label]);
    if (g.plus !== undefined) page.push(['plus', g.plus]);
  } else if (counter.kind === 'length') {
    page.push(['tminus', g.tminus], ['length', counter.text, counter.label], ['tplus', g.tplus]);
  } else {
    page.push(['pausetime', g.pausetime, counter.text, counter.label, counter.paused ? 1 : 0]);
  }
  page.push(['done', g.done], g.next !== undefined ? ['next', g.nextWord, g.next] : ['next', g.last]);
  return page;
}

// ————— the viewer —————

// All that openViewer of js/app.js writes into the viewer: the cross and the figure.
const VIEWER_PAGE = new RegExp(`^<button class="v-close" data-v="close" aria-label="(?<close>[^"]*)">\\s*${DRAWING}\\s*</button>`
  + '<img src="(?<src>[^"]*)" alt="(?<alt>[^"]*)" draggable="false">$');

/**
 * What stands in the open viewer, as a list:
 *
 *   ["close", label]  ["figure", "img/gen/<id>.webp", name]  ["box", width, height]
 *   ["at", x, y, scale]  ["zoomed", 1 if it is]  ["rect", left, top, width, height]
 *
 * The cross and what a screen reader is told for it, the figure and its
 * name, how large the figure is laid out, the transform the page took from
 * the classic app, whether the viewer is marked as zoomed (which changes the
 * pointer), and where all that puts the figure's box in the window.
 *
 * tests/classic-harness.test.cjs reads the same from a real page, where the
 * box is the browser's own measure, and the Kotlin tests make the same from
 * what the core says.
 */
export function readViewer(html, figure, zoomed) {
  const g = html.match(VIEWER_PAGE)?.groups;
  if (!g) throw new Error(`the viewer holds something this does not read: ${html}`);
  if (g.src !== figure.src) throw new Error(`the viewer shows ${g.src}, and the stand-in page laid out ${figure.src}`);
  const c = figure.getBoundingClientRect();
  return [
    ['close', g.close], ['figure', g.src, g.alt], ['box', figure.offsetWidth, figure.offsetHeight],
    ['at', figure.drawn.x, figure.drawn.y, figure.drawn.s], ['zoomed', zoomed ? 1 : 0], ['rect', c.left, c.top, c.width, c.height],
  ];
}

// ————— the routine's screen and the bar —————

// How wide the page took a filling, or how far it took the ring to have run down: the number as the
// classic app wrote it, or null where a browser takes none. A width is a number and not below zero, and
// for the ring any number will do. What a browser does not take leaves what was there before, and a
// filling that was never given a width is as wide as its bar (tests/classic-harness.test.cjs).
const takenWidth = text => { const n = Number(text); return text !== '' && Number.isFinite(n) && n >= 0 ? n : null; };
const takenTurn = text => { const n = Number(text); return text !== '' && Number.isFinite(n) ? n : null; };

// The ring around the routine's clock: a circle of this radius, drawn as one dash as long as the circle.
const RING_R = 78;
const RING_C = 2 * Math.PI * RING_R;

// The overview, as renderOverview of js/routine.js writes it. Every tag of it is here, as for the player.
const ROUTINE_OVERVIEW = new RegExp('^\\s*' + [
  '<div class="routine-wrap">',
  '<div class="r-head">',
  '<h2>(?<name>[^<]*)</h2>',
  '<span class="r-total">(?<total>[^<]*)</span>',
  '</div>',
  '<p class="r-tagline">(?<tagline>[^<]*)</p>',
  '<div class="cycle">',
  '<div class="cy-top">',
  '<span class="cy-count"><b>(?<holds>[^<]*)</b>(?<of>[^<]*)</span>',
  '<span class="cy-left">(?<left>[^<]*)</span>',
  '</div>',
  '<div class="cy-bar">(?<segs>(?:<span class="cy-seg"><i style="width:[^%"]*%"></i></span>)*)</div>',
  '</div>',
  '<div class="sc-grid">(?<cards>[\\s\\S]*)</div>',
  '<p class="r-src">(?<src>[^<]*)</p>',
  '</div>',
].join('\\s*') + '\\s*$');

const ROUTINE_SEG = /<span class="cy-seg"><i style="width:([^%"]*)%"><\/i><\/span>/g;

const ROUTINE_CARD = new RegExp([
  '<div class="sc (?<isDone>is-done)?">',
  '<div class="sc-head">',
  '<span class="sc-name">(?<title>[^<]*)</span>',
  '<span class="sc-blocks">(?<blocks>[^<]*)</span>',
  '<span class="sc-meta">(?<meta>[^<]*)</span>',
  '</div>',
  '<div class="sc-bar"><i style="width:(?<width>[^%"]*)%"></i></div>',
  '<div class="sc-foot"><span class="sc-status(?<statusDone> done)?">(?<status>[^<]*)</span>' +
    '<button class="sc-act(?<ghost> ghost)?" data-r="(?<act>start|resume)" data-s="(?<s>[\\w-]+)">(?<word>[^<]*)</button></div>',
  '</div>',
].join('\\s*'), 'g');

// A série in its player, as renderPlayer and railHTML of js/routine.js write it.
const ROUTINE_SERIES = new RegExp('^\\s*' + [
  '<div class="routine-wrap rplayer">',
  '<div class="rp-main">',
  '<div class="rp-panel">',
  '<div class="rp-slotline">',
  '<span>(?<slot>[^<]*)</span>',
  '<span id="pRem">(?<left>[^<]*)</span>',
  '</div>',
  '<div class="rp-fig"><img src="(?<img>[^"]*)" alt=""></div>',
  '<div class="rp-sess"><i id="pBar" style="width:(?<width>[^%"]*)%"></i></div>',
  '</div>',
  '<div class="rp-side">',
  '<div class="rp-name">(?<name>[^<]*)(?:<span class="pl-side">(?<side>[^<]*)</span>)?</div>',
  '<p class="rp-cue">(?<cue>[^<]*)</p>',
  '<div class="rp-ring">',
  '<svg viewBox="0 0 180 180" aria-hidden="true">',
  '<circle class="rr-track" cx="90" cy="90" r="(?<trackR>[^"]*)"></circle>',
  '<circle class="rr-arc" id="pArc" cx="90" cy="90" r="(?<arcR>[^"]*)"',
  'style="stroke-dasharray:(?<dash>[^;"]*);stroke-dashoffset:(?<turn>[^;"]*)"></circle>',
  '</svg>',
  '<div class="rp-ring-in">',
  '<span class="rp-clock" id="pClock">(?<clock>[^<]*)</span>',
  '<span class="rp-phase (?<rest>rest)?" id="pPhase">(?<phase>[^<]*)</span>',
  '</div>',
  '</div>',
  '</div>',
  '</div>',
  '<div class="rp-rail">',
  '<div class="rail-lab"><span>(?<upNext>[^<]*)</span><span>(?<holdsLeft>[^<]*)</span></div>',
  '<div class="rail-grid">(?<rail>[\\s\\S]*)</div>',
  '</div>',
  '</div>',
].join('\\s*') + '\\s*$');

const ROUTINE_RAIL = new RegExp([
  '<div class="rail-item (?<now>now)?">',
  '<div class="rail-tile"><img src="(?<img>[^"]*)" alt="" loading="lazy"></div>',
  '<span class="rail-cap"><span>(?<label>[^<]*)</span>(?:<b>(?<side>[^<]*)</b>)?</span>',
  '</div>',
].join('\\s*'), 'g');

// The page after the last hold of a série, as complete of js/routine.js writes it.
const ROUTINE_DONE = new RegExp('^\\s*' + [
  '<div class="routine-wrap r-hero">',
  '<h2>(?<title>[^<]*)</h2>',
  '<p class="tagline">(?<line>[^<]*)</p>',
  '(?:<button class="bigbtn" data-r="start" data-s="(?<next>[\\w-]+)">(?<nextWord>[^<]*)</button>)?',
  '<button class="bigbtn (?<ghost>ghost)?" data-r="overview">(?<back>[^<]*)</button>',
  '</div>',
].join('\\s*') + '\\s*$');

/** Every match of `each` in `html`, which has to be made of such matches and nothing else but space between them. */
function everyOne(html, each, what) {
  const found = [...html.matchAll(each)];
  if (html.replace(each, '').trim() !== '') throw new Error(`the routine's screen holds ${what} that this does not read: ${html}`);
  return found.map(m => m.groups ?? m);
}

/**
 * Everything that stands on the Routine screen, in the order it stands
 * there: the HTML the classic app drew, with what the app has changed in
 * place since (`inPlace`, as the stand-in page keeps it). Each thing is a
 * short list that begins with what it is. The screen is one of three pages.
 *
 * The overview:
 *
 *   ["head", "Corpo", "2h00 · 80 holds"]  ["tagline", text]
 *   ["cycle", "23", " of 80 holds this cycle", "1h 26 left"]
 *   ["seg", width]                      one for every série
 *   ["card", série, "Série 2", blocks, "20 holds · ~30 min", 1 if it is done]
 *   ["bar", width]  ["status", text, 1 if it is done]
 *   ["act", "start" or "resume", série, word, 1 if the button is a pale one]      these four for every série
 *   ["src", text]
 *
 * A série in its player:
 *
 *   ["slot", "Série 2 · 3/20"]  ["left", "−17:30"]  ["figure", address]  ["bar", width]
 *   ["name", text]  ["side", "L"]  ["cue", text]  ["ring", turn]  ["clock", "0:27"]  ["phase", "Hold", 0] or ["phase", "Rest", 1]
 *   ["next", "Up next", "5 holds left"]
 *   ["rail", address, label, side or "", 1 for the hold that is on]      up to six
 *
 * After the last hold of a série:
 *
 *   ["title", "Done."]  ["line", text]
 *   ["act", "start", série, "Continue · Série 2", 0]      unless it was the last série
 *   ["act", "overview", "", "Back to overview", 1 if the button is a pale one]
 *
 * A width is in hundredths of its bar and a turn is how far the ring's dash
 * is moved along, both as the page took them: null where it took none
 * (takenWidth, takenTurn).
 *
 * tests/classic-harness.test.cjs reads the same from a real page, element by
 * element, and the Kotlin tests make the same from what the core says.
 */
export function readRoutine(html, inPlace = []) {
  const unread = what => new Error(`the routine's screen ${what}`);
  const unchanged = () => { if (inPlace.length) throw unread(`was changed in place where it has no clock: ${JSON.stringify(inPlace)}`); };

  let g = html.match(ROUTINE_OVERVIEW)?.groups;
  if (g) {
    unchanged();
    const page = [['head', g.name, g.total], ['tagline', g.tagline], ['cycle', g.holds, g.of, g.left]];
    for (const m of everyOne(g.segs, ROUTINE_SEG, 'pieces of the cycle\'s bar')) page.push(['seg', takenWidth(m[1])]);
    for (const c of everyOne(g.cards, ROUTINE_CARD, 'cards')) {
      page.push(
        ['card', c.s, c.title, c.blocks, c.meta, c.isDone ? 1 : 0], ['bar', takenWidth(c.width)],
        ['status', c.status, c.statusDone ? 1 : 0], ['act', c.act, c.s, c.word, c.ghost ? 1 : 0],
      );
    }
    page.push(['src', g.src]);
    return page;
  }

  g = html.match(ROUTINE_DONE)?.groups;
  if (g) {
    unchanged();
    const page = [['title', g.title], ['line', g.line]];
    if (g.next !== undefined) page.push(['act', 'start', g.next, g.nextWord, 0]);
    page.push(['act', 'overview', '', g.back, g.ghost ? 1 : 0]);
    return page;
  }

  g = html.match(ROUTINE_SERIES)?.groups;
  if (!g) throw unread(`holds something this does not read: ${html}`);
  if (Number(g.trackR) !== RING_R || Number(g.arcR) !== RING_R || Number(g.dash) !== RING_C) {
    throw unread(`has a ring of another size than this reads: ${g.trackR}, ${g.arcR}, ${g.dash}`);
  }
  let left = g.left;
  let clock = g.clock;
  let width = takenWidth(g.width);
  let turn = takenTurn(g.turn);
  // What was written into the page since it was drawn, in the order it was written.
  for (const [part, what, value] of inPlace) {
    if (part === '#pClock' && what === 'textContent') clock = String(value);
    else if (part === '#pRem' && what === 'textContent') left = String(value);
    else if (part === '#pArc.style' && what === 'strokeDashoffset') turn = takenTurn(String(value)) ?? turn;
    else if (part === '#pBar.style' && what === 'width' && /%$/.test(String(value))) width = takenWidth(String(value).slice(0, -1)) ?? width;
    else throw unread(`was changed in a way this does not read: ${part} ${what} ${JSON.stringify(value)}`);
  }
  const page = [['slot', g.slot], ['left', left], ['figure', g.img], ['bar', width], ['name', g.name]];
  if (g.side !== undefined) page.push(['side', g.side]);
  page.push(['cue', g.cue], ['ring', turn], ['clock', clock], ['phase', g.phase, g.rest ? 1 : 0], ['next', g.upNext, g.holdsLeft]);
  for (const t of everyOne(g.rail, ROUTINE_RAIL, 'figures of what comes next')) page.push(['rail', t.img, t.label, t.side ?? '', t.now ? 1 : 0]);
  return page;
}

// ————— the History screen —————

/**
 * Reads a text from its beginning to its end, one piece after another. A
 * piece is a pattern that has to match right where the last one ended, but
 * for white space. So nothing on a page is passed over: what is not asked
 * for stops the reading.
 */
class Reading {
  constructor(text, what) {
    this.text = text;
    this.what = what;
    this.at = 0;
  }

  /** The named groups of the piece if it stands here, and then it is read. Null if something else does. */
  may(piece) {
    piece.lastIndex = this.at;
    const m = piece.exec(this.text);
    if (!m) return null;
    this.at = piece.lastIndex;
    return m.groups ?? {};
  }

  /** The same for a piece that has to stand here. */
  must(piece) {
    const g = this.may(piece);
    if (!g) throw new Error(`${this.what} holds something this does not read, at: ${this.text.slice(this.at, this.at + 400)}`);
    return g;
  }

  /** Everything is read. */
  end() {
    if (this.text.slice(this.at).trim() !== '') throw new Error(`${this.what} holds more than this reads: ${this.text.slice(this.at, this.at + 400)}`);
  }
}

/** A piece for Reading: its parts one after another, with any white space in front of each. */
const piece = (...parts) => new RegExp(parts.map(p => `\\s*${p}`).join(''), 'y');

// A drawing that is more than paths: the theme button's, the gear's and those in Settings.
const SHAPES = '<svg [^>]*>(?:\\s*<(?:path|circle|rect) [^>]*?(?:/>|></(?:path|circle|rect)>))+\\s*</svg>';

// The pieces of the History screen, as renderHistory, swipeRow and weightRowsHTML of js/app.js write them.
const H = {
  head: piece('<div class="h-head"><h2 class="h-title">(?<title>[^<]*)</h2>', '<div class="h-actions">',
    '<button class="themebtn" data-act="theme" aria-label="(?<theme>[^"]*)" title="(?<themeTitle>[^"]*)">', SHAPES, '</button>',
    '<button class="iconbtn" data-act="gear" aria-label="(?<gear>[^"]*)">', SHAPES, '</button>', '</div>', '</div>'),
  nothing: piece('<div class="empty">(?<first>[^<]*)<br>(?<before>[^<]*)<b>(?<word>[^<]*)</b>(?<after>[^<]*)</div>'),
  tiles: piece('<div class="h-tiles">',
    '<button class="h-tile link (?<on>on)?" data-act="weights" aria-pressed="(?<pressed>true|false)">',
    '<b class="sage">(?<added>[^<]*)</b><span>(?<addedOf>[^<]*)</span>', '<i class="t-chev (?<open>open)?">', DRAWING, '</i>', '</button>',
    '<div class="h-tile"><b class="sage">(?<streak>[^<]*)</b><span>(?<streakOf>[^<]*)</span></div>',
    '<div class="h-tile"><b>(?<sessions>[^<]*)</b><span>(?<sessionsOf>[^<]*)</span></div>', '</div>'),
  heat: piece('<div class="h-card heat">',
    '<div class="heat-top"><span>(?<since>[^<]*)</span>',
    '<span class="heat-legend">(?<less>[^<]*)<i class="l0"></i><i class="l1"></i><i class="l2"></i><i class="l3"></i>(?<more>[^<]*)</span>', '</div>',
    '<div class="heat-heads"><span></span>(?<heads>(?:<span>[^<]*</span>){7})</div>', '<div class="heat-scroll"><div class="heat-grid">'),
  week: piece('<span class="heat-mon">(?<label>[^<]*)</span>'),
  cell: piece('<i class="l(?<level>[0-3])(?<future> fut)?" title="(?<title>[^"]*)"></i>'),
  heatEnd: piece('</div></div>', '</div>'),
  lab: piece('<div class="h-lab">(?<text>[^<]*)</div>'),
  list: piece('<div class="h-card list">'),
  close: piece('</div>'),
  none: piece('<div class="empty sm">(?<before>[^<]*)(?:<b>(?<word>[^<]*)</b>(?<after>[^<]*))?</div>'),
  // A row that can be swiped aside. The two addresses in it have to be the same one.
  swipe: piece('<div class="swipe" data-target="(?<target>[^"]*)">', `<button class="swipe-del" data-del="(?<del>[^"]*)" aria-label="(?<says>[^"]*)">${DRAWING}</button>`, '<div class="swipe-body">'),
  swipeEnd: piece('</div>', '</div>'),
  day: piece('<button class="d-row(?<head> head)?" data-day="(?<day>[^"]*)">', '<span class="d-main"><b>(?<label>[^<]*)</b><small>(?<meta>[^<]*)</small></span>',
    '<span class="d-chips">(?<chips>(?:<span class="d-chip">[^<]*</span>)*)(?<more><span class="d-chip d-more" hidden>…</span>)?</span>',
    '<i class="d-chev(?<open> open)?">', DRAWING, '</i>', '</button>'),
  open: piece('<div class="d-open">'),
  xhead: piece('<div class="x-head">(?<label>[^<]*)</div>'),
  ex: piece('<button class="x-row" data-xrow="(?<row>[^"]*)">', '<span class="x-main"><b>(?<name>[^<]*)</b><small>(?<detail>[^<]*)</small></span>',
    '<span class="x-bars">(?<bars>(?:<i [^>]*></i>){6})</span>', '<span class="x-w">(?:<b>(?<kg>[^<]*)</b>)?</span>', '</button>'),
  month: piece('<div class="h-lab sub">(?<title>[^<]*)</div>', '<div class="h-card list">'),
  change: piece('<div class="w-row">', '<span class="x-main"><b>(?<name>[^<]*)</b><small>(?<line>[^<]*)</small></span>',
    '<span class="x-w"><b>(?<change>[^<]*)</b><small><span class="wchip (?<way>up|down|flat)">(?<delta>[^<]*)</span></small></span>', '</div>'),
};
const H_CHIP = /<span class="d-chip">([^<]*)<\/span>/g;
const H_BAR = /<i (?:class="(none)"|style="height:([^%"]*)%") title="([^"]*)"><\/i>/g;

/** "day:2026-12-25" or "ex:2026-12-25:goblet-squat", in its parts. A day or an id with a colon in it cannot be told apart, and no case has one. */
function targetParts(text) {
  const parts = text.split(':');
  if (parts.length !== (parts[0] === 'day' ? 2 : 3) || !['day', 'ex', 'wc'].includes(parts[0])) throw new Error(`a row of History has an address that is not known: ${text}`);
  return parts;
}

/**
 * Everything that stands on the History screen, in the order it stands
 * there. Settings are a page of this screen, with a list of its own: see
 * readSettings.
 *
 *   ["head", "History", "Toggle theme", "Settings"]
 *
 * and with nothing logged and no weight changed:
 *
 *   ["nothing", "No sets logged yet.", "Open any exercise and tap ", "Done", ", or run the Corpo routine."]
 *
 * otherwise:
 *
 *   ["tile", "+12.5", "kg · weight changes", 1 while the list below shows them]
 *   ["tile", "3", "day streak"]  ["tile", "2", "sessions this week"]
 *   ["heat", "Since Aug 2026", "less", "more", "M", "T", "W", "T", "F", "S", "S"]
 *   ["week", "Aug" or "", [level, 1 if it is to come, "2026-08-03 · 3 sets"], and six more]      from the oldest on
 *   ["lab", "Recent"]
 *   ["day", day, "Today", "3 sets · 90 reps · 2,700 kg", ["Série E"], 0]      a day that is closed
 *   ["day", day, "Today", …, 1]                                              the one that is open, and under it
 *   ["xhead", "Série E · Lower body"]                                        only where the day has several of them
 *   ["ex", day, exercise, name, "3 sets · 30 reps", [bar, five more], "42.5 kg" or ""]
 *   ["lab", "Weight changes"]
 *   ["month", "December 2026"]
 *   ["change", "wc" or "ex", day, exercise, name, "Today · Série E", "40 → 42.5 kg", "up", "down" or "flat", "+2.5"]
 *   ["none", text, "Done", text] or ["none", text]                           in place of an empty list
 *
 * A bar is [height, title]: the height in hundredths as the classic app
 * wrote it, null where a browser takes none, and "none" for two months with
 * no sets. What stands on a row to be swiped aside is known by its address,
 * so a row says which day and which exercise it is about.
 *
 * What the app does to the page after it has drawn it is to measure it: how
 * high five weeks are, and where the newest one is. That has no numbers
 * here, where nothing is laid out, and is all that `inPlace` may hold.
 *
 * tests/classic-harness.test.cjs reads the same from a real page, element by
 * element, and the Kotlin tests make the same from what the core says.
 */
export function readHistory(html, inPlace = []) {
  const what = 'the History screen';
  if (/^\s*<div class="settings-wrap">/.test(html)) return readSettings(html, inPlace);
  const read = new Reading(html, what);
  read.must(HISTORY_START);
  const head = read.must(H.head);
  if (head.themeTitle !== 'Theme') throw new Error(`the theme button of History is called "${head.themeTitle}"`);
  const page = [['head', head.title, head.theme, head.gear]];

  const nothing = read.may(H.nothing);
  if (nothing) {
    page.push(['nothing', nothing.first, nothing.before, nothing.word, nothing.after]);
    read.must(H.close);
    read.end();
    if (inPlace.length) throw new Error(`${what} was changed in place with nothing on it: ${JSON.stringify(inPlace)}`);
    return page;
  }

  const t = read.must(H.tiles);
  const weights = !!t.on;
  if (weights !== (t.pressed === 'true') || weights !== !!t.open) throw new Error(`the tile for the weight changes does not hang together: ${html.slice(0, 2000)}`);
  page.push(['tile', t.added, t.addedOf, weights ? 1 : 0], ['tile', t.streak, t.streakOf], ['tile', t.sessions, t.sessionsOf]);

  const heat = read.must(H.heat);
  page.push(['heat', heat.since, heat.less, heat.more, ...[...heat.heads.matchAll(/<span>([^<]*)<\/span>/g)].map(m => m[1])]);
  for (let week; (week = read.may(H.week));) {
    const row = ['week', week.label];
    for (let i = 0; i < 7; i++) {
      const c = read.must(H.cell);
      row.push([Number(c.level), c.future ? 1 : 0, c.title]);
    }
    page.push(row);
  }
  read.must(H.heatEnd);

  /** A row that can be swiped aside: what it is about, and what `inner` reads in it. */
  const swiped = inner => {
    const s = read.must(H.swipe);
    if (s.target !== s.del || s.says !== 'Delete') throw new Error(`a row of History does not hang together: ${s.target}, ${s.del}, ${s.says}`);
    inner(targetParts(s.target));
    read.must(H.swipeEnd);
  };
  const day = (d, open) => page.push(['day', d.day, d.label, d.meta, [...d.chips.matchAll(H_CHIP)].map(m => m[1]), open ? 1 : 0]);

  page.push(['lab', read.must(H.lab).text]);
  if (weights) {
    for (let month; (month = read.may(H.month));) {
      page.push(['month', month.title]);
      while (!read.may(H.close)) {
        swiped(([kind, d, ex]) => {
          if (kind === 'day') throw new Error('a weight change that would delete a day');
          const c = read.must(H.change);
          page.push(['change', kind, d, ex, c.name, c.line, c.change, c.way, c.delta]);
        });
      }
    }
  } else if (read.may(H.list)) {
    while (!read.may(H.close)) {
      if (!read.may(H.open)) {
        swiped(([kind, d]) => {
          const row = read.must(H.day);
          if (kind !== 'day' || row.day !== d || row.head || row.open || !row.more) throw new Error(`a closed day of History does not hang together: ${JSON.stringify(row)}`);
          day(row, false);
        });
        continue;
      }
      const row = read.must(H.day);
      if (!row.head || !row.open || row.more) throw new Error(`the open day of History does not hang together: ${JSON.stringify(row)}`);
      day(row, true);
      while (!read.may(H.close)) {
        const label = read.may(H.xhead);
        if (label) { page.push(['xhead', label.label]); continue; }
        swiped(([kind, d, ex]) => {
          const x = read.must(H.ex);
          if (kind !== 'ex' || x.row !== `${d}|${ex}` || d !== row.day) throw new Error(`an exercise of a day does not hang together: ${d}, ${ex}, ${x.row}`);
          const bars = [...x.bars.matchAll(H_BAR)].map(([, none, height, title]) => [none ? 'none' : takenWidth(height), title]);
          if (bars.length !== 6) throw new Error(`the bars of an exercise are not read: ${x.bars}`);
          page.push(['ex', d, ex, x.name, x.detail, bars, x.kg ?? '']);
        });
      }
    }
  }
  const none = read.may(H.none);
  if (none) page.push(none.word === undefined ? ['none', none.before] : ['none', none.before, none.word, none.after]);
  read.must(H.close);
  read.end();

  // The stand-in page finds a square to measure on every page, also where a first day that is no day leaves no week. A
  // browser finds none there and measures nothing, and neither can be seen.
  const measured = inPlace.map(([part, key]) => `${part} ${key}`).join(', ');
  if (measured !== '.heat-scroll i.getBoundingClientRect (), .heat-scroll.style maxHeight, .heat-scroll scrollTop') throw new Error(`${what} was changed in place in a way this does not read: ${measured}`);
  return page;
}

// The pieces of Settings, as renderGear, dataRow, syncCardHTML and deviceListHTML of js/app.js write them.
const SET_BUTTON = `<button class="pill (?:accent|ghost)" data-act="(?<act>[\\w-]+)"(?: aria-expanded="(?<open>true|false)")?>(?:\\s*${SHAPES})?(?<text>[^<]*)</button>`;
const SET_FINE = '<p class="sync-fine">(?<text>[^<]*)</p>';
const N = {
  head: piece('<div class="settings-wrap">', '<div class="h-head back">', `<button class="iconbtn" data-act="h-back" aria-label="(?<back>[^"]*)">${SHAPES}</button>`, '<h2 class="set-title">(?<title>[^<]*)</h2>', '</div>'),
  lab: piece('<h3 class="set-lab">(?<text>[^<]*)</h3>'),
  sync: piece('<div class="set-card sync">'),
  // Not connected: how to, and a field for what it takes.
  steps: piece('<ol class="sync-steps">'),
  step: piece('<li><i>(?<n>\\d+)</i><span>(?<text>(?:[^<]|</?b>)*)</span></li>'),
  stepsEnd: piece('</ol>'),
  form: piece('<div class="sync-form">', '<input id="syncToken" type="password" placeholder="(?<asks>[^"]*)" autocomplete="off" spellcheck="false">', SET_BUTTON, '</div>', SET_FINE.replace('<text>', '<fine>')),
  // Connected: when, with whom, and through what.
  stat: piece('<div class="sync-stat">', '<i class="dot" aria-hidden="true"></i>', '<b>(?<text>[^<]*)</b>'),
  devices: piece('<span class="sync-devices" title="(?<title>[^"]*)">', '(?<names>[^<]*)</span>'),
  note: piece('<p class="sync-note">(?<before>[^<]*)<code>(?<gist>[^<]*)</code>(?<after>[^<]*)</p>'),
  buttons: piece('<div class="sync-btns">'),
  button: piece(SET_BUTTON),
  code: piece('<div class="sync-code">', SET_FINE, '<div class="code-out" id="setupCode">(?<code>[^<]*)</div>'),
  fine: piece(SET_FINE),
  close: piece('</div>'),
  card: piece('<div class="set-card">'),
  row: piece(`<button class="set-row" data-act="(?<act>[\\w-]+)">`, `<span class="set-ico (?<ico>danger)?">${SHAPES}</span>`,
    '<span class="set-text"><b class="(?<bold>danger)?">(?<title>[^<]*)</b><small>(?<help>[^<]*)</small></span>', '(?:<span class="set-val">(?<value>[^<]*)</span>)?', '</button>'),
  themes: piece('<div class="setseg" role="group" aria-label="(?<of>[^"]*)">'),
  theme: piece('<button class="(?<on>on)?" data-act="theme-set" data-theme="(?<theme>\\w+)"\\s+aria-pressed="(?<pressed>true|false)">(?<name>[^<]*)</button>'),
  // The build that runs is another one in v2, and so is what is said of it. It is read, so that a change to it is not passed over.
  version: piece('<div class="set-row static" id="verRow">', '<span class="set-text"><b>Version <span class="tnum" id="appVer">…</span></b><small id="verSub">Checking…</small></span>',
    '<button class="ghostpill" data-act="update">Check</button>', '</div>'),
  report: piece('<div class="verline diag" id="layoutDiag" hidden>[^<]*</div>', '<input type="file" id="importFile" accept="application/json" hidden>'),
};
const SET_THEMES = ['auto', 'light', 'dark'];

/** A text as a browser shows it: any white space is one blank. */
const oneLine = text => text.replace(/\s+/g, ' ');

/**
 * Everything that stands in Settings, in the order it stands there:
 *
 *   ["settings", "Back", "Settings"]          what the way back is called, and the title
 *   ["lab", "Sync"]
 *
 * with no gist to sync with:
 *
 *   ["step", "1", "Already synced elsewhere? ", "Copy setup code", " there, …"]      plain and bold in turn
 *   ["field", "Setup code or ghp_… token"]    ["button", "sync-connect", "Connect"]    ["fine", text]
 *
 * and with one:
 *
 *   ["synced", "Synced 3 min ago"]
 *   ["devices", "iPhone · Mac", "iPhone · just now · this device\nMac · 3 h ago"]     only where there are some
 *   ["note", "Secret gist ", "g1a2b3c", " — your history only, no servers, no account."]
 *   ["button", "sync-now", "Sync now"]    ["button", "sync-code", "Setup code", 0]    ["button", "sync-off", "Disconnect"]
 *   ["code", text, code]    ["button", "sync-code-copy", "Copy"]                      only while it is shown, and then the 0 is a 1
 *   ["fine", text]
 *
 * and then:
 *
 *   ["lab", "Your data"]
 *   ["row", "export", "Export", "JSON of every set, hold and weight change", "1,234 sets", 0]      1: it deletes, and is red
 *   ["lab", "Appearance"]
 *   ["themes", "Theme", ["auto", "Auto", 1], ["light", "Light", 0], ["dark", "Dark", 0]]           1: the chosen one
 *   ["lab", "About"]
 *
 * What stands under "About" is read and left out: it speaks of the build
 * that runs, which v2 does in words of its own.
 */
function readSettings(html, inPlace) {
  const what = 'Settings';
  if (inPlace.length) throw new Error(`${what} were changed in place: ${JSON.stringify(inPlace)}`);
  const read = new Reading(html, what);
  const head = read.must(N.head);
  const page = [['settings', head.back, head.title]];
  const button = g => page.push(['button', g.act, oneLine(g.text).trim(), ...(g.open ? [g.open === 'true' ? 1 : 0] : [])]);
  const lab = () => page.push(['lab', read.must(N.lab).text]);
  const row = g => {
    if (!!g.ico !== !!g.bold) throw new Error(`a row of ${what} is red by half: ${g.act}`);
    page.push(['row', g.act, g.title, g.help, g.value ?? '', g.ico ? 1 : 0]);
  };

  lab();
  read.must(N.sync);
  if (read.may(N.steps)) {
    for (let g = read.must(N.step); g; g = read.may(N.step)) page.push(['step', g.n, ...oneLine(g.text).split(/<\/?b>/)]);
    read.must(N.stepsEnd);
    const form = read.must(N.form);
    page.push(['field', form.asks]);
    button(form);
    page.push(['fine', oneLine(form.fine)]);
  } else {
    page.push(['synced', read.must(N.stat).text]);
    const devices = read.may(N.devices);
    if (devices) page.push(['devices', oneLine(devices.names), devices.title.replaceAll('&quot;', '"')]);
    read.must(N.close);
    const note = read.must(N.note);
    page.push(['note', oneLine(note.before), note.gist, oneLine(note.after)]);
    read.must(N.buttons);
    for (let g = read.must(N.button); g; g = read.may(N.button)) button(g);
    read.must(N.close);
    const code = read.may(N.code);
    if (code) {
      page.push(['code', oneLine(code.text), code.code]);
      read.must(N.buttons);
      button(read.must(N.button));
      read.must(N.close);
      read.must(N.close);
    }
    page.push(['fine', oneLine(read.must(N.fine).text)]);
  }
  read.must(N.close);

  lab();
  read.must(N.card);
  for (let g = read.must(N.row); g; g = read.may(N.row)) row(g);
  read.must(N.close);

  lab();
  const themes = ['themes', read.must(N.themes).of];
  for (const theme of SET_THEMES) {
    const g = read.must(N.theme);
    if (g.theme !== theme || !!g.on !== (g.pressed === 'true')) throw new Error(`the themes in ${what} are not the three that are known, or one is marked by half: ${JSON.stringify(g)}`);
    themes.push([g.theme, g.name, g.on ? 1 : 0]);
  }
  page.push(themes);
  read.must(N.close);

  lab();
  read.must(N.card);
  read.must(N.version);
  const other = read.must(N.row);
  if (other.act !== 'open-v2') throw new Error(`under "About" stands a row that this does not know: ${other.act}`);
  read.must(N.close);
  read.must(N.report);
  read.must(N.close);
  read.end();
  return page;
}
const HISTORY_START = piece('<div class="history-wrap">');

// The pieces of an exercise's sheet, as renderSheet, sheetStats, setsLine and sheetBars of js/app.js write them.
const SHEET = {
  head: piece('<div class="sh-card" role="dialog" aria-modal="true" aria-label="(?<says>[^"]*)">',
    '<div class="sh-fig">', '<span class="sh-chip">(?<chip>[^<]*)</span>', `<button class="sh-close" data-sh="close" aria-label="(?<close>[^"]*)">${DRAWING}</button>`, '<img src="(?<img>[^"]*)" alt="">', '</div>',
    '<div class="sh-body">', '<div>', '<div class="sh-name">(?<name>[^<]*)</div>', '<div class="sh-subname">(?<sub>[^<]*)</div>', '</div>'),
  stats: piece('<div class="sh-stats">(?<stats>(?:<span><b>[^<]*</b><small>[^<]*</small></span>)+)</div>'),
  sets: piece('<p class="sh-sets">(?<logged>Logged )<b>(?<each>[^<]*)</b>(?<unit> reps)?(?: at <b>(?<weight>[^<]*)</b>)? — (?<times>[^<]*)</p>'),
  bars: piece('<div class="sh-bars">'),
  bar: piece('<div class="sh-col(?<now> now)?" title="(?<title>[^"]*)">', '<span class="sh-val">(?<value>[^<]*)</span>',
    '<span class="sh-track"><i (?:class="(?<none>none)"|style="height:(?<height>[^%"]*)%")></i></span>', '<span class="sh-mon">(?<month>[^<]*)</span>', '</div>'),
  acts: piece('<div class="sh-acts">', `<button class="sh-open" data-sh="open">(?<open>[^<]*) ${DRAWING}</button>`, `<button class="sh-bin" data-sh="del" aria-label="(?<bin>[^"]*)">${DRAWING}</button>`, '</div>'),
};

/**
 * Everything that stands on the sheet of an exercise:
 *
 *   ["card", name, "Série G · 2d ago", "img/gen/barbell-curl.webp", "Rosca direta · Back & biceps", "Close"]
 *   ["total", "3×", "sets"]  ["total", "90", "reps"]  ["total", "3,600", "kg total"]
 *   ["sets", "Logged ", "30 · 30 · 30", " reps" or "", "40 kg" or "", "9:12, 9:19"]
 *   ["bar", "Dec", "40" or "·", its height, null or "none", 1 for the newest, "Nov–Dec · 40 kg"]      six of them, or none at all
 *   ["acts", "Open exercise", "Delete these sets"]
 *
 * The height of a bar is as on the History screen. tests/classic-harness.test.cjs
 * reads the same from a real page, and the Kotlin tests make it from what the core says.
 */
export function readSheet(html) {
  const read = new Reading(html, 'the sheet of an exercise');
  const c = read.must(SHEET.head);
  if (c.says !== c.name) throw new Error(`the sheet of "${c.name}" is called "${c.says}"`);
  const page = [['card', c.name, c.chip, c.img, c.sub, c.close]];
  for (const [, value, label] of read.must(SHEET.stats).stats.matchAll(/<b>([^<]*)<\/b><small>([^<]*)<\/small>/g)) page.push(['total', value, label]);
  const s = read.must(SHEET.sets);
  page.push(['sets', s.logged, s.each, s.unit ?? '', s.weight ?? '', s.times]);
  if (read.may(SHEET.bars)) {
    for (let i = 0; i < 6; i++) {
      const b = read.must(SHEET.bar);
      page.push(['bar', b.month, b.value, b.none ? 'none' : takenWidth(b.height), b.now ? 1 : 0, b.title]);
    }
    read.must(H.close);
  }
  const acts = read.must(SHEET.acts);
  page.push(['acts', acts.open, acts.bin]);
  read.must(H.close);
  read.must(H.close);
  read.end();
  return page;
}

// The three tabs, as index.html has them.
const BAR_TAB = /<button data-tab="(?<id>\w+)"(?: class="on")? aria-label="(?<says>[^"]*)">\s*<svg [^>]*>[\s\S]*?<\/svg>\s*<span>(?<label>[^<]*)<\/span>\s*<\/button>/g;

// The routine's buttons, as transportHTML of js/app.js writes them.
const BAR_TRANSPORT = new RegExp('^\\s*' + [
  `<button class="rt-btn" data-r="back" aria-label="(?<back>[^"]*)">${DRAWING}</button>`,
  `<button class="rt-btn primary" data-r="playpause" aria-label="(?<playpause>[^"]*)">\\s*<svg [^>]*><path d="(?<drawing>[^"]*)"/></svg>\\s*</button>`,
  `<button class="rt-btn" data-r="skip" aria-label="(?<skip>[^"]*)">${DRAWING}</button>`,
  '<span class="rt-div" aria-hidden="true"></span>',
  '<button class="rt-end" data-r="exit">(?<exit>[^<]*)</button>',
].join('\\s*') + '\\s*$');

// The two bars of a pause sign, which the button in the middle shows while the clock runs. Otherwise it shows a triangle.
const PAUSE_SIGN = 'M7 5h3.6v14H7zM13.4 5H17v14h-3.6z';

/**
 * The bar at the foot of the screen, as a list:
 *
 *   ["tabs", "Sections", ["exercises", "Exercises", 1], ["routine", "Routine", 0], ["history", "History", 0]]
 *   ["transport", "Routine controls", ["back", "Previous"], ["playpause", "Pause", 1], ["skip", "Skip"], ["exit", "End"]]
 *
 * What a screen reader is told the bar is, and then its tabs with the one
 * that is chosen, or the routine's buttons with what a screen reader is told
 * for each: the one in the middle says what it will do, and shows a pause
 * sign (1) or a triangle (0). `bar` is what the stand-in page was told of
 * the bar. Which tab is chosen is not in the HTML: the classic app marks it
 * on the elements, by the tab it is on (`chosen`), and a real page shows
 * whether that is so (tests/classic-harness.test.cjs).
 */
export function readBar(html, bar, chosen) {
  const tabs = [...html.matchAll(BAR_TAB)];
  if (tabs.length) {
    if (html.replace(BAR_TAB, '').trim() !== '') throw new Error(`the bar holds something beside its tabs: ${html}`);
    if (bar.transport) throw new Error('the bar holds the tabs and is marked as holding the routine\'s buttons');
    return ['tabs', bar.says, ...tabs.map(({ groups: t }) => {
      if (t.says !== t.label) throw new Error(`the tab ${t.id} is called "${t.label}" and a screen reader is told "${t.says}"`);
      return [t.id, t.label, t.id === chosen ? 1 : 0];
    })];
  }
  const g = html.match(BAR_TRANSPORT)?.groups;
  if (!g) throw new Error(`the bar holds something this does not read: ${html}`);
  if (!bar.transport) throw new Error('the bar holds the routine\'s buttons and is not marked as holding them');
  return ['transport', bar.says, ['back', g.back], ['playpause', g.playpause, g.drawing === PAUSE_SIGN ? 1 : 0], ['skip', g.skip], ['exit', g.exit]];
}

/** What the classic app said last in its toast while `run` ran, or an empty text if it said nothing. */
function said(rec, run) {
  const from = rec.w.page.said.length;
  run();
  return rec.w.page.said.slice(from).pop() ?? '';
}

/** Everything the Exercises screen shows: its two bars and every cell of the grid, read from the HTML the classic app makes. */
async function lookAtGrid(rec) {
  await rec.step({ op: 'g', act: 'look' }, () => {
    // The first bar is drawn when the screen is, and only its chosen chip changes after that.
    const cats = [...String(rec.viewEl().innerHTML).matchAll(CHIP)].filter(m => m[2] === 'cat').map(m => [m[3], m[4]]);
    if (!cats.length) throw new Error('the Exercises screen has no categories');
    const i = rec.inside;
    return rec.text(JSON.stringify({ cats, groups: readChips(i.subchipsInner(), 'group'), cells: readCells(i.gridCells()) }));
  });
}

async function gridStep(rec, r, env) {
  const i = rec.inside;
  // The player covers the screen: nothing under it can be touched.
  if (i.player.open) return passTime(rec, r);
  const view = rec.viewEl();
  const tap = hits => { rec.w.page.fire(view, 'click', click(view, hits)); };
  const showing = rec.gridShowing();
  const allGroups = [...Object.keys(env.data.GYM_GROUPS), ...Object.keys(env.data.STRETCH_GROUPS)];
  const cats = ['all', ...Object.keys(env.data.CATS)];

  if (!showing) {
    if (i.state.tab === 'exercises') {
      // The classic app has drawn another screen over this one without leaving the tab: its Undo
      // does that when it is pressed after History was left (docs/rewrite/M3.md). Only a tab puts that right.
      return rec.tabsShowing() ? tab(rec, 'exercises') : passTime(rec, r);
    }
    // The other two screens scroll as well, and each keeps a place of its own.
    const roll = r.float();
    if (roll < 0.3) return scrollStep(rec, r);
    if (rec.tabsShowing() && roll < 0.45) return tab(rec, r.pick(['routine', 'history']));
    if (rec.tabsShowing() && roll < 0.85) return tab(rec, 'exercises');
    // The steps of the whole app call the quick log as a function, on any screen, and the classic app
    // then draws the grid under the tab that is chosen. No tap can do that. The chips and tiles are on
    // the page then, and what a tap on them does is not a question the app is ever asked.
    if (rec.gridOnPage()) return passTime(rec, r);
    // On another screen none of this one's chips and tiles are there. Nothing may happen.
    const kind = r.pick(['cat', 'group', 'card', 'tick']);
    if (kind === 'cat') return rec.step({ op: 'g', act: 'cat', id: r.pick(cats), absent: true }, () => {});
    if (kind === 'group') return rec.step({ op: 'g', act: 'group', id: r.pick(['all', ...allGroups]), absent: true }, () => {});
    return rec.step({ op: 'g', act: kind, ex: r.pick(env.ids), absent: true }, () => {});
  }

  const list = i.filteredList().map(e => e.id);
  const groups = readChips(i.subchipsInner(), 'group').map(c => c[0]);
  if (r.chance(0.05)) {
    // A chip or a tile that this view does not have. Nothing may happen.
    const hidden = env.ids.filter(id => !list.includes(id));
    const kind = r.weighted([[3, 'cat'], [3, 'group'], [hidden.length ? 2 : 0, 'card'], [hidden.length ? 2 : 0, 'tick'], [1, 'tab']]);
    if (kind === 'tab') return rec.step({ op: 'tab', name: r.pick(['settings', '', 'gear', 'Exercises']), absent: true }, () => {});
    if (kind === 'cat') return rec.step({ op: 'g', act: 'cat', id: r.pick(['nope', '', 'a', 'exercises']), absent: true }, () => {});
    if (kind === 'group') {
      const others = ['nope', '', 'gym', ...allGroups].filter(g => !groups.includes(g));
      return rec.step({ op: 'g', act: 'group', id: r.pick(others), absent: true }, () => {});
    }
    return rec.step({ op: 'g', act: kind, ex: r.pick(hidden), absent: true }, () => {});
  }

  const kind = r.weighted([[5, 'cat'], [groups.length ? 9 : 0, 'group'], [3, 'card'], [4, 'tick'], [6, 'scroll'], [4, 'look'], [1.5, 'theme'], [1.2, 'pref']]);
  if (kind === 'pref') {
    // Another device's choice for a tile that shows arrives by sync, and now and then it is one that
    // only an edited backup file could hold. The classic app's tile writes what is stored, as it is stored.
    const ex = r.pick(list);
    const patch = {};
    for (const k of r.shuffle(Object.keys(ODD_TILE_PREFS)).slice(0, r.between(1, 3))) patch[k] = r.pick(ODD_TILE_PREFS[k]);
    await rec.step({ op: 'setPref', ex, patch }, () => { rec.store.setPref(ex, rec.w.value(JSON.stringify(patch))); });
    return lookAtGrid(rec);
  }
  if (kind === 'cat') {
    // Mostly another category than the one that shows, more often one that has sub-groups,
    // and most often one that was left on a sub-group of its own.
    const left = c => (i.groupMem[c] && i.groupMem[c] !== 'all' ? 3 : 1);
    const id = r.weighted(cats.map(c => [(c === i.state.cat ? 0.5 : 2) * (c === 'gym' || c === 'stretch' ? 2 : 1) * left(c), c]));
    return rec.step({ op: 'g', act: 'cat', id }, () => { tap({ '.chip': { dataset: { cat: id } } }); });
  }
  if (kind === 'group') {
    const id = r.weighted(groups.map(g => [g === i.state.group ? 0.5 : g === 'all' ? 3 : 2, g]));
    return rec.step({ op: 'g', act: 'group', id }, () => { tap({ '.chip': { dataset: { group: id } } }); });
  }
  if (kind === 'card') {
    const ex = r.pick(list);
    return rec.step({ op: 'g', act: 'card', ex }, () => {
      tap({ '.gcard[data-ex]': { dataset: { ex } } });
      // The list the player was given, and where in it the player stands.
      return `${rec.text(JSON.stringify(i.player.list))}@${i.player.idx}`;
    });
  }
  if (kind === 'tick') {
    const favorites = env.favorites.filter(id => list.includes(id));
    const ex = favorites.length && r.chance(0.7) ? r.pick(favorites) : r.pick(list);
    return rec.step({ op: 'g', act: 'tick', ex }, () => {
      const toast = said(rec, () => tap({ '.qlog[data-q]': { dataset: { q: ex } } }));
      if (!/^(Logged|Removed) · /.test(toast)) throw new Error(`the tick said "${toast}"`);
      return toast.startsWith('Logged') ? 'logged' : 'removed';
    });
  }
  if (kind === 'scroll') return scrollStep(rec, r);
  if (kind === 'look') return lookAtGrid(rec);
  if (r.chance(0.75)) return themeButton(rec);
  // The same choice as Settings offers it, by the function its three buttons call.
  const to = r.pick(['auto', 'light', 'dark']);
  return rec.step({ op: 'theme', to }, () => { i.setTheme(to); });
}

/** A finger moves the page, on whichever screen is showing. */
async function scrollStep(rec, r) {
  const wanted = r.weighted([[2, 0], [10, r.between(1, 9000)], [1, r.between(1, 9000) + (rec.wholePixels ? 0 : 0.5)]]);
  // A browser says nothing of a scroll that leaves the page where it stands.
  const y = wanted !== rec.w.scrollY ? wanted : wanted === 0 ? 300 : 0;
  await rec.step({ op: 'scroll', y }, async () => {
    // For 140 ms after it has put a view back where it was, the classic app takes no note of a scroll:
    // a guard for a page that is still being laid out. The cases wait that out.
    if (rec.inside.restoringScroll) await rec.w.advance(141);
    rec.w.scroll(y);
  });
}

/** The button in the first bar, and in the head of the History screen. What the toast says is what the theme is now. */
async function themeButton(rec) {
  await lostTap(rec);
  await rec.step({ op: 'theme' }, () => {
    const doc = rec.w.page.document;
    const view = rec.viewEl();
    const toast = said(rec, () => {
      // The screen hears of the tap before the page does: a row of History that lies aside goes back at it.
      const tap = click(view, { '[data-act="theme"]': {}, 'button[data-act]': { dataset: { act: 'theme' } } });
      rec.w.page.fire(view, 'click', tap);
      if (!tap.stopped) rec.w.page.fire(doc, 'click', tap, ['app']);
    });
    if (!toast.startsWith('Theme: ')) throw new Error(`the theme button said "${toast}"`);
    return toast.slice('Theme: '.length);
  });
}

async function gridCase(classic, r, env, id, options) {
  const rec = new Recording(classic, r, env, id, { app: true, ...options });
  const odd = r.chance(0.15);
  if (odd) {
    const text = JSON.stringify(r.pick(ODD_SETTINGS));
    rec.initial['exercises.settings'] = text;
    rec.w.storage.map.set('exercises.settings', text);
  }
  await rec.load();
  // A page that has just started shows this screen. If the stand-in page says otherwise it is the
  // stand-in that is wrong, and every case would go on agreeing about less than it is for.
  if (!rec.cut && !rec.gridShowing()) throw new Error(`${id}: the page has started and the stand-in shows no grid`);
  // With settings like these the button is pressed at once, so that each of them meets it.
  if (odd) await themeButton(rec);
  await appSteps(rec, r, env, r.between(20, 70), true);
  return rec.finish();
}

// ————— family P: the player —————

const PLAYER_PAGE_WEIGHTS = { done: 18, plus: 11, minus: 10, edit: 14, mode: 4, pausetime: 10, wplus: 8, wminus: 7, splus: 6, sminus: 6, tplus: 8, tminus: 7, prev: 6, close: 3 };
const STEPPERS = new Set(['plus', 'minus', 'wplus', 'wminus', 'splus', 'sminus', 'tplus', 'tminus']);

// The player judges what is stored in more places than a tile does: "1 set" is for the number one
// alone, and a button is lit for "reps" and for "time" to the letter. So its cases also store what
// only reads like those: the text "1", a list of one, a list that holds the word.
const ODD_PLAYER_PREFS = {
  ...ODD_TILE_PREFS,
  sets: [...ODD_TILE_PREFS.sets, '1', [1], '1.0'],
  mode: [...ODD_TILE_PREFS.mode, ['reps']],
};

/** Values for an exercise that the classic app itself never writes, a few of them at once. */
function oddPrefs(r, most) {
  const patch = {};
  for (const k of r.shuffle(Object.keys(ODD_PLAYER_PREFS)).slice(0, r.between(1, most))) patch[k] = r.pick(ODD_PLAYER_PREFS[k]);
  return patch;
}

/** One step with the player open: mostly a tap on something its page shows. */
async function playerPageStep(rec, r, env) {
  const p = rec.inside.player;
  const el = rec.playerEl();
  const roll = r.float();
  if (roll < 0.06) {
    // What is stored for the exercise on screen changes behind the page: another device's choice
    // arrives by sync, or a backup file is taken in. The page stays as it was drawn. Where the
    // weight stands between its buttons it is often the weight that changes, because a long press
    // there asks with the stored weight and not with the one on the page.
    const ex = p.list[p.idx];
    const typing = rec.playerButtons().some(b => b.act === 'wtype');
    const patch = r.weighted([[9, { mode: r.pick(['reps', 'time']) }], [7, oddPrefs(r, 2)], [4, somePref(r, env)],
      [typing ? 12 : 0, { weight: someWeight(r, env.byId[ex]) }]]);
    delete patch._ts;
    return rec.step({ op: 'setPref', ex, patch }, () => { rec.store.setPref(ex, rec.w.value(JSON.stringify(patch))); });
  }
  if (rec.w.storage.quota !== null ? r.chance(0.12) : roll < 0.072) {
    // Storage fills up, and a few steps later frees again. One that is full to the last character
    // or two still takes a text that is no longer than the one it replaces. One that takes nothing
    // at all, as a browser that keeps a site from storing, refuses that as well: then the steppers
    // write nothing, and the page shows what was tapped all the same.
    let size = 0;
    for (const [k, v] of rec.w.storage.map) size += k.length + v.length;
    const quota = rec.w.storage.quota !== null ? null : r.chance(0.35) ? Math.max(0, size - r.between(1, 50)) : size + r.between(0, 40);
    return rec.step({ op: 'quota', quota }, () => { rec.w.storage.quota = quota; });
  }
  if (roll < 0.09) return r.weighted(DATA_STEPS)(rec, r, env);
  const buttons = rec.playerButtons().filter(b => b.act !== 'zoom');
  if (roll < 0.14) {
    // A button that is not there. Nothing may happen.
    const absent = [...PLAYER_ACTS, 'wtype'].filter(a => !buttons.some(b => b.act === a));
    if (absent.length) return rec.step({ op: 'p', act: r.pick(absent), absent: true }, () => {});
  }
  if (roll < 0.27) return passTime(rec, r);
  if (roll < 0.285) {
    // The dimmed edge around the player, where it does not fill the screen.
    return rec.step({ op: 'p', act: 'backdrop' }, () => { rec.w.page.fire(el, 'click', click(el)); });
  }
  if (buttons.some(b => b.act === 'wtype') && r.chance(0.22)) {
    // The weight between its two buttons: a long press asks for a number, a short tap says so.
    return r.chance(0.5) ? typeWeight(rec, someTypedWeight(r)) : press(rec, { act: 'wtype' });
  }
  const usable = buttons.filter(b => b.act !== 'wtype');
  if (!usable.length) return passTime(rec, r);
  // On a full device the steppers are where the page and what is stored part ways. There they
  // are tapped more, and the button that brings them more still while they are hidden.
  const full = rec.w.storage.quota !== null;
  const likely = b => (PLAYER_PAGE_WEIGHTS[b.act] ?? 1) * (!full ? 1 : STEPPERS.has(b.act) ? 4 : b.act === 'edit' && !p.editing ? 3 : 1);
  return press(rec, r.weighted(usable.map(b => [likely(b), b])));
}

// With `viewer`, a step is the viewer's whenever the viewer has something to do (viewerTurn). Without it, nothing
// here is drawn from the random numbers that was not drawn before the viewer had cases of its own.
async function playerSteps(rec, r, env, steps, viewer = false) {
  for (let n = 0; n < steps && !rec.cut; n++) {
    const i = rec.inside;     // of the page as it is now: a page that was opened again is another one
    if (viewer && await viewerTurn(rec, r, env)) continue;
    if (i.player.open) { await playerPageStep(rec, r, env); continue; }
    if (r.chance(0.015)) {
      // The page goes away and comes back.
      if (r.chance(0.8)) await rec.step({ op: 'pagehide' }, () => rec.w.pagehide());
      await rec.load();
      continue;
    }
    // A série that was started is ended again before long: these cases are about the other player.
    if (rec.routine.st && r.chance(0.3)) {
      await rec.step({ op: 'r', act: 'exit' }, () => { rec.f.routine.exports.routineControl('exit'); });
      continue;
    }
    const next = r.weighted([[10, 'card'], [6, 'open'], [2.5, 'filter'], [3, 'pref'], [1.5, 'quick'], [1, 'data'], [1, 'time'], [0.7, 'tab'], [0.4, 'routine']]);
    const showing = rec.gridShowing();
    if ((next === 'card' || next === 'filter') && !showing) {
      // The grid is not on the screen: back to its tab, as a person would go.
      if (rec.tabsShowing()) await tab(rec, 'exercises'); else await passTime(rec, r);
    } else if (next === 'card') {
      // A tap on a tile: the player goes through the tiles that show, from that one on. Often one
      // of the last, so that the list comes to its end, and often one that is logged a lot.
      const list = i.filteredList().map(e => e.id);
      if (!list.length) throw new Error('a filter of the Exercises screen shows no tile at all');
      const favorites = env.favorites.filter(id => list.includes(id));
      const ex = r.weighted([[4, r.pick(list)], [4, list[list.length - 1 - r.int(Math.min(3, list.length))]], [favorites.length ? 3 : 0, favorites.length ? r.pick(favorites) : null]]);
      const view = rec.viewEl();
      await rec.step({ op: 'g', act: 'card', ex }, () => {
        rec.w.page.fire(view, 'click', click(view, { '.gcard[data-ex]': { dataset: { ex } } }));
        return `${rec.text(JSON.stringify(i.player.list))}@${i.player.idx}`;
      });
    } else if (next === 'open') {
      // A list no filter makes: one exercise, the same one twice, 24 and 25 (from 25 on the marks stand close).
      const length = r.weighted([[3, 1], [5, r.between(2, 4)], [2, r.between(5, 12)], [1.5, r.pick([24, 25, 26])]]);
      const ids = r.chance(0.4) ? Array.from({ length }, () => r.pick(env.favorites)) : Array.from({ length }, () => r.pick(env.ids));
      const idx = r.weighted([[6, 0], [3, ids.length - 1], [2, r.int(ids.length)]]);
      await rec.step({ op: 'open', list: ids, idx }, () => { i.openPlayer(ids, idx); });
    } else if (next === 'filter') {
      const cats = ['all', ...Object.keys(env.data.CATS)];
      const groups = readChips(i.subchipsInner(), 'group').map(c => c[0]);
      const view = rec.viewEl();
      if (groups.length && r.chance(0.6)) {
        const id = r.pick(groups);
        await rec.step({ op: 'g', act: 'group', id }, () => { rec.w.page.fire(view, 'click', click(view, { '.chip': { dataset: { group: id } } })); });
      } else {
        const id = r.pick(cats);
        await rec.step({ op: 'g', act: 'cat', id }, () => { rec.w.page.fire(view, 'click', click(view, { '.chip': { dataset: { cat: id } } })); });
      }
    } else if (next === 'pref') {
      // Before the player opens: what it will find stored for an exercise it is likely to show.
      const ex = r.chance(0.7) ? r.pick(env.favorites) : r.pick(env.ids);
      const patch = r.chance(0.7) ? oddPrefs(r, 3) : somePref(r, env);
      delete patch._ts;
      await rec.step({ op: 'setPref', ex, patch }, () => { rec.store.setPref(ex, rec.w.value(JSON.stringify(patch))); });
    } else if (next === 'quick') {
      const ex = r.pick(env.favorites);
      await rec.step({ op: 'quickLog', ex }, () => { i.quickLog(env.byId[ex]); });
    } else if (next === 'data') {
      await r.weighted(DATA_STEPS)(rec, r, env);
    } else if (next === 'time') {
      await passTime(rec, r);
    } else if (next === 'tab') {
      if (rec.tabsShowing()) await tab(rec, r.pick(['exercises', 'routine', 'history']));
    } else {
      // A série of the routine, which goes on under the player.
      await routineStep(rec, r, env);
    }
  }
}

async function playerCase(classic, r, env, id, options) {
  const rec = new Recording(classic, r, env, id, { app: true, ...options });
  if (r.chance(0.35)) {
    // From the start, a few of the exercises that are logged most carry values that only an edited backup file could hold.
    const prefs = rec.stored('prefs');
    const mine = prefs && typeof prefs === 'object' && !Array.isArray(prefs) ? prefs : {};
    for (const ex of r.shuffle(env.favorites).slice(0, r.between(1, 3))) mine[ex] = { ...(mine[ex] && typeof mine[ex] === 'object' ? mine[ex] : {}), ...oddPrefs(r, 3) };
    const text = JSON.stringify(mine);
    rec.initial['exercises.prefs'] = text;
    rec.w.storage.map.set('exercises.prefs', text);
  }
  await rec.load();
  if (!rec.cut && !rec.gridShowing()) throw new Error(`${id}: the page has started and the stand-in shows no grid`);
  await playerSteps(rec, r, env, r.between(25, 80));
  return rec.finish();
}

// ————— family V: the image viewer —————

// Windows the viewer's cases are in, [width, height] in CSS pixels: phones held upright, tablets
// both ways, desktop windows, and a few that the figure just fits or just does not fill. Each is
// at least as high as the figure is in it (see the top of this file, and zoomIn).
const WINDOWS = [[390, 844], [320, 568], [414, 896], [600, 600], [768, 1024], [820, 1180], [1024, 768], [1280, 800], [1920, 1080], [767, 769], [391, 845]];

// Where the cross stands: 38 pixels across, 14 from the top and from the right edge (.v-close in
// css/style.css, on a device without a notch). It is round, and a finger on its corners is beside it.
const crossOf = width => ({ x: width - 14 - 19, y: 14 + 19, r: 19 });

/** A number of pixels inside a window of `most`: whole, a half, hundredths, or as fine as numbers go. */
function someCoord(r, most) {
  return r.weighted([[4, r.between(0, most - 1)], [2, r.between(0, most - 1) + 0.5], [3, Math.round(r.float() * (most - 1) * 100) / 100], [1, r.float() * (most - 1)]]);
}

/**
 * How far from the cross's box a finger has to come down to be the viewer's
 * in every browser. A browser takes a finger beside a button for one on it:
 * Chromium up to 10 px beside the cross for a fingertip and up to 16 px for
 * the widest finger it knows of. Whose finger it is in between is the
 * browser's to say and not the classic app's, so no case goes there.
 */
const BESIDE_THE_CROSS = 20;

/**
 * Where a finger can come down: inside the window, and not on the cross or
 * beside it, which takes its own taps. A screen says where a finger is in
 * single precision, so that is what a place is given in.
 */
function landing(rec, p) {
  const c = crossOf(rec.w.width);
  const x = Math.min(Math.max(p.x, 0), rec.w.width - 0.25);
  let y = Math.min(Math.max(p.y, 0), rec.w.height - 0.25);
  if (Math.abs(x - c.x) <= c.r + BESIDE_THE_CROSS && Math.abs(y - c.y) <= c.r + BESIDE_THE_CROSS) y = c.y + c.r + BESIDE_THE_CROSS + 1;
  return { x: Math.fround(x), y: Math.fround(y) };
}

/** A place in the window that is not on the cross, nor beside it. */
function somePlace(r, rec) {
  const c = crossOf(rec.w.width);
  for (;;) {
    const p = { x: someCoord(r, rec.w.width), y: someCoord(r, rec.w.height) };
    if (Math.abs(p.x - c.x) > c.r + BESIDE_THE_CROSS || Math.abs(p.y - c.y) > c.r + BESIDE_THE_CROSS) return p;
  }
}

/** A place on the cross, well inside its round edge. `at` is asked when the tap comes: the window may have changed by then. */
function onTheCross(r, rec) {
  const angle = r.float() * 2 * Math.PI;
  const out = r.float() * 13;
  return rec2 => {
    const c = crossOf(rec2.w.width);
    return { x: Math.round((c.x + Math.cos(angle) * out) * 10) / 10, y: Math.round((c.y + Math.sin(angle) * out) * 10) / 10 };
  };
}

/** A place near another one, which may lie outside the window: a finger that the viewer holds is followed there. */
const beside = (r, p, most) => ({ x: p.x + (r.float() * 2 - 1) * most, y: p.y + (r.float() * 2 - 1) * most });

/** One event of a finger, as the viewer's listeners see it. */
function fingerEvent(type, f, p, onCross = false) {
  return { type, pointerId: f, clientX: p.x, clientY: p.y, target: { closest: selector => (onCross && selector === '[data-v="close"]' ? {} : null) }, preventDefault() {} };
}

/**
 * A step that sends the viewer something, `pause` ms after the step before.
 *
 * The classic app measures its figure without asking whether it has one.
 * With the viewer closed and a finger of it still down, it has none: the
 * listener ends there with an error, which a browser notes and forgets. The
 * step is then marked `broke`, and what the listener did before it stays done.
 */
function viewerEvent(rec, op, pause, send) {
  rec.pause = pause;
  return rec.step(op, () => {
    try {
      send();
    } catch (e) {
      if (e?.name !== 'TypeError' || !/getBoundingClientRect/.test(e.message) || !rec.w.page.viewer.hidden) throw e;
      op.broke = 1;
    }
  });
}

/** A tap on the figure of the exercise on screen, which opens the viewer. `pause`: how long after the step before, or null for as chance has it. */
async function zoomIn(rec, pause = null) {
  const el = rec.playerEl();
  const op = { op: 'p', act: 'zoom' };
  rec.pause = pause;
  await rec.step(op, () => {
    if (!rec.playerButtons().some(b => b.act === 'zoom')) { op.absent = true; return; }
    rec.w.page.fire(el, 'click', click(el, playerHit({ act: 'zoom' })));
    const figure = rec.w.page.viewer.figure;
    if (figure.offsetHeight > rec.w.height) throw new Error(`the figure is ${figure.offsetHeight} high in a window of ${rec.w.height}: the viewer's cases stay away from that`);
    // How large the figure is by itself, which a screen learns when the picture has arrived.
    op.nat = figure.natural;
  });
}

/**
 * Does one thing that was planned, if it can still be done. Answers false
 * where it cannot, and then no step was taken: a finger that is to move has
 * lifted meanwhile, or the viewer has closed before a new finger came.
 *
 * Time passes before the event (`pause`), and in that time the viewer can
 * close by itself. So what needs the viewer on the screen looks again at
 * the moment it is sent, and is marked absent if the viewer is gone: a
 * browser sends that finger to whatever lies under it.
 */
async function viewerDo(rec, item) {
  const page = rec.w.page;
  const v = page.viewer;
  const pause = typeof item.pause === 'function' ? item.pause(rec) : item.pause ?? 0;
  const where = typeof item.at === 'function' ? item.at(rec) : item.at;
  // A finger that comes down, and a mouse that passes, are in the window. A finger that is held is
  // followed wherever it goes. The wheel says where it turned in whole pixels.
  const at = !where ? where
    : item.act === 'down' || item.act === 'stray' ? landing(rec, where)
      : item.act === 'wheel' ? { x: Math.trunc(where.x), y: Math.trunc(where.y) }
        : { x: Math.fround(where.x), y: Math.fround(where.y) };
  switch (item.act) {
    case 'down': {
      if (v.hidden || rec.fingers.has(item.f)) return false;
      const op = { op: 'v', act: 'down', f: item.f, x: at.x, y: at.y };
      await viewerEvent(rec, op, pause, () => {
        if (v.hidden) { op.absent = true; return; }
        rec.fingers.set(item.f, at);
        page.fire(v.el, 'pointerdown', fingerEvent('pointerdown', item.f, at));
      });
      return true;
    }
    case 'move': case 'up': case 'cancel': {
      if (!rec.fingers.has(item.f)) return false;
      const to = at ?? rec.fingers.get(item.f);
      const type = item.act === 'move' ? 'pointermove' : item.act === 'up' ? 'pointerup' : 'pointercancel';
      await viewerEvent(rec, { op: 'v', act: item.act, f: item.f, x: to.x, y: to.y }, pause, () => {
        if (item.act === 'move') rec.fingers.set(item.f, to); else rec.fingers.delete(item.f);
        page.fire(v.el, type, fingerEvent(type, item.f, to));
      });
      return true;
    }
    case 'stray': {
      // A pointer the viewer does not hold: a mouse that passes over it, or one that lifts after
      // going down somewhere else. It reaches the viewer only while the viewer is on the screen.
      if (v.hidden) return false;
      const type = item.kind === 'move' ? 'pointermove' : 'pointerup';
      const op = { op: 'v', act: item.kind, f: 9, x: at.x, y: at.y };
      await viewerEvent(rec, op, pause, () => {
        if (v.hidden) { op.absent = true; return; }
        page.fire(v.el, type, fingerEvent(type, 9, at));
      });
      return true;
    }
    case 'zoom':
      // The figure on the player's page again, right after the viewer has closed.
      if (!v.hidden || rec.fingers.size || !rec.inside.player.open) return false;
      await zoomIn(rec, pause);
      return true;
    case 'wheel': {
      if (v.hidden) return false;
      // How far the wheel turned comes in single precision as well.
      const op = { op: 'v', act: 'wheel', ctrl: item.ctrl ? 1 : 0, dy: Math.fround(item.dy), x: at.x, y: at.y };
      await viewerEvent(rec, op, pause, () => {
        if (v.hidden) { op.absent = true; return; }
        page.fire(v.el, 'wheel', { ...fingerEvent('wheel', 0, at), ctrlKey: !!item.ctrl, deltaY: op.dy });
      });
      return true;
    }
    case 'cross': {
      // A tap on the cross is all that a browser sends for it: the finger down, up, and the click.
      if (v.hidden) return false;
      const op = { op: 'v', act: 'close', x: at.x, y: at.y };
      await viewerEvent(rec, op, pause, () => {
        if (v.hidden) { op.absent = true; return; }
        page.fire(v.el, 'pointerdown', fingerEvent('pointerdown', 8, at, true));
        page.fire(v.el, 'pointerup', fingerEvent('pointerup', 8, at, true));
        page.fire(v.el, 'click', fingerEvent('click', 8, at, true));
      });
      return true;
    }
    case 'escape':
      await viewerEvent(rec, { op: 'key', key: 'Escape' }, pause, () => { rec.w.key('Escape'); });
      return true;
    case 'resize':
      await viewerEvent(rec, { op: 'resize', w: item.w, h: item.h }, pause, () => { rec.w.resize(item.w, item.h); });
      return true;
    case 'wait':
      await rec.step({ op: 'advance', ms: item.ms }, () => rec.w.advance(item.ms));
      return true;
    default:
      throw new Error(`nothing planned is called ${item.act}`);
  }
}

/**
 * Plans the next gesture as the events a browser sends for it, one step
 * each: `rec.plan`. A tap is a finger down and up, a double tap is two of
 * them, a pinch is two fingers that go down, move in turn and lift.
 *
 * What decides in the classic app is when the last finger lifts: within
 * 300 ms of the tap before it is a double tap, and 300 ms after a single
 * tap the viewer closes, unless it is zoomed. So the times between the
 * events are chosen here and not left to chance, and often to the very
 * millisecond on which that turns.
 */
function planGesture(rec, r) {
  const state = rec.inside.vw;
  const zoomed = state.s > 1.01;
  const free = [1, 2, 3, 4].filter(f => !rec.fingers.has(f));
  const quick = () => r.weighted([[5, 0], [4, r.between(1, 40)], [2, r.between(40, 200)], [0.4, r.between(200, 600)]]);
  const between = () => r.weighted([[3, r.between(0, 80)], [3, r.between(80, 280)], [2, r.between(300, 700)], [1, r.between(700, 3000)]]);
  // Lifts so that the tap before it is 299, 300 or 301 ms old: the last moment of a double tap, and the first that is none.
  const onTheEdge = add => rec2 => Math.max(0, rec2.inside.vw.lastTap + 300 + add - rec2.w.now);
  const lift = () => (r.chance(0.2) ? onTheEdge(r.pick([-1, 0, 1])) : quick());
  const tap = (f, p, first = between()) => [
    { act: 'down', f, at: p, pause: first },
    { act: 'up', f, at: r.chance(0.7) ? p : beside(r, p, 3), pause: lift() },
  ];
  const plan = rec.plan;
  const f = free[0];
  const p = somePlace(r, rec);

  // With a keyboard at hand, Escape can come while a finger is down. The viewer closes under the
  // finger, and what the finger does after that still reaches the viewer.
  const escapeUnderIt = () => { if (r.chance(0.04)) plan.push({ act: 'escape', pause: quick() }); };
  const kind = f === undefined ? 'rest' : r.weighted(zoomed ? [
    [30, 'drag'], [18, 'pinch'], [12, 'double'], [14, 'wheel'], [8, 'tap'], [3, 'cross'], [2, 'escape'], [5, 'rest'], [2, 'resize'], [2, 'cancel'], [2, 'stray'], [1.5, 'again'],
  ] : [
    [28, 'double'], [24, 'pinch'], [15, 'wheel'], [7, 'tap'], [6, 'drag'], [3, 'cross'], [2, 'escape'], [7, 'rest'], [2, 'resize'], [2, 'cancel'], [2, 'stray'], [2.5, 'again'],
  ]);

  if (kind === 'tap') {
    plan.push(...tap(f, p));
  } else if (kind === 'double') {
    // The second tap anywhere: the classic app asks when it came and not where.
    const second = r.chance(0.7) ? beside(r, p, 12) : somePlace(r, rec);
    const [down, up] = tap(f, second, r.weighted([[5, r.between(0, 120)], [3, r.between(120, 280)], [1, r.between(280, 420)]]));
    plan.push(...tap(f, p), down);
    escapeUnderIt();
    plan.push(up);
  } else if (kind === 'again') {
    // A tap, and before its 300 ms are over the viewer is closed another way and opened again.
    // The classic app goes on waiting: the viewer that was just opened closes by itself, and a
    // tap on it that comes in time is taken for the second of two.
    const soon = () => r.between(0, 110);
    plan.push(...tap(f, p), r.chance(0.5) ? { act: 'escape', pause: soon() } : { act: 'cross', at: onTheCross(r, rec), pause: soon() }, { act: 'zoom', pause: soon() });
    if (r.chance(0.6)) plan.push(...tap(f, somePlace(r, rec), r.weighted([[3, soon()], [1, r.between(110, 400)]])));
    else if (r.chance(0.5)) plan.push({ act: 'wait', ms: r.between(100, 400) });
  } else if (kind === 'drag') {
    plan.push({ act: 'down', f, at: p, pause: between() });
    escapeUnderIt();
    let at = p;
    for (let n = r.weighted([[2, 0], [3, 1], [4, r.between(2, 4)], [1, r.between(5, 9)]]); n > 0; n--) {
      // Up to four pixels a finger has not moved. Then a little further, across the picture, or off the screen.
      const far = r.weighted([[2, () => r.pick([0, 0.5, 2, 3.5, 4, 4.5, 5]) * r.pick([1, -1])], [5, () => r.between(-150, 150)], [1.5, () => r.between(-1800, 1800)]]);
      at = { x: at.x + far(), y: at.y + far() };
      plan.push({ act: 'move', f, at, pause: quick() });
    }
    plan.push({ act: 'up', f, at: r.chance(0.8) ? at : beside(r, at, 3), pause: lift() });
  } else if (kind === 'pinch') {
    const g = free[1] ?? f;
    const q = r.chance(0.02) ? p : somePlace(r, rec);       // rarely both on one spot, which no hand does
    plan.push({ act: 'down', f, at: p, pause: between() }, { act: 'down', f: g, at: q, pause: quick() });
    escapeUnderIt();
    // One finger moves at a time, away from the other or towards it, by a factor.
    const stretch = which => rec2 => {
      const [mine, other] = which === f ? [rec2.fingers.get(f), rec2.fingers.get(g)] : [rec2.fingers.get(g), rec2.fingers.get(f)];
      if (!mine || !other) return mine ?? other ?? p;
      const together = mine.x === other.x && mine.y === other.y;
      // Two fingers on one spot are no distance apart, and the classic app divides by it. Where
      // that has come about, the fingers often stay there for one more event.
      const k = together && r.chance(0.4) ? 1
        : r.weighted([[4, 1.05 + r.float() * 0.6], [4, 0.5 + r.float() * 0.45], [1.2, 2 + r.float() * 3], [1.2, 0.05 + r.float() * 0.35], [0.3, 0], [0.25, 1]]);
      // A pressure that changes moves a finger nowhere, and a browser says so all the same.
      if (k === 1) return mine;
      if (k === 0) return other;
      const from = together ? { x: other.x + r.between(20, 200), y: other.y + r.between(-200, 200) } : mine;
      const turn = (r.float() * 2 - 1) * 12;
      return { x: other.x + (from.x - other.x) * k + turn, y: other.y + (from.y - other.y) * k - turn };
    };
    const moves = r.weighted([[1, 0], [3, r.between(1, 2)], [5, r.between(3, 6)], [1, r.between(7, 12)]]);
    for (let n = 0; n < moves; n++) plan.push({ act: 'move', f: r.chance(0.5) ? f : g, at: stretch(r.chance(0.5) ? f : g), pause: quick() });
    if (free[2] !== undefined && r.chance(0.12)) {
      // A third finger comes down. The classic app then does nothing until one of the three lifts.
      const h = free[2];
      plan.push({ act: 'down', f: h, at: somePlace(r, rec), pause: quick() }, { act: 'move', f: r.pick([f, g, h]), at: rec2 => beside(r, rec2.fingers.get(f) ?? p, 60), pause: quick() });
      for (const x of r.shuffle([f, g, h])) plan.push({ act: 'up', f: x, pause: lift() }, ...(r.chance(0.4) ? [{ act: 'move', f: r.pick([f, g, h]), at: rec2 => beside(r, rec2.fingers.get(f) ?? rec2.fingers.get(g) ?? p, 40), pause: quick() }] : []));
    } else {
      const [first, last] = r.chance(0.5) ? [f, g] : [g, f];
      plan.push({ act: 'up', f: first, pause: quick() });
      // The finger that stays may move on. Nothing follows it: a drag begins with a finger that comes down alone.
      if (r.chance(0.3)) plan.push({ act: 'move', f: last, at: rec2 => beside(r, rec2.fingers.get(last) ?? p, 80), pause: quick() });
      plan.push({ act: 'up', f: last, pause: lift() });
    }
  } else if (kind === 'wheel') {
    // Two fingers spreading on a trackpad arrive as the wheel with ctrl: small steps, many of them. A mouse sends large ones.
    const sign = r.chance(0.6) ? -1 : 1;
    const step = () => r.weighted([[4, Math.round(r.float() * 3000) / 100], [3, r.between(30, 120)], [1, r.between(180, 900)], [0.5, 0], [0.5, 180]]);
    const turns = r.between(1, 5);
    for (let n = 0; n < turns; n++) {
      plan.push({ act: 'wheel', ctrl: !r.chance(0.12), dy: (r.chance(0.85) ? sign : -sign) * step(), at: r.chance(0.8) ? p : somePlace(r, rec), pause: n ? quick() : between() });
    }
  } else if (kind === 'cross') {
    plan.push({ act: 'cross', at: onTheCross(r, rec), pause: between() });
  } else if (kind === 'escape') {
    plan.push({ act: 'escape', pause: between() });
  } else if (kind === 'resize') {
    const [w, h] = r.pick(WINDOWS.filter(([ww, hh]) => ww !== rec.w.width || hh !== rec.w.height));
    plan.push({ act: 'resize', w, h, pause: between() });
  } else if (kind === 'cancel') {
    // The system takes the fingers away, as when a call comes in: every one of them at once.
    const g = free[1];
    plan.push({ act: 'down', f, at: p, pause: between() });
    if (g !== undefined && r.chance(0.5)) plan.push({ act: 'down', f: g, at: somePlace(r, rec), pause: quick() });
    if (r.chance(0.5)) plan.push({ act: 'move', f, at: beside(r, p, 60), pause: quick() });
    plan.push({ act: 'cancel', f, pause: quick() });
    if (g !== undefined) plan.push({ act: 'cancel', f: g, pause: 0 });
  } else if (kind === 'stray') {
    plan.push({ act: 'stray', kind: r.pick(['move', 'move', 'up']), at: p, pause: between() });
  } else {
    plan.push({ act: 'wait', ms: r.weighted([[4, r.between(1, 250)], [3, r.between(250, 320)], [3, r.between(320, 2500)], [1, r.between(2500, 20000)]]) });
  }
}

/** One step of the viewer: the next event of the gesture that was begun, or the first of a new one. */
async function viewerStep(rec, r, env) {
  for (let tries = 0; tries < 3; tries++) {
    while (rec.plan.length) if (await viewerDo(rec, rec.plan.shift())) return;
    const v = rec.w.page.viewer;
    if (v.hidden) {
      // The viewer closed under a finger that it holds. The finger may move, and it lifts.
      if (!rec.fingers.size) break;
      for (const f of r.shuffle([...rec.fingers.keys()])) {
        if (r.chance(0.4)) rec.plan.push({ act: 'move', f, at: rec2 => beside(r, rec2.fingers.get(f), 50), pause: r.between(0, 120) });
        rec.plan.push({ act: r.chance(0.1) ? 'cancel' : 'up', f, pause: r.weighted([[4, r.between(0, 150)], [3, r.between(150, 420)], [1, r.between(420, 2000)]]) });
      }
    } else if (r.chance(0.06)) {
      // Something else happens meanwhile: time passes with the phone locked, or what is stored changes.
      if (r.chance(0.6)) { await passTime(rec, r); return; }
      const p = rec.inside.player;
      const ex = p.open ? p.list[p.idx] : r.pick(env.favorites);
      const patch = { mode: r.pick(['reps', 'time']) };
      await rec.step({ op: 'setPref', ex, patch }, () => { rec.store.setPref(ex, rec.w.value(JSON.stringify(patch))); });
      return;
    } else {
      planGesture(rec, r);
    }
  }
  await passTime(rec, r);
}

/**
 * In the viewer's cases: is this step the viewer's? It is while the viewer
 * is open, while a finger that it holds is still down, and, with the player
 * open, when the figure on the player's page is tapped now.
 */
async function viewerTurn(rec, r, env) {
  const v = rec.w.page.viewer;
  if (!v.hidden || rec.fingers.size || rec.plan.length) { await viewerStep(rec, r, env); return true; }
  if (r.chance(0.02)) {
    // Escape with no viewer open is for History's sheet, and there is none either. And a phone is turned at any time.
    if (r.chance(0.5)) await viewerDo(rec, { act: 'escape', pause: null });
    else { const [w, h] = r.pick(WINDOWS); await viewerDo(rec, { act: 'resize', w, h, pause: null }); }
    return true;
  }
  if (!rec.inside.player.open) return false;
  // The figure stands on the page of an exercise. After the last exercise there is none to tap.
  const shows = rec.playerButtons().some(b => b.act === 'zoom');
  if (!r.chance(shows ? 0.3 : 0.06)) return false;
  await zoomIn(rec);
  return true;
}

/** Not every device is a phone held upright: nearly half of the viewer's cases run in another window, from their start. */
function anotherWindow(rec, r) {
  if (!r.chance(0.45)) return;
  const [w, h] = r.pick(WINDOWS);
  rec.case.window = [w, h];
  rec.w.width = w;
  rec.w.height = h;
}

async function viewerCase(classic, r, env, id, options) {
  const rec = new Recording(classic, r, env, id, { app: true, viewer: true, ...options });
  anotherWindow(rec, r);
  await rec.load();
  if (!rec.cut && !rec.gridShowing()) throw new Error(`${id}: the page has started and the stand-in shows no grid`);
  await playerSteps(rec, r, env, r.between(40, 110), true);
  return rec.finish();
}

// ————— the whole Corpo routine —————

// ————— family R: the Routine screen —————

/** When a série was finished: as the app writes it, and as only an edited backup file could say it. */
function someFinish(r, env) {
  return r.weighted([
    [8, env.now - r.int(20 * DAY)],
    // Where "today" turns into "yesterday", days into weeks, and weeks into months.
    [3, env.now - r.pick([0, 1, 60000, DAY - 1, DAY, DAY + 1, 6 * DAY, 7 * DAY, 10 * DAY, 29 * DAY, 30 * DAY, 45 * DAY, 400 * DAY])],
    // A moment that is still to come, one that is text, and what is no moment at all.
    [1.5, r.pick([env.now + r.between(1, 3 * DAY), String(env.now - r.int(9 * DAY)), true, [env.now - 2 * DAY], 'yesterday', {}, 1, -1, 12.5])],
    // And what reads as not finished.
    [0.7, r.pick([0, '', null, false])],
  ]);
}

/**
 * Where a série stands, as only an edited backup file could have left it:
 * a position that is text, a list or beyond the série, a phase that is
 * neither of the two, and time left that is text, more than a phase has,
 * or no time at all. The overview writes the position as it is stored, and
 * the clock counts with what is left as JavaScript does.
 */
function oddProgress(r, last) {
  const p = {};
  const at = r.between(0, last);
  const i = r.weighted([[4, at], [1, String(at)], [1, ` ${at} `], [1, [at]], [1, true], [1, last + r.between(1, 40)], [1, -r.between(1, 9)], [1, null], [1, undefined]]);
  if (i !== undefined) p.i = i;
  const phase = r.weighted([[6, r.pick(['hold', 'rest'])], [1, r.pick([null, 'weird', true, 5, 'Hold', ''])], [1, undefined]]);
  if (phase !== undefined) p.phase = phase;
  const remaining = r.weighted([
    [4, r.between(0, 60)], [1, r.pick(['12', ' 7', '1e1'])], [1.5, r.pick(['abc', {}, [1, 2]])], [1, r.pick([61, 75, 90, 200, 1e6])],
    [1, r.pick([-5, 0.4, 12.34, 59.5])], [1, r.pick([true, [7], false, ''])], [1, null], [1, undefined],
  ]);
  if (remaining !== undefined) p.remaining = remaining;
  // A rest that was saved on the last slot is left out: see the top of this file.
  const slot = Math.min(Math.max(i === undefined ? 0 : i, 0), last);
  if (slot === last && p.phase !== 'hold' && p.phase !== undefined) p.phase = 'hold';
  return p;
}

/** A série a few seconds before its end, or before the end of one of its last holds. */
function lateProgress(r, last) {
  const back = r.weighted([[6, 0], [2, 1], [1, 2]]);
  return { i: last - back, phase: back === 0 ? 'hold' : r.pick(['hold', 'rest']), remaining: r.between(1, 12) };
}

/**
 * What a case of the Routine screen finds stored for the routine: often a
 * série that stands a few seconds before its end, so that the case sees it
 * finish, and often every série done but one, so that it sees a cycle end
 * and the next one begin.
 */
function someRoutineState(r, env) {
  const state = {};
  if (r.chance(0.8)) {
    const p = {};
    for (const s of env.series) {
      const how = r.weighted([[4, 'none'], [2.5, 'some'], [3, 'late'], [2.2, 'odd'], [0.3, 'empty']]);
      if (how === 'some') p[s.id] = someProgress(r, s.last);
      else if (how === 'late') p[s.id] = lateProgress(r, s.last);
      else if (how === 'odd') p[s.id] = oddProgress(r, s.last);
      else if (how === 'empty') p[s.id] = r.pick([null, 0, '', 'x', 5, true, []]);
    }
    state.routine = p;
  }
  if (r.chance(0.7)) {
    const done = {};
    const how = r.weighted([[4, 'some'], [3, 'all but one'], [1.5, 'all']]);
    const spared = r.pick(env.series).id;
    for (const s of env.series) {
      const is = how === 'all' || (how === 'all but one' ? s.id !== spared : r.chance(0.35));
      if (is) done[s.id] = someFinish(r, env);
    }
    state.routineDone = done;
    // The série that is not done is the one to finish.
    if (how === 'all but one' && r.chance(0.7)) {
      state.routine = { ...(state.routine ?? {}), [spared]: lateProgress(r, env.series.find(s => s.id === spared).last) };
    }
  }
  return state;
}

/**
 * A tap on one of the routine's buttons that the page shows: on its own screen, or in the bar. Whether the
 * button is still there is asked at the moment of the tap. The last hold of a série that ends in the step's
 * wait takes the bar's buttons away, and a finger that comes down then finds none of them: such a step is
 * marked absent and nothing is sent.
 */
async function tapRoutine(rec, b) {
  const op = { op: 'r', act: b.act };
  if (b.s) op.s = b.s;
  if (rec.verbose) op.via = b.where;
  return rec.step(op, () => {
    if (!rec.routineButtons().some(x => x.act === b.act && x.s === b.s && x.where === b.where)) { op.absent = true; return; }
    const hit = { 'button[data-r]': { dataset: { r: b.act, s: b.s } } };
    if (b.where === 'view') rec.viewEl().onclick(click(rec.viewEl(), hit));
    else rec.w.page.fire(rec.w.page.tabBar, 'click', click(rec.w.page.tabBar, hit));
  });
}

/**
 * Time passes on the Routine screen. While a série runs: a few ticks of the
 * clock, on to the end of the phase and a little past it, through several
 * phases, or with the phone asleep. With nothing running: a moment, hours,
 * or days, which is what turns a card's "today" into "3d ago" once the
 * screen is drawn again.
 */
async function routineTime(rec, r, bent = null) {
  const R = rec.routine;
  if (R.st?.running) {
    // A clock that was stored as no time at all has no end: the case waits as if it were just over.
    const toEnd = Number.isFinite(R.endAt) ? Math.max(0, R.endAt - rec.w.now) : 0;
    const kind = bent ?? r.weighted([[10, 'ticks'], [5, 'end'], [1.5, 'on'], [2, 'asleep'], [0.4, 'night']]);
    if (kind === 'asleep' || kind === 'night') {
      const ms = kind === 'night' ? r.between(1, 30) * 3600000 : r.weighted([[4, r.between(5000, 40000)], [4, r.between(40000, 130000)]]);
      return rec.step({ op: 'sleep', ms }, () => rec.w.sleep(ms));
    }
    const ms = kind === 'ticks' ? r.weighted([[4, r.between(1, 300)], [5, r.between(300, 3000)], [2, r.between(3000, 20000)]])
      : kind === 'end' ? toEnd + r.between(0, 700)
      : toEnd + r.between(20000, 150000);
    // Never through days: a clock that was stored with no end in sight ticks four times a second all the way.
    return rec.step({ op: 'advance', ms: Math.min(ms, 240000) }, () => rec.w.advance(Math.min(ms, 240000)));
  }
  const kind = r.weighted([[5, 'moment'], [2, 'hours'], [2.5, 'days']]);
  if (kind === 'moment') {
    const ms = r.between(1, 5000);
    return rec.step({ op: 'advance', ms }, () => rec.w.advance(ms));
  }
  const ms = kind === 'hours' ? r.between(1, 30) * 3600000 : r.weighted([[3, r.between(1, 8)], [2, r.between(8, 45)], [1, r.between(45, 500)]]) * DAY - r.int(DAY);
  return rec.step({ op: 'sleep', ms }, () => rec.w.sleep(ms));
}

/**
 * Something of today's log is swiped away on the History screen, the
 * Routine tab is tapped, and the Undo in the message at the foot is pressed
 * while it still shows. The classic app's Undo draws History wherever the
 * app is by then: over the routine's screen, with the Routine tab still the
 * chosen one.
 */
async function undoOverTheRoutine(rec, r, env) {
  await tab(rec, 'history');
  const from = existing(rec, 'log').filter(e => typeof e.d === 'string' && typeof e.ex === 'string' && !e.d.includes(':') && !e.ex.includes(':'));
  if (!from.length) return tab(rec, 'routine');
  const e = r.pick(from);
  const target = r.chance(0.3) ? `day:${e.d}` : `ex:${e.d}:${e.ex}`;
  rec.w.page.lastUndo = null;
  const done = await rec.step({ op: 'del', target }, () => { rec.inside.deleteTarget(target); });
  const run = done && rec.w.page.lastUndo;
  rec.undo = null;
  await tab(rec, 'routine');
  if (run && r.chance(0.85)) await rec.step({ op: 'undo', from: done.index }, () => { run(); });
}

// How often each of the routine's buttons is the one that is tapped, of those the page shows.
const ROUTINE_TAPS = { start: 4, resume: 8, overview: 5, playpause: 9, skip: 7, back: 3, exit: 3 };

/** One step of a case on the Routine screen. */
async function routineScreenStep(rec, r, env) {
  const i = rec.inside;
  const R = rec.routine;
  const live = !!R.st;
  const directly = () => {
    // The function the buttons call, called without a button: whatever the page shows.
    const act = r.weighted([[4, 'start'], [5, 'resume'], [3, 'playpause'], [3, 'skip'], [2, 'back'], [2, 'exit'], [live ? 1.5 : 3, 'overview']]);
    const op = { op: 'r', act };
    if (act === 'start' || act === 'resume') op.s = r.chance(0.93) ? r.pick(env.series).id : 'nope';
    return rec.step(op, () => { rec.f.routine.exports.routineControl(act, op.s); });
  };
  // While a série is live the bar holds no tabs, and a tap where one was does nothing. What the bar holds is
  // asked at the moment of the tap and not before the step's wait: a série that ends in that wait brings the
  // tabs back, and a finger that comes down then finds one.
  const tapATab = name => {
    const bar = rec.w.page.tabBar;
    const op = { op: 'tab', name };
    return rec.step(op, () => {
      if (!rec.tabsShowing()) { op.absent = true; return; }
      rec.w.page.fire(bar, 'click', click(bar, { 'button[data-tab]': { dataset: { tab: name } } }));
    });
  };

  if (i.state.tab !== 'routine') {
    // Mostly straight back to the routine's own screen.
    const roll = r.float();
    if (roll < 0.75) return tapATab('routine');
    if (roll < 0.85) return routineTime(rec, r);
    if (roll < 0.92) return directly();
    const inBar = rec.routineButtons();
    return inBar.length ? tapRoutine(rec, r.weighted(inBar.map(b => [ROUTINE_TAPS[b.act] ?? 1, b]))) : scrollStep(rec, r);
  }

  const roll = r.float();
  if (roll < 0.03) {
    const state = rec.w.page.visibility === 'visible' ? 'hidden' : 'visible';
    return rec.step({ op: 'vis', state }, () => rec.w.visibility(state));
  }
  if (roll < 0.06) return r.weighted(DATA_STEPS)(rec, r, env);
  if (roll < 0.085 && !live) return undoOverTheRoutine(rec, r, env);
  if (roll < 0.125 && (!live || r.chance(0.3))) return tapATab(r.weighted([[3, 'routine'], [1, 'exercises'], [1, 'history']]));
  if (roll < 0.19) return directly();

  // Another screen was drawn over this one. A person taps the tab again, which puts it right.
  if (rec.routinePage() === 'over' && r.chance(0.6)) return tapATab('routine');

  const buttons = rec.routineButtons();
  if (live) {
    const st = R.st;
    const lastHold = st.running && st.phase === 'hold' && st.i >= R.active.slots.length - 1;
    // Now and then a finger is on its way when the série ends: the wait before the tap is what is left of the
    // last hold and a moment more. By then the bar's buttons have gone and the tabs are back, so a tap on a
    // button finds nothing, and a tap on a tab finds one.
    const toEnd = lastHold && Number.isFinite(R.endAt) ? Math.max(0, R.endAt - rec.w.now) : Infinity;
    if (toEnd < 90000 && r.chance(0.12)) {
      const inBar = buttons.filter(b => b.where === 'bar');
      rec.pause = toEnd + r.between(1, 600);
      return inBar.length && r.chance(0.5)
        ? tapRoutine(rec, r.weighted(inBar.map(b => [ROUTINE_TAPS[b.act] ?? 1, b])))
        : tapATab(r.weighted([[3, 'routine'], [1, 'exercises'], [1, 'history']]));
    }
    // On its last hold a série is mostly left to finish.
    if (lastHold && r.chance(0.6)) return routineTime(rec, r, 'end');
    if (!buttons.length || r.chance(st.running ? 0.45 : 0.15)) return routineTime(rec, r);
    return tapRoutine(rec, r.weighted(buttons.map(b => [ROUTINE_TAPS[b.act] ?? 1, b])));
  }
  if (!buttons.length || r.chance(0.2)) return routineTime(rec, r);
  // The série that stands on its last slot is the one to carry on, more often than not.
  const late = b => {
    const s = R.SERIES.find(x => x.id === b.s);
    const p = s && R.progress[s.id];
    return b.act === 'resume' && p && typeof p === 'object' && Number(p.i) >= s.slots.length - 1 ? 3 : 1;
  };
  return tapRoutine(rec, r.weighted(buttons.map(b => [(ROUTINE_TAPS[b.act] ?? 1) * late(b), b])));
}

async function routineSteps(rec, r, env, steps) {
  for (let n = 0; n < steps && !rec.cut; n++) {
    if (r.chance(0.02)) {
      // The page goes away and comes back, and the série is carried on from what was saved.
      if (r.chance(0.8)) await rec.step({ op: 'pagehide' }, () => rec.w.pagehide());
      if (r.chance(0.3)) {
        const ms = r.chance(0.5) ? r.between(400, 60000) : 3600000 * r.between(1, 30);
        await rec.step({ op: 'sleep', ms }, () => rec.w.sleep(ms));
      }
      await rec.load();
      continue;
    }
    await routineScreenStep(rec, r, env);
  }
}

async function routineCase(classic, r, env, id, options) {
  const rec = new Recording(classic, r, env, id, { app: true, ...options });
  for (const [k, v] of Object.entries(someRoutineState(r, env))) {
    const text = JSON.stringify(v);
    rec.initial[`exercises.${k}`] = text;
    rec.w.storage.map.set(`exercises.${k}`, text);
  }
  await rec.load();
  await routineSteps(rec, r, env, r.between(25, 80));
  return rec.finish();
}

// ————— family L: the History screen —————

// A day as only an edited backup file could hold it, or a device whose calendar stood wrong. The classic app takes
// a day apart at its hyphens and hands the three numbers to JavaScript's calendar, which counts on from a month or a
// day that does not exist, and takes a year below 100 for one of the last century.
const ODD_DAYS = [
  'x', '', '2026-13-45', '2025-02-30', '2026-7-4', '2026-07', '2026--07', '2026-1e1-5', ' 2026-07-04', '2026-07-04T10', '2026-07-4.7',
  'Infinity-1-1', '275760-09-12', '275760-09-14', '2031-05-05', '20260704', '2026-00-10', '2026-07-00', '2026-07-32', '2026-12-25-9', 'today',
];
// Days so long ago that the heat map has thousands of weeks. Rare, because each of its squares is read and compared.
const ANCIENT_DAYS = ['0-1-1', '99-12-31', '1999-12-31', '1970-01-01'];

// What a set can hold that the app never writes. Sums and ranges are JavaScript's: a text is joined on in one place and counted in the next.
const ODD_SETS = {
  v: ['12', ' 7', '1e1', 'many', '', null, true, [8], [1, 2], {}, 0, -3, 2.5, 0.1, 1e21, 123456.789, undefined],
  w: ['42.5', ' 40 ', 'heavy', true, [40], {}, 0.1 + 0.2, -5, 1e6, 1234.5678, '0', '', 0.04],
  mode: ['weird', undefined, null, 'Reps', '', 'time'],
  ex: [7, null, undefined, 'x|y'],
};

/** The groups of the catalog that a session is made of: the séries of the gym, the blocks of stretching, and calisthenics. */
function groupsOf(env) {
  if (!env.groups) {
    const by = new Map();
    for (const e of env.data.EXERCISES) {
      const key = `${e.cat}:${e.group ?? ''}`;
      if (!by.has(key)) by.set(key, []);
      by.get(key).push(e);
    }
    env.groups = [...by.values()];
  }
  return env.groups;
}

/**
 * The log of somebody who trains, with one session for each number of days
 * ago in `back`: a série or two, or blocks of stretching, a few sets of
 * each exercise, and weights that climb. Some of the new weights were set
 * by hand first, which leaves a record of its own. Gives { log, wlog }.
 */
function someSessions(r, env, back) {
  const log = [];
  const wlog = [];
  const weighs = {};
  const groups = groupsOf(env);
  // Most people have a few séries that they come back to.
  const own = r.shuffle(groups).slice(0, r.between(2, 5));
  for (const days of [...back].sort((a, b) => b - a)) {
    let t = env.now - days * DAY - r.weighted([[3, r.int(3 * 3600000)], [1, r.int(20 * 3600000)]]);
    const d = someDay(r, env, t);
    const start = log.length;
    for (const group of r.shuffle(own).slice(0, r.weighted([[6, 1], [3, 2], [1, 3]]))) {
      const chosen = r.shuffle(group).slice(0, r.between(1, 4));
      // Now and then one of them is come back to at the end.
      if (r.chance(0.12)) chosen.push(chosen[0]);
      for (const info of chosen) {
        const mode = r.chance(0.93) ? info.mode : r.pick(['reps', 'time']);
        const v = mode === 'reps' ? r.weighted([[3, info.mode === 'reps' ? info.target : 10], [2, r.between(3, 20)]]) : r.pick([30, 45, 60, 60, 90, 3600]);
        const e = { ex: info.id, mode, v };
        if (info.weight !== undefined && r.chance(0.95)) {
          const from = weighs[info.id] ?? info.weight;
          const to = r.chance(0.3) ? Math.max(0, from + r.pick([-5, -1, 0.5, 1, 1, 2.5, 2.5, 5])) : from;
          if (to !== from && r.chance(0.5)) wlog.push({ t: t - 1000, d, ex: info.id, from, to });
          weighs[info.id] = to;
          if (to) e.w = to;
        }
        const sets = r.weighted([[6, info.sets ?? 3], [2, 1], [2, r.between(1, 4)]]);
        // One tap logs all the sets of an exercise at once. Some people log each as it is done.
        const apart = r.chance(0.2) ? r.between(50000, 200000) : 1;
        for (let i = 0; i < sets; i++) {
          const one = { t: t + i * apart, d, ...e };
          // Now and then the sets of an exercise are not alike.
          if (r.chance(0.08)) one.v += r.pick([-2, -1, 1, 2]);
          if (one.w && r.chance(0.04)) one.w += r.pick([-2.5, 2.5]);
          if (r.chance(0.015)) Object.assign(one, one.mode === 'reps' ? { mode: 'time', v: r.pick([30, 45, 60]) } : { mode: 'reps', v: r.pick([8, 10, 12]) });
          log.push(one);
        }
        t += (sets - 1) * apart + r.between(60000, 600000);
      }
    }
    // The heat map changes its shade after 11 sets and after 23.
    if (r.chance(0.12) && log.length > start) {
      const wanted = r.pick([11, 12, 23, 24]);
      while (log.length - start < wanted) log.push({ ...log[log.length - 1], t: log[log.length - 1].t + 1 });
      log.length = start + wanted;
    }
  }
  log.sort((a, b) => a.t - b.t);
  wlog.sort((a, b) => a.t - b.t);
  return { log, wlog };
}

/** Some numbers of days ago, each once: `n` of them within the last `most`. */
function someDaysAgo(r, n, most) {
  const out = new Set();
  for (let i = 0; i < n; i++) out.add(r.between(0, most));
  return [...out];
}

/** What a case of the History screen finds stored: { log, wlog, deleted }, or null to leave it as it came (initialState). */
function someHistoryState(r, env) {
  const how = r.weighted([[30, 'weeks'], [16, 'months'], [6, 'years'], [12, 'few'], [8, 'weights'], [5, 'nothing'], [18, 'as it comes']]);
  if (how === 'as it comes') return null;
  let back = [];
  if (how === 'weeks') {
    // A row of days without a gap, up to today or yesterday, and both sides of the seven days that the third tile counts.
    const from = r.pick([0, 0, 1, 1, 2]);
    back = [...Array.from({ length: r.between(0, 8) }, (_, i) => from + i), ...someDaysAgo(r, r.between(2, 9), 60), ...(r.chance(0.5) ? [6, 7] : [])];
  } else if (how === 'months') back = someDaysAgo(r, r.between(10, 38), 250);
  else if (how === 'years') back = someDaysAgo(r, r.between(35, 60), 900);
  else if (how === 'few') back = someDaysAgo(r, r.between(1, 4), r.pick([3, 40, 400]));
  // Another device logged on a day that has not begun here: further east, or with a clock that runs ahead.
  if (back.length && r.chance(0.1)) back.push(...r.pick([[-1], [-1], [-2], [-1, -4], [-9]]));
  const { log, wlog } = someSessions(r, env, [...new Set(back)]);
  if (how === 'weights') wlog.push(...someWeightLog(r, env, r.between(1, 14)));
  else if (how !== 'nothing' && r.chance(0.4)) wlog.push(...someWeightLog(r, env, r.between(1, 6)));
  // A list in which every weight change was deleted again.
  if (how === 'nothing' && r.chance(0.5)) wlog.push(...someWeightLog(r, env, 4).map(({ t, d, ex }) => ({ t, d, ex, deleted: true })));
  // Several weights changed on one day: the heat map's other scale changes its shade after one and after three.
  if (how !== 'nothing' && r.chance(0.35)) {
    const t = env.now - r.int(30 * DAY);
    const d = dayOf(env, t);
    for (const ex of r.shuffle(env.gym).slice(0, r.pick([1, 2, 3, 4, 5]))) {
      const from = someWeight(r, env.byId[ex]);
      wlog.push({ t: t + wlog.length, d, ex, from, to: r.chance(0.1) ? from + 0.04 : from + r.pick([-5, -2.5, 1, 2.5, 7.25]) });
    }
  }
  if (r.chance(0.22)) {
    // What only an edited backup file could hold, in a few places.
    for (let i = r.between(1, 5); i > 0; i--) {
      const list = wlog.length && r.chance(0.3) ? wlog : log;
      if (!list.length) break;
      const e = r.pick(list);
      if (r.chance(0.35)) {
        const day = r.chance(0.02) ? r.pick(ANCIENT_DAYS) : r.pick(ODD_DAYS);
        // A whole day of it, or one entry.
        for (const x of r.chance(0.5) ? list.filter(o => o.d === e.d) : [e]) x.d = day;
      } else if (list === wlog) {
        e[r.pick(['from', 'to'])] = r.pick([...ODD_SETS.w, null, undefined]);
      } else {
        const what = r.weighted([[4, 'v'], [4, 'w'], [2, 'mode'], [1, 'ex']]);
        const value = r.pick(ODD_SETS[what]);
        for (const x of r.chance(0.5) ? list.filter(o => o.d === e.d && o.ex === e.ex) : [e]) x[what] = value;
      }
    }
  }
  wlog.sort((a, b) => a.t - b.t);
  return { log, wlog, deleted: someDeleted(r, env, log) };
}

/** The address of a thing that can be deleted, unless the classic app could not find it by that address: its parts are held apart by colons. */
const nameable = e => typeof e.d === 'string' && typeof e.ex === 'string' && !e.d.includes(':') && !e.ex.includes(':');

/** Everything that can be tapped on the History screen, read from the HTML the classic app drew. */
function historyButtons(rec) {
  if (rec.inside.state.tab !== 'history') return { days: [], deletes: [], rows: [], acts: [] };
  const html = String(rec.viewEl().innerHTML);
  const every = pattern => [...html.matchAll(pattern)].map(m => m[1]);
  return { days: every(/ data-day="([^"]*)"/g), deletes: every(/ data-del="([^"]*)"/g), rows: every(/ data-xrow="([^"]*)"/g), acts: every(/<button\b[^>]* data-act="([\w-]+)"/g) };
}

/** The rows of the History screen that can be pulled aside, from the top: [the address of what each is about, how many with the same one stand above it]. */
const swipeable = deletes => deletes.map((address, i) => [address, deletes.slice(0, i).filter(a => a === address).length]);

/** What the classic app finds under a tap on a row that can be pulled aside: its day, its exercise, or nothing in the list of weight changes. */
function onRow(rec, address) {
  const [kind, d, ex] = address.split(':');
  if (kind === 'day') return { '[data-day]': { dataset: { day: d } } };
  return historyButtons(rec).rows.includes(`${d}|${ex}`) ? { '[data-xrow]': { dataset: { xrow: `${d}|${ex}` } } } : {};
}

/**
 * The tap that the classic app swallows. It takes the first click after a
 * pull for the one that a browser sends when a mouse lets go of the row. A
 * finger that has pulled sends none (tests/chromium-touch.cjs), so what is
 * swallowed then is the next tap on the screen, wherever it lands: on the
 * delete button that the pull has just uncovered, more often than not. v2
 * swallows none, and is told of none.
 */
async function lostTap(rec) {
  if (!rec.inside.swipeJustDragged) return;
  const aside = rec.rowAside();
  const op = { op: 'h', act: 'lost', ...(aside ? { target: aside[0], nth: aside[1] } : {}) };
  await rec.step(op, () => {
    const view = rec.viewEl();
    // On the delete button, or where no row lies aside, on the first tile. Any other tap would do something as well, if it were taken.
    rec.w.page.fire(view, 'click', aside
      ? click(view, { '.swipe-del': {}, '.swipe-del[data-del]': { dataset: { del: aside[0] } } }, rec.w.page.rows.at(aside[0], aside[1]).row)
      : click(view, { 'button[data-act]': { dataset: { act: 'weights' } } }));
    if (rec.inside.swipeJustDragged) throw new Error('a tap after a pull was not swallowed');
  });
}

/**
 * A finger or a mouse pulls at a row of the History screen. It comes down at
 * `from`, goes along `path`, and lifts ("up"), or the browser takes it away
 * ("cancel"), as it does with a finger that turns out to be scrolling. On the
 * way the screen can be drawn again ("draw"), as when a sync brings
 * something. The answer says which row lay aside, and how far, after each of
 * these.
 */
async function pullRow(rec, [address, nth], { by, from, path, end }) {
  const op = { op: 'h', act: 'swipe', target: address, nth, by, from, path, end };
  return rec.step(op, () => {
    if (historyButtons(rec).deletes.filter(a => a === address).length <= nth) { op.absent = true; return undefined; }
    const view = rec.viewEl();
    const { row, body } = rec.w.page.rows.at(address, nth);
    const under = onRow(rec, address);
    const stood = [];
    const hears = (type, [x, y]) => {
      rec.w.page.fire(view, type, { type, target: { closest: selector => (selector === '.swipe-body' ? body : null), row }, clientX: x, clientY: y });
      stood.push(rec.rowAside());
    };
    hears('pointerdown', from);
    let at = from;
    for (const p of path) {
      if (p === 'draw') {
        rec.inside.renderHistory();
        stood.push(rec.rowAside());
      } else hears('pointermove', at = p);
    }
    hears(end === 'up' ? 'pointerup' : 'pointercancel', at);
    // The mouse lets go, and the browser sends its click, which the classic app swallows.
    if (by === 'mouse') rec.w.page.fire(view, 'click', click(view, under, row));
    // The check in a browser asks whether the page still waits for a click.
    if (rec.verbose) op.waits = rec.inside.swipeJustDragged ? 1 : 0;
    return JSON.stringify(stood);
  });
}

/**
 * What a finger or a mouse does to a row: { by, from, path, end } for
 * pullRow. Places are as a browser says them, in single precision for a
 * finger and whole pixels for a mouse.
 *
 * @param aside the row lies aside already. It is not let go a little further to
 *   the right then: the classic app takes it back there, and v2 leaves it.
 */
function somePull(r, aside) {
  const kind = r.weighted(aside
    ? [[6, 'left'], [3, 'far'], [2, 'back'], [1.5, 'scroll'], [1, 'still']]
    : [[10, 'far'], [3, 'short'], [1, 'left'], [2, 'back'], [1.5, 'scroll'], [1.5, 'slanted'], [1, 'even'], [1, 'still']]);
  // Up or down first, and hardly at all, are a finger's: a mouse that lets go there has tapped the row.
  const by = kind === 'scroll' || kind === 'still' || r.chance(0.65) ? 'finger' : 'mouse';
  const n = by === 'finger' ? Math.fround : Math.round;
  const from = [n(r.between(440, 1200) / 4), n(r.between(1600, 2800) / 4)];
  // How far from there the finger goes, point by point: [to the right, down].
  const way = [];
  const wobble = () => r.float() * 16 - 8;
  const sign = () => r.pick([-1, 1]);
  const go = (dx, dy = wobble()) => { way.push([dx, dy]); };
  const towards = (dx, most = 3) => {
    const [x] = way[way.length - 1] ?? [0];
    for (let i = r.between(0, most), k = i; k > 0; k--) go(x + (dx - x) * (1 - k / (i + 1)));
    go(dx);
  };
  if (r.chance(0.3)) go(r.float() * 7);
  if (kind === 'far') towards(r.weighted([[aside ? 0 : 1, 34.25], [1, 35], [1, 76], [1, 90], [6, 36 + r.float() * 100]]));
  if (kind === 'short') towards(r.weighted([[1, 8], [1, 34], [1, 33.75], [4, 8 + r.float() * 26]]));
  if (kind === 'left') towards(-r.weighted([[1, 8], [5, 8 + r.float() * 80]]));
  if (kind === 'back') {
    towards(40 + r.float() * 90);
    towards(aside ? r.pick([-1, -20, 36, 60]) : r.pick([34, 20, 0, -15, 40]));
  }
  if (kind === 'slanted' || kind === 'even') {
    const dx = sign() * r.between(11, 30);
    go(dx, sign() * (kind === 'even' ? Math.abs(dx) : r.between(10, Math.abs(dx) - 1) + (by === 'finger' ? r.float() : 0)));
    towards(r.pick([-20, 20, 50, 80]));
  }
  if (kind === 'scroll') {
    const dy = r.pick([10.25, 11, 14, 40]);
    go(r.pick([0, 5, 7.75, 10, dy - 0.25]) * sign(), dy * sign());
    towards(60);
  }
  if (kind === 'still') for (let i = r.between(0, 3); i > 0; i--) go(sign() * r.pick([0, 3, 7.75, r.float() * 7.9]), sign() * r.pick([0, 4, 10, r.float() * 10]));
  const path = way.map(([dx, dy]) => [n(from[0] + dx), n(from[1] + dy)]);
  if (by === 'finger' && r.chance(0.06)) path.splice(r.between(0, path.length), 0, 'draw');
  const taken = kind === 'scroll' || kind === 'still' || (by === 'finger' && r.chance(0.12));
  return { by, from, path, end: taken ? 'cancel' : 'up' };
}

/** The sheet of an exercise lies over the screen. */
const sheetShowing = rec => rec.sheetEl().hidden === false;

/**
 * A tap on the History screen: on a day ("day"), on the tile for the weight
 * changes ("weights"), on the gear ("gear"), on Settings' way back ("back"),
 * on an exercise of the open day ("row"), on the button that a row shows
 * while it lies aside ("del"), or where there is no button ("beside"), which
 * can be on a row all the same, in the list of weight changes. Whether it is
 * there is asked at the moment of the tap. If it is not, the step is marked
 * absent and nothing is sent.
 *
 * @param address what is tapped: a day, an exercise of a day, or a row
 * @param nth how many rows with that address stand above the one that is meant
 */
async function tapHistory(rec, act, address, nth = 0) {
  await lostTap(rec);
  const op = { op: 'h', act };
  if (act === 'day') op.d = address;
  if (act === 'row') op.r = address;
  if (act === 'del' || (act === 'beside' && address)) { op.target = address; op.nth = nth; }
  if (act === 'del') rec.w.page.lastUndo = null;
  const done = await rec.step(op, async () => {
    // The gear and the way back put the page to its top. For 140 ms after a tab has put it where it was left, the
    // classic app would put it there again: the cases wait that out, as they do before a scroll.
    if ((act === 'gear' || act === 'back') && rec.inside.restoringScroll) await rec.w.advance(141);
    const { days, deletes, rows, acts } = historyButtons(rec);
    const view = rec.viewEl();
    // The row that the tap is on, for one that can be pulled aside. The head of the open day cannot.
    const row = target => (deletes.filter(a => a === target).length > nth ? rec.w.page.rows.at(target, nth).row : null);
    const lies = rec.rowAside();
    const tap = (hits, on = null) => {
      const stood = rec.w.scrollY;
      rec.w.page.fire(view, 'click', click(view, hits, on));
      // A page that is put somewhere else hears of it, as it does when a finger has moved it.
      if (rec.w.scrollY !== stood) rec.w.scroll(rec.w.scrollY);
    };
    if (act === 'day' && days.includes(address)) tap({ '[data-day]': { dataset: { day: address } } }, row(`day:${address}`));
    else if (act === 'row' && rows.includes(address)) tap({ '[data-xrow]': { dataset: { xrow: address } } }, row(`ex:${address.replace('|', ':')}`));
    else if (act === 'del' && lies && lies[0] === address && lies[1] === nth) tap({ '.swipe-del': {}, '.swipe-del[data-del]': { dataset: { del: address } } }, row(address));
    else if (act === 'beside' && (!address || (row(address) && !Object.keys(onRow(rec, address)).length))) tap({}, address ? row(address) : null);
    else if (act === 'weights' && acts.includes('weights')) tap({ 'button[data-act]': { dataset: { act: 'weights' } } });
    else if (act === 'gear' && acts.includes('gear')) tap({ 'button[data-act]': { dataset: { act: 'gear' } } });
    else if (act === 'back' && acts.includes('h-back')) tap({ 'button[data-act]': { dataset: { act: 'h-back' } } });
    else op.absent = true;
  });
  // A delete that removed something shows a toast with Undo, which stays until something else is said.
  if (act === 'del' && done) rec.undo = rec.w.page.lastUndo ? { from: done.index, run: rec.w.page.lastUndo } : null;
  return done;
}

/**
 * A tap on the sheet of an exercise: on its cross ("sclose"), beside its
 * card ("sbeside"), on the card where there is no button ("scard"), on "Open
 * exercise" ("sopen") or on its bin ("sdel").
 */
async function tapSheet(rec, act) {
  const op = { op: 'h', act };
  if (act === 'sdel') rec.w.page.lastUndo = null;
  const done = await rec.step(op, () => {
    if (!sheetShowing(rec)) { op.absent = true; return undefined; }
    const el = rec.sheetEl();
    const card = { '.sh-card': {} };
    const button = sh => ({ ...card, '[data-sh]': { dataset: { sh } } });
    const hits = { sclose: button('close'), sbeside: {}, scard: card, sopen: button('open'), sdel: button('del') }[act];
    rec.w.page.fire(el, 'click', click(el, hits));
    // The list the player was given, and where in it the player stands.
    return act === 'sopen' ? `${rec.text(JSON.stringify(rec.inside.player.list))}@${rec.inside.player.idx}` : undefined;
  });
  if (act === 'sdel' && done) rec.undo = rec.w.page.lastUndo ? { from: done.index, run: rec.w.page.lastUndo } : null;
  return done;
}

/** One step while the sheet of an exercise lies over everything: a tap on it, Escape, or something that happens by itself. */
async function sheetStep(rec, r, env) {
  const { d, exId } = rec.inside.sheetFor;
  const roll = r.float();
  if (roll < 0.1) {
    // Its sets go, or some are added, as by another device: the sheet says what it said.
    const pred = { d, ex: exId };
    if (r.chance(0.5)) return rec.step({ op: 'deleteEntries', ...pred }, () => rec.text(JSON.stringify(rec.store.deleteEntries(x => x.d === d && x.ex === exId))));
    const info = env.byId[exId] ?? r.pick(r.pick(groupsOf(env)));
    const entry = { ex: info.id, mode: info.mode, v: info.target };
    return rec.step({ op: 'logSets', entry, n: 1 }, () => { rec.store.logSets(rec.w.value(JSON.stringify(entry)), 1); });
  }
  if (roll < 0.17) return passTime(rec, r);
  if (roll < 0.25) return rec.step({ op: 'key', key: 'Escape' }, () => { rec.w.key('Escape'); });
  // The classic app's player breaks on an exercise that is not in the catalog, also when it only comes to one on the way.
  // And it breaks where nothing is left of the day.
  const list = existing(rec, 'log').filter(e => e.d === d).map(e => e.ex);
  const opens = list.length > 0 && list.every(id => typeof id === 'string' && env.byId[id]) && env.byId[exId];
  return tapSheet(rec, r.weighted([[4, 'sclose'], [2, 'sbeside'], [0.8, 'scard'], [opens ? 4 : 0, 'sopen'], [2.5, 'sdel']]));
}

/** The Undo in the message at the foot, for the last thing that was deleted. */
async function undoDelete(rec) {
  const { from, run } = rec.undo;
  rec.undo = null;
  await rec.step({ op: 'undo', from }, () => { run(); });
}

/** One step while a row of the History screen lies aside, with its delete button uncovered. */
async function rowStep(rec, r) {
  const [address, nth] = rec.rowAside();
  const { days, deletes, rows } = historyButtons(rec);
  const others = swipeable(deletes).filter(([a, k]) => a !== address || k !== nth);
  const kind = r.weighted([[26, 'del'], [3, 'itself'], [3, 'another'], [1, 'beside'], [3, 'pull'], [others.length ? 1.5 : 0, 'pull another'], [0.6, 'theme'], [1, 'scroll'], [0.4, 'gear']]);
  if (kind === 'del') {
    const done = await tapHistory(rec, 'del', address, nth);
    if (rec.undo && r.chance(0.35)) return undoDelete(rec);
    return done;
  }
  if (kind === 'itself') {
    // The row goes back, and nothing opens.
    const [what, d, ex] = address.split(':');
    if (what === 'day') return tapHistory(rec, 'day', d);
    if (rows.includes(`${d}|${ex}`)) return tapHistory(rec, 'row', `${d}|${ex}`);
    return tapHistory(rec, 'beside', address, nth);
  }
  if (kind === 'another') {
    // It goes back, and what was tapped does what it always does.
    const plain = rows.filter(x => x.split('|').length === 2);
    if (days.length) return plain.length && r.chance(0.5) ? tapHistory(rec, 'row', r.pick(plain)) : tapHistory(rec, 'day', r.pick(days));
    return others.length && r.chance(0.6) ? tapHistory(rec, 'beside', ...r.pick(others)) : tapHistory(rec, 'weights');
  }
  if (kind === 'beside') return tapHistory(rec, 'beside');
  if (kind === 'pull') return pullRow(rec, [address, nth], somePull(r, true));
  if (kind === 'pull another') return pullRow(rec, r.pick(others), somePull(r, false));
  if (kind === 'theme') return themeButton(rec);
  if (kind === 'gear') return tapHistory(rec, 'gear');
  return scrollStep(rec, r);
}

/** One step of a case on the History screen. */
async function historyStep(rec, r, env) {
  const i = rec.inside;
  if (i.player.open) {
    // Closed under the History tab the player draws History again, with the sets that were logged in it.
    return r.chance(0.45) ? press(rec, { act: 'close' }) : playerStep(rec, r, env);
  }
  if (sheetShowing(rec)) return sheetStep(rec, r, env);
  const roll = r.float();
  if (rec.undo && r.chance(0.22)) return undoDelete(rec);
  if (i.state.tab !== 'history') {
    if (!rec.tabsShowing()) return rec.step({ op: 'r', act: 'exit' }, () => { rec.f.routine.exports.routineControl('exit'); });
    if (roll < 0.72) return tab(rec, 'history');
    if (roll < 0.8) return tab(rec, r.pick(['exercises', 'routine']));
    if (roll < 0.87) return scrollStep(rec, r);
    if (roll < 0.91) return r.chance(0.2) ? tapSheet(rec, 'sclose') : tapHistory(rec, r.pick(['weights', 'gear', 'back', 'day']), dayOf(env, rec.w.now));
    return rec.gridShowing() ? gridStep(rec, r, env) : passTime(rec, r);
  }

  if (rec.rowAside() && r.chance(0.8)) return rowStep(rec, r);
  if (roll < 0.05) return r.weighted(DATA_STEPS)(rec, r, env);
  if (roll < 0.1) {
    // Something is logged while the screen stands there, as by another device: it shows when the screen is drawn again.
    const info = r.pick(r.pick(groupsOf(env)));
    const entry = { ex: info.id, mode: info.mode, v: info.target };
    if (info.weight !== undefined) entry.w = info.weight + r.pick([0, 0, 2.5, -2.5]);
    await rec.step({ op: 'logSets', entry, n: info.sets ?? 3 }, () => { rec.store.logSets(rec.w.value(JSON.stringify(entry)), info.sets ?? 3); });
    return r.chance(0.6) ? tab(rec, 'history') : null;
  }
  if (roll < 0.17) {
    // Time goes by, often past midnight: what was "Today" is "Yesterday" once the screen is drawn again.
    const ms = r.weighted([[4, r.between(1, 90000)], [3, r.between(1, 30) * 3600000], [2, r.between(1, 9) * DAY - r.int(DAY)], [1, r.between(10, 70) * DAY]]);
    await rec.step({ op: 'sleep', ms }, () => rec.w.sleep(ms));
    return r.chance(0.6) ? tab(rec, 'history') : null;
  }
  if (roll < 0.22) return scrollStep(rec, r);
  if (roll < 0.27) return tab(rec, 'history');
  if (roll < 0.31) return tab(rec, r.pick(['exercises', 'routine']));
  if (roll < 0.325) {
    if (historyButtons(rec).acts.includes('theme')) return themeButton(rec);
    // Settings has three buttons for it in place of the one, and they call this.
    const to = r.pick(['auto', 'light', 'dark']);
    return rec.step({ op: 'theme', to }, () => { i.setTheme(to); });
  }
  if (roll < 0.34) {
    const ex = r.pick(env.favorites);
    return rec.step({ op: 'quickLog', ex }, () => { rec.inside.quickLog(env.byId[ex]); });
  }

  const { days, deletes, acts, ...at } = historyButtons(rec);
  // The classic app takes the address of an exercise apart at its bar, and cannot find one that has a bar in its name.
  const rows = at.rows.filter(x => x.split('|').length === 2);
  if (roll < 0.365) {
    // What is not there now. Nothing may happen.
    const gone = existing(rec, 'log').filter(e => typeof e.d === 'string' && !days.includes(e.d)).map(e => e.d);
    const absent = [['day', gone.length && r.chance(0.6) ? r.pick(gone) : 'nope'], ...['weights', 'gear', 'back'].filter(a => !acts.includes(a === 'back' ? 'h-back' : a)).map(a => [a])];
    // An exercise of a day that is closed.
    const closed = existing(rec, 'log').filter(nameable).map(e => `${e.d}|${e.ex}`).filter(x => !at.rows.includes(x));
    if (closed.length) absent.push(['row', r.pick(closed)]);
    // The delete button of a row that lies where it belongs, or a row that has gone.
    const covered = swipeable(deletes).filter(([a, k]) => a !== rec.rowAside()?.[0] || k !== rec.rowAside()[1]);
    if (covered.length) absent.push(['del', ...r.pick(covered)]);
    const which = r.pick(absent);
    return r.chance(0.1) ? pullRow(rec, ['day:nope', 0], somePull(r, false)) : tapHistory(rec, ...which);
  }
  if (roll < 0.385) {
    // An exercise of a day is opened in the player, among the others of that day, as the sheet does.
    const e = existing(rec, 'log').filter(nameable).filter(x => env.byId[x.ex]);
    if (e.length) {
      const one = r.pick(e);
      const ids = [...new Set(e.filter(x => x.d === one.d).map(x => x.ex))];
      const idx = ids.indexOf(one.ex);
      return rec.step({ op: 'open', list: ids, idx }, () => { rec.inside.openPlayer(ids, idx); });
    }
  }
  if (acts.includes('h-back')) return r.chance(0.75) ? tapHistory(rec, 'back') : tab(rec, r.pick(['history', 'exercises']));

  const kind = r.weighted([[days.length ? 9 : 0, 'day'], [rows.length ? 9 : 0, 'row'], [deletes.length ? 14 : 0, 'pull'], [acts.includes('weights') ? (i.state.hView === 'weights' ? 5 : 3) : 0, 'weights'], [1.2, 'gear'], [0.3, 'beside'], [0.5, 'other del']]);
  // Mostly one of the days at the top of the list, and often the one that is open.
  if (kind === 'day') return tapHistory(rec, 'day', r.weighted([[5, r.pick(days.slice(0, 5))], [2, r.pick(days)], [days.includes(i.state.openDay) ? 3 : 0, i.state.openDay]]));
  if (kind === 'row') {
    const row = r.pick(rows);
    if (r.chance(0.06)) {
      // Its sets have gone while the screen stood there, as by another device: the row is still there, and nothing opens.
      const [d, ex] = row.split('|');
      await rec.step({ op: 'deleteEntries', d, ex }, () => rec.text(JSON.stringify(rec.store.deleteEntries(x => x.d === d && x.ex === ex))));
    }
    return tapHistory(rec, 'row', row);
  }
  if (kind === 'pull') {
    // At an exercise of the open day more often than at a whole day.
    const row = r.weighted(swipeable(deletes).map(row => [row[0].startsWith('day:') ? 1 : 3, row]));
    const lies = rec.rowAside();
    return pullRow(rec, row, somePull(r, lies !== null && lies[0] === row[0] && lies[1] === row[1]));
  }
  if (kind === 'beside') return tapHistory(rec, 'beside');
  if (kind === 'weights') return tapHistory(rec, 'weights');
  if (kind === 'gear') return tapHistory(rec, 'gear');
  // The function behind the delete button, called for something that no row on the screen is about.
  const from = existing(rec, r.pick(['log', 'wlog'])).filter(nameable);
  const e = from.length ? r.pick(from) : { d: dayOf(env, rec.w.now), ex: r.pick(env.favorites) };
  const target = r.pick([`day:${e.d}`, `ex:${e.d}:${e.ex}`, `wc:${e.d}:${e.ex}`]);
  rec.w.page.lastUndo = null;
  const done = await rec.step({ op: 'del', target }, () => { rec.inside.deleteTarget(target); });
  if (done) rec.undo = rec.w.page.lastUndo ? { from: done.index, run: rec.w.page.lastUndo } : null;
  return done;
}

async function historySteps(rec, r, env, steps) {
  for (let n = 0; n < steps && !rec.cut; n++) {
    if (r.chance(0.012)) {
      if (r.chance(0.8)) await rec.step({ op: 'pagehide' }, () => rec.w.pagehide());
      await rec.load();
      continue;
    }
    await historyStep(rec, r, env);
  }
}

async function historyCase(classic, r, env, id, options) {
  if (r.chance(0.3)) {
    // A zone whose clocks turn, and half the time within days of such a turn.
    env.zone = r.pick(TURNING_ZONES);
    env.turning = true;
    const near = turnsOf(env.zone).turns.map(([at]) => at).filter(at => at > Date.UTC(2024, 0, 1) && at < Date.UTC(2031, 0, 1));
    if (r.chance(0.6)) env.now = r.pick(near) + r.weighted([[3, r.int(9 * DAY)], [2, r.int(60 * DAY)], [1, r.between(-2, 2) * 3600000]]);
    if (r.chance(0.3)) {
      // Within an hour of midnight: a step of 24 hours over the turn is not a step to the next day then.
      const east = eastAt(env.zone, env.now) * 60000;
      env.now = Math.round((env.now + east) / DAY) * DAY - east + r.between(-3600000, 3600000);
    }
    env.offset = eastAt(env.zone, env.now);
  }
  const rec = new Recording(classic, r, env, id, { app: true, ...options });
  const state = someHistoryState(r, env);
  if (state) {
    for (const [k, v] of Object.entries(state)) {
      const key = `exercises.${k}`;
      if (v.length || r.chance(0.5)) rec.initial[key] = JSON.stringify(v); else delete rec.initial[key];
    }
    rec.w.storage.map.clear();
    for (const [k, v] of Object.entries(rec.initial)) rec.w.storage.map.set(k, v);
  }
  await rec.load();
  await historySteps(rec, r, env, r.between(30, 85));
  return rec.finish();
}

// ————— family D: Settings —————

const MINUTE = 60000;

/** How long ago something was, for a line that says so: around each length at which the classic app changes its words, and well inside of each. */
const someAgo = r => r.weighted([
  [3, r.int(40000)], [2, 30000 + r.pick([-1, 0, 1])], [4, r.between(1, 59) * MINUTE], [2, 59.5 * MINUTE + r.pick([-1, 0, 1])], [4, r.between(1, 23) * 3600000 + r.int(3600000)],
  [2, DAY - 30000 + r.pick([-1, 0, 1])], [3, r.between(1, 80) * DAY], [1, 400 * DAY], [1, -r.int(DAY)],
]);

/** What Settings say of sync: with whom this device syncs and when each was seen last, or nothing of it. */
function someConnection(r, env) {
  const out = {};
  const me = r.chance(0.85) ? { id: `me${r.int(1e6).toString(36)}`, name: r.pick(DEVICE_NAMES) } : null;
  if (me) out.device = me;
  if (r.chance(0.35)) return out;
  out.sync = { token: r.pick(['ghp_notARealToken', 'ghp_neitherIsThis0123456789']), gistId: r.pick([`${r.int(2 ** 31).toString(16)}${r.int(2 ** 31).toString(16)}`, `g${r.int(1e9).toString(16)}`, 'g1']), auto: true };
  if (r.chance(0.95)) out.sync.lastSync = r.chance(0.12) ? 0 : env.now - someAgo(r);
  const devices = {};
  const add = d => { devices[d.id] = d; };
  if (me && r.chance(0.85)) add({ ...me, seen: env.now - someAgo(r) });
  // Several of one name are told apart by a number. A name can hold the mark that ends a title in HTML.
  for (let n = r.weighted([[2, 0], [3, 1], [3, 2], [2, r.between(3, 6)]]); n > 0; n--) {
    const d = { id: `d${r.int(1e6).toString(36)}`, name: r.chance(0.5) ? 'iPhone' : r.pick([...DEVICE_NAMES, 'iPad "kitchen"']) };
    if (r.chance(0.94)) d.seen = env.now - someAgo(r);
    add(d);
  }
  if (Object.keys(devices).length || r.chance(0.5)) out.devices = devices;
  return out;
}

/** In place of what the classic app says of a file that is no JSON. It says what the browser found wrong with the text, and each browser says that in its own words. */
export const NO_JSON = "Import failed: (the browser's own words)";

const SETTINGS_ACTS = ['export', 'import', 'reset-weights', 'reset', 'theme-set', 'sync-code', 'sync-code-copy'];

/** What comes after a tap on a button of Settings, before anything else is done: the answer to its question, the file that is chosen, what the clipboard does. */
function someOutcome(rec, r, env, act) {
  if (act === 'theme-set') return { to: r.pick(SET_THEMES) };
  // While this device syncs, a reset of the weight changes is a matter of the gist as well: it is only asked about here.
  if (act === 'reset-weights') return { yes: !rec.sync.connected() && r.chance(0.8) };
  if (act === 'reset') return { yes: r.chance(0.7) };
  // The file is chosen, or the way to it is closed again.
  if (act === 'import') return { file: r.chance(0.9) ? someFile(rec, r, env) : null };
  // The clipboard takes the text. Or it refuses, and the browser copies what is selected on the page, or not even that.
  if (act === 'sync-code' || act === 'sync-code-copy') return { board: r.weighted([[6, 'takes it'], [1, 'by selection'], [2, 'refuses']]) };
  return {};
}

/** What the browser says is wrong with a text that is no JSON, or null: it is. */
function notJson(text) {
  try { JSON.parse(text); return null; } catch (err) { return err.message; }
}

/** The buttons that ask GitHub for something and wait for it. Each is switched off until then. */
const ASKS_GITHUB = ['sync-connect', 'sync-now', 'reset-weights'];

/**
 * A tap on a button of Settings, with what comes of it ({@link someOutcome}).
 * The step gives back what left the app: the file that was handed out, with
 * its name, the question that was asked, or what the clipboard holds.
 */
async function tapSettings(rec, act, outcome) {
  const op = { op: 'h', act, ...outcome };
  return rec.step(op, async () => {
    const w = rec.w;
    if (!historyButtons(rec).acts.includes(act)) { op.absent = true; return undefined; }
    // A button that is at work is switched off, and a browser sends no click to it.
    if (rec.tapped?.disabled && rec.tapped.dataset.act === act && rec.tapped.drawn === w.page.drawings) { op.off = true; return undefined; }
    Object.assign(w, {
      confirmAnswer: outcome.yes ?? null, confirmed: [], handedOut: null, copied: null,
      clipboard: outcome.board === 'takes it' ? 'takes it' : 'refuses', copiesSelection: outcome.board === 'by selection',
    });
    // The page as a whole hears the tap after the screen has: that is where a theme is chosen.
    const view = rec.viewEl();
    const tapped = button(w.page, { act, ...(outcome.to ? { theme: outcome.to } : {}) });
    if (w.network && ASKS_GITHUB.includes(act)) rec.tapped = tapped;
    w.page.typed = outcome.typed ?? null;
    const tap = click(view, { 'button[data-act]': tapped, [`[data-act="${act}"]`]: tapped });
    w.page.fire(view, 'click', tap);
    w.page.fire(w.page.document, 'click', tap, ['app']);
    await rec.classic.flush();
    w.page.typed = null;
    if (w.page.choosing !== (act === 'import')) throw new Error(`a tap on "${act}" ${w.page.choosing ? 'asks for a file' : 'asks for no file'}`);
    w.page.choosing = false;
    if (act === 'import' && outcome.file !== null) {
      w.page.fire(view, 'change', { type: 'change', target: { id: 'importFile', files: [{ text: async () => outcome.file }] } });
      await rec.classic.flush();
      const wrong = notJson(outcome.file);
      const said = w.page.said.at(-1);
      if (wrong !== null) {
        if (said !== `Import failed: ${wrong}`) throw new Error(`of a file that is no JSON the classic app says "${said}"`);
        w.page.said.splice(-1, 1, NO_JSON);
      } else if (!said?.startsWith('Backup imported') && !NOT_TAKEN.some(why => said === `Import failed: ${why}`)) {
        throw new Error(`of a file the classic app says "${said}"`);
      }
    }
    w.confirmAnswer = null;
    if (outcome.yes !== undefined && w.confirmed.length !== 1) throw new Error(`a tap on "${act}" asks ${w.confirmed.length} questions`);
    if (outcome.yes !== undefined) return w.confirmed[0];
    if (act === 'export') {
      if (w.handedOut?.type !== 'application/json' || w.blobs.size) throw new Error(`the export hands out ${JSON.stringify(w.handedOut)?.slice(0, 200)} and leaves ${w.blobs.size} addresses behind`);
      return rec.text(JSON.stringify([w.handedOut.name, w.handedOut.text]));
    }
    return outcome.board === undefined ? undefined : w.copied ?? 'nothing';
  });
}

/** One step of a case in Settings, or on the way there. */
async function settingsStep(rec, r, env) {
  const i = rec.inside;
  if (i.player.open) return press(rec, { act: 'close' });
  const roll = r.float();
  const what = r.pick(SETTINGS_ACTS);
  if (i.state.tab !== 'history') {
    if (roll < 0.08) return tapSettings(rec, what, someOutcome(rec, r, env, what));
    if (roll < 0.9) return tab(rec, 'history');
    return rec.gridShowing() ? gridStep(rec, r, env) : passTime(rec, r);
  }
  const { acts } = historyButtons(rec);
  if (!acts.includes('h-back')) {
    if (roll < 0.06) return tapSettings(rec, what, someOutcome(rec, r, env, what));
    if (roll < 0.14 && acts.includes('weights')) return tapHistory(rec, 'weights');
    if (roll < 0.2) return r.weighted(DATA_STEPS)(rec, r, env);
    return acts.includes('gear') ? tapHistory(rec, 'gear') : tab(rec, 'history');
  }

  if (roll < 0.06) return r.weighted(DATA_STEPS)(rec, r, env);
  if (roll < 0.14) {
    // Time goes by: "just now" is "3 min ago" once Settings are drawn again.
    const ms = r.weighted([[3, r.between(1, 90000)], [4, r.between(1, 90) * MINUTE], [3, r.between(1, 30) * 3600000], [1, r.between(1, 60) * DAY]]);
    await rec.step({ op: 'sleep', ms }, () => rec.w.sleep(ms));
    return r.chance(0.7) ? tab(rec, 'history') : null;
  }
  if (roll < 0.17) return scrollStep(rec, r);
  if (roll < 0.2) return tab(rec, r.pick(['history', 'exercises', 'routine']));
  if (roll < 0.25) return tapHistory(rec, 'back');
  // A set is logged and a sync comes in while Settings stand there: they say so at the next drawing.
  if (roll < 0.28) return rec.step({ op: 'quickLog', ex: env.favorites[0] }, () => { i.quickLog(env.byId[env.favorites[0]]); });
  const act = r.weighted([[7, 'export'], [11, 'import'], [7, 'reset-weights'], [3, 'reset'], [11, 'theme-set'], [acts.includes('sync-code') ? 11 : 0.8, 'sync-code'], [acts.includes('sync-code-copy') ? 12 : 0.6, 'sync-code-copy']]);
  return tapSettings(rec, act, someOutcome(rec, r, env, act));
}

async function settingsSteps(rec, r, env, steps) {
  for (let n = 0; n < steps && !rec.cut; n++) {
    if (r.chance(0.02)) await rec.load();
    else await settingsStep(rec, r, env);
  }
}

async function settingsCase(classic, r, env, id, options) {
  const rec = new Recording(classic, r, env, id, { app: true, ...options });
  const put = (k, v) => { if (v === undefined) delete rec.initial[`exercises.${k}`]; else rec.initial[`exercises.${k}`] = JSON.stringify(v); };
  const { device, sync, devices } = someConnection(r, env);
  put('device', device);
  put('sync', sync);
  put('devices', devices);
  // One set, which is written in the singular, and more than a thousand, whose number has a mark in it.
  const many = r.weighted([[10, null], [1.5, 1], [0.5, r.between(1000, 1100)]]);
  if (many) {
    const [one] = someLog(r, env, 1);
    if (one) put('log', Array.from({ length: many }, (_, n) => ({ ...one, t: one.t - n })));
  }
  if (r.chance(0.5)) put('settings', r.chance(0.8) ? { theme: r.pick(SET_THEMES) } : r.pick(ODD_SETTINGS));
  rec.w.storage.map.clear();
  for (const [k, v] of Object.entries(rec.initial)) rec.w.storage.map.set(k, v);
  await rec.load();
  await settingsSteps(rec, r, env, r.between(20, 60));
  return rec.finish();
}

// ————— family N: sync through a gist —————

const SYNC_FILE = 'exercises-sync.json';

/** Where GitHub has the whole of a file of which its answer holds only how it begins. */
const RAW = 'https://gist.githubusercontent.com/somebody/';

/**
 * GitHub, as much of it as the app knows: one account with its token, and
 * its gists, each with the text of the shared file or with null where it
 * holds something else. It answers a request as GitHub does
 * (docs.github.com/en/rest/gists/gists). An answer is written into the case, so
 * whoever replays the case needs none of this.
 */
class GitHub {
  constructor(token) {
    this.token = token;
    this.gists = new Map();
    this.made = 0;
  }

  /** What GitHub says of a gist. In a list it says of a file that it is there and not what is in it. */
  about(id, { whole = true, cut = null } = {}) {
    const text = this.gists.get(id);
    if (text === null) return { id, public: false, files: { 'notes.md': { filename: 'notes.md', ...(whole ? { truncated: false, content: '# Notes' } : {}) } } };
    const file = { filename: SYNC_FILE, raw_url: `${RAW}${id}/raw/${SYNC_FILE}`, size: text.length };
    return { id, public: false, files: { [SYNC_FILE]: whole ? { ...file, truncated: cut !== null, content: cut === null ? text : text.slice(0, cut) } : file } };
  }

  /** The answer to a request, { status, text }. `cut` is how much of the file an answer about one gist holds, or null for all of it. */
  answer([method, url, headers, body], cut) {
    const say = (status, what) => ({ status, text: JSON.stringify(what) });
    if (url.startsWith(RAW)) return { status: 200, text: this.gists.get(url.slice(RAW.length).split('/')[0]) };
    if (!headers.some(([name, value]) => name === 'Authorization' && value === `Bearer ${this.token}`)) return say(401, { message: 'Bad credentials', status: '401' });
    const written = () => JSON.parse(body).files[SYNC_FILE].content;
    const path = url.replace('https://api.github.com', '');
    if (method === 'GET' && path === '/gists?per_page=100') return say(200, [...this.gists.keys()].map(id => this.about(id, { whole: false })));
    if (method === 'POST' && path === '/gists') {
      const id = `made${++this.made}`;
      // The newest one is the first in a list.
      this.gists = new Map([[id, written()], ...this.gists]);
      return say(201, this.about(id, { whole: false }));
    }
    const id = path.replace('/gists/', '');
    if (!this.gists.has(id)) return say(404, { message: 'Not Found', status: '404' });
    if (method === 'PATCH') this.gists.set(id, written());
    else if (method !== 'GET') throw new Error(`the app asks GitHub to ${method} ${path}`);
    return say(200, this.about(id, { whole: method === 'GET', cut }));
  }
}

/** What else than its own answer can come from GitHub, or from what stands between: a page of HTML, nothing at all, or JSON that says something else. */
const NO_ANSWER_OF_ITS = ['', '<html><body>502 Bad Gateway</body></html>', '{"id":"g1","files":{', 'null'];

/**
 * The answer to a request that waits: null where none comes, or
 * { status, text }, and `odd` where it is not what the app reads it for.
 *
 * Three things never happen here, because v2 does otherwise on purpose where
 * they do (GistSync, and docs/rewrite/M5.md): a gist is never made with an
 * answer that is not one, the whole of a file that was cut short always comes,
 * and what is odd about an answer is never the file's text alone: that is the
 * other cases' matter ({@link remoteText}).
 */
function someReply(rec, r, env, request, chain) {
  const { github } = rec;
  const [method, url] = request;
  if (url.startsWith(RAW)) return github.answer(request);
  const kind = r.weighted([[84, 'its own'], [6, 'none'], [6, 'refused'], [4, 'odd']]);
  // Another device has written the file meanwhile, or somebody has.
  const id = url.replace('https://api.github.com/gists/', '');
  if (method === 'GET' && github.gists.has(id) && r.chance(0.45)) github.gists.set(id, remoteText(r, { ...env, now: rec.w.now }, rec.w.storage.map));
  if (kind === 'none' || kind === 'refused') {
    // It may have done what it was asked all the same.
    if (method === 'PATCH' && r.chance(0.5)) github.answer(request);
    return kind === 'none' ? null : { status: r.pick([401, 403, 404, 422, 429, 500, 502, 304]), text: r.pick(['{"message":"Something"}', '', '<html></html>']) };
  }
  if (kind === 'odd' && method !== 'POST') {
    if (method === 'PATCH') github.answer(request);
    const list = url.endsWith('?per_page=100');
    const others = method === 'PATCH' ? ['{}', '5'] : list ? ['{}', '5', '[null]', '{"message":"Something"}'] : ['5', '[]', '{}', '{"files":null}', ...[null, {}, { content: 5 }, { content: null }].map(f => JSON.stringify({ files: { [SYNC_FILE]: f } }))];
    return { status: r.pick([200, 200, 200, 203]), text: r.pick([...NO_ANSWER_OF_ITS, ...others]), odd: true };
  }
  const text = github.gists.get(id);
  return github.answer(request, method === 'GET' && text && chain.act !== 'sync-off' && r.chance(0.15) ? r.int(text.length) : null);
}

/** What the app says went wrong, where it says so in its own words. */
export const OWN_WORDS = [
  NO_ANSWER, NOT_READ, 'token rejected — check it has the gist scope', 'gist not found', 'paste a token or setup code first', 'that setup code is damaged — copy it again',
];

/** One of the requests that wait is answered. */
async function answerStep(rec, r, env) {
  const w = rec.w;
  const n = r.chance(0.3) ? r.int(w.held.length) : 0;
  const reply = someReply(rec, r, env, w.held[n].request, rec.chains[n]);
  const op = { op: 'answer', ...(n ? { n } : {}), ...(reply ? { status: reply.status, text: reply.text } : {}) };
  return rec.step(op, async () => {
    [rec.answered] = rec.chains.splice(n, 1);
    await w.answer(n, reply);
    // Of an answer that is JSON and says something else, the app says what the browser says of its own code.
    w.page.said = w.page.said.map(words => {
      const [, before, why] = words.match(/^(Sync failed: |Cleared here, but the gist did not update: )([^]*)$/) ?? [];
      if (before === undefined || OWN_WORDS.includes(why) || /^GitHub error \d{3}$/.test(why)) return words;
      if (!reply?.odd) throw new Error(`the classic app says "${words}" of an answer that is nothing out of the ordinary`);
      return before + NOT_READ;
    });
  });
}

/**
 * What is typed or pasted into the field: a token, another device's setup
 * code, or something that is neither. A code that begins with "exsync2:" is
 * none of them: v2 has a use for it of its own (docs/rewrite/M10.md), where
 * the classic app would ask GitHub about it as about any text.
 */
function someTyped(rec, r) {
  const { github } = rec;
  const code = (t, g) => `exsync1:${btoa(JSON.stringify({ t, g }))}`;
  const known = [...github.gists.keys()];
  const good = r.weighted([[10, github.token], [12, known.length ? code(github.token, r.pick(known)) : github.token]]);
  const typed = r.weighted([
    [22, good],
    [2, 'ghp_neitherIsThis0123456789'], [1.5, code('ghp_neitherIsThis0123456789', known[0] ?? 'g1')], [1.5, code(github.token, 'gone')],
    [1.5, r.pick(['', ' ', '\n', '\u00a0'])],
    [2.5, r.pick([good.slice(0, -r.between(1, 9)), 'exsync1:', 'exsync1:%%%', `exsync1:${btoa('no JSON')}`, `exsync1:${btoa('null')}`])],
    [1.5, r.pick([`exsync1:${btoa('5')}`, `exsync1:${btoa('{"t":"ghp_notARealToken"}')}`, `exsync1:${btoa('{"g":"g1"}')}`, code('', 'g1'), 'exsync9:eyJ0IjoxfQ=='])],
  ]);
  // Pasted with a line break or a blank around it.
  return r.chance(0.2) ? r.pick(['\n', ' ', '\t', '']) + typed + r.pick(['\n', ' ', '\r\n', '']) : typed;
}

/** A sync that comes in or goes out is under way. What a device that was disconnected asks for its own sake is none. */
const syncing = rec => rec.chains.some(c => c.act !== 'sync-off');

/**
 * Time goes by. While a sync is under way no other comes due: v2 lets another
 * round follow the one that may have read the data before they changed, and
 * the classic app leaves that to the next occasion.
 */
async function syncTime(rec, r, env) {
  const w = rec.w;
  const room = w.syncsAt === null ? null : w.syncsAt - w.now;
  let ms;
  if (syncing(rec)) {
    ms = r.weighted([[5, r.between(1, 2000)], [2, r.between(2000, 90000)]]);
    if (room !== null) ms = Math.min(ms, room - 1);
    if (ms < 1) return answerStep(rec, r, env);
  } else if (room !== null && r.chance(0.8)) ms = Math.max(1, r.weighted([[4, room], [2, room - 1], [4, room + r.between(1, 3000)]]));
  else ms = r.weighted([[4, r.between(1, 5000)], [3, 60000 + r.pick([-1, 0, 1])], [4, r.between(1, 90) * MINUTE], [2, r.between(1, 30) * 3600000], [1, r.between(1, 100) * DAY]]);
  // A page that nobody sees sleeps, on a phone, and so does one that is looked at again after more than a few minutes.
  if (w.page.visibility === 'hidden' || ms > 5 * MINUTE || r.chance(0.25)) return rec.step({ op: 'sleep', ms }, () => w.sleep(ms));
  // What the player or the routine logs in that time brings a sync on. Time stands before the second one of them.
  const held = w.held.length;
  const second = t => t.file === 'sync' && (syncing(rec) || w.held.length > held);
  const op = { op: 'advance', ms };
  return rec.step(op, async () => { op.ms = await w.advance(ms, second); });
}

/** The steps on the data that can come while a sync is under way as well. */
const MEANWHILE = DATA_STEPS.filter(step => ![A_SYNC, LESS_ROOM, ALL_GONE].includes(step));
const BESIDE_A_SYNC = [...MEANWHILE, ALL_GONE];

/**
 * One step of a case on sync. What v2 does otherwise on purpose never happens
 * here: while a sync is under way none is asked for and none comes due, the
 * page does not go with a change waiting, and the device is not disconnected
 * and its data are not deleted (GistSync, and docs/rewrite/M5.md).
 */
async function syncStep(rec, r, env) {
  const i = rec.inside;
  const w = rec.w;
  const visible = w.page.visibility === 'visible';
  const busy = syncing(rec);
  const show = state => rec.step({ op: 'vis', state }, () => w.visibility(state));

  if (w.held.length && r.chance(busy ? 0.58 : 0.4)) return answerStep(rec, r, env);
  const roll = r.float();
  if (!visible) return roll < 0.5 ? syncTime(rec, r, env) : show('visible');
  if (roll < 0.03) return rec.load();
  if (roll < 0.09 && !(busy && w.syncsAt !== null)) return show('hidden');
  if (roll < 0.27) return syncTime(rec, r, env);
  if (roll < 0.42) return r.weighted(busy ? MEANWHILE : BESIDE_A_SYNC)(rec, r, env);
  if (i.state.tab !== 'history') {
    if (roll < 0.9) return tab(rec, 'history');
    // Over the grid lies the player that a tile has opened: all that is left there is to let time pass, and here that is syncTime's to do.
    if (i.player.open) return syncTime(rec, r, env);
    return rec.gridShowing() ? gridStep(rec, r, env) : tab(rec, r.pick(['exercises', 'routine']));
  }
  const { acts } = historyButtons(rec);
  if (!acts.includes('h-back')) {
    if (roll < 0.47) return settingsTap(rec, r, env, r.pick(['sync-connect', 'sync-now', 'sync-off']));
    return acts.includes('gear') ? tapHistory(rec, 'gear') : tab(rec, 'history');
  }
  if (roll < 0.46) return tab(rec, r.pick(['history', 'history', 'exercises', 'routine']));
  if (roll < 0.48) return tapHistory(rec, 'back');
  if (busy) {
    // The button that is at work, and the ones beside it that ask GitHub for nothing.
    const act = r.weighted([[rec.tapped ? 6 : 0, rec.tapped?.dataset.act], [2, 'theme-set'], [2, 'sync-code'], [1, 'sync-code-copy'], [1, 'export'], [1, 'import']]);
    return rec.tapped && act === rec.tapped.dataset.act && rec.tapped.drawn !== w.page.drawings ? answerStep(rec, r, env) : settingsTap(rec, r, env, act);
  }
  const act = r.weighted([
    [acts.includes('sync-connect') ? 40 : 2, 'sync-connect'], [acts.includes('sync-now') ? 28 : 1, 'sync-now'], [acts.includes('sync-off') ? 7 : 1, 'sync-off'],
    [9, 'reset-weights'], [3, 'sync-code'], [2, 'sync-code-copy'], [2, 'import'], [1, 'export'], [1.5, 'reset'], [1, 'theme-set'],
  ]);
  return settingsTap(rec, r, env, act);
}

/** A tap on a button of Settings, on a device that may sync. */
function settingsTap(rec, r, env, act) {
  // The page can still show a connection that has gone since it was drawn. The classic app says "Synced" then, of a sync that
  // there was none of, and v2 says nothing and draws the page as it is.
  if (act === 'sync-now' && historyButtons(rec).acts.includes(act) && !rec.sync.connected()) return tab(rec, 'history');
  if (act === 'sync-connect') return tapSettings(rec, act, { typed: someTyped(rec, r) });
  if (act === 'sync-now') return tapSettings(rec, act, {});
  if (act === 'sync-off' || act === 'reset-weights') return tapSettings(rec, act, { yes: r.chance(0.85) });
  return tapSettings(rec, act, someOutcome(rec, r, env, act));
}

async function syncSteps(rec, r, env, steps) {
  for (let n = 0; n < steps && !rec.cut; n++) await syncStep(rec, r, env);
}

/**
 * A case on sync itself. js/sync.js is left to itself in it: it hears of
 * changes and of the page that comes and goes, and syncs when it means to.
 * Whatever it asks of GitHub waits for an answer, which is a step of its own.
 * Time passes only where a step says so.
 */
async function syncCase(classic, r, env, id, options) {
  const rec = new Recording(classic, r, env, id, { app: true, network: true, exact: true, ...options });
  rec.github = new GitHub('ghp_notARealToken');
  const put = (k, v) => { if (v === undefined) delete rec.initial[`exercises.${k}`]; else rec.initial[`exercises.${k}`] = JSON.stringify(v); };
  const { device, sync, devices } = someConnection(r, env);
  put('device', device);
  put('devices', devices);
  // Every answer holds the whole of the shared file, so what is logged is little.
  const log = existing(rec, 'log');
  if (log.length > 14) put('log', log.slice(0, r.between(1, 14)));
  const store = new Map(Object.entries(rec.initial));
  const gists = r.weighted([[2, 0], [5, 1], [2, 2], [1, 3]]);
  for (let n = 0; n < gists; n++) rec.github.gists.set(`g${r.int(1e9).toString(16)}`, r.chance(0.8) ? remoteText(r, env, store) : null);
  // It syncs with one of them, or with one that is gone. Now and then not by itself.
  const known = [...rec.github.gists.keys()];
  const connected = r.chance(0.6);
  put('sync', connected ? { token: r.chance(0.96) ? rec.github.token : 'ghp_neitherIsThis0123456789', gistId: known.length && r.chance(0.95) ? r.pick(known) : 'gone', lastSync: sync?.lastSync ?? r.pick([0, env.now - r.int(90000)]), auto: r.chance(0.93) } : undefined);
  rec.w.storage.map.clear();
  for (const [k, v] of Object.entries(rec.initial)) rec.w.storage.map.set(k, v);
  await rec.load();
  await syncSteps(rec, r, env, r.between(20, 60));
  return rec.finish();
}

/**
 * Every hold and rest of all four séries with the clock ticking as it does in
 * the app, four times a second. With `reloads`, the page also goes away and
 * comes back once in every slot, in the middle of a hold or of a rest, and
 * the série is resumed from what was saved.
 */
async function corpoCase(classic, r, env, id, { reloads, verbose }) {
  const rec = new Recording(classic, r, env, id, { app: true, verbose, exact: true });
  // A clean start, so that the log at the end is the routine and nothing else.
  for (const k of Object.keys(rec.initial)) delete rec.initial[k];
  rec.w.storage.map.clear();
  await rec.load();
  await tab(rec, 'routine');
  const pressView = (act, s) => rec.step({ op: 'r', act, s, ...(verbose ? { via: 'view' } : {}) }, () => {
    rec.viewEl().onclick(click(rec.viewEl(), { 'button[data-r]': { dataset: { r: act, s } } }));
  });
  for (const s of env.series) {
    await pressView('start', s.id);
    for (let slot = 0; slot <= s.last && !rec.cut; slot++) {
      if (reloads) {
        // Somewhere in this slot's hold, or in the rest after it.
        const inRest = slot < s.last && r.chance(0.4);
        const before = inRest ? 60000 + r.between(1, 29000) : r.between(1, 59000);
        await rec.step({ op: 'advance', ms: before }, () => rec.w.advance(before));
        await rec.step({ op: 'pagehide' }, () => rec.w.pagehide());
        await rec.step({ op: 'sleep', ms: 400 }, () => rec.w.sleep(400));
        await rec.load();
        await tab(rec, 'routine');
        await pressView('resume', s.id);
        // On to the end of the slot: the rest of the hold and its rest, or the rest alone.
        const left = rec.routine.st;
        const ms = (left.phase === 'hold' ? left.remaining * 1000 + (slot < s.last ? 30000 : 0) : left.remaining * 1000);
        await rec.step({ op: 'advance', ms }, () => rec.w.advance(ms));
      } else {
        await rec.step({ op: 'advance', ms: 60000 }, () => rec.w.advance(60000));
        if (slot < s.last) await rec.step({ op: 'advance', ms: 30000 }, () => rec.w.advance(30000));
      }
    }
    if (rec.routine.st) throw new Error(`the série ${s.id} did not finish: ${JSON.stringify(rec.routine.st)}`);
  }
  const done = rec.finish();
  done.log = rec.w.storage.map.get('exercises.log');
  return done;
}

// ————— from a real backup file —————

/**
 * Starts with nothing stored, takes in a backup file that somebody really
 * exported, and goes on from there like any other case. The moment is a
 * little after the export, and the exercises that the file's log uses most
 * are the ones the steps reach for.
 */
async function backupCase(classic, r, env, id, options) {
  const text = options.backup;
  const data = JSON.parse(text);
  const exported = Date.parse(data.exported);
  if (Number.isFinite(exported)) env.now = exported + r.int(3 * DAY);
  const counts = new Map();
  for (const e of list(data.log)) if (e && env.byId[e.ex]) counts.set(e.ex, (counts.get(e.ex) || 0) + 1);
  const most = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([ex]) => ex);
  if (most.length) env.favorites = Array.from({ length: 6 }, (_, i) => most[i % most.length]);

  const app = !!options.grid || !!options.player || !!options.viewer || !!options.routine || !!options.history || !!options.settings || env.index % 2 === 1;
  const rec = new Recording(classic, r, env, id, { app, verbose: options.verbose, viewer: !!options.viewer });
  for (const k of Object.keys(rec.initial)) delete rec.initial[k];
  rec.w.storage.map.clear();
  rec.w.now = env.now;
  if (options.viewer) anotherWindow(rec, r);
  await rec.load();
  await rec.step({ op: 'import', text }, () => String(rec.store.importData(text)));
  await rec.step({ op: 'export' }, () => rec.text(rec.store.exportData()));
  for (const what of ['log', 'wlog', 'liveWlog']) {
    await rec.step({ op: 'read', what }, () => {
      const v = what === 'log' ? rec.store.getLog() : what === 'wlog' ? rec.store.getWeightLog() : rec.store.liveWeightLog();
      return rec.text(JSON.stringify(v));
    });
  }
  if (app) {
    if (options.routine && r.chance(0.6)) {
      // Half the time and more, the routine is not where the file left it but where a case of the Routine screen wants it.
      for (const [key, v] of Object.entries(someRoutineState(r, env))) {
        await rec.step({ op: 'set', key, v }, () => { rec.store.set(key, rec.w.value(JSON.stringify(v))); });
      }
    }
    // The page is opened again, so that the routine reads where the backup left it.
    await rec.load();
    if (options.routine) await routineSteps(rec, r, env, r.between(25, 80));
    else if (options.history) await historySteps(rec, r, env, r.between(30, 85));
    else if (options.settings) await settingsSteps(rec, r, env, r.between(20, 60));
    else if (options.viewer) await playerSteps(rec, r, env, r.between(40, 110), true);
    else if (options.player) await playerSteps(rec, r, env, r.between(25, 80));
    else await appSteps(rec, r, env, r.between(20, 60), !!options.grid);
  } else {
    await storeSteps(rec, r, env, r.between(20, 60));
  }
  return rec.finish();
}

/**
 * A backup file as the app writes one, made here: the classic app's own
 * export of some generated data. Cases of family B start from one of these,
 * so that the way a backup file is replayed is tested in every run and not
 * only when somebody hands in a real file.
 */
async function madeBackup(classic, r, env) {
  const w = new classic.World({
    storage: initialState(r, { ...env, bigLogs: true }), now: env.now, zone: env.zone, random: () => r.float(),
    userAgent: env.agent[0], maxTouchPoints: env.agent[1],
  });
  const f = await w.load({ app: false });
  return f.store.exports.exportData();
}

// ————— all of them —————

const FAMILY_SALT = {
  S: 0x85ebca6b, A: 0xc2b2ae35, C: 0x27d4eb2f, E: 0x165667b1, B: 0x9e3779b9, G: 0x7f4a7c15, H: 0x2545f491, P: 0x3c6ef372, Q: 0x1b873593,
  V: 0x6a09e667, W: 0x510e527f, R: 0x1f83d9ab, T: 0x5be0cd19, L: 0x428a2f99, K: 0x71374491, D: 0x59f111f1, F: 0x923f82a4,
  N: 0xab1c5ed5,
};
const caseSeed = (seed, family, n) => (Math.imul(seed ^ 0x5bf03635, 0x9e3779b1) ^ Math.imul(n + 1, FAMILY_SALT[family])) >>> 0;

export async function makeCase(classic, seed, family, n, options = {}) {
  const r = rng(caseSeed(seed, family, n));
  const env = environment(r, classic, n);
  env.seed = seed;
  const id = `${family}${String(n).padStart(5, '0')}`;
  if (family === 'S') return storeCase(classic, r, env, id, options);
  if (family === 'A') return appCase(classic, r, env, id, options);
  if (family === 'C') return corpoCase(classic, r, env, id, { ...options, reloads: n % 2 === 1 });
  if (family === 'G') return gridCase(classic, r, env, id, options);
  if (family === 'P') return playerCase(classic, r, env, id, options);
  if (family === 'V') return viewerCase(classic, r, env, id, options);
  if (family === 'R') return routineCase(classic, r, env, id, options);
  if (family === 'L') return historyCase(classic, r, env, id, options);
  if (family === 'D') return settingsCase(classic, r, env, id, options);
  if (family === 'N') return syncCase(classic, r, env, id, options);
  if ('EHQWTKF'.includes(family)) {
    if (!options.backup) throw new Error(`a case of family ${family} starts from a backup file: give --export <file>`);
    return backupCase(classic, r, env, id, { ...options, grid: family === 'H', player: family === 'Q', viewer: family === 'W', routine: family === 'T', history: family === 'K', settings: family === 'F' });
  }
  if (family === 'B') return backupCase(classic, r, env, id, { ...options, backup: await madeBackup(classic, r, env) });
  throw new Error(`no family ${family}`);
}
