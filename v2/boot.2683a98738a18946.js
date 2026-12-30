// The shell: everything that has to work before WebAssembly loads, and when it
// cannot load at all. It paints first (index.html), checks the browser, puts
// the app's files into a local store with a progress bar the first time, starts
// the app, and afterwards looks for a newer release in the background.
//
// What it never does: swap files under a page that is running, or reload a
// page in which something is running. A newer release is downloaded beside the
// current one and takes over the next time the app is opened (see sw.js), or
// when the app comes back to the foreground and says that nothing is running.

// The page shows a way out by itself if this script never gets this far.
document.documentElement.classList.add("booted");

const SCOPE = new URL("./", location.href);                     // …/exercises/v2/
const STORE = "exv2-store";
const META = "exv2-meta";
const CODE = "exv2-code";
const storeKey = sha => new URL("_store/" + sha, SCOPE).href;
const metaKey = name => new URL("_meta/" + name + ".json", SCOPE).href;
const WORKER = new URL("sw.js", SCOPE).href;
// Every cache the classic app has ever made is named like this (its sw.js).
const CLASSIC = /^exercises-v\d+$/;
// v2's own worker, if it answers for this page. On a first visit the page may
// still be answered by the classic app's worker, whose scope contains ours.
const ours = () => {
  const c = navigator.serviceWorker && navigator.serviceWorker.controller;
  return c && c.scriptURL === WORKER ? c : null;
};
// Whether this page was opened from the store. If it was not, it came over the
// network, and the browser's own cache holds it.
const FROM_STORE = !!ours();
// Whether v2's worker was there before this page was opened. If it was and
// still did not answer for the page, it will not start to now: a reload that
// asks for fresh files goes past the worker, and stays past it.
const HAD_WORKER = "serviceWorker" in navigator
  ? navigator.serviceWorker.getRegistration(SCOPE.href).then(r => !!(r && r.scope === SCOPE.href && r.active), () => false)
  : Promise.resolve(false);
// This script's own name, as the release lists it. It carries the start of the
// script's hash, so it says exactly which start script this page is running.
const ME = decodeURIComponent(new URL(import.meta.url).pathname.slice(SCOPE.pathname.length));

const TYPES = {
  html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8",
  json: "application/json; charset=utf-8", wasm: "application/wasm", webp: "image/webp", png: "image/png",
  svg: "image/svg+xml", otf: "font/otf", ttf: "font/ttf", txt: "text/plain; charset=utf-8",
};
const typeOf = path => TYPES[path.slice(path.lastIndexOf(".") + 1)] || "application/octet-stream";

const $ = id => document.getElementById(id);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const mb = n => (n / 1e6).toFixed(1);                           // megabytes of a million bytes, as browsers show them
const say = e => String((e && e.message) || e);
const LAUNCH = "exv2.launch";                                   // "1": the app opens v2 when it is started (js/launch.js)

// ————— the look —————
// The app has a theme: light, dark, or whichever the device wears. What the
// shell draws itself wears the same: the bar above the app, the splash, the
// Diagnostics screen. The app says which it is (shell.look below), and the
// word is kept, so that the next start's splash has it before the app is there.
const LOOK = "exv2.look";
function wear(look) {
  const root = document.documentElement;
  const chosen = look === "light" || look === "dark" ? look : null;
  if (chosen) root.setAttribute("data-theme", chosen); else root.removeAttribute("data-theme");
  // The browser tints its own bars with these two lines of the page, one for
  // each look of the device. A chosen look is the answer for both.
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    if (meta.dataset.own === undefined) meta.dataset.own = meta.content;
    meta.content = (chosen && getComputedStyle(root).getPropertyValue("--bg").trim()) || meta.dataset.own;
  }
  return chosen;
}
try { wear(localStorage.getItem(LOOK)); } catch { /* private mode */ }

// ————— no zooming the page —————
// The classic app's, for the classic app's reason (js/app.js, "no zooming the
// app itself"): a fixed layout has nothing to zoom into, and a page that a
// stray pinch has zoomed leaves what is fixed to its edges stranded.
// user-scalable=no is not honoured by Safari. And the canvas that the app
// draws on tells the browser that it may zoom the page under two fingers
// which the app has no use for (Compose gives it "touch-action: pan-y
// pinch-zoom"), so a pinch on the grid zoomed the page. The page says no in
// its styles, where a browser asks before it starts (touch-action on the
// root, index.html), and here to what a style does not reach.

