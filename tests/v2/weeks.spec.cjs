// Weeks of training on a phone, a tablet and a computer that share one gist,
// played through with the classic app itself, in Chromium and WebKit.
//
// Each device is a browser with two pages in it: the classic app, used by its
// own buttons, and beside it v2's preview (the app without its screens, in the
// platform module's probe), which joins the gist on some day with one tap. On
// another day, or in the end, v2 takes the classic app's place, and from then on
// the two work on the same data. What is done, when, on which device and in which
// app is drawn from a number, the seed, and so is all that can go wrong on the
// way: no reception, an answer that is lost when GitHub has done already what it
// was asked to, a page that the phone puts to sleep in the middle of a sync or
// throws away, clocks that do not run alike, a browser that hands out the file
// that it read a moment ago, a device that has no room at the very start that is
// to take the preview's data over.
//
// Beside the apps somebody keeps a book: what each tap has changed on its page,
// and nothing else. In the end all devices are online, and every one of them and
// the file have to hold what the book says. docs/rewrite/M5.md, "Weeks of
// training, played through", says more.
//
// The core's tests play the same weeks (Weeks.kt), many more of them, with v2's
// own app of after the cutover in the classic app's place. What is otherwise
// here is marked.
//
//   EXV2_WEEKS="3 4 5"    plays these seeds
//   EXV2_WEEKS_TELL=1     writes down everything that happens
//
// Nothing in here talks to GitHub: the test answers in its place.

const { test, expect, until } = require('./support.cjs');
const { SKIP, address, mayAsk } = require('./probe.cjs');

test.skip(...SKIP);

const SEEDS = (process.env.EXV2_WEEKS || '1 2').split(/\D+/).filter(Boolean).map(Number), TELL = !!process.env.EXV2_WEEKS_TELL;
const START = 1_800_000_000_000, HOUR = 3_600_000, DAY = 24 * HOUR;
const TOKEN = 'ghp_notARealToken0123456789abcdefghijkl', GIST = 'aa5a315d61ae9438b18d', FILE = 'exercises-sync.json', API = 'https://api.github.com';

// ————— on each page —————

