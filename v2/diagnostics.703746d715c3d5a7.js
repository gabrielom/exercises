// The Diagnostics screen: what this build is, what it keeps on the device, how
// it started, and how the device does at the checks of the roadmap's gate
// (section 06). It is the shell's own HTML and not part of the app, because it
// has to open when the app cannot start.
//
// It shows what it gathers and copies it as one block of JSON. Nothing is sent
// anywhere: the report leaves the device only when its owner pastes it
// somewhere.
//
// It reads the stored data, the classic app's and v2's own copy of it, for one
// purpose, its size, and writes nothing under the keys of either.

const SCOPE = new URL("./", location.href);
const $ = id => document.getElementById(id);
const round = n => Math.round(n);
// Sizes in thousands and millions of bytes, as browsers and stores show them.
const kb = n => (n / 1000).toFixed(n < 10000 ? 1 : 0) + " kB";
const mb = n => (n / 1e6).toFixed(2) + " MB";
const size = n => (n >= 1e9 ? (n / 1e9).toFixed(1) + " GB" : n >= 1e6 ? mb(n) : kb(n));
const count = (n, one, many = one + "s") => n + " " + (n === 1 ? one : many);
const clock = t => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const day = t => new Date(t).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const say = e => String((e && e.message) || e);

let shell = null;
let tools = null;
const local = {            // filled in as the probes run
  tailCall: null, compile: null, logic: null, headers: null, storage: null, device: null, features: null,
  kept: null,              // what v2 keeps on this device: files, compiled code, copies of the data
  frames: null,            // the page's own count of frames during the last scroll test
  notRemoved: "",          // why "Remove v2" removed nothing, if it did not
  asking: null,            // the name of what the app offers and this screen is asking about before it is done
  feel: null,              // what a finger felt of the three things to tap on an iPhone ("a tap that can be felt")
};
// What the app keeps of the data is its own, under these keys (Preview in core/).
const DATA = "exv2.data.";

const ls = {
  get(k, fallback = null) { try { const v = localStorage.getItem(k); return v === null ? fallback : JSON.parse(v); } catch { return fallback; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode, or full */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* private mode */ } },
};

// ————— called by boot.js once the app has drawn —————
export function attach(theShell, theTools) {
  shell = theShell;
  tools = theTools;
  recordLaunch();
  inView.begin();
  shell.listeners.add(() => {
    watchFrames();
    keepMeasured();
    keepCountdowns();
    keepSilent();
    keepLostFingers();
    backFromAside();
    if (!$("panel").hidden) render();
  });
  keepSilent();
  // Back in the foreground after a while: look for a newer release, quietly.
  let last = Date.now();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || Date.now() - last < 10 * 60 * 1000) return;
    last = Date.now();
    tools.checkForUpdate().catch(() => {});
  });
}

// Also reachable when the app never started ("Details" on the failure screen),
// so nothing below may assume a release or a first frame.
export function open(theShell, theTools) {
  shell = shell || theShell;
  tools = tools || theTools;
  $("panel").hidden = false;
  render();
  // The slow probes run once, the first time the screen is opened.
  if (!local.device) describeDevice().then(render);
  local.storage = storedData();
  if (!local.tailCall) { local.tailCall = { running: true }; setTimeout(() => { local.tailCall = tailCallProbe(); render(); }, 50); }
  // The host is asked again each time the screen is opened, until it has answered.
  if (!local.headers || !(local.headers.running || answered(local.headers))) {
    local.headers = { running: true };
    serverHeaders().then(h => {
      local.headers = h;
      if (answered(h)) keep({ serverHeaders: { at: new Date().toISOString(), answers: h } });
      render();
    });
  }
  whatIsKept().then(render);
  // The worker asks the caches on its own account. It may know of a silent
  // one that this page has not asked yet, say that one answers again, or have
  // deleted one since the start. Where its word changes which caches can be
  // asked, what is kept is counted again.
  tools.tellWorker({ type: "state" }).then(state => {
    const before = String(shell.silent);
    tools.noteWorker(state);
    if (String(shell.silent) !== before) return whatIsKept().then(render);
  }).catch(() => {});
  render();
}

// How this launch got its files: all from the device ("repeat"), a first
// download ("first install"), a page that came over the network although the
// device had a build already, or had one until its cache had to be deleted
// ("from the server"), or all over the network with nothing stored, because
// the browser does not answer for the caches ("from the network").
const unstored = () => (shell.install && shell.install.stored === false) || shell.stuck
  || shell.silent.some(name => name === "exv2-store" || name === "exv2-meta");
const launchKind = () => (unstored() ? "from the network" : !shell.install ? "repeat" : shell.install.first ? "first install" : "from the server");

// ————— this launch, kept with the ones before it —————
// Repeat launches are where compiled-code caching shows: the same files, from
// the same store, compiled again or not. A launch with no network, from the
// installed app, is the gate's first check.
function recordLaunch() {
  const m = shell.marks;
  const launch = {
    at: new Date().toISOString(),
    release: shell.release && shell.release.id,
    kind: launchKind(),
    fromWorker: shell.controlled,
    online: navigator.onLine !== false,
    installed: !!(shell.installed || shell.native),
    bootMs: m.boot,
    installMs: shell.install ? m.installEnd - m.installStart : 0,
    snapshotMs: m.snapshot ? m.import - m.snapshot : 0,   // only the first start of a build makes a copy of the data
    importMs: m.imported - m.import,        // fetch, compile and instantiate both modules, run main()
    firstFrameMs: m.ready - m.imported,     // from main() returning to the first drawn frame
    readyMs: m.ready,                       // from the start of navigation to a usable screen
    startMs: m.ready - (shell.install ? m.installEnd - m.installStart : 0),   // the same, download left out
  };
  const all = ls.get("exv2.diag.launches", []);
  all.push(launch);
  ls.set("exv2.diag.launches", all.slice(-12));
}

// ————— how long this visit has been on screen —————
// The gate asks for ten minutes without a blank page or a crash. Time in the
// background does not count: a phone stops the page there.
const inView = {
  ms: 0, since: 0,
  begin() {
    if (document.visibilityState === "visible") this.since = performance.now();
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") this.since = performance.now();
      else { this.ms = this.now(); this.since = 0; this.keep(); }
    });
    addEventListener("pagehide", () => this.keep());
  },
  now() { return round(this.ms + (this.since ? performance.now() - this.since : 0)); },
  // The longest one per build is kept, so that it can be read after the visit.
  keep() {
    if (!shell || !shell.release || shell.removed) return;
    const gate = ls.get("exv2.diag.gate", {});
    const best = gate.session && gate.session.release === shell.release.id ? gate.session.ms : 0;
    if (this.now() <= best) return;
    gate.session = { release: shell.release.id, ms: this.now(), errors: shell.errors.length, at: new Date().toISOString() };
    ls.set("exv2.diag.gate", gate);
  },
};