// Safari's gesture events are what drives a page zoom on iOS. Refusing them
// leaves touches and pointers as they are, and the app runs on those.
for (const type of ["gesturestart", "gesturechange", "gestureend"]) {
  document.addEventListener(type, e => e.preventDefault(), { passive: false });
}
// Two fingers that spread on a trackpad arrive as a turn of the wheel with
// ctrl held. Where the app has a use for that turn, it has had it by now.
document.addEventListener("wheel", e => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
// A second finger is refused from its first moment and not from its first
// move: iPadOS starts to scale early. The app hears of its fingers as
// pointers, and those go on arriving.
for (const type of ["touchstart", "touchmove"]) {
  document.addEventListener(type, e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
}
document.addEventListener("dblclick", e => e.preventDefault(), { passive: false });

// Whatever slips through: back to 1. Writing the viewport line anew is the
// only thing that makes iOS drop a zoom it has, and it needs a value that it
// has not got already, hence the two steps.
let unzooming = false;
function unzoom() {
  const view = window.visualViewport, line = document.querySelector('meta[name="viewport"]');
  if (unzooming || !view || !line || !(view.scale > 1.01)) return;
  unzooming = true;
  const own = line.content;
  line.content = own.replace("maximum-scale=1", "maximum-scale=0.99");
  // Held for a moment and not for one frame: iOS does not always act on a
  // change to this line that it sees for one tick.
  setTimeout(() => {
    line.content = own;
    setTimeout(() => { unzooming = false; }, 250);
  }, 120);
}
if (window.visualViewport) for (const type of ["resize", "scroll"]) window.visualViewport.addEventListener(type, unzoom);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") unzoom(); });

// ————— one object shared with the app and with the Diagnostics screen —————
// Times are milliseconds since the navigation started (performance.now()).
const marks = {};
const mark = name => { marks[name] = Math.round(performance.now()); };

const shell = globalThis.__exv2 = {
  marks,
  values: {},            // what the app reported about itself
  release: null,         // the release this page is running
  waiting: null,         // a newer one, downloaded, for the next launch
  coming: null,          // a newer one that is being fetched at this moment
  install: null,         // { first, files, bytes, ms } for the download this launch did, if any
  repaired: 0,           // files of the running build that the store had lost and this launch fetched again
  update: null,          // the last look for a newer release: { at, result, error }
  snapshot: null,        // the copy of the stored data made before this build first started, if this launch made one
  figures: [], figureBase: "../img/gen/", thumbs: [], thumbBase: "../img/thumb/", fonts: {},
  controlled: false,     // whether v2's own worker answers this page's requests
  silent: [],            // caches that let a question go unanswered, as this page and the worker found them
  stuck: false,          // the browser answers for no cache of this address, and will not until it is closed
  renewed: [],           // caches of v2 that stayed silent and were deleted in this visit, to be filled again
  lastVisit: null,       // the visit before this one, if the system ended it while it was in view
  errors: [],
  lostFingers: 0,        // fingers that the browser took off the screen without a word in this visit, and the page said it for the browser
  removed: false,        // set when v2 is being taken off this device: from then on nothing is written
  listeners: new Set(),
  // The app sets this: a function that says whether nothing is running, so
  // that a waiting release may start. Without it the answer is no.
  quiet: null,
  // What the app offers to do when the Diagnostics screen asks, by name: a
  // function each, which may carry a question to put first ("ask") and the
  // wish for a new start afterwards ("restart").
  offers: {},
  ready() { this._ready && this._ready(); },
  // The app says which theme is chosen in it: "light", "dark", or any other
  // word for the device's own.
  look(theme) {
    const chosen = wear(theme);
    if (this.removed) return;
    try {
      if (chosen) localStorage.setItem(LOOK, chosen); else localStorage.removeItem(LOOK);
    } catch { /* private mode */ }
  },
  report(key, json) {
    try { this.values[key] = JSON.parse(json); } catch { this.values[key] = String(json); }
    visit.values[key] = this.values[key];
    keepVisit();
    this.changed();
  },
  // The app calls this before it first writes what the user would miss. The
  // browser then keeps this site's storage even when the device runs short.
  async persist() {
    try {
      this.persisted = !!(navigator.storage && navigator.storage.persist && await navigator.storage.persist());
    } catch { this.persisted = false; }
    this.changed();
    return this.persisted;
  },
  // What the app's own Settings have the page do. The look for a newer build
  // answers with one word (see lookForUpdate) and is never thrown at the app.
  // Whether something is running that a new start would take along, the app
  // knows and asks itself before it asks for one.
  newer() { return checkForUpdate(true).catch(() => (this.update ? this.update.result : "unreachable")); },
  startNewer() { if (this.waiting) restart(); },
  openDiagnostics() { openPanel(); },
  openClassic() { location.href = "../?classic=1"; },
  // Whether the app opens v2 when it is started, and not the classic version
  // (js/launch.js reads it before anything is drawn).
  get opensFirst() { try { return localStorage.getItem(LAUNCH) === "1"; } catch { return false; } },
  set opensFirst(on) {
    if (this.removed) return;
    try {
      if (on) localStorage.setItem(LAUNCH, "1"); else localStorage.removeItem(LAUNCH);
    } catch { /* private mode */ }
    this.changed();
  },
  // What signs for the relays (sign.js). It comes from the store when it is
  // first asked for, and an app that uses no relays never asks.
  signing: () => import("./sign.1d2f1b0d8a1f5a59.js"),
  changed() { for (const fn of this.listeners) { try { fn(); } catch { /* a listener's problem */ } } },
};

addEventListener("error", e => shell.errors.push(String(e.message || e.error || "error")));
// Anything the page's content security policy stopped. In a healthy build this
// never fires; if a library tries to reach elsewhere, the report says so.
document.addEventListener("securitypolicyviolation", e =>
  shell.errors.push("blocked by the content security policy: " + e.violatedDirective + " " + (e.blockedURI || "inline")));
addEventListener("unhandledrejection", e => shell.errors.push(say(e.reason)));
// The list of what this visit has fetched is read below. Its default length is
// 250 entries, and the figures alone are 122.
try { performance.setResourceTimingBufferSize(1000); } catch { /* not offered */ }

// ————— a finger that left without a word —————
// A browser tells a page of a finger twice: as a pointer, which is what the
// app listens to, and as a touch, which comes with the list of every finger
// that is on the screen. The canvas the app draws on (Compose) holds a finger
// to be down until its pointer says that it lifted or was taken away, and
// names it along with every finger that comes after it. So a lift that a
// browser leaves out is a finger that stays down for good: every tap after
// it is a second finger, two fingers are nobody's in the app, and the app
// takes no touch any more until it is closed. Compose's own sources say of
// Safari on iOS 27 that it can leave a lift out.
//
// A browser's word is not taken where the thing itself can be asked, and its
// list of touches says how many fingers there are. When that list is empty,
// a finger whose pointer has not lifted has gone, and the page says so for
// the browser: in the browser's own word for it, a pointercancel, to the
// element that the finger came down on. A finger that is lost while another
// is down is found when that one lifts. One that went with no word at all is
// found when the next finger has come and gone, which is one touch that does
// nothing.
const fingers = new Map();                          // the pointer of every finger that is down, and what it came down on
let touching = 0;                                   // how many fingers the browser's own list held when it was last heard
addEventListener("pointerdown", e => { if (e.pointerType === "touch") fingers.set(e.pointerId, e.composedPath()[0] || e.target); }, true);
for (const type of ["pointerup", "pointercancel"]) addEventListener(type, e => { fingers.delete(e.pointerId); }, true);
for (const type of ["touchstart", "touchend", "touchcancel"]) {
  addEventListener(type, e => {
    touching = e.touches.length;
    if (touching || !fingers.size) return;
    // A pointer lifts before its touch ends. Every browser does it so and no
    // rule says that it must, so the page looks when both have had their turn.
    const down = [...fingers.keys()];
    setTimeout(() => {
      if (touching) return;
      let gone = 0;
      for (const id of down) {
        const where = fingers.get(id);
        if (!where) continue;
        fingers.delete(id);
        gone++;
        where.dispatchEvent(new PointerEvent("pointercancel", { pointerId: id, pointerType: "touch", bubbles: true, composed: true }));
      }
      if (gone) { shell.lostFingers += gone; shell.changed(); }
    }, 0);
  }, true);
}

// ————— how the visit before this one ended —————
// A phone that runs out of memory closes the page without a word, and whatever
// the page had measured goes with it. So every visit keeps a note while it
// lasts: when it began, which build it runs, whether it is in view, and what
// the app last reported. Leaving in the ordinary way takes the note back.
//
// A note left behind is not proof by itself: its page may still be open in
// another window. Each visit therefore also holds a lock, which the browser
// lets go when the page is gone, however it went. A note that says "in view"
// and whose lock nobody holds is a visit the system ended.
const VISITS = "exv2.diag.visits", ENDINGS = "exv2.diag.endings";
const visitId = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const visit = { at: new Date().toISOString(), inView: document.visibilityState === "visible", values: {} };
const stored = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch { return fallback; } };
// Set when the page is left. The browser still tells a page that it is hidden
// after that, and that must not put the note back.
let left = false;
function keepVisit() {
  if (shell.removed) return;                          // v2 is being taken off this device (diagnostics.js)
  try {
    const all = stored(VISITS, {});
    if (left) delete all[visitId]; else all[visitId] = visit;
    localStorage.setItem(VISITS, JSON.stringify(all));
  } catch { /* private mode */ }
}
(async function earlierVisits() {
  try {
    if (!navigator.locks) return;
    navigator.locks.request("exv2-visit-" + visitId, () => new Promise(() => {}));   // held for as long as this page lives
    const held = new Set((await navigator.locks.query()).held.map(l => l.name));
    const all = stored(VISITS, {}), endings = stored(ENDINGS, []);
    for (const [id, v] of Object.entries(all)) {
      if (id === visitId || held.has("exv2-visit-" + id)) continue;
      if (v && v.inView) {
        const ended = { at: v.at, noticed: visit.at, release: v.release || null, values: v.values || {} };
        endings.push(ended);
        if (!shell.lastVisit || ended.at > shell.lastVisit.at) shell.lastVisit = ended;
      }
      delete all[id];
    }
    localStorage.setItem(VISITS, JSON.stringify(all));
    if (shell.lastVisit) localStorage.setItem(ENDINGS, JSON.stringify(endings.slice(-5)));
    shell.changed();
  } catch { /* no locks or no storage here: nothing to say */ }
})();
keepVisit();
let away = 0;                                       // when the page last left the foreground
document.addEventListener("visibilitychange", () => {
  visit.inView = document.visibilityState === "visible";
  keepVisit();
  if (visit.inView) backInView(); else away = Date.now();
});
addEventListener("pagehide", () => { left = true; keepVisit(); });
// Kept whole by the browser and shown again, as "back" can do: the visit goes on.
addEventListener("pageshow", e => { if (e.persisted) { left = false; keepVisit(); } });

// ————— the classic app's launch switch —————
// The classic start page may have sent us here ("open v2 when the app starts").
// It leaves a note first, and takes its absence as proof that v2 came up. Clear
// it as the very first thing: the shell is running, so there is a way back.
try {
  localStorage.removeItem("exv2.pending");
  localStorage.removeItem("exv2.fails");
} catch { /* private mode */ }

// The window carries OS controls over the page in two cases (same test as the
// classic app): the Tauri window, and an installed iPad or Mac web app.
(function markWindowed() {
  const native = !!globalThis.__TAURI_INTERNALS__ || location.protocol === "tauri:";
  const installed = matchMedia("(display-mode: standalone)").matches
    || matchMedia("(display-mode: window-controls-overlay)").matches
    || navigator.standalone === true;
  const phone = /iPhone|iPod/.test(navigator.userAgent);
  const root = document.documentElement;
  root.classList.toggle("app-native", native);
  root.classList.toggle("app-windowed", !native && installed && !phone);
  if (native) $("bar").setAttribute("data-tauri-drag-region", "");
  shell.native = native;
  shell.installed = installed;
})();

// ————— splash —————
function status(text, detail = "") {
  $("status").textContent = text;
  $("detail").textContent = detail;
}
function progress(done, total) {
  if (shell.failed) return;                       // downloads still in flight must not write over the failure
  const bar = $("progress");
  bar.hidden = false;
  if (total > 0) {
    bar.classList.remove("busy");
    $("progressFill").style.width = Math.min(100, (100 * done) / total).toFixed(1) + "%";
  } else {
    bar.classList.add("busy");
    $("progressFill").style.width = "";
  }
}
function fail(title, detail) {
  mark("failed");
  shell.failed = { title, detail };
  // Whoever asked for v2 at every start gets the classic app back after one
  // failure. It can be switched on again from the Diagnostics screen.
  try {
    if (localStorage.getItem(LAUNCH) === "1") {
      localStorage.removeItem(LAUNCH);
      detail += " From now on the app opens the classic version.";
    }
  } catch { /* private mode */ }
  const splash = $("splash");
  splash.classList.remove("leaving");
  splash.classList.add("failed");
  splash.hidden = false;
  status(title, detail);
  $("progress").hidden = true;
  $("actions").hidden = false;
  shell.changed();
  // A build that cannot start here must not be the last word: fetch a newer
  // one if there is one, so that "Try again" starts it.
  if (shell.release) {
    checkForUpdate(true).then(result => {
      if (result === "waiting") $("detail").textContent = "A newer build has been downloaded. Try again to start it.";
    }).catch(() => {});
  }
}
$("retry").addEventListener("click", () => location.reload());   // nothing is running: the app never started

// ————— can this browser run it? —————
// Two modules of a few dozen bytes each, validated but never run: one uses
// garbage-collected structs, the other the exception instructions Kotlin 2.5
// emits. Sources are in probes/. If either fails, say so before downloading megabytes.
const PROBE_GC = [0,97,115,109,1,0,0,0,1,9,2,95,1,127,0,96,0,1,127,3,2,1,1,7,5,1,1,102,0,0,10,13,1,11,0,65,7,251,0,0,251,2,0,0,11];
const PROBE_EH = [0,97,115,109,1,0,0,0,1,8,2,96,0,0,96,0,1,127,3,2,1,1,13,3,1,0,0,7,5,1,1,102,0,0,10,13,1,11,0,6,127,8,0,7,0,65,7,11,11];

function missingFeatures() {
  const missing = [];
  const W = globalThis.WebAssembly;
  if (!W || typeof W.instantiateStreaming !== "function") return ["WebAssembly"];
  try {
    if (!W.validate(new Uint8Array(PROBE_GC))) missing.push("WebAssembly garbage collection");
    if (!W.validate(new Uint8Array(PROBE_EH))) missing.push("WebAssembly exceptions");
    // Validating says the format is understood. Compiling says the page is
    // allowed to: a content security policy can forbid it.
    new W.Module(new Uint8Array(PROBE_EH));
  } catch (e) {
    missing.push("permission to compile WebAssembly (" + (e && e.name) + ")");
  }
  const canvas = document.createElement("canvas");
  if (!canvas.getContext("webgl2")) missing.push("WebGL 2");
  if (!globalThis.caches || !globalThis.crypto || !crypto.subtle) missing.push("a secure context");
  return missing;
}

// ————— a cache that does not answer —————
// The three rules of sw.js, where the reason is told. No question to a cache
// waits longer than PATIENCE. A cache is asked through its own handle and
// never through caches.match(), which can take every cache of this address
// down. And a cache of v2 that stays silent is deleted and made anew (renew):
// the store and the note of the build only when the server has just answered,
// so that what they held can be fetched again (sound).
//
// An error from here carries the cache's name in "silent". For the Diagnostics
// screen, shell.silent lists the caches that do not answer now, shell.stuck
// says that none of this address does, and shell.renewed lists what had to be
// deleted in this visit, by this page or by the worker.
const PATIENCE = 4000;                                          // for one question
const SECOND_LOOK = 2000;                                       // for asking once more, and for the request to delete
const ALL = "every cache of this address";
const OURS = /^exv2-/;
// What a start from this device cannot do without. Closing the browser brings
// these back with everything in them, and deleting them does not.
const vital = name => name === STORE || name === META;
const PROBE = new URL("_probe", SCOPE).href;                    // an address that no cache holds
const silent = new Map();                                       // cache name → the question still open
const mending = new Map();                                      // cache name → what is being done about it, while that lasts
const stuck = new Set();                                        // questions to the browser as a whole that are still open
const renewed = new Set();                                      // caches of v2 deleted in this visit
function tellSilent() {
  const now = { silent: [...silent.keys()], stuck: stuck.size > 0, renewed: [...renewed] };
  if (["silent", "stuck", "renewed"].every(key => String(now[key]) === String(shell[key]))) return;
  Object.assign(shell, now);
  shell.changed();
}
const unanswered = name => Object.assign(new Error("the browser's cache did not answer (" + name + ")"), { silent: name });
// The end of a question, or nothing once the time is up.
const inTime = (question, ms) => new Promise(resolve => {
  const timer = setTimeout(() => resolve(null), ms);
  const end = key => value => { clearTimeout(timer); resolve({ [key]: value }); };
  question.then(end("value"), end("error"));
});
// A question to the browser as a whole that got no answer: from then on
// nothing is asked, until that answer comes.
function hold(open) {
  stuck.add(open);
  const free = () => { stuck.delete(open); tellSilent(); };
  open.then(free, free);
  tellSilent();
}
// One question, under a cache's name, or under ALL when it is about the
// caches as a whole: their names, whether one exists.
function within(name, question) {
  if (stuck.size || silent.has(name)) return Promise.reject(unanswered(name));
  return new Promise((resolve, reject) => {
    const open = question();
    const timer = setTimeout(() => {
      if (name === ALL) hold(open); else { silent.set(name, open); tellSilent(); if (!vital(name)) renew(name); }
      reject(unanswered(name));
    }, PATIENCE);
    // Any answer from a cache, an error too, says that it answers.
    const settle = pass => value => { clearTimeout(timer); if (silent.delete(name)) tellSilent(); pass(value); };
    open.then(settle(resolve), settle(reject));
  });
}
// One question to one cache, opened each time: the name may mean another
// cache by now, if this one was deleted in between.
const asked = (name, question) => within(name, async () => question(await caches.open(name)));
// The same of a cache that may not be there, and is not to be made by asking:
// the classic app's, and Chrome's copy of the WebAssembly files.
const askedIfThere = (name, question) => within(name, async () => ((await caches.has(name)) ? question(await caches.open(name)) : undefined));

// What is done about a cache that let a question go unanswered. It is asked
// once more, opened anew: it may only have been slow, and the worker or
// another window may have deleted it in the meantime, so that the name means
// a new cache by now. If that is not answered either and the cache is v2's,
// it is deleted. If not even that is answered, somebody at this address has
// put a question to all caches at once (rule 2 of sw.js): nothing here puts
// that right, and closing the browser does.
//
// For the store and the note of the build this is called from one place only
// (sound). Any other cache gets it as soon as it is found silent.
function renew(name) {
  if (!mending.has(name)) {
    const attempt = (async () => {
      const back = () => { silent.delete(name); tellSilent(); };
      const again = caches.has(name).then(is => is && caches.open(name).then(cache => cache.match(PROBE)));
      if (await inTime(again, SECOND_LOOK)) { back(); return "answers"; }
      if (!OURS.test(name)) return "left";                       // the classic app's cache is not ours to delete
      const asking = caches.delete(name);
      const gone = await inTime(asking, SECOND_LOOK);
      if (!gone) { hold(asking.then(back)); return "stuck"; }
      if (gone.value === true) renewed.add(name);               // false: the worker or another window was first, and says so itself
      back();
      return "renewed";
    })().catch(() => "failed");
    mending.set(name, attempt);
    attempt.then(() => mending.delete(name));
  }
  return mending.get(name);
}
// What the worker found ("mine", "state" and "release-changed" in sw.js). It
// waited for the store when this page was asked for, and what it waited for
// is not waited for a second time here: this page takes its word, until the
// worker says otherwise.
const WORKER_STUCK = {}, WORKER_SAID = {};
function noteWorker(answer) {
  if (!answer) return;
  const told = (Array.isArray(answer.silent) ? answer.silent : []).filter(name => typeof name === "string" && OURS.test(name));
  for (const name of told) {
    if (silent.has(name) || renewed.has(name)) continue;       // what this page has made anew, it knows better
    silent.set(name, WORKER_SAID);
    if (!vital(name)) renew(name);
  }
  for (const [name, open] of silent) {
    if (open === WORKER_SAID && !told.includes(name) && !mending.has(name)) silent.delete(name);
  }
  if (answer.stuck === true) stuck.add(WORKER_STUCK); else stuck.delete(WORKER_STUCK);
  // What it deleted since this page was asked for belongs to this visit.
  for (const r of Array.isArray(answer.renewed) ? answer.renewed : []) {
    if (r && OURS.test(r.cache) && r.at >= performance.timeOrigin) renewed.add(r.cache);
  }
  tellSilent();
}
// Whether v2's caches answer, each asked once, before megabytes are fetched
// for them. One that does not is deleted and made anew first, which takes a
// moment, and "waiting" is called so that the splash can say so. An error
// from here means that nothing can be stored in this visit.
//
// This is the one place where the store and the note of the build are
// deleted, and it is called only when the server has just said which build it
// has: what is deleted here can be fetched again now. With no server a silent
// cache is left alone, because closing the browser brings it back whole.
async function sound(waiting = () => {}) {
  const names = [META, STORE];
  if (await within(ALL, () => caches.has(CODE)).catch(e => { if (e && e.silent) throw e; return false; })) names.push(CODE);
  await Promise.all(names.map(async name => {
    try {
      await asked(name, cache => cache.match(PROBE));
    } catch (e) {
      if (!e || !e.silent) return;                              // an answer, if not a happy one
      if (stuck.size) throw e;
      if (!marks.renew) mark("renew");                          // when in this start the putting right began
      waiting();
      if ((await renew(name)) === "stuck") throw e;
    }
  }));
}

// ————— the store —————
async function readMeta(name) {
  const hit = await asked(META, meta => meta.match(metaKey(name)));
  return hit ? hit.json() : null;
}
async function writeMeta(name, release) {
  await asked(META, meta => meta.put(metaKey(name),
    new Response(JSON.stringify(release), { headers: { "content-type": "application/json" } })));
}

// Everything that an address hands out, never from the browser's own cache.
// `name` is what an error calls it. `opened` gets the answer before its body
// is read, and `came` the length of every piece of that body. A host that is
// asked with `patience` is given up once it has been silent for that many
// milliseconds, and one that sends more than `most` bytes at that point.
async function read(address, name, { patience = 0, most = Infinity, opened = () => {}, came = () => {} } = {}) {
  const stop = new AbortController();
  let timer = 0, silent = false;
  const listen = () => {
    clearTimeout(timer);
    if (patience) timer = setTimeout(() => { silent = true; stop.abort(); }, patience);
  };
  try {
    listen();
    const res = await fetch(address, { cache: "no-store", signal: stop.signal });
    if (!res.ok) throw new Error(name + ": HTTP " + res.status);
    opened(res);
    const chunks = [], reader = res.body.getReader();
    let got = 0;
    for (;;) {
      listen();
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      got += value.length;
      if (got > most) { stop.abort(); throw new Error(name + " is longer than it can be"); }
      came(value.length);
    }
    const bytes = new Uint8Array(got);
    let at = 0;
    for (const c of chunks) { bytes.set(c, at); at += c.length; }
    return bytes;
  } catch (e) {
    throw silent ? new Error(name + ": no answer for " + patience / 1000 + " seconds") : e;
  } finally { clearTimeout(timer); }
}

async function fetchRelease(patience = 0) {
  // Not from the browser's cache: GitHub Pages lets browsers keep everything
  // for ten minutes, and this is the one file that says what is current.
  const release = JSON.parse(new TextDecoder().decode(await read(new URL("release.json", SCOPE), "release.json", { patience })));
  if (release.format !== 1 || !release.files || !release.entry) throw new Error("release.json: unknown format");
  return release;
}

const hex = buf => Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, "0")).join("");