// Runs on a page before anything else does. Time stands still there until a
// step moves it, and then every timer that is due fires. Whoever waits is the
// browser: what the page asks of GitHub, reads and stores goes its usual way,
// and is counted, so that a step ends when all that it has begun is done.
function onThePage(start) {
  let now = start, number = 0, view = 'visible', asked = 0, over = 0, message = 0;
  const timers = new Map(), told = new Map();

  const RealDate = Date;
  globalThis.Date = class extends RealDate {
    constructor(...given) { if (given.length) super(...given); else super(now); }
    static now() { return now; }
  };
  const timer = every => (what, ms, ...given) => {
    const wait = Math.max(every ? 1 : 0, Number(ms) || 0);
    timers.set(++number, { at: now + wait, every: every && wait, what: () => what(...given) });
    return number;
  };
  globalThis.setTimeout = timer(false);
  globalThis.setInterval = timer(true);
  globalThis.clearTimeout = globalThis.clearInterval = id => { timers.delete(id); };
  // One turn of the page: all that waits for nothing but the page itself has happened after it.
  const turn = () => new Promise(done => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => { port1.close(); done(); };
    port2.postMessage(0);
  });

  const fetching = globalThis.fetch.bind(globalThis), ours = url => String(url).startsWith('https://api.github.com/');
  const read = reading => { const done = () => { over++; }; reading.then(done, done); return reading; };
  globalThis.fetch = (url, ...given) => {
    const answer = fetching(url, ...given);
    if (ours(url)) { asked++; answer.catch(() => { over++; }); }
    return answer;
  };
  // The classic app reads an answer in one go, and v2 piece by piece.
  for (const how of ['json', 'text']) {
    const real = Response.prototype[how];
    Response.prototype[how] = function () { return ours(this.url) ? read(real.call(this)) : real.call(this); };
  }
  const piece = ReadableStreamDefaultReader.prototype.read;
  ReadableStreamDefaultReader.prototype.read = function (...given) {
    const reading = piece.apply(this, given);
    reading.then(({ done }) => { if (done) over++; }, () => { over++; });
    return reading;
  };

  Object.defineProperty(Document.prototype, 'visibilityState', { get: () => view, configurable: true });
  Object.defineProperty(Document.prototype, 'hidden', { get: () => view !== 'visible', configurable: true });
  globalThis.confirm = () => true;
  async function soon(what, such) {
    for (const end = performance.now() + 15_000; !such();) {
      if (performance.now() > end) throw new Error(what);
      await turn();
    }
  }

  // The classic app, used by its own buttons.
  const button = selector => document.querySelector(selector);
  const tap = selector => { const it = button(selector); if (!it) throw new Error('there is nothing to tap that is ' + selector); it.click(); };
  const exercises = () => { tap('[data-tab="exercises"]'); };
  const history = () => { exercises(); tap('[data-tab="history"]'); };
  const settings = () => { history(); tap('[data-act="gear"]'); };
  const inPlayer = (id, ...taps) => { exercises(); tap(`.gcard[data-ex="${id}"]`); for (const what of taps) tap(`#player [data-p=${what}]`); tap('#player [data-p="close"]'); };
  const classic = {
    exercises: () => [...document.querySelectorAll('.gcard[data-ex]')].map(tile => ({ id: tile.dataset.ex, heavy: !!tile.querySelector('.kg') })),
    tile: id => { exercises(); tap(`.qlog[data-q="${id}"]`); },
    train: id => inPlayer(id, '"done"'),
    weigh: (id, by) => inPlayer(id, '"edit"', ...Array(Math.abs(by)).fill(by > 0 ? '"wplus"' : '"wminus"')),
    timer: id => inPlayer(id, '"edit"', '"mode"][data-mode="time"', '"tplus"'),
    // A row is there once its day is open, or the weight changes are shown.
    delete(target) {
      const [kind, day] = target.split(':');
      history();
      if (kind === 'wc') tap('[data-act="weights"]');
      if (kind === 'ex' && !button(`[data-del="${target}"]`)) tap(`[data-day="${day}"]`);
      const row = button(`.swipe-del[data-del="${target}"]`);
      row?.click();
      return !!row;
    },
    undo() { const undo = button('.toast.show .toast-undo, #toast.show .toast-undo'); undo?.click(); return !!undo; },
    clear: () => { settings(); tap('[data-act="reset-weights"]'); },
    sync: () => { settings(); button('[data-act="sync-now"]')?.click(); },
    connect: code => { settings(); button('#syncToken').value = code; tap('[data-act="sync-connect"]'); },
    code: () => globalThis.__classic.sync.setupCode(),
    set: (key, value) => globalThis.__classic.store.set(key, value),
    says: () => button('#toast').textContent,
  };
  // v2, as its screens use it.
  const run = (what, a, b) => { const said = globalThis.__probe.run(what, a, b); if (said.startsWith('!')) throw new Error(`${what}: ${said}`); return said; };
  let live = false;
  const v2 = {
    // What the app says of its start, and which of the preview's keys are there after it. With a number of changes there is room for that many
    // at the start and no more, or the page is gone after them: then nothing is removed any more either.
    start(stage, changes, gone) {
      live = stage === 'live';
      const { setItem, removeItem } = Storage.prototype;
      const counted = real => function (...given) {
        if (changes-- <= 0) throw new DOMException('there is no room', 'QuotaExceededError');
        return real.apply(this, given);
      };
      if (changes !== null) Object.assign(Storage.prototype, { setItem: counted(setItem), ...(gone ? { removeItem: counted(removeItem) } : {}) });
      try {
        return { trouble: run('weeks.start', stage), left: Object.keys(localStorage).filter(key => key.startsWith('exv2.data.')).map(key => key.slice(10)) };
      } finally {
        Object.assign(Storage.prototype, { setItem, removeItem });
      }
    },
    tile: id => run('weeks.tile', id), train: id => run('weeks.train', id), weigh: (id, by) => run('weeks.weigh', id, by), timer: id => run('weeks.timer', id),
    delete: target => { run('weeks.delete', target); return true; },
    undo: () => run('weeks.undo') !== '',
    clear: () => { run('weeks.settings'); run('weeks.clear'); },
    sync: () => { run('weeks.settings'); run('weeks.sync'); },
    join: () => { run('weeks.settings'); run('app.join'); return run('app.asks'); },
    answer: how => run('app.answer', how),
    says: () => run('weeks.said'),
  };
  const both = {
    view(state) { view = state; document.dispatchEvent(new Event('visibilitychange', { bubbles: true })); },
    // The answer to the request of this number has been read.
    took: count => soon('an answer was not read', () => over >= count),
  };
  // What another page of the same browser has stored is here as well, a moment later.
  const sees = stored => soon('what another page has stored does not arrive', () => Object.entries(stored).every(([key, text]) => localStorage.getItem(key) === text));

  let started = false;
  const due = () => Math.min(...[...timers.values()].filter(t => !t.every).map(t => t.at), started ? Number(run('weeks.due') || Infinity) : Infinity);
  globalThis.__weeks = async (to, what, given, stored) => {
    if (stored) await sees(stored);
    now = Math.max(now, to);
    for (const [id, { at }] of [...timers].sort(([, a], [, b]) => a.at - b.at)) {
      const timer = timers.get(id);
      if (at > now || !timer) continue;
      if (timer.every) timer.at = now + timer.every; else timers.delete(id);
      timer.what();
      await turn();
    }
    if (started && Number(run('weeks.due') || Infinity) <= now) run('weeks.tick');
    const said = what ? await (both[what] ?? (globalThis.__probe ? v2 : classic)[what])(...given) : null;
    if (what === 'start') started = true;
    if (started) {
      // Whoever draws the message at the foot takes it down when its time has passed, as the classic app does by itself.
      const stays = run('weeks.says');
      if (stays) { timers.delete(message); message = globalThis.setTimeout(() => run('weeks.over'), Number(stays)); }
    }
    await turn();
    const news = {};
    for (const key of ['log', 'deleted', 'prefs', 'wlog', 'sync']) {
      const at = (globalThis.__probe && !live ? 'exv2.data.' : 'exercises.') + key, text = localStorage.getItem(at);
      if (told.get(at) !== text) { told.set(at, text); news[at] = text; }
    }
    const next = due();
    return { said: said ?? null, asked, due: next === Infinity ? null : next, stored: news };
  };
}

// ————— the book —————

const keyOf = set => `${set.t}|${set.ex}|${set.side || ''}`, changeOf = change => `${change.ex}|${change.d}`;

// What is stored under the four keys that a sync is about, or what the shared file holds of them.
function held({ log, deleted, prefs, wlog }) {
  const sets = new Map();
  for (const set of log ?? []) {
    if (sets.has(keyOf(set))) throw new Error(`there is more than one set that is ${keyOf(set)}`);
    sets.set(keyOf(set), JSON.stringify(set));
  }
  return {
    log: sets, gone: new Set(deleted ?? []),
    prefs: new Map(Object.entries(prefs ?? {}).map(([id, p]) => [id, JSON.stringify(p)])),
    weights: new Map((wlog ?? []).map(change => [changeOf(change), JSON.stringify(change)])),
  };
}
// The same of the texts that a page has told of, by their keys.
const heldIn = texts => held(Object.fromEntries(Object.entries(texts).map(([key, text]) => [key.split('.').pop(), JSON.parse(text)])));
const isNewer = (text, than, stamp) => than === undefined || JSON.parse(text)[stamp] >= JSON.parse(than)[stamp];
const without = (map, such) => new Map([...map].filter(([key]) => !such(key)));
const same = (a, b) => a.size === b.size && [...a].every(([key, text]) => b.get(key) === text);
// Which of the four two of them have alike: sets, deletions, preferences, weight changes.
const marks = ({ gone }) => new Map([...gone].map(key => [key, 'gone']));
const alike = (a, b) => [same(a.log, b.log), same(marks(a), marks(b)), same(a.prefs, b.prefs), same(a.weights, b.weights)];
const ALL = [true, true, true, true];

