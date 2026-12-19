// A cache that stops answering.
//
// Chromium can leave a cache without an answer until the browser is closed:
// the process of a page ends while one of its writes is on the way, and every
// later question to that cache waits behind the write that never finishes
// (docs/rewrite/M2.md, "A cache that stops answering"). The shell must not
// wait with it. The worker and the page give a cache four seconds and go to
// the network. A cache of v2 that stays silent is deleted and filled again,
// once the server has answered: with no network it is left alone, because
// closing the browser brings it back with everything in it. And nothing of
// v2 asks the one question that takes every cache of the address down with
// it: caches.match().

const fs = require('node:fs');
const path = require('node:path');
const { test, expect, REPO, sleep, until, started, failed, settled, shellOf, storeOf, fetched, closePanel, openPanel, panelText, copiedReport } = require('./support.cjs');

// ————— a cache made silent on purpose —————
// Chromium's own way there is a matter of luck (the last two tests below), and
// WebKit is not known to have one. So the tests switch a cache off by hand,
// and the switch behaves as Chromium was seen to (tests/silent-cache.cjs
// shows it, question by question):
//
// - A silent cache still opens. Every question to its handle waits.
// - The list of caches, and whether one exists, are answered all the same.
// - Asked to delete it, the browser does, at once. A cache made under the
//   same name afterwards answers. A handle to the deleted one never does.
// - caches.match() waits when it reaches a silent cache: without a cache's
//   name, or with the silent cache's name. From then on the browser opens
//   and deletes no cache of the address, and once that has been tried, it
//   does not even list them.
//
// The marks are caches of their own, so that every page and the worker see
// the same ones:
//   test-silent-<name>      the cache <name>, as it is now, answers nothing
//   test-gone-<name>-<n>    the cache that was the nth of that name was deleted while silent
//   test-poison             caches.match() has reached a silent cache
//   test-stuck              and after that a cache was to be opened or deleted
//
// The switch is put on the prototype, where it stays. A function hung on the
// "caches" object itself is gone in WebKit as soon as nothing else refers to
// that object and memory is tidied.
const HUSH = `(() => {
  if (!globalThis.caches || globalThis.__hush) return;
  const all = CacheStorage.prototype;
  const real = { open: all.open, has: all.has, match: all.match, delete: all.delete, keys: all.keys };
  globalThis.__hush = { names: () => real.keys.call(caches) };
  const never = () => new Promise(() => {});
  const pause = ms => new Promise(done => setTimeout(done, ms));
  const mark = name => real.open.call(caches, name);
  const marks = name => name.startsWith("test-");                 // the marks themselves always answer
  const nth = (list, name) => list.filter(k => k.startsWith("test-gone-" + name + "-")).length;
  // A question to a cache's own handle.
  async function handle(name, mine) {
    for (;;) {
      const list = await real.keys.call(caches);
      if (list.includes("test-gone-" + name + "-" + mine)) return never();
      if (!(list.includes("test-silent-" + name) && nth(list, name) === mine)) return;
      await pause(50);
    }
  }
  // A question to the browser about its caches as a whole. Opening and deleting are the ones that have to be alone.
  async function whole(alone) {
    const list = await real.keys.call(caches);
    if (list.includes("test-stuck")) return never();
    if (alone && list.includes("test-poison")) { await mark("test-stuck"); return never(); }
    return list;
  }
  all.open = async function (name) {
    if (marks(name)) return real.open.call(this, name);
    const mine = nth(await whole(true), name);
    return new Proxy(await real.open.call(this, name), {
      get(cache, key) {
        const value = cache[key];
        return typeof value !== "function" ? value : async (...args) => { await handle(name, mine); return value.apply(cache, args); };
      },
    });
  };
  all.has = async function (name) {
    if (!marks(name)) await whole(false);
    return real.has.call(this, name);
  };
  all.keys = async function () {
    await whole(false);
    return (await real.keys.call(this)).filter(name => !marks(name));
  };
  all.match = async function (request, options = {}) {
    const list = await whole(false);
    const reached = options.cacheName ? [options.cacheName] : list.filter(name => !marks(name));
    if (reached.some(name => list.includes("test-silent-" + name))) { await mark("test-poison"); return never(); }
    return real.match.call(this, request, options);
  };
  all.delete = async function (name) {
    if (marks(name)) return real.delete.call(this, name);
    const list = await whole(true);
    if (list.includes("test-silent-" + name)) {
      await mark("test-gone-" + name + "-" + nth(list, name));
      await real.delete.call(this, "test-silent-" + name);
    }
    return real.delete.call(this, name);
  };
})();
`;

// A copy of shell/ whose worker has the switch too. The worker file is not
// part of a release, so a build made from it is today's build.
function hushedShell(tmp) {
  const dir = path.join(tmp, 'shell-hushed');
  if (!fs.existsSync(dir)) {
    fs.cpSync(path.join(REPO, 'shell'), dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'sw.js'), HUSH + fs.readFileSync(path.join(dir, 'sw.js'), 'utf8'));
  }
  return dir;
}