// Every file a release needs to start. Pictures come later, in the background.
const startFiles = r => Object.entries(r.files).map(([path, f]) => ({ ...f, path, url: new URL(path, SCOPE).href }));
// Pictures are listed in groups (figures, thumbnails), each with the folder it
// is served from. The small ones first: the grid shows those.
const pictureFiles = r => Object.entries(r)
  .filter(([, g]) => g && typeof g.base === "string" && g.files)
  .sort(([a], [b]) => (a === "thumbs" ? -1 : b === "thumbs" ? 1 : 0))
  .flatMap(([, g]) => Object.entries(g.files).map(([name, f]) => ({ ...f, path: g.base + name, url: new URL(g.base + name, SCOPE).href })));

// Chrome keeps compiled WebAssembly between starts only for a response that is
// the server's own, served again from the address it came from (measured in
// milestone 0, docs/rewrite/M0.md). So in Chrome the two WebAssembly files are
// kept a second time, as the server sent them, in a cache of their own. Other
// browsers gain nothing from that copy and do not get it.
const KEEPS_COMPILED = !!navigator.userAgentData && (navigator.userAgentData.brands || []).some(b => b.brand === "Chromium");

// Where files come from: this app's own address, and after it any other that
// this build knows, because a file is held to the hash that the list of its
// build has for it. Which others there are is in elsewhere.js. It is null here
// while there are none.
const HERE = { patience: 0, url: f => f.url };
const otherHosts = () => import("./elsewhere.eaec7d436c3b6e62.js").then(m => m.others(SCOPE.href, read)).catch(() => null);
const anywhere = async () => {
  const others = await otherHosts();
  return others ? [{ ...HERE, patience: others.patience }, ...others.places] : [HERE];
};