// What the taps have come to, of everybody together or in one preview that has not joined yet.
class Book {
  sets = new Map();                          // every set that was ever logged, by who it is
  gone = new Map();                          // where each of those that were deleted was deleted. Whoever takes it back takes back their own
  prefs = new Map();
  weights = new Map();

  isGone(key) { return !!this.gone.get(key)?.size; }
  alive() { return without(this.sets, key => this.isGone(key)); }
  chose(id, text) { if (isNewer(text, this.prefs.get(id), '_ts')) this.prefs.set(id, text); }
  weighed(key, text) { if (isNewer(text, this.weights.get(key), 't')) this.weights.set(key, text); }
  deleted(key, page) { if (!this.gone.has(key)) this.gone.set(key, new Set()); this.gone.get(key).add(page); }

  // What a tap has changed on a page.
  note(page, before, after) {
    for (const [key, text] of after.log) if (!before.log.has(key) && !this.gone.get(key)?.delete(page)) this.sets.set(key, text);
    for (const key of before.log.keys()) if (!after.log.has(key)) this.deleted(key, page);
    for (const [id, text] of after.prefs) if (before.prefs.get(id) !== text) this.chose(id, text);
    for (const [key, text] of after.weights) if (before.weights.get(key) !== text) this.weighed(key, text);
  }

  // What a preview held alone is everybody's from now on.
  takeIn(other) {
    for (const [key, text] of other.alive()) this.sets.set(key, text);
    for (const [id, text] of other.prefs) this.chose(id, text);
    for (const [key, text] of other.weights) this.weighed(key, text);
  }
  copy() { const book = new Book(); book.takeIn(this); return book; }

  // What was deleted in the preview alone has come back, except what was only ever there.
  cameBack() {
    for (const key of this.gone.keys()) if (this.isGone(key)) this.sets.delete(key);
    this.gone.clear();
  }
  clear() { for (const part of [this.sets, this.gone, this.prefs, this.weights]) part.clear(); }
}

// ————— one of the two apps on a device —————

class Page {
  constructor(weeks, on, v2) {
    Object.assign(this, { weeks, on, v2, name: on.name + (v2 ? ' v2' : '') });
    this.preview = v2;                       // it works on data of its own and brings them up to the classic app's
    this.tab = null;
    this.visit = 0;                          // counts the starts. What is on its way to a page that has gone arrives nowhere
    this.inView = false;
    this.asleep = false;                     // the phone has stopped its clocks. What comes meanwhile waits
    this.asks = false;                       // a question stands over the screen
    this.waiting = [];
    this.marksSent = new Set();              // every mark of a deletion that has gone out from here
    this.due = null;                         // when its next timer fires
    this.stored = {};
    this.knows = null;                       // the last that it has seen of what is stored under the classic app's keys
    this.holds = held({});
  }

  // What is done here counts everywhere.
  get joined() { return !this.preview || this.on.joined; }
  // It runs a build from before the switch, and the newer one is there.
  get isOld() { return this.preview && this.weeks.now >= this.on.switches; }

  // Time goes on to this moment on the page, something is done there, and all of it that needs nothing but the page has happened.
  async step(what = '', ...given) {
    const { on } = this, others = this.knows === on.stored ? null : on.stored;
    const { said, asked, due, stored } = await this.tab.evaluate(([to, what, given, others]) => globalThis.__weeks(to, what, given, others), [this.weeks.now + on.ahead, what, given, others]);
    this.due = due === null ? null : due - on.ahead;
    if (Object.keys(stored).length) {
      if (!this.preview) on.stored = { ...on.stored, ...stored };
      Object.assign(this.stored, stored);
      const before = this.holds;
      this.holds = heldIn(this.stored);
      // The weight changes are cleared when a sync has come to its end, and not at the tap.
      for (const [key, text] of this.holds.weights) {
        const change = JSON.parse(text);
        if (before.weights.get(key) !== text && change.deleted && change.t === this.weeks.now + on.ahead) (this.joined ? this.weeks.everybody : on.own).weighed(key, text);
      }
    }
    this.knows = on.stored;
    while (this.asked < asked) {
      if (!this.came.length) await new Promise((come, never) => { const late = setTimeout(never, 15_000, new Error(`${this.name}: a request does not arrive`)); this.bell = () => { clearTimeout(late); come(); }; });
      this.weeks.ask(this, this.came.shift(), ++this.asked);
    }
    return said;
  }

  // Something that the user has no part in. No set comes or goes with it that should not.
  async watched(what) {
    const { everybody, perhaps, everDeleted } = this.weeks, { on } = this, was = this.holds;
    const said = await what();
    // Where the start that was to take the preview's data over was cut short, its deletions may be done at the next one only.
    const cut = !this.preview && on.cut;
    for (const key of was.log.keys()) if (!this.holds.log.has(key)) expect(everDeleted.has(key) && (this.holds.gone.has(key) || cut), `${this.name} has lost ${key}, which nobody has deleted`).toBe(true);
    for (const key of this.holds.log.keys()) {
      if (was.log.has(key)) continue;
      expect(everybody.sets.has(key) || perhaps.sets.has(key) || on.own.sets.has(key), `${this.name} has got ${key}, which nobody has logged`).toBe(true);
      expect(!this.joined || cut || !everybody.gone.get(key)?.has(this), `${key} has come back to ${this.name}, where it was deleted`).toBe(true);
    }
    return said;
  }
  look() { return this.watched(() => this.step()); }

