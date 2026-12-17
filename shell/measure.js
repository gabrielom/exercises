// The measurements panel of milestone 0. It gathers what the roadmap's "Verify
// in M0" tags ask for on the device it runs on, shows it, and copies it as one
// block of JSON. Nothing is sent anywhere: the report leaves the device only
// when its owner pastes it somewhere.
//
// It reads the classic app's stored data for one purpose, its size, and writes
// nothing under the classic app's keys.

const SCOPE = new URL("./", location.href);
const $ = id => document.getElementById(id);
const round = n => Math.round(n);
// Sizes in thousands and millions of bytes, as browsers and stores show them.
const kb = n => (n / 1000).toFixed(n < 10000 ? 1 : 0) + " kB";
const mb = n => (n / 1e6).toFixed(2) + " MB";
const size = n => (n >= 1e6 ? mb(n) : kb(n));

let shell = null;
let tools = null;
const local = {            // filled in as the probes run
  tailCall: null, compile: null, logic: null, headers: null, storage: null, device: null, features: null,
};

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
  shell.listeners.add(() => { if (!$("panel").hidden) render(); });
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
  // The slow probes run once, the first time the panel is opened.
  if (!local.device) describeDevice().then(render);
  if (!local.storage) { local.storage = classicStorage(); }
  if (!local.tailCall) { local.tailCall = { running: true }; setTimeout(() => { local.tailCall = tailCallProbe(); render(); }, 50); }
  if (!local.headers) { local.headers = { running: true }; serverHeaders().then(h => { local.headers = h; render(); }); }
  render();
}

// ————— this launch, kept with the ones before it —————
// Repeat launches are where compiled-code caching would show: the same files,
// from the same store, compiled again or not.
function recordLaunch() {
  const m = shell.marks;
  const launch = {
    at: new Date().toISOString(),
    release: shell.release && shell.release.id,
    kind: shell.install ? "first install" : "repeat",
    fromWorker: shell.controlled,
    online: navigator.onLine !== false,
    bootMs: m.boot,
    installMs: shell.install ? m.installEnd - m.installStart : 0,
    importMs: m.imported - m.import,        // fetch, compile and instantiate both modules, run main()
    firstFrameMs: m.ready - m.imported,     // from main() returning to the first drawn frame
    readyMs: m.ready,                       // from the start of navigation to a usable screen
    startMs: m.ready - (shell.install ? m.installEnd - m.installStart : 0),   // the same, download left out
  };
  const all = ls.get("exv2.diag.launches", []);
  all.push(launch);
  ls.set("exv2.diag.launches", all.slice(-12));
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
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const e = await navigator.storage.estimate();
      d.storage = { usedBytes: e.usage || 0, quotaBytes: e.quota || 0, persisted: navigator.storage.persisted ? await navigator.storage.persisted() : null };
    }
  } catch { /* not offered */ }
  local.device = d;
  local.features = features();
}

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
    return { error: String(e && e.message || e) };
  }
}

// ————— what the server does with each kind of file —————
// HEAD requests go past the worker (it only answers GET), so these are the
// host's own headers: the content type and whether it compresses.
async function serverHeaders() {
  const r = shell.release;
  if (!r || navigator.onLine === false) return { offline: true };
  const figure = Object.keys((r.figures && r.figures.files) || {})[0];
  const paths = ["index.html", "release.json", r.entry, ...Object.keys(r.files).filter(p => /\.(wasm|otf)$/.test(p) || /skiko\.mjs$/.test(p))];
  const out = {};
  for (const path of [...new Set(paths)]) {
    try {
      const res = await fetch(new URL(path, SCOPE), { method: "HEAD", cache: "no-store" });
      out[path] = pick(res);
    } catch (e) { out[path] = { error: String(e.message || e) }; }
  }
  if (figure) {
    try { out[r.figures.base + figure] = pick(await fetch(new URL(r.figures.base + figure, SCOPE), { method: "HEAD", cache: "no-store" })); }
    catch (e) { out.figure = { error: String(e.message || e) }; }
  }
  return out;
}
function pick(res) {
  const h = n => res.headers.get(n);
  return {
    status: res.status, contentType: h("content-type"), contentEncoding: h("content-encoding") || "none",
    contentLength: h("content-length") ? Number(h("content-length")) : null,
    cacheControl: h("cache-control"), server: h("server"),
  };
}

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
    } catch (e) { out.files[path] = { error: String(e.message || e) }; }
  }
  const runs = ls.get("exv2.diag.compiles", []);
  runs.push(out);
  ls.set("exv2.diag.compiles", runs.slice(-8));
  return out;
}