// Download what the store does not have yet, check each file against its hash,
// and keep it under that hash. Files already present are skipped, which is what
// makes an update small: the Skia runtime is two thirds of the download and
// rarely changes.
//
// Sizes are the files' real sizes. onProgress also gets the encoding the server
// used ("gzip", "br" or ""), so the caller can say how much crosses the network.
async function download(files, onProgress = () => {}, parallel = 4, from = [HERE]) {
  // One question at a time, each with its own time limit: a store that is
  // asked for a few hundred files is busy, not silent.
  const store = await asked(STORE, cache => cache);
  const todo = [];
  for (const f of files) {
    if (!(await within(STORE, () => store.match(storeKey(f.sha256))))) todo.push(f);
  }
  const total = todo.reduce((n, f) => n + f.size, 0);
  let done = 0, encoding = "", reused = 0, whole = 0;
  onProgress(0, total, encoding);
  const started = performance.now();
  const sha256 = async bytes => hex(await crypto.subtle.digest("SHA-256", bytes));
  const right = async (f, bytes) => bytes.length === f.size && (await sha256(bytes)) === f.sha256;
  // What this visit has fetched already: the start script itself on a first
  // visit, and pictures the app showed before this got to them. And the page,
  // under the address it was opened by, if it came over the network.
  const loaded = new Set(performance.getEntriesByType("resource").map(e => e.name));
  const opened = FROM_STORE ? null : location.href.split("#")[0];

  // Where the device may hold a copy under the same address: the classic app's
  // cache, which has the pictures, and Chrome's copy of the WebAssembly files.
  // Each is opened and asked by itself, and only for what it can hold.
  // caches.match() would ask them all in one go, other sites' caches too, and
  // that is the one question that must not be put at this address (sw.js,
  // rule 2).
  const elsewhere = !todo.length ? []
    : (await within(ALL, () => caches.keys()).catch(() => [])).filter(name => name === CODE || CLASSIC.test(name));
  const places = f => elsewhere.filter(name => (name === CODE ? f.path.endsWith(".wasm") : !f.url.startsWith(SCOPE.href)));

  // A copy the device already holds under the same address. It is used only if
  // its hash is right.
  async function alreadyHere(f) {
    for (const name of places(f)) {
      try {
        const hit = await askedIfThere(name, cache => cache.match(f.url));
        if (hit && hit.ok) {
          const bytes = new Uint8Array(await hit.arrayBuffer());
          if (await right(f, bytes)) return bytes;
        }
      } catch { /* no such copy there, or no answer */ }
    }
    try {
      // In the browser's own cache, whatever its age, and without asking the
      // server: "only-if-cached" answers from that cache or not at all.
      const address = f.path === "index.html" ? opened : loaded.has(f.url) ? f.url : null;
      if (!address) return null;
      const res = await fetch(address, { cache: "only-if-cached", mode: "same-origin" });
      if (!res.ok) return null;
      const bytes = new Uint8Array(await res.arrayBuffer());
      return (await right(f, bytes)) ? bytes : null;
    } catch { return null; }
  }

  async function fromNetwork(f, host) {
    // A name that carries its content is asked for as it is: it cannot mean an
    // older file anywhere between here and the server.
    //
    // Any other name (the page, a picture) gets "?sha=" added, which does two
    // things. v2's worker lets such a request through to the network instead of
    // answering with the running release's file of the same name. And the
    // address is new whenever the content is, so no cache on the way can answer
    // with the previous build's file.
    const url = host.url(f), start = f.sha256.slice(0, 16), named = url.includes(start);
    let keep = null;
    try {
      const bytes = await read(named ? url : url + "?sha=" + start, f.path, {
        patience: host.patience,
        most: f.size,
        opened: res => {
          encoding = res.headers.get("content-encoding") || encoding;
          // The response itself, for Chrome's compiled code. Only a response that
          // could be handed to the compiler as it is: the server's, with the right type.
          keep = named && KEEPS_COMPILED && f.path.endsWith(".wasm") && res.type === "basic"
            && /^application\/wasm\b/.test(res.headers.get("content-type") || "") ? res.clone() : null;
        },
        came: n => {
          done += n;
          onProgress(Math.min(done, total), total, encoding);
        },
      });
      if (!(await right(f, bytes))) throw new Error(f.path + " is not the file this release lists");
      return { bytes, keep };
    } catch (e) {
      if (keep) keep.body.cancel().catch(() => {});
      throw e;
    }
  }

  // From the first host that has it. One that did not is asked last for the
  // files after it.
  const hosts = [...from];
  async function fetched(f) {
    let why;
    for (const host of [...hosts]) {
      try {
        return await fromNetwork(f, host);
      } catch (e) {
        why = e;
        hosts.push(...hosts.splice(hosts.indexOf(host), 1));
      }
    }
    throw why;
  }

  async function one(f) {
    let bytes = await alreadyHere(f), keep = null;
    if (bytes) {
      reused++;
      done += f.size;
      onProgress(Math.min(done, total), total, encoding);
    } else {
      ({ bytes, keep } = await fetched(f));
    }
    await within(STORE, () => store.put(storeKey(f.sha256), new Response(bytes, {
      headers: { "content-type": typeOf(f.path), "content-length": String(bytes.length) },
    })));
    if (keep) {
      // Beside the checked copy, never instead of it: the worker serves this
      // one when it is there, and the other one always works.
      try { await asked(CODE, code => code.put(f.url, keep)); whole++; } catch { keep.body.cancel().catch(() => {}); }
    }
  }

  const queue = todo.slice();
  await Promise.all(Array.from({ length: Math.min(parallel, queue.length) }, async () => {
    while (queue.length) await one(queue.shift());
  }));
  return { files: todo.length, reused, whole, bytes: total, encoding, ms: Math.round(performance.now() - started) };
}

