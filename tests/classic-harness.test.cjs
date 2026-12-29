// Is the stand-in page that the differential tests run the classic app in true
// to a real browser?
//
// tools/diff runs the classic app's own files in Node, on a page made of
// stand-ins (tools/diff/classic.mjs), and writes down what every step does.
// The Kotlin core is then held to that record. This script checks the record
// itself: it makes a few whole-app cases the same way, puts the classic app in
// Chromium through the same steps, and compares after every step what is
// stored, where the player and the routine stand, and what the step answered.
//
//   node tests/server.mjs &
//   node tests/classic-harness.test.cjs [cases] [seed]       default: 60 cases, seed 7
//   node tests/classic-harness.test.cjs 0 7 12,40,G3,P8,V2,R5,L1,D4,N6   only the cases A00012, A00040, G00003, P00008, V00002, R00005, L00001, D00004 and N00006 of seed 7
//
// With 60 cases that is the whole Corpo routine, 60 cases on the whole app
// (family A), 30 on the Exercises screen (family G), 30 on the player
// (family P), 30 on the image viewer (family V), 30 on the Routine screen
// (family R), 30 on the History screen (family L), 30 in Settings (family D)
// and 30 on sync (family N), and two cases more of the Routine screen in which
// a série ends while a finger is on its way to the bar.
//
// What is real here and not in Node: the page and its elements, the events, the
// modules as the browser loads them, localStorage, the calendar of the time
// zone, and fetch (answered by this script in place of GitHub). On the
// Exercises screen also: the chips, tiles and ticks that a step taps, which
// have to be on the page, and the ones a step calls absent, which must not
// be; the page's own scrolling and the scroll events it sends; and after
// every tap that makes the classic app draw the grid, the grid and the two
// bars as they stand on the page, held to what the app's own functions say
// should be there. And for every step: each message the app says in its
// toast, as it is written into the page, and the text that stands there after.
//
// The player's page as well. Node reads it from the HTML the classic app drew
// and from what the stand-in page saw the app change in place afterwards
// (readPlayer in tools/diff/cases.mjs). Here it is read a second time, from
// the elements that stand on the page after the step (playerOnThePage), and
// the two readings have to be the same, word for word. A button of the player
// that a step taps has to be there to be seen, and one that a step calls
// absent must not be. A long press on the weight is the whole gesture, the
// finger down for half a second and up again with the click that follows,
// and what the page then asks is compared with what Node was asked.
//
// And the image viewer, with real fingers. In Node a finger is an object
// handed to the classic app's listeners. Here it goes through the browser's
// own input (Input.dispatchTouchEvent of the DevTools protocol), as a touch
// screen sends it: the browser decides what lies under it, which pointer it
// is, and who hears of it afterwards. So this is where it shows whether the
// viewer keeps hearing of a finger that has left the window or outlived the
// viewer, whether a place on the cross is on the cross in a window of that
// size, and whether a tap there closes the viewer. The wheel, the Escape key
// and a window that changes its size are the browser's own as well. After
// every step what the viewer keeps (js/app.js's `vw`) is compared with
// Node's, and while it is open what stands in it, read from the elements
// (viewerOnThePage): the cross, the figure, how large the browser laid it
// out, the transform it took, and where the browser says the figure's box is.
//
// Four things in those cases are not the browser's input, because it has no
// way to send them:
//   - a finger that is said to have moved without changing its place (a
//     device says so when the pressure changes): the page is handed a
//     pointermove with that finger's own pointer id
//   - one finger of several that the device takes away (the protocol takes
//     all or none): the page is handed its pointercancel, and the finger is
//     then lifted for real, which the viewer no longer listens to
//   - a pointer that lifts without having gone down on the viewer, and a
//     turn of the wheel by nothing at all
// And one thing the browser does is kept from the page: in Chromium a finger
// that lifts where the viewer has closed under it taps whatever is on the
// page below. Node has no page below, so that click is stopped here and
// counted (docs/rewrite/M3.md, "A tap that falls through").
//
// No flick. A swipe that ends fast is a flick to Chromium, and for more than
// a second and a half after one it gives the next tap no click: the tap is
// taken for the one that stops what the flick set going, also where nothing
// scrolls. The fingers of a case are faster than any real one, and a case's
// clock is not the browser's. So every touch tells the browser a time of its
// own, a second after the touch before it, and no swipe is a flick. The
// classic app's cross and the figure on its player listen for a click, so on
// a touch screen with Chromium they do not answer right after a flick: that
// is the browser's and is in no case. `node tests/chromium-touch.cjs` shows
// it, and how far beside the cross a finger is still on it, which is why the
// fingers of a case come down 20 px or more from the cross.
//
// The Routine screen and the bar at the foot, at every step of every case. The
// screen is read from its elements (routineOnThePage) while the Routine tab is
// the chosen one, and held to Node's reading of the HTML and of the changes in
// place (readRoutine in tools/diff/cases.mjs). Its words have to be the same.
// Its numbers, the widths of the bars and the turn of the ring, are what the
// browser took of what the classic app wrote: a width below nothing or one
// that is no number is not taken, at a drawing and in place, and Node has to
// say so too. The overview's fillings are measured as well, so that "no width
// means a full bar" is the browser's word and not this script's. The bar at
// the foot (barOnThePage) says which tab is chosen by the mark on the tab
// itself, where Node goes by where the app stands. A tab that a step calls
// absent must not be on the page: while a série is live the bar holds the
// routine's buttons and no tab. And a button of the routine that a step calls
// absent must not be there either: the série ended in the step's wait, and
// the tabs are back.
//
// And the History screen, at every step under the History tab. It is read from
// its elements (historyOnThePage) and has to be what Node read from the HTML
// (readHistory in tools/diff/cases.mjs), to the last word: every square of
// the heat map with its shade and its title, every chip of a day, those that
// did not fit among them, and every bar with the height that the browser took.
// Here the days and the numbers are written by the browser itself, in the
// words of English that it brings along, and the calendar of the time zone is
// its own. What the classic app measures on its page has no numbers in Node:
// which chips fit, how high five weeks are, and that the newest one is in
// sight. Of that this script says only that it was done.
//
// A row of the History screen that is pulled aside, and the delete button that
// comes out from under it. Node knows where a row stands from what the classic
// app does to its element: two classes and a transform. Here it is asked of
// the page after every event of a pull and after every step (`rowAside`): the
// row's box has to be where the transform says, and the button is to be seen
// if and only if the row stands aside, as wide as the row rests. A step taps
// the button where it can be seen and nowhere else. A mouse that pulls is the
// browser's own (mousePull) wherever the row and its way are in sight, with
// the click that a browser sends after it and that the classic app swallows.
// A finger that pulls is made here, event by event: the browser's own finger
// is told apart from a scroll by the browser, which keeps the first pixels to
// itself, and so could not go as far as a case says.
// `node tests/chromium-touch.cjs` shows what the browser does with a real one:
// the row hears of it to the end, and no click follows. That is why a case has
// a tap that is lost after a finger's pull (the step "lost"): the classic app
// waits for a click that never came, and takes the next tap for it.
//
// The sheet that opens on an exercise of a day lies over all of that, and over
// any other screen the app draws under it. It is read from its elements
// (sheetOnThePage) after every step of every case, and Node has to have read
// the same (readSheet in tools/diff/cases.mjs), or that there is none. A tap
// on it is asked of the browser first: at the middle of its cross, of its two
// buttons and of its name, and in the corner of the window beside its card,
// the browser has to say that this is what a finger there lands on. So
// nothing lies over the sheet, and nothing beside the card reaches the page
// below. The Escape key that closes it is the browser's own.
//
// Settings are a page of the History screen and are read to the last word as
// well (settingsOnThePage, and readSettings in tools/diff/cases.mjs). What
// stands under "About" is looked at and not compared: it speaks of the build
// that runs. A step taps their buttons with the browser's own mouse wherever
// one is in sight (settingsTap), and most of what comes of it is real:
//   - "Export" ends in a download. The file is read back from the disk, and
//     its name and every character in it have to be Node's
//   - "Import" makes the browser ask for a file. This script answers in the
//     user's place, with a file that it has put on the disk or by closing the
//     list again. The classic app reads the file as it reads any, and says
//     what the browser found wrong with it in the browser's own words
//   - a question before something is deleted is the browser's (confirm). It
//     has to be the one that Node was asked, and is answered as the step says
//   - a setup code that the clipboard refuses, the classic app selects in a
//     field and has the browser copy. What is selected then is read at the
//     browser's own copy event
// The clipboard itself is not real. The machine has one, the cases that run
// at the same time would share it, and whether it takes a text is for the step
// to say. So what the page writes on it is kept for the step instead.
//
// Sync itself, in the cases on it (family N). js/sync.js is left as it is there:
// it hears of every change and of the page that comes and goes, and syncs
// when it means to. When that is next, its own timer says. Every request it
// makes is the browser's own and is stopped on its way out, with all that the
// browser would have sent: where it goes, the headers that the app gave it
// and no other of the app's, and its body to the last character. It waits here
// until a step is its answer, and is answered through the browser, with a
// status and a text, or cut off. Then this script waits until the app has
// taken the answer. A token or a setup code is typed into the field on the
// page. A button that is at work is switched off on the page and says so, and
// a tap on it comes to nothing. Nothing of this reaches GitHub.
//
// The numbers of the viewer are compared as numbers. What the classic app
// keeps of the scale and of the fingers is the same to the last digit. Where
// the figure stands is not: the classic app measures the figure on the page,
// and the browser keeps places in single precision and writes a transform
// with six digits. PLACE and SCALE below say how much that may come to.
//
// What is set up the same way as in Node, so that a step means the same thing:
//   - time: the page's clock and timers are driven by this script, with the
//     same rules as tools/diff/classic.mjs (awake: every timer fires when due;
//     asleep: each due timer fires once afterwards)
//   - js/sync.js does not sync by itself (no timer, no listener); a sync runs
//     when a step asks for one. In the cases on sync itself it does
//   - no service worker, and js/launch.js is not loaded, so the page neither
//     updates itself nor hands over to v2
//   - the classic app's own start-up measurement (exdiag.classic) is written
//     after the first frame; Node draws no frames, so that key is not compared
//   - in the cases on the Exercises, the Routine and the History screen, in
//     Settings and on sync the page is made long enough for every position a step
//     scrolls to. In Node a page is as long as a step needs it. A real grid of
//     seven tiles is not, and there the browser stops at the end of the page
//   - and those cases scroll to whole pixels only. A phone's page stands at
//     parts of a pixel, and so do the cases that the Kotlin core is held to,
//     but this browser on a desktop keeps none
// Sound, vibration and the wake lock are not compared here.
const { chromium } = require('playwright');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const BASE = process.env.BASE || 'http://localhost:8765';
const APP = BASE + '/exercises/';
const CASES = Number(process.argv[2] || 60);
// How many cases of the Routine screen a run of the usual size looks through for a button that had gone (see below).
const GONE_AMONG = 150;
const SEED = Number(process.argv[3] || 7);
// So many cases are replayed at a time, each in a window of its own. One processor is left to Node.
const AT_ONCE = Number(process.env.AT_ONCE) || Math.max(1, Math.min(4, os.cpus().length - 1));
// A case by its number is one of family A. "G3" is the fourth of family G.
const ONLY = process.argv[4] ? process.argv[4].split(',').map(x => (/^[A-Z]/.test(x) ? [x[0], Number(x.slice(1))] : ['A', Number(x)])) : null;
const tool = name => import(pathToFileURL(path.resolve(__dirname, '..', 'tools', 'diff', name)).href);
// How far the browser's figure may stand from Node's, in pixels, and how far its scale may be off as the page writes it.
const PLACE = 0.02;
const SCALE = 1e-4;
// The buttons of Settings that a step taps with something ready for what they ask (settingsTap).
const IN_SETTINGS = new Set(['export', 'import', 'reset-weights', 'reset', 'theme-set', 'sync-code', 'sync-code-copy', 'sync-connect', 'sync-now', 'sync-off']);
// The headers that a browser puts on a request by itself. Any other is the app's.
const THE_BROWSERS_OWN = new Set(['accept-language', 'origin', 'referer', 'sec-ch-ua', 'sec-ch-ua-mobile', 'sec-ch-ua-platform', 'user-agent']);
/** Two readings of the row that lies aside. The browser writes how far with six digits. */
const sameRow = (a, b) => (a === null || b === null ? a === b : a[0] === b[0] && a[1] === b[1] && Math.abs(a[2] - b[2]) < 1e-3 && a[3] === b[3]);

// Runs in the page before any of its scripts, on every load.
function setUp(arg) {
  const KEY = '__harness.';
  const session = window.sessionStorage;

  // The classic app alone: see the top of tests/classic-harness.test.cjs.
  delete Navigator.prototype.serviceWorker;

  // The device the case says this is.
  const real = { ua: null, touch: null };
  Object.defineProperty(Navigator.prototype, 'userAgent', { get: () => real.ua ?? arg.ua, configurable: true });
  Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => real.touch ?? arg.touch, configurable: true });

  // A new device's id is made from the clock and one random number. The case says which.
  const random = [];
  Math.random = () => {
    if (!random.length) throw new Error('the page drew a random number that the case does not have');
    return random.shift();
  };

  // Time. The moment survives a reload, like a real clock.
  const RealDate = Date;
  let now = Number(session.getItem(KEY + 'now'));
  const setNow = ms => { now = ms; session.setItem(KEY + 'now', String(ms)); };
  class FakeDate extends RealDate {
    constructor(...args) { if (args.length) super(...args); else super(now); }
    static now() { return now; }
  }
  window.Date = FakeDate;
  const timers = new Map();
  let ids = 0;
  const add = (fn, ms, period, args, whose = null) => { const id = ++ids; timers.set(id, { id, fn, args, at: now + (Number(ms) || 0), period, whose }); return id; };
  window.setTimeout = (fn, ms, ...args) => add(fn, ms, null, args);
  window.setInterval = (fn, ms, ...args) => add(fn, ms, Number(ms) || 0, args);
  window.clearTimeout = id => { timers.delete(id); };
  window.clearInterval = id => { timers.delete(id); };
  const errors = [];
  // Lets everything that is waiting on a promise run, without the browser's own delay on timers.
  const turns = new MessageChannel();
  const waiting = [];
  turns.port1.onmessage = () => waiting.shift()();
  const settle = () => new Promise(done => { waiting.push(done); turns.port2.postMessage(0); });
  const fire = async (t, late) => {
    if (t.period === null) timers.delete(t.id);
    else t.at = late ? now + t.period : t.at + t.period;
    try { t.fn(...t.args); } catch (e) { errors.push(String(e && e.stack || e)); }
    await settle();
  };

  // What happens to the page from outside.
  let visibility = 'visible';
  Object.defineProperty(Document.prototype, 'visibilityState', { get: () => visibility, configurable: true });
  Object.defineProperty(Document.prototype, 'hidden', { get: () => visibility !== 'visible', configurable: true });
  // A page that is replaced says goodbye only where the case has a step for it.
  let quiet = false;
  window.addEventListener('pagehide', e => { if (quiet) e.stopImmediatePropagation(); }, true);
  document.addEventListener('visibilitychange', e => { if (quiet) e.stopImmediatePropagation(); }, true);

  // Storage that can be full: the characters of all keys and values may not pass the quota.
  // The start-up measurement is counted as Node has it (see the top of this file).
  const DIAG = 'exdiag.classic';
  const rawSet = Storage.prototype.setItem;
  Storage.prototype.setItem = function (key, value) {
    const quota = session.getItem(KEY + 'quota');
    const k = String(key);
    if (this === window.localStorage && quota !== null && k !== DIAG) {
      let size = k.length + String(value).length + Number(session.getItem(KEY + 'diag'));
      for (let i = 0; i < this.length; i++) { const kk = this.key(i); if (kk !== k && kk !== DIAG) size += kk.length + this.getItem(kk).length; }
      if (size > Number(quota)) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    }
    return rawSet.call(this, key, value);
  };

  // The question of a long press on the weight: what it asks and the text it starts from are kept for the step.
  let answer = null;
  let asked = null;
  window.prompt = (question, start) => { asked = [String(question), String(start)]; return answer; };

  // The clipboard is the device's, and cases that run at the same time would share it. So a text that the app
  // writes on it is kept for the step instead, or refused, as the step says. What it copies the old way, out of
  // a field that it selects, the browser copies for real, and what is selected then is read here.
  let board = null;
  let copied = null;
  Clipboard.prototype.writeText = async words => {
    if (board !== 'takes it') throw new DOMException('Write permission denied.', 'NotAllowedError');
    copied = String(words);
  };
  const execCommand = Document.prototype.execCommand;
  Document.prototype.execCommand = function (...what) { return board === 'by selection' && execCommand.apply(this, what); };
  window.addEventListener('copy', () => {
    const field = document.activeElement;
    copied = field.value.slice(field.selectionStart, field.selectionEnd);
  });
  // How often a list of files was closed with none chosen.
  let left = 0;
  window.addEventListener('cancel', e => { if (e.isTrusted && e.target.id === 'importFile') left++; }, true);

  // Everything the app says in its toast, also a message that the next one takes the place of at
  // once. The app says something by writing it into that element as its text.
  const said = [];
  const text = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent');
  Object.defineProperty(Node.prototype, 'textContent', {
    configurable: true,
    get() { return text.get.call(this); },
    set(value) {
      if (this.id === 'toast') said.push(String(value));
      text.set.call(this, value);
    },
  });

  // The cases on sync: how many requests the app has made, for the script to wait for, and how many answers
  // it has taken. An answer is taken once its text has been read, or at once where the app does not read it.
  // A page that is replaced hears no more of what it has asked. A browser that replaces a page can tell it that
  // its requests have failed, and the app goes on from there for as long as it is still there: whether it does is
  // a matter of moments. A phone that ends an app tells it nothing, and that is what the cases are about.
  const github = { asked: 0, taken: 0 };
  if (arg.sync) {
    const { fetch } = window;
    const unlessGone = how => what => (quiet ? new Promise(() => {}) : how(what));
    window.fetch = (...about) => {
      github.asked++;
      return fetch(...about).then(unlessGone(answer => { if (!answer.ok) github.taken++; return answer; }), unlessGone(e => { github.taken++; throw e; }));
    };
    for (const how of ['json', 'text']) {
      const read = Response.prototype[how];
      Response.prototype[how] = function () { return read.call(this).finally(() => { github.taken++; }); };
    }
  }

  // The image viewer's cases: what the page hears of fingers, the wheel and keys, for the script to
  // wait for and to look at. Heard before the classic app hears it.
  const heard = [];
  const onViewer = new Set();
  let through = 0;
  let breaks = 0;
  if (arg.viewer) {
    const where = e => (!(e.target instanceof Element) ? 'elsewhere' : e.target.closest('[data-v="close"]') ? 'cross' : e.target.closest('#viewer') ? 'viewer' : 'elsewhere');
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
      window.addEventListener(type, e => {
        const on = where(e);
        // What the steps of the player make up for a long press is not the viewer's.
        if (!e.isTrusted && on === 'elsewhere') return;
        if (type === 'pointerdown' && e.isTrusted && on === 'viewer') onViewer.add(e.pointerId);
        heard.push({ type, id: e.pointerId, kind: e.pointerType, x: e.clientX, y: e.clientY, on, real: e.isTrusted });
      }, true);
    }
    window.addEventListener('wheel', e => {
      heard.push({ type: 'wheel', x: e.clientX, y: e.clientY, dy: e.deltaY, ctrl: e.ctrlKey, mode: e.deltaMode, on: where(e), real: e.isTrusted });
    }, { capture: true, passive: true });
    window.addEventListener('keydown', e => { heard.push({ type: 'keydown', key: e.key, real: e.isTrusted }); }, true);
    // A finger that went down on the viewer and lifts after the viewer has closed under it: Chromium
    // taps what is on the page below. See the top of tests/classic-harness.test.cjs.
    window.addEventListener('click', e => {
      if (!e.isTrusted || !onViewer.has(e.pointerId) || where(e) !== 'elsewhere') return;
      e.stopImmediatePropagation();
      e.preventDefault();
      through++;
    }, true);
    // The classic app measures a figure that is gone, with the viewer closed and a finger of it
    // still down, and its listener ends there. The case says at which steps (`broke`).
    window.addEventListener('error', e => {
      if (!document.getElementById('viewer').hidden || !/getBoundingClientRect/.test(e.message)) return;
      breaks++;
      e.preventDefault();
    });
  }

  // A page long enough for every position a step scrolls to: see the top of tests/classic-harness.test.cjs.
  if (arg.tall) {
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style');
      style.textContent = 'body { min-height: 30000px; }';
      document.head.appendChild(style);
    });
  }

  // What the page heard of the browser's own mouse, for the script to wait for.
  const mouse = { pointerdown: 0, pointermove: 0, pointerup: 0, click: 0 };
  for (const type of Object.keys(mouse)) window.addEventListener(type, e => { if (e.isTrusted && e.pointerType === 'mouse') mouse[type]++; }, true);

  window.__harness = {
    errors,
    mouse,
    github,
    /** What js/sync.js calls in place of the page's own two, where it is left to sync by itself: so its timer can be told from the others. */
    ofSync: {
      setTimeout: (fn, ms) => add(fn, ms, null, [], 'sync'),
      clearTimeout: id => { timers.delete(id); },
    },
    /** In how many milliseconds the next sync begins by itself, or null. */
    get due() {
      const its = [...timers.values()].filter(t => t.whose === 'sync');
      if (its.length > 1) throw new Error(`js/sync.js has ${its.length} timers`);
      return its.length ? its[0].at - now : null;
    },
    /** The row of History with this address, the one that has `nth` of the same above it. */
    row: (address, nth) => [...document.querySelectorAll('#view .swipe')].filter(el => el.dataset.target === address)[nth],
    /**
     * The row of the History screen that lies aside or is being pulled, or null: [its address, how many rows with the same
     * one stand above it, how far to the right it stands, whether it is being pulled]. Read from the elements: what they wear,
     * where the browser has them, and whether their delete button can be seen. A row glides to its place within 180 ms, and
     * a glide that is on its way is put to its end first.
     */
    rowAside() {
      const all = [...document.querySelectorAll('#view .swipe')];
      const aside = [];
      for (const el of all) {
        for (const glide of el.getAnimations({ subtree: true })) glide.finish();
        const open = el.classList.contains('open');
        const pulled = el.classList.contains('dragging');
        const [bin, body] = el.children;
        const by = new DOMMatrix(getComputedStyle(body).transform).e;
        const stands = body.getBoundingClientRect().left - el.getBoundingClientRect().left;
        const about = `the row ${el.dataset.target}, "${el.className}",`;
        if (Math.abs(by - stands) > 0.02) throw new Error(`${about} is moved by ${by} and stands ${stands} aside`);
        if (bin.checkVisibility({ visibilityProperty: true }) !== (open || pulled)) throw new Error(`${about} ${open || pulled ? 'hides' : 'shows'} its delete button`);
        if (!open && !pulled) {
          if (by !== 0) throw new Error(`${about} stands ${by} aside`);
          continue;
        }
        if (bin.getBoundingClientRect().width !== 76) throw new Error(`${about} has a delete button ${bin.getBoundingClientRect().width} px wide`);
        aside.push([el.dataset.target, all.filter(o => o.dataset.target === el.dataset.target).indexOf(el), by, pulled]);
      }
      if (aside.length > 1) throw new Error(`more than one row lies aside: ${JSON.stringify(aside)}`);
      return aside[0] ?? null;
    },
    random,
    said,
    get now() { return now; },
    setNow,
    /** The page is awake: every timer fires when it is due. */
    async advance(ms) {
      const until = now + ms;
      for (;;) {
        let next = null;
        for (const t of timers.values()) if (t.at <= until && (!next || t.at < next.at || (t.at === next.at && t.id < next.id))) next = t;
        if (!next) break;
        if (next.at > now) setNow(next.at);
        await fire(next, false);
      }
      setNow(until);
    },
    /** The page is asleep: nothing fires meanwhile, and each timer that became due fires once after. */
    async sleep(ms) {
      setNow(now + ms);
      const due = [...timers.values()].filter(t => t.at <= now).sort((a, b) => a.at - b.at || a.id - b.id);
      for (const t of due) if (timers.has(t.id)) await fire(t, true);
    },
    settle,
    setVisibility(state) { visibility = state; document.dispatchEvent(new Event('visibilitychange')); },
    goQuiet() { quiet = true; },
    setQuota(q) { if (q === null) session.removeItem(KEY + 'quota'); else session.setItem(KEY + 'quota', String(q)); },
    rawSet: (k, v) => rawSet.call(window.localStorage, k, v),
    setAnswer(a) { answer = a; asked = null; },
    get asked() { return asked; },
    /** What the clipboard does with the next text: "takes it", "by selection" or "refuses". */
    setBoard(does) { board = does; copied = null; },
    get copied() { return copied; },
    get left() { return left; },
    asDevice(ua, touch, run) { real.ua = ua; real.touch = touch; try { return run(); } finally { real.ua = null; real.touch = null; } },
    undo: {},
    viewer: {
      count: type => heard.filter(e => e.type === type).length,
      take: () => heard.splice(0),
      /** How many taps fell through to the page below, and how often the viewer's listener broke off, since this was last asked. */
      tally() { const t = { through, breaks }; through = 0; breaks = 0; return t; },
    },
  };
}

