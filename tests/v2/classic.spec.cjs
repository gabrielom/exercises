// Between the classic app and v2: the way in from the classic app's Settings,
// the way back, the switch that opens v2 at every start, and what happens to
// that switch when v2 fails.

const { test, expect, until, started, failed, settled, shellOf, checkForUpdate } = require('./support.cjs');

const classicData = page => page.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => k.startsWith('exercises.')).sort()));

// The classic app, opened once, with its files cached by its own worker and one logged set.
async function classicWithData(page, server) {
  await page.goto(server.classic);
  await until(page, async () => !!navigator.serviceWorker.controller && (await caches.keys()).some(k => /^exercises-v\d+$/.test(k)));
  await until(page, async () => { const k = (await caches.keys()).find(k => /^exercises-v\d+$/.test(k)); return (await (await caches.open(k)).keys()).length >= 130; }, null, 60000);
  await page.evaluate(() => {
    const t = Date.now(), dt = new Date(t), p = n => String(n).padStart(2, '0');
    const d = `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())}`;
    localStorage.setItem('exercises.log', JSON.stringify([{ t, d, ex: 'push-up', mode: 'reps', v: 12 }]));
  });
  return classicData(page);
}

test('from the classic app to v2 and back, each keeping to its own', async ({ page, server, seen }) => {
  const A = server.build('A', 1000);
  await server.serve(A);
  const before = await classicWithData(page, server);

  // Classic → v2, through Settings.
  await page.reload();
  await page.click('nav.tabbar button[data-tab="history"]');
  await page.click('[data-act="gear"]');
  await server.requests();
  await page.click('[data-act="open-v2"]');
  await started(page);
  await settled(page);
  const s = await shellOf(page);
  const figureRequests = (await server.requests()).filter(r => /img\/gen\//.test(r.path)).length;
  expect.soft(page.url(), '"Try v2" in the classic app\'s Settings opens v2').toBe(server.v2);
  expect.soft(s.text).toBe('stand-in A · release ' + A.release.id);
  expect.soft(s.worker, 'v2\'s worker takes the page over from the classic app\'s').toMatch(/\/v2\/sw\.js$/);
  const figures = Object.keys(A.release.figures.files).length;
  expect.soft(s.figuresStored.reused >= figures && figureRequests === 0, `the figures come from the classic app's copy, not the network (${s.figuresStored.reused} reused, ${figureRequests} requests)`).toBe(true);

  // v2 → classic.
  await page.click('#toClassic');
  await page.waitForSelector('nav.tabbar');
  expect.soft(page.url(), '"Classic" leads back, and the address is clean').toBe(server.classic);
  expect.soft(await classicData(page), 'the classic app\'s data is untouched').toBe(before);
  const caches1 = await page.evaluate(() => caches.keys());
  expect.soft(caches1.some(k => /^exercises-v\d+$/.test(k)) && caches1.includes('exv2-store') && caches1.includes('exv2-meta'), 'each app keeps its own caches: ' + caches1.join(' ')).toBe(true);
  // The classic app's worker deletes caches it takes for its own old ones. v2's are not among them.
  await page.reload();
  await page.waitForSelector('nav.tabbar');
  expect.soft((await page.evaluate(() => caches.keys())).filter(k => k.startsWith('exv2-')).sort(), 'and the classic app leaves v2\'s alone').toEqual(caches1.filter(k => k.startsWith('exv2-')).sort());
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('the switch "Open v2 when the app starts", and what turns it off again', async ({ context, page, server, seen, tmp, browserName }) => {
  const A = server.build('A', 1000), broken = server.build('broken', 2000);
  await server.serve(A);
  const before = await classicWithData(page, server);

  await page.goto(server.v2);
  await started(page);
  await page.click('#openPanel');
  await page.click('#toggleLaunch');
  expect.soft(await page.evaluate(() => localStorage.getItem('exv2.launch')), 'the switch is stored').toBe('1');
  expect.soft(await page.getAttribute('#toggleLaunch', 'aria-checked')).toBe('true');
  await page.close();

  const launch = await context.newPage();              // a new tab is a new visit
  await launch.goto(server.classic);
  await started(launch);
  expect.soft(launch.url(), 'switch on: opening the app lands in v2').toBe(server.v2);
  expect.soft(await launch.evaluate(() => localStorage.getItem('exv2.pending')), 'and v2 takes back the note the classic app left').toBeNull();
  await launch.click('#toClassic');
  await launch.waitForSelector('nav.tabbar');
  await launch.reload();
  await launch.waitForSelector('nav.tabbar');
  expect.soft(launch.url(), 'switch on: "Classic" still leads to the classic app, and a reload stays there').toBe(server.classic);
  await launch.close();

  // v2's app fails to start: the shell turns the switch off.
  await server.serve(broken);
  const p3 = await context.newPage();
  await p3.goto(server.v2);
  await started(p3);
  await checkForUpdate(p3);
  await until(p3, () => !!globalThis.__exv2.waiting);
  await p3.close();
  const p4 = await context.newPage();
  await p4.goto(server.classic);                       // switch on → v2 → the broken build
  await failed(p4);
  const f = await shellOf(p4);
  expect.soft(f.detail, 'a build that fails to start says so').toMatch(/From now on the app opens the classic version/);
  expect.soft(await p4.evaluate(() => localStorage.getItem('exv2.launch')), 'and turns the switch off').toBeNull();
  // …and it looks for a fixed build by itself.
  await server.serve(server.build('fixed', 3000));
  await p4.reload();
  await failed(p4);
  await until(p4, () => /newer build has been downloaded/.test(document.getElementById('detail').textContent));
  await p4.click('#retry');
  await started(p4);
  expect.soft((await shellOf(p4)).text, 'a fixed build is fetched from the failure screen, and "Try again" starts it').toMatch(/^stand-in fixed/);
  await p4.close();

  // v2 does not come up at all: not even its page loads. The classic app
  // notices at the next start. (v2's worker, its caches and the browser's own
  // cache are emptied first; otherwise v2's page would still load from one of
  // them, fail by itself and turn the switch off, as tested above.)
  if (browserName === 'chromium') {
    const p5 = await context.newPage();
    await p5.goto(server.v2);
    await started(p5);
    await p5.evaluate(async () => {
      localStorage.setItem('exv2.launch', '1');
      for (const r of await navigator.serviceWorker.getRegistrations()) if (r.scope.endsWith('/v2/')) await r.unregister();
      for (const k of await caches.keys()) if (k.startsWith('exv2-')) await caches.delete(k);
    });
    await (await context.newCDPSession(p5)).send('Network.clearBrowserCache');
    await p5.close();
    await server.ctl('/__v2?to=' + encodeURIComponent(server.nothing));
    const p6 = await context.newPage();
    await p6.goto(server.classic);
    await until(p6, () => document.body && /404/.test(document.body.textContent));
    expect.soft(p6.url() === server.v2 && !(await p6.evaluate(() => !!document.getElementById('splash'))), 'v2 missing: the hand-over ends on an error page, with no shell on it').toBe(true);
    await p6.close();
    const p7 = await context.newPage();
    await p7.goto(server.classic);
    await p7.waitForSelector('nav.tabbar');
    await until(p7, () => document.getElementById('toast').classList.contains('show'), null, 5000);
    expect.soft(p7.url(), 'the next start stays in the classic app').toBe(server.classic);
    expect.soft(await p7.evaluate(() => localStorage.getItem('exv2.launch')), 'turns the switch off').toBeNull();
    expect.soft(await p7.textContent('#toast'), 'and says so').toMatch(/v2 did not start/);
    await p7.reload();
    await p7.waitForSelector('nav.tabbar');
    await p7.waitForTimeout(900);
    expect.soft(!(await p7.evaluate(() => document.getElementById('toast').classList.contains('show'))) && p7.url() === server.classic, 'and says it only once').toBe(true);
    expect.soft(await classicData(p7), 'the classic app\'s data is still untouched').toBe(before);
  }

  const real = seen.errors.filter(e => !/asked to fail/.test(e));
  expect.soft(real, 'no page errors beyond the stand-in\'s deliberate one').toEqual([]);
});