// ————— the worker —————
async function ownWorker(timeout = 4000) {
  if (!("serviceWorker" in navigator)) return null;
  if (ours()) return ours();
  if (!FROM_STORE && await HAD_WORKER) return null;
  return new Promise(resolve => {
    const done = () => { clearTimeout(timer); navigator.serviceWorker.removeEventListener("controllerchange", check); resolve(ours()); };
    const check = () => { if (ours()) done(); };
    const timer = setTimeout(done, timeout);
    navigator.serviceWorker.addEventListener("controllerchange", check);
  });
}

function ask(worker, message, timeout = 3000) {
  return new Promise(resolve => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(null), timeout);
    channel.port1.onmessage = e => { clearTimeout(timer); resolve(e.data); };
    worker.postMessage(message, [channel.port2]);
  });
}

async function tellWorker(message) {
  let worker = await ownWorker();
  if (!worker && "serviceWorker" in navigator) {
    // It does not answer for this page, but it is there and answers for the
    // next one: it has to hear what this page did to the store.
    const reg = await navigator.serviceWorker.getRegistration(SCOPE.href).catch(() => null);
    worker = reg && reg.scope === SCOPE.href ? reg.active : null;
  }
  return worker ? ask(worker, message) : null;
}

// Whether the files on this device are out of reach: the store, or the note
// of which build it holds, does not answer.
const unstored = () => shell.stuck || shell.silent.some(vital);
// Whether they were out of reach in this visit and have been deleted for it:
// until they are filled again there is nothing on this device to start from.
const emptied = () => shell.renewed.some(vital);