// Runs in the page: one step of a case. Returns what the step answered and where the app stands.
async function doStep({ op, index, restore, grid }) {
  const H = window.__harness;
  const I = window.__inside;
  const at = name => new URL(`js/${name}.js`, location.href).href;
  const [data, store, sync, routine] = await Promise.all(['data', 'store', 'sync', 'routine'].map(n => import(at(n))));
  const player = () => document.getElementById('player');
  const out = {};
  const missing = what => { out.missing = what; };
  const press = (root, selector) => {
    const b = root && root.querySelector(selector);
    if (!b) return missing(selector);
    b.click();
  };
  // What Node calls absent must not be on the page.
  const absent = (root, selector) => { if (root && root.querySelector(selector)) out.present = selector; };
  // Is it there to be seen: neither it nor anything around it is taken off the page or made invisible.
  const seen = el => el.checkVisibility({ visibilityProperty: true });
  // The scroll events of what has happened so far reach the app before anything is read: the
  // browser sends them with the next frame, and the app's own scrolling goes on for two frames.
  const frames = async n => { for (let i = 0; i < n; i++) await new Promise(done => requestAnimationFrame(done)); };
  const toastText = () => document.getElementById('toast').firstChild?.nodeValue ?? '';
  const matching = o => ('ex' in o ? x => x.d === o.d && x.ex === o.ex : x => x.d === o.d);
  const list = () => (restore !== undefined ? restore : 'list' in op ? op.list : op.none === 'null' ? null : []);

  try {
    switch (op.op) {
      // — the whole app —
      case 'tab':
        if (op.absent) absent(document.querySelector('.tabbar'), `button[data-tab="${op.name}"]`);
        else press(document.querySelector('.tabbar'), `button[data-tab="${op.name}"]`);
        break;
      // — the Exercises screen —
      case 'g': {
        const view = document.getElementById('view');
        if (op.act === 'look') {
          // The first bar as it stands on the page, and the second bar and the grid as the app would draw them now.
          out.look = {
            cats: [...view.querySelectorAll('.topbar > .chips:not(.sub) .chip[data-cat]')].map(b => [b.dataset.cat, b.textContent]),
            groups: I.app.subchipsInner(),
            cells: I.app.gridCells(),
          };
          break;
        }
        const selector = op.act === 'cat' ? `.chip[data-cat="${op.id}"]` : op.act === 'group' ? `.chip[data-group="${op.id}"]`
          : op.act === 'card' ? `.gcard[data-ex="${op.ex}"]` : `.qlog[data-q="${op.ex}"]`;
        if (op.absent) { absent(view, selector); break; }
        const el = view.querySelector(selector);
        if (!el) { missing(selector); break; }
        // A finger lands on what is inside: the name under the picture, the drawing in the tick.
        const inside = op.act === 'card' ? el.querySelector('.g-name') : op.act === 'tick' ? el.querySelector('svg') : el;
        if (!inside) { missing(`${selector} with its name or its drawing`); break; }
        inside.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        if (op.act === 'card') out.ret = `${JSON.stringify(I.app.player.list)}@${I.app.player.idx}`;
        if (op.act === 'tick') {
          const said = toastText();
          out.ret = said.startsWith('Logged · ') ? 'logged' : said.startsWith('Removed · ') ? 'removed' : `the tick said "${said}"`;
        }
        break;
      }
      // — the History screen —
      case 'h': {
        const view = document.getElementById('view');
        // Found by what they say and not by a selector: a day can be any text.
        const by = (selector, key, value) => [...view.querySelectorAll(selector)].find(b => b.dataset[key] === value);
        const toast = document.getElementById('toast');
        const onSheet = { sclose: '.sh-card [data-sh="close"] svg', sbeside: '', scard: '.sh-card .sh-name', sopen: '.sh-card [data-sh="open"] svg', sdel: '.sh-card [data-sh="del"] svg' }[op.act];
        if (onSheet !== undefined) {
          // — the sheet of an exercise —
          const sheet = document.getElementById('sheet');
          if (op.absent) { if (seen(sheet)) out.present = 'the sheet of an exercise'; break; }
          if (!seen(sheet)) { missing('the sheet of an exercise'); break; }
          const el = onSheet ? sheet.querySelector(onSheet) : sheet;
          if (!el) { missing(`${onSheet} on the sheet`); break; }
          // The card has come to rest: it slides in, and a browser that is asked meanwhile answers for where it is.
          await Promise.all(sheet.getAnimations({ subtree: true }).map(a => { a.finish(); return a.finished; }));
          const box = el.getBoundingClientRect();
          const [x, y] = onSheet ? [box.x + box.width / 2, box.y + box.height / 2] : [4, 4];
          const hit = document.elementFromPoint(x, y);
          const lands = onSheet ? hit && (el === hit || el.contains(hit) || (op.act !== 'scard' && el.parentElement === hit)) : hit === sheet;
          if (!lands) { missing(`${op.act}: a finger at ${x}, ${y} lands on ${hit ? hit.outerHTML.slice(0, 120) : 'nothing'}, and ${onSheet || 'the sheet beside its card'}`); break; }
          const old = toast.querySelector('.toast-undo');
          hit.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y }));
          if (op.act === 'sopen') out.ret = `${JSON.stringify(I.app.player.list)}@${I.app.player.idx}`;
          const b = toast.querySelector('.toast-undo');
          if (op.act === 'sdel' && b && b !== old) H.undo[index] = b;
          break;
        }
        const about = op.d ?? op.r ?? op.target ?? '';
        const aside = 'target' in op ? H.row(op.target, op.nth) : null;
        const tap = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        if (op.act === 'swipe') {
          // — a finger, or a mouse whose row the page does not show (mousePull) —
          if (op.absent) { if (aside) out.present = `the row ${about}`; break; }
          if (!aside) { missing(`the row ${about}`); break; }
          // What the finger is on: a word of the row. A touch stays with what it came down on, wherever the finger goes.
          const word = aside.querySelector('.swipe-body b');
          const stood = [];
          const send = (type, [clientX, clientY]) => {
            word.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, isPrimary: true, pointerId: 7, pointerType: op.by === 'finger' ? 'touch' : 'mouse', clientX, clientY }));
            stood.push(H.rowAside());
          };
          send('pointerdown', op.from);
          let last = op.from;
          for (const p of op.path) {
            if (p === 'draw') { I.app.renderHistory(); stood.push(H.rowAside()); } else send('pointermove', last = p);
          }
          send(op.end === 'up' ? 'pointerup' : 'pointercancel', last);
          if (op.by === 'mouse') tap(word);
          out.stood = stood;
          break;
        }
        if (op.act === 'lost') {
          // The tap that the classic app swallows: on the delete button that has just come out, on the first tile, or on nothing.
          const el = aside ? aside.querySelector('.swipe-del svg') : view.querySelector('button[data-act="weights"] span') ?? view;
          if (!seen(el)) { missing('what a tap that is lost lands on'); break; }
          tap(el);
          if (I.app.swipeJustDragged) out.wrong = 'the page did not swallow the tap after a pull';
          break;
        }
        if (op.act === 'beside') {
          if (op.absent) throw new Error('a tap on nothing is never absent');
          const el = op.target ? aside && aside.querySelector('.w-row b') : view.querySelector('.h-title') ?? view;
          if (!el || !seen(el)) { missing(`the row ${about}`); break; }
          tap(el);
          break;
        }
        const el = op.act === 'day' ? by('button[data-day]', 'day', op.d)
          : op.act === 'row' ? by('button[data-xrow]', 'xrow', op.r)
            : op.act === 'del' ? aside && aside.querySelector('button.swipe-del')
              : by('button[data-act]', 'act', op.act === 'back' ? 'h-back' : op.act);
        // A delete button is there for a finger only while its row lies aside.
        if (op.absent) { if (el && seen(el)) out.present = `the button "${op.act}" of History ${about}`; break; }
        if (!el || !seen(el)) { missing(`the button "${op.act}" of History, ${about}, ${el ? 'to be seen' : 'at all'}`); break; }
        // A finger lands on what is inside: the name of a day or of an exercise, the words of a tile, a drawing.
        const inside = op.act === 'day' ? el.querySelector('.d-main b') : op.act === 'row' ? el.querySelector('.x-main b') : op.act === 'weights' ? el.querySelector('span') : el.querySelector('svg');
        if (!inside) { missing(`something to tap in the button "${op.act}" of History`); break; }
        const old = toast.querySelector('.toast-undo');
        tap(inside);
        const b = toast.querySelector('.toast-undo');
        if (op.act === 'del' && b && b !== old) H.undo[index] = b;
        break;
      }
      case 'scroll':
        window.scrollTo(0, op.y);
        if (window.scrollY !== op.y) { out.threw = `the page went to ${window.scrollY}, and the step scrolls to ${op.y}`; break; }
        break;
      case 'theme':
        if ('to' in op) { I.app.setTheme(op.to); break; }
        press(document.getElementById('view'), '[data-act="theme"]');
        out.ret = toastText().startsWith('Theme: ') ? toastText().slice('Theme: '.length) : `the theme button said "${toastText()}"`;
        break;
      case 'open': I.app.openPlayer(op.list, op.idx); break;
      case 'quickLog': I.app.quickLog(data.byId[op.ex]); break;
      case 'rules': {
        const e = data.byId[op.ex];
        const a = I.app;
        out.ret = JSON.stringify({ mode: a.modeFor(e), sets: a.setsFor(e), weight: a.weightFor(e), time: a.timeFor(e), has: a.hasWeight(e), done: a.doneToday(op.ex) });
        break;
      }
      case 'setWeight': I.app.setWeight(data.byId[op.ex], op.w); break;
      case 'setTime': I.app.setTime(data.byId[op.ex], op.t); break;
      case 'p': {
        if (op.act === 'backdrop') {
          // Beside the card a finger lands on the overlay itself.
          if (!seen(player())) { missing('the open player'); break; }
          player().dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
          break;
        }
        const selector = `[data-p="${op.act}"]${op.mode ? `[data-mode="${op.mode}"]` : ''}`;
        const b = player().querySelector(selector);
        // A button that is on the page and cannot be seen takes no tap: the one for the exercise
        // before, at the first of a list, and every button of a player that is closed.
        if (op.absent) { if (b && seen(b)) out.present = selector; break; }
        if (!b || !seen(b)) { missing(selector); break; }
        b.click();
        break;
      }
      case 'type': {
        H.setAnswer(op.input);
        const down = player().querySelector('[data-p="wtype"]');
        if (!down || !seen(down)) { missing('[data-p="wtype"]'); break; }
        down.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        await H.advance(500);
        // The finger lifts where it went down, and the click that follows lands on what is there now.
        const up = player().querySelector('[data-p="wtype"]');
        if (!up || !seen(up)) { missing('[data-p="wtype"] at the end of the long press'); break; }
        up.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
        up.click();
        out.ret = JSON.stringify(H.asked);
        break;
      }
      case 'advance': await H.advance(op.ms); break;
      case 'sleep': await H.sleep(op.ms); break;
      case 'r': {
        const selector = `button[data-r="${op.act}"]${op.s ? `[data-s="${op.s}"]` : ''}`;
        const where = op.via === 'view' ? document.getElementById('view') : op.via === 'bar' ? document.querySelector('.tabbar') : null;
        // A button that a step calls absent had gone by the time the finger came, and must not be where it was.
        if (op.absent) absent(where, selector);
        else if (where) press(where, selector);
        else routine.routineControl(op.act, op.s);
        break;
      }
      case 'vis': H.setVisibility(op.state); break;
      case 'pagehide': window.dispatchEvent(new PageTransitionEvent('pagehide')); break;
      case 'del': {
        const toast = document.getElementById('toast');
        const old = toast.querySelector('.toast-undo');
        I.app.deleteTarget(op.target);
        const b = toast.querySelector('.toast-undo');
        if (b && b !== old) H.undo[index] = b;
        break;
      }
      case 'undo':
        if (!H.undo[op.from]) missing(`the Undo of step ${op.from}`);
        else H.undo[op.from].click();
        break;

      // — the data functions —
      case 'logSets': store.logSets(op.entry, op.n); break;
      case 'deleteEntries': out.removed = store.deleteEntries(matching(op)); out.ret = JSON.stringify(out.removed); break;
      case 'restoreEntries': store.restoreEntries(list()); break;
      case 'todayFor': out.ret = JSON.stringify(store.todayFor(op.ex)); break;
      case 'read': out.ret = JSON.stringify(op.what === 'log' ? store.getLog() : op.what === 'wlog' ? store.getWeightLog() : store.liveWeightLog()); break;
      case 'logWeightChange': store.logWeightChange(op.ex, op.a, op.b); break;
      case 'deleteWeightChanges': out.removed = store.deleteWeightChanges(x => x.d === op.d && x.ex === op.ex); out.ret = JSON.stringify(out.removed); break;
      case 'clearWeightChanges': out.ret = String(store.clearWeightChanges()); break;
      case 'restoreWeightChanges': store.restoreWeightChanges(list()); break;
      case 'getPref': out.ret = JSON.stringify(store.getPref(op.ex)); break;
      case 'setPref': store.setPref(op.ex, op.patch); break;
      case 'device': out.ret = JSON.stringify(store.device()); break;
      case 'export': out.ret = store.exportData(); break;
      case 'import':
        // Whatever it throws is compared: with a case that throws nothing as well.
        try { out.ret = String(store.importData(op.text)); } catch (e) { out.err = e.name === 'SyntaxError' ? 'SyntaxError' : e.message; }
        break;
      case 'resetAll': store.resetAll(); break;
      case 'sync':
        try {
          const result = await sync.syncNow();
          out.ret = result ? String(result.pulled) : 'none';
        } catch (e) {
          if (!/^GitHub error/.test(e.message)) throw e;
          out.ret = 'fail';
        }
        break;
      case 'devices': out.ret = JSON.stringify(sync.devices()); break;
      case 'get': out.ret = JSON.stringify(store.get(op.key)); break;
      case 'set': store.set(op.key, op.v); break;
      case 'remove': store.remove(op.key); break;
      case 'quota': H.setQuota(op.quota); break;
      case 'outside':
        if (op.text === null) localStorage.removeItem(op.key); else H.rawSet(op.key, op.text);
        break;
      case 'guessName': out.ret = H.asDevice(op.ua, op.touch, () => I.store.guessDeviceName()); break;
      default: throw new Error(`no step called ${op.op}`);
    }
  } catch (e) {
    out.threw = String(e && e.stack || e);
  }
  await H.settle();
  if (grid) await frames(3);
  if (H.errors.length) out.threw = (out.threw ? out.threw + ' | ' : '') + H.errors.splice(0).join(' | ');
  return out;
}

