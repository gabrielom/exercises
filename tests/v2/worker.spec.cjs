// The worker and the page across builds: a device that installed milestone 0
// meets the first release of milestone 2; a worker that the browser restarted
// has forgotten which window runs which build; and a page arrives that belongs
// neither to the store nor to the server.

const fs = require('node:fs');
const path = require('node:path');
const { test, expect, REPO, until, started, failed, settled, shellOf, storeOf, lateOf, checkForUpdate, closePanel, served } = require('./support.cjs');

// What a page's worker says about itself. Milestone 0's does not say "worker".
const workerOf = page => page.evaluate(() => new Promise(resolve => {
  const channel = new MessageChannel();
  channel.port1.onmessage = e => resolve(e.data);
  setTimeout(() => resolve(null), 3000);
  navigator.serviceWorker.controller.postMessage({ type: 'state' }, [channel.port2]);
}));

// The browser looks for a new worker file at the next visit; here it is told
// to look now. Resolves when the new worker answers for the page. (Asking the
// old worker how far things are would keep it busy, and a busy worker is not
// replaced.)
const newWorker = page => page.evaluate(() => new Promise((resolve, reject) => {
  navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true });
  navigator.serviceWorker.getRegistration().then(reg => reg.update()).catch(reject);
}));

// The browser stops a worker that has nothing to do, and with it goes what the
// worker kept in memory. Chromium lets a test do the same.
async function stopWorkers(context, page) {
  const cdp = await context.newCDPSession(page);
  await cdp.send('ServiceWorker.enable');
  await cdp.send('ServiceWorker.stopAllWorkers');
  await cdp.detach();
}

// A device with milestone 0 installed and running in a window.
async function milestone0(page, server) {
  const old = server.buildM0('A', 1000);
  await server.serve(old);
  await page.goto(server.v2);
  await started(page);
  await until(page, () => !!globalThis.__exv2.figuresStored && !!globalThis.__exv2.checked);
  return old;
}

