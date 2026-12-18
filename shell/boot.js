// The shell: everything that has to work before WebAssembly loads, and when it
// cannot load at all. It paints first (index.html), checks the browser, puts
// the app's files into a local store with a progress bar the first time, starts
// the app, and afterwards looks for a newer release in the background.
//
// What it never does: reload the page, or swap files under a page that is
// running. A newer release is downloaded beside the current one and takes over
// the next time the app is opened (see sw.js).

const SCOPE = new URL("./", location.href);                     // …/exercises/v2/
const STORE = "exv2-store";
const META = "exv2-meta";
const storeKey = sha => new URL("_store/" + sha, SCOPE).href;
const metaKey = name => new URL("_meta/" + name + ".json", SCOPE).href;
const WORKER = new URL("sw.js", SCOPE).href;

const TYPES = {
  html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8",
  json: "application/json; charset=utf-8", wasm: "application/wasm", webp: "image/webp", png: "image/png",
  svg: "image/svg+xml", otf: "font/otf", ttf: "font/ttf", txt: "text/plain; charset=utf-8",
};
const typeOf = path => TYPES[path.slice(path.lastIndexOf(".") + 1)] || "application/octet-stream";

const $ = id => document.getElementById(id);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const mb = n => (n / 1e6).toFixed(1);                           // megabytes of a million bytes, as browsers show them

// ————— one object shared with the app and with the measurements panel —————
// Times are milliseconds since the navigation started (performance.now()).
const marks = {};
const mark = name => { marks[name] = Math.round(performance.now()); };

const shell = globalThis.__exv2 = {
  marks,
  values: {},            // what the app reported about itself
  release: null,         // the release this page is running
  waiting: null,         // a newer one, downloaded, for the next launch
  install: null,         // { first, files, bytes, ms } for the download this launch did, if any
  figures: [], figureBase: "../img/gen/", fonts: {},
  controlled: false,     // whether v2's own worker answers this page's requests
  lastVisit: null,       // the visit before this one, if the system ended it while it was in view
  errors: [],
  listeners: new Set(),
  ready() { this._ready && this._ready(); },
  report(key, json) {
    try { this.values[key] = JSON.parse(json); } catch { this.values[key] = String(json); }
    visit.values[key] = this.values[key];
    keepVisit();
    this.changed();
  },
  changed() { for (const fn of this.listeners) { try { fn(); } catch { /* a listener's problem */ } } },
};

addEventListener("error", e => shell.errors.push(String(e.message || e.error || "error")));
// Anything the page's content security policy stopped. In a healthy build this
// never fires; if a library tries to reach elsewhere, the report says so.
document.addEventListener("securitypolicyviolation", e =>
  shell.errors.push("blocked by the content security policy: " + e.violatedDirective + " " + (e.blockedURI || "inline")));
addEventListener("unhandledrejection", e => shell.errors.push(String((e.reason && e.reason.message) || e.reason)));