// Runs in the page: what is stored and where the player and the routine stand.
function look() {
  const I = window.__inside;
  const stored = {};
  for (let i = 0; i < localStorage.length; i++) stored[localStorage.key(i)] = localStorage.getItem(localStorage.key(i));
  const p = I.app.player;
  let ps = '-';
  if (p.open) {
    const done = document.querySelector('#player .p-done-screen');
    const count = done ? done.textContent.match(/(\d+)\/\d+ exercises logged today/)[1] : '';
    // As tools/diff/cases.mjs writes it (playerSummary): a timer's time is the number it stands for.
    const timer = p.timer ? `${String(Number(p.timer.remaining))}:${p.timer.running ? 1 : 0}` : '';
    ps = [p.idx, String(p.reps), p.editing ? 1 : 0, done ? `fin${count}` : '', timer].join('|');
  }
  const R = I.routine;
  const st = R.st;
  const live = st ? [R.active.id, st.i, st.phase === 'hold' ? 'hold' : 'rest', String(Number(st.remaining)), st.running ? 1 : 0].join('|') : '-';
  const rows = R.SERIES.map(s => {
    const done = R.doneMap[s.id];
    const q = R.progress[s.id];
    return [q || null, done || null, Number(done ? s.slots.length : q ? q.i : 0)];
  });
  // Where the app is, as tools/diff/cases.mjs writes it (screenSummary).
  const inOrder = o => Object.entries(o).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const scrolled = inOrder(I.app.scrollMem).filter(([, y]) => y).map(([view, y]) => `${view}=${y}`).join(',');
  const groups = inOrder(I.app.groupMem).filter(([, group]) => group !== 'all').map(([cat, group]) => `${cat}=${group}`).join(',');
  const s = I.app.state;
  const gs = `${s.tab}|${s.cat}|${s.group}|${window.scrollY}|${scrolled}|${groups}`;
  // What the app said since the step before, and what stands in the toast now: its last message.
  const said = window.__harness.said.splice(0);
  const standing = document.getElementById('toast').firstChild?.nodeValue ?? '';
  // How many requests the page has made since it was opened, when the next sync begins by itself, and every button that is switched off.
  const sync = { asked: window.__harness.github.asked, due: window.__harness.due, off: [...document.querySelectorAll('button:disabled')].map(b => [b.dataset.act, b.textContent]) };
  return { stored, ps, rs: `${live}|${JSON.stringify(rows)}`, gs, now: window.__harness.now, said, standing, aside: window.__harness.rowAside(), waits: I.app.swipeJustDragged, sync };
}

// Runs in the page: everything that stands on the player's page, or null while the player is
// closed. The same list that readPlayer of tools/diff/cases.mjs makes from the HTML in Node, made
// here from the elements themselves: what a browser built from that HTML and what the app has
// changed in it since. Every element has to be one that is known here, in a place where it
// belongs, and words that are not read fail the reading.
function playerOnThePage() {
  const root = document.getElementById('player');
  if (root.hidden) return null;
  const page = [];
  const fail = (el, why) => { throw new Error(`${why}: ${el.outerHTML.replace(/\s+/g, ' ').slice(0, 300)}`); };
  const label = el => el.getAttribute('aria-label');
  const seen = el => el.checkVisibility({ visibilityProperty: true });
  /** The words an element holds itself, outside the elements in it. */
  const own = el => [...el.childNodes].filter(n => n.nodeType === Node.TEXT_NODE).map(n => n.nodeValue).join('');
  /** An element holds these elements, in this order, and no words of its own unless they are read. */
  const holds = (el, kids, words = false) => {
    const has = [...el.children].map(k => k.localName).join(' ');
    if (has !== kids) fail(el, `"${has}" stands where "${kids}" belongs`);
    if (!words && own(el).trim() !== '') fail(el, 'words that are not read');
  };
  /** A number in bold, by the name the app finds it under. */
  const bold = (el, id) => {
    const b = el.querySelector(':scope > b');
    if (!b || b.id !== id) fail(el, `no ${id} in it`);
    holds(b, '', true);
    return b;
  };
  const drawing = el => {
    const svg = el.querySelector(':scope > svg');
    if (!svg || [...svg.children].some(k => k.localName !== 'path') || !svg.children.length || svg.textContent.trim() !== '') fail(el, 'no drawing in it, or more than a drawing');
  };

  const read = el => {
    const p = el.dataset.p;
    const kind = [el.localName, ...el.classList].join('.') + (p ? ` ${p}` : '');
    switch (kind) {
      // — the frame —
      case 'div.p-card': holds(el, [...el.children].some(k => k.matches('.p-done-screen')) ? 'div div' : 'div div div button p'); break;
      case 'div.p-top': holds(el, [...el.children].length === 3 && el.children[2].localName === 'span' ? 'button span span' : 'button span button'); break;
      case 'button.iconbtn close': holds(el, 'svg'); drawing(el); page.push(['close', label(el)]); return;
      case 'span.p-count': holds(el, '', true); page.push(['count', el.textContent]); return;
      case 'button.iconbtn prev': holds(el, 'svg'); drawing(el); page.push(['prev', label(el), seen(el) ? 1 : 0]); return;
      case 'span':
        // Where the button for the exercise before would stand, after the last exercise.
        if (!el.parentElement.matches('.p-top') || el.getAttribute('style') !== 'width:34px') fail(el, 'a span that is not known');
        holds(el, '');
        return;
      case 'div.p-segments': case 'div.p-segments.many': {
        const marks = [...el.children];
        if (own(el).trim() !== '' || marks.some(m => m.localName !== 'i' || m.childNodes.length)) fail(el, 'more than marks');
        const lit = marks.filter(m => m.classList.contains('done')).length;
        if (marks.some((m, k) => m.classList.contains('done') !== k < lit)) fail(el, 'a mark that is lit after one that is not');
        page.push(['marks', lit, marks.length, el.classList.contains('many') ? 1 : 0]);
        return;
      }
      case 'div.p-body': case 'div.p-body.slide': {
        const kids = [...el.children].map(k => [k.localName, ...k.classList].join('.')).join(' ');
        if (!/^button\.p-img div\.p-name( div\.p-pt)?( p\.p-cue)? div\.p-badges div\.seg (div\.stepper|button\.p-clock)$/.test(kids)) fail(el, `"${kids}" in the body`);
        if (own(el).trim() !== '') fail(el, 'words that are not read');
        page.push(['body', el.classList.contains('slide') ? 1 : 0]);
        break;
      }
      // — the exercise —
      case 'button.p-img zoom': {
        holds(el, 'img');
        const img = el.firstElementChild;
        if (img.getAttribute('alt') !== '') fail(el, 'a figure with words for a screen reader');
        page.push(['zoom', label(el), img.getAttribute('src')]);
        return;
      }
      case 'div.p-name': holds(el, '', true); page.push(['name', el.textContent]); return;
      case 'div.p-pt': holds(el, '', true); page.push(['pt', el.textContent]); return;
      case 'p.p-cue': holds(el, '', true); page.push(['cue', el.textContent]); return;
      // — weight, sets, per side, and the button that opens their steppers —
      case 'div.p-badges': {
        const kids = [...el.children].map(k => [k.localName, ...k.classList].join('.')).join(' ');
        if (!/^(div\.wedit |span\.kg )?(div\.wedit |span\.bside )?(span\.bside )?button\.editbtn(\.on)?$/.test(kids)) fail(el, `"${kids}" among the badges`);
        if (own(el).trim() !== '') fail(el, 'words that are not read');
        break;
      }
      case 'div.wedit': {
        const kids = [...el.children].map(k => `${k.localName} ${k.dataset.p ?? ''}`).join(', ');
        if (kids !== 'button wminus, button wtype, button wplus' && kids !== 'button sminus, span , button splus') fail(el, `"${kids}" around a number`);
        if (own(el).trim() !== '') fail(el, 'words that are not read');
        break;
      }
      case 'button.wbtn wminus': case 'button.wbtn wplus': case 'button.wbtn sminus': case 'button.wbtn splus':
        holds(el, '', true); page.push([p, label(el)]); return;
      case 'button.wval wtype': holds(el, 'b', true); page.push(['wtype', label(el), bold(el, 'pWeight').textContent, own(el)]); return;
      case 'span.kg': holds(el, 'b', true); page.push(['kg', bold(el, 'pWeight').textContent, own(el)]); return;
      case 'span.wval.flat': holds(el, 'b', true); page.push(['sets', bold(el, 'pSets').textContent, own(el)]); return;
      case 'span.bside': holds(el, '', true); page.push(['badge', el.textContent]); return;
      case 'button.editbtn edit': case 'button.editbtn.on edit': {
        // It says which of the two it will do three times over: its class, its drawing and its word.
        const on = el.classList.contains('on');
        holds(el, on ? '' : 'svg', true);
        if (!on) drawing(el);
        if (own(el).trim() !== (on ? 'OK' : 'Edit')) fail(el, 'an edit button that does not hang together');
        page.push(['edit', label(el), own(el).trim(), on ? 1 : 0]);
        return;
      }
      // — how it is counted —
      case 'div.seg':
        if (el.getAttribute('role') !== 'group') fail(el, 'no group for a screen reader');
        holds(el, 'button button');
        page.push(['seg', label(el)]);
        break;
      case 'button mode': case 'button.on mode':
        holds(el, '', true); page.push(['mode', el.dataset.mode, el.textContent, el.classList.contains('on') ? 1 : 0]); return;
      case 'div.stepper': {
        const kids = [...el.children].map(k => `${k.localName} ${k.dataset.p ?? ''}`).join(', ');
        if (!['div ', 'button minus, div , button plus', 'button tminus, div , button tplus'].includes(kids)) fail(el, `"${kids}" around the count`);
        if (own(el).trim() !== '') fail(el, 'words that are not read');
        break;
      }
      case 'button minus': case 'button plus': case 'button tminus': case 'button tplus':
        holds(el, '', true); page.push([p, label(el)]); return;
      case 'div.val': {
        holds(el, 'b span');
        const b = el.firstElementChild;
        const steppers = [...el.parentElement.children].map(k => k.dataset.p ?? '').join();
        if (b.id === 'pReps' && steppers !== '' && steppers !== 'minus,,plus') fail(el, 'reps between the wrong buttons');
        if (b.id === 'pDur' && steppers !== 'tminus,,tplus') fail(el, 'a length between the wrong buttons');
        if (b.id !== 'pReps' && b.id !== 'pDur') fail(el, 'a count that is not known');
        holds(b, '', true); holds(el.lastElementChild, '', true);
        page.push([b.id === 'pReps' ? 'reps' : 'length', b.textContent, el.lastElementChild.textContent]);
        return;
      }
      case 'button.p-clock pausetime': {
        holds(el, 'b span');
        const b = bold(el, 'pTime');
        if ([...b.classList].some(c => c !== 'paused')) fail(el, 'a clock with a class that is not known');
        holds(el.lastElementChild, '', true);
        page.push(['pausetime', label(el), b.textContent, el.lastElementChild.textContent, b.classList.contains('paused') ? 1 : 0]);
        return;
      }
      // — the foot —
      case 'button.donebtn done': holds(el, '', true); page.push(['done', el.textContent]); return;
      case 'p.p-nextline':
        if (el.children.length) { holds(el, 'b', true); holds(el.firstElementChild, '', true); page.push(['next', own(el), el.firstElementChild.textContent]); } else page.push(['next', el.textContent]);
        return;
      // — after the last exercise —
      case 'div.p-body.p-done-screen': holds(el, 'h2 p button'); break;
      case 'h2': holds(el, '', true); page.push(['title', el.textContent]); return;
      case 'p': holds(el, '', true); page.push(['line', el.textContent]); return;
      case 'button.donebtn close': holds(el, '', true); page.push(['back', el.textContent]); return;
      default: fail(el, `"${kind}" is not known on the player's page`);
    }
    for (const kid of el.children) read(kid);
  };
  if (root.children.length !== 1 || [...root.childNodes].some(n => n.nodeType === Node.TEXT_NODE && n.nodeValue.trim() !== '')) fail(root, 'more than one card in the player');
  read(root.firstElementChild);
  return page;
}

// Runs in the page: everything that stands on the Routine screen, or null while another tab is the
// chosen one. The same list that readRoutine of tools/diff/cases.mjs makes from the HTML in Node,
// made here from the elements: what a browser built from that HTML, and what it took of the widths
// and of the ring, at the drawing and at every change in place since. A width or a turn that the
// browser did not take is null here as it is in Node, and one that it took is the number the browser
// gives back, which it writes with six digits (sixDigits). The overview's fillings are measured
// against their bars as well (`fills`): that is what holds the rule that a filling without a width
// is as wide as its bar. Anything on the screen that is not known here fails the reading.
function routineOnThePage() {
  const I = window.__inside;
  if (I.app.state.tab !== 'routine') return null;
  const view = document.getElementById('view');
  const fail = (el, why) => { throw new Error(`${why}: ${el.outerHTML.replace(/\s+/g, ' ').slice(0, 300)}`); };
  const own = el => [...el.childNodes].filter(n => n.nodeType === Node.TEXT_NODE).map(n => n.nodeValue).join('');
  const named = el => [el.localName, ...el.classList].join('.');
  /** An element is this one, holds these elements in this order, and no words of its own unless they are read. */
  const is = (el, name, kids, words = false) => {
    if (named(el) !== name) fail(el, `"${named(el)}" stands where "${name}" belongs`);
    const has = [...el.children].map(named).join(' ');
    if (has !== kids) fail(el, `"${has}" stands in it where "${kids}" belongs`);
    if (!words && own(el).trim() !== '') fail(el, 'words that are not read');
    return [...el.children];
  };
  /** What an element may say about itself, and nothing else: each attribute by its name, with what it must hold where that is fixed. */
  const says = (el, allowed) => {
    for (const a of el.attributes) {
      if (!(a.name in allowed)) fail(el, `an attribute that is not read, ${a.name}`);
      if (allowed[a.name] !== null && a.value !== allowed[a.name]) fail(el, `${a.name} is "${a.value}" and not "${allowed[a.name]}"`);
    }
    for (const name of Object.keys(allowed)) if (allowed[name] !== null && !el.hasAttribute(name)) fail(el, `no ${name}`);
  };
  const words = (el, name) => { is(el, name, '', true); return el.textContent; };
  /** How wide the browser took a filling, in hundredths of its bar: a number, or null where it took none. */
  const width = el => {
    const w = el.style.width;
    if (el.style.length !== (w === '' ? 0 : 1)) fail(el, 'a filling with more than a width');
    if (w === '') return null;
    if (!/%$/.test(w)) fail(el, 'a width that is not in hundredths');
    return parseFloat(w);
  };
  if (view.children.length !== 1 || own(view).trim() !== '') {
    const first = view.firstElementChild;
    // The classic app draws History, Settings or the grid where the routine's screen stood: see undoOverTheRoutine in tools/diff/cases.mjs.
    if (first && first.matches('div.history-wrap, div.settings-wrap, div.topbar')) return { over: first.className };
    fail(view, 'more than one thing on the Routine screen');
  }
  const root = view.firstElementChild;
  if (root.matches('div.history-wrap, div.settings-wrap, div.topbar')) return { over: root.className };
  const page = [];
  const fills = [];
  const measured = (what, fill, taken) => {
    const bar = fill.parentElement;
    fills.push({ what, taken, wide: fill.getBoundingClientRect().width, bar: bar.getBoundingClientRect().width, clips: getComputedStyle(bar).overflowX });
  };

  if (named(root) === 'div.routine-wrap') {
    const [head, tagline, cycle, grid, src] = is(root, 'div.routine-wrap', 'div.r-head p.r-tagline div.cycle div.sc-grid p.r-src');
    const [name, total] = is(head, 'div.r-head', 'h2 span.r-total');
    page.push(['head', words(name, 'h2'), words(total, 'span.r-total')], ['tagline', words(tagline, 'p.r-tagline')]);
    const [top, bar] = is(cycle, 'div.cycle', 'div.cy-top div.cy-bar');
    const [count, left] = is(top, 'div.cy-top', 'span.cy-count span.cy-left');
    const [holds] = is(count, 'span.cy-count', 'b', true);
    // The number stands first, and the words after it.
    if (count.firstChild !== holds) fail(count, 'words before the number of holds');
    page.push(['cycle', words(holds, 'b'), own(count), words(left, 'span.cy-left')]);
    if (own(bar).trim() !== '') fail(bar, 'words in the bar of the cycle');
    for (const seg of bar.children) {
      const [fill] = is(seg, 'span.cy-seg', 'i');
      is(fill, 'i', '');
      says(fill, { style: null });
      const taken = width(fill);
      page.push(['seg', taken]);
      measured('a piece of the cycle\'s bar', fill, taken);
    }
    if (own(grid).trim() !== '') fail(grid, 'words between the cards');
    for (const card of grid.children) {
      const done = card.classList.contains('is-done');
      const [cardHead, cardBar, foot] = is(card, done ? 'div.sc.is-done' : 'div.sc', 'div.sc-head div.sc-bar div.sc-foot');
      const [title, blocks, meta] = is(cardHead, 'div.sc-head', 'span.sc-name span.sc-blocks span.sc-meta');
      const [fill] = is(cardBar, 'div.sc-bar', 'i');
      is(fill, 'i', '');
      says(fill, { style: null });
      const taken = width(fill);
      const status = foot.children[0];
      const act = foot.children[1];
      const statusDone = !!status && status.classList.contains('done');
      const ghost = !!act && act.classList.contains('ghost');
      is(foot, 'div.sc-foot', `span.sc-status${statusDone ? '.done' : ''} button.sc-act${ghost ? '.ghost' : ''}`);
      says(act, { class: null, 'data-r': null, 'data-s': null });
      if (act.dataset.r !== 'start' && act.dataset.r !== 'resume') fail(act, 'a button of a card that neither starts nor carries on');
      page.push(
        ['card', act.dataset.s, words(title, 'span.sc-name'), words(blocks, 'span.sc-blocks'), words(meta, 'span.sc-meta'), done ? 1 : 0], ['bar', taken],
        ['status', words(status, named(status)), statusDone ? 1 : 0], ['act', act.dataset.r, act.dataset.s, words(act, named(act)), ghost ? 1 : 0],
      );
      measured('the bar of a card', fill, taken);
    }
    page.push(['src', words(src, 'p.r-src')]);
    return { page, fills };
  }

  if (named(root) === 'div.routine-wrap.r-hero') {
    const kids = [...root.children];
    const back = kids[kids.length - 1];
    const ghost = !!back && back.classList.contains('ghost');
    is(root, 'div.routine-wrap.r-hero', `h2 p.tagline ${kids.length === 4 ? 'button.bigbtn ' : ''}button.bigbtn${ghost ? '.ghost' : ''}`);
    page.push(['title', words(kids[0], 'h2')], ['line', words(kids[1], 'p.tagline')]);
    if (kids.length === 4) {
      says(kids[2], { class: null, 'data-r': 'start', 'data-s': null });
      page.push(['act', 'start', kids[2].dataset.s, words(kids[2], 'button.bigbtn'), 0]);
    }
    says(back, { class: null, 'data-r': 'overview' });
    page.push(['act', 'overview', '', words(back, named(back)), ghost ? 1 : 0]);
    return { page, fills };
  }

  const [main, rail] = is(root, 'div.routine-wrap.rplayer', 'div.rp-main div.rp-rail');
  const [panel, side] = is(main, 'div.rp-main', 'div.rp-panel div.rp-side');
  const [slotline, fig, sess] = is(panel, 'div.rp-panel', 'div.rp-slotline div.rp-fig div.rp-sess');
  const [slot, left] = is(slotline, 'div.rp-slotline', 'span span');
  says(slot, {});
  says(left, { id: 'pRem' });
  const [img] = is(fig, 'div.rp-fig', 'img');
  says(img, { src: null, alt: '' });
  const [fill] = is(sess, 'div.rp-sess', 'i');
  is(fill, 'i', '');
  says(fill, { id: 'pBar', style: null });
  page.push(['slot', words(slot, 'span')], ['left', words(left, 'span')], ['figure', img.getAttribute('src')], ['bar', width(fill)]);

  const sided = side.children[0] && side.children[0].children.length === 1;
  const [nameEl, cue, ring] = is(side, 'div.rp-side', 'div.rp-name p.rp-cue div.rp-ring');
  is(nameEl, 'div.rp-name', sided ? 'span.pl-side' : '', true);
  page.push(['name', own(nameEl)]);
  if (sided) {
    // The side stands after the name.
    if (nameEl.lastChild !== nameEl.firstElementChild) fail(nameEl, 'words after the side');
    page.push(['side', words(nameEl.firstElementChild, 'span.pl-side')]);
  }
  page.push(['cue', words(cue, 'p.rp-cue')]);
  const [svg, inner] = is(ring, 'div.rp-ring', 'svg div.rp-ring-in');
  says(svg, { viewBox: '0 0 180 180', 'aria-hidden': 'true' });
  const [track, arc] = is(svg, 'svg', 'circle.rr-track circle.rr-arc');
  says(track, { class: null, cx: '90', cy: '90', r: '78' });
  says(arc, { class: null, id: 'pArc', cx: '90', cy: '90', r: '78', style: null });
  // The dash is as long as the circle, so one dash and one gap go around it once.
  const dash = arc.style.strokeDasharray;
  if (Math.abs(parseFloat(dash) - 2 * Math.PI * 78) > 0.001 || !/^[\d.]+(px)?$/.test(dash)) fail(arc, `a dash that is not as long as the circle, "${dash}"`);
  const turn = arc.style.strokeDashoffset;
  if (arc.style.length !== (turn === '' ? 1 : 2)) fail(arc, 'a ring with more than its dash and its turn');
  if (turn !== '' && !/^-?[\d.]+(e[-+]?\d+)?(px)?$/.test(turn)) fail(arc, `a turn that is no plain number, "${turn}"`);
  page.push(['ring', turn === '' ? null : parseFloat(turn)]);
  const [clock, phase] = is(inner, 'div.rp-ring-in', `span.rp-clock span.rp-phase${inner.children[1] && inner.children[1].classList.contains('rest') ? '.rest' : ''}`);
  says(clock, { class: null, id: 'pClock' });
  says(phase, { class: null, id: 'pPhase' });
  page.push(['clock', words(clock, 'span.rp-clock')], ['phase', words(phase, named(phase)), phase.classList.contains('rest') ? 1 : 0]);

  const [lab, railGrid] = is(rail, 'div.rp-rail', 'div.rail-lab div.rail-grid');
  const [upNext, holdsLeft] = is(lab, 'div.rail-lab', 'span span');
  page.push(['next', words(upNext, 'span'), words(holdsLeft, 'span')]);
  if (own(railGrid).trim() !== '') fail(railGrid, 'words between the figures of what comes next');
  for (const item of railGrid.children) {
    const now = item.classList.contains('now');
    const [tile, cap] = is(item, now ? 'div.rail-item.now' : 'div.rail-item', 'div.rail-tile span.rail-cap');
    const [figure] = is(tile, 'div.rail-tile', 'img');
    says(figure, { src: null, alt: '', loading: 'lazy' });
    const withSide = cap.children.length === 2;
    const [label, sideOf] = is(cap, 'span.rail-cap', withSide ? 'span b' : 'span');
    page.push(['rail', figure.getAttribute('src'), words(label, 'span'), withSide ? words(sideOf, 'b') : '', now ? 1 : 0]);
  }
  return { page, fills };
}