// ————— frames, counted by the page —————
// While the app says it is running its scroll test, the time between one frame
// and the next is recorded here, on the page's own frame clock. The app draws
// on that clock too, so a frame the app is late with is late here as well.
// The half millisecond of slack is the one the app's own count allows.
const EDGES = [8.8, 17.2, 25.5, 33.8, 50.5, 100.5];
const BUCKETS = ["up to 8.3 ms", "16.7 ms", "25 ms", "33 ms", "50 ms", "100 ms", "longer"];
let counting = null;
function watchFrames() {
  const doing = String((shell.values && shell.values.doing) || "");
  if (!counting && /scroll/.test(doing)) {
    const run = counting = { what: doing, gaps: [], last: 0 };
    const frame = now => {
      if (counting !== run) return;
      if (run.last) run.gaps.push(now - run.last);
      run.last = now;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  } else if (counting && doing !== counting.what) {
    const run = counting;
    counting = null;
    const sorted = run.gaps.slice().sort((a, b) => a - b);
    if (!sorted.length) return;
    const at = share => Math.round(sorted[Math.round((sorted.length - 1) * share)] * 10) / 10;
    const counts = BUCKETS.map(() => 0);
    for (const gap of sorted) {
      const i = EDGES.findIndex(edge => gap <= edge);
      counts[i < 0 ? EDGES.length : i]++;
    }
    local.frames = {
      during: run.what, at: new Date().toISOString(), frames: sorted.length,
      within16_7: Math.round((1000 * (counts[0] + counts[1])) / sorted.length) / 10,
      p50: at(0.5), p95: at(0.95), max: at(1), buckets: BUCKETS, counts,
    };
  }
}

// ————— the device —————
async function describeDevice() {
  const ua = navigator.userAgent;
  const d = {
    userAgent: ua,
    platform: navigator.platform || "",
    touchPoints: navigator.maxTouchPoints || 0,
    language: navigator.language,
    cores: navigator.hardwareConcurrency || null,
    memoryGB: navigator.deviceMemory || null,
    screen: `${screen.width}×${screen.height} @${devicePixelRatio}`,
    viewport: `${innerWidth}×${innerHeight}`,
    displayMode: ["standalone", "window-controls-overlay", "minimal-ui", "fullscreen", "browser"].find(m => matchMedia(`(display-mode: ${m})`).matches) || "browser",
    installed: !!shell.installed,
    tauri: !!shell.native,
    online: navigator.onLine !== false,
  };
  const ios = ua.match(/(iPhone|iPad|iPod).*? OS (\d+)[_.](\d+)(?:[_.](\d+))?/);
  const safari = ua.match(/Version\/([\d.]+).*Safari/);
  const chrome = ua.match(/(?:Chrome|CriOS)\/([\d.]+)/);
  const firefox = ua.match(/(?:Firefox|FxiOS)\/([\d.]+)/);
  const android = ua.match(/Android ([\d.]+)/);
  const windows = ua.match(/Windows NT ([\d.]+)/);
  if (ios) d.os = `${ios[1] === "iPad" ? "iPadOS" : "iOS"} ${ios[2]}.${ios[3]}${ios[4] ? "." + ios[4] : ""}`;
  else if (/Macintosh/.test(ua) && d.touchPoints > 1) d.os = "iPadOS (desktop site mode: the version is the Safari version)";
  else if (/Macintosh/.test(ua)) d.os = "macOS (browsers do not report its version)";
  else if (android) d.os = "Android " + android[1];
  else if (windows) d.os = "Windows NT " + windows[1];
  else if (/CrOS/.test(ua)) d.os = "ChromeOS";
  else if (/Linux/.test(ua)) d.os = "Linux";
  d.browser = firefox ? "Firefox " + firefox[1] : chrome ? "Chrome " + chrome[1] : safari ? "Safari " + safari[1]
    : /AppleWebKit/.test(ua) ? "WebKit view (no Safari version in the user agent)" : "unknown";
  try {
    if (navigator.userAgentData && navigator.userAgentData.getHighEntropyValues) {
      const h = await navigator.userAgentData.getHighEntropyValues(["platformVersion", "model", "architecture"]);
      d.platformVersion = `${navigator.userAgentData.platform} ${h.platformVersion}`.trim();
      if (h.model) d.model = h.model;
      if (h.architecture) d.architecture = h.architecture;
    }
  } catch { /* not offered */ }
  d.storage = await storageNow();
  local.device = d;
  local.features = features();
}

// How much this site keeps on the device (both apps and anything else on the
// same address), and whether the browser has promised not to clear it when the
// device runs short.
async function storageNow() {
  try {
    if (!navigator.storage || !navigator.storage.estimate) return null;
    const e = await navigator.storage.estimate();
    return { usedBytes: e.usage || 0, quotaBytes: e.quota || 0, persisted: navigator.storage.persisted ? await navigator.storage.persisted() : null };
  } catch { return null; }
}

// Whether a handheld device: the gate allows those half a second more to start.
const handheld = () => /iPhone|iPad|iPod|Android/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

// probes/strings.wat: it imports the built-in string function "length" with the
// wrong signature. A browser that has the built-ins checks the signature and
// rejects the module; one that does not sees an ordinary import and accepts it.
const PROBE_STRINGS = [0,97,115,109,1,0,0,0,1,6,1,96,1,127,1,127,2,25,1,14,119,97,115,109,58,106,115,45,115,116,114,105,110,103,6,108,101,110,103,116,104,0,0];

function features() {
  let stringBuiltins = false;
  try {
    stringBuiltins = !WebAssembly.validate(new Uint8Array(PROBE_STRINGS), { builtins: ["js-string"] });
  } catch { /* no WebAssembly at all */ }
  return {
    missing: shell.missing || [],
    webAssemblyGc: !(shell.missing || []).some(m => /garbage/.test(m)),
    webAssemblyExceptions: !(shell.missing || []).some(m => /exceptions/.test(m)),
    compileAllowed: !(shell.missing || []).some(m => /permission/.test(m)),
    jsStringBuiltins: stringBuiltins,
    serviceWorker: "serviceWorker" in navigator,
    answeredByOwnWorker: !!shell.controlled,
    wakeLockApi: "wakeLock" in navigator,
    audioContext: !!(globalThis.AudioContext || globalThis.webkitAudioContext),
    vibrate: "vibrate" in navigator,
    decompressionStream: "DecompressionStream" in globalThis,
  };
}

// ————— the Safari 27.2 bug (WebKit 329421) —————
// A function compiled from JavaScript that ends by calling into WebAssembly
// (a tail call, in strict mode) hands a float parameter NaN instead of 0 or 1,
// once the caller has been optimised. Every call Compose makes into Skia has
// that shape. The build works around it; this says whether this device needs it.
// The module (probes/tail.wat) asks JavaScript to call back with an integer and
// reads the float's bits on the other side.
const PROBE_TAIL = [0,97,115,109,1,0,0,0,1,11,2,96,1,127,1,127,96,1,125,1,127,2,24,2,3,101,110,118,4,116,97,105,108,0,0,3,101,110,118,5,112,108,97,105,110,0,0,3,4,3,1,0,0,7,29,3,4,98,105,116,115,0,2,7,118,105,97,84,97,105,108,0,3,8,118,105,97,80,108,97,105,110,0,4,10,21,3,5,0,32,0,188,11,6,0,32,0,16,0,11,6,0,32,0,16,1,11];

function tailCallProbe() {
  try {
    let bits = null;
    const env = {
      tail: x => bits(x),                                  // the call is the last thing it does
      plain: x => { const r = bits(x); return r | 0; },    // the same call, not in tail position
    };
    const { exports } = new WebAssembly.Instance(new WebAssembly.Module(new Uint8Array(PROBE_TAIL)), { env });
    bits = exports.bits;
    const expected = [0, 0x3f800000];
    let wrongTail = 0, wrongPlain = 0, firstWrongAt = -1, sample = null;
    const rounds = 300000;
    for (let i = 0; i < rounds; i++) {
      const x = i & 1;
      const t = exports.viaTail(x) >>> 0, p = exports.viaPlain(x) >>> 0;
      if (t !== expected[x]) { wrongTail++; if (firstWrongAt < 0) { firstWrongAt = i; sample = "0x" + t.toString(16); } }
      if (p !== expected[x]) wrongPlain++;
    }
    return { present: wrongTail > 0, rounds, wrongTail, wrongPlain, firstWrongAt, sample };
  } catch (e) {
    return { error: say(e) };
  }
}

// ————— what the server does with each kind of file —————
// HEAD requests go past the worker (it only answers GET), so these are the
// host's own headers: the content type and whether it compresses.
async function serverHeaders() {
  const r = shell.release;
  if (!r || navigator.onLine === false) return { offline: true };
  const figure = Object.keys((r.figures && r.figures.files) || {})[0];
  const thumb = Object.keys((r.thumbs && r.thumbs.files) || {})[0];
  const paths = ["index.html", "release.json", r.entry, ...Object.keys(r.files).filter(p => /\.(wasm|otf)$/.test(p) || /skiko\.[^/]*mjs$/.test(p))];
  if (figure) paths.push(r.figures.base + figure);
  if (thumb) paths.push(r.thumbs.base + thumb);
  const out = {};
  for (const path of [...new Set(paths)]) {
    try {
      const res = await fetch(new URL(path, SCOPE), { method: "HEAD", cache: "no-store" });
      out[path] = pick(res);
    } catch (e) { out[path] = { error: say(e) }; }
  }
  return out;
}
// Whether the host said anything: not when the browser knew it was offline,
// and not when every request failed, as on a network that leads nowhere.
const answered = h => !!h && !h.offline && !h.running && Object.values(h).some(x => x && x.status > 0);
function pick(res) {
  const h = n => res.headers.get(n);
  return {
    status: res.status, contentType: h("content-type"), contentEncoding: h("content-encoding") || "none",
    contentLength: h("content-length") ? Number(h("content-length")) : null,
    cacheControl: h("cache-control"), server: h("server"),
  };
}
// A served name without the part that carries its hash: "app.3f9a….wasm" → "app.wasm".
const plain = path => path.replace(/^.*\//, "").replace(/\.[0-9a-f]{16}(\.[a-z0-9]+)$/, "$1");

// ————— compile times, for the compiled-code caching question —————
async function compileTest() {
  const r = shell.release;
  const out = { at: new Date().toISOString(), fromWorker: !!shell.controlled, files: {} };
  if (!r) return out;
  for (const path of Object.keys(r.files).filter(p => p.endsWith(".wasm"))) {
    const t0 = performance.now();
    const res = await fetch(new URL(path, SCOPE));
    const t1 = performance.now();
    try {
      await WebAssembly.compileStreaming(res, { builtins: ["js-string"], importedStringConstants: "'" });
      out.files[path] = { bytes: r.files[path].size, responseMs: round(t1 - t0), compileMs: round(performance.now() - t1) };
    } catch (e) { out.files[path] = { error: say(e) }; }
  }
  const runs = ls.get("exv2.diag.compiles", []);
  runs.push(out);
  ls.set("exv2.diag.compiles", runs.slice(-8));
  return out;
}

// ————— option B in miniature —————
// The logic-only module: Kotlin holds the state, this row is its whole screen.
async function logicTest() {
  const r = shell.release;
  const entry = r && ((r.names && r.names["logic/logic.mjs"]) || (r.optional && r.optional["logic/logic.mjs"] && "logic/logic.mjs"));
  if (!entry) throw new Error("this build has no logic-only module");
  const t0 = performance.now();
  const target = $("logic-root");
  const shown = new Promise(resolve => {
    const seen = new MutationObserver(() => { seen.disconnect(); resolve(); });
    seen.observe(target, { childList: true, characterData: true, subtree: true });
    setTimeout(resolve, 8000);
  });
  await import(new URL(entry + "?run=" + Date.now(), SCOPE).href);
  await shown;
  return { startMs: round(performance.now() - t0), shows: target.textContent };
}

// ————— the stored data: how big, never what —————
// The classic app's, and v2's own copy of it ("own"), which the app brings up
// to the classic app's at every start.
function storedData() {
  const out = { keys: 0, characters: 0, bytesAsStored: 0, logEntries: null, logCharacters: null, otherSitesKeys: 0, quotaNote: "browsers allow about 5 MB per origin",
    own: { keys: 0, characters: 0, bytesAsStored: 0 } };
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      const v = localStorage.getItem(k) || "";
      if (k.startsWith("exercises.")) {
        out.keys++;
        out.characters += k.length + v.length;
        if (k === "exercises.log") {
          out.logCharacters = v.length;
          try { out.logEntries = JSON.parse(v).length; } catch { /* leave it unknown */ }
        }
      } else if (k.startsWith(DATA)) {
        out.own.keys++;
        out.own.characters += k.length + v.length;
      } else if (!k.startsWith("exv2.") && !k.startsWith("exdiag.")) out.otherSitesKeys++;
    }
    out.bytesAsStored = out.characters * 2;      // localStorage keeps UTF-16
    out.own.bytesAsStored = out.own.characters * 2;
  } catch (e) { out.error = say(e); }
  return out;
}

