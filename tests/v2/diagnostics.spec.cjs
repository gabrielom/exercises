// The Diagnostics screen: what it shows, the report it copies, the gate's
// checks, what the app offers to do from it, and what it says about a visit
// that the system ended.

const fs = require('node:fs');
const path = require('node:path');
const { test, expect, REPO, sleep, until, started, settled, shellOf, storeOf, copiesOf, checkForUpdate, closePanel, openPanel, panelText,
  copiedReport } = require('./support.cjs');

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
    'COPIES OF YOUR DATA', 'before 2.0.0-testA first ran', 'START', 'Splash painted', 'Usable screen', 'THE GATE', '0 of 3 pass', 'THE APP',
    'BROWSER', 'WebAssembly with garbage collection', 'Safari 27.2 float bug', 'THE HOST', 'release.json', 'app.mjs', 'CLASSIC AND V2']) {
    expect.soft(text, 'the screen has: ' + part).toContain(part);
  }
  if (browserName === 'chromium') {
    expect.soft(text, 'the Safari bug is not reported in Chromium').toMatch(/Safari 27\.2 float bug\s*not present here/);
    expect.soft(text, 'Chromium is told which compiled code is kept').toMatch(/Compiled code kept for the next start\s*tiny\.wasm/);
  }
  expect.soft(text.includes('secret-exercise'), 'nothing of the data itself is shown').toBe(false);
  expect.soft(text.includes('Fingers the browser took away'), 'and nothing of fingers that the browser took away, where it took none').toBe(false);

  await page.fill('#deviceNote', 'Test phone, OS 1.0');
  if (withLogic) {
    await page.click('#runLogic');
    await until(page, () => /Logic-only start/.test(document.getElementById('panel').textContent), null, 20000);
    expect.soft(await page.textContent('#logic-root'), 'the logic-only module runs and shows its row').not.toMatch(/^(not run|failed)/);
  }
  await page.click('#runCompile');
  await until(page, () => /compiled in \d+ ms/.test(document.getElementById('panel').textContent));

  const report = await copiedReport(page);
  expect.soft(report, 'the report says what it is').toMatchObject({ report: 'exercises-v2-diagnostics', format: 3, note: 'Test phone, OS 1.0' });
  expect.soft(report.release, 'which build').toMatchObject({ id: A.release.id, version: '2.0.0-testA', seq: 1000 });
  expect.soft(report.thisLaunch, 'how this launch went').toMatchObject({ kind: 'first install', failed: null, install: { first: true }, snapshot: { kept: true } });
  expect.soft(report.thisLaunch.marks.ready > 0 && report.launches.length === 1 && report.launches[0].readyMs === report.thisLaunch.marks.ready, 'with its times').toBe(true);
  expect.soft(report.serverHeaders['release.json'], 'what the host sends').toMatchObject({ status: 200 });
  expect.soft(typeof report.tailCallBug.present, 'whether the Safari bug is here').toBe('boolean');
  expect.soft(report.features, 'what the browser can do').toMatchObject({ webAssemblyGc: true, webAssemblyExceptions: true, compileAllowed: true, serviceWorker: true, answeredByOwnWorker: true });
  expect.soft(report.update, 'the last look for a newer build').toMatchObject({ result: 'current', error: null });
  expect.soft(report.kept, 'what is kept on the device').toMatchObject({ files: (await storeOf(page)).files, copies: [{ release: A.release.id, keys: expect.any(Number), bytes: expect.any(Number) }] });
  expect.soft(report.gate.checks.map(c => c.id), 'the three checks of the gate').toEqual(['offlineStart', 'scrolling', 'tenMinutes']);
  expect.soft(report.compileRuns.length, 'the compile timing that was run').toBe(1);
  if (withLogic) expect.soft(report.logicOnly.startMs > 0, 'the logic-only module\'s start').toBe(true);
  expect.soft(report.classic.storage, 'the classic app\'s data is counted').toMatchObject({ logEntries: 1 });
  expect.soft(report.own, 'and so is v2\'s own copy of it, of which the stand-in keeps none').toEqual({ keys: 0, characters: 0, bytesAsStored: 0 });
  expect.soft(JSON.stringify(report).includes('secret-exercise'), 'and never copied').toBe(false);
  expect.soft(report.thirdPartyOrigins, 'no request to anyone else').toEqual([]);
  expect.soft(report.errors, 'no errors').toEqual([]);
  expect.soft([report.lostFingers, 'lostFingers' in report.gate.measured], 'no finger that the browser took away without a word, in this visit or for the build').toEqual([0, false]);
  // Everything the reports of milestones 0 and 2 had is still there under the same names, but the marks of the gate.
  for (const key of ['at', 'note', 'device', 'features', 'release', 'waitingRelease', 'thisLaunch', 'launches', 'compileRuns', 'endedInView', 'app',
    'tailCallBug', 'serverHeaders', 'logicOnly', 'classic', 'thirdPartyOrigins', 'launchInV2', 'errors',
    'gate', 'update', 'kept', 'frames', 'session', 'silent', 'stuck', 'renewed']) {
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

test('the gate: three checks, each measured by the device', async ({ page, server, context }) => {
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
  expect(await states(), 'nothing has been tried yet').toEqual(['open', 'open', 'open']);
  await expect(check(1)).toContainText('Turn on airplane mode');
  await expect(check(2)).toContainText('Tap Scroll test below');
  expect.soft(await page.locator('#panel [data-mark]').count(), 'no check is left for a person to mark').toBe(0);

  // 2: what the app measures and reports.
  await page.evaluate(() => globalThis.__exv2.report('scroll', JSON.stringify({ frames: 1200, seconds: 12, within16_7: 94.9, p50: 8.3, p95: 17.1, max: 41, columns: 2 })));
  expect.soft((await states())[1], 'scrolling fails just under 95%').toBe('fails');
  await expect(page.locator('#panel')).toContainText('0 of 3 pass, 1 fails');
  await page.evaluate(() => globalThis.__exv2.report('scroll', JSON.stringify({ frames: 1200, seconds: 12, within16_7: 97.3, p50: 8.3, p95: 15.9, max: 41, columns: 2 })));
  await expect(check(2)).toContainText('97.3% of 1200 frames');
  expect.soft((await states())[1], 'scrolling passes at 95% or more').toBe('passes');
  // A test that was cut short reports no frames, and is no result.
  await page.evaluate(() => globalThis.__exv2.report('scroll', JSON.stringify({ frames: 0 })));
  expect.soft((await states())[1], 'a scroll test without frames leaves the check open').toBe('open');
  await expect(check(2)).toContainText('Tap Scroll test below');
  await page.evaluate(() => globalThis.__exv2.report('scroll', JSON.stringify({ frames: 1200, seconds: 12, within16_7: 97.3, p50: 8.3, p95: 15.9, max: 41, columns: 2 })));

  // What an earlier build left of the two checks that a person marked is read by nobody.
  await page.evaluate(() => {
    const gate = JSON.parse(localStorage.getItem('exv2.diag.gate'));
    gate.marks = { keypad: { result: 'fail', at: '2026-12-19T10:00:00.000Z', release: 'an-earlier-build' }, voiceover: { result: 'fail', at: '2026-12-19T10:00:00.000Z', release: 'an-earlier-build' } };
    localStorage.setItem('exv2.diag.gate', JSON.stringify(gate));
    globalThis.__exv2.changed();
  });
  expect.soft(await states(), 'marks of an earlier build fail nothing').toEqual(['open', 'passes', 'open']);

  // 3: ten minutes on screen. The test cannot wait that long; it reads what a long visit would have left.
  await expect(check(3)).toContainText('0 min');
  const longest = ms => page.evaluate(([id, ms]) => {
    const gate = JSON.parse(localStorage.getItem('exv2.diag.gate'));
    gate.session = { release: id, ms, errors: 0, at: new Date().toISOString() };
    localStorage.setItem('exv2.diag.gate', JSON.stringify(gate));
    globalThis.__exv2.changed();
  }, [A.release.id, ms]);
  await longest(10 * 60 * 1000 - 1000);
  await expect(check(3)).toContainText('9 min 59 s so far');
  expect.soft((await states())[2], 'a second short of ten minutes is not ten minutes').toBe('open');
  await longest(10 * 60 * 1000 + 5000);
  await expect(check(3)).toContainText('10 min 05 s so far');
  expect.soft((await states())[2]).toBe('passes');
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
  expect.soft(await states(), 'all three pass').toEqual(['passes', 'passes', 'passes']);
  await expect(page.locator('#panel')).toContainText('3 of 3 pass.');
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

  // The app says how many pictures it holds whenever that has changed, also
  // while the grid scrolls. That is the state of one visit and is not written
  // down for the next: a write for every row of pictures would land in the
  // middle of the scroll test. The scroll test's result is what is kept.
  await page.evaluate(() => globalThis.__exv2.report('figures', JSON.stringify({ listed: 122, decoded: 40, held: 40, failed: 0, decodeMs: 300, decodedBytes: 16384000 })));
  await sleep(200);
  expect.soft((await kept()).figures, 'the pictures that are held are not written down').toBeUndefined();
  const scroll = { frames: 1200, seconds: 12.5, within16_7: 97.3, p50: 8.3, p95: 15.9, max: 41, columns: 2 };
  await page.evaluate(v => globalThis.__exv2.report('scroll', JSON.stringify(v)), scroll);
  // What the app reports of its player is kept as well: the figures it decoded
  // at their full size, its chimes, and what the browser said to the wish
  // that the screen stay on during a countdown. A phone's report is copied
  // visits after the countdown that it is about.
  const playerFigures = { decoded: 7, held: 0, failed: 0, decodeMs: 180, slowestMs: 41 };
  const effects = { sound: 'running', chimes: 3, dropped: 1, stuck: 0, screen: 'released', screenWhileCounting: ['held', 'refused (NotAllowedError)'] };
  // And how late it noticed that a countdown was over: the app says so at each
  // one's end, for its whole visit.
  const countdowns = { ended: 3, within50: 2, latestMs: 63, away: 1 };
  await page.evaluate(([figures, sound, ends]) => {
    globalThis.__exv2.report('playerFigures', JSON.stringify(figures));
    globalThis.__exv2.report('effects', JSON.stringify(sound));
    globalThis.__exv2.report('countdowns', JSON.stringify({ ended: 1, within50: 1, latestMs: 12, away: 0 }));
    globalThis.__exv2.report('countdowns', JSON.stringify(ends));
  }, [playerFigures, effects, countdowns]);
  await until(page, () => { const kept = JSON.parse(localStorage.getItem('exv2.diag.gate') || '{}').measured || {}; return !!kept.scroll && !!kept.playerFigures && !!kept.effects; });

  await openPanel(page);
  await until(page, () => /release\.json/.test(document.getElementById('panel').textContent));
  if (withLogic) {
    await page.click('#runLogic');
    await until(page, () => /Logic-only start/.test(document.getElementById('panel').textContent), null, 20000);
  }
  await page.click('#runCompile');
  await until(page, () => /compiled in \d+ ms/.test(document.getElementById('panel').textContent));
  const first = await kept();
  expect.soft(first.scroll, 'the result of the scroll test is kept').toEqual(scroll);
  expect.soft([first.playerFigures, first.effects], 'and what the player reported').toEqual([playerFigures, effects]);
  expect.soft(first.countdowns, 'and the countdowns that ended, each counted once').toEqual(countdowns);
  expect.soft(first.figures, 'and the pictures of the moment are not').toBeUndefined();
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
  expect.soft(text, 'the screen still shows the scroll test').toMatch(/Scrolling\s*97\.3% of 1200 frames within 16\.7 ms · p95 15\.9 ms/);
  expect.soft(text, 'in the gate as well').toMatch(/97\.3% of 1200 frames · 95 in 100 took 15\.9 ms or less/);
  expect.soft(text, 'and the figures that the player decoded').toMatch(/Figures in the player\s*7 decoded in 180 ms · the slowest 41 ms/);
  expect.soft(text, 'and its chimes, with the one that could not sound').toMatch(/Chimes\s*3 chimes · 1 could not sound in time · sound is running/);
  expect.soft(text, 'and every answer to the wish that the screen stay on').toMatch(/Screen kept on in a countdown\s*held, then refused \(NotAllowedError\)/);
  expect.soft(text, 'and how late the ends of its countdowns were noticed').toMatch(/Countdowns that ended\s*3 · 2 within 50 ms · the latest after 63 ms · 1 more while the app was not in view/);
  expect.soft(text, 'and says of the pictures only what this visit knows').toMatch(/Pictures\s*none decoded yet/);
  expect.soft(text, 'and what the host answered, and when it was asked').toMatch(/No network now\s*asked [^\n]+\n[\s\S]*release\.json/);
  if (withLogic) expect.soft(text, 'and the logic-only module\'s start').toMatch(/Logic-only start\s*\d+ ms/);
  expect.soft(text, 'and how long the compile took').toMatch(/tiny\.wasm\s*[\d.]+ k?B compiled in [\d.]+ ms/);
  const report = await copiedReport(page);
  expect.soft(report.compileRuns.length, 'which the report carries too').toBe(1);
  expect.soft(report.serverHeaders, 'this visit could not ask the host').toEqual({ offline: true });
  expect.soft(report.gate.measured, 'the report carries what the earlier visit measured').toMatchObject({
    release: A.release.id, scroll, playerFigures, effects, countdowns, serverHeaders: { answers: { 'release.json': { status: 200 } } },
  });
  // The countdowns are counted over the visits of a build: a routine is done
  // in one visit and the report is copied in another.
  await page.evaluate(() => globalThis.__exv2.report('countdowns', JSON.stringify({ ended: 1, within50: 1, latestMs: 4, away: 0 })));
  await page.evaluate(() => globalThis.__exv2.report('countdowns', JSON.stringify({ ended: 2, within50: 2, latestMs: 9, away: 1 })));
  expect.soft(await panelText(page), 'what this visit counts is added to what the visits before it counted').toMatch(/Countdowns that ended\s*5 · 4 within 50 ms · the latest after 63 ms · 2 more while the app was not in view/);
  const both = await copiedReport(page);
  expect.soft(both.gate.measured.countdowns, 'in the report as well').toEqual({ ended: 5, within50: 4, latestMs: 63, away: 2 });
  expect.soft(both.app.countdowns, 'which also says what this visit counted').toEqual({ ended: 2, within50: 2, latestMs: 9, away: 1 });
  await expect.soft(page.locator('#panel .row.bad').filter({ hasText: 'Countdowns that ended' }), 'one that was noticed too late marks the row').toHaveCount(1);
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
  expect.soft(text, 'and starts with nothing measured').toMatch(/Scrolling\s*tap Scroll test/);
  expect.soft(text, 'and with no countdown').not.toMatch(/Countdowns that ended/);
  expect.soft(text, 'and with nothing the host told the older build').toMatch(/THE HOST\s+Offline\s*not asked/);
  if (withLogic) expect.soft(text, 'and with the logic-only module not run').toMatch(/Logic-only module \(option B\)\s*not run/);
  expect.soft(text, 'and with no compile timed').toMatch(/Compile both modules again\s*not run/);
  expect.soft((await copiedReport(page)).gate.checks.map(c => c.state), 'its gate is open').toEqual(['open', 'open', 'open']);
  // The first thing that it has of its own is a countdown.
  const ownEnds = { ended: 1, within50: 1, latestMs: 5, away: 0 };
  await page.evaluate(ends => globalThis.__exv2.report('countdowns', JSON.stringify(ends)), ownEnds);
  expect.soft(await kept(), 'and it is not counted with the older build\'s').toEqual({ release: B.release.id, at: expect.any(String), countdowns: ownEnds });
  await expect.soft(page.locator('#panel .row.good').filter({ hasText: 'Countdowns that ended' }), 'one that was noticed in time is good').toHaveCount(1);
  await closePanel(page);
  await page.evaluate(() => localStorage.setItem('test.offline', '0'));
  await openPanel(page);
  await until(page, () => !!(JSON.parse(localStorage.getItem('exv2.diag.gate') || '{}').measured || {}).serverHeaders);
  expect.soft(await kept(), 'what is kept from now on is its own, without the older build\'s scroll test').toEqual({ release: B.release.id, at: expect.any(String), countdowns: ownEnds, serverHeaders: expect.any(Object) });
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

// The app says what this screen may ask of it, by name (Shell.offer in
// platform/). Here the test offers in the app's place.
test('what the app offers is a button: the screen steps aside for it, and comes back when the app has said that it is through', async ({ page, server, seen }) => {
  const A = server.build('A', 1000);
  await server.serve(A);
  await page.goto(server.v2);
  await started(page);
  await settled(page);
  await openPanel(page);
  expect(await page.locator('#panel [data-offer]').count(), 'an app that offers nothing gets no button').toBe(0);
  await page.evaluate(() => {
    const shell = globalThis.__exv2;
    globalThis.__asked = [];
    shell.offers['Scroll test'] = Object.assign(() => { globalThis.__asked.push('scroll'); }, { ask: '', restart: false });
    shell.offers['Break <b>it</b>'] = Object.assign(() => { throw new Error('the app could not do that'); }, { ask: '', restart: false });
    shell.changed();
  });
  const hidden = () => page.evaluate(() => document.getElementById('panel').hidden);
  const asked = () => page.evaluate(() => globalThis.__asked.splice(0));
  expect.soft(await page.locator('#panel [data-offer]').allTextContents(), 'a button each, named as the app named it, and as text').toEqual(['Scroll test', 'Break <b>it</b>']);
  await expect(page.locator('#panel .row.check').nth(1)).toContainText('Tap Scroll test below');

  // What the app does, it does on its own screen, which lies under this one.
  await page.getByRole('button', { name: 'Scroll test', exact: true }).click();
  expect(await asked(), 'the app is asked once').toEqual(['scroll']);
  expect(await hidden(), 'and the screen steps aside').toBe(true);
  // Whatever else the app reports meanwhile does not bring the screen back.
  await page.evaluate(() => globalThis.__exv2.report('figures', '{"listed":122,"decoded":8,"held":8,"failed":0,"decodeMs":30,"decodedBytes":3276800}'));
  expect(await hidden(), 'the app has not begun yet').toBe(true);
  await page.evaluate(() => globalThis.__exv2.report('doing', '"scroll test"'));
  await page.evaluate(() => globalThis.__exv2.report('figures', '{"listed":122,"decoded":20,"held":20,"failed":0,"decodeMs":80,"decodedBytes":8192000}'));
  expect(await hidden(), 'nor while the app is at it').toBe(true);
  // A few frames pass, as they do while the app scrolls: the page counts them.
  await page.evaluate(() => new Promise(resolve => {
    let frames = 0;
    const frame = () => (++frames < 6 ? requestAnimationFrame(frame) : resolve());
    requestAnimationFrame(frame);
  }));
  await page.evaluate(() => {
    globalThis.__exv2.report('scroll', JSON.stringify({ frames: 1200, seconds: 12.5, within16_7: 97.3, p50: 8.3, p95: 15.9, max: 41, columns: 2 }));
    globalThis.__exv2.report('doing', '""');
  });
  expect(await hidden(), 'through: the screen is back').toBe(false);
  const text = await panelText(page);
  expect.soft(text, 'with what the app found').toMatch(/Scrolling\s*97\.3% of 1200 frames within 16\.7 ms · p95 15\.9 ms/);
  expect.soft(text, 'and the pictures it holds').toMatch(/Pictures\s*20 decoded in 80 ms · 20 in memory, 8\.19 MB/);
  expect.soft(text, 'and the frames the page counted itself meanwhile').toMatch(/FRAMES DURING THE SCROLL TEST/);

  // Opened by hand while the app is at it, the screen stays when the app is through.
  await page.getByRole('button', { name: 'Scroll test', exact: true }).click();
  await page.evaluate(() => globalThis.__exv2.report('doing', '"scroll test"'));
  await openPanel(page);
  await page.evaluate(() => globalThis.__exv2.report('doing', '""'));
  expect(await hidden(), 'and is not closed by the end of what it was not waiting for').toBe(false);
  await asked();

  // Something the app could not do: the screen does not stay away for it, and says what went wrong.
  await page.getByRole('button', { name: 'Break <b>it</b>', exact: true }).click();
  expect(await hidden(), 'the screen is there').toBe(false);
  await expect(page.locator('#panel')).toContainText('the app could not do that');
  expect.soft(seen.errors, 'and nothing was thrown at the page').toEqual([]);
});

// A device as far as the screen asks for one: its name for itself, whether a
// page can make it vibrate, and whether it has switches among its fields. A
// browser that has no such switches keeps an ordinary tick box in their place,
// which moves as they do.
const device = ({ name, vibrates, switches }) => {
  Object.defineProperty(Navigator.prototype, 'userAgent', { configurable: true, get: () => `Mozilla/5.0 (${name}) AppleWebKit/605.1.15 (KHTML, like Gecko)` });
  delete Navigator.prototype.vibrate;
  if (vibrates) Navigator.prototype.vibrate = () => true;
  delete HTMLInputElement.prototype.switch;
  if (switches) Object.defineProperty(HTMLInputElement.prototype, 'switch', { configurable: true, get() { return this.hasAttribute('switch'); } });
};
const anIPhone = { name: 'iPhone; CPU iPhone OS 18_7 like Mac OS X', vibrates: false, switches: true };

test('on an iPhone the screen has three things to tap, of which a finger says whether it felt them, and the answers stay with the build and go into the report', async ({ page, server, seen }) => {
  await server.serve(server.build('A', 1000));
  await page.goto(server.v2);
  await started(page);
  await openPanel(page);
  const heading = page.getByRole('heading', { name: 'A tap you can feel' });
  await expect(heading, 'the browser of the test is not asked').toHaveCount(0);
  expect((await copiedReport(page)).gate.measured?.feel, 'and its report says nothing of it').toBeUndefined();
  // Nor is any other device than the one that it is about.
  for (const [what, other] of [
    ['a Mac, whose Safari has such switches and nothing to tick with', { name: 'Macintosh; Intel Mac OS X 10_15_7', vibrates: false, switches: true }],
    ['a phone that can vibrate', { name: 'Linux; Android 16; Pixel 9', vibrates: true, switches: true }],
    ['an iPhone from before there were such switches', { ...anIPhone, switches: false }],
  ]) {
    const tab = await page.context().newPage();
    await tab.addInitScript(device, other);
    await tab.goto(server.v2);
    await started(tab);
    await openPanel(tab);
    await expect(tab.getByRole('heading', { name: 'Browser', exact: true }), what).toHaveCount(1);
    await expect(tab.getByRole('heading', { name: 'A tap you can feel' }), what).toHaveCount(0);
    await tab.close();
  }

  await page.addInitScript(device, anIPhone);
  await page.reload();
  await started(page);
  await openPanel(page);
  await expect(heading).toHaveCount(1);
  const feel = async () => (await copiedReport(page)).gate.measured?.feel?.ways;
  expect(await feel(), 'nothing is noted before anything was tapped').toBeUndefined();

  // The switch itself, a label that lies over one, and a button whose script taps a label. Each moves its own switch and no other.
  const moved = () => page.evaluate(() => ['switch', 'label', 'script'].map(way => document.getElementById('feel-' + way).checked));
  await page.click('#feel-switch');
  expect(await moved()).toEqual([true, false, false]);
  await page.click('#feelLabel');
  expect(await moved()).toEqual([true, true, false]);
  await page.click('#feelScript');
  expect(await moved()).toEqual([true, true, true]);
  await page.click('#feelScript');
  expect(await moved()).toEqual([true, true, false]);
  expect(await feel()).toEqual({ switch: { taps: 1, moved: 1, felt: null }, label: { taps: 1, moved: 1, felt: null }, script: { taps: 2, moved: 2, felt: null } });

  // What was felt. An answer can be taken back by the other one.
  const answer = (way, words) => page.locator(`[data-feel="${way}"]`, { hasText: words });
  const chosen = () => page.locator('[data-feel][aria-pressed="true"]').evaluateAll(all => all.map(button => button.dataset.feel + ': ' + button.textContent));
  expect(await chosen()).toEqual([]);
  await answer('switch', 'I felt it').click();
  await answer('label', 'I felt it').click();
  await answer('script', 'I felt it').click();
  await answer('script', 'Nothing').click();
  expect(await chosen()).toEqual(['switch: I felt it', 'label: I felt it', 'script: Nothing']);
  expect(await moved(), 'the switches stand as they were left').toEqual([true, true, false]);
  const ways = { switch: { taps: 1, moved: 1, felt: true }, label: { taps: 1, moved: 1, felt: true }, script: { taps: 2, moved: 2, felt: false } };
  expect(await feel()).toEqual(ways);

  // The report is often copied in a later visit.
  await page.reload();
  await started(page);
  await openPanel(page);
  expect(await chosen(), 'a later visit of the same build still has the answers').toEqual(['switch: I felt it', 'label: I felt it', 'script: Nothing']);
  await page.click('#feelLabel');
  expect(await feel()).toEqual({ ...ways, label: { taps: 2, moved: 2, felt: true } });

  // A switch that the browser does not move is one that a page can tell of: the tap is counted, and nothing else.
  await page.evaluate(() => { document.getElementById('feelLabel').addEventListener('click', e => { e.preventDefault(); }, true); });
  await page.click('#feelLabel');
  expect((await feel()).label).toEqual({ taps: 3, moved: 2, felt: true });

  // Another build starts with none.
  await server.serve(server.build('B', 2000));
  await checkForUpdate(page);
  await page.reload();
  await started(page);
  await openPanel(page);
  expect((await copiedReport(page)).release.version).toBe('2.0.0-testB');
  expect(await chosen(), 'what was felt is said of a build').toEqual([]);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('a key of a keyboard that is pressed while the screen is open goes no further than the shell: the app under it hears none, and a button and a switch of the screen still answer to one', async ({ page, server, seen }) => {
  const A = server.build('A', 1000);
  await server.serve(A);
  await page.goto(server.v2);
  await started(page);
  await settled(page);
  // The app listens for keys on the whole window (platform/, BrowserPage.onKey). So does this.
  await page.evaluate(() => { globalThis.__keys = []; addEventListener('keydown', event => globalThis.__keys.push(event.key)); });
  const keys = () => page.evaluate(() => globalThis.__keys.splice(0));
  const hidden = () => page.evaluate(() => document.getElementById('panel').hidden);
  await page.keyboard.press('5');
  await page.keyboard.press('Escape');
  expect(await keys(), 'with the app on the screen, the app hears a key').toEqual(['5', 'Escape']);
  await openPanel(page);
  for (const key of ['5', 'Backspace', 'Escape', 'Enter']) await page.keyboard.press(key);
  expect(await keys(), 'under the Diagnostics screen it hears none').toEqual([]);
  expect(await hidden(), 'and no key closes that screen').toBe(false);
  // What the screen does with a key itself is left as it is: its switch is no button, and listens for
  // the space bar and for Enter. The screen draws itself anew whenever something that it shows comes
  // in, and what had the keyboard is gone with the old drawing. A key that was pressed just then went
  // to nothing, so the test asks where each key arrived and presses again.
  await page.evaluate(() => { globalThis.__on = []; document.getElementById('panel').addEventListener('keydown', event => globalThis.__on.push(event.target.id), true); });
  const pressOn = async (id, key) => {
    for (let tries = 0; tries < 20; tries++) {
      await page.focus('#' + id);
      await page.keyboard.press(key);
      if ((await page.evaluate(() => globalThis.__on.splice(0))).includes(id)) return;
    }
    throw new Error(`${key} never arrived on #${id}`);
  };
  const launch = () => page.evaluate(() => [document.getElementById('toggleLaunch').getAttribute('aria-checked'), localStorage.getItem('exv2.launch')]);
  expect(await launch(), 'the switch starts off').toEqual(['false', null]);
  await pressOn('toggleLaunch', 'Space');
  expect(await launch(), 'the space bar turns the screen\'s switch on').toEqual(['true', '1']);
  await pressOn('toggleLaunch', '5');
  expect(await launch(), 'another key leaves it').toEqual(['true', '1']);
  await pressOn('toggleLaunch', 'Enter');
  expect(await launch(), 'and Enter turns it off again').toEqual(['false', null]);
  await pressOn('deviceNote', 'Escape');
  expect(await hidden(), 'Escape in the field for the device\'s name closes nothing').toBe(false);
  expect(await keys(), 'and the app has heard none of these keys').toEqual([]);
  // What a key does by itself is left as well: the button that has the keyboard is pressed by Enter.
  await pressOn('closePanel', 'Enter');
  expect(await hidden(), 'a button of the screen is still pressed by a key: Done closes the screen').toBe(true);
  expect(await keys(), 'and the app has not heard that key either').toEqual([]);
  // The button that closed the screen can still have the keyboard, hidden as it is, and how long it
  // keeps it is the browser's to say. So the test hands a key to that button itself: a key that
  // arrives on a thing of the closed screen is the app's.
  await page.evaluate(() => document.getElementById('closePanel').dispatchEvent(new KeyboardEvent('keydown', { key: '8', bubbles: true, cancelable: true })));
  expect(await keys(), 'a key that arrives on a thing of the closed screen goes on to the app').toEqual(['8']);
  await page.keyboard.press('7');
  expect(await keys(), 'with the screen closed the app hears keys again').toEqual(['7']);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('what cannot be taken back is asked about first, done only while nothing is running, and followed by a new start where the app asks for one', async ({ page, server, seen }) => {
  const A = server.build('A', 1000);
  await server.serve(A);
  await page.goto(server.v2);
  await started(page);
  await settled(page);
  const offer = () => page.evaluate(() => {
    const shell = globalThis.__exv2;
    globalThis.__first = true;                                    // gone when the page has started anew
    shell.offers['Replace it all'] = Object.assign(() => { localStorage.setItem('test.replaced', String(Number(localStorage.getItem('test.replaced') || 0) + 1)); },
      { ask: 'Everything of v2 <b>goes</b>.', restart: true });
    shell.changed();
  });
  await offer();
  await openPanel(page);
  const button = page.getByRole('button', { name: 'Replace it all', exact: true });
  const done = () => page.evaluate(() => localStorage.getItem('test.replaced'));
  const said = () => page.evaluate(() => { const note = document.getElementById('note'); const text = note.textContent; note.textContent = ''; return text; });
  await expect(page.locator('#panel .actions', { has: page.locator('#removeV2') }).locator('[data-offer]'), 'it stands with what else cannot be taken back').toHaveText('Replace it all');

  // An app that has not said whether anything is running is never started anew under it.
  await button.click();
  expect.soft(await said()).toBe('Something is running. Finish it first.');
  expect.soft(await page.locator('#asking').count(), 'so there is nothing to ask yet').toBe(0);
  await page.evaluate(() => { globalThis.__exv2.quiet = () => false; });
  await button.click();
  expect.soft(await said(), 'nor one that says something is').toBe('Something is running. Finish it first.');
  expect(await done(), 'nothing was done').toBeNull();

  // Nothing is running: the question comes first, in the app's words, as text.
  await page.evaluate(() => { globalThis.__exv2.quiet = () => true; });
  await button.click();
  await expect(page.locator('#asking')).toHaveText('Replace it all? Everything of v2 <b>goes</b>.');
  expect(await done(), 'asking is not doing').toBeNull();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect.soft(await page.locator('#asking').count(), 'Cancel takes the question away').toBe(0);
  expect(await done(), 'and nothing was done').toBeNull();

  // Something began between the question and the answer.
  await button.click();
  await page.evaluate(() => { globalThis.__exv2.quiet = () => false; });
  await page.getByRole('button', { name: 'Go ahead', exact: true }).click();
  expect.soft(await said()).toBe('Something is running. Finish it first.');
  expect.soft(await page.locator('#asking').count(), 'the question is put again next time').toBe(0);
  expect(await done(), 'nothing was done').toBeNull();

  // Asked and answered: it is done once, and the page starts anew.
  await page.evaluate(() => { globalThis.__exv2.quiet = () => true; });
  await button.click();
  await page.getByRole('button', { name: 'Go ahead', exact: true }).click();
  await until(page, () => !globalThis.__first && !!globalThis.__exv2 && !!globalThis.__exv2.marks.ready);
  await started(page);
  expect(await done(), 'done once').toBe('1');
  expect.soft(await page.evaluate(() => document.getElementById('panel').hidden), 'the new start shows the app').toBe(true);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

// ————— a finger that left without a word —————
//
// A browser tells a page of a finger as a pointer and as a touch, and the
// app's canvas holds a finger to be down until its pointer lifts
// (shell/boot.js, "a finger that left without a word"). What that does to
// the real app under a real finger is in real.spec.cjs, in Chromium. Here
// the page is told of fingers event by event, which both test browsers take
// alike: what the page makes of each order of them, and what the report
// keeps. One step is one task of the page, and it ends on a timer that is set
// after the page's own, so it reads when the page has looked.
test('a finger that the browser takes off the screen without a word: the page says so to what the finger came down on, once the browser\'s own list is empty, and the report counts it over the visits of a build', async ({ page, server, seen }) => {
  const A = server.build('A', 1000);
  await server.serve(A);
  await page.goto(server.v2);
  await started(page);
  await settled(page);
  // A thing on the page for the fingers to come down on, and a canvas in a
  // shadow root, which is where the app's own canvas is.
  const things = () => page.evaluate(() => {
    const plain = document.createElement('div'), host = document.createElement('div'), within = document.createElement('canvas'), leaving = document.createElement('div');
    host.attachShadow({ mode: 'open' }).append(within);
    document.getElementById('app').append(plain, host, leaving);
    globalThis.__said = [];
    const hear = (thing, name) => thing.addEventListener('pointercancel', event => globalThis.__said.push(`${event.pointerType} ${event.pointerId}, to ${name}`));
    hear(plain, 'what it came down on');
    hear(within, 'the canvas in its shadow root');
    hear(leaving, 'what has left the page since');
    const on = { plain, within, leaving };
    const sent = {
      leave: () => leaving.remove(),
      down: (id, kind = 'touch', where = 'plain') => on[where].dispatchEvent(new PointerEvent('pointerdown', { pointerId: id, pointerType: kind, bubbles: true, composed: true })),
      lift: (id, kind = 'touch', where = 'plain') => on[where].dispatchEvent(new PointerEvent('pointerup', { pointerId: id, pointerType: kind, bubbles: true, composed: true })),
      // A touch event, with as many fingers in its list as the browser has on the screen.
      touches: (type, fingers, where = 'plain') => on[where].dispatchEvent(Object.assign(new Event(type, { bubbles: true, composed: true }), { touches: Array.from({ length: fingers }, () => ({})) })),
    };
    globalThis.__step = events => new Promise(done => {
      for (const [what, ...how] of events) sent[what](...how);
      setTimeout(() => done({ said: globalThis.__said.splice(0), lost: globalThis.__exv2.lostFingers }), 20);
    });
  });
  const step = events => page.evaluate(events => globalThis.__step(events), events);
  await things();

  expect(await step([['down', 5], ['touches', 'touchstart', 1], ['lift', 5], ['touches', 'touchend', 0]]),
    'a finger that comes down and lifts, as a pointer and as a touch: the page says nothing').toEqual({ said: [], lost: 0 });
  expect(await step([['down', 6], ['touches', 'touchstart', 1], ['touches', 'touchend', 0]]),
    'a finger whose pointer never lifts, and the list is empty: the page says that it was taken away, to what it came down on').toEqual({ said: ['touch 6, to what it came down on'], lost: 1 });
  expect(await step([['down', 7], ['touches', 'touchstart', 1], ['touches', 'touchend', 0], ['lift', 7]]),
    'a browser that ends the touch before the pointer lifts: the page looks when both have had their turn, and says nothing').toEqual({ said: [], lost: 1 });
  expect(await step([['down', 1, 'mouse'], ['down', 2, 'pen'], ['down', 8], ['touches', 'touchstart', 1], ['lift', 8], ['touches', 'touchend', 0]]),
    'a mouse button and a pen that are down are no fingers: the list says nothing of them').toEqual({ said: [], lost: 1 });
  await step([['lift', 1, 'mouse'], ['lift', 2, 'pen']]);
  expect(await step([['down', 9], ['touches', 'touchstart', 1], ['down', 10], ['touches', 'touchstart', 2], ['touches', 'touchend', 1]]),
    'of two fingers one goes without a word: while the other is on the screen the page cannot tell which, and says nothing').toEqual({ said: [], lost: 1 });
  expect(await step([['lift', 9], ['touches', 'touchend', 0]]),
    'and says it when the other has lifted').toEqual({ said: ['touch 10, to what it came down on'], lost: 2 });
  expect(await step([['down', 11], ['touches', 'touchstart', 1], ['down', 12], ['touches', 'touchstart', 1]]),
    'a finger that went with no word at all, and the next one is down: nothing yet').toEqual({ said: [], lost: 2 });
  expect(await step([['lift', 12], ['touches', 'touchend', 0]]),
    'the next one has lifted: the page says it of the one before, and of that one alone').toEqual({ said: ['touch 11, to what it came down on'], lost: 3 });
  expect(await step([['down', 13], ['touches', 'touchstart', 1], ['touches', 'touchend', 0], ['down', 14], ['touches', 'touchstart', 1]]),
    'a finger is down again before the page has looked: it says nothing over a finger that is on the screen').toEqual({ said: [], lost: 3 });
  expect(await step([['lift', 14], ['touches', 'touchend', 0]]),
    'and says it when that one has lifted').toEqual({ said: ['touch 13, to what it came down on'], lost: 4 });
  expect(await step([['down', 15, 'touch', 'within'], ['touches', 'touchstart', 1, 'within'], ['touches', 'touchcancel', 0, 'within']]),
    'a finger that came down on a canvas in a shadow root, as the app\'s is, and whose touch the browser took away: the canvas is told').toEqual({ said: ['touch 15, to the canvas in its shadow root'], lost: 5 });
  expect(await step([['down', 16, 'touch', 'leaving'], ['touches', 'touchstart', 1, 'leaving'], ['leave'], ['touches', 'touchend', 0]]),
    'a finger that came down on a thing which has left the page since: that thing is told, though nothing the page hears passes it any more').toEqual({ said: ['touch 16, to what has left the page since'], lost: 6 });
  expect(await step([['down', 17], ['touches', 'touchstart', 1], ['lift', 17], ['touches', 'touchend', 0]]),
    'and told once: a finger that comes and goes after it is no reason to say it again').toEqual({ said: [], lost: 6 });

  // ————— the report —————
  await openPanel(page);
  await expect(page.locator('#panel'), 'the screen says how often').toContainText(/Fingers the browser took away without a word\s*6 times, last /);
  let report = await copiedReport(page);
  expect(report.lostFingers, 'the report says how many in this visit').toBe(6);
  expect(report.gate.measured.lostFingers, 'and how many in every visit of this build').toEqual({ at: expect.any(String), times: 6 });
  await closePanel(page);

  // A later visit of the same build.
  await page.reload();
  await started(page);
  await settled(page);
  await openPanel(page);
  await expect(page.locator('#panel'), 'a later visit still says it').toContainText(/Fingers the browser took away without a word\s*6 times, last /);
  report = await copiedReport(page);
  expect(report.lostFingers, 'this visit has lost none').toBe(0);
  expect(report.gate.measured.lostFingers.times, 'and the count of the build stands').toBe(6);
  await closePanel(page);
  await things();
  expect(await step([['down', 6], ['touches', 'touchstart', 1], ['touches', 'touchend', 0]]),
    'one more in this visit').toEqual({ said: ['touch 6, to what it came down on'], lost: 1 });
  await openPanel(page);
  await expect(page.locator('#panel'), 'is one more on the screen').toContainText(/Fingers the browser took away without a word\s*7 times, last /);
  report = await copiedReport(page);
  expect([report.lostFingers, report.gate.measured.lostFingers.times], 'and in the report: one in this visit, seven for the build').toEqual([1, 7]);

  // Another build's count is not this build's. The newer build loses a
  // finger before anything else of it has been written down, so that the
  // older build's count is what the device still holds.
  await closePanel(page);
  const B = server.build('B', 2000);
  await server.serve(B);
  await checkForUpdate(page);
  await until(page, () => !!globalThis.__exv2.waiting);
  await closePanel(page);
  await page.reload();
  await started(page);
  await settled(page);
  expect((await shellOf(page)).release, 'a newer build runs').toBe(B.release.id);
  await things();
  expect(await step([['down', 6], ['touches', 'touchstart', 1], ['touches', 'touchend', 0]]),
    'and loses a finger').toEqual({ said: ['touch 6, to what it came down on'], lost: 1 });
  await openPanel(page);
  await expect(page.locator('#panel'), 'which is the first of its own count, whatever the build before it had counted').toContainText(/Fingers the browser took away without a word\s*1 time, last /);
  report = await copiedReport(page);
  expect(report.gate.measured.lostFingers.times, 'in the report as well').toBe(1);
  expect.soft((await shellOf(page)).errors, 'no errors in the shell').toEqual([]);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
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
  await settled(second);
  await second.close();

  // The app says what it is doing, and then the page dies. Not while it still
  // writes to the store, though: in Chromium a page that is ended in the
  // middle of a write can leave the cache silent, and what the app does then
  // is the subject of silent.spec.cjs. Here the visit is what is looked at.
  await settled(page);
  await page.evaluate(() => {
    globalThis.__exv2.report('doing', '"scroll test"');
    globalThis.__exv2.report('figures', '{"listed":122,"decoded":80,"held":60,"failed":0,"decodeMs":240,"decodedBytes":24576000}');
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
  expect.soft(last.values, 'it is noticed at the next start, with what the page was doing').toMatchObject({ doing: 'scroll test', figures: { held: 60 }, standin: { label: 'A' } });
  await openPanel(page);
  const text = await panelText(page);
  expect.soft(text, 'the screen says so').toMatch(/VISITS THE SYSTEM ENDED/);
  expect.soft(text).toMatch(/during scroll test · 60 pictures in memory/);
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

  // What another build did is listed, and is not held against this one. The
  // builds before this one ran the app the gate was measured with, which said
  // how many pictures it had decoded and not how many it held.
  await page.evaluate(() => {
    const all = JSON.parse(localStorage.getItem('exv2.diag.endings'));
    all[0].release = 'an-earlier-build';
    all[0].values = { doing: 'load all', figures: { listed: 122, decoded: 80, thumbnails: 122 } };
    localStorage.setItem('exv2.diag.endings', JSON.stringify(all));
  });
  await openPanel(page);
  const later = await panelText(page);
  expect.soft(later, 'an ended visit of another build is still listed').toMatch(/VISITS THE SYSTEM ENDED/);
  expect.soft(later, 'in the words of what that build reported').toMatch(/during load all · 80 of 122 thumbnails decoded/);
  expect.soft(later, 'and does not fail this build\'s check').not.toMatch(/The system ended a visit while the app was on screen/);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('Remove v2 takes away v2\'s files and settings, and keeps the data: the classic app\'s, the copies of it, and v2\'s own', async ({ page, server }) => {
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
  // What the app keeps of the data is its own: a set that was logged in v2
  // is nowhere else, and the app's note of what it took in from the classic
  // app lies among it. The stand-in keeps none, so the test puts some there,
  // beside the theme that the app had the shell keep for the next start.
  const own = { 'exv2.data.log': JSON.stringify([{ t: 2, d: '2026-12-02', ex: 'pull-up', mode: 'reps', v: 8 }]), 'exv2.data.preview': '{"format":1}', 'exv2.data.v': '1' };
  await page.evaluate(own => {
    for (const [key, text] of Object.entries(own)) localStorage.setItem(key, text);
    globalThis.__exv2.look('dark');
  }, own);
  const ownNow = () => page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith('exv2.'))));
  expect(Object.keys(await ownNow()), 'v2 keeps settings of its own beside the data').toEqual(expect.arrayContaining(['exv2.look', 'exv2.snapshot', 'exv2.diag.launches']));
  // What other apps of this site keep: the classic app's cache, and one more.
  await page.evaluate(async () => { await (await caches.open('another-app')).put('/exercises/another-app/file', new Response('kept')); });
  const others = () => page.evaluate(async () => (await caches.keys()).filter(k => !k.startsWith('exv2-')).sort());
  const othersBefore = await others();
  expect(othersBefore, 'another app has a cache on this site').toContain('another-app');
  await openPanel(page);
  await expect(page.locator('#panel')).toContainText('What v2 holds of your data stays on this device, and so do the copies of your data, the classic app and its data.');
  await expect(page.locator('#panel'), 'and the screen says how big it is, never what').toContainText(/v2's own copy of it\s*0\.\d kB/);
  await page.click('#removeV2');
  await page.waitForSelector('nav.tabbar');
  const left = await page.evaluate(async () => ({
    caches: (await caches.keys()).filter(k => k.startsWith('exv2-')),
    workers: (await navigator.serviceWorker.getRegistrations()).map(r => r.scope).filter(s => s.endsWith('/v2/')),
  }));
  expect.soft(left, 'nothing of v2\'s files is left').toEqual({ caches: [], workers: [] });
  expect.soft(await ownNow(), 'and of its keys only the app\'s own data, as it was').toEqual(own);
  expect.soft((await others()).filter(k => othersBefore.includes(k)), 'what other apps keep on this site is untouched').toEqual(othersBefore);
  expect.soft(await data(), 'the classic app\'s data is as it was').toBe(before);
  const copies = await copiesOf(page);
  expect.soft(copies.length, 'the copy of the data is still on the device').toBe(1);
  expect.soft(copies[0].keys['exercises.log'], 'with the data in it').toBe(log);
  expect.soft(page.url(), 'and the classic app is open').toBe(server.classic);

  // Installed again, v2 finds its data where it was. What is stored is no
  // longer what the copy holds, so a second copy is made, and it holds the
  // app's own data too.
  await page.goto(server.v2);
  await started(page);
  await settled(page);
  expect.soft(await page.evaluate(() => document.documentElement.getAttribute('data-theme')), 'the theme was a setting, and went with the rest').toBeNull();
  expect.soft(Object.fromEntries(Object.entries(await ownNow()).filter(([key]) => key.startsWith('exv2.data.'))), 'the data is there for the app that is installed again').toEqual(own);
  const again = await copiesOf(page);
  expect.soft(again.length, 'and is in the copy made before that build first ran').toBe(2);
  expect.soft(again.map(copy => copy.keys['exv2.data.log']).filter(Boolean), 'the set that was logged in v2 included').toEqual([own['exv2.data.log']]);
});