// A width or a turn that the browser gives back is the number the classic app wrote, with six
// digits: it may be one off in the last of them, and a millionth off where it is next to nothing.
const sixDigits = (seen, written) => seen === written || Math.abs(seen - written) <= Math.max(1e-6, 10 ** (Math.floor(Math.log10(Math.abs(written))) - 5));

/**
 * Is the Routine screen in Chromium the one Node read? Words have to be the
 * same, and a number that the page took has to be the one that was written,
 * to the six digits a browser keeps. Answers what differs, or nothing.
 */
function routineDiffers(seen, op, most) {
  if (op.ro) return seen && seen.over ? null : `Node saw another screen drawn over the routine's, and Chromium shows ${seen ? 'the routine\'s' : 'another tab'}`;
  if (op.rp === undefined) return seen === null ? null : `Chromium shows the Routine screen, and Node has another tab`;
  if (!seen || !seen.page) return `Node shows the Routine screen, and Chromium ${seen ? `another screen over it (${seen.over})` : 'has another tab'}`;
  const node = JSON.parse(op.rp);
  const whole = () => `\n      in Chromium: ${JSON.stringify(seen.page)}\n      in Node:     ${op.rp}`;
  if (node.length !== seen.page.length) return `the Routine screen holds ${seen.page.length} things, in Node ${node.length}${whole()}`;
  for (let i = 0; i < node.length; i++) {
    const a = seen.page[i], b = node[i];
    if (a.length !== b.length) return `the Routine screen differs at ${JSON.stringify(b)}${whole()}`;
    for (let k = 0; k < a.length; k++) {
      if (typeof a[k] === 'number' && typeof b[k] === 'number' && (b[0] === 'seg' || b[0] === 'bar' || b[0] === 'ring') && k === 1) {
        if (!sixDigits(a[k], b[k])) return `the page took ${a[k]} for ${b[0]}, and the classic app wrote ${b[k]}${whole()}`;
        most.numbers++;
        if (a[k] !== b[k]) most.rounded++;
      } else if (a[k] !== b[k]) {
        return `the Routine screen differs at ${JSON.stringify(b)}, in Chromium ${JSON.stringify(a)}${whole()}`;
      }
    }
  }
  // What the browser made of the overview's widths: a filling is as wide as the classic app said, in
  // hundredths of its bar, and as wide as its bar where the browser took no width. And the bar
  // shows nothing beyond its own end.
  for (const f of seen.fills) {
    if (f.clips !== 'hidden') return `${f.what} shows what hangs out of it (overflow: ${f.clips})`;
    if (!(f.bar > 0)) return `${f.what} has no width on the page`;
    const share = f.taken === null ? 1 : f.taken / 100;
    // Past a thousand bars a browser keeps a width of its own.
    if (share > 1000 ? f.wide < f.bar * 1000 : Math.abs(f.wide - f.bar * share) > 0.05 + f.bar * share * 1e-5) {
      return `${f.what} is ${f.wide} px wide in a bar of ${f.bar} px, and the page took ${f.taken === null ? 'no width' : f.taken + '%'}`;
    }
    most.fills++;
    if (f.taken === null) most.full++;
    else if (f.taken > 100) most.over++;
  }
  return null;
}

// Runs in the page: everything that stands on the History screen, or null while another tab is the
// chosen one. The same list that readHistory of tools/diff/cases.mjs makes from the HTML in Node,
// made here from the elements. A bar's height is what the browser took of what was written, and null
// where it took none. Beside the list it says what the classic app measured on the page (`measured`):
// how many chips it dropped, and whether the heat map shows the newest of its weeks. Anything on the
// screen that is not known here fails the reading.
function historyOnThePage() {
  if (window.__inside.app.state.tab !== 'history') return null;
  const view = document.getElementById('view');
  const fail = (el, why) => { throw new Error(`${why}: ${el.outerHTML.replace(/\s+/g, ' ').slice(0, 300)}`); };
  const own = el => [...el.childNodes].filter(n => n.nodeType === Node.TEXT_NODE).map(n => n.nodeValue).join('');
  const named = el => [el.localName, ...el.classList].join('.');
  /** An element is this one, holds these elements in this order, and no words of its own unless they are read. */
  const is = (el, name, kids, words = false) => {
    if (named(el) !== name) fail(el, `"${named(el)}" stands where "${name}" belongs`);
    const has = [...el.children].map(named).join(' ');
    if (has !== kids) fail(el, `"${has}" stands in it where "${kids}" belongs`);
    if (!words && own(el).trim() !== '') fail(el, 'words that are not read');
    return [...el.children];
  };
  /** What an element says about itself is this and nothing else. A value of null is any value. */
  const says = (el, allowed) => {
    for (const a of el.attributes) {
      if (!(a.name in allowed)) fail(el, `an attribute that is not read, ${a.name}`);
      if (allowed[a.name] !== null && a.value !== allowed[a.name]) fail(el, `${a.name} is "${a.value}" and not "${allowed[a.name]}"`);
    }
    for (const name of Object.keys(allowed)) if (!el.hasAttribute(name)) fail(el, `no ${name}`);
  };
  const words = (el, name) => { is(el, name, '', true); return el.textContent; };
  const drawing = el => {
    if (named(el) !== 'svg' || !el.children.length || [...el.children].some(k => k.localName !== 'path' && k.localName !== 'circle') || el.textContent.trim() !== '') fail(el, 'more or less than a drawing');
  };
  const classOf = (el, always, more) => {
    const extra = [...el.classList].filter(c => !always.includes(c));
    if (always.some(c => !el.classList.contains(c)) || extra.some(c => !more.includes(c))) fail(el, 'a class that is not read');
    return extra;
  };

  if (own(view).trim() !== '') fail(view, 'words beside the History screen');
  const root = view.firstElementChild;
  // A tick that is called as a function draws the grid, on whatever screen the app is.
  if (root && root.matches('div.topbar')) return { over: root.className };
  if (view.children.length !== 1) fail(view, 'more than one thing on the History screen');
  if (root.matches('div.settings-wrap')) return { settings: true };
  if (named(root) !== 'div.history-wrap' || own(root).trim() !== '') fail(root, 'something else where the History screen belongs');

  const page = [];
  const measured = { dropped: 0, rows: 0, newest: null };
  const parts = [...root.children];
  const next = (name = null) => {
    const el = parts.shift();
    if (!el) fail(root, `the screen ends where ${name ?? 'something'} belongs`);
    if (name !== null && named(el) !== name) fail(el, `"${named(el)}" stands where "${name}" belongs`);
    return el;
  };

  const [title, actions] = is(next(), 'div.h-head', 'h2.h-title div.h-actions');
  const [theme, gear] = is(actions, 'div.h-actions', 'button.themebtn button.iconbtn');
  says(theme, { class: 'themebtn', 'data-act': 'theme', 'aria-label': null, title: 'Theme' });
  says(gear, { class: 'iconbtn', 'data-act': 'gear', 'aria-label': null });
  for (const b of [theme, gear]) { if (own(b).trim() !== '' || b.children.length !== 1) fail(b, 'more in a button than its drawing'); drawing(b.firstElementChild); }
  page.push(['head', words(title, 'h2.h-title'), theme.getAttribute('aria-label'), gear.getAttribute('aria-label')]);

  if (parts[0] && named(parts[0]) === 'div.empty') {
    const el = next();
    is(el, 'div.empty', 'br b', true);
    const texts = [...el.childNodes].map(n => (n.nodeType === Node.TEXT_NODE ? n.nodeValue : n.localName === 'b' ? words(n, 'b') : '\n'));
    if (texts.length !== 5 || texts[1] !== '\n') fail(el, 'an empty screen that is not known');
    page.push(['nothing', texts[0], texts[2], texts[3], texts[4]]);
    if (parts.length) fail(parts[0], 'more on an empty screen');
    return { page, measured };
  }

  const tiles = [...next('div.h-tiles').children];
  if (tiles.length !== 3) fail(root, 'not three tiles');
  const on = classOf(tiles[0], ['h-tile', 'link'], ['on']).length === 1;
  says(tiles[0], { class: null, 'data-act': 'weights', 'aria-pressed': String(on) });
  const [added, addedOf, chev] = is(tiles[0], on ? 'button.h-tile.link.on' : 'button.h-tile.link', `b.sage span i.t-chev${on ? '.open' : ''}`);
  drawing(chev.firstElementChild);
  page.push(['tile', words(added, 'b.sage'), words(addedOf, 'span'), on ? 1 : 0]);
  for (const [tile, number] of [[tiles[1], 'b.sage'], [tiles[2], 'b']]) {
    const [n, of] = is(tile, 'div.h-tile', `${number} span`);
    page.push(['tile', words(n, number), words(of, 'span')]);
  }

  const [top, heads, scroll] = is(next(), 'div.h-card.heat', 'div.heat-top div.heat-heads div.heat-scroll');
  const [since, legend] = is(top, 'div.heat-top', 'span span.heat-legend');
  is(legend, 'span.heat-legend', 'i.l0 i.l1 i.l2 i.l3', true);
  // "less", the four shades from the palest on, "more".
  if (legend.firstChild.nodeType !== Node.TEXT_NODE || legend.lastChild.nodeType !== Node.TEXT_NODE || legend.childNodes.length !== 6) fail(legend, 'a legend that is not known');
  const weekdays = is(heads, 'div.heat-heads', Array(8).fill('span').join(' ')).map(h => words(h, 'span'));
  if (weekdays[0] !== '') fail(heads, 'a word above the months');
  page.push(['heat', words(since, 'span'), legend.firstChild.nodeValue, legend.lastChild.nodeValue, ...weekdays.slice(1)]);
  const [map] = is(scroll, 'div.heat-scroll', 'div.heat-grid');
  const squares = [...map.children];
  if (own(map).trim() !== '' || squares.length % 8) fail(map, 'a heat map that is not made of weeks');
  for (let at = 0; at < squares.length; at += 8) {
    page.push(['week', words(squares[at], 'span.heat-mon'), ...squares.slice(at + 1, at + 8).map(q => {
      const kind = /^l([0-3])( fut)?$/.exec(q.className);
      if (!kind || q.localName !== 'i' || q.childNodes.length) fail(q, 'a square that is not known');
      says(q, { class: null, title: null });
      return [Number(kind[1]), kind[2] ? 1 : 0, q.title];
    })]);
  }
  // Five weeks high, and the last of them in sight. Where there is no week nothing is measured.
  if (squares.length) {
    const last = squares[squares.length - 1].getBoundingClientRect(), box = scroll.getBoundingClientRect();
    if (Math.abs(box.height - (last.height * 5 + 20)) > 1.01) fail(scroll, `the heat map is ${box.height} px high, and five weeks are ${last.height * 5 + 20}`);
    measured.newest = scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight - 1 ? 'in sight' : 'out of sight';
  } else if (scroll.style.maxHeight !== '') {
    fail(scroll, 'a heat map with no week that was measured');
  }

  /** A row that can be pulled aside: what it is about, and what lies on it. One that lies aside says so with a class (rowAside). */
  const swiped = el => {
    const [open] = classOf(el, ['swipe'], ['open']);
    const [bin, body] = is(el, `div.swipe${open ? '.open' : ''}`, 'button.swipe-del div.swipe-body');
    says(el, { class: null, 'data-target': null });
    says(bin, { class: 'swipe-del', 'data-del': el.dataset.target, 'aria-label': 'Delete' });
    if (bin.children.length !== 1 || own(bin).trim() !== '') fail(bin, 'more in a delete button than its drawing');
    drawing(bin.firstElementChild);
    if (body.children.length !== 1 || own(body).trim() !== '' || body.getAttribute('style')) fail(body, 'a row with more than one thing on it');
    const parts = el.dataset.target.split(':');
    if (parts.length !== (parts[0] === 'day' ? 2 : 3)) fail(el, 'an address that is not known');
    return [parts, body.firstElementChild];
  };
  const day = (row, open) => {
    says(row, { class: null, 'data-day': null });
    const [main, chips, chevron] = is(row, open ? 'button.d-row.head' : 'button.d-row', `span.d-main span.d-chips i.d-chev${open ? '.open' : ''}`);
    drawing(chevron.firstElementChild);
    const [label, meta] = is(main, 'span.d-main', 'b small');
    if (own(chips).trim() !== '') fail(chips, 'words between the chips');
    const all = [...chips.children];
    const more = open ? null : all.pop();
    const hidden = all.map(c => c.hidden);
    page.push(['day', row.dataset.day, words(label, 'b'), words(meta, 'small'), all.map(c => words(c, 'span.d-chip')), open ? 1 : 0]);
    // The chips that did not fit are the last ones, and "…" stands for them.
    const dropped = hidden.filter(Boolean).length;
    if (hidden.some((h, i) => h !== (i >= all.length - dropped))) fail(chips, 'a chip that was dropped before one that was not');
    if (open ? dropped : words(more, 'span.d-chip.d-more') !== '…' || more.hidden !== (dropped === 0)) fail(chips, 'chips that do not say whether there are more');
    measured.rows++;
    if (dropped) measured.dropped++;
  };
  const exercise = (el, onDay) => {
    const [[kind, d, ex], row] = swiped(el);
    if (kind !== 'ex' || d !== onDay || row.dataset.xrow !== `${d}|${ex}`) fail(el, 'an exercise of a day that does not hang together');
    says(row, { class: 'x-row', 'data-xrow': null });
    const [main, bars, weight] = is(row, 'button.x-row', 'span.x-main span.x-bars span.x-w');
    const [name, detail] = is(main, 'span.x-main', 'b small');
    if (own(bars).trim() !== '' || bars.children.length !== 6) fail(bars, 'not six bars');
    const heights = [...bars.children].map(b => {
      if (b.localName !== 'i' || b.childNodes.length) fail(b, 'a bar that is not known');
      if (b.className === 'none') { says(b, { class: 'none', title: null }); return ['none', b.title]; }
      says(b, { style: null, title: null });
      const height = b.style.height;
      if (b.style.length !== (height === '' ? 0 : 1) || (height !== '' && !/%$/.test(height))) fail(b, 'a bar with more than a height');
      return [height === '' ? null : parseFloat(height), b.title];
    });
    is(weight, 'span.x-w', weight.children.length ? 'b' : '');
    page.push(['ex', d, ex, words(name, 'b'), words(detail, 'small'), heights, weight.children.length ? words(weight.firstElementChild, 'b') : '']);
  };

  page.push(['lab', words(next('div.h-lab'), 'div.h-lab')]);
  if (on) {
    while (parts[0] && named(parts[0]) === 'div.h-lab.sub') {
      page.push(['month', words(next(), 'div.h-lab.sub')]);
      const list = next('div.h-card.list');
      if (own(list).trim() !== '' || !list.children.length) fail(list, 'a month with no change in it');
      for (const el of list.children) {
        const [[kind, d, ex], row] = swiped(el);
        if (kind === 'day') fail(el, 'a weight change that would delete a day');
        const [main, right] = is(row, 'div.w-row', 'span.x-main span.x-w');
        const [name, line] = is(main, 'span.x-main', 'b small');
        const [change, small] = is(right, 'span.x-w', 'b small');
        if (small.children.length !== 1 || own(small).trim() !== '') fail(small, 'more than how much it was');
        const [way] = classOf(small.firstElementChild, ['wchip'], ['up', 'down', 'flat']);
        page.push(['change', kind, d, ex, words(name, 'b'), words(line, 'small'), words(change, 'b'), way, words(small.firstElementChild, `span.wchip.${way}`)]);
      }
    }
  } else if (parts[0] && named(parts[0]) === 'div.h-card.list') {
    const list = next();
    if (own(list).trim() !== '') fail(list, 'words between the days');
    for (const el of list.children) {
      if (el.matches('div.swipe')) {
        const [[kind, d], row] = swiped(el);
        if (kind !== 'day' || row.dataset.day !== d) fail(el, 'a closed day that does not hang together');
        day(row, false);
        continue;
      }
      if (named(el) !== 'div.d-open' || own(el).trim() !== '') fail(el, 'something that is no day');
      const [head, ...rest] = el.children;
      day(head, true);
      for (const r of rest) {
        if (named(r) === 'div.x-head') page.push(['xhead', words(r, 'div.x-head')]);
        else exercise(r, head.dataset.day);
      }
    }
  }
  if (parts[0] && named(parts[0]) === 'div.empty.sm') {
    const el = next();
    if (!el.children.length) page.push(['none', words(el, 'div.empty.sm')]);
    else {
      is(el, 'div.empty.sm', 'b', true);
      const texts = [...el.childNodes].map(n => n.textContent);
      if (texts.length !== 3) fail(el, 'an empty list that is not known');
      page.push(['none', ...texts]);
    }
  }
  if (parts.length) fail(parts[0], 'more on the screen than is read');
  return { page, measured };
}