// The release this page was opened from: the one that lists this very start
// script. The worker usually knows, because it answered the page's own request
// from it. If it has been restarted since, or another window has started a
// newer release in the meantime, the store is asked instead.
const lists = r => !!(r && r.files && r.files[ME]);
async function myRelease() {
  const worker = ours();
  const answer = worker && await ask(worker, { type: "mine", boot: ME }, 1500);
  noteWorker(answer);
  if (answer && lists(answer.release)) return answer.release;
  for (const name of ["active", "previous"]) {
    const r = await readMeta(name).catch(() => null);
    if (lists(r)) return r;
  }
  return null;
}

// v2's own registration, as the browser hands it to this page (start asks for it).
let registering = null;
// Until v2's own worker is active, and no longer than the time given. This is
// not "navigator.serviceWorker.ready". That promise is answered by any worker
// whose scope holds this page, and the classic app's does: where the classic
// app is installed and the browser has not taken v2's registration in yet, it
// is answered at once, with the classic app's worker.
function ownWorkerActive(ms) {
  const active = Promise.resolve(registering).then(reg => !!reg && new Promise(resolve => {
    const look = () => {
      if (reg.active && reg.active.state === "activated") return resolve(true);
      const coming = reg.installing || reg.waiting || reg.active;
      if (!coming) return resolve(false);                       // it could not be installed
      coming.addEventListener("statechange", look, { once: true });
    };
    look();
  }), () => false);
  return Promise.race([active, sleep(ms).then(() => false)]);
}

// This page and the files it is about to start do not belong together: the
// page came from one build, by way of some cache, and the store or the server
// holds another. Nothing is running yet, so open the app again, once, by an
// address no cache has seen. By then the worker answers: if the store holds a
// build, it is that build's page that opens.
async function startOver(why) {
  let tried = 0;
  try { tried = Number(sessionStorage.getItem("exv2.again")) || 0; sessionStorage.setItem("exv2.again", String(tried + 1)); } catch { tried = 1; }
  if (tried >= 1) {
    fail("v2 could not start", why + " The classic version still works.");
    return;
  }
  await ownWorkerActive(3000);
  location.replace(new URL("?again=" + Date.now(), SCOPE).href);
}

