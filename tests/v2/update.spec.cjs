// A newer build: downloaded beside the running one, started at the next
// launch, never under a running page. And the ways that can go wrong: a
// download that breaks off, a file that is not the one listed, and a server
// that offers something older.

const { test, expect, until, started, failed, settled, shellOf, storeOf, hasFile, lateOf, checkForUpdate, closePanel, fetched } = require('./support.cjs');

// A window running build A, with everything stored and the first look for an update over.
async function running(page, server, A) {
  await server.serve(A);
  await page.goto(server.v2);
  await started(page);
  await settled(page);
}

test('update while running: it waits for the next launch, and each window keeps its build', async ({ context, page: one, server, seen }) => {
  const A = server.build('A', 1000), B = server.build('B', 2000), C = server.build('C', 3000);
  await running(one, server, A);

  await server.serve(B);
  await server.requests();
  await checkForUpdate(one);
  await until(one, () => !!globalThis.__exv2.waiting);
  const s = await shellOf(one), st = await storeOf(one);
  expect.soft(st, 'the new build is downloaded and left waiting').toMatchObject({ active: A.release.id, next: B.release.id });
  expect.soft(s.update, 'and the shell says so').toMatchObject({ result: 'waiting', error: null });
  // Only what changed: the two files that differ, and the one that names them.
  expect.soft(fetched(await server.requests(), B), 'only the files that changed were fetched').toEqual(['app/app.mjs', 'app/label.mjs', 'app/late.mjs']);
  expect.soft(s.text.startsWith('stand-in A') && s.release === A.release.id, 'the running page is still the old build').toBe(true);
  expect.soft(await one.isVisible('#applyUpdate'), 'the Diagnostics screen offers to apply it').toBe(true);
  expect.soft(await one.evaluate(() => document.getElementById('updateDot').hidden), 'and the bar shows a dot').toBe(false);
  expect.soft(await one.textContent('#panel'), 'with both builds named').toContain(`${B.release.version} · ${B.release.id} is downloaded`);
  await closePanel(one);

  // A second window is opened: that is a launch, so it gets the new build.
  const two = await context.newPage();
  await two.goto(server.v2);
  await started(two);
  const t = await shellOf(two), st2 = await storeOf(two);
  expect.soft(t.text, 'the next launch starts the new build').toBe('stand-in B · release ' + B.release.id);
  expect.soft(st2, 'which is now the one being served, with the old one remembered').toMatchObject({ active: B.release.id, next: null, previous: A.release.id });
  // The first window was not reloaded and must not be handed the new build's files.
  expect.soft(await lateOf(one), 'the window that was already open keeps its build').toBe('A');
  expect.soft(await lateOf(two), 'the new window gets its own').toBe('B');
  const oldOnly = A.release.files[A.release.names['app/label.mjs']].sha256;
  expect.soft(await hasFile(two, oldOnly), 'the previous build\'s files are kept for one more round').toBe(true);

  await one.reload();
  await started(one);
  expect.soft((await shellOf(one)).text, 'the first window gets the new build when it is opened again').toBe('stand-in B · release ' + B.release.id);

  // A third build: the first one's files can go now.
  await server.serve(C);
  await checkForUpdate(two);
  await until(two, () => !!globalThis.__exv2.waiting);
  await two.reload();
  await started(two);
  const st3 = await storeOf(two);
  expect.soft(st3, 'two builds later').toMatchObject({ active: C.release.id, previous: B.release.id });
  expect.soft(await hasFile(two, oldOnly), 'the oldest build\'s files are gone').toBe(false);
  expect.soft(await hasFile(two, B.release.files[B.release.names['app/label.mjs']].sha256), 'the one before the current is still whole').toBe(true);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('apply now: the Diagnostics screen starts a waiting build when asked', async ({ page, server }) => {
  const A = server.build('A', 1000), B = server.build('B', 2000);
  await running(page, server, A);
  await server.serve(B);
  await checkForUpdate(page);
  await until(page, () => !!globalThis.__exv2.waiting);

  // The app says that something is running: not now.
  await page.evaluate(() => { globalThis.__exv2.quiet = () => false; });
  await page.click('#applyUpdate');
  await expect(page.locator('#note')).toHaveText('Something is running. Finish it first.');
  expect.soft((await shellOf(page)).text, 'nothing is reloaded over something that is running').toBe('stand-in A · release ' + A.release.id);

  await page.evaluate(() => { globalThis.__exv2.quiet = () => true; });
  await page.click('#applyUpdate');
  await until(page, id => !!globalThis.__exv2.release && globalThis.__exv2.release.id === id && document.getElementById('splash').hidden, B.release.id);
  expect.soft((await shellOf(page)).text, 'with nothing running, it starts at once').toBe('stand-in B · release ' + B.release.id);
});

test('a waiting build starts by itself only when the app comes back and says nothing is running', async ({ page, server }) => {
  const A = server.build('A', 1000), B = server.build('B', 2000);
  await running(page, server, A);
  await server.serve(B);
  await checkForUpdate(page);
  await until(page, () => !!globalThis.__exv2.waiting);
  await closePanel(page);

  // Leaving and coming back, as a phone does it; the test moves the clock.
  await page.evaluate(() => {
    let state = 'visible', skew = 0;
    const real = Date.now.bind(Date);
    Date.now = () => real() + skew;
    Object.defineProperty(document, 'visibilityState', { get: () => state, configurable: true });
    globalThis.__away = ms => {
      state = 'hidden'; document.dispatchEvent(new Event('visibilitychange'));
      skew += ms;
      state = 'visible'; document.dispatchEvent(new Event('visibilitychange'));
    };
    globalThis.__loads = 1;
  });
  const still = async why => {
    await page.waitForTimeout(400);
    expect.soft(await page.evaluate(() => globalThis.__loads === 1 && globalThis.__standin.label), why).toBe('A');
  };

  await page.evaluate(() => globalThis.__away(120000));
  await still('an app that does not say whether it is busy is never interrupted');

  await page.evaluate(() => { globalThis.__exv2.quiet = () => false; globalThis.__away(120000); });
  await still('nor one that says something is running');

  await page.evaluate(() => { globalThis.__exv2.quiet = () => true; globalThis.__away(5000); });
  await still('nor after a few seconds away');

  await page.evaluate(() => globalThis.__away(31000));
  await until(page, id => !!globalThis.__exv2.release && globalThis.__exv2.release.id === id && document.getElementById('splash').hidden, B.release.id);
  expect.soft((await shellOf(page)).text, 'half a minute away with nothing running: the new build starts').toBe('stand-in B · release ' + B.release.id);
});

test('update with a failed download: the running build is untouched and the next try fetches only the rest', async ({ context, page, server, seen }) => {
  const A = server.build('A', 1000), B = server.build('B', 2000);
  await running(page, server, A);

  // The connection is lost half way through one of the new build's files.
  await server.serve(B);
  await server.ctl('/__drop?path=' + encodeURIComponent(B.release.names['app/late.mjs']));
  await server.requests();
  await checkForUpdate(page);
  const s = await shellOf(page), st = await storeOf(page);
  expect.soft(s.update.result, 'the look for an update ends as failed').toBe('failed');
  expect.soft(s.update.error, 'and says why').toBeTruthy();
  expect.soft(s.waiting, 'nothing is left waiting').toBeNull();
  expect.soft(st, 'the store still serves the old build and has no half of a new one to start').toMatchObject({ active: A.release.id, next: null });
  expect.soft(await page.textContent('#panel'), 'the Diagnostics screen says that it did not finish').toContain('The download did not finish');
  expect.soft(s.errors, 'it is not an error of the app').toEqual([]);
  expect.soft(await lateOf(page), 'the running page still gets its own files').toBe('A');
  expect.soft(await hasFile(page, B.release.files[B.release.names['app/label.mjs']].sha256), 'the files that did arrive are kept').toBe(true);

  // A launch in this state starts the old build, whole.
  const two = await context.newPage();
  await two.goto(server.v2);
  await started(two);
  expect.soft((await shellOf(two)).text, 'the next launch starts the build that is whole').toBe('stand-in A · release ' + A.release.id);
  await settled(two);
  await two.close();

  // The connection is back.
  await server.ctl('/__drop?path=');
  await server.requests();
  await checkForUpdate(page);
  await until(page, () => !!globalThis.__exv2.waiting);
  expect.soft(fetched(await server.requests(), B), 'the second try fetches only what was missing').toEqual(['app/late.mjs']);
  expect.soft((await shellOf(page)).update, 'and ends with the build waiting').toMatchObject({ result: 'waiting', error: null });
  await page.reload();
  await started(page);
  expect.soft((await shellOf(page)).text, 'which then starts').toBe('stand-in B · release ' + B.release.id);
  expect.soft(await lateOf(page)).toBe('B');
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('a manifest with a lower sequence number is not followed', async ({ context, page, server, seen }) => {
  const A = server.build('A', 1000), B = server.build('B', 2000);
  await running(page, server, B);

  // The site goes back to an older build.
  await server.serve(A);
  await server.requests();
  await checkForUpdate(page);
  const s = await shellOf(page), st = await storeOf(page);
  expect.soft(s.update, 'the shell sees that it is older').toMatchObject({ result: 'older', error: null });
  expect.soft(st, 'nothing of it is installed or left waiting').toMatchObject({ active: B.release.id, next: null });
  expect.soft(fetched(await server.requests(), A), 'and none of its files is fetched').toEqual([]);
  await expect(page.locator('#note')).toHaveText('Up to date');

  const two = await context.newPage();
  await two.goto(server.v2);
  await started(two);
  expect.soft((await shellOf(two)).text, 'the next launch still starts the newer build').toBe('stand-in B · release ' + B.release.id);

  // A release that is waiting is not replaced by an older one either.
  const C = server.build('C', 3000);
  await server.serve(C);
  await checkForUpdate(page);
  await until(page, () => !!globalThis.__exv2.waiting);
  await server.serve(A);
  await checkForUpdate(page);
  expect.soft((await shellOf(page)).update.result, 'older than the one that is waiting').toBe('older');
  expect.soft((await storeOf(page)).next, 'the waiting one stays').toBe(C.release.id);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('a tampered file stops a first install, and nothing of it is started', async ({ page, server }) => {
  const A = server.build('A', 1000);
  await server.serve(A);
  await server.ctl('/__tamper?path=' + encodeURIComponent(A.release.names['app/app.mjs']));
  await page.goto(server.v2);
  await failed(page);
  const s = await shellOf(page), st = await storeOf(page);
  expect.soft(s.detail, 'it says which file is wrong').toMatch(/is not the file this release lists/);
  expect.soft(s.text, 'the app did not start').toBeNull();
  expect.soft(st.active, 'nothing is activated').toBeNull();
  expect.soft(await page.isVisible('#actions a[href="../?classic=1"]') && await page.isVisible('#retry'), 'the classic app and another try are offered').toBe(true);
  await page.click('#failDetails');
  await page.waitForSelector('#copyReport');
  expect.soft(await page.textContent('#panel'), 'Details opens the Diagnostics screen without a running app').toContain('Did not start');
  await closePanel(page);

  await server.ctl('/__tamper?path=');
  await server.requests();
  await page.click('#retry');
  await started(page);
  expect.soft((await shellOf(page)).text).toBe('stand-in A · release ' + A.release.id);
  expect.soft(fetched(await server.requests(), A).filter(n => n !== 'index.html' && n !== 'boot.js'), '"Try again" fetches only the file that was wrong').toEqual(['app/app.mjs']);
});

test('a tampered file in an update: the update fails and the running build stays', async ({ context, page, server, seen }) => {
  const A = server.build('A', 1000), B = server.build('B', 2000);
  await running(page, server, A);
  await server.serve(B);
  await server.ctl('/__tamper?path=' + encodeURIComponent(B.release.names['app/label.mjs']));
  await checkForUpdate(page);
  const s = await shellOf(page), st = await storeOf(page);
  expect.soft(s.update.result).toBe('failed');
  expect.soft(s.update.error, 'it says which file is wrong').toMatch(/label\.[0-9a-f]{16}\.mjs is not the file this release lists/);
  expect.soft(st, 'nothing is left waiting').toMatchObject({ active: A.release.id, next: null });
  expect.soft(await hasFile(page, B.release.files[B.release.names['app/label.mjs']].sha256), 'the wrong file is not kept').toBe(false);

  const two = await context.newPage();
  await two.goto(server.v2);
  await started(two);
  expect.soft((await shellOf(two)).text, 'the next launch starts the old build').toBe('stand-in A · release ' + A.release.id);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});