// Runs in the page: everything that stands in Settings, which are a page of the History screen. The
// same list that readSettings of tools/diff/cases.mjs makes from the HTML in Node, made here from the
// elements. Words are read as a browser shows them, with one blank for any white space.
//
// A button that is at work says so in place of its own words, and is read with null for them: what
// it says is asked for by itself (look). `typed` is what a step has typed into the field for a token,
// which stays there until the screen is drawn again.
function settingsOnThePage(typed) {
  const root = document.querySelector('#view > div.settings-wrap');
  const fail = (el, why) => { throw new Error(`${why}: ${el.outerHTML.replace(/\s+/g, ' ').slice(0, 300)}`); };
  const own = el => [...el.childNodes].filter(n => n.nodeType === Node.TEXT_NODE).map(n => n.nodeValue).join('');
  const named = el => [el.localName, ...el.classList].join('.');
  const oneLine = text => text.replace(/\s+/g, ' ');
  /** An element is this one, says exactly this about itself (a value of null is any), and holds these elements in this order. */
  const is = (el, name, kids, attributes = {}, words = false) => {
    if (!el || named(el) !== name) fail(el || root, `"${el ? named(el) : 'nothing'}" stands where "${name}" belongs`);
    const has = [...el.children].map(named).join(' ');
    if (has !== kids) fail(el, `"${has}" stands in it where "${kids}" belongs`);
    if (!words && own(el).trim() !== '') fail(el, 'words that are not read');
    for (const a of el.attributes) {
      if (a.name === 'class') continue;
      if (!(a.name in attributes) || (attributes[a.name] !== null && attributes[a.name] !== a.value)) fail(el, `an attribute that is not read, ${a.name}="${a.value}"`);
    }
    for (const a of Object.keys(attributes)) if (!el.hasAttribute(a)) fail(el, `no ${a}`);
    return [...el.children];
  };
  const words = (el, name, attributes = {}) => { is(el, name, '', attributes, true); return el.textContent; };
  const drawing = el => {
    if (named(el) !== 'svg' || !el.children.length || [...el.children].some(k => !['path', 'rect'].includes(k.localName)) || el.textContent.trim() !== '') fail(el, 'more or less than a drawing');
  };
  const seen = el => { if (!el.checkVisibility({ visibilityProperty: true })) fail(el, 'a button that cannot be seen'); };

  if (own(root).trim() !== '') fail(root, 'words beside the settings');
  const parts = [...root.children];
  const next = () => { if (!parts.length) fail(root, 'the settings end too early'); return parts.shift(); };
  const [back, title] = is(next(), 'div.h-head.back', 'button.iconbtn h2.set-title');
  drawing(is(back, 'button.iconbtn', 'svg', { 'data-act': 'h-back', 'aria-label': null })[0]);
  const page = [['settings', back.getAttribute('aria-label'), words(title, 'h2.set-title')]];
  const lab = () => page.push(['lab', words(next(), 'h3.set-lab')]);
  const button = el => {
    if (!['button.pill.accent', 'button.pill.ghost'].includes(named(el))) fail(el, 'a button that is not known');
    const more = el.hasAttribute('aria-expanded');
    const about = { 'data-act': null, ...(more ? { 'aria-expanded': null } : {}), ...(el.disabled ? { disabled: '' } : {}) };
    if (el.children.length) drawing(is(el, named(el), 'svg', about, true)[0]);
    else is(el, named(el), '', about, true);
    seen(el);
    page.push(['button', el.dataset.act, el.disabled ? null : oneLine(el.textContent).trim(), ...(more ? [{ true: 1, false: 0 }[el.getAttribute('aria-expanded')]] : [])]);
  };

  lab();
  const sync = next();
  if (named(sync) !== 'div.set-card.sync' || own(sync).trim() !== '' || sync.attributes.length !== 1) fail(sync, 'something else where the card about the sync belongs');
  const card = [...sync.children];
  if (card.length && named(card[0]) === 'ol.sync-steps') {
    is(sync, 'div.set-card.sync', 'ol.sync-steps div.sync-form p.sync-fine');
    if (own(card[0]).trim() !== '' || !card[0].children.length) fail(card[0], 'no steps where they belong');
    for (const li of card[0].children) {
      const [n, text] = is(li, 'li', 'i span');
      // Plain and bold in turn, from a plain piece to a plain piece.
      const pieces = [];
      for (const node of text.childNodes) {
        const bold = node.nodeType !== Node.TEXT_NODE;
        if (bold === (pieces.length % 2 === 0)) { if (bold) pieces.push(''); else fail(text, 'two plain pieces side by side'); }
        pieces.push(oneLine(bold ? words(node, 'b') : node.nodeValue));
      }
      if (pieces.length % 2 === 0) pieces.push('');
      page.push(['step', words(n, 'i'), ...pieces]);
    }
    const [field, connect] = is(card[1], 'div.sync-form', 'input button.pill.accent');
    is(field, 'input', '', { id: 'syncToken', type: 'password', placeholder: null, autocomplete: 'off', spellcheck: 'false' });
    if (field.value !== '' && field.value !== typed) fail(field, 'a field that somebody has written in');
    page.push(['field', field.placeholder]);
    button(connect);
    page.push(['fine', oneLine(words(card[2], 'p.sync-fine'))]);
  } else {
    const [stat, note, buttons, ...rest] = card;
    const [dot, says, devices] = is(stat, 'div.sync-stat', stat.children.length === 3 ? 'i.dot b span.sync-devices' : 'i.dot b');
    is(dot, 'i.dot', '', { 'aria-hidden': 'true' });
    page.push(['synced', words(says, 'b')]);
    if (devices) page.push(['devices', oneLine(words(devices, 'span.sync-devices', { title: null })).trimStart(), devices.title]);
    const [gist] = is(note, 'p.sync-note', 'code', {}, true);
    if (note.childNodes.length !== 3 || note.childNodes[1] !== gist) fail(note, 'a line about the gist that is not known');
    page.push(['note', oneLine(note.firstChild.nodeValue), words(gist, 'code'), oneLine(note.lastChild.nodeValue)]);
    if (named(buttons) !== 'div.sync-btns' || own(buttons).trim() !== '') fail(buttons, 'no buttons where they belong');
    for (const b of buttons.children) button(b);
    if (rest.length === 2) {
      const [fine, code, copy] = is(rest.shift(), 'div.sync-code', 'p.sync-fine div.code-out div.sync-btns');
      seen(code);
      page.push(['code', oneLine(words(fine, 'p.sync-fine')), words(code, 'div.code-out', { id: 'setupCode' })]);
      button(is(copy, 'div.sync-btns', 'button.pill.accent')[0]);
    }
    if (rest.length !== 1) fail(sync, 'more on the card about the sync than is read');
    page.push(['fine', oneLine(words(rest[0], 'p.sync-fine'))]);
  }

  lab();
  const data = next();
  if (named(data) !== 'div.set-card' || own(data).trim() !== '') fail(data, 'something else where the rows about the data belong');
  const row = el => {
    const [ico, text, value] = is(el, 'button.set-row', el.children.length === 3 ? 'span.set-ico span.set-text span.set-val' : el.querySelector('.danger') ? 'span.set-ico.danger span.set-text' : 'span.set-ico span.set-text', { 'data-act': null, ...(el.disabled ? { disabled: '' } : {}) });
    const red = ico.classList.contains('danger');
    drawing(is(ico, named(ico), 'svg')[0]);
    const [name, help] = is(text, 'span.set-text', `b${red ? '.danger' : ''} small`);
    seen(el);
    return ['row', el.dataset.act, words(name, `b${red ? '.danger' : ''}`), words(help, 'small'), value ? words(value, 'span.set-val') : '', red ? 1 : 0];
  };
  for (const el of data.children) page.push(row(el));

  lab();
  const themes = next();
  if (named(themes) !== 'div.setseg' || themes.getAttribute('role') !== 'group' || own(themes).trim() !== '') fail(themes, 'something else where the themes belong');
  page.push(['themes', themes.getAttribute('aria-label'), ...[...themes.children].map(b => {
    const on = b.classList.contains('on');
    const name = words(b, `button${on ? '.on' : ''}`, { 'data-act': 'theme-set', 'data-theme': null, 'aria-pressed': String(on) });
    seen(b);
    return [b.dataset.theme, name, on ? 1 : 0];
  })]);

  // The build that runs: v2 says that in words of its own. It is looked at and not written down.
  lab();
  const [version, v2] = is(next(), 'div.set-card', 'div.set-row.static button.set-row');
  is(version, 'div.set-row.static', 'span.set-text button.ghostpill', { id: 'verRow' });
  if (row(v2)[1] !== 'open-v2') fail(v2, 'another row than the one to v2');
  const report = next(), file = next();
  if (report.id !== 'layoutDiag' || !report.hidden) fail(report, 'something else where the hidden report belongs');
  is(file, 'input', '', { type: 'file', id: 'importFile', accept: 'application/json', hidden: '' });
  if (parts.length) fail(parts[0], 'more in Settings than is read');
  return { page };
}

// Runs in the page: everything that stands on the sheet of an exercise, or null while there is none.
// The same list that readSheet of tools/diff/cases.mjs makes from the HTML in Node, made here from
// the elements. The height of a bar is what the browser took, and null where it took none. Beside
// the list it says how high each bar was laid out in its track, in hundredths of it (`stands`).
function sheetOnThePage() {
  const sheet = document.getElementById('sheet');
  const fail = (el, why) => { throw new Error(`${why}: ${el.outerHTML.replace(/\s+/g, ' ').slice(0, 300)}`); };
  if (!sheet.checkVisibility({ visibilityProperty: true })) {
    if (sheet.childNodes.length || window.__inside.app.sheetFor) fail(sheet, 'a sheet that is out of sight and still holds something');
    return null;
  }
  const own = el => [...el.childNodes].filter(n => n.nodeType === Node.TEXT_NODE).map(n => n.nodeValue).join('');
  const named = el => [el.localName, ...el.classList].join('.');
  /** An element is this one, says exactly this about itself (a value of null is any), and holds these elements in this order. */
  const is = (el, name, kids, attributes = {}, words = false) => {
    if (!el || named(el) !== name) fail(el || sheet, `"${el ? named(el) : 'nothing'}" stands where "${name}" belongs`);
    const has = [...el.children].map(named).join(' ');
    if (has !== kids) fail(el, `"${has}" stands in it where "${kids}" belongs`);
    if (!words && own(el).trim() !== '') fail(el, 'words that are not read');
    for (const a of el.attributes) {
      if (a.name === 'class') continue;
      if (!(a.name in attributes) || (attributes[a.name] !== null && attributes[a.name] !== a.value)) fail(el, `an attribute that is not read, ${a.name}="${a.value}"`);
    }
    for (const a of Object.keys(attributes)) if (!el.hasAttribute(a)) fail(el, `no ${a}`);
    return [...el.children];
  };
  const words = (el, name) => { is(el, name, '', {}, true); return el.textContent; };
  const drawing = el => {
    if (named(el) !== 'svg' || !el.children.length || [...el.children].some(k => k.localName !== 'path' && k.localName !== 'circle') || el.textContent.trim() !== '') fail(el, 'more or less than a drawing');
  };

  const [card] = is(sheet, 'div.sheet-wrap', 'div.sh-card', { id: 'sheet' });
  const [fig, body] = is(card, 'div.sh-card', 'div.sh-fig div.sh-body', { role: 'dialog', 'aria-modal': 'true', 'aria-label': null });
  const [chip, close, img] = is(fig, 'div.sh-fig', 'span.sh-chip button.sh-close img');
  drawing(is(close, 'button.sh-close', 'svg', { 'data-sh': 'close', 'aria-label': null })[0]);
  is(img, 'img', '', { src: null, alt: '' });
  const parts = [...body.children];
  if (named(body) !== 'div.sh-body' || own(body).trim() !== '' || body.attributes.length !== 1) fail(body, 'something else where the words of the sheet belong');
  const next = () => parts.shift();
  const [name, sub] = is(next(), 'div', 'div.sh-name div.sh-subname');
  const called = words(name, 'div.sh-name');
  if (card.getAttribute('aria-label') !== called) fail(card, 'a sheet that a screen reader is told another name of');
  const page = [['card', called, words(chip, 'span.sh-chip'), img.getAttribute('src'), words(sub, 'div.sh-subname'), close.getAttribute('aria-label')]];

  const totals = next();
  if (!totals || named(totals) !== 'div.sh-stats' || own(totals).trim() !== '' || !totals.children.length) fail(totals || body, 'no numbers where they belong');
  for (const s of totals.children) {
    const [value, label] = is(s, 'span', 'b small');
    page.push(['total', words(value, 'b'), words(label, 'small')]);
  }

  // "Logged <b>30 · 30</b> reps at <b>40 kg</b> — 9:12": the sets, and only where they had one the weight.
  const line = next();
  if (!line || named(line) !== 'p.sh-sets' || line.attributes.length !== 1) fail(line || body, 'no line with the sets');
  const pieces = [...line.childNodes].map(n => {
    if (n.nodeType !== Node.TEXT_NODE) words(n, 'b');
    return [n.nodeType === Node.TEXT_NODE, n.textContent];
  });
  const shape = pieces.map(p => (p[0] ? 't' : 'b')).join('');
  const last = /^( reps)?( at )?(?: — ([^]*))?$/.exec(pieces.length === 3 ? pieces[2][1] : (pieces[2]?.[1] ?? '') + (pieces[4]?.[1] ?? ''));
  if (!/^tbtb?t?$/.test(shape) || (shape !== 'tbt' && shape !== 'tbtbt') || !last || last[3] === undefined || (last[2] === ' at ') !== (shape === 'tbtbt')) fail(line, 'a line of sets that is not known');
  page.push(['sets', pieces[0][1], pieces[1][1], last[1] ?? '', shape === 'tbtbt' ? pieces[3][1] : '', last[3]]);

  const stands = [];
  if (parts[0] && named(parts[0]) === 'div.sh-bars') {
    const bars = next();
    if (own(bars).trim() !== '' || bars.attributes.length !== 1 || bars.children.length !== 6) fail(bars, 'not six bars');
    for (const col of bars.children) {
      const now = col.classList.contains('now');
      const [value, track, month] = is(col, now ? 'div.sh-col.now' : 'div.sh-col', 'span.sh-val span.sh-track span.sh-mon', { title: null });
      const bar = track.firstElementChild;
      const none = !!bar && bar.className === 'none';
      is(track, 'span.sh-track', none ? 'i.none' : 'i');
      is(bar, none ? 'i.none' : 'i', '', none ? {} : { style: null });
      const height = bar.style.height;
      if (!none && (bar.style.length !== (height === '' ? 0 : 1) || (height !== '' && !/%$/.test(height)))) fail(bar, 'a bar with more than a height');
      page.push(['bar', words(month, 'span.sh-mon'), words(value, 'span.sh-val'), none ? 'none' : height === '' ? null : parseFloat(height), now ? 1 : 0, col.title]);
      if (!none) stands.push([height === '' ? 0 : parseFloat(height), 100 * bar.getBoundingClientRect().height / track.getBoundingClientRect().height]);
    }
  }
  const [open, bin] = is(next(), 'div.sh-acts', 'button.sh-open button.sh-bin');
  drawing(is(open, 'button.sh-open', 'svg', { 'data-sh': 'open' }, true)[0]);
  drawing(is(bin, 'button.sh-bin', 'svg', { 'data-sh': 'del', 'aria-label': null })[0]);
  // The space before the button's drawing is no word of it.
  if (!open.textContent.endsWith(' ')) fail(open, 'a button whose words do not end before its drawing');
  page.push(['acts', open.textContent.slice(0, -1), bin.getAttribute('aria-label')]);
  if (parts.length) fail(parts[0], 'more on the sheet than is read');
  return { page, stands };
}

// Runs in the page: the bar at the foot of the screen, as readBar of tools/diff/cases.mjs makes it
// from the HTML and from what the stand-in page was told. Here the elements say it themselves:
// what a screen reader is told the bar is, whether it is marked as the routine's, and which tab
// is the chosen one, which Node takes from where the app stands.
function barOnThePage() {
  const bar = document.querySelector('nav.tabbar');
  const fail = (el, why) => { throw new Error(`${why}: ${el.outerHTML.replace(/\s+/g, ' ').slice(0, 300)}`); };
  const own = el => [...el.childNodes].filter(n => n.nodeType === Node.TEXT_NODE).map(n => n.nodeValue).join('');
  const drawing = el => {
    const svg = el.querySelector(':scope > svg');
    if (!svg || [...svg.children].some(k => k.localName !== 'path' && k.localName !== 'rect' && k.localName !== 'circle') || !svg.children.length || svg.textContent.trim() !== '') fail(el, 'no drawing in it, or more than a drawing');
    return svg;
  };
  const says = bar.getAttribute('aria-label');
  if (own(bar).trim() !== '') fail(bar, 'words in the bar that are not read');
  const kids = [...bar.children];
  // "pinned" says where the classic app has put the bar in the window, which is not read here.
  const classes = [...bar.classList].filter(c => c !== 'pinned').sort().join(' ');
  if (kids.length && kids.every(k => k.matches('button[data-tab]'))) {
    if (classes !== 'tabbar') fail(bar, `the bar holds the tabs and is marked "${classes}"`);
    return ['tabs', says, ...kids.map(b => {
      if ([...b.children].map(k => k.localName).join(' ') !== 'svg span' || own(b).trim() !== '') fail(b, 'a tab that holds more than a drawing and a name');
      drawing(b);
      const label = b.querySelector('span').textContent;
      if (b.getAttribute('aria-label') !== label) fail(b, 'a tab that a screen reader is told another name of');
      if (b.className !== '' && b.className !== 'on') fail(b, 'a tab with a mark that is not read');
      return [b.dataset.tab, label, b.classList.contains('on') ? 1 : 0];
    })];
  }
  if (classes !== 'tabbar transport') fail(bar, `the bar holds the routine's buttons and is marked "${classes}"`);
  const shape = kids.map(k => `${k.localName}.${k.className.split(' ').join('.')}${k.dataset.r ? ' ' + k.dataset.r : ''}`).join(', ');
  if (shape !== 'button.rt-btn back, button.rt-btn.primary playpause, button.rt-btn skip, span.rt-div, button.rt-end exit') fail(bar, `"${shape}" in the bar`);
  const [back, playpause, skip, divider, exit] = kids;
  for (const b of [back, playpause, skip]) {
    if (b.children.length !== 1 || own(b).trim() !== '') fail(b, 'a button of the routine that holds more than a drawing');
    drawing(b);
  }
  if (divider.getAttribute('aria-hidden') !== 'true' || divider.childNodes.length) fail(divider, 'a divider that is more than a line');
  if (exit.children.length) fail(exit, 'a button to end with more than its word');
  const sign = playpause.querySelector('svg > path').getAttribute('d');
  return ['transport', says, ['back', back.getAttribute('aria-label')], ['playpause', playpause.getAttribute('aria-label'), sign === 'M7 5h3.6v14H7zM13.4 5H17v14h-3.6z' ? 1 : 0],
    ['skip', skip.getAttribute('aria-label')], ['exit', exit.textContent]];
}