// ————— what v2 keeps on this device —————
// Counted, never opened: the files of the builds, the compiled-code copies
// (Chrome only), and the copies of the data made before a build first ran.
async function whatIsKept() {
  const kept = { files: null, compiled: [], copies: [], before: null, storage: await storageNow() };
  // Each cache by itself, and none of them waited for without end (boot.js, "a cache that does not answer").
  const there = name => tools.within(tools.ALL, () => caches.has(name));
  try {
    if (await there("exv2-store")) kept.files = (await tools.asked("exv2-store", store => store.keys())).length;
  } catch (e) { kept.error = say(e); }
  try {
    if (await there("exv2-code")) {
      kept.compiled = (await tools.asked("exv2-code", code => code.keys())).map(req => new URL(req.url).pathname.replace(SCOPE.pathname, ""));
    }
  } catch (e) { kept.error = kept.error || say(e); }
  try {
    const earlier = await tools.readMeta("previous");
    kept.before = earlier ? { id: earlier.id, version: earlier.version } : null;
  } catch { /* no store here */ }
  try {
    // Each: when, for which build, how many keys, how big. Not what is in it.
    kept.copies = (await (await import("./snapshot.9607b793b19295e7.js")).list()).map(({ at, release, version, keys, characters, bytes }) => ({ at, release, version, keys, characters, bytes }));
  } catch (e) { kept.copiesError = say(e); }
  local.kept = kept;
}

