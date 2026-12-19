// The Diagnostics screen: what it shows, the report it copies, the gate's five
// checks, and what it says about a visit that the system ended.

const fs = require('node:fs');
const path = require('node:path');
const { test, expect, REPO, sleep, until, started, settled, shellOf, storeOf, copiesOf, checkForUpdate, closePanel } = require('./support.cjs');

// The report as the screen would copy it. The clipboard is the browser's; the
// test stands in for it, so that both browsers are asked the same thing.
async function copiedReport(page) {
  await page.evaluate(() => {
    globalThis.__copied = null;
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { globalThis.__copied = text; } }, configurable: true });
  });
  await page.click('#copyReport');
  await until(page, () => !!globalThis.__copied);
  return JSON.parse(await page.evaluate(() => globalThis.__copied));
}
const openPanel = async page => { await page.click('#openPanel'); await page.waitForSelector('#copyReport'); };
const panelText = page => page.evaluate(() => document.getElementById('panel').innerText);

test('the screen shows the build, the storage, the start and the browser, and copies it all as one report', async ({ page, server, seen, browserName }) => {
  // With the logic-only module, which comes from the committed v2/ folder.
  const withLogic = fs.existsSync(path.join(REPO, 'v2', 'release.json'));
  const A = server.build('A', 1000, { logic: withLogic });
  await server.serve(A);
  await page.goto(server.classic + '?classic=1');                 // some classic data, to see that it is counted and not copied
  await page.waitForSelector('nav.tabbar');
  await page.evaluate(() => localStorage.setItem('exercises.log', JSON.stringify([{ t: 1, d: '2026-12-01', ex: 'secret-exercise', mode: 'reps', v: 12 }])));
  await page.goto(server.v2);
  await started(page);
  await settled(page);
  await expect(page.locator('#openPanel'), 'the bar\'s button is named for what it opens').toHaveText('Diagnostics');
  await openPanel(page);
  await until(page, () => /not present here|present here/.test(document.getElementById('panel').textContent));
  await until(page, () => /release\.json/.test(document.getElementById('panel').textContent));
  await until(page, () => /Files of v2/.test(document.getElementById('panel').textContent));
  const text = await panelText(page);
  for (const part of ['Diagnostics', 'BUILD', `2.0.0-testA · ${A.release.id}`, 'Made from', 'Newer build', 'none · checked',
    'STORAGE', 'This site keeps', 'Kept when the device runs short of space', 'Files of v2', '1 log entry',
    'COPIES OF YOUR DATA', 'before 2.0.0-testA first ran', 'START', 'Splash painted', 'Usable screen', 'THE GATE', '0 of 5 pass',
    'BROWSER', 'WebAssembly with garbage collection', 'Safari 27.2 float bug', 'THE HOST', 'release.json', 'app.mjs', 'CLASSIC AND V2']) {
    expect.soft(text, 'the screen has: ' + part).toContain(part);
  }
  if (browserName === 'chromium') {
    expect.soft(text, 'the Safari bug is not reported in Chromium').toMatch(/Safari 27\.2 float bug\s*not present here/);
    expect.soft(text, 'Chromium is told which compiled code is kept').toMatch(/Compiled code kept for the next start\s*tiny\.wasm/);
  }
  expect.soft(text.includes('secret-exercise'), 'nothing of the data itself is shown').toBe(false);

  await page.fill('#deviceNote', 'Test phone, OS 1.0');
  if (withLogic) {
    await page.click('#runLogic');
    await until(page, () => /Logic-only start/.test(document.getElementById('panel').textContent), null, 20000);
    expect.soft(await page.textContent('#logic-root'), 'the logic-only module runs and shows its row').not.toMatch(/^(not run|failed)/);
  }
  await page.click('#runCompile');
  await until(page, () => /compiled in \d+ ms/.test(document.getElementById('panel').textContent));

  const report = await copiedReport(page);
  expect.soft(report, 'the report says what it is').toMatchObject({ report: 'exercises-v2-diagnostics', format: 2, note: 'Test phone, OS 1.0' });
  expect.soft(report.release, 'which build').toMatchObject({ id: A.release.id, version: '2.0.0-testA', seq: 1000 });
  expect.soft(report.thisLaunch, 'how this launch went').toMatchObject({ kind: 'first install', failed: null, install: { first: true }, snapshot: { kept: true } });
  expect.soft(report.thisLaunch.marks.ready > 0 && report.launches.length === 1 && report.launches[0].readyMs === report.thisLaunch.marks.ready, 'with its times').toBe(true);
  expect.soft(report.serverHeaders['release.json'], 'what the host sends').toMatchObject({ status: 200 });
  expect.soft(typeof report.tailCallBug.present, 'whether the Safari bug is here').toBe('boolean');
  expect.soft(report.features, 'what the browser can do').toMatchObject({ webAssemblyGc: true, webAssemblyExceptions: true, compileAllowed: true, serviceWorker: true, answeredByOwnWorker: true });
  expect.soft(report.update, 'the last look for a newer build').toMatchObject({ result: 'current', error: null });
  expect.soft(report.kept, 'what is kept on the device').toMatchObject({ files: (await storeOf(page)).files, copies: [{ release: A.release.id, keys: expect.any(Number), bytes: expect.any(Number) }] });
  expect.soft(report.gate.checks.map(c => c.id), 'the five checks of the gate').toEqual(['offlineStart', 'scrolling', 'input', 'voiceover', 'tenMinutes']);
  expect.soft(report.compileRuns.length, 'the compile timing that was run').toBe(1);
  if (withLogic) expect.soft(report.logicOnly.startMs > 0, 'the logic-only module\'s start').toBe(true);
  expect.soft(report.classic.storage, 'the classic app\'s data is counted').toMatchObject({ logEntries: 1 });
  expect.soft(JSON.stringify(report).includes('secret-exercise'), 'and never copied').toBe(false);
  expect.soft(report.thirdPartyOrigins, 'no request to anyone else').toEqual([]);
  expect.soft(report.errors, 'no errors').toEqual([]);
  // Everything milestone 0's report had is still there under the same names.
  for (const key of ['at', 'note', 'device', 'features', 'release', 'waitingRelease', 'thisLaunch', 'launches', 'compileRuns', 'endedInView', 'app',
    'tailCallBug', 'serverHeaders', 'logicOnly', 'classic', 'thirdPartyOrigins', 'launchInV2', 'errors']) {
    expect.soft(key in report, 'the report still has "' + key + '"').toBe(true);
  }

  // The page's content security policy: a request to anywhere else is refused
  // by the browser, and the shell notes it.
  const outside = await page.evaluate(() => fetch('https://example.com/').then(() => 'sent', () => 'refused'));
  const noted = await page.evaluate(() => globalThis.__exv2.errors.join(' | '));
  expect.soft(outside, 'a request to another site is refused by the browser').toBe('refused');
  expect.soft(noted, 'and noted').toMatch(/content security policy: connect-src/);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('the gate: three checks are measured, two are marked by a person', async ({ page, server, context }) => {
  const A = server.build('A', 1000);
  await server.serve(A);
  // As the installed app: the gate asks for that.
  await context.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true, configurable: true }); });
  await page.goto(server.v2);
  await started(page);
  await settled(page);
  await openPanel(page);
  const check = n => page.locator('#panel .row.check').nth(n - 1);
  const states = () => page.evaluate(() => [...document.querySelectorAll('#panel .row.check > span')].map(s => s.textContent));
  expect(await states(), 'nothing has been tried yet').toEqual(['open', 'open', 'open', 'open', 'open']);
  await expect(check(1)).toContainText('Turn on airplane mode');
  await expect(check(2)).toContainText('Tap Scroll test');

  // 2 and 3: what the app measures and reports.
  await page.evaluate(() => globalThis.__exv2.report('scroll', JSON.stringify({ frames: 1200, seconds: 12, within16_7: 94.9, p50: 8.3, p95: 17.1, max: 41 })));
  expect.soft((await states())[1], 'scrolling fails just under 95%').toBe('fails');
  await page.evaluate(() => {
    const shell = globalThis.__exv2;
    shell.report('scroll', JSON.stringify({ frames: 1200, seconds: 12, within16_7: 97.3, p50: 8.3, p95: 15.9, max: 41 }));
    shell.report('text', JSON.stringify({ typed: 3 }));
    shell.report('timer', JSON.stringify({ lateMs: 4, audioStarted: true, chimePlayed: true, wakeLock: 'held' }));
  });
  await expect(check(2)).toContainText('97.3% of 1200 frames');
  expect.soft((await states())[1], 'scrolling passes at 95% or more').toBe('passes');
  expect.soft((await states())[2], 'the third check waits for a person to say that the number pad came up').toBe('open');
  await check(3).getByRole('button', { name: 'Works' }).click();
  expect.soft((await states())[2], 'and passes once it is marked').toBe('passes');
  await expect(check(3)).toContainText('typing works · timer 4 ms late, chime played, screen kept on · number pad came up');

  // 4: VoiceOver, marked by hand. Tapping the same answer again takes it back.
  await check(4).getByRole('button', { name: 'Does not' }).click();
  expect.soft((await states())[3]).toBe('fails');
  await expect(page.locator('#panel')).toContainText('2 of 5 pass, 1 fails');
  await check(4).getByRole('button', { name: 'Does not' }).click();
  expect.soft((await states())[3], 'a mark can be taken back').toBe('open');
  await check(4).getByRole('button', { name: 'Works' }).click();
  expect.soft((await states())[3]).toBe('passes');
  expect.soft(await page.evaluate(() => JSON.parse(localStorage.getItem('exv2.diag.gate')).marks), 'the marks are kept on the device')
    .toMatchObject({ keypad: { result: 'pass' }, voiceover: { result: 'pass', release: A.release.id } });

  // A timer whose chime stayed silent fails the third check whatever was marked.
  await page.evaluate(() => globalThis.__exv2.report('timer', JSON.stringify({ lateMs: 4, chimePlayed: false, wakeLock: 'held' })));
  expect.soft((await states())[2], 'a silent chime fails it').toBe('fails');
  await page.evaluate(() => globalThis.__exv2.report('timer', JSON.stringify({ lateMs: 4, chimePlayed: true, wakeLock: 'held' })));

  // 5: ten minutes on screen. The test cannot wait that long; it reads what a long visit would have left.
  await expect(check(5)).toContainText('0 min');
  const longest = ms => page.evaluate(([id, ms]) => {
    const gate = JSON.parse(localStorage.getItem('exv2.diag.gate'));
    gate.session = { release: id, ms, errors: 0, at: new Date().toISOString() };
    localStorage.setItem('exv2.diag.gate', JSON.stringify(gate));
    globalThis.__exv2.changed();
  }, [A.release.id, ms]);
  await longest(10 * 60 * 1000 - 1000);
  await expect(check(5)).toContainText('9 min 59 s so far');
  expect.soft((await states())[4], 'a second short of ten minutes is not ten minutes').toBe('open');
  await longest(10 * 60 * 1000 + 5000);
  await expect(check(5)).toContainText('10 min 05 s so far');
  expect.soft((await states())[4]).toBe('passes');
  await closePanel(page);

  // 1: a start with no network. The app has to be closed and opened for this
  // one. A start that had a network is not what the check asks for.
  const launches = () => page.evaluate(() => JSON.parse(localStorage.getItem('exv2.diag.launches') || '[]'));
  await page.reload();
  await started(page);
  await until(page, () => JSON.parse(localStorage.getItem('exv2.diag.launches') || '[]').length === 2);
  await openPanel(page);
  expect.soft((await launches())[1], 'a repeat start with a network').toMatchObject({ kind: 'repeat', online: true, installed: true });
  expect.soft((await states())[0], 'leaves the first check open').toBe('open');
  await expect(check(1)).toContainText('Turn on airplane mode');
  await closePanel(page);

  // The browser is told it is offline; the files come from the device. What
  // was measured before must still count afterwards.
  await context.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'onLine', { get: () => false, configurable: true }); });
  await page.reload();
  await started(page);
  await until(page, () => JSON.parse(localStorage.getItem('exv2.diag.launches') || '[]').length === 3);
  await openPanel(page);
  await expect(check(1)).toContainText(/1\. Starts with no network in 1 s or less\s*\d+ ms/);
  expect.soft(await page.evaluate(() => Object.keys(globalThis.__exv2.values)), 'this visit has measured nothing itself').toEqual(['standin']);
  expect.soft(await states(), 'all five pass').toEqual(['passes', 'passes', 'passes', 'passes', 'passes']);
  await expect(page.locator('#panel')).toContainText('5 of 5 pass.');
  expect.soft((await launches())[2], 'the launch is recorded as one with no network, from the installed app').toMatchObject({ kind: 'repeat', online: false, installed: true });
});