// Runs in the page: what the viewer keeps between two events (js/app.js's `vw`), and while it is
// open what stands in it, as readViewer of tools/diff/cases.mjs makes it from the HTML in Node. Here
// it is made from the elements: the size is the one the browser laid the figure out at, the
// transform is the one the browser took, and the box is where the browser says the figure is.
// Anything in the viewer that is not known here fails the reading.
function viewerOnThePage() {
  const root = document.getElementById('viewer');
  const s = window.__inside.app.vw;
  const n = x => (Number.isFinite(x) ? x : String(x));
  const keeps = [
    n(s.s), n(s.x), n(s.y),
    [...s.pts.values()].map(p => [p.x, p.y]),
    s.pinch && [n(s.pinch.d), n(s.pinch.s), s.pinch.m.x, s.pinch.m.y],
    s.drag && [s.drag.x, s.drag.y, n(s.drag.ox), n(s.drag.oy)],
    s.lastTap, s.moved ? 1 : 0,
  ];
  const fail = why => { throw new Error(`${why}: ${root.outerHTML.replace(/\s+/g, ' ').slice(0, 400)}`); };
  const names = el => [...el.attributes].map(a => a.name).sort().join(' ');
  if ([...root.classList].some(c => c !== 'viewer' && c !== 'zoomed') || !root.classList.contains('viewer')) fail('a viewer with a class that is not known');
  if (root.hidden) {
    if (root.childNodes.length) fail('a hidden viewer that still holds something');
    return { keeps, shows: null };
  }
  const kids = [...root.childNodes].filter(k => !(k.nodeType === Node.TEXT_NODE && k.nodeValue.trim() === ''));
  if (kids.length !== 2 || kids[0].localName !== 'button' || kids[1].localName !== 'img') fail('more in the viewer than the cross and the figure');
  const [cross, img] = kids;
  if (names(cross) !== 'aria-label class data-v' || cross.className !== 'v-close' || cross.dataset.v !== 'close') fail('a cross that is not known');
  const drawing = cross.firstElementChild;
  if (cross.children.length !== 1 || drawing.localName !== 'svg' || !drawing.children.length || [...drawing.children].some(k => k.localName !== 'path') || cross.textContent.trim() !== '') fail('more in the cross than its drawing');
  if (names(img) !== 'alt draggable src style' || img.getAttribute('draggable') !== 'false') fail('a figure that is not known');
  const transform = img.getAttribute('style').match(/^transform: translate\((\S+)px, (\S+)px\) scale\((\S+)\);$/);
  if (!transform || transform.slice(1).some(t => !Number.isFinite(Number(t)))) fail('a figure with a style that is not known');
  const c = img.getBoundingClientRect();
  return {
    keeps,
    shows: [
      ['close', cross.getAttribute('aria-label')], ['figure', img.getAttribute('src'), img.getAttribute('alt')], ['box', img.offsetWidth, img.offsetHeight],
      ['at', Number(transform[1]), Number(transform[2]), Number(transform[3])], ['zoomed', root.classList.contains('zoomed') ? 1 : 0],
      ['rect', c.left, c.top, c.width, c.height],
    ],
    natural: [img.naturalWidth, img.naturalHeight],
  };
}

/**
 * Compares what the viewer keeps and shows in Chromium with Node's. Answers
 * what differs, or null. `most` is told the largest difference in a place
 * that was let through.
 */
function viewerDiffers(seen, op, most) {
  const want = { keeps: JSON.parse(op.vs), shows: op.vv ? JSON.parse(op.vv) : null };
  const whole = `\n      in Chromium: ${JSON.stringify(seen.keeps)} ${JSON.stringify(seen.shows)}\n      in Node:     ${op.vs} ${op.vv ?? 'null'}`;
  // A number may differ by `by`. A number that is none is written as its name, and has to be the same name.
  const near = (a, b, by) => {
    if (typeof a !== 'number' || typeof b !== 'number') return a === b;
    const off = Math.abs(a - b);
    if (off > by) return false;
    if (by >= PLACE && off > most.off) most.off = off;
    return true;
  };
  const list = (a, b, by) => (a === null || b === null ? a === b : a.length === b.length && a.every((x, i) => near(x, b[i], by[i] ?? 0)));
  const [s, x, y, fingers, pinch, drag, lastTap, moved] = seen.keeps;
  const [ws, wx, wy, wfingers, wpinch, wdrag, wlastTap, wmoved] = want.keeps;
  const ok = near(s, ws, 1e-9) && near(x, wx, PLACE) && near(y, wy, PLACE)
    && JSON.stringify(fingers) === JSON.stringify(wfingers)
    && list(pinch, wpinch, [1e-9, 1e-9, 0, 0]) && list(drag, wdrag, [0, 0, PLACE, PLACE])
    && lastTap === wlastTap && moved === wmoved;
  if (!ok) return `the viewer keeps${whole}`;
  if (seen.shows === null || want.shows === null) return seen.shows === want.shows ? null : `the viewer ${seen.shows ? 'is open, and in Node it is closed' : 'is closed, and in Node it is open'}${whole}`;
  const by = { close: [], figure: [], box: [0, 0], at: [PLACE, PLACE, SCALE], zoomed: [0], rect: [PLACE, PLACE, PLACE, PLACE] };
  const same = seen.shows.length === want.shows.length && seen.shows.every((thing, i) => {
    const wanted = want.shows[i];
    return thing[0] === wanted[0] && list(thing.slice(1), wanted.slice(1), by[thing[0]]);
  });
  return same ? null : `the viewer shows${whole}`;
}

/**
 * A row of the History screen pulled by the browser's own mouse, or null
 * where the row or a part of the way is out of sight. The mouse goes as far
 * as the case says, from a place on the row where it has the room. Answers
 * with where the row stood after each of its events, as doStep does for a
 * finger.
 */
async function mousePull(page, op) {
  const lowest = Math.min(0, ...op.path.map(([x]) => x - op.from[0]));
  // Where the mouse goes down so that all of its way stays on the screen, and whether what it goes over is the screen and nothing on top of it.
  const at = await page.evaluate(({ op, lowest }) => {
    const row = window.__harness.row(op.target, op.nth);
    if (!row) return null;
    const box = row.getBoundingClientRect();
    const from = [Math.ceil(box.left) + 94 - lowest, Math.round(box.top + box.height / 2)];
    const way = [from, ...op.path.map(([x, y]) => [from[0] + x - op.from[0], from[1] + y - op.from[1]])];
    const under = way.map(([x, y]) => document.elementFromPoint(x, y));
    const body = row.querySelector('.swipe-body');
    return { way, sees: body.contains(under[0]) && under.every(el => el && document.getElementById('view').contains(el)) };
  }, { op, lowest });
  if (!at || !at.sees) return null;
  const heard = await page.evaluate(() => ({ ...window.__harness.mouse }));
  const hears = async type => {
    heard[type]++;
    try {
      await page.waitForFunction(([t, n]) => window.__harness.mouse[t] >= n, [type, heard[type]], { timeout: 5000 });
    } catch (e) {
      throw new Error(`the page did not hear the mouse (no ${type} within five seconds)`);
    }
    return page.evaluate(() => window.__harness.rowAside());
  };
  const [from, ...path] = at.way;
  await page.mouse.move(...from);
  await hears('pointermove');
  const stood = [];
  await page.mouse.down();
  stood.push(await hears('pointerdown'));
  for (const p of path) {
    await page.mouse.move(...p);
    stood.push(await hears('pointermove'));
  }
  await page.mouse.up();
  stood.push(await hears('pointerup'));
  // The click that the browser makes of the two, which the classic app swallows.
  await hears('click');
  return { stood };
}

/**
 * A tap on a button of Settings, and what the browser then asks for: the
 * answer to a question, a file, or what becomes of a text for the clipboard.
 * The browser's own mouse makes it wherever the button is in sight. `asks`
 * holds the answer that the step has ready, gathers what is asked, and says
 * where a file is put that the step chooses. A button that the step calls
 * switched off has to be that, and a tap on it is heard by nobody.
 * Answers like doStep, and says whether it was the mouse.
 */
async function settingsTap(page, devtools, op, asks) {
  const at = await page.evaluate(op => {
    const buttons = [...document.querySelectorAll(`#view button[data-act="${op.act}"]`)].filter(b => op.to === undefined || b.dataset.theme === op.to);
    if (buttons.length !== 1) return null;
    window.__harness.setBoard(op.board ?? null);
    const box = buttons[0].getBoundingClientRect();
    const x = Math.round(box.x + box.width / 2), y = Math.round(box.y + box.height / 2);
    const hit = document.elementFromPoint(x, y);
    return { x, y, sees: buttons[0].contains(hit), off: buttons[0].disabled, clicks: window.__harness.mouse.click, left: window.__harness.left };
  }, op);
  if (!at) return { missing: `the button "${op.act}" of Settings` };
  if (at.off !== !!op.off) return { wrong: `the button "${op.act}" is ${at.off ? 'switched off' : 'not switched off'}, and in Node it is the other way round` };
  asks.answer = op.yes ?? null;
  if (op.typed !== undefined) {
    // Emptied first. A field of one line takes no line break, so a text that is nothing else would leave in it what an earlier step has typed.
    await page.fill('#syncToken', '');
    await page.fill('#syncToken', op.typed);
    asks.typed = await page.evaluate(() => document.querySelector('#syncToken').value);
  }
  const tap = async () => {
    if (at.sees) {
      await page.mouse.click(at.x, at.y);
      if (!at.off) await page.waitForFunction(n => window.__harness.mouse.click > n, at.clicks, { timeout: 5000 });
    } else {
      // Out of sight: the page has been scrolled. The click is handed to the page.
      await page.evaluate(op => { [...document.querySelectorAll(`#view button[data-act="${op.act}"]`)].find(b => op.to === undefined || b.dataset.theme === op.to).click(); }, op);
    }
  };
  const settle = () => page.evaluate(async () => { await window.__harness.settle(); return window.__harness.errors.splice(0); });
  const out = { mouse: at.sees };
  if (op.act === 'export') {
    const [file] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }), tap()]);
    out.ret = JSON.stringify([file.suggestedFilename(), fs.readFileSync(await file.path(), 'utf8')]);
  } else if (op.act === 'import') {
    // The browser asks this script in place of opening its list of files, and closes the list again if it is told to.
    await devtools.send('Page.setInterceptFileChooserDialog', { enabled: true, cancel: op.file === null });
    const opened = new Promise((done, failed) => {
      const late = setTimeout(() => failed(new Error('the browser opened no list of files within five seconds')), 5000);
      devtools.once('Page.fileChooserOpened', list => { clearTimeout(late); done(list); });
    });
    const [list] = await Promise.all([opened, tap()]);
    if (list.mode !== 'selectSingle') out.wrong = `the browser is asked for files the way it calls ${list.mode}`;
    if (op.file === null) {
      await page.waitForFunction(n => window.__harness.left > n, at.left, { timeout: 5000 });
    } else {
      // A file on this machine's disk, under a name that no step before had: a browser takes the same one twice for none.
      const file = path.join(asks.files, `backup-${asks.chosen++}.json`);
      fs.writeFileSync(file, op.file);
      await devtools.send('DOM.setFileInputFiles', { files: [file], backendNodeId: list.backendNodeId });
      // The app reads it in its own time and says what became of it.
      await page.waitForFunction(() => window.__harness.said.length > 0, null, { timeout: 5000 });
    }
  } else {
    await tap();
  }
  const late = await settle();
  if (late.length) out.threw = late.join(' | ');
  if (at.off && (await page.evaluate(() => window.__harness.mouse.click)) !== at.clicks) out.wrong = `the page heard a tap on "${op.act}", which is switched off`;
  // A button that is switched off asks nothing.
  if (op.yes !== undefined && !op.off) {
    if (asks.asked.length !== 1 || asks.asked[0][0] !== 'confirm') out.wrong = `the page asks ${JSON.stringify(asks.asked)}, and the step has one answer ready`;
    else out.ret = asks.asked[0][1];
    asks.asked.length = 0;
  }
  if (op.board !== undefined) out.ret = await page.evaluate(() => window.__harness.copied ?? 'nothing');
  return out;
}

/**
 * One step of a case on the image viewer that a finger, the wheel, a key or
 * the window makes, sent through the browser's own input and waited for by
 * what the page hears of it. `hands` keeps the fingers that are down: where
 * each is, and which pointer the browser made of it. `stamps` keeps the time
 * that the last touch was said to come at. Answers like doStep.
 */
async function viewerInput(page, devtools, op, hands, stamps) {
  // Every touch is said to come a second after the one before: see "No flick" at the top of this file.
  const touch = (type, points) => devtools.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([id, p]) => ({ id, x: p.x, y: p.y })), timestamp: (stamps.last += 1) });
  const down = () => [...hands].map(([f, hand]) => [f, hand]);
  const hidden = () => page.evaluate(() => document.getElementById('viewer').hidden);
  /** Waits until the page has heard an event of this type, and takes everything it heard. */
  const hear = async (type, what) => {
    try {
      await page.waitForFunction(t => window.__harness.viewer.count(t) > 0, type, { timeout: 5000 });
    } catch (e) {
      throw new Error(`the page did not hear ${what} (no ${type} within five seconds)`);
    }
    return page.evaluate(() => window.__harness.viewer.take());
  };
  /** What the page heard has to be this and nothing else. */
  const only = (events, wanted, what) => {
    const fits = events.length === wanted.length && wanted.every((w, i) => Object.entries(w).every(([k, v]) => events[i][k] === v));
    return fits ? null : { wrong: `${what}: the page heard ${JSON.stringify(events)}, and ${JSON.stringify(wanted)} was sent` };
  };
  /** Handed to the page in the browser's place: see the top of this file. */
  const makeUp = (type, id, x, y) => page.evaluate(([type, id, x, y]) => {
    document.getElementById('viewer').dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true }));
  }, [type, id, x, y]);
  // A step that came after the viewer had closed by itself: nothing is sent, and the viewer has to be gone here too.
  const gone = async () => ((await hidden()) ? {} : { present: 'the viewer' });

  if (op.op === 'key') {
    await page.keyboard.press(op.key);
    return only(await hear('keydown', 'the key'), [{ type: 'keydown', key: op.key, real: true }], 'the key') || {};
  }
  if (op.op === 'resize') {
    await page.setViewportSize({ width: op.w, height: op.h });
    await page.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [op.w, op.h]);
    return {};
  }
  if (op.op === 'p') {
    // The figure on the player's page, tapped by a finger.
    if (op.absent) {
      const there = await page.evaluate(() => { const b = document.querySelector('#player [data-p="zoom"]'); return !!b && b.checkVisibility({ visibilityProperty: true }); });
      return there ? { present: '[data-p="zoom"]' } : {};
    }
    // The button has no height until its picture has arrived, and takes no tap before.
    let at;
    try {
      at = await (await page.waitForFunction(() => {
        const b = document.querySelector('#player [data-p="zoom"]');
        const i = b && b.querySelector('img');
        if (!i || !i.complete || !i.naturalWidth) return null;
        const r = b.getBoundingClientRect();
        const p = { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
        const under = document.elementFromPoint(p.x, p.y);
        return { ...p, free: !!under && !!under.closest('[data-p="zoom"]') };
      }, null, { timeout: 5000 })).jsonValue();
    } catch (e) {
      return { missing: '[data-p="zoom"] with its picture' };
    }
    if (!at.free) return { wrong: `the figure on the player's page is under something else at ${at.x}, ${at.y}` };
    if (hands.size) throw new Error('the case taps the figure with a finger down');
    await touch('touchStart', [[1, at]]);
    await touch('touchEnd', []);
    try {
      await page.waitForFunction(() => { const i = document.querySelector('#viewer img'); return !document.getElementById('viewer').hidden && i && i.complete && i.naturalWidth > 0; }, null, { timeout: 5000 });
    } catch (e) {
      return { wrong: `a tap on the figure of the player at ${at.x}, ${at.y} did not open the viewer with its picture. The page heard ${JSON.stringify(await page.evaluate(() => window.__harness.viewer.take()))}` };
    }
    const events = await page.evaluate(() => window.__harness.viewer.take());
    return only(events, [{ type: 'pointerdown', on: 'elsewhere', real: true }, { type: 'pointerup', on: 'elsewhere', real: true }], 'the tap on the figure') || {};
  }

  const p = { x: op.x, y: op.y };
  switch (op.act) {
    case 'down': {
      if (op.absent) return gone();
      hands.set(op.f, { ...p, pointer: null });
      await touch('touchStart', down());
      const events = await hear('pointerdown', 'the finger come down');
      hands.get(op.f).pointer = events.length ? events[0].id : null;
      return only(events, [{ type: 'pointerdown', kind: 'touch', x: op.x, y: op.y, on: 'viewer', real: true }], 'a finger down') || {};
    }
    case 'move': {
      if (op.f === 9) {
        // A mouse that passes over the viewer.
        if (op.absent) return gone();
        await devtools.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: op.x, y: op.y });
        return only(await hear('pointermove', 'the mouse move'), [{ type: 'pointermove', kind: 'mouse', x: op.x, y: op.y, on: 'viewer', real: true }], 'a mouse passing') || {};
      }
      const hand = hands.get(op.f);
      if (!hand) throw new Error(`the case moves finger ${op.f}, which is not down`);
      const stays = hand.x === op.x && hand.y === op.y;
      if (stays) {
        await makeUp('pointermove', hand.pointer, op.x, op.y);
      } else {
        hand.x = op.x;
        hand.y = op.y;
        await touch('touchMove', down());
      }
      return only(await hear('pointermove', 'the finger move'), [{ type: 'pointermove', id: hand.pointer, x: op.x, y: op.y, on: 'viewer', real: !stays }], 'a finger moving') || {};
    }
    case 'up': {
      if (op.f === 9) {
        // A pointer that lifts without having gone down on the viewer.
        if (op.absent) return gone();
        await makeUp('pointerup', 9, op.x, op.y);
        return only(await hear('pointerup', 'the lift'), [{ type: 'pointerup', id: 9, on: 'viewer', real: false }], 'a pointer lifting') || {};
      }
      const hand = hands.get(op.f);
      if (!hand) throw new Error(`the case lifts finger ${op.f}, which is not down`);
      hands.delete(op.f);
      await touch('touchEnd', [[op.f, p]]);
      return only(await hear('pointerup', 'the finger lift'), [{ type: 'pointerup', id: hand.pointer, x: op.x, y: op.y, on: 'viewer', real: true }], 'a finger lifting') || {};
    }
    case 'cancel': {
      const hand = hands.get(op.f);
      if (!hand) throw new Error(`the case takes finger ${op.f} away, which is not down`);
      if (hand.x !== op.x || hand.y !== op.y) throw new Error('the case takes a finger away at another place than it was');
      hands.delete(op.f);
      if (!hands.size) {
        await touch('touchCancel', []);
        return only(await hear('pointercancel', 'the finger be taken away'), [{ type: 'pointercancel', id: hand.pointer, x: op.x, y: op.y, on: 'viewer', real: true }], 'a finger taken away') || {};
      }
      // One of several: the page is told, and the finger is then lifted for real.
      await makeUp('pointercancel', hand.pointer, op.x, op.y);
      const told = only(await hear('pointercancel', 'the finger be taken away'), [{ type: 'pointercancel', id: hand.pointer, on: 'viewer', real: false }], 'a finger taken away');
      if (told) return told;
      await touch('touchEnd', [[op.f, p]]);
      return only(await hear('pointerup', 'the finger lift'), [{ type: 'pointerup', id: hand.pointer, on: 'viewer', real: true }], 'the lift of a finger that was taken away') || {};
    }
    case 'wheel': {
      if (op.absent) return gone();
      if (op.dy === 0) {
        // No device says the wheel turned by nothing, and the browser's input sends nothing for it.
        await page.evaluate(([x, y, ctrl]) => {
          document.getElementById('viewer').dispatchEvent(new WheelEvent('wheel', { clientX: x, clientY: y, deltaY: 0, ctrlKey: ctrl, bubbles: true, cancelable: true }));
        }, [op.x, op.y, !!op.ctrl]);
      } else {
        await devtools.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: op.x, y: op.y, deltaX: 0, deltaY: op.dy, modifiers: op.ctrl ? 2 : 0 });
      }
      const events = await hear('wheel', 'the wheel');
      if (events.length === 1 && events[0].on === 'cross') events[0].on = 'viewer';   // over the cross the wheel is the viewer's all the same
      return only(events, [{ type: 'wheel', x: op.x, y: op.y, dy: op.dy, ctrl: !!op.ctrl, mode: 0, on: 'viewer', real: op.dy !== 0 }], 'the wheel') || {};
    }
    case 'close': {
      // A tap on the cross: the finger down, up, and the click that the browser makes of the two.
      if (op.absent) return gone();
      if (hands.size) throw new Error('the case taps the cross with a finger down, and a browser sends no click then');
      await touch('touchStart', [[8, p]]);
      const landed = only(await hear('pointerdown', 'the finger come down'), [{ type: 'pointerdown', kind: 'touch', x: op.x, y: op.y, on: 'cross', real: true }], `a finger down on the cross at ${op.x}, ${op.y}`);
      await touch('touchEnd', []);
      if (landed) return landed;
      try {
        await page.waitForFunction(() => document.getElementById('viewer').hidden, null, { timeout: 5000 });
      } catch (e) {
        return { wrong: `a tap on the cross at ${op.x}, ${op.y} did not close the viewer. The page heard ${JSON.stringify(await page.evaluate(() => window.__harness.viewer.take()))}` };
      }
      return only(await page.evaluate(() => window.__harness.viewer.take()), [{ type: 'pointerup', on: 'cross', real: true }], 'the lift from the cross') || {};
    }
    default: throw new Error(`the viewer has no step called ${op.act}`);
  }
}