  async hears(visit, number, reads, answer, route) {
    if (visit !== this.visit) return;
    const hear = cut => this.watched(() => this.heard(number, reads, cut ? null : answer, route));
    if (this.asleep) this.waiting.push(hear); else await hear(false);
  }
  async heard(number, reads, answer, route) {
    const { own } = this.on, deleted = [...own.gone.keys()].some(key => own.isGone(key));
    // It is that late on the page before the answer comes. And the page may have given up waiting.
    await this.step();
    await (answer ? route.fulfill(answer) : route.abort('connectionreset')).catch(() => {});
    await this.step('took', number);
    if (this.joined || !JSON.parse(this.stored['exv2.data.sync'] ?? 'null')?.lastSync) return;
    // Where there was nothing to send, all that was deleted here has come back just now.
    if (reads && deleted) own.cameBack();
    this.weeks.say(`${this.name} has joined`);
    this.weeks.everybody.takeIn(own);
    // What was deleted after the first sync had looked at the data goes with the next one.
    for (const key of own.gone.keys()) if (own.isGone(key)) this.weeks.everybody.deleted(key, this);
    own.clear();
    this.on.joined = true;
    this.weeks.joined++;
  }

  async tap(text, what, ...given) {
    const { say, everybody, everDeleted, tooLate } = this.weeks, { on } = this;
    if (this.knows !== on.stored || (this.due !== null && this.due <= this.weeks.now)) await this.look();
    const was = this.holds, done = await this.step(what, ...given), now = this.holds;
    const gone = [...was.log.keys()].filter(key => !now.log.has(key)), back = [...now.log.keys()].filter(key => !was.log.has(key));
    say(`${this.name}: ${text}${gone.length ? `, deletes ${gone}` : ''}${back.length ? `, logs ${back}` : ''}`);
    for (const key of gone) everDeleted.add(key);
    (this.joined ? everybody : on.own).note(this, was, now);
    for (const key of back) {
      if (!everDeleted.has(key)) continue;
      // Here the two apps are not alike: an Undo that a sync has overtaken does not hold in the classic app.
      if (this.marksSent.has(key)) {
        expect(this.v2, `${this.name} has brought ${key} back, whose deletion has gone out`).toBe(false);
        tooLate.add(key);
      }
      if (everybody.isGone(key)) continue;
      // The other app on the device has done something with the deletion already: the preview has taken it over, or the one that works on the same data has sent it.
      const other = on.pages.find(page => page !== this);
      if (!this.preview && (other.preview ? !on.own.isGone(key) && other.holds.gone.has(key) : other.marksSent.has(key))) tooLate.add(key);
    }
    return { done, gone, back };
  }

  // ————— coming and going —————

  async open() {
    const { weeks, on } = this, { say, chance } = weeks;
    this.inView = true;
    if (this.tab) {
      say(`${this.name} comes back`);
      this.asleep = false;
      const came = this.waiting.splice(0), first = chance(50);
      // A connection that was cut meanwhile says so, before the app hears that it is back or after it.
      if (first) for (const hear of came) await hear(chance(40));
      await this.watched(() => this.step('view', 'visible'));
      if (!first) for (const hear of came) await hear(chance(40));
      return;
    }
    // From the switch on, each start of v2 is one in the classic app's place. What was done in the preview alone is everybody's then,
    // except what was only deleted there. Now and then the device keeps no more than a few changes of it, and the rest comes with the next one.
    const live = this.v2 && (this.isOld || !this.preview), few = live && !weeks.calm && chance(25) ? weeks.below(8) : null, gone = chance(50);
    say(`${this.name} starts${live ? ' in the classic app\'s place' : ''}${few === null ? '' : `, and after ${few} changes ${gone ? 'it is gone' : 'there is no room'}`}`);
    if (live) {
      if (this.preview) weeks.switched++;
      this.preview = false;
      weeks.everybody.takeIn(on.own);
      this.holds = heldIn(on.stored);
    }
    this.visit++;
    this.asked = 0;
    this.came = [];
    this.stored = {};
    this.knows = null;
    this.tab = await on.context.newPage();
    weeks.tabs.set(this.tab, { page: this, visit: this.visit });
    this.tab.on('pageerror', error => { weeks.errors.push(`${this.name}: ${error.message}`); });
    await this.tab.addInitScript(onThePage, weeks.now + on.ahead);
    await this.watched(async () => {
      await this.tab.goto(this.v2 ? address(weeks.server) : weeks.server.classic);
      if (!this.v2) {
        // Its own modules, imported from here and not in onThePage: WebKit looks for what that one imports beside the test runner's script and not beside the page.
        await this.tab.evaluate(async () => { globalThis.__classic = { store: await import('/exercises/js/store.js'), sync: await import('/exercises/js/sync.js') }; });
        return this.step();
      }
      await until(this.tab, () => document.getElementById('state').textContent === 'ready');
      const { trouble, left } = await this.step('start', live ? 'live' : '', few, gone);
      if (few === null) expect(trouble, `${this.name} starts`).toBe('');
      if (!live) return;
      if (left.length) expect(trouble, `${this.name} has left ${left} of the preview's`).not.toBe('');
      // What has been taken in is the preview's alone no more. The connection goes last.
      on.cut = left.length > 0;
      if (on.cut) weeks.cutShort++;
      if (!left.includes('log')) { on.own.sets.clear(); on.own.gone.clear(); }
      if (!left.includes('prefs')) on.own.prefs.clear();
      if (!left.includes('wlog')) on.own.weights.clear();
      if (!left.includes('sync')) on.joined = false;
    });
  }

