// The first visit and the start after it: one download with a bar that means
// it, then the app starts from the device, with or without a network.

const fs = require('node:fs');
const path = require('node:path');
const { test, expect, REPO, until, started, failed, settled, shellOf, storeOf, storedAs, lateOf, served, fetched } = require('./support.cjs');

test('first install: a bar that means it, one download per file, and the app starts', async ({ page, server, seen, browserName }) => {
  const A = server.build('A', 1000);
  await server.serve(A);
  await server.ctl('/__slow?ms=250');
  // Everything the splash shows while the download runs.
  await page.addInitScript(() => {
    window.__seen = [];
    document.addEventListener('DOMContentLoaded', () => {
      const note = () => window.__seen.push({
        status: document.getElementById('status').textContent, detail: document.getElementById('detail').textContent,
        width: parseFloat(document.getElementById('progressFill').style.width) || 0,
      });
      new MutationObserver(note).observe(document.getElementById('splash'), { subtree: true, attributes: true, childList: true, characterData: true });
    });
  });
  await server.requests();
  await page.goto(server.v2);
  await started(page);
  await server.ctl('/__slow?ms=0');
  const s = await shellOf(page);
  const shown = await page.evaluate(() => window.__seen);
  const widths = shown.map(x => x.width).filter(w => w > 0);
  const paint = await page.evaluate(() => (performance.getEntriesByType('paint').find(p => p.name === 'first-contentful-paint') || {}).startTime);

  expect.soft(paint > 0 && paint < s.marks.installEnd, 'the splash paints before the download is over').toBe(true);
  expect.soft(shown.some(x => x.status === 'Getting the app'), 'it says it is getting the app').toBe(true);
  expect.soft(widths.length >= 4 && widths.every((w, i) => i === 0 || w >= widths[i - 1]) && widths[widths.length - 1] >= 99,
    `the bar advances in steps and ends full (${widths.length} steps, last ${widths[widths.length - 1]}%)`).toBe(true);
  expect.soft(shown.some(x => /^\d+\.\d of \d+\.\d MB$/.test(x.detail)), 'the text counts megabytes on the wire').toBe(true);
  expect.soft(s.text, 'the app starts and shows its release').toBe('stand-in A · release ' + A.release.id);
  expect.soft(s.values.standin, 'the app loaded its WebAssembly file and was given the fonts and the figures')
    .toMatchObject({ label: 'A', wasm: 7, fonts: 2, figures: Object.keys(A.release.figures.files).length });
  expect.soft(s.controlled && /\/v2\/sw\.js$/.test(s.worker || ''), 'v2\'s own worker answers for the page').toBe(true);
  expect.soft(s.install, 'it is recorded as a first install of every file').toMatchObject({ first: true, files: Object.keys(A.release.files).length });
  expect.soft(s.errors, 'nothing went wrong in the shell').toEqual([]);
  expect.soft(await page.evaluate(() => getComputedStyle(document.querySelector('.late')).display),
    'the page\'s own way out, for a start script that never runs, is taken away').toBe('none');

  await settled(page);
  const st = await storeOf(page), s2 = await shellOf(page);
  const pictures = Object.entries(A.release).filter(([, g]) => g && typeof g.base === 'string').flatMap(([, g]) => Object.values(g.files));
  const want = new Set([...Object.values(A.release.files), ...pictures].map(f => f.sha256)).size;
  expect.soft(st, 'the release is active and every file is in the store').toMatchObject({ active: A.release.id, next: null, previous: null, files: want });
  expect.soft(s2.figuresStored.files, 'the pictures were stored in the background').toBe(pictures.length);
  expect.soft(s2.update, 'the first look for a newer build found none').toMatchObject({ result: 'current', error: null });

  // What crossed the network. The page and its start script are loaded by the
  // browser before there is a store; they are taken from the browser's own
  // cache then, not fetched a second time.
  const log = await server.requests();
  const got = fetched(log, A);                           // opening the page counts as index.html
  const all = Object.keys(A.release.names).sort();
  if (browserName === 'chromium') {
    expect.soft(got, 'each file of the app crossed the network exactly once').toEqual(all);
  } else {
    // Whether a browser hands its own cached copy to a script is the browser's
    // business. Where it does not, those two are fetched once more for the store.
    const twice = got.filter((n, i) => got.indexOf(n) !== i);
    expect.soft([...new Set(got)], 'every file of the app crossed the network').toEqual(all);
    expect.soft(twice.filter(n => n !== 'boot.js' && n !== 'index.html'), 'and none but the page and its script more than once').toEqual([]);
  }

  // The grid shows thumbnails, so those are fetched before the figures.
  const order = log.map(r => r.path).filter(p => p.includes('/img/'));
  expect.soft(Object.keys(A.release.thumbs.files), 'the build lists a thumbnail for every figure').toEqual(Object.keys(A.release.figures.files));
  expect.soft([order[0].includes('/img/thumb/'), order[order.length - 1].includes('/img/gen/')],
    'the pictures start with a thumbnail and end with a figure').toEqual([true, true]);

  // Chrome is given the WebAssembly file a second time, as the server sent
  // it, so that it can keep the compiled code. No other browser is.
  expect.soft(st.compiled, 'a copy for compiled code: in Chromium only').toBe(browserName === 'chromium' ? 1 : 0);
  expect.soft(s.install.whole, 'as the shell counted it').toBe(browserName === 'chromium' ? 1 : 0);

  expect.soft(seen.foreign, 'no request left the origin').toEqual([]);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

// A release is a folder that any host for plain files can serve, and many of
// those have never heard of .mjs or .wasm. A browser runs no module that is
// called a row of bytes. It gets the app's modules from v2's worker, though,
// which says what they are, also in the very first visit: the page waits for
// that worker before it loads the app. Here it is late, as on a slow device.
test('a host that does not know what .mjs and .wasm files are: the app is installed from it and starts', async ({ page, server, seen }) => {
  const A = server.build('A', 1000);
  await server.serve(A);
  await server.ctl('/__untyped?on=1');
  const said = await Promise.all([A.release.entry, 'boot.js'].map(async name => (await fetch(server.v2 + (A.release.names[name] || name))).headers.get('content-type')));
  expect.soft(said, 'the host calls a module a row of bytes').toEqual(['application/octet-stream', 'application/javascript; charset=utf-8']);
  await page.addInitScript(() => {
    const register = ServiceWorkerContainer.prototype.register;
    ServiceWorkerContainer.prototype.register = async function (...all) { await new Promise(r => setTimeout(r, 1500)); return register.apply(this, all); };
  });
  await page.goto(server.v2);
  await started(page);
  const s = await shellOf(page);
  expect.soft(s.text, 'the app starts in the first visit').toBe('stand-in A · release ' + A.release.id);
  expect.soft(s.values.standin, 'with its WebAssembly file and its fonts').toMatchObject({ wasm: 7, fonts: 2 });
  await settled(page);
  await page.reload();
  await started(page);
  expect.soft((await shellOf(page)).text, 'and in the next one').toBe('stand-in A · release ' + A.release.id);
  expect.soft((await shellOf(page)).errors, 'nothing went wrong in the shell').toEqual([]);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('offline start: with no network at all the app starts from the device', async ({ context, page, server, seen }) => {
  const A = server.build('A', 1000);
  await server.serve(A);
  await page.goto(server.v2);
  await started(page);
  await settled(page);
  await page.close();

  await server.ctl('/__dead?on=1');
  await server.requests();
  const again = await context.newPage();
  await again.goto(server.v2);
  await started(again);
  const o = await shellOf(again);
  expect.soft(o.text, 'the same build starts').toBe('stand-in A · release ' + A.release.id);
  expect.soft(o.install, 'nothing is downloaded').toBeNull();
  expect.soft(o.controlled, 'the worker answers').toBe(true);
  expect.soft(o.values.standin.wasm, 'the WebAssembly file loads from the device').toBe(7);
  expect.soft(await lateOf(again), 'a file that is only loaded later comes from the device too').toBe('A');
  const picture = Object.keys(A.release.figures.files)[0];
  expect.soft(await again.evaluate(async url => (await fetch(url)).ok, A.release.figures.base + picture), 'and so does a picture').toBe(true);
  await until(again, () => !!globalThis.__exv2.figuresStored);
  const later = await shellOf(again);
  expect.soft(later.errors, 'a look for a newer build that cannot reach the server is not an error of the app').toEqual([]);
  expect.soft(later.figuresStored.files, 'no picture is fetched again').toBe(0);

  await again.reload();
  await started(again);
  expect.soft((await shellOf(again)).text, 'reloading works as well').toBe('stand-in A · release ' + A.release.id);
  // The server is dead, so every attempt is one it never answered. The only
  // ones allowed are the looks for something newer: the list of what is
  // current, and the browser's own check of the worker file. WebKit also asks
  // for the manifest the page links to, each time a page opens. That file is
  // the classic app's, the Home Screen reads it when the app is added, and no
  // start waits for it.
  const tried = (await server.requests()).filter(r => !/\/v2\/(release\.json|sw\.js)$/.test(r.path) && r.path !== '/exercises/manifest.webmanifest');
  expect.soft(tried, 'nothing else was even asked of the network').toEqual([]);
  await server.ctl('/__dead?on=0');
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

// The app has a theme: light, dark, or the device's own. What the shell draws
// itself wears it as well: the bar above the app, the splash, the Diagnostics
// screen. The app says which it is (Shell.look in platform/), and here the
// test says it in the app's place.
test('the theme the app names is worn by the bar and by the next start\'s splash, and any other word leaves it to the device', async ({ page, server, seen }) => {
  const A = server.build('A', 1000);
  await server.serve(A);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(server.v2);
  await started(page);
  await settled(page);
  const LIGHT = 'rgb(246, 246, 241)', DARK = 'rgb(27, 28, 22)';
  const worn = () => page.evaluate(() => ({
    theme: document.documentElement.getAttribute('data-theme'), kept: localStorage.getItem('exv2.look'),
    bar: getComputedStyle(document.getElementById('bar')).backgroundColor, splash: getComputedStyle(document.getElementById('splash')).backgroundColor,
    panel: getComputedStyle(document.getElementById('panel')).backgroundColor,
    // What the browser tints its own bars with: one line for each look of the device.
    browser: [...document.querySelectorAll('meta[name="theme-color"]')].map(meta => meta.content),
  }));
  const look = word => page.evaluate(word => globalThis.__exv2.look(word), word);
  expect(await worn(), 'nothing chosen: as the device').toEqual({ theme: null, kept: null, bar: LIGHT, splash: LIGHT, panel: LIGHT, browser: ['#f6f6f1', '#1b1c16'] });
  await look('dark');
  expect(await worn(), 'dark, on a light device').toEqual({ theme: 'dark', kept: 'dark', bar: DARK, splash: DARK, panel: DARK, browser: ['#1b1c16', '#1b1c16'] });

  // The next start wears it from its first moment. The stand-in says nothing
  // about a theme, so what is worn after this start is what the shell kept.
  await page.reload();
  await started(page);
  expect(await worn(), 'the next start').toEqual({ theme: 'dark', kept: 'dark', bar: DARK, splash: DARK, panel: DARK, browser: ['#1b1c16', '#1b1c16'] });

  // The device goes dark and the app says light.
  await page.emulateMedia({ colorScheme: 'dark' });
  await look('light');
  expect(await worn(), 'light, on a dark device').toEqual({ theme: 'light', kept: 'light', bar: LIGHT, splash: LIGHT, panel: LIGHT, browser: ['#f6f6f1', '#f6f6f1'] });

  // Any other word is the device's own look, and nothing is kept for the next start.
  for (const word of ['auto', '', 'Dark', 'sépia "9"', null]) {
    await look('light');
    await look(word);
    expect(await worn(), 'the word ' + JSON.stringify(word)).toEqual({ theme: null, kept: null, bar: DARK, splash: DARK, panel: DARK, browser: ['#f6f6f1', '#1b1c16'] });
  }
  await page.emulateMedia({ colorScheme: 'light' });
  expect((await worn()).bar, 'and it follows the device from then on').toBe(LIGHT);

  // While v2 is being taken off the device, nothing is written any more.
  await page.evaluate(() => { globalThis.__exv2.removed = true; globalThis.__exv2.look('dark'); });
  expect((await worn()).kept, 'no word is kept on the way out').toBeNull();
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

// A fixed layout has nothing to zoom into, and a zoomed page leaves the bar
// stranded. The classic app refuses what would zoom its page (js/app.js, "no
// zooming the app itself"), and the shell refuses the same for its own: what
// each page answers to the events that bring a zoom is compared here, event
// by event. Real fingers on the real app are in real.spec.cjs.
test('the page is never zoomed: the shell refuses what the classic app refuses, and takes back a zoom that slipped through', async ({ context, page, server, seen }) => {
  const A = server.build('A', 1000);
  await server.serve(A);
  await page.goto(server.v2);
  await started(page);
  await settled(page);
  const beside = await context.newPage();
  await beside.goto(server.classic + '?classic=1');
  await beside.waitForSelector('nav.tabbar');
  // The style, which a browser asks before it starts. Not every browser knows the rule.
  const pans = of => of.evaluate(() => (CSS.supports('touch-action', 'pan-x pan-y') ? getComputedStyle(document.documentElement).touchAction : 'not a rule that this browser knows'));
  const classicPans = await pans(beside);
  expect(['pan-x pan-y', 'not a rule that this browser knows'], 'the classic app\'s page lets a browser pan it and nothing more').toContain(classicPans);
  expect(await pans(page), 'and so does the shell\'s').toBe(classicPans);

  // What a style does not reach is refused event by event. Each event is sent
  // at the middle of the page, as the browser would send it, and what counts
  // is whether the page has said that the browser is to do nothing more.
  const answers = of => of.evaluate(() => {
    const send = (type, more = {}) => {
      const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), more);
      (document.getElementById('app') || document.body).dispatchEvent(event);
      return event.defaultPrevented ? 'refused' : 'left to the browser';
    };
    return {
      'Safari, as two fingers come down': send('gesturestart'), 'as they move': send('gesturechange'), 'as they lift': send('gestureend'),
      'the wheel with ctrl held, which is two fingers on a trackpad': send('wheel', { ctrlKey: true }), 'the wheel': send('wheel', { ctrlKey: false }),
      'a second finger coming down': send('touchstart', { touches: [{}, {}] }), 'two fingers moving': send('touchmove', { touches: [{}, {}] }),
      'one finger coming down': send('touchstart', { touches: [{}] }), 'one finger moving': send('touchmove', { touches: [{}] }),
      'a double click': send('dblclick'),
    };
  });
  const classic = await answers(beside);
  expect(classic, 'the classic app refuses what would zoom its page, and leaves one finger and the wheel alone').toEqual({
    'Safari, as two fingers come down': 'refused', 'as they move': 'refused', 'as they lift': 'refused',
    'the wheel with ctrl held, which is two fingers on a trackpad': 'refused', 'the wheel': 'left to the browser',
    'a second finger coming down': 'refused', 'two fingers moving': 'refused',
    'one finger coming down': 'left to the browser', 'one finger moving': 'left to the browser',
    'a double click': 'refused',
  });
  expect(await answers(page), 'the shell answers each as the classic app does').toEqual(classic);

  // A zoom that slipped through all the same is taken back by writing the
  // page's viewport line anew, in two steps. The browser is made to say that
  // the page is zoomed, and to say so again a moment later.
  const line = of => of.evaluate(() => document.querySelector('meta[name="viewport"]').content);
  const own = await line(page);
  expect(own, 'the shell\'s viewport line is the classic app\'s').toBe(await line(beside));
  const zoomed = of => of.evaluate(() => {
    Object.defineProperty(VisualViewport.prototype, 'scale', { configurable: true, get: () => 1.4 });
    visualViewport.dispatchEvent(new Event('resize'));
    return document.querySelector('meta[name="viewport"]').content;
  });
  const first = await zoomed(beside);
  expect(first, 'the classic app writes a line that its page has not got already').not.toBe(own);
  expect(await zoomed(page), 'and so does the shell: the same one').toBe(first);
  for (const of of [beside, page]) await expect.poll(() => line(of), { message: 'and then its own again' }).toBe(own);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('a first visit with no network says so and offers the classic app', async ({ page, server, context }) => {
  const A = server.build('A', 1000);
  await server.serve(A);
  // The page and its script arrive; then the connection goes.
  await context.route('**/release.json', route => route.abort('internetdisconnected'));
  await page.goto(server.v2);
  await failed(page);
  const s = await shellOf(page);
  expect.soft(s.status, 'it says that it could not start').toMatch(/could not start|needs a connection/);
  expect.soft(await page.isVisible('#actions a[href="../?classic=1"]'), 'the classic app is offered').toBe(true);
  expect.soft(await page.isVisible('#retry'), 'and so is trying again').toBe(true);
  expect.soft((await storeOf(page)).active, 'nothing is active').toBeNull();
  await context.unroute('**/release.json');
  await page.click('#retry');
  await started(page);
  expect.soft((await shellOf(page)).text, '"Try again" installs it once the network is back').toBe('stand-in A · release ' + A.release.id);
});

test('a browser that cannot run it is told before anything is downloaded', async ({ page, server }) => {
  const A = server.build('A', 1000);
  await server.serve(A);
  await page.addInitScript(() => { WebAssembly.validate = () => false; });
  await server.requests();
  await page.goto(server.v2);
  await failed(page);
  const s = await shellOf(page);
  expect.soft(s.status).toBe('This browser cannot run v2');
  expect.soft(s.detail, 'it says what is missing').toMatch(/garbage collection/);
  const log = await server.requests();
  expect.soft(log.filter(r => /release\.json|\.wasm|app\//.test(r.path)), 'nothing of the app was asked for').toEqual([]);
  expect.soft(await page.isVisible('#actions a[href="../?classic=1"]'), 'the classic app is offered').toBe(true);
});

test('if the start script never runs, the page itself offers a way out', async ({ page, server, context }) => {
  const A = server.build('A', 1000);
  await server.serve(A);
  // The page arrives and its script does not: a page from some cache, whose
  // script the server no longer has.
  await context.route('**/' + served(A, 'boot.js'), route => route.fulfill({ status: 404, body: 'gone' }));
  await page.goto(server.v2);
  const late = page.locator('.late');
  await expect(late, 'nothing at first').toBeHidden();
  await expect(late, 'after ten seconds, plain links').toBeVisible({ timeout: 15000 });
  await expect(late.locator('a[href="../?classic=1"]')).toBeVisible();
  await context.unroute('**/' + served(A, 'boot.js'));
  await late.locator('a', { hasText: 'Try again' }).click();
  await started(page);
  // Not merely hidden for another ten seconds: taken out of the page.
  expect.soft(await page.locator('.late').evaluate(el => getComputedStyle(el).display), 'once the script runs, the links are gone for good').toBe('none');
  expect.soft((await shellOf(page)).text).toBe('stand-in A · release ' + A.release.id);
});

// The classic app keeps the figures in a cache of its own, under the same
// addresses. v2 takes a copy from there instead of downloading it again, but
// only a copy that is, byte for byte, the file the build lists. It asks that
// cache by its name. The caches of other sites at this address are not asked:
// one question to all of them at once would wait for each of them, and one
// that does not answer would hold the download up for good (silent.spec.cjs).
test('a copy the classic app keeps under the same address is used only if it is the listed file', async ({ context, page, server, seen }) => {
  const A = server.build('A', 1000);
  await server.serve(A);
  const [changed, same, elsewhere] = Object.keys(A.release.figures.files);
  const address = name => new URL(A.release.figures.base + name, server.v2).href;
  const bytes = name => fs.readFileSync(path.join(REPO, 'img', 'gen', name));
  const flipped = Buffer.from(bytes(changed));
  flipped[flipped.length >> 1] ^= 1;                              // the same length, and not the same picture
  // Some page of this origin that is not v2 (the server has nothing at this
  // address), in a tab of its own, and it stays open with its caches: WebKit's
  // test browser keeps a profile in memory, and there a cache that no page and
  // no worker has open forgets what is in it. On a device it is on disk.
  const other = await context.newPage();
  await other.goto(server.origin + '/another-app');
  await other.evaluate(async ([classic, another]) => {
    const fill = async (name, entries) => {
      const cache = await caches.open(name);
      for (const [url, base64] of entries) {
        await cache.put(url, new Response(Uint8Array.from(atob(base64), c => c.charCodeAt(0)), { headers: { 'content-type': 'image/webp' } }));
      }
      return cache;
    };
    window.cache = await fill('exercises-v100', classic);           // named as the classic app names its caches
    window.another = await fill('another-app', another);
  }, [[[address(changed), flipped.toString('base64')], [address(same), bytes(same).toString('base64')]],
    [[address(elsewhere), bytes(elsewhere).toString('base64')]]]);

  await server.requests();
  await page.goto(server.v2);
  await started(page);
  await settled(page);
  const s = await shellOf(page);
  // The figures only: a thumbnail has its figure's name, in a folder of its own.
  const asked = (await server.requests()).map(r => r.path).filter(p => p.includes('/img/gen/'));
  const listed = name => A.release.figures.files[name].sha256;
  expect.soft(s.figuresStored.reused, 'one picture was taken from the classic app\'s cache').toBe(1);
  expect.soft(asked.filter(p => p.includes('/' + same)), 'and not asked of the server').toEqual([]);
  expect.soft(asked.filter(p => p.includes('/' + changed)).length, 'the one that is not the listed file was fetched instead').toBe(1);
  expect.soft(asked.filter(p => p.includes('/' + elsewhere)).length, 'and so was the one that only another site\'s cache has').toBe(1);
  expect.soft(await storedAs(page, listed(changed)), 'so the store holds the picture the build lists').toBe(listed(changed));
  expect.soft(await storedAs(page, listed(same)), 'and the one it took over is the listed file too').toBe(listed(same));
  expect.soft(await other.evaluate(async () => [(await window.cache.keys()).length, (await window.another.keys()).length]), 'the other caches are as they were').toEqual([2, 1]);
  expect.soft(s.errors, 'nothing went wrong in the shell').toEqual([]);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('a cache that the list names and that is gone when it is asked is not made anew', async ({ context, page, server, seen }) => {
  // The classic app deletes its superseded caches when a new version of it
  // takes over. Here the list of caches names one that is no longer there.
  await context.addInitScript(() => {
    const real = CacheStorage.prototype.keys;
    CacheStorage.prototype.keys = async function () { return [...await real.call(this), 'exercises-v77']; };
  });
  const A = server.build('A', 1000);
  await server.serve(A);
  await page.goto(server.v2);
  await started(page);
  await settled(page);
  const s = await shellOf(page);
  expect.soft(s.figuresStored.files, 'the pictures were stored').toBe(Object.keys(A.release.figures.files).length + Object.keys(A.release.thumbs.files).length);
  expect.soft(await page.evaluate(() => caches.has('exercises-v77')), 'and looking for copies of them has not made a cache under the classic app\'s name').toBe(false);
  expect.soft(s.errors, 'nothing went wrong in the shell').toEqual([]);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('where the browser is given no copy for compiled code, no cache is made for one', async ({ context, page, server, seen }) => {
  // Chrome says that it is Chrome through navigator.userAgentData. Without
  // it, every browser is one that keeps no compiled code.
  await context.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'userAgentData', { get: () => undefined, configurable: true });
  });
  const A = server.build('A', 1000);
  await server.serve(A);
  await page.goto(server.v2);
  await started(page);
  await settled(page);
  expect.soft((await shellOf(page)).install.whole, 'no copy was kept').toBe(0);

  // A start from the device asks the worker for the WebAssembly file, and the worker looks for the copy.
  await page.goto(server.v2);
  await started(page);
  const s = await shellOf(page);
  expect.soft(s.install, 'the start is from the device').toBeNull();
  expect.soft(s.values.standin.wasm, 'the WebAssembly file loads from the store').toBe(7);
  expect.soft((await storeOf(page)).caches.filter(name => name.startsWith('exv2-')).sort(), 'and looking has made no third cache').toEqual(['exv2-meta', 'exv2-store']);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});