// ————— start —————
async function start() {
  mark("boot");
  const missing = missingFeatures();
  shell.missing = missing;
  if (missing.length) {
    fail("This browser cannot run v2", "It is missing " + missing.join(", ") + ". The classic version works here.");
    return;
  }

  if ("serviceWorker" in navigator) {
    // updateViaCache "none": the worker file is always checked against the server.
    registering = navigator.serviceWorker.register(WORKER, { scope: SCOPE.pathname, updateViaCache: "none" });
    registering.catch(e => shell.errors.push("worker: " + e.message));
  }

  // A page that the worker opened from the store runs the release it was
  // opened from. Any other page came over the network, and then the server
  // says which release it belongs to: a first visit, a reload that went past
  // the worker, or a device whose store was left behind.
  let release = FROM_STORE ? await myRelease() : null;
  // A build whose files the store does not hand over can only come from the
  // server, and the server has the files of one build: its newest. So while
  // the store is silent it is the server that says which build this page runs.
  if (release && unstored()) release = null;
  if (!release) {
    // Fetch what the server has and the store lacks, with a bar that means it.
    status("Getting the app", "One download, then it starts from this device.");
    progress(0, 0);
    mark("installStart");
    release = await fetchRelease();
    if (!lists(release)) {
      await startOver("The page that opened is not the one of the build on the server.");
      return;
    }
    const sizes = (release.totals && release.totals.start) || {};
    try {
      // The server has answered. A cache of v2 that does not is deleted and
      // made anew now (sw.js tells how a cache comes to that), and the files
      // it held are fetched like any others.
      await sound(() => status("Getting the app again", "The browser stopped answering for the files kept on this device. They are fetched once more."));
      const serving = await readMeta("active").catch(e => { if (e && e.silent) throw e; return null; });
      if (serving && release.seq < serving.seq) {
        // Never backwards, here as everywhere: the server is behind this device.
        await startOver("The build on the server is older than the one on this device.");
        return;
      }
      const result = await download(startFiles(release), (done, total, encoding) => {
        progress(done, total);
        // The bar counts the files' real bytes. The text says what crosses the
        // network, which is less when the server compresses.
        const packed = encoding === "br" ? sizes.br : encoding === "gzip" ? sizes.gzip : 0;
        const ratio = packed && sizes.size ? packed / sizes.size : 1;
        if (total && !shell.failed) $("detail").textContent = mb(done * ratio) + " of " + mb(total * ratio) + " MB";
      });
      if (serving && serving.id !== release.id) await writeMeta("previous", serving);
      if (!serving || serving.id !== release.id) await writeMeta("active", release);
      // The worker hears of the install, and says what it had to delete itself.
      noteWorker(await tellWorker({ type: "release-changed" }));
      // Not known to be a first install where the note of the build went with a cache that was deleted.
      shell.install = { first: !serving && !shell.renewed.includes(META), ...result };
    } catch (e) {
      if (!e || !e.silent) throw e;
      // The browser answers for no cache of this address, and will not delete
      // one either. The build is on the server all the same, and the server
      // has just said which one: it runs from there, in this visit. Nothing
      // is stored and nothing is noted.
      shell.install = { first: false, files: 0, reused: 0, whole: 0, bytes: 0, encoding: "", ms: 0, stored: false };
    }
    mark("installEnd");
  }
  try { sessionStorage.removeItem("exv2.again"); } catch { /* private mode */ }
  shell.release = release;
  visit.release = release.id;
  keepVisit();
  shell.controlled = !!ours();
  const names = group => Object.keys((release[group] && release[group].files) || {});
  shell.figures = names("figures");
  shell.figureBase = (release.figures && release.figures.base) || "../img/gen/";
  shell.thumbs = names("thumbs");
  shell.thumbBase = (release.thumbs && release.thumbs.base) || "../img/thumb/";
  shell.fonts = Object.fromEntries(Object.entries(release.fonts || {}).map(([w, p]) => [w, new URL(p, SCOPE).href]));
  $("barTitle").textContent = "v2 preview · " + release.version;

  status("Starting");
  progress(0, 0);
  await snapshotBefore(release);
  mark("import");
  const drawn = new Promise(resolve => { shell._ready = resolve; });
  // Kotlin's own loader: it fetches the two .wasm files, compiles them as they
  // arrive, and runs main(). Inside the installed app those requests are
  // answered from the store.
  await import(new URL(release.entry, SCOPE).href);
  mark("imported");
  const started = await Promise.race([drawn.then(() => true), sleep(30000).then(() => false)]);
  if (!started) {
    fail("v2 did not start", "The app loaded but drew nothing for 30 seconds. The classic version still works.");
    return;
  }
  mark("ready");
  const splash = $("splash");
  splash.classList.add("leaving");
  setTimeout(() => { splash.hidden = true; }, 220);
  shell.changed();
  afterStart(release);
}

// The first time a build starts on this device, and before any of its code
// runs, the stored data is copied to a place outside localStorage (see
// snapshot.js). A build with a mistake in it then cannot have damaged the only
// copy. Failing to make the copy does not stop the app: that would be a new way
// of locking someone out, and the Diagnostics screen says that it failed.
async function snapshotBefore(release) {
  try {
    const last = stored("exv2.snapshot", null);
    if (last && last.release === release.id) return;
    mark("snapshot");
    const { take } = await import("./snapshot.9607b793b19295e7.js");
    shell.snapshot = await take(release);
    localStorage.setItem("exv2.snapshot", JSON.stringify({ release: release.id, at: new Date().toISOString() }));
  } catch (e) {
    shell.snapshot = { error: say(e) };
    shell.errors.push("snapshot: " + say(e));
  }
}

// Nothing below is on the way to the first frame.
const tools = { download, pictureFiles, fetchRelease, readMeta, tellWorker, checkForUpdate, restart, isQuiet, within, asked, askedIfThere, noteWorker, inTime,
  ALL, PATIENCE };
const panel = () => import("./diagnostics.703746d715c3d5a7.js");

async function afterStart(release) {
  panel().then(m => m.attach(shell, tools)).catch(e => shell.errors.push("diagnostics: " + e.message));
  await sleep(600);
  try {
    // A file this build starts from that has gone missing from the store is
    // fetched again now, while there is a network: the next start may have
    // none. On every other start this finds everything and fetches nothing.
    const again = await download(startFiles(release), () => {}, 3, await anywhere());
    if (again.files) { shell.repaired = again.files; shell.changed(); }
  } catch { /* nobody has this build any more: the look for a newer one, below, is what helps */ }
  try {
    // The pictures, so that the next start needs no network at all.
    const got = await download(pictureFiles(release), () => {}, 3, await anywhere());
    shell.figuresStored = { ...got, at: Math.round(performance.now()) };
    shell.changed();
  } catch (e) {
    // A store that does not answer is said on the Diagnostics screen, in words of its own.
    if (!e || !e.silent) shell.errors.push("pictures: " + say(e));
  }
  checkForUpdate().catch(() => {});
}