  async leave() {
    const { weeks } = this, { say, chance, between, later } = weeks, visit = this.visit;
    if (!this.inView) return;
    say(`${this.name} is put away`);
    this.inView = false;
    await this.watched(() => this.step('view', 'hidden'));
    later(between(0, 8000), () => { if (!this.inView && visit === this.visit && this.tab) this.asleep = true; });
    if (chance(40)) later(between(60_000, 6 * HOUR), () => (!this.inView && visit === this.visit ? this.close() : undefined));
  }

  // The phone needs the room, or the user closes it.
  async close() {
    if (!this.tab) return;
    this.weeks.say(`${this.name} is closed`);
    const tab = this.tab;
    this.tab = null;
    this.visit++;
    this.inView = this.asleep = this.asks = false;
    this.due = null;
    this.waiting = [];
    await tab.close();
  }

  // Later in this visit, if it is still the same one.
  soon(ms, what) {
    const visit = this.visit;
    this.weeks.later(ms, () => (this.inView && visit === this.visit ? what() : undefined));
  }

  // ————— what the user does there —————

  // One thing after the other, and then the app is put away.
  async use() {
    const { below, chance, between, later } = this.weeks;
    await this.open();
    const visit = this.visit;
    let ms = between(500, 4000);
    if (this.preview && !this.joined && chance(35)) this.soon(ms, () => this.join());
    for (let left = 1 + below(8); left; left--) {
      this.soon(ms, () => (this.asks ? undefined : this.act()));
      ms += chance(40) ? between(200, 3000) : between(5000, 120_000);
    }
    later(ms, () => {
      this.on.busy = false;
      return visit === this.visit ? this.leave() : undefined;
    });
  }

  async act() {
    const { below, oneOf, chance, exercises } = this.weeks, { id } = oneOf(exercises), at = below(100);
    if (this.knows !== this.on.stored) await this.look();
    if (at < 35) return this.tap(`ticks ${id}`, 'tile', id);
    if (at < 60) return this.tap(`trains ${id}`, 'train', id);
    if (at < 70) {
      const heavy = oneOf(exercises.filter(ex => ex.heavy)).id, by = (1 + below(4)) * (this.joined && chance(50) ? -1 : 1);
      return this.tap(`changes ${heavy} by ${by} kg`, 'weigh', heavy, by);
    }
    if (at < 77) return this.tap(`sets the timer of ${id}`, 'timer', id);
    if (at < 90) return this.delete();
    if (at < 96) return this.tap('Sync now', 'sync');
    return this.joined ? this.tap('clears the weight changes', 'clear') : undefined;
  }

  async delete() {
    const { oneOf, chance, below, between, later } = this.weeks;
    const sets = [...this.holds.log.values()].slice(-40).map(text => JSON.parse(text)), changes = [...this.holds.weights.values()].map(text => JSON.parse(text)).filter(c => !c.deleted);
    // What was deleted or set back in the weight changes of a preview that has not joined is JoinTest's.
    const change = this.joined && chance(30), from = change ? changes : sets;
    if (!from.length) return;
    const { d, ex } = oneOf(from), target = change ? `wc:${d}:${ex}` : chance(25) ? `day:${d}` : `ex:${d}:${ex}`;
    const { done, gone } = await this.tap(`deletes ${target}`, 'delete', target);
    if (!done) { this.weeks.notThere++; return; }
    // The message at the foot of the screen, with its Undo, is the last deletion's.
    const last = this.deletion = {};
    const undo = async () => {
      if (this.deletion !== last) return;
      // At the first sync of a preview they can have come back by themselves.
      const missing = gone.filter(key => !this.holds.log.has(key)).length, { done, back } = await this.tap('Undo', 'undo');
      if (done) expect(back.length, `${this.name}: so many sets come back as were deleted`).toBe(missing);
    };
    const how = below(100);
    if (how < 30) this.soon(between(300, 4900), undo);
    else if (how < 33) {
      // Put away at once, looked at again, and only then is it taken back.
      this.soon(between(300, 1000), async () => {
        const visit = this.visit;
        await this.leave();
        later(between(300, 2000), async () => {
          if (visit !== this.visit || this.inView || this.on.pages.some(page => page.inView)) return;
          await this.open();
          this.soon(between(300, 1500), undo);
        });
      });
    }
  }

  async join() {
    const { below, between, say } = this.weeks;
    say(`${this.name}: Join its sync`);
    this.asks = (await this.watched(() => this.step('join'))) !== '';
    if (!this.asks) return;
    this.soon(between(500, 8000), async () => {
      const at = below(100), how = at < 60 ? 'yes' : at < 85 ? 'other' : 'no';
      say(`${this.name}: ${{ yes: 'Take along', other: 'Leave out', no: 'Cancel' }[how]}`);
      this.asks = false;
      // What is left out is nobody's from here on.
      const before = this.holds;
      if (how === 'other') this.on.own.clear();
      await this.step('answer', how);
      if (how === 'other') return;
      expect(same(before.log, this.holds.log) || how === 'yes', `${this.name}: "Cancel" changes nothing`).toBe(true);
    });
  }
}

// ————— all of it —————

