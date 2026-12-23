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
//   node tests/classic-harness.test.cjs 0 7 12,40,G3,P8      only the cases A00012, A00040, G00003 and P00008 of seed 7
//
// With 60 cases that is the whole Corpo routine, 60 cases on the whole app
// (family A), 30 on the Exercises screen (family G) and 30 on the player
// (family P).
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
// What is set up the same way as in Node, so that a step means the same thing:
//   - time: the page's clock and timers are driven by this script, with the
//     same rules as tools/diff/classic.mjs (awake: every timer fires when due;
//     asleep: each due timer fires once afterwards)
//   - js/sync.js does not sync by itself (no timer, no listener); a sync runs
//     when a step asks for one
//   - no service worker, and js/launch.js is not loaded, so the page neither
//     updates itself nor hands over to v2
//   - the classic app's own start-up measurement (exdiag.classic) is written
//     after the first frame; Node draws no frames, so that key is not compared
//   - in the cases on the Exercises screen the page is made long enough for
//     every position a step scrolls to. In Node a page is as long as a step
//     needs it. A real grid of seven tiles is not, and there the browser
//     stops at the end of the page
//   - and those cases scroll to whole pixels only. A phone's page stands at
//     parts of a pixel, and so do the cases that the Kotlin core is held to,
//     but this browser on a desktop keeps none
// Sound, vibration and the wake lock are not compared here.
const { chromium } = require('playwright');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const BASE = process.env.BASE || 'http://localhost:8765';
const APP = BASE + '/exercises/';
const CASES = Number(process.argv[2] || 60);
const SEED = Number(process.argv[3] || 7);
// A case by its number is one of family A. "G3" is the fourth of family G.
const ONLY = process.argv[4] ? process.argv[4].split(',').map(x => (/^[A-Z]/.test(x) ? [x[0], Number(x.slice(1))] : ['A', Number(x)])) : null;
const tool = name => import(pathToFileURL(path.resolve(__dirname, '..', 'tools', 'diff', name)).href);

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
  const add = (fn, ms, period, args) => { const id = ++ids; timers.set(id, { id, fn, args, at: now + (Number(ms) || 0), period }); return id; };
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

  // A page long enough for every position a step scrolls to: see the top of tests/classic-harness.test.cjs.
  if (arg.tall) {
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style');
      style.textContent = 'body { min-height: 30000px; }';
      document.head.appendChild(style);
    });
  }

  window.__harness = {
    errors,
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
    asDevice(ua, touch, run) { real.ua = ua; real.touch = touch; try { return run(); } finally { real.ua = null; real.touch = null; } },
    undo: {},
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
        if (op.via === 'view') press(document.getElementById('view'), selector);
        else if (op.via === 'bar') press(document.querySelector('.tabbar'), selector);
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
        try { store.importData(op.text); } catch (e) {
          if (e.name !== 'SyntaxError' && e.message !== 'Not an Exercises backup file') throw e;
          out.err = e.name === 'SyntaxError' ? 'SyntaxError' : 'Error';
        }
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
  return { stored, ps, rs: `${live}|${JSON.stringify(rows)}`, gs, now: window.__harness.now, said, standing };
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

async function replay(browser, c, INSIDE, read) {
  // The cases on the Exercises screen: see the top of this file for what is different in them.
  const grid = c.id[0] === 'G';
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  // The time zone is set through one session of our own, because a case can move to another zone
  // on the way, and Chromium lets only the session that set a zone change it.
  const devtools = await context.newCDPSession(page);
  await devtools.send('Emulation.setTimezoneOverride', { timezoneId: c.zone });
  const pageErrors = [];
  page.on('pageerror', e => pageErrors.push(String(e)));
  await context.addInitScript(setUp, { ua: c.agent[0], touch: c.agent[1], tall: grid });

  await context.route('**/exercises/__start', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>start</title>' }));
  await context.route('**/exercises/js/launch.js', r => r.fulfill({ contentType: 'application/javascript', body: '// not part of this check' }));
  for (const name of ['store', 'sync', 'routine', 'app']) {
    await context.route(`**/exercises/js/${name}.js`, async r => {
      const response = await r.fetch();
      let body = await response.text();
      // js/sync.js syncs by itself a little after a change and when the app comes to the front.
      // The steps call a sync when they want one, as in Node, so it gets no timer and hears no event.
      if (name === 'sync') {
        body = 'const setTimeout = () => 0, clearTimeout = () => {}, addEventListener = () => {};\n' +
          'const document = { addEventListener() {}, get visibilityState() { return globalThis.document.visibilityState; } };\n' + body;
      }
      const getters = INSIDE[name].map(n => `get ${n}() { return ${n}; }`).join(', ');
      body += `\n;(globalThis.__inside = globalThis.__inside || {}).${name} = { ${getters} };\n`;
      await r.fulfill({ response, body });
    });
  }
  const gist = { content: null, pushed: [], fail: false };
  await context.route('https://api.github.com/**', async r => {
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

      let out = {};
      if (op.op === 'load') {
        if (loaded) await page.evaluate(() => window.__harness.goQuiet());
        await page.goto(APP);
        await page.waitForFunction(() => window.__inside && window.__inside.app && window.__inside.routine);
        loaded = true;
      } else if (op.op === 'zone') {
        await devtools.send('Emulation.setTimezoneOverride', { timezoneId: op.zone });
      } else {
        if (op.op === 'sync') { gist.content = op.remote; gist.fail = op.fail; gist.pushed = []; }
        if (op.rnd !== undefined) await page.evaluate(n => { window.__harness.random.push(n); }, op.rnd);
        const restore = 'from' in op && op.op.startsWith('restore') ? results.get(op.from) : undefined;
        out = await page.evaluate(doStep, { op, index, restore, grid });
        if (out.removed) results.set(index, out.removed);
        if (op.op === 'sync') out.ret = `${out.ret}|${gist.pushed.length ? gist.pushed[0] : ''}`;
        // The grid and the second bar come as the HTML the app makes, and are read as Node reads them.
        if (out.look) out.ret = JSON.stringify({ cats: out.look.cats, groups: read.readChips(out.look.groups, 'group'), cells: read.readCells(out.look.cells) });
      }
      now = op.at;

      for (const [k, v] of Object.entries(op.k || {})) { if (v === null) expected.delete(k); else expected.set(k, v); }
      const seen = await page.evaluate(look);
      const where = `step ${index} (${op.op}${op.act ? ' ' + op.act : ''})`;
      if (out.threw || pageErrors.length) { problem = `${where}: the page threw ${out.threw || pageErrors.join(' | ')}`; break; }
      if (out.missing) { problem = `${where}: ${out.missing} is not on the page, and Node pressed it`; break; }
      if (out.present) { problem = `${where}: ${out.present} is on the page, and Node says it is not there`; break; }
      if (seen.now !== op.at) { problem = `${where}: the clock stands at ${seen.now}, in Node at ${op.at}`; break; }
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
  return { steps, looked, spoken, pages, problem };
}

(async () => {
  const { loadClassic, INSIDE } = await tool('classic.mjs');
  const { makeCase, readChips, readCells } = await tool('cases.mjs');
  const classic = loadClassic();
  const browser = await chromium.launch();
  let agree = 0, steps = 0, looked = 0, spoken = 0, pages = 0;
  const kinds = new Map();
  const problems = [];
  const started = Date.now();
  // The whole Corpo routine first, then whole-app cases, then cases on the Exercises screen and on the player.
  const half = Array.from({ length: Math.round(CASES / 2) }, (_, n) => n);
  const todo = ONLY
    ? ONLY
    : [['C', 0], ...Array.from({ length: CASES }, (_, n) => ['A', n]), ...half.map(n => ['G', n]), ...half.map(n => ['P', n])];
  for (const [family, n] of todo) {
    const c = await makeCase(classic, SEED, family, n, { verbose: true, wholePixels: true });
    if (c.cut) { problems.push(`${c.id}: the classic app broke in Node: ${c.cut}`); continue; }
    for (const op of c.ops) {
      const kind = op.op === 'g' || op.op === 'p' ? `${op.op} ${op.act}${op.absent ? ' absent' : ''}` : op.op;
      kinds.set(kind, (kinds.get(kind) || 0) + 1);
    }
    const result = await replay(browser, c, INSIDE, { readChips, readCells });
    steps += result.steps;
    looked += result.looked;
    spoken += result.spoken;
    pages += result.pages;
    if (result.problem) {
      problems.push(`${c.id}, ${result.problem}`);
      console.log(`FAIL  ${c.id}  ${result.problem}`);
    } else {
      agree++;
    }
  }
  await browser.close();
  const seconds = Math.round((Date.now() - started) / 1000);
  console.log(`\nsteps by kind: ${[...kinds].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  console.log(`\n${agree} of ${todo.length} cases agree between Chromium and Node (${steps} steps, the Exercises screen looked at on the page ${looked} times, the player's page read from its elements ${pages} times, ${spoken} messages heard on the page, ${seconds} s)`);
  process.exit(problems.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
