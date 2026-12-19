// A copy of the stored data, made before a build runs for the first time on
// this device (boot.js decides when). If a build has a mistake in it, the data
// as it was before that build touched anything is still here.
//
// The copy holds every key the two apps own in localStorage: the classic app's
// ("exercises.") and v2's own ("exv2.data."). It never leaves the device, and
// nothing here shows what is in it: the Diagnostics screen lists when a copy
// was made, for which build, and how big it is.
//
// It is kept in IndexedDB. Not in localStorage, whose five megabytes it would
// use up and whose fate it would share. And not in Cache Storage beside the
// app's files: every site under this address shares one Cache Storage, and a
// worker that tidies up by deleting every cache it does not know (the classic
// app's did, until 1.99) would take the copies along. The app's files can be
// fetched again. These cannot.
//
// The last three are kept. Data that has not changed since the newest copy is
// not copied again, so three copies are three different states.
//
//   database "exv2-snapshots"
//     summaries   <name> → { format: 1, name, at, release, version, keys, characters, bytes, digest }
//     copies      <name> → { format: 1, at, release: { id, version, seq }, digest, keys: { key: text } }
//
// <name> is "<time>-<start of the digest>", and every text is exactly what
// localStorage held. The two stores are a format, like the worker's caches: a
// later build may add a store, and reads what an earlier build wrote. The
// database is opened without a version number for that reason, so that an older
// page can still open it after a newer one has added to it.

const DB = "exv2-snapshots";
const STORES = ["summaries", "copies"];
const OWNED = ["exercises.", "exv2.data."];
const KEEP = 3;
const hex = buf => Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, "0")).join("");
const newestFirst = (a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0);
const say = e => String((e && e.message) || e);

// The start of the app waits for the copy, so a database that does not answer
// must not be waited for long. It has happened: Safari 14.1 left the first
// request after a launch unanswered.
const WAIT = 3000;
function open(version) {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) throw new Error("this browser has no database to keep the copy in");
    let late = false;
    const timer = setTimeout(() => { late = true; reject(new Error("the browser's database did not answer")); }, WAIT);
    const request = version ? indexedDB.open(DB, version) : indexedDB.open(DB);
    request.onupgradeneeded = () => {
      for (const store of STORES) {
        if (!request.result.objectStoreNames.contains(store)) request.result.createObjectStore(store);
      }
    };
    request.onerror = () => { clearTimeout(timer); reject(request.error || new Error("the browser's database did not open")); };
    request.onsuccess = () => {
      clearTimeout(timer);
      const db = request.result;
      db.onversionchange = () => db.close();          // someone wants to add a store: do not stand in the way
      if (late) { db.close(); return; }
      if (STORES.every(store => db.objectStoreNames.contains(store))) { resolve(db); return; }
      // There, but without its stores: something else made it. Add them.
      const next = db.version + 1;
      db.close();
      if (version) reject(new Error("the browser's database has no place for the copies"));
      else resolve(open(next));
    };
  });
}

// One transaction, to its end. `work` queues its requests and may return one,
// whose result is then the answer. A write counts only once it is on the disk.
const within = (db, mode, work) => new Promise((resolve, reject) => {
  const tx = db.transaction(STORES, mode, { durability: "strict" });
  let request;
  const failed = e => reject((e && e.target && e.target.error) || tx.error || new Error("the browser's database refused"));
  tx.oncomplete = () => resolve(request ? request.result : undefined);
  tx.onerror = failed;
  tx.onabort = failed;
  request = work(name => tx.objectStore(name));
});

// The copies on this device, newest first, without what is in them. Each:
// { name, at, release, version, keys, characters, bytes, digest }.
export async function list() {
  const db = await open();
  try {
    return (await within(db, "readonly", store => store("summaries").getAll())).sort(newestFirst);
  } finally { db.close(); }
}

// Makes a copy for this release, unless there is nothing to copy or the newest
// copy already holds exactly this. Says what it did: { at, release, version,
// keys, characters, kept, why? … }. Throws if the copy could not be kept.
export async function take(release) {
  const at = new Date().toISOString();
  // Read everything first and in one go. Whatever happens below, and however
  // long it takes, what is kept is the data as it was at this moment.
  const names = [];
  for (let i = 0; i < localStorage.length; i++) {
    const name = localStorage.key(i);
    if (name !== null && OWNED.some(prefix => name.startsWith(prefix))) names.push(name);
  }
  names.sort();                                       // one order, so that the same data gives the same digest
  const keys = {};
  let characters = 0;
  for (const name of names) {
    const text = localStorage.getItem(name);
    if (text === null) continue;
    keys[name] = text;
    characters += name.length + text.length;
  }
  const did = { at, release: release.id, version: release.version, keys: Object.keys(keys).length, characters };
  if (!did.keys) return { ...did, kept: false, why: "nothing is stored yet" };

  // JSON.stringify writes a lone half of a surrogate pair as an escape, so the
  // same data gives the same bytes to hash whatever localStorage held.
  const text = new TextEncoder().encode(JSON.stringify(keys));
  const digest = hex(await crypto.subtle.digest("SHA-256", text));
  const db = await open();
  try {
    const have = (await within(db, "readonly", store => store("summaries").getAll())).sort(newestFirst);
    if (have.length && have[0].digest === digest) {
      return { ...did, digest, kept: false, why: "nothing has changed since the copy of " + have[0].at };
    }

    const name = at.replace(/[-:]|\.\d+/g, "") + "-" + digest.slice(0, 12);
    const summary = { format: 1, name, ...did, bytes: text.length, digest };
    await within(db, "readwrite", store => {
      store("copies").put({ format: 1, at, release: { id: release.id, version: release.version, seq: release.seq }, digest, keys }, name);
      store("summaries").put(summary, name);
    });
    if ((await within(db, "readonly", store => store("copies").getKey(name))) !== name) {
      throw new Error("the copy was written but is not there");
    }

    // Only now that the new one is in: let go of all but the newest three. If
    // that fails the copy is still made, and the next one tries again.
    const old = [...have, summary].sort(newestFirst).slice(KEEP);
    let leftover = null;
    if (old.length) {
      try {
        await within(db, "readwrite", store => {
          for (const o of old) { store("copies").delete(o.name); store("summaries").delete(o.name); }
        });
      } catch (e) { leftover = say(e); }
    }
    return { ...summary, kept: true, ...(leftover ? { leftover } : {}) };
  } finally { db.close(); }
}