// Runs in the page, after a tap that makes the classic app draw the Exercises screen: is what
// stands on the page what the app's own functions say should be there? Node reads those functions
// and never the page, so this is where the two are held together. Answers what differs, or nothing.
function drawnAgainstFresh() {
  const I = window.__inside;
  const view = document.getElementById('view');
  const grid = view.querySelector('.grid');
  if (I.app.state.tab !== 'exercises' || !grid) return null;
  const cells = root => [...root.children].map(el => {
    if (el.classList.contains('group-head')) return el.textContent;
    const tick = el.querySelector('.qlog');
    const line = el.querySelector('.g-meta > span:not(.kg)');
    return [el.dataset.ex, tick && tick.dataset.q, tick && tick.classList.contains('logged') ? 1 : 0, tick && tick.getAttribute('aria-label'),
      el.querySelector('.kg') ? el.querySelector('.kg').textContent : null, line && line.textContent, el.querySelector('.g-name').textContent];
  });
  const chips = root => [...root.querySelectorAll('.chip')].map(b => [b.dataset.group, b.textContent, b.classList.contains('on') ? 1 : 0]);
  const fresh = document.createElement('div');
  fresh.innerHTML = I.app.gridCells();
  const a = JSON.stringify(cells(grid)), b = JSON.stringify(cells(fresh));
  if (a !== b) return `the grid on the page is not the one the app would draw now\n      on the page: ${a.slice(0, 600)}\n      drawn now:   ${b.slice(0, 600)}`;
  const bar = view.querySelector('.chips.sub');
  fresh.innerHTML = I.app.subchipsInner();
  const c = JSON.stringify(bar ? chips(bar) : []), d = JSON.stringify(chips(fresh));
  if (c !== d) return `the second bar on the page is ${c}, and the app would draw ${d}`;
  // The first bar is drawn once. After that only its chosen chip changes, and exactly one is chosen.
  const on = [...view.querySelectorAll('.topbar > .chips:not(.sub) .chip[data-cat]')].filter(x => x.classList.contains('on')).map(x => x.dataset.cat);
  if (on.length !== 1 || on[0] !== I.app.state.cat) return `the first bar shows ${JSON.stringify(on)} as chosen, and the category is ${I.app.state.cat}`;
  return null;
}

const NOT_COMPARED = new Set(['exdiag.classic']);
const brief = t => (t === undefined ? 'nothing' : t === null ? 'null' : t.length > 300 ? `${t.slice(0, 140)} … ${t.slice(-140)} (${t.length} characters)` : t);

/**
 * GitHub, for one case on sync: a request that the page makes waits here for
 * the step that is its answer.
 */
class Held {
  constructor() {
    // The requests that wait, the first one first, those of this step, and how many the page has made since it was opened.
    this.waiting = [];
    this.sent = [];
    this.came = 0;
    this.heard = () => {};
  }

  /** The page has asked for something, and the browser asks this script before it sends it. */
  hold(route) {
    const request = route.request();
    this.waiting.push(route);
    this.sent.push([request.method(), request.url(), request.headers(), request.postData()]);
    this.came++;
    this.heard();
  }

  /** The page has made so many requests. A browser hands each of them on in its own time. */
  async all(asked) {
    const late = Date.now() + 5000;
    while (this.came < asked) {
      const left = late - Date.now();
      if (left <= 0) throw new Error(`the page has made ${asked} requests, and ${this.came} of them came`);
      await new Promise(done => { this.heard = done; setTimeout(done, left); });
    }
  }