// ————— option B in miniature —————
// The logic-only module: Kotlin holds the state, this row is its whole screen.
async function logicTest() {
  const t0 = performance.now();
  const target = $("logic-root");
  const shown = new Promise(resolve => {
    const seen = new MutationObserver(() => { seen.disconnect(); resolve(); });
    seen.observe(target, { childList: true, characterData: true, subtree: true });
    setTimeout(resolve, 8000);
  });
  await import(new URL("logic/logic.mjs?run=" + Date.now(), SCOPE).href);
  await shown;
  return { startMs: round(performance.now() - t0), shows: target.textContent };
}

// ————— the classic app's stored data: how big, never what —————
function classicStorage() {
  const out = { keys: 0, characters: 0, bytesAsStored: 0, logEntries: null, logCharacters: null, otherSitesKeys: 0, quotaNote: "browsers allow about 5 MB per origin" };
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
      } else if (!k.startsWith("exv2.") && !k.startsWith("exdiag.")) out.otherSitesKeys++;
    }
    out.bytesAsStored = out.characters * 2;      // localStorage keeps UTF-16
  } catch (e) { out.error = String(e.message || e); }
  return out;
}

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
  return {
    report: "exercises-v2-m0", format: 1, at: new Date().toISOString(),
    note: ls.get("exv2.diag.note", ""),
    device: local.device, features: local.features,
    release: r && { id: r.id, version: r.version, seq: r.seq, commit: r.commit, totals: r.totals },
    waitingRelease: shell.waiting ? shell.waiting.id : null,
    thisLaunch: {
      kind: shell.install ? "first install" : "repeat",
      failed: shell.failed || null,
      marks: shell.marks, paints,
      navigation: nav ? { type: nav.type, responseStartMs: round(nav.responseStart), domContentLoadedMs: round(nav.domContentLoadedEventEnd),
        transferred: nav.transferSize, fromWorker: nav.workerStart > 0 } : null,
      install: shell.install, figuresStored: shell.figuresStored || null,
      requests: res.rows,
    },
    launches: ls.get("exv2.diag.launches", []),
    compileRuns: ls.get("exv2.diag.compiles", []),
    endedInView: ls.get("exv2.diag.endings", []),     // visits the system ended, with what the app had last reported
    app: shell.values,
    tailCallBug: local.tailCall, serverHeaders: local.headers, logicOnly: local.logic,
    classic: { lastStart: ls.get("exdiag.classic"), storage: local.storage },
    thirdPartyOrigins: res.thirdPartyOrigins,
    launchInV2: ls.get("exv2.launch", null) === 1,
    errors: shell.errors,
  };
}