test('an installed milestone 0 updates to milestone 2, and its open window keeps working', async ({ context, page: one, server, seen, browserName }) => {
  const old = await milestone0(one, server);
  expect((await shellOf(one)).text, 'milestone 0 runs, from its own shell').toBe('stand-in A · release ' + old.release.id);
  expect((await workerOf(one)).worker, 'under its own worker').toBeUndefined();

  // The site moves on to milestone 2, and with it the worker file.
  const B = server.build('B', 2000);
  await server.serve(B);
  await newWorker(one);
  expect((await workerOf(one)).worker, 'the new worker takes over the open window').toBe(2);
  expect.soft(await lateOf(one), 'the old page still gets its own files from the new worker').toBe('A');

  // The old page looks for an update, as it does by itself, and finds a
  // release whose files have other names than it has ever seen.
  await checkForUpdate(one);
  await until(one, () => !!globalThis.__exv2.waiting);
  expect.soft(await storeOf(one), 'the old page downloads the new release and leaves it waiting').toMatchObject({ active: old.release.id, next: B.release.id });
  await closePanel(one);

  const two = await context.newPage();
  await two.goto(server.v2);
  await started(two);
  const t = await shellOf(two);
  expect.soft(t.text, 'the next launch starts milestone 2').toBe('stand-in B · release ' + B.release.id);
  expect.soft(t.values.standin, 'with everything the app is given').toMatchObject({ label: 'B', wasm: 7, fonts: 2 });
  expect.soft(await storeOf(two), 'the milestone 0 release is remembered as the one before').toMatchObject({ active: B.release.id, next: null, previous: old.release.id });
  expect.soft(await lateOf(two), 'the new window gets the new build\'s files').toBe('B');
  expect.soft(await lateOf(one), 'the old window, still open, keeps getting the old build\'s').toBe('A');
  if (browserName === 'chromium') {
    await stopWorkers(context, one);
    expect.soft(await one.evaluate(() => import('./app/late.mjs?again').then(m => m.late)), 'even after the worker was restarted').toBe('A');
  }

  // From here on it is a milestone 2 device like any other.
  await settled(two);
  const C = server.build('C', 3000);
  await server.serve(C);
  await checkForUpdate(two);
  await until(two, () => !!globalThis.__exv2.waiting);
  await two.reload();
  await started(two);
  expect.soft((await shellOf(two)).text, 'and updates again').toBe('stand-in C · release ' + C.release.id);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('milestone 2 also starts under a milestone 0 worker that has not been replaced yet', async ({ context, page: one, server, tmp, seen }) => {
  const old = await milestone0(one, server);
  // The new release is on the server, but the worker file the browser gets is
  // still the old one (a cache between the server and the device, say).
  const B = server.build('B', 2000);
  const mixed = { ...B, dir: path.join(tmp, 'v2-B-old-worker') };
  fs.cpSync(B.dir, mixed.dir, { recursive: true });
  fs.copyFileSync(path.join(REPO, 'tests', 'fixtures', 'm0', 'sw.js'), path.join(mixed.dir, 'sw.js'));
  await server.serve(mixed);
  await checkForUpdate(one);
  await until(one, () => !!globalThis.__exv2.waiting);
  await one.close();

  const two = await context.newPage();
  await two.goto(server.v2);
  await started(two);
  expect.soft((await workerOf(two)).worker, 'the old worker is still the one answering').toBeUndefined();
  const t = await shellOf(two);
  expect.soft(t.text, 'and the new build starts under it').toBe('stand-in B · release ' + B.release.id);
  expect.soft(t.values.standin, 'with everything the app is given').toMatchObject({ label: 'B', wasm: 7, fonts: 2 });
  expect.soft(await lateOf(two)).toBe('B');
  await settled(two);
  expect.soft((await shellOf(two)).errors, 'nothing went wrong in the shell').toEqual([]);

  // With no network, still under the old worker.
  await server.ctl('/__dead?on=1');
  await two.reload();
  await started(two);
  expect.soft((await shellOf(two)).text, 'it starts with no network as well').toBe('stand-in B · release ' + B.release.id);
  await server.ctl('/__dead?on=0');

  // Then the new worker file gets through.
  await server.serve(B);
  await newWorker(two);
  expect((await workerOf(two)).worker, 'the new worker takes over').toBe(2);
  expect.soft(await lateOf(two), 'the running page keeps its files').toBe('B');
  await two.reload();
  await started(two);
  expect.soft((await shellOf(two)).text, 'and the next start is the same build under the new worker').toBe('stand-in B · release ' + B.release.id);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('a restarted worker still hands every window the files of its own build', async ({ context, page: one, server, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium lets a test stop the worker');
  const A = server.build('A', 1000), B = server.build('B', 2000), C = server.build('C', 3000);
  await server.serve(A);
  await one.goto(server.v2);
  await started(one);
  await settled(one);
  await server.serve(B);
  await checkForUpdate(one);
  await until(one, () => !!globalThis.__exv2.waiting);
  await closePanel(one);
  const two = await context.newPage();
  await two.goto(server.v2);
  await started(two);
  expect((await storeOf(two)).previous, 'one window runs the build before, the other the current one').toBe(A.release.id);

  await stopWorkers(context, one);
  // Nothing in the worker's memory says which window runs which build now.
  // The names of the files say it.
  expect.soft(await lateOf(one), 'the older window gets the older build\'s file').toBe('A');
  expect.soft(await lateOf(two), 'the newer window gets the newer build\'s').toBe('B');
  expect.soft(await one.evaluate(async name => (await (await fetch(name)).text()).includes('"A"'), served(A, 'app/label.mjs')), 'also for a file the page asks for again').toBe(true);
  expect.soft((await workerOf(one)).pages, 'the worker had indeed forgotten its windows').toBe(0);

  // Two builds on, the oldest build's files are gone from the device. A window
  // that is still running it has to be opened again; it is not handed another
  // build's file in the meantime.
  await settled(two);
  await server.serve(C);
  await checkForUpdate(two);
  await until(two, () => !!globalThis.__exv2.waiting);
  await two.reload();
  await started(two);
  await stopWorkers(context, one);
  const late = await one.evaluate(() => import('./app/late.mjs?once-more').then(m => m.late, e => 'failed'));
  expect.soft(late, 'a window two builds behind gets its own file or none, never another build\'s').toMatch(/^(A|failed)$/);
  await one.reload();
  await started(one);
  expect.soft((await shellOf(one)).text, 'and opened again, it runs the current build').toBe('stand-in C · release ' + C.release.id);
});

test('a page from some cache that matches nothing: the app is opened again, once, and starts what the server has', async ({ page, context, server, tmp }) => {
  // The server has B. What arrives is A's page and A's start script.
  const A = server.build('A', 1000);
  const stale = path.join(tmp, 'stale-shell');
  fs.cpSync(path.join(REPO, 'shell'), stale, { recursive: true });
  fs.appendFileSync(path.join(stale, 'boot.js'), '\n// An older start script.\n');
  const old = server.build('old', 500, { shell: stale }), B = server.build('B', 2000);
  expect(served(old, 'boot.js'), 'the two builds have different start scripts').not.toBe(served(B, 'boot.js'));
  await server.serve(B);
  let stalePages = 0;
  await context.route(url => url.href === server.v2, route => { stalePages++; return route.fulfill({ path: path.join(old.dir, 'index.html'), contentType: 'text/html; charset=utf-8' }); });
  await context.route('**/' + served(old, 'boot.js'), route => route.fulfill({ path: path.join(old.dir, served(old, 'boot.js')), contentType: 'text/javascript; charset=utf-8' }));
  await page.goto(server.v2);
  await started(page);
  const s = await shellOf(page);
  expect.soft(s.text, 'it ends up running the server\'s build').toBe('stand-in B · release ' + B.release.id);
  expect.soft(stalePages, 'the stale page was shown once').toBe(1);
  expect.soft(page.url(), 'and the app was opened again by an address no cache has seen').toMatch(/\/v2\/\?again=\d+$/);
  expect.soft(await page.evaluate(() => sessionStorage.getItem('exv2.again')), 'the count of such tries is cleared once it starts').toBeNull();
  expect.soft(A.release.id).not.toBe(B.release.id);
});

test('if opening again brings the same wrong page, it stops and says so', async ({ page, context, server, tmp }) => {
  const stale = path.join(tmp, 'stale-shell');
  if (!fs.existsSync(stale)) {
    fs.cpSync(path.join(REPO, 'shell'), stale, { recursive: true });
    fs.appendFileSync(path.join(stale, 'boot.js'), '\n// An older start script.\n');
  }
  const old = server.build('old', 500, { shell: stale }), B = server.build('B', 2000);
  await server.serve(B);
  // Every way of opening the app brings the old page: the worker is kept out,
  // so that the test can stand between the browser and the server.
  await context.addInitScript(() => { navigator.serviceWorker.register = () => Promise.reject(new Error('no worker in this test')); });
  await context.route(url => url.pathname.endsWith('/v2/'), route => route.fulfill({ path: path.join(old.dir, 'index.html'), contentType: 'text/html; charset=utf-8' }));
  await context.route('**/' + served(old, 'boot.js'), route => route.fulfill({ path: path.join(old.dir, served(old, 'boot.js')), contentType: 'text/javascript; charset=utf-8' }));
  await page.goto(server.v2);
  await failed(page);
  const s = await shellOf(page);
  expect.soft(s.status).toBe('v2 could not start');
  expect.soft(s.detail, 'it says what is wrong').toContain('The page that opened is not the one of the build on the server.');
  expect.soft(await page.isVisible('#actions a[href="../?classic=1"]'), 'and offers the classic app').toBe(true);
  expect.soft((await storeOf(page)).active, 'nothing was installed').toBeNull();
});

test('a server that is behind the device does not take the device back', async ({ page, context, server }) => {
  const A = server.build('A', 1000), B = server.build('B', 2000);
  await server.serve(B);
  await page.goto(server.v2);
  await started(page);
  await settled(page);

  // The worker is gone (the browser cleared it, say) and the files are not.
  // The server now offers an older build, so an older page arrives.
  await page.evaluate(async () => { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); });
  await server.serve(A);
  await page.goto(server.classic + '?classic=1');
  await page.goto(server.v2);
  await started(page);
  const s = await shellOf(page), st = await storeOf(page);
  // The page registers the worker again, opens the app once more, and the
  // worker answers with what the device has.
  expect.soft(s.text, 'the device keeps running its newer build').toBe('stand-in B · release ' + B.release.id);
  expect.soft(st, 'and its store is as it was').toMatchObject({ active: B.release.id, next: null });
  expect.soft(s.install, 'nothing was downloaded').toBeNull();
  expect.soft(A.release.seq < B.release.seq).toBe(true);
});

test('a reload that goes past the worker gets the server\'s build and does not wait for the worker', async ({ page, context, server, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium lets a test reload past the worker');
  const A = server.build('A', 1000), B = server.build('B', 2000);
  await server.serve(A);
  await page.goto(server.v2);
  await started(page);
  await settled(page);

  const cdp = await context.newCDPSession(page);
  await server.requests();
  await cdp.send('Page.reload', { ignoreCache: true });
  await until(page, () => !!globalThis.__exv2 && !!globalThis.__exv2.marks.ready && !navigator.serviceWorker.controller);
  let s = await shellOf(page);
  expect.soft(s.text, 'the same build, this time from the server').toBe('stand-in A · release ' + A.release.id);
  expect.soft(s.controlled, 'with no worker answering').toBe(false);
  expect.soft(s.install, 'nothing had to be downloaded into the store').toMatchObject({ first: false, files: 0 });
  expect.soft(s.marks.ready, 'and without waiting for a worker that will not come').toBeLessThan(3000);
  expect.soft(await lateOf(page)).toBe('A');

  // The server has a newer build by now: such a reload is also "update now".
  await server.serve(B);
  await cdp.send('Page.reload', { ignoreCache: true });
  await until(page, id => !!globalThis.__exv2 && !!globalThis.__exv2.marks.ready && !!globalThis.__exv2.release && globalThis.__exv2.release.id === id, B.release.id);
  s = await shellOf(page);
  expect.soft(s.text, 'the server\'s newer build starts').toBe('stand-in B · release ' + B.release.id);
  expect.soft(await storeOf(page), 'and is the one the device starts from now on').toMatchObject({ active: B.release.id, previous: A.release.id });
  await page.reload();
  await started(page);
  expect.soft((await shellOf(page)), 'an ordinary start after it comes from the device again').toMatchObject({ text: 'stand-in B · release ' + B.release.id, controlled: true, install: null });
});
