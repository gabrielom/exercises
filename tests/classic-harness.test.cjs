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
//   node tests/classic-harness.test.cjs 0 7 12,40            only the cases A00012 and A00040 of seed 7
//
// What is real here and not in Node: the page and its elements, the events, the
// modules as the browser loads them, localStorage, the calendar of the time
// zone, and fetch (answered by this script in place of GitHub).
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
// Sound, vibration and the wake lock are not compared here.
const { chromium } = require('playwright');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const BASE = process.env.BASE || 'http://localhost:8765';
const APP = BASE + '/exercises/';
const CASES = Number(process.argv[2] || 60);
const SEED = Number(process.argv[3] || 7);
const ONLY = process.argv[4] ? process.argv[4].split(',').map(Number) : null;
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

  let answer = null;
  window.prompt = () => answer;

  window.__harness = {
    errors,
    random,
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
    setAnswer(a) { answer = a; },
    asDevice(ua, touch, run) { real.ua = ua; real.touch = touch; try { return run(); } finally { real.ua = null; real.touch = null; } },
    undo: {},
  };
}

// Runs in the page: one step of a case. Returns what the step answered and where the app stands.
async function doStep({ op, index, restore }) {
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
  const matching = o => ('ex' in o ? x => x.d === o.d && x.ex === o.ex : x => x.d === o.d);
  const list = () => (restore !== undefined ? restore : 'list' in op ? op.list : op.none === 'null' ? null : []);

  try {
    switch (op.op) {
      // — the whole app —
      case 'tab': press(document.querySelector('.tabbar'), `button[data-tab="${op.name}"]`); break;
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
      case 'p':
        if (!op.absent) press(player(), `[data-p="${op.act}"]${op.mode ? `[data-mode="${op.mode}"]` : ''}`);
        break;
      case 'type': {
        H.setAnswer(op.input);
        const b = player().querySelector('[data-p="wtype"]');
        if (!b) { missing('[data-p="wtype"]'); break; }
        b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        await H.advance(500);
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
    const timer = p.timer ? `${String(p.timer.remaining)}:${p.timer.running ? 1 : 0}` : '';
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
  return { stored, ps, rs: `${live}|${JSON.stringify(rows)}`, now: window.__harness.now };
}

const NOT_COMPARED = new Set(['exdiag.classic']);
const brief = t => (t === undefined ? 'nothing' : t === null ? 'null' : t.length > 300 ? `${t.slice(0, 140)} … ${t.slice(-140)} (${t.length} characters)` : t);

async function replay(browser, c, INSIDE) {
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  // The time zone is set through one session of our own, because a case can move to another zone
  // on the way, and Chromium lets only the session that set a zone change it.
  const devtools = await context.newCDPSession(page);
  await devtools.send('Emulation.setTimezoneOverride', { timezoneId: c.zone });
  const pageErrors = [];
  page.on('pageerror', e => pageErrors.push(String(e)));
  await context.addInitScript(setUp, { ua: c.agent[0], touch: c.agent[1] });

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
        out = await page.evaluate(doStep, { op, index, restore });
        if (out.removed) results.set(index, out.removed);
        if (op.op === 'sync') out.ret = `${out.ret}|${gist.pushed.length ? gist.pushed[0] : ''}`;
      }
      now = op.at;

      for (const [k, v] of Object.entries(op.k || {})) { if (v === null) expected.delete(k); else expected.set(k, v); }
      const seen = await page.evaluate(look);
      const where = `step ${index} (${op.op}${op.act ? ' ' + op.act : ''})`;
      if (out.threw || pageErrors.length) { problem = `${where}: the page threw ${out.threw || pageErrors.join(' | ')}`; break; }
      if (out.missing) { problem = `${where}: ${out.missing} is not on the page, and Node pressed it`; break; }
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
      steps++;
    }
  } catch (e) {
    problem = `the check itself failed: ${e.stack || e}`;
  }
  await context.close();
  return { steps, problem };
}

(async () => {
  const { loadClassic, INSIDE } = await tool('classic.mjs');
  const { makeCase } = await tool('cases.mjs');
  const classic = loadClassic();
  const browser = await chromium.launch();
  let agree = 0, steps = 0;
  const kinds = new Map();
  const problems = [];
  const started = Date.now();
  // The whole Corpo routine first, then whole-app cases.
  const todo = ONLY ? ONLY.map(n => ['A', n]) : [['C', 0], ...Array.from({ length: CASES }, (_, n) => ['A', n])];
  for (const [family, n] of todo) {
    const c = await makeCase(classic, SEED, family, n, { verbose: true });
    if (c.cut) { problems.push(`${c.id}: the classic app broke in Node: ${c.cut}`); continue; }
    for (const op of c.ops) kinds.set(op.op, (kinds.get(op.op) || 0) + 1);
    const result = await replay(browser, c, INSIDE);
    steps += result.steps;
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
  console.log(`\n${agree} of ${todo.length} cases agree between Chromium and Node (${steps} steps, ${seconds} s)`);
  process.exit(problems.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