// Whether every file a release needs to start is in the store. The worker asks
// the same before it lets a waiting release take over (sw.js, promote).
async function whole(release) {
  const store = await asked(STORE, cache => cache);
  for (const f of Object.values(release.files)) {
    if (!(await within(STORE, () => store.match(storeKey(f.sha256))))) return false;
  }
  return true;
}

// A newer release is downloaded whole, beside the running one, and left
// waiting. The worker switches to it when the app is next opened. A download
// that fails leaves nothing behind that anything refers to: the files that did
// arrive stay in the store, and the next attempt fetches only the rest.
//
// The app's own address is asked first, and what it has needs no signature:
// it hands out the worker as well, which the browser takes from there by
// itself. When it does not answer, the other addresses that this build knows
// are asked, and what they have needs one (elsewhere.js). So are they when
// somebody has asked for a newer build (`everywhere`) and the app's own
// address has none: it may be one that nobody looks after any more.
let checking = null;
function checkForUpdate(everywhere = false) {
  if (!checking) {
    const look = checking = { everywhere };
    look.end = lookForUpdate(look).finally(() => { checking = null; });
  }
  checking.everywhere ||= everywhere;               // also of a look that is under way
  return checking.end;
}
async function lookForUpdate(look) {
  const running = shell.release;
  if (!running) return "none";
  if (navigator.onLine === false) return "offline";
  const update = { at: Date.now(), result: "", error: null };
  const done = result => { update.result = result; shell.update = update; shell.coming = null; shell.changed(); return result; };
  const others = await otherHosts();
  let latest = null, from = await anywhere(), lost = null;
  try {
    latest = await fetchRelease(others ? others.patience : 0);
  } catch (e) { lost = e; }
  // Another window may have fetched one already. Its note counts only if the
  // release can start: the worker starts none that has a file missing.
  const noted = await readMeta("next").catch(() => null);
  const next = noted && noted.seq > running.seq && await whole(noted).catch(() => false) ? noted : null;
  if (next) shell.waiting = next;
  $("updateDot").hidden = !shell.waiting;
  // Never backwards: not behind the running release, and not behind one that
  // is already waiting.
  const newest = Math.max(running.seq, next ? next.seq : 0);
  if (others && (lost || (look.everywhere && !(latest.seq > newest)))) {
    const found = await others.newest(running.name, newest);
    update.elsewhere = found.said;
    if (found.release) {
      ({ release: latest, from } = found);
      update.from = from[0].at;
      lost = null;
    }
  }
  if (lost) {
    // Not an error of the app: no connection, or the site is mid-deploy.
    update.error = say(lost);
    done("unreachable");
    throw lost;
  }
  if (latest.id === running.id) return done("current");
  if (latest.seq < newest) return done("older");
  shell.coming = latest;
  shell.changed();
  try {
    // Also when this very release is noted as waiting: its pictures may still
    // be missing, and a pass over a store that has everything fetches nothing.
    //
    // Until a pass finds nothing missing: another window that starts a release
    // in the meantime clears out files nothing refers to yet.
    for (let pass = 0; ; pass++) {
      const got = await download([...startFiles(latest), ...pictureFiles(latest)], () => {}, 3, from);   // skips what the store has
      if (!got.files) break;
      if (pass === 3) throw new Error("files keep disappearing from the store");
    }
    // Another window may have fetched the same release, or already started it.
    const [active, waiting] = await Promise.all([readMeta("active"), readMeta("next")]);
    if (!(active && active.id === latest.id) && !(waiting && waiting.id === latest.id)) await writeMeta("next", latest);
  } catch (e) {
    update.error = say(e);
    done("failed");
    throw e;
  }
  shell.waiting = latest;
  $("updateDot").hidden = false;
  return done("waiting");
}

// ————— starting a waiting release —————
// Only when nothing is running. The app is the one that knows, so the app says
// (shell.quiet). An app that says nothing is never interrupted.
function isQuiet() {
  try { return typeof shell.quiet === "function" && shell.quiet() === true; } catch { return false; }
}
function restart() {
  location.reload();                               // the worker answers with the waiting release
}
// Back in the foreground after at least half a minute away: a natural break.
const AWAY = 30000;
function backInView() {
  if (!shell.waiting || !away || Date.now() - away < AWAY) return;
  if (shell.failed || isQuiet()) restart();
}

const openPanel = () => panel().then(m => m.open(shell, tools)).catch(e => shell.errors.push("diagnostics: " + e.message));
$("openPanel").addEventListener("click", openPanel);
$("failDetails").addEventListener("click", openPanel);

// The Diagnostics screen lies over the app, and what is under it takes no
// tap. It takes no key of a keyboard either. The app listens for keys on the
// whole window (its keypad for a weight, Escape for a figure that is shown
// full screen), and a key that is pressed while the app is covered is not
// meant for what it shows. A key that is pressed on something of the screen
// is that thing's, and goes no further than the screen. Any other goes no
// further than the window, where this stands before anything of the app's.
// What a key does by itself is the browser's and stays: a button is pressed
// by it, the screen scrolls by it, a shortcut is a shortcut. Both ask whether
// the screen is open: the button that closed it can keep the keyboard.
window.addEventListener("keydown", e => {
  if (!$("panel").hidden && !$("panel").contains(e.target)) e.stopImmediatePropagation();
}, true);
$("panel").addEventListener("keydown", e => { if (!$("panel").hidden) e.stopPropagation(); });

start().catch(async e => {
  shell.errors.push(say(e));
  const offline = navigator.onLine === false;
  // What is being done about a silent cache decides what there is to say.
  await Promise.all([...mending.values()]);
  if (unstored()) {
    // Not a first visit: what is stored here cannot be reached, and the network could not make up for it.
    fail("v2 could not start", "The browser does not answer for the files kept on this device, and they could not be fetched instead ("
      + say(e) + "). Closing the browser completely and opening it again puts that right. The classic version still works.");
    return;
  }
  if (emptied()) {
    // Not a first visit either: the files were here, and the browser no longer answered for them.
    fail("v2 needs a connection this once", "The browser stopped answering for the files kept on this device, so they were deleted, and they could not be fetched again ("
      + say(e) + "). Open v2 once with a connection. The classic version still works.");
    return;
  }
  fail(offline ? "v2 needs a connection the first time" : "v2 could not start",
    (offline ? "Nothing is stored on this device yet. " : say(e) + ". ") + "The classic version still works.");
});