class Weeks {
  constructor(browser, server, seed, days = 21) {
    Object.assign(this, { browser, server, seed, days });
    // A row of numbers that looks like chance and is the same for the same seed (mulberry32).
    let at = seed >>> 0;
    const next = () => {
      at = (at + 0x6d2b79f5) | 0;
      let t = Math.imul(at ^ (at >>> 15), 1 | at);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
    };
    this.below = n => Math.floor(next() * n);
    this.chance = percent => this.below(100) < percent;
    this.between = (from, to) => from + this.below(to - from + 1);
    this.oneOf = all => all[this.below(all.length)];

    this.now = START;
    this.agenda = [];
    this.later = (ms, what) => {
      const at = this.now + ms, after = this.agenda.findIndex(event => event.at > at);
      this.agenda.splice(after < 0 ? this.agenda.length : after, 0, { at, what });
    };
    this.say = what => { if (TELL) console.log(`${Math.floor((this.now - START) / DAY)}d ${(((this.now - START) % DAY) / 1000).toFixed(3)} ${what}`); };

    this.everybody = new Book();
    // What has arrived in the gist from a preview that did not hear of it, and so has not joined. It is with everybody, unless the
    // next device that wrote the file had read it before. Once the preview has joined it is certain.
    this.perhaps = new Book();
    // Every set that somebody has deleted at some time, whatever became of it.
    this.everDeleted = new Set();
    // Sets that were brought back with the classic app's Undo when their deletion had gone out, or when the preview beside it had
    // taken the deletion over. Whether they stay is a matter of luck. All devices still have to agree.
    this.tooLate = new Set();
    this.joined = this.switched = this.cutShort = 0;
    this.notThere = 0;
    this.errors = [];
    this.tabs = new Map();

    // GitHub: one account, with one gist once the first device has made it.
    this.file = null;
    this.before = null;                      // what the file was before the last time that it was written,
    this.writtenAt = 0;                      // and when that was
    this.news = 0;                           // how often something new was written into it, and not only another order, or that a device was seen again
    this.calm = true;
    this.asked = { requests: 0, lost: 0, written: 0 };
  }

  goTo(time) { if (time > this.now) this.now = time; }

  // Everything that is to happen happens, each at its moment, and so does what a page that is awake wants to do by itself.
  async play(until = Infinity) {
    for (let left = 200_000; ; left--) {
      if (!left) throw new Error('it never comes to an end');
      const awake = this.pages.filter(page => page.tab && !page.asleep && page.due !== null).sort((a, b) => a.due - b.due)[0];
      const next = this.agenda[0]?.at ?? Infinity, at = Math.min(next, awake?.due ?? Infinity);
      if (at === Infinity || at > until) break;
      this.goTo(at);
      if (next <= this.now) await this.agenda.shift().what(); else await awake.look();
    }
    if (until !== Infinity) this.goTo(until);
  }

  // ————— GitHub, and the way there —————

  // A page asks. What becomes of it is drawn, and happens in its time.
  ask(page, route, number) {
    const { chance, between, later, calm } = this, on = page.on, visit = page.visit;
    const request = route.request(), method = request.method(), reads = method === 'GET', address = request.url(), body = request.postData();
    const sent = body === null ? null : held(JSON.parse(JSON.parse(body).files[FILE].content));
    for (const key of sent?.gone ?? []) page.marksSent.add(key);
    this.asked.requests++;
    // What goes out before the preview has joined may be everybody's as soon as it has arrived.
    let own = null;
    if (!reads && !page.joined) { on.own.cameBack(); own = on.own.copy(); }
    const hears = (ms, answer) => { if (!answer) this.asked.lost++; later(ms, () => page.hears(visit, number, reads, answer, route)); };
    if (!on.online) return hears(between(20, 500), null);
    // GitHub lets a browser keep an answer for a minute, and the classic app does not say that it wants a fresh one.
    if (on.kept && reads && !page.v2 && !calm && this.now - on.kept.at < 60_000) return hears(between(5, 30), on.kept.answer);
    const fate = calm ? 99 : this.below(100), there = calm ? 50 : chance(5) ? between(2000, 20_000) : between(40, 900);
    if (fate < 3) return hears(there + between(100, 30_000), null);
    later(there, () => {
      // Now and then a part of GitHub has not heard yet of what another part was just told.
      const old = reads && !calm && this.now - this.writtenAt < 3000 && chance(30);
      const was = this.file, answer = this.answer(method, address, body, old ? this.before : this.file);
      if (!reads) {
        this.before = was;
        this.writtenAt = this.now;
        this.asked.written++;
        if (was !== null) this.wrote(was, this.file);
        if (own) this.perhaps.takeIn(own);
      }
      this.say(`${page.name}: ${method} arrives`);
      later(calm ? 50 : between(40, 900), () => {
        if (fate >= 6) on.kept = reads ? { at: this.now, answer } : null; else this.asked.lost++;
        return page.hears(visit, number, reads, fate >= 6 ? answer : null, route);
      });
    });
  }

  answer(method, address, body, file) {
    const reply = (status, told) => ({ status, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify(told) });
    const about = content => ({ id: GIST, public: false, files: { [FILE]: { filename: FILE, size: content.length, truncated: false, content } } });
    if (address === `${API}/gists?per_page=100` && method === 'GET') return reply(200, file === null ? [] : [about(file)]);
    if (body !== null) this.file = JSON.parse(body).files[FILE].content;
    if (address === `${API}/gists` && method === 'POST') return reply(201, about(this.file));
    if (address !== `${API}/gists/${GIST}` || !['GET', 'PATCH'].includes(method)) throw new Error(`nobody was to ask ${method} ${address}`);
    return reply(200, about(method === 'PATCH' ? this.file : file));
  }

  wrote(was, now) {
    const [before, after] = [was, now].map(text => { const file = JSON.parse(text); return { ...held(file), devices: new Map(Object.entries(file.devices).map(([id, d]) => [id, d.name])) }; });
    if (alike(before, after).includes(false) || !same(before.devices, after.devices)) this.news++;
  }

  // ————— the three weeks —————