// ————— the gate —————
// The checks of the roadmap's gate (section 06) that a device measures by
// itself: a start with no network, scrolling, and ten minutes on screen. Each:
// { id, title, state, detail } with state "pass", "fail" or "open". The gate
// had two more, which a person marked: whether the number pad came up, and
// whether VoiceOver can log a set. They were left out of the round on the
// devices, and the app has no field and no timer to try them on until its
// player is there. A device may still hold the marks of an earlier build
// (under "marks" in "exv2.diag.gate"). Nothing reads them.
//
// The first check asks for the app to be closed and opened again, and a report
// is often copied in a later visit than the one that measured. So what was
// measured is kept per build ("exv2.diag.gate"), beside the longest visit:
// what the app reported of its scroll test and of its player (the figures it
// decoded at their full size, its chimes, and what came of the wish that the
// screen stay on during a countdown), of how late its countdowns were noticed
// to be over (below), and what this screen found out itself
// (the logic-only module, the host's answers, which a visit with no network
// cannot ask for).
const MEASURED = ["scroll", "playerFigures", "effects"];
const settled = key => shell.values[key] !== undefined;
function keep(values) {
  if (!shell.release || shell.removed) return;
  const gate = ls.get("exv2.diag.gate", {});
  const kept = gate.measured && gate.measured.release === shell.release.id ? gate.measured : { release: shell.release.id };
  let changed = false;
  for (const [key, value] of Object.entries(values)) {
    if (JSON.stringify(kept[key]) === JSON.stringify(value)) continue;
    kept[key] = value;
    changed = true;
  }
  if (!changed) return;
  kept.at = new Date().toISOString();
  gate.measured = kept;
  ls.set("exv2.diag.gate", gate);
}
function keepMeasured() {
  if (!shell.release) return;
  const now = MEASURED.filter(settled);
  if (now.length) keep(Object.fromEntries(now.map(key => [key, shell.values[key]])));
}
// The countdowns that came to their end, the player's and the routine's, and
// how late the app was to notice (Countdowns in app/). The app counts them for
// its visit. A routine and the report about it are seldom one visit, so here
// they are counted over all visits of the build.
let countedBefore;                                  // what earlier visits of this build had counted
function keepCountdowns() {
  const now = shell.values.countdowns;
  if (!now || !shell.release) return;
  if (countedBefore === undefined) {
    const gate = ls.get("exv2.diag.gate", {});
    countedBefore = (gate.measured && gate.measured.release === shell.release.id && gate.measured.countdowns) || null;
  }
  const was = countedBefore || { ended: 0, within50: 0, latestMs: 0, away: 0 };
  keep({ countdowns: {
    ended: was.ended + now.ended, within50: was.within50 + now.within50,
    latestMs: Math.max(was.latestMs, now.latestMs), away: was.away + now.away,
  } });
}
// A cache that stopped answering is deleted and filled again at the next
// start with a connection, or answers again once the browser has been closed
// and opened. The report is usually copied after that, so what happened is
// kept for it: which caches, whether they were deleted, and whether none
// answered at all.
function keepSilent() {
  const caches = [...new Set([...shell.silent, ...shell.renewed])];
  if (!caches.length && !shell.stuck) return;
  const gate = ls.get("exv2.diag.gate", {});
  const was = gate.measured && shell.release && gate.measured.release === shell.release.id ? gate.measured.silent : null;
  const now = { caches, renewed: shell.renewed.slice(), stuck: shell.stuck };
  const same = was && ["caches", "renewed"].every(key => (was[key] || []).join() === now[key].join()) && !!was.stuck === now.stuck;
  if (!same) keep({ silent: { at: new Date().toISOString(), ...now } });
}
// A finger that the browser took off the screen without a word (boot.js, "a
// finger that left without a word") is rare, and whether a device does it at
// all is what a report is to say. So the count is kept for the build, over
// its visits.
let fingersCounted = 0;                             // how many of this visit's are in the count
function keepLostFingers() {
  const more = shell.lostFingers - fingersCounted;
  if (!(more > 0) || !shell.release || shell.removed) return;
  const gate = ls.get("exv2.diag.gate", {});
  const was = gate.measured && gate.measured.release === shell.release.id ? gate.measured.lostFingers : null;
  fingersCounted = shell.lostFingers;
  keep({ lostFingers: { at: new Date().toISOString(), times: ((was && was.times) || 0) + more } });
}
// What an earlier visit of this build measured, and this one on top of it.
// The countdowns are those of all its visits together.
function measured() {
  const record = ls.get("exv2.diag.gate", {}), r = shell.release;
  const kept = record.measured && r && record.measured.release === r.id ? record.measured : {};
  return { ...kept, ...(shell.values || {}), ...(kept.countdowns ? { countdowns: kept.countdowns } : {}) };
}

// ————— a tap that can be felt —————
// An experiment for one kind of device. An iPhone lets no page vibrate, which
// every other phone does. But a switch of its own system ticks under the
// finger, in a page as well, and pages have borrowed that tick: with a label
// that lies over a switch, or with a script that taps one. Apple has closed
// ways of doing so, and which of them are open differs from one version of
// iOS to the next. So a person with the phone in hand says it here, and the
// report carries the answers. The app itself does nothing of the kind.
//
// Each way: how to tap it, how often it was tapped and how often its switch
// moved, which a page can see, and whether a finger felt it, which only a
// person can say.
const FEEL = {
  switch: "A switch of the iPhone's own",
  label: "A button that lies over such a switch",
  script: "A button whose script taps such a switch",
};
const canFeel = () => /iPhone|iPod/.test(navigator.userAgent) && !("vibrate" in navigator) && "switch" in HTMLInputElement.prototype;
const feltSoFar = () => (local.feel = local.feel || { ...(measured().feel || {}).ways });
function noteFeel(way, change) {
  const ways = feltSoFar();
  const was = ways[way] || { taps: 0, moved: 0, felt: null };
  ways[way] = { ...was, ...change(was) };
  keep({ feel: { at: new Date().toISOString(), ways } });
}
// The switch is there to be tapped, or it lies under what is tapped and shows nothing of itself.
const feelSwitch = (way, moved) => `<input type="checkbox" switch id="feel-${way}" ${moved % 2 ? "checked" : ""} aria-label="${esc(FEEL[way])}"${way === "switch" ? "" : ' class="under" tabindex="-1"'}>`;
function feelCard() {
  const ways = feltSoFar();
  return Object.keys(FEEL).map((way, i) => {
    const { moved = 0, felt = null } = ways[way] || {};
    const toTap = way === "switch" ? feelSwitch(way, moved)
      : way === "label" ? `<label class="btn small over" id="feelLabel">Tap${feelSwitch(way, moved)}</label>`
      : `<div class="over"><button class="btn small" type="button" id="feelScript">Tap</button><label id="feelHidden" aria-hidden="true">${feelSwitch(way, moved)}</label></div>`;
    const answer = (says, words) => `<button class="btn small${felt === says ? " primary" : ""}" type="button" data-feel="${way}" data-felt="${says}" aria-pressed="${felt === says}">${words}</button>`;
    return `<div class="row check"><b>${i + 1}. ${esc(FEEL[way])}<span class="marks">${answer(true, "I felt it")}${answer(false, "Nothing")}</span></b>${toTap}</div>`;
  }).join("");
}
function listenToFeel(panel) {
  if (!$("feelLabel")) return;
  for (const way of Object.keys(FEEL)) {
    $("feel-" + way).onchange = () => noteFeel(way, was => ({ moved: was.moved + 1 }));
  }
  const tapped = way => noteFeel(way, was => ({ taps: was.taps + 1 }));
  $("feel-switch").onclick = () => tapped("switch");
  // The label is clicked once by the finger, and hears the click that it hands on to its switch as well.
  $("feelLabel").onclick = e => { if (e.target === $("feelLabel")) tapped("label"); };
  $("feelScript").onclick = () => { tapped("script"); $("feelHidden").click(); };
  for (const button of panel.querySelectorAll("[data-feel]")) {
    button.onclick = () => { noteFeel(button.dataset.feel, () => ({ felt: button.dataset.felt === "true" })); render(); };
  }
}

const TEN_MINUTES = 10 * 60 * 1000;
function gateChecks() {
  const r = shell.release;
  const record = ls.get("exv2.diag.gate", {});
  // What this visit measured, and for the rest what an earlier visit of the same build did.
  const v = measured();
  const installed = !!(shell.installed || shell.native);
  const where = installed ? "" : " (in a browser tab: the gate asks for the installed app)";
  const checks = [];

  // 1. A start with no network, from the installed app.
  const limit = handheld() ? 1500 : 1000;
  const offline = ls.get("exv2.diag.launches", []).filter(l => l.kind === "repeat" && l.online === false && (!r || l.release === r.id));
  const last = offline[offline.length - 1];
  checks.push({
    id: "offlineStart", title: `Starts with no network in ${limit / 1000} s or less`,
    state: !last ? "open" : last.readyMs <= limit && last.installed ? "pass" : last.readyMs <= limit ? "open" : "fail",
    detail: !last ? "Turn on airplane mode, close the app, and open it from the Home Screen."
      : offline.slice(-3).map(l => l.readyMs).join(", ") + " ms" + (last.installed ? "" : " (in a browser tab: the gate asks for the installed app)"),
    limitMs: limit, measuredMs: offline.slice(-3).map(l => l.readyMs),
  });

  // 2. Scrolling the grid.
  const s = v.scroll;
  checks.push({
    id: "scrolling", title: "Scrolling: 95% of frames within 16.7 ms",
    state: !s || !s.frames ? "open" : s.within16_7 >= 95 ? "pass" : "fail",
    detail: !s || !s.frames ? "Tap Scroll test below." : `${s.within16_7}% of ${s.frames} frames · 95 in 100 took ${s.p95} ms or less` + where,
  });

  // 3. Ten minutes on screen without a blank page or a crash.
  const now = inView.now();
  const best = record.session && r && record.session.release === r.id ? record.session.ms : 0;
  const longest = Math.max(now, best);
  // Only this build's: what an earlier build did is not held against this one.
  const ended = ls.get("exv2.diag.endings", []).filter(e => r && e.release === r.id).length;
  const minutes = ms => Math.floor(ms / 60000) + " min " + String(Math.floor((ms % 60000) / 1000)).padStart(2, "0") + " s";
  checks.push({
    id: "tenMinutes", title: "Ten minutes on screen without a blank page or a crash",
    state: shell.failed || ended ? "fail" : longest >= TEN_MINUTES && !shell.errors.length ? "pass" : "open",
    detail: shell.failed ? "This build did not start."
      : ended ? `The system ended ${ended === 1 ? "a visit" : ended + " visits"} while the app was on screen (below).`
      : `${minutes(longest)} so far` + (shell.errors.length ? ` · ${count(shell.errors.length, "error")} (below)` : ""),
    longestMs: longest,
  });
  return checks;
}

