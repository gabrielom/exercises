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
// Two caches, neither named like the classic's ("exercises-v<number>"):
//   exv2-store   _store/<sha256>       the files
//   exv2-meta    _meta/active.json     the release being served
//                _meta/next.json       a newer one, fully downloaded, waiting
//
// A waiting release takes over when the app is next opened, never under a
// running page: a page runs exactly one build.
//
// This file is not part of any release. The browser fetches it from the server
// by itself, so a page from an older release can meet a newer copy of it. The
// two cache layouts above and the three messages below are therefore a format:
// change them only in ways an older page still understands.

const STORE = "exv2-store";
const META = "exv2-meta";
const SCOPE = new URL(self.registration.scope);                 // …/exercises/v2/
const FIGURES = new URL("../img/gen/", SCOPE).pathname;         // shared with the classic app

const storeKey = sha => new URL("_store/" + sha, SCOPE).href;
const metaKey = name => new URL("_meta/" + name + ".json", SCOPE).href;

async function readMeta(name) {
  const hit = await (await caches.open(META)).match(metaKey(name));
  return hit ? hit.json() : null;
}

// The release being served. Read once per worker life, and again when the page
// says it has changed (the first install writes it from the page). "Nothing
// installed yet" is not remembered, so the first install is seen without being told.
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

// This worker carries no build of its own, so a new copy of it can take over
// at once: what gets served is decided by the store, not by this file.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));

self.addEventListener("message", e => {
  const port = e.ports && e.ports[0];
  const answer = value => port && port.postMessage(value);
  const type = e.data && e.data.type;
  const page = e.source && e.source.id;
  // A page that was opened before this worker answered for it (the first
  // install) is not on the list yet. Both messages below put it there.
  const tie = r => (r && page && !pinned.has(page) ? pin(page, r).catch(() => {}) : Promise.resolve()).then(() => r);
  if (type === "release-changed") {
    // The page has just installed a release and is about to start it.
    active = null;
    if (page) pinned.delete(page);
    e.waitUntil(current().then(tie).then(r => answer({ id: r ? r.id : null })));
  } else if (type === "mine") {
    // "Which release am I running?"
    e.waitUntil(releaseFor(page).then(tie).then(r => answer({ release: r || null })));
  } else if (type === "state") {
    e.waitUntil(Promise.all([current(), readMeta("next")])
      .then(([a, n]) => answer({ active: a ? a.id : null, next: n ? n.id : null, pages: pinned.size })));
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

  let find;
  if (url.pathname.startsWith(FIGURES)) {
    const name = url.pathname.slice(FIGURES.length);
    find = r => r.figures && r.figures.files && r.figures.files[name];
  } else if (url.pathname.startsWith(SCOPE.pathname)) {
    const path = url.pathname.slice(SCOPE.pathname.length) || "index.html";
    // Never from the store: the list of what is current, this file, and the store's own keys.
    if (path === "release.json" || path === "sw.js" || path.startsWith("_")) return;
    if (req.mode === "navigate") {
      e.respondWith(openApp(e, req, path));
      return;
    }
    find = r => r.files[path] || (r.optional && r.optional[path]);
  } else {
    return;                                                       // not ours: the classic app, another site
  }
  e.respondWith(releaseFor(e.clientId).then(release => serve(req, release, find)));
});

// Opening the app: the one moment a waiting release may take over. The page
// being opened is then tied to the release it was answered from.
async function openApp(e, req, path) {
  await promote();
  const release = await current();
  if (release && e.resultingClientId) await pin(e.resultingClientId, release).catch(() => {});
  return serve(req, release, r => r.files[path]);
}

// The file the release lists for this request, from the store. Anything else
// (not listed, not downloaded yet, no release at all) goes to the network
// untouched and is not kept.
async function serve(req, release, find) {
  try {
    const entry = release && find(release);
    if (entry) {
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
    await meta.put(metaKey("active"), new Response(JSON.stringify(next), { headers: { "content-type": "application/json" } }));
    await meta.delete(metaKey("next"));
    active = Promise.resolve(next);
    await sweep(store, next, was);
  } catch { /* the old release is still whole; try again next time */ }
}

// Drop files that neither the new release nor the one before it refers to. The
// previous one is kept for one more round, so another window that is still
// running it keeps finding its files.
async function sweep(store, ...releases) {
  const keep = new Set();
  for (const r of releases) {
    if (!r) continue;
    for (const group of [r.files, r.optional, r.figures && r.figures.files]) {
      for (const f of Object.values(group || {})) keep.add(storeKey(f.sha256));
    }
  }
  for (const req of await store.keys()) {
    if (!keep.has(req.url)) await store.delete(req);
  }
}