test('the gate\'s first check is not passed by a start in a browser tab', async ({ page, server, context }) => {
  const A = server.build('A', 1000);
  await server.serve(A);
  await page.goto(server.v2);
  await started(page);
  await settled(page);
  await context.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'onLine', { get: () => false, configurable: true }); });
  await page.reload();
  await started(page);
  await until(page, () => JSON.parse(localStorage.getItem('exv2.diag.launches') || '[]').length === 2);
  await openPanel(page);
  const first = page.locator('#panel .row.check').first();
  await expect(first, 'the start with no network is measured and shown').toContainText(/1\. Starts with no network in 1 s or less\s*\d+ ms/);
  await expect(first, 'with the reason why it does not count').toContainText('in a browser tab: the gate asks for the installed app');
  expect.soft(await page.evaluate(() => document.querySelector('#panel .row.check > span').textContent), 'and the check stays open').toBe('open');
});

// The report is copied at the end of a round on a device: after the app was
// closed and opened again, and often in airplane mode. What an earlier visit
// of the same build measured has to be in it all the same, and the host can
// only be asked while there is a network.
test('what one visit measured is in the report of a later one, also with no network', async ({ page, server, context, seen }) => {
  const withLogic = fs.existsSync(path.join(REPO, 'v2', 'release.json'));
  const A = server.build('A', 1000, { logic: withLogic });
  await server.serve(A);
  // The browser says it is offline when the test says so.
  await context.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'onLine', { get: () => localStorage.getItem('test.offline') !== '1', configurable: true });
  });
  await page.goto(server.v2);
  await started(page);
  await settled(page);
  const kept = () => page.evaluate(() => (JSON.parse(localStorage.getItem('exv2.diag.gate') || '{}').measured) || {});

  // The pictures are reported one by one while they are decoded. Only the
  // result of "Load all" is kept: a write for every picture would land in the
  // middle of the scroll test.
  await page.evaluate(() => globalThis.__exv2.report('figures', JSON.stringify({ listed: 122, decoded: 40, thumbnails: 122, decodeMs: 300, decodedBytes: 16384000, transparentCorners: 40 })));
  await sleep(200);
  expect.soft((await kept()).figures, 'pictures still being decoded are not written down').toBeUndefined();
  const all = { listed: 122, decoded: 122, thumbnails: 122, failed: 0, decodeMs: 900, loadAllMs: 1200, decodedBytes: 49971200, transparentCorners: 122 };
  await page.evaluate(v => globalThis.__exv2.report('figures', JSON.stringify(v)), all);
  await until(page, () => !!(JSON.parse(localStorage.getItem('exv2.diag.gate') || '{}').measured || {}).figures);

  await openPanel(page);
  await until(page, () => /release\.json/.test(document.getElementById('panel').textContent));
  if (withLogic) {
    await page.click('#runLogic');
    await until(page, () => /Logic-only start/.test(document.getElementById('panel').textContent), null, 20000);
  }
  await page.click('#runCompile');
  await until(page, () => /compiled in \d+ ms/.test(document.getElementById('panel').textContent));
  const first = await kept();
  expect.soft(first.figures, 'the result of "Load all" is kept').toEqual(all);
  expect.soft(first.serverHeaders.answers['release.json'], 'and what the host answered').toMatchObject({ status: 200 });
  if (withLogic) expect.soft(first.logicOnly.startMs > 0, 'and the start of the logic-only module').toBe(true);
  await closePanel(page);

  // The app is closed and opened again, in airplane mode.
  await page.evaluate(() => localStorage.setItem('test.offline', '1'));
  await page.reload();
  await started(page);
  await until(page, () => !!globalThis.__exv2.figuresStored);     // no look for a newer build without a network
  expect.soft(await page.evaluate(() => Object.keys(globalThis.__exv2.values)), 'this visit has measured nothing itself').toEqual(['standin']);
  await openPanel(page);
  await until(page, () => /No network now/.test(document.getElementById('panel').textContent));
  let text = await panelText(page);
  expect.soft(text, 'the screen still shows the pictures').toMatch(/Thumbnails decoded\s*122 of 122 · 900 ms · all in 1\.2 s/);
  expect.soft(text, 'and what the host answered, and when it was asked').toMatch(/No network now\s*asked [^\n]+\n[\s\S]*release\.json/);
  if (withLogic) expect.soft(text, 'and the logic-only module\'s start').toMatch(/Logic-only start\s*\d+ ms/);
  expect.soft(text, 'and how long the compile took').toMatch(/tiny\.wasm\s*[\d.]+ k?B compiled in [\d.]+ ms/);
  const report = await copiedReport(page);
  expect.soft(report.compileRuns.length, 'which the report carries too').toBe(1);
  expect.soft(report.serverHeaders, 'this visit could not ask the host').toEqual({ offline: true });
  expect.soft(report.gate.measured, 'the report carries what the earlier visit measured').toMatchObject({
    release: A.release.id, figures: all, serverHeaders: { answers: { 'release.json': { status: 200 } } },
  });
  if (withLogic) expect.soft(report.gate.measured.logicOnly.startMs > 0, 'the logic-only module included').toBe(true);

  // A network that leads nowhere: the browser says it is online, and no
  // request gets through. That is no answer either, and it must not take the
  // place of the one that was kept.
  await closePanel(page);
  await page.evaluate(() => localStorage.setItem('test.offline', '0'));
  await server.ctl('/__dead?on=1');
  await openPanel(page);
  await sleep(600);
  await until(page, () => !/Asking/.test(document.getElementById('panel').textContent));
  expect.soft(await panelText(page), 'a host that cannot be reached is not an answer').toMatch(/No network now\s*asked [^\n]+\n[\s\S]*release\.json/);
  expect.soft((await kept()).serverHeaders.answers['release.json'], 'and the answer that was kept stays').toMatchObject({ status: 200 });
  expect.soft((await copiedReport(page)).serverHeaders['release.json'], 'the report says what this visit got').toEqual({ error: expect.any(String) });

  // The network is back: the host is asked again when the screen is opened,
  // not only once in a visit.
  await closePanel(page);
  await server.ctl('/__dead?on=0');
  await openPanel(page);
  await until(page, () => !/No network now|Asking/.test(document.getElementById('panel').textContent));
  text = await panelText(page);
  expect.soft(text, 'with a network again the host is asked again').toMatch(/THE HOST\s+index\.html/);
  expect.soft((await copiedReport(page)).serverHeaders['release.json'], 'and the report has this visit\'s answer').toMatchObject({ status: 200 });

  // Another build's measurements are not this build's. The newer build first
  // runs with no network, so that it has nothing of its own to show yet.
  const B = server.build('B', 2000, { logic: withLogic });
  await server.serve(B);
  await checkForUpdate(page);
  await until(page, () => !!globalThis.__exv2.waiting);
  await page.evaluate(() => localStorage.setItem('test.offline', '1'));
  await page.reload();
  await started(page);
  await until(page, () => !!globalThis.__exv2.figuresStored);
  expect.soft((await shellOf(page)).release, 'the newer build runs').toBe(B.release.id);
  await openPanel(page);
  await until(page, () => /Offline|No network now/.test(document.getElementById('panel').textContent));
  text = await panelText(page);
  expect.soft(text, 'and starts with nothing measured').toMatch(/Figures\s*tap Load all/);
  expect.soft(text, 'and with nothing the host told the older build').toMatch(/THE HOST\s+Offline\s*not asked/);
  if (withLogic) expect.soft(text, 'and with the logic-only module not run').toMatch(/Logic-only module \(option B\)\s*not run/);
  expect.soft(text, 'and with no compile timed').toMatch(/Compile both modules again\s*not run/);
  expect.soft((await copiedReport(page)).gate.checks.map(c => c.state), 'its gate is open').toEqual(['open', 'open', 'open', 'open', 'open']);
  await closePanel(page);
  await page.evaluate(() => localStorage.setItem('test.offline', '0'));
  await openPanel(page);
  await until(page, () => (JSON.parse(localStorage.getItem('exv2.diag.gate') || '{}').measured || {}).release === globalThis.__exv2.release.id);
  expect.soft(await kept(), 'what is kept from now on is its own, without the older build\'s pictures').toEqual({ release: B.release.id, at: expect.any(String), serverHeaders: expect.any(Object) });
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('frames are counted by the page while the app runs its scroll test', async ({ page, server }) => {
  const A = server.build('A', 1000);
  await server.serve(A);
  await page.goto(server.v2);
  await started(page);
  await settled(page);
  await page.evaluate(() => globalThis.__exv2.report('doing', '"scroll test"'));
  await sleep(700);
  await page.evaluate(() => {
    globalThis.__exv2.report('scroll', JSON.stringify({ frames: 40, within16_7: 100, p50: 16.7, p95: 16.9, max: 17 }));
    globalThis.__exv2.report('doing', '""');
  });
  await openPanel(page);
  await expect(page.locator('#panel')).toContainText('Frames during the scroll test');
  const bars = await page.evaluate(() => [...document.querySelectorAll('#panel .bar-row')].map(r => [r.querySelector('b').textContent, Number(r.querySelector('span').textContent)]));
  expect.soft(bars.map(b => b[0]), 'one bar per span of time').toEqual(['up to 8.3 ms', '16.7 ms', '25 ms', '33 ms', '50 ms', '100 ms', 'longer']);
  const counted = bars.reduce((n, b) => n + b[1], 0);
  expect.soft(counted, 'the frames of about 0.7 s were counted').toBeGreaterThan(10);
  await expect(page.locator('#panel')).toContainText(`Counted by the page: ${counted} frames`);
  // The share it names is the share of the first two bars.
  const said = await page.evaluate(() => (document.getElementById('panel').innerText.match(/Counted by the page: \d+ frames, ([\d.]+)% within 16\.7 ms/) || [])[1]);
  expect.soft(Number(said), 'the share within 16.7 ms is what the first two bars hold').toBe(Math.round((1000 * (bars[0][1] + bars[1][1])) / counted) / 10);
});