// ————— what the app offers to do —————
// The app says what this screen may ask of it, by name (shell.offers): the
// scroll test, for one. Each gets a button. What cannot be taken back comes
// with a question, which is put first. What leaves the running app behind what
// is stored asks for a new start afterwards, and is done only while the app
// says that nothing is running: a new start must never take a timer along.
// Anything else the app does on its own screen, which lies under this one. So
// this screen steps aside, and comes back when the app has said that it is
// doing something and then that it is through. Where the app cannot do it at
// that moment it says both at once, and why, which this screen then shows.
let aside = null;
function runOffer(name) {
  const offer = shell.offers && shell.offers[name];
  if (typeof offer !== "function") return;
  if (offer.restart && !tools.isQuiet()) {
    local.asking = null;
    note("Something is running. Finish it first.");
    return render();
  }
  if (offer.ask && local.asking !== name) {
    local.asking = name;
    return render();
  }
  local.asking = null;
  if (offer.restart) {
    try { offer(); } catch (e) { shell.errors.push(say(e)); }
    return tools.restart();
  }
  aside = { began: false };
  $("panel").hidden = true;
  try { offer(); } catch (e) {
    shell.errors.push(say(e));
    aside = null;
    $("panel").hidden = false;
    render();
  }
}
function backFromAside() {
  if (!aside) return;
  if (shell.values.doing) aside.began = true;
  else if (aside.began) {
    aside = null;
    $("panel").hidden = false;
    // The app did not do it now, and says why (notNow): the scroll test, while the player is open over the grid.
    if (shell.values.notNow) {
      note(String(shell.values.notNow));
      delete shell.values.notNow;
    }
  }
}
// The buttons for what the app offers: with a question to put first, or without one.
const offerButtons = asking => Object.entries(shell.offers || {}).filter(([, offer]) => typeof offer === "function" && !!offer.ask === asking)
  .map(([name]) => `<button class="btn" type="button" data-offer="${esc(name)}">${esc(name)}</button>`).join("");

// ————— the report —————
function resources() {
  // Requests this page made itself. During a first install these are the real
  // downloads; afterwards the worker answers and nothing crosses the network.
  const rows = [];
  const foreign = new Set();
  for (const e of performance.getEntriesByType("resource")) {
    const u = new URL(e.name);
    if (u.origin !== location.origin) { foreign.add(u.origin); continue; }
    if (!/\.(wasm|mjs|js|json|otf)$/.test(u.pathname)) continue;
    rows.push({
      path: u.pathname.replace(SCOPE.pathname, ""), ms: round(e.duration),
      transferred: e.transferSize, encoded: e.encodedBodySize, decoded: e.decodedBodySize,
    });
  }
  return { rows, thirdPartyOrigins: [...foreign] };
}

function report() {
  const nav = performance.getEntriesByType("navigation")[0];
  const paints = Object.fromEntries(performance.getEntriesByType("paint").map(p => [p.name, round(p.startTime)]));
  const r = shell.release;
  const res = resources();
  inView.keep();
  return {
    // Format 1 was milestone 0's ("exercises-v2-m0"). Format 2 (milestone 2)
    // kept everything it had under the same names and added gate, update,
    // kept, frames and session. Format 3 (milestone 3) is of the app itself
    // and no longer of the app the gate was measured with: the gate has the
    // three checks that a device measures and no marks, "app" holds what the
    // app reports (its scroll test, the pictures it holds, its data), and
    // "own" is the size of v2's own copy of the data.
    report: "exercises-v2-diagnostics", format: 3, at: new Date().toISOString(),
    note: ls.get("exv2.diag.note", ""),
    device: local.device, features: local.features,
    release: r && { id: r.id, version: r.version, seq: r.seq, commit: r.commit, totals: r.totals },
    waitingRelease: shell.waiting ? shell.waiting.id : null,
    thisLaunch: {
      kind: launchKind(),
      failed: shell.failed || null,
      marks: shell.marks, paints,
      navigation: nav ? { type: nav.type, responseStartMs: round(nav.responseStart), domContentLoadedMs: round(nav.domContentLoadedEventEnd),
        transferred: nav.transferSize, fromWorker: nav.workerStart > 0 } : null,
      install: shell.install, figuresStored: shell.figuresStored || null, repaired: shell.repaired || 0,
      snapshot: shell.snapshot,
      requests: res.rows,
    },
    launches: ls.get("exv2.diag.launches", []),
    compileRuns: ls.get("exv2.diag.compiles", []),
    endedInView: ls.get("exv2.diag.endings", []),     // visits the system ended, with what the app had last reported
    app: shell.values,
    gate: { checks: gateChecks(), measured: ls.get("exv2.diag.gate", {}).measured || null },
    frames: local.frames,
    session: { inViewMs: inView.now(), errors: shell.errors.length },
    update: shell.update,
    // Caches that do not answer now, whether none of this address does, and
    // the ones deleted in this visit. An earlier time is in gate.measured.silent.
    silent: shell.silent, stuck: shell.stuck, renewed: shell.renewed,
    // Fingers that the browser took off the screen without a word in this
    // visit. Every visit of this build together is in gate.measured.lostFingers.
    lostFingers: shell.lostFingers,
    kept: local.kept,
    tailCallBug: local.tailCall, serverHeaders: local.headers, logicOnly: local.logic,
    classic: { lastStart: ls.get("exdiag.classic"), storage: local.storage && { ...local.storage, own: undefined } },
    own: local.storage ? local.storage.own : null,
    thirdPartyOrigins: res.thirdPartyOrigins,
    launchInV2: ls.get("exv2.launch", null) === 1,
    errors: shell.errors,
  };
}

// ————— the screen —————
// One line for a visit that the system ended: what was running, and how many
// pictures the app held. (The app the gate was measured with, in the builds
// before this one, said how many it had decoded.)
function endedDoing(e) {
  const v = e.values || {}, f = v.figures;
  const pictures = !f ? "no pictures decoded" : f.held !== undefined ? `${count(f.held, "picture")} in memory`
    : `${f.decoded} of ${f.listed} ${f.thumbnails ? "thumbnails" : "figures"} decoded`;
  return (v.doing ? "during " + v.doing : "nothing running") + " · " + pictures;
}

// What the player did with sound and with the screen: the chimes it asked
// for and the ones that could not sound within a second, and every answer
// the browser gave to the wish that the screen stay on while a countdown ran.
function effectsRows(e) {
  const chimes = e.chimes
    ? `${count(e.chimes, "chime")} · ${e.dropped ? e.dropped + " could not sound in time" : "none given up"}` + (e.stuck ? ` · sound stood still ${count(e.stuck, "time")}` : "")
    : "none asked for yet";
  const answers = Array.isArray(e.screenWhileCounting) ? e.screenWhileCounting.map(String) : [];
  const trouble = answers.some(a => /^refused|^taken back/.test(a));
  return row("Chimes", `${chimes} · sound is ${e.sound}`, e.dropped ? "bad" : "")
    + row("Screen kept on in a countdown", answers.length ? answers.join(", then ") : "no countdown yet", trouble ? "bad" : answers.includes("held") ? "good" : "");
}