  async run() {
    try {
      await this.devices();
      await this.beforeV2();
      const arrives = this.below(7);
      // One day there is the build that takes the classic app's place. A device has it a little later, or not before the end.
      const switches = START + this.between((arrives + 1) * DAY, this.days * DAY);
      for (const on of this.machines) if (this.chance(70)) on.switches = switches + this.between(0, 3 * DAY);
      for (let day = 0; day < this.days; day++) {
        for (let uses = 1 + this.below(4); uses; uses--) this.later(START + day * DAY + this.between(0, 14 * HOUR) - this.now, this.someone(day >= arrives));
      }
      await this.play();
      for (const on of this.machines) {
        on.online = true;
        // Who does not have the build by now gets it in the end. And what a start has left is not lost, it only waits for the next one.
        if (on.v2.preview) on.switches = Infinity;
        if (on.cut) await on.v2.close();
      }
      for (const page of this.pages) if (this.chance(50)) await page.close();
      await this.everybodyAgrees('three weeks');
      // The classic app in the odd rounds and v2 in the even ones, so that the two rounds of every run have both.
      await this.oneOfEach(this.seed % 2 === 0);
      for (const on of this.machines) {
        on.switches = Math.min(on.switches, this.now);
        await on.v2.close();
      }
      await this.everybodyAgrees('the switch on every device');
      await this.oneOfEach(true);
      expect(this.errors, 'no page has an error').toEqual([]);
    } catch (error) {
      error.message = `weeks of seed ${this.seed}, on day ${Math.floor((this.now - START) / DAY)}: ${error.message}`;
      throw error;
    } finally {
      // The pages go while the test still stands between them and GitHub: a request that waits for its answer would go out otherwise.
      for (const on of this.machines ?? []) {
        for (const tab of on.context.pages()) await tab.close();
        await on.context.close();
      }
    }
  }