// A phone that runs out of memory closes the page without a word. The next
// visit has to be able to say so, and to say what the page was doing.
test('a visit that the system ended is noticed at the next start', async ({ context, server, seen, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium lets a test end a page the way a phone does');
  const A = server.build('A', 1000);
  await server.serve(A);
  const endings = page => page.evaluate(() => JSON.parse(localStorage.getItem('exv2.diag.endings') || '[]'));
  const noted = page => until(page, () => {
    const all = JSON.parse(localStorage.getItem('exv2.diag.visits') || '{}');
    return Object.keys(all).length >= 1 && document.visibilityState === 'visible';
  });

  // Left in the ordinary way: nothing to report.
  let page = await context.newPage();
  await page.goto(server.v2);
  await started(page);
  await noted(page);
  await page.goto(server.classic + '?classic=1');
  await page.waitForSelector('nav.tabbar');
  expect.soft(await page.evaluate(() => localStorage.getItem('exv2.diag.visits')), 'leaving takes the visit\'s note back').toBe('{}');
  await page.goto(server.v2);
  await started(page);
  await noted(page);
  expect.soft((await endings(page)).length === 0 && (await page.evaluate(() => globalThis.__exv2.lastVisit)) === null, 'a visit that was left leaves no note behind').toBe(true);

  // A second window while the first is still open: the first is not mistaken for a dead one.
  const second = await context.newPage();
  await second.goto(server.v2);
  await started(second);
  await noted(second);
  await sleep(300);
  expect.soft((await endings(second)).length === 0 && (await second.evaluate(() => globalThis.__exv2.lastVisit)) === null
    && (await second.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('exv2.diag.visits'))).length)) === 2,
  'a window that is still open is not taken for an ended visit').toBe(true);
  await second.close();

  // The app says what it is doing, and then the page dies.
  await page.evaluate(() => {
    globalThis.__exv2.report('doing', '"load all"');
    globalThis.__exv2.report('figures', '{"listed":122,"decoded":80}');
  });
  const cdp = await context.newCDPSession(page);
  const crashed = new Promise(resolve => page.once('crash', resolve));
  cdp.send('Page.crash').catch(() => {});
  await crashed;
  await page.close().catch(() => {});

  page = await context.newPage();
  await page.goto(server.v2);
  await started(page);
  await until(page, () => !!globalThis.__exv2.lastVisit);
  const last = await page.evaluate(() => globalThis.__exv2.lastVisit);
  expect.soft(last.values, 'it is noticed at the next start, with what the page was doing').toMatchObject({ doing: 'load all', figures: { decoded: 80 }, standin: { label: 'A' } });
  await openPanel(page);
  const text = await panelText(page);
  expect.soft(text, 'the screen says so').toMatch(/VISITS THE SYSTEM ENDED/);
  expect.soft(text).toMatch(/during load all · 80 of 122 figures decoded/);
  expect.soft(text, 'and the gate\'s last check fails').toMatch(/The system ended a visit while the app was on screen/);
  await page.close();

  // It is told once, and kept for the report.
  page = await context.newPage();
  await page.goto(server.v2);
  await started(page);
  await noted(page);
  await sleep(300);
  expect.soft((await page.evaluate(() => globalThis.__exv2.lastVisit)) === null && (await endings(page)).length === 1, 'it is noticed once and kept for the report').toBe(true);
  expect.soft((await endings(page))[0].release, 'with the build that was running').toBe(A.release.id);

  // What another build did is listed, and is not held against this one.
  await page.evaluate(() => {
    const all = JSON.parse(localStorage.getItem('exv2.diag.endings'));
    all[0].release = 'an-earlier-build';
    localStorage.setItem('exv2.diag.endings', JSON.stringify(all));
  });
  await openPanel(page);
  const later = await panelText(page);
  expect.soft(later, 'an ended visit of another build is still listed').toMatch(/VISITS THE SYSTEM ENDED/);
  expect.soft(later, 'and does not fail this build\'s check').not.toMatch(/The system ended a visit while the app was on screen/);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('Remove v2 takes away everything of v2, and keeps the classic app\'s data and the copies of it', async ({ page, server }) => {
  const A = server.build('A', 1000);
  await server.serve(A);
  await page.goto(server.classic + '?classic=1');
  await page.waitForSelector('nav.tabbar');
  const log = JSON.stringify([{ t: 1, d: '2026-12-01', ex: 'push-up', mode: 'reps', v: 12 }]);
  await page.evaluate(log => localStorage.setItem('exercises.log', log), log);
  const data = () => page.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => k.startsWith('exercises.')).sort()));
  const before = await data();
  await page.goto(server.v2);
  await started(page);
  await settled(page);
  expect((await storeOf(page)).copies, 'v2 has made its copy of the data').toBe(1);
  // What other apps of this site keep: the classic app's cache, and one more.
  await page.evaluate(async () => { await (await caches.open('another-app')).put('/exercises/another-app/file', new Response('kept')); });
  const others = () => page.evaluate(async () => (await caches.keys()).filter(k => !k.startsWith('exv2-')).sort());
  const othersBefore = await others();
  expect(othersBefore, 'another app has a cache on this site').toContain('another-app');
  await openPanel(page);
  await expect(page.locator('#panel')).toContainText('The copies of your data stay on this device');
  await page.click('#removeV2');
  await page.waitForSelector('nav.tabbar');
  const left = await page.evaluate(async () => ({
    caches: (await caches.keys()).filter(k => k.startsWith('exv2-')),
    keys: Object.keys(localStorage).filter(k => k.startsWith('exv2.')),
    workers: (await navigator.serviceWorker.getRegistrations()).map(r => r.scope).filter(s => s.endsWith('/v2/')),
  }));
  expect.soft(left, 'nothing of v2 is left').toEqual({ caches: [], keys: [], workers: [] });
  expect.soft((await others()).filter(k => othersBefore.includes(k)), 'what other apps keep on this site is untouched').toEqual(othersBefore);
  expect.soft(await data(), 'the classic app\'s data is as it was').toBe(before);
  const copies = await copiesOf(page);
  expect.soft(copies.length, 'the copy of the data is still on the device').toBe(1);
  expect.soft(copies[0].keys['exercises.log'], 'with the data in it').toBe(log);
  expect.soft(page.url(), 'and the classic app is open').toBe(server.classic);

  // Installed again, v2 finds the copy, and makes no second one of the same data.
  await page.goto(server.v2);
  await started(page);
  await settled(page);
  expect.soft((await shellOf(page)).snapshot, 'installed again, it sees that the copy is already there').toMatchObject({ kept: false });
  expect.soft((await storeOf(page)).copies).toBe(1);
});