// How late the countdowns were noticed that ended while the app was on the
// screen: the chime is asked for then, and the roadmap allows it 50 ms. The
// ones that ended while it was not had nobody to chime for.
function countdownsRow(c) {
  const seen = c.ended ? `${c.ended} · ${c.within50} within 50 ms · the latest after ${c.latestMs} ms` : "none on the screen yet";
  return row("Countdowns that ended", seen + (c.away ? ` · ${c.away} more while the app was not in view` : ""), !c.ended ? "" : c.within50 === c.ended ? "good" : "bad");
}

const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const row = (label, value, cls = "") => `<div class="row ${cls}"><b>${esc(label)}</b><span>${esc(value)}</span></div>`;
const yes = (label, ok, extra = "") => row(label, (ok ? "yes" : "no") + (extra ? " · " + extra : ""), ok ? "good" : "bad");

function note(text) {
  const n = $("note");
  n.textContent = text;
  n.classList.add("on");
  clearTimeout(note.timer);
  note.timer = setTimeout(() => n.classList.remove("on"), 1800);
}

// The last look for a newer build, in a few words.
const host = address => new URL(address).host;
function updateLine() {
  const u = shell.update;
  const from = u && u.from ? ` from ${host(u.from)}, because the app's own address does not have it` : "";
  if (shell.waiting) return [`${shell.waiting.version} · ${shell.waiting.id} is downloaded${from}. It starts the next time the app is opened.`, "good"];
  if (!u) return ["not checked yet", ""];
  if (u.result === "unreachable") return [`The server did not answer · ${clock(u.at)}`, ""];
  if (u.result === "failed") return [`The download did not finish (${u.error}) · ${clock(u.at)}. It is tried again at the next check.`, "bad"];
  return [`none · checked ${clock(u.at)}`, ""];
}

const STATE = { pass: "passes", fail: "fails", open: "open" };
function gateCard(checks) {
  return checks.map((c, i) => `<div class="row check ${c.state === "pass" ? "good" : c.state === "fail" ? "bad" : ""}">
      <b>${i + 1}. ${esc(c.title)}<small>${esc(c.detail)}</small></b>
      <span>${STATE[c.state]}</span></div>`).join("");
}

function frameBars(f) {
  const most = Math.max(...f.counts, 1);
  return f.buckets.map((label, i) => `<div class="row bar-row"><b>${esc(label)}</b><i class="bar-track"><i style="width:${((100 * f.counts[i]) / most).toFixed(1)}%"></i></i><span>${f.counts[i]}</span></div>`).join("");
}