// ————— how the visit before this one ended —————
// A phone that runs out of memory closes the page without a word, and whatever
// the page had measured goes with it. So every visit keeps a note while it
// lasts: when it began, whether it is in view, and what the app last reported.
// Leaving in the ordinary way takes the note back.
//
// A note left behind is not proof by itself: its page may still be open in
// another window. Each visit therefore also holds a lock, which the browser
// lets go when the page is gone, however it went. A note that says "in view"
// and whose lock nobody holds is a visit the system ended.
const VISITS = "exv2.diag.visits", ENDINGS = "exv2.diag.endings";
const visitId = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const visit = { at: new Date().toISOString(), inView: document.visibilityState === "visible", values: {} };
const stored = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch { return fallback; } };
function keepVisit(gone = false) {
  try {
    const all = stored(VISITS, {});
    if (gone) delete all[visitId]; else all[visitId] = visit;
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
        const ended = { at: v.at, noticed: visit.at, values: v.values || {} };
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
document.addEventListener("visibilitychange", () => { visit.inView = document.visibilityState === "visible"; keepVisit(); });
addEventListener("pagehide", () => keepVisit(true));
addEventListener("pageshow", e => { if (e.persisted) keepVisit(); });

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
  // failure. It can be switched on again from the measurements panel.
  try {
    if (localStorage.getItem("exv2.launch") === "1") {
      localStorage.removeItem("exv2.launch");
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
    checkForUpdate().then(result => {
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

// ————— the store —————
async function readMeta(name) {
  const hit = await (await caches.open(META)).match(metaKey(name));
  return hit ? hit.json() : null;
}
async function writeMeta(name, release) {
  await (await caches.open(META)).put(metaKey(name),
    new Response(JSON.stringify(release), { headers: { "content-type": "application/json" } }));
}

async function fetchRelease() {
  // no-store: GitHub Pages lets browsers keep everything for ten minutes, and
  // this is the one file that says what is current.
  const res = await fetch(new URL("release.json", SCOPE), { cache: "no-store" });
  if (!res.ok) throw new Error("release.json: HTTP " + res.status);
  const release = await res.json();
  if (release.format !== 1 || !release.files || !release.entry) throw new Error("release.json: unknown format");
  return release;
}

const hex = buf => Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, "0")).join("");

// Every file a release needs to start. Figures come later, in the background.
const startFiles = r => Object.entries(r.files).map(([path, f]) => ({ ...f, path, url: new URL(path, SCOPE).href }));
const figureFiles = r => Object.entries((r.figures && r.figures.files) || {})
  .map(([name, f]) => ({ ...f, path: name, url: new URL(r.figures.base + name, SCOPE).href }));

// Download what the store does not have yet, check each file against its hash,
// and keep it under that hash. Files already present are skipped, which is what
// makes an update small: the Skia runtime is two thirds of the download and
// rarely changes.
//
// Sizes are the files' real sizes. onProgress also gets the encoding the server
// used ("gzip", "br" or ""), so the caller can say how much crosses the network.
async function download(files, onProgress = () => {}, parallel = 4) {
  const store = await caches.open(STORE);
  const todo = [];
  for (const f of files) {
    if (!(await store.match(storeKey(f.sha256)))) todo.push(f);
  }
  const total = todo.reduce((n, f) => n + f.size, 0);
  let done = 0, encoding = "", reused = 0;
  onProgress(0, total, encoding);
  const started = performance.now();
  const sha256 = async bytes => hex(await crypto.subtle.digest("SHA-256", bytes));

  // A copy the device already holds under the same address, in practice the
  // classic app's cache of the figures. It is used only if its hash is right.
  async function alreadyHere(f) {
    try {
      const hit = await caches.match(f.url);
      if (!hit || !hit.ok) return null;
      const bytes = new Uint8Array(await hit.arrayBuffer());
      return (await sha256(bytes)) === f.sha256 ? bytes : null;
    } catch { return null; }
  }

  async function fromNetwork(f) {
    // "?sha=" does two things. v2's worker lets such a request through to the
    // network instead of answering with the running release's file of the same
    // name. And the address is new whenever the content is, so no cache between
    // here and the server can answer with the previous build's file.
    const res = await fetch(f.url + "?sha=" + f.sha256.slice(0, 16), { cache: "no-store" });
    if (!res.ok) throw new Error(f.path + ": HTTP " + res.status);
    encoding = res.headers.get("content-encoding") || encoding;
    const chunks = [];
    let got = 0;
    const reader = res.body.getReader();
    for (;;) {
      const { done: end, value } = await reader.read();
      if (end) break;
      chunks.push(value);
      got += value.length;
      done += value.length;
      onProgress(Math.min(done, total), total, encoding);
    }
    const bytes = new Uint8Array(got);
    let at = 0;
    for (const c of chunks) { bytes.set(c, at); at += c.length; }
    if ((await sha256(bytes)) !== f.sha256) throw new Error(f.path + " is not the file this release lists");
    return bytes;
  }

  async function one(f) {
    let bytes = await alreadyHere(f);
    if (bytes) {
      reused++;
      done += f.size;
      onProgress(Math.min(done, total), total, encoding);
    } else {
      bytes = await fromNetwork(f);
    }
    await store.put(storeKey(f.sha256), new Response(bytes, {
      headers: { "content-type": typeOf(f.path), "content-length": String(bytes.length) },
    }));
  }

  const queue = todo.slice();
  await Promise.all(Array.from({ length: Math.min(parallel, queue.length) }, async () => {
    while (queue.length) await one(queue.shift());
  }));
  return { files: todo.length, reused, bytes: total, encoding, ms: Math.round(performance.now() - started) };
}

// ————— the worker —————
// On a first visit this page may still be answered by the classic app's worker,
// whose scope contains ours. Only v2's own worker counts.
const ours = () => {
  const c = navigator.serviceWorker && navigator.serviceWorker.controller;
  return c && c.scriptURL === WORKER ? c : null;
};

async function ownWorker(timeout = 4000) {
  if (!("serviceWorker" in navigator)) return null;
  if (ours()) return ours();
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
  const worker = await ownWorker();
  return worker ? ask(worker, message) : null;
}

// The release this page was opened from. The worker knows: it answered the
// page's own request from it. Asking the store instead could name a release
// that another window has started since.
async function myRelease() {
  const worker = ours();
  const answer = worker && await ask(worker, { type: "mine" }, 1500);
  return (answer && answer.release) || readMeta("active").catch(() => null);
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
    navigator.serviceWorker.register(WORKER, { scope: SCOPE.pathname, updateViaCache: "none" })
      .catch(e => shell.errors.push("worker: " + e.message));
  }

  let release = await myRelease();
  if (!release) {
    // First visit on this device: fetch everything, with a bar that means it.
    status("Getting the app", "One download, then it starts from this device.");
    progress(0, 0);
    mark("installStart");
    release = await fetchRelease();
    const sizes = (release.totals && release.totals.start) || {};
    const result = await download(startFiles(release), (done, total, encoding) => {
      progress(done, total);
      // The bar counts the files' real bytes. The text says what crosses the
      // network, which is less when the server compresses.
      const packed = encoding === "br" ? sizes.br : encoding === "gzip" ? sizes.gzip : 0;
      const ratio = packed && sizes.size ? packed / sizes.size : 1;
      if (total && !shell.failed) $("detail").textContent = mb(done * ratio) + " of " + mb(total * ratio) + " MB";
    });
    await writeMeta("active", release);
    await tellWorker({ type: "release-changed" });
    shell.install = { first: true, ...result };
    mark("installEnd");
  }
  shell.release = release;
  shell.controlled = !!ours();
  shell.figures = Object.keys((release.figures && release.figures.files) || {});
  shell.figureBase = (release.figures && release.figures.base) || "../img/gen/";
  shell.fonts = Object.fromEntries(Object.entries(release.fonts || {}).map(([w, p]) => [w, new URL(p, SCOPE).href]));
  $("barTitle").textContent = "v2 preview · " + release.version;

  status("Starting");
  progress(0, 0);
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

// Nothing below is on the way to the first frame.
const tools = { download, figureFiles, fetchRelease, readMeta, tellWorker, checkForUpdate };
const panel = () => import("./measure.js");

async function afterStart(release) {
  panel().then(m => m.attach(shell, tools)).catch(e => shell.errors.push("measure: " + e.message));
  await sleep(600);
  try {
    // The figures, so that the next start needs no network at all.
    const got = await download(figureFiles(release), () => {}, 3);
    shell.figuresStored = { ...got, at: Math.round(performance.now()) };
    shell.changed();
  } catch (e) { shell.errors.push("figures: " + e.message); }
  checkForUpdate().catch(() => {});
}

// A newer release is downloaded whole, beside the running one, and left
// waiting. The worker switches to it when the app is next opened.
async function checkForUpdate() {
  const running = shell.release;
  if (!running) return "none";
  if (navigator.onLine === false) return "offline";
  let latest;
  try {
    latest = await fetchRelease();
  } catch (e) {
    // Not an error of the app: no connection, or the site is mid-deploy.
    shell.checkFailed = String(e && e.message || e);
    shell.changed();
    throw e;
  }
  shell.checkFailed = null;
  shell.checked = Date.now();
  if (latest.id === running.id) { shell.changed(); return "current"; }
  if (latest.seq < running.seq) { shell.changed(); return "older"; }   // never backwards
  await download([...startFiles(latest), ...figureFiles(latest)], () => {}, 3);   // skips what the store has
  // Another window may have fetched the same release, or already started it.
  const [active, next] = await Promise.all([readMeta("active"), readMeta("next")]);
  if (!(active && active.id === latest.id) && !(next && next.id === latest.id)) await writeMeta("next", latest);
  shell.waiting = latest;
  $("updateDot").hidden = false;
  shell.changed();
  return "waiting";
}

const openPanel = () => panel().then(m => m.open(shell, tools)).catch(e => shell.errors.push("measure: " + e.message));
$("openPanel").addEventListener("click", openPanel);
$("failDetails").addEventListener("click", openPanel);

start().catch(e => {
  shell.errors.push(String(e && e.message || e));
  const offline = navigator.onLine === false;
  fail(offline ? "v2 needs a connection the first time" : "v2 could not start",
    (offline ? "Nothing is stored on this device yet. " : String(e && e.message || e) + ". ") + "The classic version still works.");
});
