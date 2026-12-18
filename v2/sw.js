// Service worker for v2: a store of files addressed by their SHA-256.
//
// The classic app's worker names a cache after a build and trusts the name. It
// has been wrong before: a cache named for a build it did not contain served
// stale code at every launch. Nothing here is named for a build. The page
// downloads each file listed in release.json, checks its hash, and stores it
// under that hash. This worker then answers requests by looking the path up in
// a release and handing back the bytes with that hash. A file is either exactly
// the one the release lists, or it is not served from here.
//
// Three caches, none named like the classic's ("exercises-v<number>"):
//   exv2-store   _store/<sha256>       the files
//   exv2-meta    _meta/active.json     the release being served
//                _meta/next.json       a newer one, fully downloaded, waiting
//                _meta/previous.json   the one before, while its files are kept
//   exv2-code    <the file's address>  a WebAssembly file as the server sent it
//
// A waiting release takes over when the app is next opened, never under a
// running page: a page runs exactly one build.
//
// This file is not part of any release. The browser fetches it from the server
// by itself, so a page from an older release can meet a newer copy of it, and
// the other way round. The cache layouts above and the messages below are
// therefore a format: change them only in ways an older page still understands.
// What milestone 0 shipped is the base. previous.json, exv2-code and the fields
// "boot" and "worker" in the messages came later, and nothing depends on them.

const STORE = "exv2-store";
const META = "exv2-meta";
const CODE = "exv2-code";
const SCOPE = new URL(self.registration.scope);                 // …/exercises/v2/
const PICTURES = new URL("../img/", SCOPE).pathname;            // figures and thumbnails, beside the classic app's

const storeKey = sha => new URL("_store/" + sha, SCOPE).href;
const metaKey = name => new URL("_meta/" + name + ".json", SCOPE).href;
const asJson = value => new Response(JSON.stringify(value), { headers: { "content-type": "application/json" } });

async function readMeta(name) {
  const hit = await (await caches.open(META)).match(metaKey(name));
  return hit ? hit.json() : null;
}

// The release being served. Read when the app is opened, and again when a page
// says it has changed (an install writes it from the page). In between it is
// remembered. "Nothing installed yet" is not remembered, so the first install
// is seen without being told.
let active = null;
function current() {
  if (!active) {
    const reading = readMeta("active").then(
      r => { if (!r && active === reading) active = null; return r; },
      () => { if (active === reading) active = null; return null; });
    active = reading;
  }
  return active;
}
// The release before it. Its files stay in the store for one more round.
let previous = null;
const before = () => previous || (previous = readMeta("previous").catch(() => null));

// Which release each open page started with. A page keeps it even when another
// window starts a newer one in the meantime. The browser may stop this worker
// between requests and the list goes with it; a page that is not on the list is
// answered from the release being served.
const pinned = new Map();                                        // client id → { release, at }
const releaseFor = clientId => {
  const pin = clientId && pinned.get(clientId);
  return pin ? Promise.resolve(pin.release) : current();
};
async function pin(clientId, release) {
  pinned.set(clientId, { release, at: Date.now() });
  if (pinned.size < 8) return;
  const live = new Set((await self.clients.matchAll({ type: "window", includeUncontrolled: true })).map(c => c.id));
  for (const [id, p] of pinned) {
    if (!live.has(id) && Date.now() - p.at > 60000) pinned.delete(id);   // a page still loading is not listed yet
  }
}

// What a release says about an address: the file's entry, or nothing. Files of
// the app are listed by their path under this folder. Pictures are listed in
// groups of their own, each with the folder they are served from.
function entryIn(release, url) {
  if (!release) return null;
  const p = url.pathname;
  if (p.startsWith(SCOPE.pathname)) {
    const path = p.slice(SCOPE.pathname.length) || "index.html";
    return release.files[path] || (release.optional && release.optional[path]) || null;
  }
  for (const group of Object.values(release)) {
    if (!group || typeof group.base !== "string" || !group.files) continue;
    const base = new URL(group.base, SCOPE).pathname;
    if (p.startsWith(base) && group.files[p.slice(base.length)]) return group.files[p.slice(base.length)];
  }
  return null;
}

// A name that carries the start of its content's hash ("app.3f9a….wasm") means
// the same file in whichever release lists it. Releases since milestone 2 name
// every file that way except the page itself, so a page keeps getting its own
// build's files even when this worker no longer knows which build the page
// belongs to.
//
// A plain name ("app/app.mjs") that the release being served no longer lists
// can only come from a page of the release before it: milestone 0 named its
// files that way. Such a page gets that release's file, which is the one it
// was built with.
const NAMED = /\.([0-9a-f]{16})\.[a-z0-9]+$/;
async function entryFor(clientId, url) {
  const own = entryIn(await releaseFor(clientId), url);
  if (own) return own;
  const named = url.pathname.match(NAMED);
  for (const release of [await current(), await before()]) {
    const entry = entryIn(release, url);
    if (entry && (!named || entry.sha256.startsWith(named[1]))) return entry;
  }
  return null;
}

// This worker carries no build of its own, so a new copy of it can take over
// at once: what gets served is decided by the store, not by this file.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));