// A tab of this origin that is not v2: another site at the same address. It
// holds the switches, and it holds the caches open: WebKit's test browser
// keeps a profile in memory, and there a cache that nothing has open forgets
// what is in it.
async function switchboard(context, server) {
  const tab = await context.newPage();
  await tab.goto(server.origin + '/switchboard');
  return {
    tab,
    hold: () => tab.evaluate(async () => { window.held = await Promise.all((await caches.keys()).map(name => caches.open(name))); }),
    hush: name => tab.evaluate(async name => { (window.switches = window.switches || {})[name] = await caches.open('test-silent-' + name); }, name),
    // The cache was only slow: it answers again, and nothing was deleted.
    lift: name => tab.evaluate(name => caches.delete('test-silent-' + name), name),
    // A cache of another site, with one entry.
    another: (name, address = '/k/entry') => tab.evaluate(async ([name, address]) => {
      (window.others = window.others || {})[name] = await caches.open(name);
      await window.others[name].put(address, new Response('theirs'));
    }, [name, address]),
    // Another site's worker, as most are written: one question to all caches at once. Nobody waits for the answer.
    askAll: () => tab.evaluate(() => { caches.match('/exercises/anything'); }),
    marks: () => tab.evaluate(async () => (await globalThis.__hush.names()).filter(name => name.startsWith('test-')).sort()),
    has: name => tab.evaluate(async name => (await globalThis.__hush.names()).includes(name), name),
    // What v2's worker says, asked from outside its pages.
    worker: () => tab.evaluate(async scope => {
      const reg = await navigator.serviceWorker.getRegistration(scope);
      if (!reg || !reg.active) return null;
      return new Promise(resolve => {
        const channel = new MessageChannel();
        channel.port1.onmessage = e => resolve(e.data);
        setTimeout(() => resolve(null), 3000);
        reg.active.postMessage({ type: 'state' }, [channel.port2]);
      });
    }, server.v2),
  };
}

const allFiles = build => Object.keys(build.release.files).length;
// What "Remove v2" has left, when it removed nothing.
const leftAlone = page => page.evaluate(async () => ({
  worker: (await navigator.serviceWorker.getRegistrations()).some(r => r.scope.endsWith('/v2/')),
  settings: Object.keys(localStorage).some(k => k.startsWith('exv2.')),
  gone: !!globalThis.__exv2.removed,
}));