  /** Answers one of the requests that wait, as the step says, and waits until the app has taken the answer. */
  async answer(page, op) {
    const [route] = this.waiting.splice(op.n ?? 0, 1);
    if (!route) return { missing: 'the request that is answered' };
    const taken = await page.evaluate(() => window.__harness.github.taken);
    if (op.status === undefined) await route.abort();
    else await route.fulfill({ status: op.status, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json; charset=utf-8' }, body: op.text });
    await page.waitForFunction(n => window.__harness.github.taken > n, taken, { timeout: 5000 });
    const late = await page.evaluate(async () => { await window.__harness.settle(); return window.__harness.errors.splice(0); });
    return late.length ? { threw: late.join(' | ') } : {};
  }

  /** The page that asked is gone, and so is whoever waited for an answer. */
  gone() {
    this.waiting = [];
    this.came = 0;
  }
}

/**
 * The cases on sync, after a step: is what the page has asked of GitHub what
 * Node was asked, are as many waiting for an answer, does the next sync begin
 * at the same moment, and is the same button at work? Answers what differs.
 */
function syncDiffers(held, seen, op) {
  const sent = held.sent.splice(0);
  const inNode = op.net === undefined ? [] : JSON.parse(op.net);
  const list = all => (all.length ? all.map(([method, address, , body]) => `${method} ${address}${body === null ? '' : ` with ${brief(body)}`}`).join(', ') : 'nothing');
  if (list(sent) !== list(inNode) || sent.some(([, , , body], i) => body !== inNode[i][3])) return `GitHub is asked\n      in Chromium: ${list(sent)}\n      in Node:     ${list(inNode)}`;
  for (const [i, [method, address, headers]] of sent.entries()) {
    // A browser writes the names of headers small, and says of a request that names none that it takes anything.
    const its = new Map(inNode[i][2].map(([name, value]) => [name.toLowerCase(), value]));
    if (!its.has('accept')) its.set('accept', '*/*');
    for (const name of new Set([...its.keys(), ...Object.keys(headers)])) {
      if (headers[name] !== its.get(name) && !(THE_BROWSERS_OWN.has(name) && !its.has(name))) return `${method} ${address} says "${name}: ${headers[name]}", and in Node "${name}: ${its.get(name)}"`;
    }
  }
  if (held.waiting.length !== (op.held ?? 0)) return `${held.waiting.length} requests wait for an answer, and in Node ${op.held ?? 0}`;
  if (seen.due !== (op.due ?? null)) return `the next sync begins by itself in ${seen.due} ms, and in Node in ${op.due ?? null} ms`;
  // A button that is at work is on the page until the screen is drawn again. One that says nothing of its work says what it always does.
  const work = op.work && op.work[2] ? [op.work[0], op.work[1] || seen.off[0]?.[1]] : null;
  if (JSON.stringify(seen.off) !== JSON.stringify(work ? [work] : [])) return `switched off is ${JSON.stringify(seen.off)}, and in Node ${JSON.stringify(work)}`;
  return null;
}

async function replay(browser, c, INSIDE, read) {
  // The cases on the Exercises screen: see the top of this file for what is different in them. The cases
  // on the Routine and the History screen, in Settings and on sync scroll as well, and are given the same long page.
  const grid = 'GRLDN'.includes(c.id[0]);
  // The cases on sync are for the most part in Settings, and js/sync.js is left to itself in them.
  const syncs = c.id[0] === 'N';
  const held = new Held();
  // The cases on the image viewer: fingers are the browser's own, and the window is the one the case says.
  const viewer = c.id[0] === 'V';
  // Settings are given one that shows them whole, so that the browser's own mouse finds their buttons.
  const inSettings = c.id[0] === 'D' || syncs;
  const [width, height] = c.window || [390, inSettings ? 1200 : 844];
  // The stand-in page writes days and numbers in English, and so the browser is an English one.
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width, height }, hasTouch: viewer, locale: 'en-US' });
  const page = await context.newPage();
  // The time zone is set through one session of our own, because a case can move to another zone
  // on the way, and Chromium lets only the session that set a zone change it.
  const devtools = await context.newCDPSession(page);
  await devtools.send('Emulation.setTimezoneOverride', { timezoneId: c.zone });
  const pageErrors = [];
  page.on('pageerror', e => pageErrors.push(String(e)));
  // The questions of the page that have two answers, and the answer that the step has ready. And where the files lie that a step chooses.
  // And what a step has typed into the field for a token, as the field took it.
  const asks = { answer: null, asked: [], files: null, chosen: 0, typed: '' };
  if (inSettings) {
    asks.files = fs.mkdtempSync(path.join(os.tmpdir(), 'exercises-harness-'));
    await devtools.send('Page.enable');
  }
  page.on('dialog', d => {
    asks.asked.push([d.type(), d.message()]);
    (asks.answer ? d.accept() : d.dismiss()).catch(() => {});
  });
  await context.addInitScript(setUp, { ua: c.agent[0], touch: c.agent[1], tall: grid, viewer, sync: syncs });

  await context.route('**/exercises/__start', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>start</title>' }));
  await context.route('**/exercises/js/launch.js', r => r.fulfill({ contentType: 'application/javascript', body: '// not part of this check' }));
  for (const name of ['store', 'sync', 'routine', 'app']) {
    await context.route(`**/exercises/js/${name}.js`, async r => {
      const response = await r.fetch();
      let body = await response.text();
      // js/sync.js syncs by itself a little after a change and when the app comes to the front.
      // The steps call a sync when they want one, as in Node, so it gets no timer and hears no event.
      // The cases on sync itself leave it as it is, with a timer that can be told from the page's others.
      if (name === 'sync' && syncs) body = 'const { setTimeout, clearTimeout } = globalThis.__harness.ofSync;\n' + body;
      else if (name === 'sync') {
        body = 'const setTimeout = () => 0, clearTimeout = () => {}, addEventListener = () => {};\n' +
          'const document = { addEventListener() {}, get visibilityState() { return globalThis.document.visibilityState; } };\n' + body;
      }
      const getters = INSIDE[name].map(n => `get ${n}() { return ${n}; }`).join(', ');
      body += `\n;(globalThis.__inside = globalThis.__inside || {}).${name} = { ${getters} };\n`;
      await r.fulfill({ response, body });
    });
  }
  const gist = { content: null, pushed: [], fail: false };
  await context.route('https://gist.githubusercontent.com/**', r => (syncs ? held.hold(r) : r.abort()));
  await context.route('https://api.github.com/**', async r => {
    if (syncs) return held.hold(r);
    const request = r.request();
    const reply = (status, body) => r.fulfill({ status, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (!/^https:\/\/api\.github\.com\/gists\/[\w-]+$/.test(request.url())) return reply(404, {});
    if (request.method() === 'GET') return reply(200, { files: gist.content === null ? {} : { 'exercises-sync.json': { content: gist.content } } });
    if (request.method() === 'PATCH') {
      const content = JSON.parse(request.postData()).files['exercises-sync.json'].content;
      gist.pushed.push(content);
      if (gist.fail) return reply(500, {});
      gist.content = content;
      return reply(200, {});
    }
    return reply(405, {});
  });

  const expected = new Map(Object.entries(c.initial));
  let now = c.ops[0].at;
  const results = new Map();
  let loaded = false;
  let problem = null;
  let steps = 0;
  let looked = 0;
  let spoken = 0;
  let pages = 0;
  let views = 0;
  let through = 0;
  let breaks = 0;
  const routines = { overview: 0, serie: 0, done: 0, over: 0 };
  const histories = { days: 0, open: 0, weights: 0, nothing: 0, settings: 0, over: 0, undone: 0, rows: 0, dropped: 0 };
  let historyBefore = null;
  const sheets = { read: 0, opened: 0, bars: 0 };
  let sheetBefore = null;
  // What was read and done in Settings: see the line that says it at the end.
  const settings = { synced: 0, code: 0, taps: 0, mouse: 0, out: 0, in: 0, odd: 0, closed: 0, yes: 0, no: 0, 'takes it': 0, 'by selection': 0, refuses: 0 };
  // Rows that were pulled, by the browser's own mouse or not, those that lay otherwise afterwards, and steps after which one lay aside.
  const rows = { pulls: 0, mouse: 0, moved: 0, aside: 0 };
  // What went to GitHub and came from it, in the cases on sync: see the line that says it at the end.
  const github = { GET: 0, POST: 0, PATCH: 0, whole: 0, answers: 0, errors: 0, none: 0, 'by itself': 0, 'as the page went': 0, 'at a tap': 0, typed: 0, off: 0, work: 0, two: 0 };
  // The words of a button, as it was last read with its own on it.
  const labels = new Map();
  const most = { off: 0, numbers: 0, rounded: 0, fills: 0, full: 0, over: 0 };
  const hands = new Map();
  // An hour ago, and a second more with every touch: a case holds a few hundred of them.
  const stamps = { last: Date.now() / 1000 - 3600 };

  try {
    // A page of the same origin to put the stored state in place from.
    await page.goto(APP + '__start');
    await page.evaluate(({ initial, now }) => {
      localStorage.clear();
      for (const [k, v] of Object.entries(initial)) window.__harness.rawSet(k, v);
      window.__harness.setNow(now);
      const diag = initial['exdiag.classic'];
      sessionStorage.setItem('__harness.diag', String(diag === undefined ? 0 : 'exdiag.classic'.length + diag.length));
    }, { initial: c.initial, now });

    for (const [index, op] of c.ops.entries()) {
      // A moment passed before the step, with the timers ticking through it.
      const passes = op.op === 'advance' || op.op === 'sleep' ? op.ms : op.op === 'type' ? 500 : 0;
      const before = op.at - passes - now;
      if (before < 0) throw new Error(`step ${index} is at ${op.at}, before the step ahead of it`);
      if (before > 0) await page.evaluate(ms => window.__harness.advance(ms), before);

      if (op.rnd !== undefined && op.op !== 'load') await page.evaluate(n => { window.__harness.random.push(n); }, op.rnd);
      let out = {};
      if (op.op === 'load') {
        if (loaded) await page.evaluate(() => window.__harness.goQuiet());
        held.gone();
        await page.goto(APP);
        await page.waitForFunction(() => window.__inside && window.__inside.app && window.__inside.routine);
        loaded = true;
        if (op.rnd !== undefined) throw new Error('a page that is opened makes this device an id, and this script has none ready for it');
      } else if (op.op === 'zone') {
        await devtools.send('Emulation.setTimezoneOverride', { timezoneId: op.zone });
      } else if (viewer && (op.op === 'v' || op.op === 'key' || op.op === 'resize' || (op.op === 'p' && op.act === 'zoom'))) {
        out = await viewerInput(page, devtools, op, hands, stamps);
        const late = await page.evaluate(async () => { await window.__harness.settle(); return window.__harness.errors.splice(0); });
        if (late.length) out.threw = late.join(' | ');
      } else if (op.op === 'key') {
        // The browser's own key, which closes what lies on top: here the sheet of an exercise.
        await page.keyboard.press(op.key);
        const late = await page.evaluate(async () => { await window.__harness.settle(); return window.__harness.errors.splice(0); });
        if (late.length) out.threw = late.join(' | ');
      } else if (op.op === 'h' && op.act === 'swipe' && op.by === 'mouse' && !op.absent && (out = await mousePull(page, op))) {
        rows.mouse++;
      } else if (op.op === 'answer') {
        out = await held.answer(page, op);
        github[op.status === undefined ? 'none' : op.status >= 200 && op.status <= 299 ? 'answers' : 'errors']++;
      } else if (op.op === 'h' && IN_SETTINGS.has(op.act) && !op.absent) {
        out = await settingsTap(page, devtools, op, asks);
        settings.taps++;
        if (op.typed !== undefined) github.typed++;
        if (op.off) github.off++;
        if (out.mouse) settings.mouse++;
        if (op.act === 'export') settings.out++;
        if (op.act === 'import') settings[op.file === null ? 'closed' : (op.say || []).some(words => words.startsWith('Backup imported')) ? 'in' : 'odd']++;
        if (op.yes !== undefined) settings[op.yes ? 'yes' : 'no']++;
        if (op.board && out.ret === op.ret && (op.say || []).length) settings[op.board]++;
      } else {
        if (op.op === 'sync') { gist.content = op.remote; gist.fail = op.fail; gist.pushed = []; }
        const restore = 'from' in op && op.op.startsWith('restore') ? results.get(op.from) : undefined;
        out = await page.evaluate(doStep, { op, index, restore, grid });
        if (out.removed) results.set(index, out.removed);
        if (op.op === 'sync') out.ret = `${out.ret}|${gist.pushed.length ? gist.pushed[0] : ''}`;
        // The grid and the second bar come as the HTML the app makes, and are read as Node reads them.
        if (out.look) out.ret = JSON.stringify({ cats: out.look.cats, groups: read.readChips(out.look.groups, 'group'), cells: read.readCells(out.look.cells) });
      }
      now = op.at;
      // A row was pulled: where it stood after every event of the pull.
      if (out.stood) {
        const inNode = JSON.parse(op.ret);
        const off = out.stood.length === inNode.length ? out.stood.findIndex((a, i) => !sameRow(a, inNode[i])) : 0;
        if (off >= 0) out.wrong = `after event ${off} of the pull the row stood\n      in Chromium: ${JSON.stringify(out.stood)}\n      in Node:     ${op.ret}`;
        rows.pulls++;
        if (JSON.stringify(out.stood[0]) !== JSON.stringify(out.stood[out.stood.length - 1])) rows.moved++;
      }

      for (const [k, v] of Object.entries(op.k || {})) { if (v === null) expected.delete(k); else expected.set(k, v); }
      const seen = await page.evaluate(look);
      const where = `step ${index} (${op.op}${op.act ? ' ' + op.act : ''})`;
      if (asks.asked.length) { problem = `${where}: the page asks ${JSON.stringify(asks.asked)}, and in Node it asks nothing`; break; }
      // Of a file that is no JSON the app says what the browser found wrong with it, in the browser's own words. A case says only that it does.
      if (op.act === 'import' && op.op === 'h' && typeof op.file === 'string') {
        const wrong = await page.evaluate(text => { try { JSON.parse(text); return null; } catch (e) { return `Import failed: ${e.message}`; } }, op.file);
        if (wrong !== null && seen.standing === wrong) { seen.standing = read.NO_JSON; seen.said = seen.said.map(words => (words === wrong ? read.NO_JSON : words)); }
      }
      // What the browser says of a request that no answer came to, and of an answer that is not what the app reads it for. A case says only that it does.
      if (op.op === 'answer') {
        const itsOwn = words => {
          const [, before, why] = words.match(/^(Sync failed: |Cleared here, but the gist did not update: )([^]*)$/) ?? [];
          if (before === undefined || read.OWN_WORDS.includes(why) || /^GitHub error \d{3}$/.test(why)) return words;
          return before + (op.status === undefined ? read.NO_ANSWER : read.NOT_READ);
        };
        seen.said = seen.said.map(itsOwn);
        seen.standing = itsOwn(seen.standing);
      }
      if (out.threw || pageErrors.length) { problem = `${where}: the page threw ${out.threw || pageErrors.join(' | ')}`; break; }
      if (out.wrong) { problem = `${where}: ${out.wrong}`; break; }
      if (out.missing) { problem = `${where}: ${out.missing} is not on the page, and Node pressed it`; break; }
      if (out.present) { problem = `${where}: ${out.present} is on the page, and Node says it is not there`; break; }
      const nodeAside = op.hr === undefined ? null : JSON.parse(op.hr);
      if (!sameRow(seen.aside, nodeAside)) { problem = `${where}: aside lies the row ${JSON.stringify(seen.aside)}, and in Node ${JSON.stringify(nodeAside)}`; break; }
      if (seen.aside) rows.aside++;
      if (op.waits !== undefined && seen.waits !== !!op.waits) { problem = `${where}: the page ${seen.waits ? 'waits' : 'does not wait'} for a click after the pull, and in Node it is the other way round`; break; }
      if (seen.now !== op.at) { problem = `${where}: the clock stands at ${seen.now}, in Node at ${op.at}`; break; }
      if (syncs) {
        await held.all(seen.sync.asked);
        const { sent } = held;
        const differs = syncDiffers(held, seen.sync, op);
        if (differs) { problem = `${where}: ${differs}`; break; }
        for (const [method, address] of op.net === undefined ? [] : JSON.parse(op.net)) {
          github[address.startsWith('https://gist.githubusercontent.com/') ? 'whole' : method]++;
          if (op.op !== 'answer') github[op.op === 'vis' ? 'as the page went' : op.op === 'h' ? 'at a tap' : 'by itself']++;
        }
        if (op.work && op.work[2]) github.work++;
        if (op.held > 1) github.two++;
        if (sent.length) throw new Error('a request came after the step was compared');
      }
      for (const k of new Set([...expected.keys(), ...Object.keys(seen.stored)])) {
        if (NOT_COMPARED.has(k) || k.startsWith('__harness.')) continue;
        if (expected.get(k) !== seen.stored[k]) {
          problem = `${where}: "${k}" holds\n      in Chromium: ${brief(seen.stored[k])}\n      in Node:     ${brief(expected.get(k))}`;
          break;
        }
      }
      if (problem) break;
      if ((out.err || null) !== (op.err || null)) { problem = `${where}: Chromium ${out.err ? 'threw ' + out.err : 'did not throw'}, Node ${op.err ? 'threw ' + op.err : 'did not'}`; break; }
      if ('ret' in op && out.ret !== undefined && out.ret !== op.ret) { problem = `${where}: the answer is\n      in Chromium: ${brief(out.ret)}\n      in Node:     ${brief(op.ret)}`; break; }
      if (seen.ps !== op.ps) { problem = `${where}: the player stands at ${seen.ps}, in Node at ${op.ps}`; break; }
      if (seen.rs !== op.rs) { problem = `${where}: the routine stands at\n      in Chromium: ${brief(seen.rs)}\n      in Node:     ${brief(op.rs)}`; break; }
      if (seen.gs !== op.gs) { problem = `${where}: the screens stand at\n      in Chromium: ${brief(seen.gs)}\n      in Node:     ${brief(op.gs)}`; break; }
      // The player's page, read from the elements on it, against what Node read from the HTML and
      // from the changes the stand-in page saw. Both are there in full: a difference is shown whole.
      let onThePage;
      try {
        onThePage = await page.evaluate(playerOnThePage);
      } catch (e) {
        problem = `${where}: the player's page holds something the check does not know: ${String(e.message || e).split('\n').slice(0, 3).join(' ')}`;
        break;
      }
      const inChromium = onThePage === null ? null : JSON.stringify(onThePage);
      if (inChromium !== (op.pp ?? null)) {
        problem = `${where}: the player's page shows\n      in Chromium: ${inChromium ?? 'nothing, the player is closed'}\n      in Node:     ${op.pp ?? 'nothing, the player is closed'}`;
        break;
      }
      if (inChromium !== null) pages++;
      // The Routine screen, read from its elements, against what Node read from the HTML and from
      // the changes in place. And the bar at the foot, at every step.
      let routineSeen;
      try {
        routineSeen = await page.evaluate(routineOnThePage);
      } catch (e) {
        problem = `${where}: the Routine screen holds something the check does not know: ${String(e.message || e).split('\n').slice(0, 3).join(' ')}`;
        break;
      }
      const routineOff = routineDiffers(routineSeen, op, most);
      if (routineOff) { problem = `${where}: ${routineOff}`; break; }
      if (routineSeen && routineSeen.over) routines.over++;
      else if (routineSeen) routines[routineSeen.page[0][0] === 'head' ? 'overview' : routineSeen.page[0][0] === 'title' ? 'done' : 'serie']++;
      // The History screen, read from its elements, against what Node read from the HTML.
      let historySeen;
      try {
        historySeen = await page.evaluate(historyOnThePage);
        if (historySeen && historySeen.settings) historySeen = await page.evaluate(settingsOnThePage, asks.typed);
      } catch (e) {
        problem = `${where}: the History screen holds something the check does not know: ${String(e.message || e).split('\n').slice(0, 3).join(' ')}`;
        break;
      }
      for (const one of historySeen?.page ?? []) {
        if (one[0] !== 'button') continue;
        if (one[2] === null) one[2] = labels.get(one[1]);
        else labels.set(one[1], one[2]);
      }
      const historyHere = historySeen && historySeen.page ? JSON.stringify(historySeen.page) : null;
      if (!!(historySeen && historySeen.over) !== !!op.ho || historyHere !== (op.hp ?? null)) {
        problem = `${where}: the History screen shows\n      in Chromium: ${historyHere ?? (historySeen ? `another screen over it (${historySeen.over})` : 'nothing, another tab is the chosen one')}\n      in Node:     ${op.hp ?? (op.ho ? 'another screen over it' : 'nothing, another tab is the chosen one')}`;
        break;
      }
      if (historySeen && historySeen.over) histories.over++;
      if (historyHere !== null) {
        const first = historySeen.page[0][0] === 'settings' ? 'settings' : historySeen.page[1][0];
        histories[first === 'tile' ? (historySeen.page[1][3] ? 'weights' : 'days') : first]++;
        if (historySeen.page.some(x => x[0] === 'synced')) settings.synced++;
        if (historySeen.page.some(x => x[0] === 'code')) settings.code++;
        if (historySeen.page.some(x => x[0] === 'day' && x[5])) histories.open++;
        if (historyHere !== historyBefore) {
          // Once for each page: what it measured when it was drawn.
          if (op.op === 'undo') histories.undone++;
          if (historySeen.measured) { histories.rows += historySeen.measured.rows; histories.dropped += historySeen.measured.dropped; }
          if (historySeen.measured && historySeen.measured.newest === 'out of sight') { problem = `${where}: the heat map was drawn and does not show the newest week`; break; }
        }
      }
      historyBefore = historyHere;
      // The sheet of an exercise, read from its elements, against what Node read from the HTML.
      let sheetSeen;
      try {
        sheetSeen = await page.evaluate(sheetOnThePage);
      } catch (e) {
        problem = `${where}: the sheet holds something the check does not know: ${String(e.message || e).split('\n').slice(0, 3).join(' ')}`;
        break;
      }
      const sheetHere = sheetSeen && JSON.stringify(sheetSeen.page);
      if (sheetHere !== (op.hs ?? null)) {
        problem = `${where}: the sheet of an exercise shows\n      in Chromium: ${sheetHere ?? 'nothing, there is none'}\n      in Node:     ${op.hs ?? 'nothing, there is none'}`;
        break;
      }
      if (sheetSeen) {
        sheets.read++;
        if (sheetHere !== sheetBefore) {
          sheets.opened++;
          if (sheetSeen.stands.length) sheets.bars++;
          const wrong = sheetSeen.stands.find(([taken, stands]) => Math.abs(taken - stands) > 0.5);
          if (wrong) { problem = `${where}: a bar of the sheet took ${wrong[0]}% and stands ${wrong[1]}% high in its track`; break; }
        }
      }
      sheetBefore = sheetHere;
      let barSeen;
      try {
        barSeen = JSON.stringify(await page.evaluate(barOnThePage));
      } catch (e) {
        problem = `${where}: the bar holds something the check does not know: ${String(e.message || e).split('\n').slice(0, 3).join(' ')}`;
        break;
      }
      if (barSeen !== op.tb) { problem = `${where}: the bar shows\n      in Chromium: ${barSeen}\n      in Node:     ${op.tb}`; break; }
      if (viewer) {
        // What the viewer keeps and shows, and whether its listener broke off where Node's did.
        let onThePage;
        try {
          onThePage = await page.evaluate(viewerOnThePage);
        } catch (e) {
          problem = `${where}: the viewer holds something the check does not know: ${String(e.message || e).split('\n').slice(0, 3).join(' ')}`;
          break;
        }
        const differs = viewerDiffers(onThePage, op, most);
        if (differs) { problem = `${where}: ${differs}`; break; }
        if (onThePage.shows && op.op === 'p' && op.act === 'zoom' && JSON.stringify(onThePage.natural) !== JSON.stringify(op.nat)) {
          problem = `${where}: the figure is ${onThePage.natural.join(' by ')} by itself, and Node read ${op.nat.join(' by ')} from its file`;
          break;
        }
        const tally = await page.evaluate(() => { const v = window.__harness.viewer; return { ...v.tally(), heard: v.take() }; });
        if (tally.heard.length) { problem = `${where}: the page heard what the step did not send: ${JSON.stringify(tally.heard)}`; break; }
        if (tally.breaks !== (op.broke ? 1 : 0)) {
          problem = `${where}: the viewer's listener broke off ${tally.breaks} times in Chromium, and ${op.broke ? 'once' : 'not'} in Node`;
          break;
        }
        breaks += tally.breaks;
        through += tally.through;
        if (onThePage.shows) views++;
      }
      // What the app said, message for message. And the last of them is what the page shows: Node
      // keeps what was written into the toast, and here that is held to the text that stands in it.
      const say = op.say || [];
      if (JSON.stringify(seen.said) !== JSON.stringify(say)) { problem = `${where}: the app said ${JSON.stringify(seen.said)}, in Node ${JSON.stringify(say)}`; break; }
      if (say.length && seen.standing !== say[say.length - 1]) { problem = `${where}: the toast shows "${seen.standing}", and the last thing said was "${say[say.length - 1]}"`; break; }
      if (say.length) spoken += say.length;
      // After a tap that makes the classic app draw the Exercises screen, the page itself is looked at.
      const draws = op.op === 'load' || (!op.absent && (op.op === 'tab' || (op.op === 'g' && op.act !== 'card' && op.act !== 'look')));
      if (grid && draws) {
        const differs = await page.evaluate(drawnAgainstFresh);
        if (differs) { problem = `${where}: ${differs}`; break; }
        looked++;
      }
      steps++;
    }
  } catch (e) {
    problem = `the check itself failed: ${e.stack || e}`;
  }
  await context.close();
  if (asks.files) fs.rmSync(asks.files, { recursive: true });
  return { steps, looked, spoken, pages, views, through, breaks, off: most.off, routines, histories, sheets, settings, rows, github, most, problem };
}

(async () => {
  const { loadClassic, INSIDE, NO_ANSWER, NOT_READ } = await tool('classic.mjs');
  const { makeCase, readChips, readCells, NO_JSON, OWN_WORDS } = await tool('cases.mjs');
  const classic = loadClassic();
  const browser = await chromium.launch();
  let agree = 0, steps = 0, looked = 0, spoken = 0, pages = 0, views = 0, through = 0, breaks = 0, off = 0;
  const routines = { overview: 0, serie: 0, done: 0, over: 0 };
  const histories = { days: 0, open: 0, weights: 0, nothing: 0, settings: 0, over: 0, undone: 0, rows: 0, dropped: 0 };
  const sheets = { read: 0, opened: 0, bars: 0 };
  const settings = {};
  const github = {};
  const rows = { pulls: 0, mouse: 0, moved: 0, aside: 0 };
  const widths = { numbers: 0, rounded: 0, fills: 0, full: 0, over: 0 };
  const kinds = new Map();
  const problems = [];
  const started = Date.now();
  // The whole Corpo routine first, then whole-app cases, then cases on the Exercises screen, on the player, on the image viewer, on the Routine screen, on the History screen, in Settings and on sync.
  const half = Array.from({ length: Math.round(CASES / 2) }, (_, n) => n);
  const todo = ONLY
    ? ONLY
    : [['C', 0], ...Array.from({ length: CASES }, (_, n) => ['A', n]), ...half.map(n => ['G', n]), ...half.map(n => ['P', n]), ...half.map(n => ['V', n]), ...half.map(n => ['R', n]), ...half.map(n => ['L', n]), ...half.map(n => ['D', n]), ...half.map(n => ['N', n])];
  // A série that ends while a finger is on its way takes the routine's buttons out of the bar, and the case says of
  // that tap that its button was absent. Few cases hold one. So a run of the usual size takes in two cases more of
  // the Routine screen: the first after its own in which that happens.
  if (!ONLY && CASES >= 60) {
    let found = 0;
    for (let n = half.length; n < half.length + GONE_AMONG && found < 2; n++) {
      const c = await makeCase(classic, SEED, 'R', n, { verbose: true, wholePixels: true });
      if (!c.cut && c.ops.some(op => op.op === 'r' && op.absent)) { todo.push(['R', n]); found += 1; }
    }
  }
  // The cases are made one after the other, because the time zone of the stand-in page is that of the whole process.
  let turn = 0, making = Promise.resolve();
  const make = (family, n) => {
    const made = making.then(() => makeCase(classic, SEED, family, n, { verbose: true, wholePixels: true }));
    making = made.catch(() => {});
    return made;
  };
  const replaySome = async () => {
    while (turn < todo.length) {
      const c = await make(...todo[turn++]);
      if (c.cut) { problems.push(`${c.id}: the classic app broke in Node: ${c.cut}`); continue; }
      for (const op of c.ops) {
        const kind = ['g', 'p', 'v', 'r', 'h'].includes(op.op) ? `${op.op} ${op.act}${op.absent ? ' absent' : op.off ? ' at work' : ''}` : op.op === 'tab' && op.absent ? 'tab absent' : op.op;
        kinds.set(kind, (kinds.get(kind) || 0) + 1);
      }
      const result = await replay(browser, c, INSIDE, { readChips, readCells, NO_JSON, NO_ANSWER, NOT_READ, OWN_WORDS });
      steps += result.steps;
      looked += result.looked;
      spoken += result.spoken;
      pages += result.pages;
      views += result.views;
      through += result.through;
      breaks += result.breaks;
      off = Math.max(off, result.off);
      for (const k of Object.keys(routines)) routines[k] += result.routines[k];
      for (const k of Object.keys(histories)) histories[k] += result.histories[k];
      for (const k of Object.keys(sheets)) sheets[k] += result.sheets[k];
      for (const k of Object.keys(result.settings)) settings[k] = (settings[k] || 0) + result.settings[k];
      for (const k of Object.keys(result.github)) github[k] = (github[k] || 0) + result.github[k];
      for (const k of Object.keys(rows)) rows[k] += result.rows[k];
      for (const k of Object.keys(widths)) widths[k] += result.most[k];
      if (result.problem) {
        problems.push(`${c.id}, ${result.problem}`);
        console.log(`FAIL  ${c.id}  ${result.problem}`);
      } else {
        agree++;
      }
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, replaySome));
  await browser.close();
  const seconds = Math.round((Date.now() - started) / 1000);
  console.log(`\nsteps by kind: ${[...kinds].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  console.log(`\n${agree} of ${todo.length} cases agree between Chromium and Node (${steps} steps, the Exercises screen looked at on the page ${looked} times, the player's page read from its elements ${pages} times, ${spoken} messages heard on the page, ${seconds} s)`);
  if (todo.some(([family]) => family === 'V')) {
    console.log(`the viewer was read from its elements ${views} times while it was open. The figure stood at most ${off.toFixed(6)} px from where Node has it (${PLACE} is let through). `
      + `Its listener broke off ${breaks} times, where Node's did. ${through} taps fell through to the page below and were stopped.`);
  }
  console.log(`the Routine screen was read from its elements ${routines.overview + routines.serie + routines.done} times: the overview ${routines.overview}, a série ${routines.serie}, the page after a série ${routines.done}, `
    + `and ${routines.over} times another screen stood drawn over it. ${widths.numbers} widths and turns that the page took were the ones written, ${widths.rounded} of them cut to six digits. `
    + `${widths.fills} fillings of the overview were measured against their bars, ${widths.full} of them with no width that the page took, which is a full bar, and ${widths.over} wider than their bar.`);
  const gone = [...kinds].filter(([k]) => k.startsWith('r ') && k.endsWith(' absent')).reduce((sum, [, n]) => sum + n, 0);
  console.log(`a button of the routine that had gone by the time the finger came was looked for on the page ${gone} times.`);
  console.log(`the History screen was read from its elements ${histories.days + histories.weights + histories.nothing + histories.settings} times: the days ${histories.days}, ${histories.open} of them with one open, `
    + `the weight changes ${histories.weights}, with nothing logged ${histories.nothing}, Settings ${histories.settings}. ${histories.over} times the grid stood drawn over it, and ${histories.undone} times an Undo drew it again. `
    + `${histories.rows} rows of a day were drawn, ${histories.dropped} of them with more chips than fit.`);
  console.log(`${rows.pulls} times a row of the History screen was pulled, ${rows.mouse} of them by the browser's own mouse, and ${rows.moved} times it lay otherwise afterwards. After ${rows.aside} steps a row lay aside with its delete button to be seen.`);
  if (settings.taps) {
    console.log(`Settings were read from their elements ${histories.settings} times, ${settings.synced} of them on a device that syncs and ${settings.code} with its setup code shown. `
      + `Their buttons were tapped ${settings.taps} times, ${settings.mouse} of them by the browser's own mouse. ${settings.out} files were handed out and read back, ${settings.in} came in, `
      + `${settings.odd} were refused, and ${settings.closed} times the list of files was left without one. ${settings.yes} questions were answered yes and ${settings.no} no. `
      + `The setup code was copied by the browser ${settings['takes it']} times and out of a field ${settings['by selection']} times, and ${settings.refuses} times it could not be.`);
  }
  if (todo.some(([family]) => family === 'N')) {
    console.log(`GitHub was asked ${github.GET + github.POST + github.PATCH + github.whole} times: ${github.GET} times for a gist or for all of them, ${github.POST} times to make one, ${github.PATCH} times to write one, `
      + `and ${github.whole} times for the whole of a file that had been cut short. ${github['at a tap']} times at a tap, ${github['by itself']} times by itself and ${github['as the page went']} times as the page went, and otherwise after an answer. `
      + `${github.answers} answers said that it went well, ${github.errors} that it did not, and ${github.none} times none came. ${github.typed} times something was typed into the field. `
      + `After ${github.work} steps a button was at work on the page, ${github.off} times it was tapped meanwhile, and after ${github.two} steps two requests and more waited.`);
  }
  console.log(`the sheet of an exercise was read from its elements ${sheets.read} times. It opened ${sheets.opened} times, ${sheets.bars} of them with the bars of a year.`);
  // A run of the usual size that never met one of the three pages, no filling without a width or no button that had gone, has not looked.
  if (!ONLY && CASES >= 60) {
    for (const [what, n] of [['the overview', routines.overview], ['a série', routines.serie], ['the page after a série', routines.done], ['a filling with no width', widths.full]]) {
      if (!n) problems.push(`no case showed ${what} on the Routine screen`);
    }
    for (const [what, n] of [['an open day', histories.open], ['the weight changes', histories.weights], ['a log with nothing in it', histories.nothing], ['Settings', histories.settings],
      ['what an Undo brought back', histories.undone], ['a row with more chips than fit', histories.dropped],
      ['a row that lies aside', rows.aside], ['a row pulled by the browser\'s own mouse', rows.mouse],
      ['the sheet of an exercise', sheets.opened], ['the bars of a sheet', sheets.bars], ['a sheet without bars', sheets.opened - sheets.bars]]) {
      if (!n) problems.push(`no case showed ${what} on the History screen`);
    }
    for (const [what, n] of [['a device that syncs', settings.synced], ['the setup code', settings.code], ['a file that was handed out', settings.out], ['a file that came in', settings.in],
      ['a file that was refused', settings.odd], ['a list of files that was left', settings.closed], ['a question answered yes', settings.yes], ['a question answered no', settings.no],
      ['a code that was copied by the browser', settings['takes it']], ['one that was copied out of a field', settings['by selection']], ['one that could not be copied', settings.refuses]]) {
      if (!n) problems.push(`no case showed ${what} in Settings`);
    }
    for (const [what, n] of [['a gist read', github.GET], ['a gist made', github.POST], ['a gist written', github.PATCH], ['a file that was cut short', github.whole], ['an answer', github.answers],
      ['an answer that says it did not go well', github.errors], ['no answer', github.none], ['a sync by itself', github['by itself']], ['a sync as the page went', github['as the page went']],
      ['a token that was typed', github.typed], ['a button at work', github.work], ['a tap on one', github.off], ['two requests that wait', github.two]]) {
      if (!n) problems.push(`no case showed ${what} on the way to GitHub`);
    }
    if (!gone) problems.push(`no case showed a button of the routine that had gone, among the ${GONE_AMONG} cases of the Routine screen after this run's own: look further (GONE_AMONG), or at what the cases do when a série ends`);
    for (const p of problems.filter(x => x.startsWith('no case showed'))) console.log(`FAIL  ${p}`);
  }
  process.exit(problems.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