self.addEventListener("message", e => {
  const port = e.ports && e.ports[0];
  const answer = value => port && port.postMessage(value);
  const data = e.data || {};
  const page = e.source && e.source.id;
  // A page that was opened before this worker answered for it (the first
  // install) is not on the list yet. Both messages below put it there.
  const tie = r => (r && page && !pinned.has(page) ? pin(page, r).catch(() => {}) : Promise.resolve()).then(() => r);
  if (data.type === "release-changed") {
    // The page has just installed a release and is about to start it.
    active = null;
    previous = null;
    if (page) pinned.delete(page);
    e.waitUntil(current().then(tie).then(r => answer({ id: r ? r.id : null, worker: 2 })));
  } else if (data.type === "mine") {
    // "Which release am I running?" A page can say which start script it runs
    // (boot). If the release being served does not list that file and the one
    // before does, the page is one of the earlier release. If neither does,
    // the page did not come from this store, and the answer is "none".
    e.waitUntil((async () => {
      let r = await releaseFor(page);
      if (data.boot && !(page && pinned.has(page)) && !(r && r.files[data.boot])) {
        const earlier = await before();
        r = earlier && earlier.files[data.boot] ? earlier : null;
      }
      answer({ release: (await tie(r)) || null, worker: 2 });
    })());
  } else if (data.type === "state") {
    e.waitUntil(Promise.all([current(), readMeta("next"), before()])
      .then(([a, n, b]) => answer({ active: a ? a.id : null, next: n ? n.id : null, previous: b ? b.id : null, pages: pinned.size, worker: 2 })));
  }
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  // A request that names its content ("?sha=…") is the page filling the store.
  // It wants the server's file, not the running release's file of that name.
  if (url.searchParams.has("sha")) return;

  if (url.pathname.startsWith(SCOPE.pathname)) {
    const path = url.pathname.slice(SCOPE.pathname.length) || "index.html";
    // Never from the store: the list of what is current, this file, and the store's own keys.
    if (path === "release.json" || path === "sw.js" || path.startsWith("_")) return;
    if (req.mode === "navigate") {
      e.respondWith(openApp(e, req, url));
      return;
    }
  } else if (!url.pathname.startsWith(PICTURES)) {
    return;                                                       // not ours: the classic app, another site
  }
  e.respondWith(entryFor(e.clientId, url).then(entry => serve(req, url, entry)));
});

// Opening the app: the one moment a waiting release may take over. The page
// being opened is then tied to the release it was answered from.
async function openApp(e, req, url) {
  // What the store says now, not what this worker remembers: a page that this
  // worker does not answer for may have installed a release in the meantime.
  active = null;
  previous = null;
  await promote();
  const release = await current();
  if (release && e.resultingClientId) await pin(e.resultingClientId, release).catch(() => {});
  return serve(req, url, entryIn(release, url));
}

// The file the release lists for this request, from the store. Anything else
// (not listed, not downloaded yet, no release at all) goes to the network
// untouched and is not kept.
async function serve(req, url, entry) {
  try {
    if (entry) {
      // A WebAssembly file may also be here as the server sent it, under its
      // own address. Chrome keeps compiled code only for such a response, and
      // gives it back only when it is served from the address it came from.
      if (url.pathname.endsWith(".wasm") && NAMED.test(url.pathname)) {
        const whole = await caches.match(req, { cacheName: CODE });
        if (whole) return whole;
      }
      const hit = await (await caches.open(STORE)).match(storeKey(entry.sha256));
      if (hit) return hit;
    }
  } catch { /* a broken store must not take the network away too */ }
  return fetch(req);
}

// A waiting release takes over only if every file it needs to start is already
// in the store.
async function promote() {
  try {
    const next = await readMeta("next");
    if (!next) return;
    const meta = await caches.open(META);
    const was = await current();
    // Two windows can fetch the same update, and the slower one may leave it
    // here after the faster one has already started it. And never backwards.
    if (was && (next.id === was.id || next.seq < was.seq)) { await meta.delete(metaKey("next")); return; }
    const store = await caches.open(STORE);
    for (const f of Object.values(next.files)) {
      if (!(await store.match(storeKey(f.sha256)))) return;      // incomplete: keep serving the old one
    }
    // In this order, so that stopping half way leaves a state that is still true.
    if (was) await meta.put(metaKey("previous"), asJson(was));
    await meta.put(metaKey("active"), asJson(next));
    await meta.delete(metaKey("next"));
    active = Promise.resolve(next);
    previous = Promise.resolve(was);
    await sweep(store, next, was);
  } catch { /* the old release is still whole; try again next time */ }
}

// Drop files that neither the new release nor the one before it refers to. The
// previous one is kept for one more round, so another window that is still
// starting it keeps finding its files.
async function sweep(store, ...releases) {
  const keep = new Set(), whole = new Set();
  for (const r of releases) {
    if (!r) continue;
    const groups = [r.files, r.optional, ...Object.values(r).filter(g => g && typeof g.base === "string" && g.files).map(g => g.files)];
    for (const group of groups) {
      for (const f of Object.values(group || {})) keep.add(storeKey(f.sha256));
    }
    for (const path of Object.keys(r.files)) whole.add(new URL(path, SCOPE).href);
  }
  for (const req of await store.keys()) {
    if (!keep.has(req.url)) await store.delete(req);
  }
  if (await caches.has(CODE)) {
    const code = await caches.open(CODE);
    for (const req of await code.keys()) {
      if (!whole.has(req.url)) await code.delete(req);
    }
  }
}