test('a store that stops answering: it is deleted and fetched again, and the next start needs no network', async ({ context, page, server, seen, tmp }) => {
  const A = server.build('A', 1000, { shell: hushedShell(tmp) });
  await context.addInitScript(HUSH);
  await server.serve(A);
  await page.goto(server.v2);
  await started(page);
  await settled(page);
  const board = await switchboard(context, server);
  await board.hold();
  const had = (await storeOf(page)).files;

  await board.hush('exv2-store');
  await server.requests();
  const before = Date.now();
  await page.goto(server.v2);
  // The splash says what is going on while the store is put right.
  await until(page, () => document.getElementById('status').textContent === 'Getting the app again');
  expect.soft(await page.textContent('#detail'), 'the splash says why this start takes longer').toMatch(/stopped answering for the files kept on this device/);
  await started(page);
  const waited = Date.now() - before;
  const s = await shellOf(page);
  expect.soft(s.text, 'the same build starts').toBe('stand-in A · release ' + A.release.id);
  expect.soft(waited >= 5900 && waited < 20000, `after four seconds for the store and two more for a second look (${waited} ms)`).toBe(true);
  expect.soft(s.marks.renew - s.marks.installStart < 3000, 'the worker had waited for the store, and the page did not wait for it a second time').toBe(true);
  expect.soft(s.renewed, 'the store was deleted and made anew').toEqual(['exv2-store']);
  expect.soft(s.silent, 'and no cache is silent any more').toEqual([]);
  expect.soft(s.stuck, 'nor the address as a whole').toBe(false);
  expect.soft(s.install, 'every file was put into the new store').toMatchObject({ first: false, files: allFiles(A) });
  expect.soft(s.install.stored, 'and it is stored').toBeUndefined();
  expect.soft(fetched(await server.requests(), A), 'the app\'s files came over the network once more')
    .toEqual(expect.arrayContaining(['app/app.mjs', 'app/label.mjs']));
  expect.soft(s.controlled, 'the worker still answers for the page').toBe(true);
  const marks = await board.marks();
  expect.soft(marks, 'the silent store is the one that was deleted').toEqual(['test-gone-exv2-store-0']);
  await settled(page);
  const now = await storeOf(page);
  expect.soft(now, 'the device notes the build as before').toMatchObject({ active: A.release.id, next: null });
  expect.soft(now.files, 'and holds as many files as before').toBe(had);
  expect.soft((await shellOf(page)).errors, 'none of it is an error of the app').toEqual([]);

  // The Diagnostics screen says it, and the report carries it.
  await openPanel(page);
  await until(page, () => /Files of v2\s*\d/.test(document.getElementById('panel').innerText));
  const text = await panelText(page);
  expect.soft(text, 'the screen says what was done').toMatch(/Deleted, because the browser had stopped answering for it\s+exv2-store/);
  expect.soft(await page.textContent('#renewedNote'), 'and that the data was not in there')
    .toMatch(/\(exv2-store\), so v2 deleted it\. The files were fetched again\. Your data was not in there\./);
  expect.soft(await page.locator('#silentNote').count(), 'it does not ask for the browser to be closed').toBe(0);
  expect.soft(text, 'the start is named for what it was').toMatch(/This launch\s+from the server/);
  const report = await copiedReport(page);
  expect.soft(report, 'the report names the cache').toMatchObject({ silent: [], stuck: false, renewed: ['exv2-store'] });
  expect.soft(report.thisLaunch.kind, 'and the kind of start').toBe('from the server');
  expect.soft(report.gate.measured.silent, 'and it is kept for a report that is copied later')
    .toMatchObject({ caches: ['exv2-store'], renewed: ['exv2-store'], stuck: false });
  await closePanel(page);

  // The next start is an ordinary one, and needs no network.
  await board.hold();
  await server.ctl('/__dead?on=1');
  await server.requests();
  const again = Date.now();
  await page.goto(server.v2);
  await started(page);
  const back = await shellOf(page);
  expect.soft(Date.now() - again < 3500, 'without any waiting').toBe(true);
  expect.soft(back.text, 'the same build, from the device').toBe('stand-in A · release ' + A.release.id);
  expect.soft(back.install, 'nothing was installed').toBe(null);
  expect.soft(back.renewed, 'and nothing deleted').toEqual([]);
  await openPanel(page);
  await until(page, () => /Files of v2\s*\d/.test(document.getElementById('panel').innerText));
  expect.soft(await panelText(page), 'the screen still says that it happened')
    .toMatch(/The browser stopped answering once\s+.*exv2-store · deleted and made anew/);
  expect.soft((await copiedReport(page)).thisLaunch.kind, 'and this start is an ordinary one').toBe('repeat');
  expect.soft(await board.marks(), 'nothing of v2 has asked all caches at once').toEqual(['test-gone-exv2-store-0']);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('a newer build on the server while the store is silent: the store is made anew with the newer build', async ({ context, page, server, seen, tmp }) => {
  const shell = hushedShell(tmp);
  const A = server.build('A', 1000, { shell }), B = server.build('B', 2000, { shell });
  await context.addInitScript(HUSH);
  await server.serve(A);
  await page.goto(server.v2);
  await started(page);
  await settled(page);
  const board = await switchboard(context, server);
  await board.hold();

  // The store is silent, so the page that opens is the server's, and that is the newer build's.
  await server.serve(B);
  await board.hush('exv2-store');
  await page.goto(server.v2);
  await started(page);
  const s = await shellOf(page);
  expect.soft(s.text, 'the build on the server starts').toBe('stand-in B · release ' + B.release.id);
  expect.soft(s.renewed, 'the store was deleted and made anew').toEqual(['exv2-store']);
  expect.soft(s.install, 'and the newer build is stored in it').toMatchObject({ first: false, files: allFiles(B) });
  expect.soft(s.install.stored).toBeUndefined();
  await settled(page);
  expect.soft(await storeOf(page), 'the device notes the newer build, and the one it had before it').toMatchObject({ active: B.release.id, previous: A.release.id, next: null });
  expect.soft((await shellOf(page)).errors, 'none of it is an error of the app').toEqual([]);

  // And starts it from the device from then on.
  await board.hold();
  await server.ctl('/__dead?on=1');
  await page.goto(server.v2);
  await started(page);
  expect.soft((await shellOf(page)).text, 'the newer build starts with no network').toBe('stand-in B · release ' + B.release.id);
  expect.soft(await board.marks(), 'nothing of v2 has asked all caches at once').toEqual(['test-gone-exv2-store-0']);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('a store that stops answering while there is no network is left as it is: when it answers again, the app starts from the device', async ({ context, page, server, seen, tmp }) => {
  const A = server.build('A', 1000, { shell: hushedShell(tmp) });
  await context.addInitScript(HUSH);
  await server.serve(A);
  await page.goto(server.v2);
  await started(page);
  await settled(page);
  const board = await switchboard(context, server);
  await board.hold();
  const had = (await storeOf(page)).files;

  await board.hush('exv2-store');
  await server.ctl('/__dead?on=1');
  const before = Date.now();
  const opened = await page.goto(server.v2).then(() => true, () => false);
  expect.soft(Date.now() - before >= 3900, 'the worker waits four seconds for the store').toBe(true);
  if (opened) {
    // The page itself was still in the browser's own cache. Its script cannot learn which build the server has.
    await failed(page);
    const f = await shellOf(page);
    expect.soft(f.status, 'it says that it could not start').toBe('v2 could not start');
    expect.soft(f.detail, 'and what puts that right').toMatch(/does not answer for the files kept on this device.*Closing the browser completely and opening it again puts that right\./);
    expect.soft(f.silent, 'it has from the worker which cache it is').toEqual(['exv2-store']);
  }
  // Time enough for a second look and a request to delete, if anything made one.
  await sleep(5000);
  expect.soft(await board.marks(), 'the store was not deleted, and nothing asked all caches at once').toEqual(['test-silent-exv2-store']);
  const state = await board.worker();
  expect.soft(state && state.silent, 'the worker knows that the store does not answer').toEqual(['exv2-store']);
  expect.soft(state && state.renewed, 'and has deleted nothing').toEqual([]);

  // Closing the browser brings a silent cache back with everything in it. There is still no network.
  await board.lift('exv2-store');
  for (let i = 0; ; i++) {
    const now = await board.worker();
    if (now && !now.silent.length) break;
    if (i > 100) throw new Error('the worker still takes the store for silent');
    await sleep(100);
  }
  if (opened) {
    // The page had the worker's word that the store is silent, and gets its word that it is not. Here that
    // word comes late, when the Diagnostics screen has already tried to count the files and could not.
    await page.evaluate(() => {
      const send = ServiceWorker.prototype.postMessage;
      ServiceWorker.prototype.postMessage = function (...args) { setTimeout(() => send.apply(this, args), 500); };
    });
    await page.click('#failDetails');
    await until(page, () => /Files of v2\s*\d/.test(document.getElementById('panel').innerText));
    expect.soft(await page.locator('#silentNote').count(), 'the Diagnostics screen no longer says that the store does not answer').toBe(0);
  }
  await server.requests();
  await page.goto(server.v2);
  await started(page);
  const s = await shellOf(page);
  expect.soft(s.text, 'the build starts from the device').toBe('stand-in A · release ' + A.release.id);
  expect.soft(s.install, 'nothing had to be installed').toBe(null);
  expect.soft(s.renewed, 'and nothing was deleted').toEqual([]);
  expect.soft((await storeOf(page)).files, 'every file is still there').toBe(had);
  expect.soft(fetched(await server.requests(), A), 'none of the app\'s files was asked of the network').toEqual([]);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('a store that stops answering when the server cannot say which build it has: nothing is deleted until it can', async ({ context, page, server, seen, tmp }) => {
  const A = server.build('A', 1000, { shell: hushedShell(tmp) });
  await context.addInitScript(HUSH);
  await server.serve(A);
  await page.goto(server.v2);
  await started(page);
  await settled(page);
  const board = await switchboard(context, server);
  await board.hold();
  const had = (await storeOf(page)).files;

  // Both of v2's caches this time. The page and its script arrive from the server, and then the server refuses
  // the list of files. (The server, and not the browser on the test's word: the test browser for WebKit does not
  // refuse a request of a page that a worker answers for. And with an answer, not with a cut connection: see
  // tests/server.mjs.)
  await board.hush('exv2-store');
  await board.hush('exv2-meta');
  await server.ctl('/__refuse?path=' + encodeURIComponent('/v2/release.json'));
  await page.goto(server.v2);
  await failed(page);
  const f = await shellOf(page);
  expect.soft(f.status, 'it says that it could not start').toBe('v2 could not start');
  expect.soft(f.detail, 'and what puts that right').toMatch(/does not answer for the files kept on this device.*Closing the browser completely and opening it again puts that right\./);
  expect.soft(f.silent, 'it has from the worker that the note of the build does not answer, which is as far as the worker got').toEqual(['exv2-meta']);
  expect.soft(await page.isVisible('#actions a[href="../?classic=1"]'), 'the classic app is offered').toBe(true);
  // Time enough for a second look and a request to delete, if anything made one.
  await sleep(3000);
  expect.soft((await shellOf(page)).renewed, 'the page has deleted nothing').toEqual([]);
  expect.soft(await board.marks(), 'both caches are as they were').toEqual(['test-silent-exv2-meta', 'test-silent-exv2-store']);

  // With the connection back, the server says which build it has, and now both are deleted and filled again.
  await server.ctl('/__refuse?path=');
  await page.click('#retry');
  await started(page);
  const s = await shellOf(page);
  expect.soft(s.text, '"Try again" starts the build').toBe('stand-in A · release ' + A.release.id);
  expect.soft(s.renewed, 'both were deleted and made anew').toEqual(['exv2-meta', 'exv2-store']);
  expect.soft(s.install, 'every file was put into the store, and it is not taken for a first install').toMatchObject({ first: false, files: allFiles(A) });
  await settled(page);
  expect.soft(await storeOf(page), 'the build is noted again').toMatchObject({ active: A.release.id, next: null });
  expect.soft((await storeOf(page)).files, 'and the store holds as many files as before').toBe(had);
  expect.soft(await board.marks(), 'the silent ones are the ones that were deleted').toEqual(['test-gone-exv2-meta-0', 'test-gone-exv2-store-0']);
  expect.soft((await shellOf(page)).errors, 'none of it is an error of the app').toEqual([]);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('the connection goes after a silent store was deleted: the page says that the files have to be fetched once more, and "Try again" does that', async ({ context, page, server, seen, tmp }) => {
  const A = server.build('A', 1000, { shell: hushedShell(tmp) });
  await context.addInitScript(HUSH);
  await server.serve(A);
  await page.goto(server.v2);
  await started(page);
  await settled(page);
  const board = await switchboard(context, server);
  await board.hold();
  const had = (await storeOf(page)).files;

  // The server says which build it has, the store is deleted for it, and then one of the files breaks off half way.
  await board.hush('exv2-store');
  await server.ctl('/__drop?path=' + encodeURIComponent(A.release.names['app/app.mjs']));
  await page.goto(server.v2);
  await failed(page);
  const f = await shellOf(page);
  expect.soft(f.status, 'it says what is needed').toBe('v2 needs a connection this once');
  expect.soft(f.detail, 'and why: closing the browser would not bring these files back')
    .toMatch(/stopped answering for the files kept on this device, so they were deleted, and they could not be fetched again.*Open v2 once with a connection\./);
  expect.soft(f.renewed, 'the store was deleted').toEqual(['exv2-store']);
  expect.soft(await board.marks(), 'once').toEqual(['test-gone-exv2-store-0']);
  // The worker has not looked at the store again and still takes it for silent. The page knows better.
  await page.click('#failDetails');
  await until(page, () => /Files of v2\s*\d/.test(document.getElementById('panel').innerText));
  // The screen asks the worker too. This question comes after that one, and half a second more lets the page take the answer in.
  expect.soft((await board.worker()).silent, 'the worker says that the store is silent').toEqual(['exv2-store']);
  await sleep(500);
  expect.soft(await page.textContent('#renewedNote'), 'the Diagnostics screen says where things stand')
    .toMatch(/\(exv2-store\), so v2 deleted it\. The files could not be fetched again yet: open v2 once with a connection\. Your data was not in there\./);
  expect.soft(await page.locator('#silentNote').count(), 'and does not say that closing the browser would help').toBe(0);
  expect.soft((await shellOf(page)).silent, 'no cache counts as silent').toEqual([]);
  await closePanel(page);

  await server.ctl('/__drop?path=');
  await page.click('#retry');
  await started(page);
  const s = await shellOf(page);
  expect.soft(s.text, '"Try again" starts the build').toBe('stand-in A · release ' + A.release.id);
  expect.soft(s.renewed, 'nothing had to be deleted a second time').toEqual([]);
  expect.soft(s.install, 'the files are stored again').toMatchObject({ first: false });
  expect.soft(s.install.stored).toBeUndefined();
  await settled(page);
  expect.soft(await storeOf(page), 'the build is noted as before').toMatchObject({ active: A.release.id, next: null });
  expect.soft((await storeOf(page)).files, 'and the store holds as many files as before').toBe(had);
  expect.soft((await shellOf(page)).errors, 'none of it is an error of the app').toEqual([]);

  await board.hold();
  await server.ctl('/__dead?on=1');
  await page.goto(server.v2);
  await started(page);
  expect.soft((await shellOf(page)).install, 'the next start is from the device').toBe(null);
  expect.soft(await board.marks(), 'nothing of v2 has asked all caches at once').toEqual(['test-gone-exv2-store-0']);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('a store that stops answering while the app is open: the app goes on from the network, and nothing is deleted', async ({ context, page, server, seen, tmp }) => {
  const A = server.build('A', 1000, { shell: hushedShell(tmp) });
  await context.addInitScript(HUSH);
  await server.serve(A);
  await page.goto(server.v2);
  await started(page);
  await settled(page);
  const board = await switchboard(context, server);
  await board.hold();

  await board.hush('exv2-store');
  // The Diagnostics screen asks the store how many files it holds.
  await openPanel(page);
  await page.waitForSelector('#silentNote');
  expect.soft(await page.textContent('#silentNote'), 'it says what puts it right, by itself or by hand')
    .toMatch(/\(exv2-store\)\. Your data is not in there and is not affected\. Until that is put right, v2 runs from the network and cannot start without one\. Closing the browser completely and opening it again puts this right\. So does the next start with a connection: v2 then deletes what does not answer and fetches the files again\./);
  expect.soft(await panelText(page), 'the files are not counted').toMatch(/Files of v2\s+the browser does not answer for them/);
  await closePanel(page);
  // A picture comes through the worker, which waits for the store and then asks the server.
  const picture = Object.keys(A.release.figures.files)[0];
  const before = Date.now();
  expect.soft(await page.evaluate(async url => (await fetch(url)).ok, A.release.figures.base + picture), 'a picture still arrives').toBe(true);
  expect.soft(Date.now() - before >= 3900, 'after the worker has waited four seconds for the store').toBe(true);
  // Time enough for a second look and a request to delete, if anything made one.
  await sleep(3000);
  const s = await shellOf(page);
  expect.soft(s.silent, 'the page knows that the store does not answer').toEqual(['exv2-store']);
  expect.soft(s.renewed, 'and has deleted nothing: no server has said that the files can be fetched again').toEqual([]);
  expect.soft((await board.worker()).renewed, 'nor has the worker').toEqual([]);
  expect.soft(await board.marks(), 'the store is as it was, and nothing asked all caches at once').toEqual(['test-silent-exv2-store']);
  expect.soft(s.errors, 'none of it is an error of the app').toEqual([]);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('a first visit to a device with a store left silent: the store is made anew and the app is installed', async ({ context, page, server, seen, tmp }) => {
  const A = server.build('A', 1000, { shell: hushedShell(tmp) });
  await context.addInitScript(HUSH);
  await server.serve(A);
  const board = await switchboard(context, server);
  // What an install leaves when its page is killed half way: a store, silent, and no note of a build.
  await board.another('exv2-store', '/exercises/v2/_store/half');
  await board.hush('exv2-store');

  const before = Date.now();
  await page.goto(server.v2);
  await started(page);
  const waited = Date.now() - before;
  const s = await shellOf(page);
  expect.soft(s.text, 'the app starts').toBe('stand-in A · release ' + A.release.id);
  expect.soft(waited >= 5900 && waited < 20000, `after four seconds for the store and two more for a second look (${waited} ms)`).toBe(true);
  expect.soft(s.marks.renew - s.marks.installStart >= 3900, 'with no worker to ask yet, the page waited for the store itself').toBe(true);
  expect.soft(s.renewed, 'the store was deleted and made anew').toEqual(['exv2-store']);
  expect.soft(s.install, 'and this is the first install it would have been').toMatchObject({ first: true, files: allFiles(A) });
  expect.soft(s.install.stored).toBeUndefined();
  await settled(page);
  expect.soft(await storeOf(page), 'the build is noted').toMatchObject({ active: A.release.id });
  expect.soft((await shellOf(page)).errors, 'none of it is an error of the app').toEqual([]);

  await board.hold();
  await server.ctl('/__dead?on=1');
  await page.goto(server.v2);
  await started(page);
  expect.soft((await shellOf(page)).install, 'the next start is from the device').toBe(null);
  expect.soft(await board.marks(), 'nothing of v2 has asked all caches at once').toEqual(['test-gone-exv2-store-0']);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('the note of the build is what stops answering: it is made anew, and the files on the device are used', async ({ context, page, server, seen, tmp }) => {
  const A = server.build('A', 1000, { shell: hushedShell(tmp) });
  await context.addInitScript(HUSH);
  await server.serve(A);
  await page.goto(server.v2);
  await started(page);
  await settled(page);
  const board = await switchboard(context, server);
  await board.hold();
  const had = (await storeOf(page)).files;

  await board.hush('exv2-meta');
  await server.requests();
  await page.goto(server.v2);
  await started(page);
  const s = await shellOf(page);
  expect.soft(s.text, 'the same build starts').toBe('stand-in A · release ' + A.release.id);
  expect.soft(s.renewed, 'the cache with the notes was deleted and made anew').toEqual(['exv2-meta']);
  expect.soft(s.install, 'nothing had to be fetched for the store, and it is not taken for a first install').toMatchObject({ first: false, files: 0 });
  expect.soft(fetched(await server.requests(), A), 'the app\'s own files came from the device').not.toEqual(expect.arrayContaining(['app/app.mjs']));
  await settled(page);
  const now = await storeOf(page);
  expect.soft(now, 'the build is noted again').toMatchObject({ active: A.release.id, next: null });
  expect.soft(now.files, 'and the store is as it was').toBe(had);
  expect.soft((await shellOf(page)).errors, 'none of it is an error of the app').toEqual([]);

  await board.hold();
  await server.ctl('/__dead?on=1');
  await page.goto(server.v2);
  await started(page);
  expect.soft((await shellOf(page)).install, 'the next start is from the device').toBe(null);
  expect.soft(await board.marks(), 'only the notes were deleted').toEqual(['test-gone-exv2-meta-0']);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('the copy of the WebAssembly files that Chrome keeps is what stops answering: the worker deletes it, and the files come from the store', async ({ context, page, server, seen, tmp }) => {
  const A = server.build('A', 1000, { shell: hushedShell(tmp) });
  await context.addInitScript(HUSH);
  await server.serve(A);
  await page.goto(server.v2);
  await started(page);
  await settled(page);
  const board = await switchboard(context, server);
  // Only Chrome is given this cache. Elsewhere one is made here, so that the worker asks it.
  await board.tab.evaluate(async () => { window.code = await caches.open('exv2-code'); });
  await board.hold();
  await board.hush('exv2-code');

  // No network: whatever starts, starts from the device.
  await server.ctl('/__dead?on=1');
  const before = Date.now();
  await page.goto(server.v2);
  await started(page);
  const waited = Date.now() - before;
  const s = await shellOf(page);
  expect.soft(s.text, 'the build starts from the store').toBe('stand-in A · release ' + A.release.id);
  expect.soft(waited >= 3900 && waited < 15000, `after four seconds of waiting for the copy (${waited} ms)`).toBe(true);
  expect.soft(s.install, 'it is a start from the device like any other').toBe(null);
  // The worker puts it right by itself, after the answer has gone out.
  for (let i = 0; ; i++) {
    const state = await board.worker();
    if (state && state.renewed.some(r => r.cache === 'exv2-code')) { expect.soft(state.silent, 'and then finds no cache silent').toEqual([]); break; }
    if (i > 100) throw new Error('the worker never deleted the silent cache');
    await sleep(100);
  }
  expect.soft(await board.marks(), 'that cache was deleted, and nothing asked for it through caches.match').toEqual(['test-gone-exv2-code-0']);
  // The page hears of it when the Diagnostics screen asks the worker.
  await openPanel(page);
  await until(page, () => globalThis.__exv2.renewed.length > 0);
  expect.soft((await shellOf(page)).renewed, 'the page has it from the worker').toEqual(['exv2-code']);
  expect.soft(await page.textContent('#renewedNote'), 'and the screen says what it means')
    .toMatch(/\(exv2-code\), so v2 deleted it\. The copy that lets Chrome start faster comes back with the next build\. Your data was not in there\./);
  await closePanel(page);

  const again = Date.now();
  await page.goto(server.v2);
  await started(page);
  expect.soft(Date.now() - again < 3500, 'the next start waits for nothing').toBe(true);
  expect.soft((await shellOf(page)).renewed, 'and what the worker deleted before it is not this visit\'s').toEqual([]);
  expect.soft((await shellOf(page)).errors, 'none of it is an error of the app').toEqual([]);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('a store that is only slow is not deleted', async ({ context, page, server, seen, tmp }) => {
  const A = server.build('A', 1000, { shell: hushedShell(tmp) });
  await context.addInitScript(HUSH);
  await server.serve(A);
  await page.goto(server.v2);
  await started(page);
  await settled(page);
  const board = await switchboard(context, server);
  await board.hold();
  const had = (await storeOf(page)).files;

  await board.hush('exv2-store');
  const opening = page.goto(server.v2);
  // The worker has given up on its first question, and has not deleted anything for it. Then the answer comes.
  for (let i = 0; ; i++) {
    const state = await board.worker();
    if (state && state.silent.includes('exv2-store')) break;
    if (i > 150) throw new Error('the worker never found the store silent');
    await sleep(100);
  }
  await board.lift('exv2-store');
  await opening;
  await started(page);
  const s = await shellOf(page);
  expect.soft(s.text, 'the build starts').toBe('stand-in A · release ' + A.release.id);
  expect.soft(s.renewed, 'nothing was deleted').toEqual([]);
  expect.soft(s.silent, 'and the store counts as answering again').toEqual([]);
  await settled(page);
  expect.soft((await storeOf(page)).files, 'every file is still there').toBe(had);
  expect.soft((await board.worker()).renewed, 'the worker deleted nothing either').toEqual([]);
  expect.soft(await board.marks(), 'no cache was deleted, and nothing asked all caches at once').toEqual([]);
  expect.soft((await shellOf(page)).errors, 'none of it is an error of the app').toEqual([]);

  await server.ctl('/__dead?on=1');
  await page.goto(server.v2);
  await started(page);
  expect.soft((await shellOf(page)).install, 'the next start is from the device').toBe(null);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('silent caches that are not v2\'s, the classic app\'s and another site\'s: v2 installs all the same and deletes neither', async ({ context, page, server, seen, tmp }) => {
  const A = server.build('A', 1000, { shell: hushedShell(tmp) });
  await context.addInitScript(HUSH);
  await server.serve(A);
  const board = await switchboard(context, server);
  const figure = Object.keys(A.release.figures.files)[0];
  await board.another('exercises-v100', '/exercises/img/gen/' + figure);
  await board.another('another-app');
  await board.hush('exercises-v100');
  await board.hush('another-app');

  const before = Date.now();
  await page.goto(server.v2);
  await started(page);
  expect.soft(Date.now() - before < 3500, 'the start waits for neither').toBe(true);
  expect.soft((await shellOf(page)).install, 'and is a first install like any other').toMatchObject({ first: true, files: allFiles(A) });
  // The pictures come after the start. The classic app's cache is asked for its copy of them, once, and not again.
  await settled(page);
  // A second look takes two seconds more, and after it a cache of v2 would be deleted.
  await sleep(3000);
  const s = await shellOf(page);
  expect.soft(s.silent, 'the page knows that the classic app\'s cache does not answer').toEqual(['exercises-v100']);
  expect.soft(s.renewed, 'and has deleted nothing').toEqual([]);
  expect.soft(s.figuresStored.files, 'every picture was stored all the same').toBe(Object.keys(A.release.figures.files).length + Object.keys(A.release.thumbs.files).length);
  expect.soft(s.errors, 'none of it is an error of the app').toEqual([]);
  expect.soft(await board.marks(), 'both caches are as they were, and nothing asked all caches at once').toEqual(['test-silent-another-app', 'test-silent-exercises-v100']);
  expect.soft(await board.has('exercises-v100') && await board.has('another-app'), 'and both are still there').toBe(true);
  await openPanel(page);
  const note = await page.textContent('#silentNote');
  expect.soft(note, 'the Diagnostics screen names the cache and says what puts it right').toMatch(/\(exercises-v100\)\..*Closing the browser completely and opening it again puts this right\./);
  expect.soft(note, 'and does not say that v2 runs from the network, because it does not').not.toMatch(/runs from the network/);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('another site has asked all caches at once while one was silent: v2 runs from the network and says what puts it right', async ({ context, page, server, seen, tmp }) => {
  const A = server.build('A', 1000, { shell: hushedShell(tmp) });
  await context.addInitScript(HUSH);
  await server.serve(A);
  await page.goto(server.v2);
  await started(page);
  await settled(page);
  const board = await switchboard(context, server);
  await board.hold();

  // A silent cache by itself does not hold v2 up. The other site's question does.
  await openPanel(page);
  await until(page, () => /Files of v2\s*\d/.test(document.getElementById('panel').innerText));
  await board.another('another-app');
  await board.hush('another-app');
  await board.askAll();
  await until(board.tab, async () => (await globalThis.__hush.names()).includes('test-poison'));

  // The page that is open knows nothing of it yet. "Remove v2" finds out: the
  // browser still lists the caches, and does not answer the request to delete one.
  await page.click('#removeV2');
  await page.waitForSelector('#notRemoved');
  expect.soft(await page.textContent('#notRemoved'), 'it says why it removed nothing')
    .toMatch(/Nothing was removed\. The browser does not answer for what is kept at this address right now.*remove v2 then\./);
  expect.soft(await leftAlone(page), 'and nothing of v2 is gone, half or whole').toEqual({ worker: true, settings: true, gone: false });
  expect.soft((await board.marks()).filter(name => name.startsWith('test-gone-')), 'no cache was deleted').toEqual([]);
  await closePanel(page);

  await server.requests();
  const before = Date.now();
  await page.goto(server.v2);
  await started(page);
  const waited = Date.now() - before;
  const s = await shellOf(page);
  expect.soft(s.text, 'the build on the server starts').toBe('stand-in A · release ' + A.release.id);
  expect.soft(waited >= 3900 && waited < 25000, `after waiting for the caches (${waited} ms)`).toBe(true);
  expect.soft(s.stuck, 'the page knows that no cache of this address answers').toBe(true);
  expect.soft(s.renewed, 'nothing could be deleted').toEqual([]);
  expect.soft(s.install, 'and nothing was stored').toMatchObject({ stored: false, first: false, files: 0 });
  expect.soft(fetched(await server.requests(), A), 'the app\'s files came over the network')
    .toEqual(expect.arrayContaining(['app/app.mjs', 'app/label.mjs']));
  await until(page, () => !!globalThis.__exv2.update);
  const later = await shellOf(page);
  expect.soft(later.update.result, 'the look for a newer build needs no store to say "none"').toBe('current');
  expect.soft(later.errors, 'none of it is an error of the app').toEqual([]);

  await openPanel(page);
  await until(page, () => /does not answer for them/.test(document.getElementById('panel').textContent));
  const text = await panelText(page);
  expect.soft(text, 'the start is named for what it was').toMatch(/This launch\s+from the network: the store on this device does not answer/);
  expect.soft(text, 'the files are not counted').toMatch(/Files of v2\s+the browser does not answer for them/);
  expect.soft(await page.textContent('#silentNote'), 'and it says what to do')
    .toMatch(/stopped answering for everything kept at this address\..*Until the browser has been closed completely and opened again, v2 runs from the network/s);
  const report = await copiedReport(page);
  expect.soft(report, 'the report says it').toMatchObject({ stuck: true, renewed: [] });
  expect.soft(report.thisLaunch.kind, 'and the kind of start').toBe('from the network');
  expect.soft(report.launches[report.launches.length - 1], 'the list of starts has it as one that is not a start from the device').toMatchObject({ kind: 'from the network', release: A.release.id });
  expect.soft(report.gate.measured.silent, 'and it is kept for a report that is copied later').toMatchObject({ stuck: true });

  // "Remove v2" still cannot take the files away. It says so at once, and removes nothing.
  await page.click('#removeV2');
  await page.waitForSelector('#notRemoved');
  expect.soft(await leftAlone(page), '"Remove v2" removes nothing, half or whole').toEqual({ worker: true, settings: true, gone: false });
  expect.soft((await board.marks()).filter(name => name.startsWith('test-gone-')), 'no cache was deleted').toEqual([]);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

// ————— the real thing —————
// A page of the app is ended, as a phone does when it runs short of memory,
// while it writes to the store without pause. Chromium then leaves the store
// silent about once in four tries on a build machine. Fifteen tries, and if
// it has not by then, there is nothing to check: the test is then reported
// as skipped, with that reason, and not as passed.
async function reallySilent(context, server, A) {
  let page = await context.newPage();
  await page.goto(server.v2);
  await started(page);
  await settled(page);
  const probe = await context.newPage();
  await probe.goto(server.origin + '/elsewhere');
  const storeAnswers = () => probe.evaluate(() => Promise.race([
    caches.open('exv2-store').then(store => store.keys()).then(() => true),
    new Promise(resolve => setTimeout(() => resolve(false), 1500)),
  ]));

  let silent = false, tries = 0;
  while (!silent && tries < 15) {
    tries++;
    await page.evaluate(() => {
      (async () => {
        const store = await caches.open('exv2-store');
        const write = async n => { for (let i = 0; ; i++) await store.put(new URL('_store/test-' + n + '-' + (i % 40), location.href).href, new Response(new Uint8Array(12000))); };
        for (let n = 0; n < 4; n++) write(n);
      })();
    });
    await sleep(120 + 30 * (tries % 6));
    const cdp = await context.newCDPSession(page);
    const crashed = new Promise(resolve => page.once('crash', resolve));
    cdp.send('Page.crash').catch(() => {});
    await crashed;
    await page.close().catch(() => {});
    silent = !(await storeAnswers());
    page = await context.newPage();
    if (!silent) { await page.goto(server.v2); await started(page); }
  }
  if (!silent) {
    console.log(`Chromium did not leave the store silent in ${tries} tries.`);
    test.skip(true, `Chromium did not leave the store silent in ${tries} tries, so there was nothing to check`);
  }
  console.log(`Chromium left the store silent at try ${tries}.`);
  return { page, probe, storeAnswers };
}

test('Chromium: a page ended while it writes can leave the store silent, and the app deletes it, fetches the files again and starts', async ({ context, server, seen, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium is known to do this');
  const A = server.build('A', 1000);
  await server.serve(A);
  const { page, storeAnswers } = await reallySilent(context, server, A);

  const before = Date.now();
  await page.goto(server.v2);
  await started(page);
  const waited = Date.now() - before;
  const s = await shellOf(page);
  expect.soft(s.text, 'the app starts').toBe('stand-in A · release ' + A.release.id);
  expect.soft(waited >= 5900 && waited < 25000, `after four seconds for the store and two more for a second look (${waited} ms)`).toBe(true);
  expect.soft(s.renewed, 'the store was deleted and made anew').toEqual(['exv2-store']);
  expect.soft(s.silent, 'no cache is silent any more').toEqual([]);
  expect.soft(s.stuck, 'nor the address as a whole').toBe(false);
  expect.soft(s.install, 'and every file was put into the new store').toMatchObject({ first: false, files: allFiles(A) });
  expect.soft(await storeAnswers(), 'the store answers another page again').toBe(true);
  await settled(page);
  expect.soft(await storeOf(page), 'the build is noted as before').toMatchObject({ active: A.release.id, next: null });
  expect.soft((await shellOf(page)).errors, 'it is not an error of the app').toEqual([]);

  // What was fetched is on the device: the next start needs no network.
  await server.ctl('/__dead?on=1');
  const again = Date.now();
  await page.goto(server.v2);
  await started(page);
  const back = await shellOf(page);
  expect.soft(Date.now() - again < 3500, 'the next start waits for nothing').toBe(true);
  expect.soft(back.install, 'and comes from the device').toBe(null);
  expect.soft(back.text).toBe('stand-in A · release ' + A.release.id);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('Chromium: one question to all caches while the store is silent, and no cache of the address answers any more', async ({ context, server, seen, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium is known to do this');
  const A = server.build('A', 1000);
  await server.serve(A);
  const { page, probe } = await reallySilent(context, server, A);

  // Another site's worker, as most are written. v2 itself never asks this.
  await probe.evaluate(() => { caches.match('/exercises/anything'); });
  await sleep(300);

  const before = Date.now();
  await page.goto(server.v2);
  await started(page);
  const waited = Date.now() - before;
  const s = await shellOf(page);
  expect.soft(s.text, 'the app starts all the same, from the network').toBe('stand-in A · release ' + A.release.id);
  expect.soft(waited >= 3900 && waited < 30000, `after waiting for the caches (${waited} ms)`).toBe(true);
  expect.soft(s.stuck, 'the page knows that no cache of this address answers').toBe(true);
  expect.soft(s.renewed, 'nothing could be deleted').toEqual([]);
  expect.soft(s.install, 'and nothing was stored').toMatchObject({ stored: false, files: 0 });
  await until(page, () => !!globalThis.__exv2.update);
  expect.soft((await shellOf(page)).errors, 'it is not an error of the app').toEqual([]);
  await openPanel(page);
  await until(page, () => /does not answer for them/.test(document.getElementById('panel').textContent));
  expect.soft(await page.textContent('#silentNote'), 'the Diagnostics screen says what puts it right')
    .toMatch(/Until the browser has been closed completely and opened again/);
  await page.click('#removeV2');
  await page.waitForSelector('#notRemoved');
  expect.soft(await leftAlone(page), '"Remove v2" removes nothing').toEqual({ worker: true, settings: true, gone: false });
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});
