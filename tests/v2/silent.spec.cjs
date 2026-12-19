// A cache that stops answering.
//
// Chromium can leave a cache without an answer until the browser is closed:
// the process of a page ends while one of its writes is on the way, and every
// later question to that cache waits behind the write that never finishes
// (docs/rewrite/M2.md, "A cache that stops answering"). The shell must not
// wait with it: the worker and the page give a cache four seconds, then go to
// the network, and nothing of v2 asks the browser to delete such a cache.

const fs = require('node:fs');
const path = require('node:path');
const { test, expect, REPO, sleep, until, started, settled, shellOf, storeOf, fetched, closePanel, openPanel, panelText, copiedReport,
  workerOf } = require('./support.cjs');

// ————— a cache made silent on purpose —————
// Chromium's own way there is a matter of luck (the last test below), and
// WebKit is not known to have one. So the tests switch a cache off by hand:
// while a cache named "test-silent-<name>" exists, the cache <name> answers
// nothing, in every page and in the worker. How that looks is taken from
// Chromium: the cache still opens, every question to it waits, and so does a
// question to all caches at once. Asking to delete it is what a page must
// never do, because in Chromium that holds up every cache of the address from
// then on. Here the request is written down instead.
// The switch is put on the prototype, where it stays. A function hung on the
// "caches" object itself is gone in WebKit as soon as nothing else refers to
// that object and memory is tidied.
const HUSH = `(() => {
  if (!globalThis.caches) return;
  const all = CacheStorage.prototype;
  const real = { open: all.open, has: all.has, match: all.match, delete: all.delete, keys: all.keys };
  const hushed = name => real.has.call(caches, "test-silent-" + name);
  const answering = async name => { while (await hushed(name)) await new Promise(r => setTimeout(r, 50)); };
  all.open = async function (name) {
    return new Proxy(await real.open.call(this, name), {
      get(cache, key) {
        const value = cache[key];
        return typeof value !== "function" ? value : async (...args) => { await answering(name); return value.apply(cache, args); };
      },
    });
  };
  all.match = async function (request, options = {}) {
    for (const name of options.cacheName ? [options.cacheName] : await real.keys.call(this)) await answering(name);
    return real.match.call(this, request, options);
  };
  all.delete = async function (name) {
    if (await hushed(name)) { globalThis.__askedToDelete = (globalThis.__askedToDelete || []).concat(name); return new Promise(() => {}); }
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

// A tab of this origin that is not v2. It holds the switch, and it holds
// v2's caches open: WebKit's test browser keeps a profile in memory, and
// there a cache that nothing has open forgets what is in it.
async function switchboard(context, server) {
  const tab = await context.newPage();
  await tab.goto(server.origin + '/switchboard');
  return {
    hold: () => tab.evaluate(async () => { window.held = await Promise.all((await caches.keys()).map(name => caches.open(name))); }),
    hush: name => tab.evaluate(async name => { (window.switches = window.switches || {})[name] = await caches.open('test-silent-' + name); }, name),
    lift: name => tab.evaluate(name => caches.delete('test-silent-' + name), name),
    // Whether the caches of this address still answer at all.
    answers: () => tab.evaluate(() => Promise.race([caches.keys().then(() => true), new Promise(r => setTimeout(() => r(false), 2000))])),
  };
}

// Until the worker has had its answer and asks the store again.
async function workerHears(page) {
  for (let i = 0; i < 100; i++) {
    const state = await workerOf(page);
    if (state && state.silent.length === 0) return;
    await sleep(100);
  }
  throw new Error('the worker still finds a cache silent');
}
// The note of which build is served, read from its own cache (which answers).
const servedBuild = page => page.evaluate(async () => {
  const read = async name => {
    const hit = await (await caches.open('exv2-meta')).match(new URL('_meta/' + name + '.json', location.href).href);
    return hit ? (await hit.json()).id : null;
  };
  return { active: await read('active'), next: await read('next') };
});
const leftAlone = page => page.evaluate(async () => ({
  worker: (await navigator.serviceWorker.getRegistrations()).some(r => r.scope.endsWith('/v2/')),
  settings: Object.keys(localStorage).some(k => k.startsWith('exv2.')),
  caches: (await caches.keys()).filter(k => k.startsWith('exv2-')).sort(),
  askedToDelete: globalThis.__askedToDelete || null,
  gone: !!globalThis.__exv2.removed,
}));

test('a store that stops answering: the app starts from the network, says so, and goes back to the store when it answers', async ({ context, page, server, seen, tmp }) => {
  const A = server.build('A', 1000, { shell: hushedShell(tmp) });
  await context.addInitScript(HUSH);
  await server.serve(A);
  await page.goto(server.v2);
  await started(page);
  await settled(page);
  const board = await switchboard(context, server);
  await board.hold();

  await board.hush('exv2-store');
  await server.requests();
  const before = Date.now();
  await page.goto(server.v2);
  await started(page);
  const waited = Date.now() - before;
  const s = await shellOf(page);
  expect.soft(s.text, 'the same build starts').toBe('stand-in A · release ' + A.release.id);
  expect.soft(waited >= 3900 && waited < 12000, `after four seconds of waiting for the store (${waited} ms)`).toBe(true);
  // The page and its start script may come from the browser's own cache, and
  // the WebAssembly file from Chrome's copy of it, which is another cache.
  expect.soft(fetched(await server.requests(), A), 'the app\'s files come over the network this once')
    .toEqual(expect.arrayContaining(['app/app.mjs', 'app/label.mjs']));
  expect.soft(s.controlled, 'the worker still answers for the page').toBe(true);
  expect.soft(s.silent, 'the page has it from the worker which cache is silent, and does not wait for it again').toEqual(['exv2-store']);
  expect.soft(s.install, 'the server said which build to run, and nothing of it was stored').toMatchObject({ stored: false, first: false, files: 0 });
  // The work after the first frame gives up on the store at once, and the look for a newer build still happens.
  await until(page, () => !!globalThis.__exv2.update);
  const later = await shellOf(page);
  expect.soft(later.update.result, 'the look for a newer build needs no store to say "none"').toBe('current');
  expect.soft(later.errors, 'a silent store is not an error of the app').toEqual([]);

  // The Diagnostics screen says it, and the report carries it.
  await openPanel(page);
  await until(page, () => /does not answer for them/.test(document.getElementById('panel').textContent));
  const text = await panelText(page);
  expect.soft(text, 'the start is named for what it was').toMatch(/This launch\s+from the network: the store on this device does not answer/);
  expect.soft(text, 'the files are not counted').toMatch(/Files of v2\s+the browser does not answer for them/);
  expect.soft(text, 'and it says what to do').toMatch(/The browser has stopped answering for what is kept on this device \(exv2-store\)\..*Closing the browser completely and opening it again puts this right\./s);
  const report = await copiedReport(page);
  expect.soft(report.silent, 'the report names the cache').toEqual(['exv2-store']);
  expect.soft(report.thisLaunch.kind, 'and the kind of start').toBe('from the network');
  expect.soft(report.launches[report.launches.length - 1], 'the list of starts has it as one that is not a start from the device').toMatchObject({ kind: 'from the network', release: A.release.id });
  expect.soft(report.gate.measured.silent.caches, 'and it is kept for a report that is copied later').toEqual(['exv2-store']);

  // "Remove v2" must not ask the browser to delete a cache that is silent.
  await page.click('#removeV2');
  await page.waitForSelector('#notRemoved');
  expect.soft(await page.textContent('#notRemoved'), 'it says why it removed nothing')
    .toMatch(/Nothing was removed\. The browser does not answer for v2's files right now \(exv2-store\).*remove v2 then\./);
  const left = await leftAlone(page);
  expect.soft(left, 'and nothing of v2 is gone, half or whole').toMatchObject({ worker: true, settings: true, askedToDelete: null, gone: false });
  expect.soft(left.caches, 'its caches are all there').toEqual(expect.arrayContaining(['exv2-meta', 'exv2-store']));
  await closePanel(page);

  // The store answers again.
  await board.lift('exv2-store');
  await until(page, () => globalThis.__exv2.silent.length === 0);
  await workerHears(page);
  await server.requests();
  await page.goto(server.v2);
  await started(page);
  await settled(page);
  const back = await shellOf(page);
  expect.soft(back.text, 'the next start is the same build').toBe('stand-in A · release ' + A.release.id);
  expect.soft(fetched(await server.requests(), A), 'from the device again').toEqual([]);
  expect.soft(back.silent, 'and no cache is silent').toEqual([]);
  await openPanel(page);
  await until(page, () => /Files of v2\s*\d/.test(document.getElementById('panel').innerText));
  expect.soft(await panelText(page), 'the screen still says that it happened').toMatch(/The browser stopped answering once\s+.*exv2-store/);
  expect.soft((await copiedReport(page)).thisLaunch.kind, 'and this start is an ordinary one').toBe('repeat');
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('a newer build on the server while the store is silent: it runs from the network, and the device keeps what it had', async ({ context, page, server, seen, tmp }) => {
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
  expect.soft(s.install, 'and is not stored').toMatchObject({ stored: false, first: false, files: 0 });
  expect.soft(await servedBuild(page), 'the device still notes the build it has, and none as waiting').toEqual({ active: A.release.id, next: null });
  await until(page, () => !!globalThis.__exv2.update);
  expect.soft((await shellOf(page)).errors, 'none of it is an error of the app').toEqual([]);
  await openPanel(page);
  expect.soft(await panelText(page), 'the Diagnostics screen says where this start came from').toMatch(/This launch\s+from the network: the store on this device does not answer/);
  await closePanel(page);

  // The store answers again: the device starts what it has, and fetches the newer build the ordinary way.
  await board.lift('exv2-store');
  await until(page, () => globalThis.__exv2.silent.length === 0);
  await workerHears(page);
  await page.goto(server.v2);
  await started(page);
  expect.soft((await shellOf(page)).text, 'the build on the device starts').toBe('stand-in A · release ' + A.release.id);
  await until(page, () => !!globalThis.__exv2.waiting);
  expect.soft((await storeOf(page)), 'and the newer one is downloaded and left waiting').toMatchObject({ active: A.release.id, next: B.release.id });
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('a first visit to a device whose store does not answer: the app runs from the network and notes nothing', async ({ context, page, server, seen, tmp }) => {
  const A = server.build('A', 1000, { shell: hushedShell(tmp) });
  await context.addInitScript(HUSH);
  await server.serve(A);
  const board = await switchboard(context, server);
  await board.hush('exv2-store');

  const before = Date.now();
  await page.goto(server.v2);
  await started(page);
  const waited = Date.now() - before;
  const s = await shellOf(page);
  expect.soft(s.text, 'the app starts').toBe('stand-in A · release ' + A.release.id);
  expect.soft(waited >= 3900 && waited < 12000, `after four seconds of waiting for the store (${waited} ms)`).toBe(true);
  expect.soft(s.install, 'nothing is stored').toMatchObject({ stored: false, first: true, files: 0 });
  expect.soft(s.silent, 'and the page knows why').toEqual(['exv2-store']);
  expect.soft(await servedBuild(page), 'no build is noted as being on this device').toEqual({ active: null, next: null });
  await until(page, () => !!globalThis.__exv2.update);
  expect.soft((await shellOf(page)).errors, 'none of it is an error of the app').toEqual([]);

  // Once the store answers, the next visit is an ordinary first install.
  await board.lift('exv2-store');
  await until(page, () => globalThis.__exv2.silent.length === 0);
  await page.reload();
  await started(page);
  await settled(page);
  const again = await shellOf(page);
  expect.soft(again.install, 'the next visit installs it').toMatchObject({ first: true });
  expect.soft(again.install.stored, 'into the store').toBeUndefined();
  expect.soft(await storeOf(page), 'and notes it').toMatchObject({ active: A.release.id });
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

// The real thing. A page of the app is ended, as a phone does when it runs
// short of memory, while it writes to the store without pause. Chromium then
// leaves the store silent about once in four tries on a build machine; if it
// has not after fifteen, the test says so and checks nothing.
test('Chromium: a page ended while it writes can leave the store silent, and the app still starts', async ({ context, server, seen, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium is known to do this');
  const A = server.build('A', 1000);
  await server.serve(A);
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
    test.info().annotations.push({ type: 'note', description: `Chromium did not leave the store silent in ${tries} tries, so nothing was checked.` });
    console.log(`Chromium did not leave the store silent in ${tries} tries.`);
    return;
  }
  console.log(`Chromium left the store silent at try ${tries}.`);

  const before = Date.now();
  await page.goto(server.v2);
  await started(page);
  const waited = Date.now() - before;
  const s = await shellOf(page);
  expect.soft(s.text, 'the app starts').toBe('stand-in A · release ' + A.release.id);
  expect.soft(waited >= 3900 && waited < 15000, `after four seconds of waiting for the store (${waited} ms)`).toBe(true);
  expect.soft(s.silent, 'and knows which cache is silent').toEqual(['exv2-store']);
  await until(page, () => !!globalThis.__exv2.update);
  expect.soft((await shellOf(page)).errors, 'it is not an error of the app').toEqual([]);
  await openPanel(page);
  await until(page, () => /does not answer for them/.test(document.getElementById('panel').textContent));
  expect.soft(await panelText(page), 'the Diagnostics screen says so').toMatch(/This launch\s+from the network: the store on this device does not answer/);

  // The one thing that would make it worse: asking the browser to delete that cache.
  await page.click('#removeV2');
  await page.waitForSelector('#notRemoved');
  expect.soft(await probe.evaluate(() => Promise.race([caches.keys().then(names => names.includes('exv2-store')), new Promise(r => setTimeout(() => r('no answer'), 2000))])),
    '"Remove v2" leaves it alone, and the other caches of this address still answer').toBe(true);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});