// ————— the panel —————
// One line for a visit that the system ended: what was running, and how far the figures had got.
function endedDoing(e) {
  const v = e.values || {};
  const figures = v.figures ? `${v.figures.decoded} of ${v.figures.listed} figures decoded` : "no figures decoded";
  return (v.doing ? "during " + v.doing : "nothing running") + " · " + figures;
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

function render() {
  const panel = $("panel");
  const scroll = panel.scrollTop;
  const m = shell.marks, r = shell.release, v = shell.values, d = local.device, f = local.features;
  const launches = ls.get("exv2.diag.launches", []);
  const repeats = launches.filter(l => l.kind === "repeat");
  const classic = ls.get("exdiag.classic");
  const paints = Object.fromEntries(performance.getEntriesByType("paint").map(p => [p.name, round(p.startTime)]));
  const t = local.tailCall, h = local.headers, s = local.storage;
  const launchOn = ls.get("exv2.launch", null) === 1;
  const endings = ls.get("exv2.diag.endings", []);

  let html = `<div class="inner">
    <header><h2>Measurements</h2><button class="btn" id="closePanel" type="button">Done</button></header>
    <p>Milestone 0 of the rewrite. Run the spike, then copy the report and paste it into the chat. It stays on this device until you do.</p>
    <div class="actions"><button class="btn primary" id="copyReport" type="button">Copy report</button></div>

    <h3>This device</h3>
    <input type="text" id="deviceNote" placeholder="Which device and OS version? e.g. iPhone 16, iOS 27.2" value="${esc(ls.get("exv2.diag.note", ""))}">
    <div class="card" style="margin-top:8px">
      ${d ? row("System", d.os || "unknown") + row("Browser", d.browser) + row("Opened as", d.tauri ? "the Mac app (Tauri)" : d.installed ? "an installed app" : "a browser tab")
          + row("Screen", d.screen) : row("Looking", "…")}
    </div>

    <h3>Start</h3>
    <div class="card">
      ${shell.failed ? row("Did not start", shell.failed.title, "bad") : row("This launch", shell.install ? "first install" : "repeat, from this device")}
      ${paints["first-contentful-paint"] != null ? row("Splash painted", paints["first-contentful-paint"] + " ms") : ""}
      ${shell.install ? row("Download", `${size(shell.install.bytes)} in ${(shell.install.ms / 1000).toFixed(1)} s`) : ""}
      ${m.imported ? row("Load and compile", (m.imported - m.import) + " ms") : ""}
      ${m.ready ? row("Usable screen", (shell.install ? m.ready - (m.installEnd - m.installStart) : m.ready) + " ms" + (shell.install ? " without the download" : "")) : ""}
      ${repeats.length ? row("Repeat launches", repeats.slice(-5).map(l => l.readyMs).join(", ") + " ms") : ""}
      ${classic ? row("Classic app, last start", classic.ms + " ms") : row("Classic app, last start", "open the classic once to record it")}
      ${row("Answered by v2's own worker", shell.controlled ? "yes" : "no", shell.controlled ? "good" : "")}
    </div>

    <h3>Release</h3>
    <div class="card">
      ${r ? row("Running", `${r.version} · ${r.id}`) + row("To install", `${size(r.totals.start.gzip)} gzip · ${size(r.totals.start.size)} unpacked`)
          + row("Figures", `${r.totals.figures.files} files · ${size(r.totals.figures.size)}`) : row("Running", "nothing yet")}
      ${shell.figuresStored ? row("Figures on this device", shell.figuresStored.files ? `${shell.figuresStored.files} fetched just now` : "all stored") : ""}
      ${shell.waiting ? row("Update", `${shell.waiting.version} · ${shell.waiting.id} is downloaded`, "good") : row("Update", shell.checked ? "none · checked " + new Date(shell.checked).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "not checked yet")}
    </div>
    <div class="actions">
      <button class="btn" id="checkUpdate" type="button">Check for an update</button>
      ${shell.waiting ? '<button class="btn primary" id="applyUpdate" type="button">Restart into it</button>' : ""}
    </div>

    <h3>The spike</h3>
    <p>Tap <b>Load all</b>, then <b>Scroll test</b>, then <b>Timer 10 s</b>, and type a word in the field. Each fills in a line here.</p>
    <div class="card">
      ${v.figures ? row("Figures decoded", `${v.figures.decoded} of ${v.figures.listed} · ${v.figures.decodeMs} ms${v.figures.loadAllMs ? " · all in " + (v.figures.loadAllMs / 1000).toFixed(1) + " s" : ""}`)
        + row("Held in memory", size(v.figures.decodedBytes))
        + yes("Transparent backgrounds kept", v.figures.decoded > 0 && v.figures.transparentCorners === v.figures.decoded, `${v.figures.transparentCorners} of ${v.figures.decoded}`)
        : row("Figures", "tap Load all")}
      ${v.scroll ? row("Scrolling", `${v.scroll.within16_7}% of ${v.scroll.frames} frames within 16.7 ms · p95 ${v.scroll.p95} ms`, v.scroll.within16_7 >= 95 ? "good" : "bad") : row("Scrolling", "tap Scroll test")}
      ${v.timer ? row("Timer", `${v.timer.lateMs} ms late · chime ${v.timer.chimePlayed ? "played" : "silent"} · wake lock ${v.timer.wakeLock}`, v.timer.chimePlayed && v.timer.wakeLock === "held" ? "good" : "") : row("Timer", "tap Timer 10 s")}
      ${v.text ? row("Typed", v.text.typed + " characters") : row("Text field", "type a word")}
    </div>
    ${endings.length ? `<h3>Visits the system ended</h3>
    <div class="card">${endings.map(e => row(new Date(e.at).toLocaleString(), endedDoing(e), "bad")).join("")}</div>
    <p>Each of these stopped while the page was in view, without being left or closed. The usual cause is the system taking the memory back.</p>` : ""}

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
          : Object.entries(h).map(([p, x]) => row(p.replace(/^.*\//, ""), x.error ? x.error : `${(x.contentType || "no type").replace(/;.*/, "")} · ${x.contentEncoding}${x.contentLength ? " · " + size(x.contentLength) : ""}`)).join("")) : ""}
    </div>

    <h3>Your data in the classic app</h3>
    <div class="card">
      ${s ? row("Log entries", s.logEntries == null ? "none yet" : String(s.logEntries))
          + row("Stored size", `${size(s.bytesAsStored)} of about 5 MB`) : ""}
    </div>
    <p>Only the size is read. v2 does not touch the classic app's data in this milestone.</p>

    <h3>Extra tests</h3>
    <div class="card">
      ${local.compile ? Object.entries(local.compile.files).map(([p, x]) => row(p.replace(/^.*\//, ""), x.error ? x.error : `${size(x.bytes)} compiled in ${x.compileMs} ms`)).join("") : row("Compile both modules again", "not run")}
      <div class="row"><b>Logic-only module (option B)</b><span id="logic-root">${local.logic ? esc(local.logic.shows) : "not run"}</span></div>
      ${local.logic ? row("Logic-only start", local.logic.startMs + " ms") : ""}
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
      <button class="btn" id="removeV2" type="button">Remove v2 from this device</button>
    </div>
    ${shell.errors.length ? `<h3>Errors</h3><div class="card">${shell.errors.slice(-6).map(e => row("", e, "bad")).join("")}</div>` : ""}
  </div>`;
  panel.innerHTML = html;
  panel.scrollTop = scroll;

  $("closePanel").onclick = () => { panel.hidden = true; };
  $("deviceNote").oninput = e => ls.set("exv2.diag.note", e.target.value);
  $("copyReport").onclick = copyReport;
  $("checkUpdate").onclick = async () => {
    note("Checking…");
    try {
      const result = await tools.checkForUpdate();
      note({ current: "Up to date", waiting: "Update downloaded", older: "Up to date", offline: "No connection", none: "Nothing is installed yet" }[result] || result);
    } catch (e) { note("Could not check"); }
    render();
  };
  if ($("applyUpdate")) $("applyUpdate").onclick = () => location.reload();
  $("runCompile").onclick = async () => { note("Compiling…"); local.compile = await compileTest(); render(); };
  $("runLogic").onclick = async () => {
    note("Loading…");
    try { local.logic = await logicTest(); } catch (e) { local.logic = { startMs: 0, shows: "failed: " + (e.message || e) }; }
    render();
  };
  const toggle = () => {
    if (launchOn) ls.del("exv2.launch"); else ls.set("exv2.launch", 1);
    render();
  };
  $("toggleLaunch").onclick = toggle;
  $("toggleLaunch").onkeydown = e => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); toggle(); } };
  $("removeV2").onclick = removeV2;
}

async function copyReport() {
  if (!local.device) await describeDevice();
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

// Take v2 off this device: its worker, its two caches and its own settings.
// The classic app and its data are not touched.
async function removeV2() {
  try {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.filter(r => r.scope === SCOPE.href).map(r => r.unregister()));
  } catch { /* no workers here */ }
  try {
    for (const k of await caches.keys()) if (k.startsWith("exv2-")) await caches.delete(k);
  } catch { /* no caches here */ }
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith("exv2.")) localStorage.removeItem(k);
  } catch { /* private mode */ }
  location.href = "../?classic=1";
}