function render() {
  const panel = $("panel");
  const scroll = panel.scrollTop;
  const m = shell.marks, r = shell.release, v = measured(), d = local.device, f = local.features, k = local.kept;
  const launches = ls.get("exv2.diag.launches", []);
  const repeats = launches.filter(l => l.kind === "repeat");
  const classic = ls.get("exdiag.classic");
  const paints = Object.fromEntries(performance.getEntriesByType("paint").map(p => [p.name, round(p.startTime)]));
  const t = local.tailCall, s = local.storage;
  // With no answer from the host now, its answers of an earlier visit of this build.
  const asked = v.serverHeaders, here = local.headers;
  const h = here && !here.running && !answered(here) && asked ? asked.answers : here;
  const logic = local.logic || v.logicOnly;
  // The compile timing of this visit, or the last one of this build: its files carry the build in their names.
  const compile = local.compile || (r && ls.get("exv2.diag.compiles", []).filter(run => Object.keys(run.files).length && Object.keys(run.files).every(p => r.files[p])).pop());
  const launchOn = ls.get("exv2.launch", null) === 1;
  const endings = ls.get("exv2.diag.endings", []);
  const checks = gateChecks();
  const passing = checks.filter(c => c.state === "pass").length, failing = checks.filter(c => c.state === "fail").length;
  const [updateText, updateClass] = updateLine();
  const store = k && k.storage, snap = shell.snapshot;
  const quiet = shell.silent, again = shell.renewed;  // caches that do not answer, and the ones that were deleted for it
  const data = shell.values.data;                     // what the app says of its own copy of the data
  const asking = local.asking && shell.offers && typeof shell.offers[local.asking] === "function" ? shell.offers[local.asking] : null;

  let html = `<div class="inner">
    <header><h2>Diagnostics</h2><button class="btn" id="closePanel" type="button">Done</button></header>
    <p>What this build is doing on this device. To send it, copy the report and paste it into the chat. It stays on this device until you do.</p>
    <div class="actions"><button class="btn primary" id="copyReport" type="button">Copy report</button></div>

    <h3>This device</h3>
    <input type="text" id="deviceNote" placeholder="Which device and OS version? e.g. iPhone 16, iOS 27.2" value="${esc(ls.get("exv2.diag.note", ""))}">
    <div class="card" style="margin-top:8px">
      ${d ? row("System", d.os || "unknown") + row("Browser", d.browser) + row("Opened as", d.tauri ? "the Mac app (Tauri)" : d.installed ? "an installed app" : "a browser tab")
          + row("Screen", d.screen) : row("Looking", "…")}
    </div>

    <h3>Build</h3>
    <div class="card">
      ${r ? row("Running", `${r.version} · ${r.id}`) + row("Made from", `commit ${String(r.commit).slice(0, 7)} · ${day(r.seq * 1000)}`)
          + row("To install", `${size(r.totals.start.gzip)} gzip · ${size(r.totals.start.size)} unpacked`)
          + row("Pictures", `${r.totals.figures.files} figures · ${size(r.totals.figures.size)}` + (r.totals.thumbs ? ` · ${r.totals.thumbs.files} thumbnails · ${size(r.totals.thumbs.size)}` : ""))
          : row("Running", "nothing yet")}
      ${shell.figuresStored ? row("Pictures on this device", shell.figuresStored.files ? `${shell.figuresStored.files} fetched just now` : "all stored") : ""}
      ${shell.repaired ? row("Files of this build", `${count(shell.repaired, "file")} had gone missing from this device and ${shell.repaired === 1 ? "was" : "were"} fetched again`, "bad") : ""}
      ${k && k.before ? row("Before it", `${k.before.version} · ${k.before.id}`) : ""}
      ${row("Newer build", updateText, updateClass)}
      ${((shell.update && shell.update.elsewhere) || []).map(other => row("Asked at " + host(other.at), other.said)).join("")}
    </div>
    <div class="actions">
      <button class="btn" id="checkUpdate" type="button">Check for an update</button>
      ${shell.waiting ? '<button class="btn primary" id="applyUpdate" type="button">Apply now</button>' : ""}
    </div>

    <h3>Storage</h3>
    <div class="card">
      ${store ? row("This site keeps", `${size(store.usedBytes)} of ${size(store.quotaBytes)} allowed`) : row("This site keeps", k ? "the browser does not say" : "…")}
      ${store ? row("Kept when the device runs short of space", store.persisted === null ? "the browser does not say" : store.persisted ? "yes" : "not promised", store.persisted ? "good" : "") : ""}
      ${shell.stuck || quiet.includes("exv2-store") ? row("Files of v2", "the browser does not answer for them", "bad") : k && k.files != null ? row("Files of v2", String(k.files)) : ""}
      ${k && k.compiled.length ? row("Compiled code kept for the next start", k.compiled.map(plain).join(", ")) : ""}
      ${again.length ? row("Deleted, because the browser had stopped answering for it", again.join(", ")) : ""}
      ${!quiet.length && !shell.stuck && !again.length && v.silent ? row("The browser stopped answering once", `${day(v.silent.at)} · ${v.silent.stuck ? "for every cache of this address" : v.silent.caches.join(", ")}`
        + (v.silent.renewed && v.silent.renewed.length ? " · deleted and made anew" : "")) : ""}
      ${s ? row("Your data in the classic app", (s.logEntries == null ? "no log yet" : count(s.logEntries, "log entry", "log entries")) + ` · ${size(s.bytesAsStored)} of about 5 MB`) : ""}
      ${s && s.own.keys ? row("v2's own copy of it", size(s.own.bytesAsStored) + (data && data.followedAt ? ` · the classic app's data last taken in ${day(data.followedAt)}` : "")) : ""}
      ${data && data.trouble ? row("Keeping the data", data.trouble, "bad") : ""}
      ${data && data.failedWrites ? row("Could not be stored", count(data.failedWrites, "key"), "bad") : ""}
    </div>
    ${store && store.persisted === false ? '<div class="actions"><button class="btn" id="askPersist" type="button">Ask the browser to keep it</button></div>' : ""}
    ${shell.stuck ? `<p id="silentNote"><b>The browser has stopped answering for everything kept at this address.</b> Your data is not in there and is not affected. Until the browser has been closed completely and opened again, v2 runs from the network and cannot start without one.</p>`
      : quiet.length ? `<p id="silentNote"><b>The browser has stopped answering for what is kept on this device</b> (${esc(quiet.join(", "))}). Your data is not in there and is not affected. ${unstored() ? "Until that is put right, v2 runs from the network and cannot start without one. " : ""}Closing the browser completely and opening it again puts this right.${unstored() ? " So does the next start with a connection: v2 then deletes what does not answer and fetches the files again." : ""}</p>` : ""}
    ${again.length ? `<p id="renewedNote"><b>The browser had stopped answering for what v2 keeps on this device</b> (${esc(again.join(", "))}), so v2 deleted it. ${!again.some(name => name !== "exv2-code") ? "" : shell.install ? "The files were fetched again. " : "The files could not be fetched again yet: open v2 once with a connection. "}${again.includes("exv2-code") ? "The copy that lets Chrome start faster comes back with the next build. " : ""}Your data was not in there.</p>` : ""}
    <p>Only the size of your data is read here. v2 keeps a copy of its own, takes in what the classic app has logged at every start, and does not change the classic app's data.</p>

    <h3>Copies of your data</h3>
    <div class="card">
      ${k ? (k.copies.length ? k.copies.map(c => row(day(c.at), `before ${c.version} first ran · ${count(c.keys, "key")} · ${size(c.bytes)}`)).join("")
            : row("None yet", k.copiesError ? k.copiesError : "there was nothing to copy", k.copiesError ? "bad" : "")) : row("Looking", "…")}
      ${snap && snap.error ? row("This start", "the copy could not be made: " + snap.error, "bad") : ""}
      ${snap && !snap.error && !snap.kept && snap.keys ? row("This start", "no new copy: " + snap.why) : ""}
    </div>
    <p>Before a build runs for the first time, the stored data is copied to a place of its own on this device. The last three copies are kept.</p>

    <h3>Start</h3>
    <div class="card">
      ${shell.failed ? row("Did not start", shell.failed.title, "bad")
        : launchKind() === "from the network" ? row("This launch", "from the network: the store on this device does not answer", "bad")
        : row("This launch", launchKind() === "repeat" ? "repeat, from this device" : launchKind())}
      ${paints["first-contentful-paint"] != null ? row("Splash painted", paints["first-contentful-paint"] + " ms") : ""}
      ${shell.install && shell.install.stored !== false ? row("Download", `${size(shell.install.bytes)} in ${(shell.install.ms / 1000).toFixed(1)} s`) : ""}
      ${m.imported ? row("Load and compile", (m.imported - m.import) + " ms") : ""}
      ${m.ready ? row("Usable screen", (shell.install ? m.ready - (m.installEnd - m.installStart) : m.ready) + " ms" + (shell.install ? " without the download" : "")) : ""}
      ${repeats.length ? row("Repeat launches", repeats.slice(-5).map(l => l.readyMs).join(", ") + " ms") : ""}
      ${classic ? row("Classic app, last start", classic.ms + " ms") : row("Classic app, last start", "open the classic once to record it")}
      ${row("Answered by v2's own worker", shell.controlled ? "yes" : "no", shell.controlled ? "good" : "")}
    </div>

    <h3>The gate</h3>
    <p>Three checks on the installed app, from the roadmap's gate. ${passing} of ${checks.length} pass${failing ? `, ${failing} ${failing === 1 ? "fails" : "fail"}` : ""}.</p>
    <div class="card">${gateCard(checks)}</div>

    <h3>The app</h3>
    <p>Tap <b>Scroll test</b>: the app scrolls through every exercise and back, and this screen comes back with what it took. The line stays when the app is closed and opened again.</p>
    <div class="card">
      ${v.scroll && v.scroll.frames ? row("Scrolling", `${v.scroll.within16_7}% of ${v.scroll.frames} frames within 16.7 ms · p95 ${v.scroll.p95} ms`, v.scroll.within16_7 >= 95 ? "good" : "bad") : row("Scrolling", "tap Scroll test")}
      ${v.figures && v.figures.held !== undefined ? row("Pictures", `${v.figures.decoded} decoded in ${v.figures.decodeMs} ms · ${v.figures.held} in memory, ${size(v.figures.decodedBytes)}`
        + (v.figures.failed ? ` · ${v.figures.failed} could not be had` : ""), v.figures.failed ? "bad" : "") : row("Pictures", "none decoded yet")}
      ${v.playerFigures ? row("Figures in the player", `${v.playerFigures.decoded} decoded in ${v.playerFigures.decodeMs} ms · the slowest ${v.playerFigures.slowestMs} ms`
        + (v.playerFigures.failed ? ` · ${v.playerFigures.failed} could not be had` : ""), v.playerFigures.failed ? "bad" : "") : ""}
      ${v.effects ? effectsRows(v.effects) : ""}
      ${v.countdowns ? countdownsRow(v.countdowns) : ""}
      ${v.lostFingers ? row("Fingers the browser took away without a word", `${count(v.lostFingers.times, "time")}, last ${day(v.lostFingers.at)} · the app was told each time`) : ""}
    </div>
    ${offerButtons(false) ? `<div class="actions">${offerButtons(false)}</div>` : ""}
    ${local.frames ? `<h3>Frames during the scroll test</h3>
    <div class="card">${frameBars(local.frames)}</div>
    <p>Counted by the page: ${local.frames.frames} frames, ${local.frames.within16_7}% within 16.7 ms, the slowest ${local.frames.max} ms.</p>` : ""}
    ${endings.length ? `<h3>Visits the system ended</h3>
    <div class="card">${endings.map(e => row(new Date(e.at).toLocaleString(), endedDoing(e), "bad")).join("")}</div>
    <p>Each of these stopped while the page was in view, without being left or closed. The usual cause is the system taking the memory back.</p>` : ""}

    ${canFeel() ? `<h3>A tap you can feel</h3>
    <p>An iPhone lets no web page vibrate, but a switch of its own ticks under the finger. Whether v2 can borrow that tick is what this finds out. Tap each of the three a few times, and say what you felt. The answers go into the report.</p>
    <div class="card">${feelCard()}</div>` : ""}

    <h3>Browser</h3>
    <div class="card">
      ${f ? yes("WebAssembly with garbage collection", f.webAssemblyGc) + yes("WebAssembly exceptions", f.webAssemblyExceptions)
          + yes("Allowed to compile WebAssembly", f.compileAllowed) + row("Built-in string functions", f.jsStringBuiltins ? "yes" : "no, uses the JavaScript fallback")
          + row("Screen wake lock", f.wakeLockApi ? "yes" : "no") : row("Looking", "…")}
      ${t ? (t.running ? row("Safari 27.2 float bug", "testing…")
          : t.error ? row("Safari 27.2 float bug", "test failed: " + t.error, "bad")
          : row("Safari 27.2 float bug", t.present ? `present here (${t.wrongTail} wrong of ${t.rounds})` : "not present here", t.present ? "bad" : "good")) : ""}
    </div>

    <h3>The host</h3>
    <div class="card">
      ${h ? (h.running ? row("Asking", "…") : h.offline ? row("Offline", "not asked")
          : (asked && h === asked.answers ? row("No network now", "asked " + day(asked.at)) : "") + Object.entries(h).map(([p, x]) => row(plain(p), x.error ? x.error : `${(x.contentType || "no type").replace(/;.*/, "")} · ${x.contentEncoding}${x.contentLength ? " · " + size(x.contentLength) : ""}`)).join("")) : ""}
    </div>

    <h3>Extra tests</h3>
    <div class="card">
      ${compile ? Object.entries(compile.files).map(([p, x]) => row(plain(p), x.error ? x.error : `${size(x.bytes)} compiled in ${x.compileMs} ms`)).join("") : row("Compile both modules again", "not run")}
      <div class="row"><b>Logic-only module (option B)</b><span id="logic-root">${logic ? esc(logic.shows) : "not run"}</span></div>
      ${logic ? row("Logic-only start", logic.startMs + " ms") : ""}
    </div>
    <div class="actions">
      <button class="btn" id="runCompile" type="button">Time the compile</button>
      <button class="btn" id="runLogic" type="button">Run the logic-only module</button>
    </div>

    <h3>Classic and v2</h3>
    <div class="card">
      <div class="row tap" id="toggleLaunch" role="switch" aria-checked="${launchOn}" tabindex="0"><b>Open v2 when the app starts</b><i class="switch ${launchOn ? "on" : ""}"></i></div>
    </div>
    <p>Off: the app opens the classic version, and v2 is one tap away in its Settings. On: it opens here, and falls back to the classic by itself if v2 fails to start.</p>
    <div class="actions">
      <a class="btn" href="../?classic=1">Open the classic version</a>
      ${offerButtons(true)}
      <button class="btn" id="removeV2" type="button">Remove v2 from this device</button>
    </div>
    ${asking ? `<p id="asking"><b>${esc(local.asking)}?</b> ${esc(asking.ask)}</p>
    <div class="actions"><button class="btn primary" id="askYes" type="button">Go ahead</button><button class="btn" id="askNo" type="button">Cancel</button></div>` : ""}
    <p>Removing takes away v2's files and its settings. What v2 holds of your data stays on this device, and so do the copies of your data, the classic app and its data.</p>
    ${local.notRemoved ? `<p id="notRemoved"><b>Nothing was removed.</b> ${esc(local.notRemoved)}</p>` : ""}
    ${shell.errors.length ? `<h3>Errors</h3><div class="card">${shell.errors.slice(-6).map(e => row("", e, "bad")).join("")}</div>` : ""}
  </div>`;
  panel.innerHTML = html;
  panel.scrollTop = scroll;

  $("closePanel").onclick = () => { panel.hidden = true; };
  $("deviceNote").oninput = e => ls.set("exv2.diag.note", e.target.value);
  $("copyReport").onclick = copyReport;
  $("checkUpdate").onclick = async () => {
    note("Checking…");
    let result;
    try { result = await tools.checkForUpdate(true); } catch { result = shell.update ? shell.update.result : "unreachable"; }
    note({
      current: "Up to date", waiting: "Update downloaded", older: "Up to date", offline: "No connection", none: "Nothing is installed yet",
      unreachable: "The server did not answer", failed: "The download did not finish",
    }[result] || result);
    await whatIsKept();
    render();
  };
  if ($("applyUpdate")) $("applyUpdate").onclick = () => {
    // The person asked, so this may happen now, unless the app says that
    // something is running: a reload must never take a timer along.
    if (!shell.failed && typeof shell.quiet === "function" && !tools.isQuiet()) { note("Something is running. Finish it first."); return; }
    tools.restart();
  };
  if ($("askPersist")) $("askPersist").onclick = async () => {
    const kept = await shell.persist();
    note(kept ? "The browser will keep it" : "The browser did not promise");
    await whatIsKept();
    render();
  };
  for (const button of panel.querySelectorAll("[data-offer]")) button.onclick = () => runOffer(button.dataset.offer);
  listenToFeel(panel);
  if ($("askYes")) $("askYes").onclick = () => runOffer(local.asking);
  if ($("askNo")) $("askNo").onclick = () => { local.asking = null; render(); };
  $("runCompile").onclick = async () => { note("Compiling…"); local.compile = await compileTest(); render(); };
  $("runLogic").onclick = async () => {
    note("Loading…");
    try {
      local.logic = await logicTest();
      keep({ logicOnly: { ...local.logic, at: new Date().toISOString() } });
    } catch (e) { local.logic = { startMs: 0, shows: "failed: " + say(e) }; }
    render();
  };
  const toggle = () => {
    shell.opensFirst = !launchOn;                     // the app's Settings show the same switch, and hear of it
    render();
  };
  $("toggleLaunch").onclick = toggle;
  $("toggleLaunch").onkeydown = e => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); toggle(); } };
  $("removeV2").onclick = removeV2;
}

async function copyReport() {
  if (!local.device) await describeDevice();
  await whatIsKept();
  const text = JSON.stringify(report(), null, 1);
  try {
    await navigator.clipboard.writeText(text);
    note("Report copied");
  } catch {
    // No clipboard permission (some web views): put it where it can be selected.
    const area = document.createElement("textarea");
    area.value = text;
    area.style.cssText = "width:100%;height:40vh;margin-top:12px;font:12px ui-monospace,monospace";
    $("copyReport").parentNode.after(area);
    area.select();
    note("Select all and copy");
  }
}

// Take v2 off this device: its worker, its caches (the files, the compiled
// code) and its own settings. The classic app and its data are not touched.
// Neither are the copies of the data (snapshot.js): whoever removes v2 because
// a build went wrong is the one person who may need them. And neither is the
// app's own data (exv2.data.): what was logged in v2 is nowhere else, and the
// note of what was taken in from the classic app lies among it.
//
// A cache that does not answer is deleted like any other: asked by itself,
// the browser does that at once (docs/rewrite/M2.md, "A cache that stops
// answering"). What may go unanswered is the request, when somebody at this
// address has put a question to all caches at once. So the list of caches
// and the first request to delete are given a time limit, and if either gets
// no answer nothing at all is removed: half of v2 would be worse than all of it.
async function removeV2() {
  const refuse = () => {
    shell.removed = false;
    local.notRemoved = "The browser does not answer for what is kept at this address right now, so v2's files cannot be taken away. "
      + "Close the browser completely, open the app again, and remove v2 then.";
    render();
  };
  if (shell.stuck) return refuse();
  shell.removed = true;                               // nothing is to be noted on the way out
  const listed = globalThis.caches ? await tools.inTime(caches.keys(), tools.PATIENCE) : { value: [] };
  if (!listed) return refuse();
  const ours = (listed.value || []).filter(k => k.startsWith("exv2-"));   // an error: no caches here
  if (ours.length && !(await tools.inTime(caches.delete(ours[0]), tools.PATIENCE))) return refuse();
  try {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.filter(r => r.scope === SCOPE.href).map(r => r.unregister()));
  } catch { /* no workers here */ }
  // The first one answered, so the browser answers for these too.
  for (const k of ours.slice(1)) await tools.inTime(caches.delete(k), tools.PATIENCE);
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith("exv2.") && !k.startsWith(DATA)) localStorage.removeItem(k);
  } catch { /* private mode */ }
  location.href = "../?classic=1";
}