  async devices() {
    this.machines = [];
    for (const [name, apart, windows, userAgent] of [
      ['iPhone', 800, false, 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1'],
      ['iPad', 4000, false, 'Mozilla/5.0 (iPad; CPU OS 27_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1'],
      ['Mac', 2000, true, 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Safari/605.1.15'],
    ]) {
      const context = await this.browser.newContext({ serviceWorkers: 'block', timezoneId: 'America/New_York', viewport: { width: 390, height: 844 }, userAgent });
      const on = {
        name, context, windows, ahead: this.between(-apart, apart), online: true, busy: false, kept: null,
        stored: {},                          // what is under the classic app's keys
        joined: false,                       // the preview's data are everybody's: what is done in it counts everywhere
        own: new Book(),                     // and what was done in it as long as they are not
        switches: Infinity,                  // when the build arrives that takes the classic app's place
        cut: false,                          // its last start was cut short, and has left a part of the preview's data for the next one
      };
      await context.route(API + '/**', route => {
        if (route.request().method() === 'OPTIONS') {
          return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'Authorization, Content-Type', 'access-control-allow-methods': 'GET, POST, PATCH' } });
        }
        const { page, visit } = this.tabs.get(route.request().frame().page());
        if (visit !== page.visit) return route.abort();
        page.came.push(route);
        return page.bell?.();
      });
      // The figures say nothing here.
      await context.route('**/img/**', route => route.fulfill({ status: 200, contentType: 'image/webp', body: '' }));
      on.classic = new Page(this, on, false);
      on.v2 = new Page(this, on, true);
      on.pages = [on.classic, on.v2];
      this.machines.push(on);
    }
    this.pages = this.machines.flatMap(on => on.pages);
  }

  // What the classic apps had in common before v2 came.
  async beforeV2() {
    const [phone, tablet, mac] = this.machines.map(on => on.classic);
    await mac.open();
    const all = await mac.step('exercises'), light = all.filter((_, i) => i % 9 === 0).slice(0, 8), heavy = all.filter(ex => ex.heavy).slice(0, 4);
    this.exercises = [...new Map([...light, ...heavy].map(ex => [ex.id, ex])).values()];
    const day = t => new Date(t - 5 * HOUR).toISOString().slice(0, 10);          // New York in January
    await mac.tap('has trained before', 'set', 'log', Array.from({ length: 60 }, (_, i) => {
      const t = START - 30 * DAY + (i + 1) * 11 * HOUR;
      return { t, d: day(t), ex: this.oneOf(this.exercises).id, mode: 'reps', v: 8 };
    }));
    for (const { id } of heavy) await mac.tap(`weighs ${id}`, 'weigh', id, 1);
    await mac.step('connect', TOKEN);
    await this.play(this.now + 30_000);
    const code = await mac.step('code');
    for (const page of [phone, tablet]) {
      await page.open();
      await page.step('connect', code);
      await this.play(this.now + 30_000);
      expect(same(page.holds.log, mac.holds.log), `${page.name} has all sets`).toBe(true);
      await page.leave();
    }
    await mac.leave();
    this.calm = false;
  }

  // Somebody picks up one of the devices and uses one of its apps.
  someone(v2) {
    const on = this.machines[[0, 0, 0, 1, 2, 2][this.below(6)]];
    return async () => {
      if (on.busy || on.pages.some(page => page.inView)) return;
      on.busy = true;
      if (this.chance(25)) {
        on.online = false;
        this.later(this.between(60_000, 3 * HOUR), () => { on.online = true; });
      }
      if (on.v2.isOld) await on.v2.close();
      const first = v2 && this.chance(on.v2.joined ? 60 : 45) ? on.v2 : on.classic;
      await first.use();
      // A computer has room for both apps beside each other.
      if (on.windows && v2 && this.chance(40)) this.later(this.between(0, 20_000), () => (first.inView ? on.pages.find(page => page !== first).use() : undefined));
    };
  }

  // Everybody is online, and each app is opened and syncs, so many times over.
  async everybodySyncs(times) {
    this.calm = true;
    for (; times; times--) {
      for (const page of this.pages) {
        if (page.preview && !page.visit && !page.isOld) continue;
        await page.open();
        await this.play(this.now + 10_000);
        if (page.joined || JSON.parse(page.stored['exv2.data.sync'] ?? 'null')) {
          await page.watched(() => page.step('sync'));
          await this.play(this.now + 10_000);
          expect(await page.step('says'), `${page.name} syncs`).toMatch(/^Synced/);
        }
        await page.leave();
        await this.play(this.now + 10_000);
      }
    }
  }

  async everybodyAgrees(after) {
    await this.everybodySyncs(2);
    this.news = 0;
    await this.everybodySyncs(1);
    expect(this.news, `after ${after} all agree, and nothing new is written any more`).toBe(0);
    this.compare(after);
  }

  // With nothing else to tell, one more thing of each kind reaches everybody by itself, from the classic app or from v2.
  async oneOfEach(v2) {
    const joined = this.pages.filter(page => page.joined), turn = joined.filter(page => page.v2 === v2);
    const page = this.oneOf(turn.length ? turn : joined), [one] = this.exercises;
    // The rows of the log, each with the number of its sets.
    const rows = () => [...page.holds.log.values()].map(text => JSON.parse(text)).reduce((all, { d, ex }) => all.set(`ex:${d}:${ex}`, (all.get(`ex:${d}:${ex}`) ?? 0) + 1), new Map());
    let sets = 0;
    for (const [text, what] of [
      ['logs one more', async () => { sets = (await page.tap('logs one more', 'train', one.id)).back.length; }],
      ['deletes one more', () => page.tap('deletes one more', 'delete', [...rows().keys()].pop())],
      // As many sets as it takes away: the log is as long as it was, and only the deletions tell that there is something to send.
      ['logs one in the place of another', async () => {
        const before = page.holds.log.size;
        await page.tap('deletes one', 'delete', [...rows()].findLast(([, its]) => its === sets)[0]);
        await page.tap('and logs one', 'train', one.id);
        expect(page.holds.log.size, 'the log is as long as it was').toBe(before);
      }],
      ['sets one more timer', () => page.tap('sets one more timer', 'timer', one.id)],
      ['clears the weight changes once more', () => page.tap('clears the weight changes', 'clear')],
    ]) {
      await page.open();
      await this.play(this.now + 2000);
      await what();
      // The app sends it by itself. Put away at once it could fall asleep before it has, and would send it when it is opened again.
      // And it is asked before another app comes on: the preview beside a classic app hands on what that one has kept to itself.
      await this.play(this.now + 10_000);
      expect(alike(page.holds, held(JSON.parse(this.file))), `${page.name} ${text} and sends it`).toEqual(ALL);
      await page.leave();
      await this.play(this.now + 2000);
      await this.everybodySyncs(1);
      this.compare(text);
    }
  }

  // What everybody holds, and the book.
  compare(after) {
    const { everybody, perhaps, tooLate } = this;
    const agrees = (what, expected, found, maybe = new Map(), newer = () => true) => {
      const may = key => tooLate.has(key) || (maybe.has(key) && maybe.get(key) === found.get(key) && (!expected.has(key) || newer(maybe.get(key), expected.get(key))));
      const wrong = [...new Set([...expected.keys(), ...found.keys()])].filter(key => expected.get(key) !== found.get(key) && !may(key));
      expect(wrong.map(key => `${key} is ${found.get(key) ?? 'not there'}, and should be ${expected.get(key) ?? 'not there'}`), `after ${after}, ${what}`).toEqual([]);
    };
    const all = [...this.pages.filter(page => page.joined).map(page => [page.name, page.holds]), ['the gist', held(JSON.parse(this.file))]];
    const deleted = [...everybody.gone.keys()].filter(key => everybody.isGone(key) && !tooLate.has(key)).sort();
    for (const [name, holds] of all) {
      agrees(`${name}, sets`, everybody.alive(), holds.log, without(perhaps.sets, key => everybody.isGone(key)));
      agrees(`${name}, preferences`, everybody.prefs, holds.prefs, perhaps.prefs, (one, other) => isNewer(one, other, '_ts'));
      agrees(`${name}, weight changes`, everybody.weights, holds.weights, perhaps.weights, (one, other) => isNewer(one, other, 't'));
      expect([...holds.gone].filter(key => !tooLate.has(key)).sort(), `after ${after}, ${name}, deletions`).toEqual(deleted);
      const [first, hold] = all[0];
      expect(alike(hold, holds), `after ${after}, ${name} and ${first} hold the same`).toEqual(ALL);
    }
    // And a preview that never joined holds what the classic app beside it holds, and what was done in it.
    for (const { v2, classic, joined, own } of this.machines) {
      if (!v2.preview || joined || !v2.visit) continue;
      const { holds } = v2, theirs = classic.holds, both = new Book();
      both.sets = new Map([...without(theirs.log, key => own.isGone(key)), ...without(own.alive(), key => theirs.gone.has(key))]);
      both.prefs = new Map(theirs.prefs);
      for (const [id, text] of own.prefs) both.chose(id, text);
      both.weights = new Map(theirs.weights);
      for (const [key, text] of own.weights) both.weighed(key, text);
      agrees(`${v2.name} alone, sets`, both.sets, holds.log);
      agrees(`${v2.name} alone, preferences`, both.prefs, holds.prefs);
      agrees(`${v2.name} alone, weight changes`, both.weights, holds.weights);
    }
  }
}

for (const seed of SEEDS) {
  test(`three weeks on three devices, with the classic app and v2 on each: seed ${seed}`, async ({ browser, server }) => {
    test.setTimeout(300_000);
    await mayAsk(server, API);
    const weeks = new Weeks(browser, server, seed), began = Date.now();
    await weeks.run();
    const { everybody, everDeleted, tooLate, asked, joined, switched, cutShort, notThere } = weeks;
    console.log(`seed ${seed}: ${everybody.sets.size} sets, ${everDeleted.size} of them deleted at some time, ${joined} previews joined, v2 took over ${switched} times, ${cutShort} starts of it cut short, ${asked.requests} requests, ${asked.lost} without an answer, `
      + `the file written ${asked.written} times, ${tooLate.size} sets brought back too late, ${notThere} rows that were not there, ${((Date.now() - began) / 1000).toFixed(0)} s`);
    expect(everybody.sets.size, 'so much was logged that there is something to lose').toBeGreaterThan(150);
    expect(everDeleted.size).toBeGreaterThan(20);
    expect(asked.lost).toBeGreaterThan(10);
    expect(switched).toBe(3);
  });
}
