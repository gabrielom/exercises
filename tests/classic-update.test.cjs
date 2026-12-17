// The classic app's update from v99 to 1.99 (build v100), run in Chromium
// against tests/server.mjs. It installs the old build first, then switches the
// server to this checkout and checks what the update does and does not touch.
//
//   git worktree add /tmp/exercises-v99 cbb246d     the build before this change
//   node tests/server.mjs &
//   OLD_BUILD=/tmp/exercises-v99 node tests/classic-update.test.cjs
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const BASE = process.env.BASE || 'http://localhost:8765';
const APP = BASE + '/exercises/';
const NEW_ROOT = path.resolve(__dirname, '..');
const OLD_ROOT = process.env.OLD_BUILD || '';
if (!OLD_ROOT || !fs.existsSync(path.join(OLD_ROOT, 'sw.js'))) {
  console.error('Set OLD_BUILD to a checkout of the build before 1.99 (see the top of this file).');
  process.exit(2);
}

const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (detail ? '  [' + detail + ']' : '')); };
const ctl = p => fetch(BASE + p).then(r => r.text());
const sleep = ms => new Promise(r => setTimeout(r, ms));
// page.waitForFunction does not await an async predicate (a pending promise is
// truthy), so poll with page.evaluate, which does.
async function until(page, fn, arg, timeout = 60000) {
  const end = Date.now() + timeout;
  for (;;) {
    let ok = false;
    try { ok = await page.evaluate(fn, arg); } catch { /* navigating */ }
    if (ok) return;
    if (Date.now() > end) throw new Error('timed out waiting for: ' + fn);
    await sleep(100);
  }
}

(async () => {
  await ctl('/__root?to=' + encodeURIComponent(OLD_ROOT));
  await ctl('/__v2?to=');
  await ctl('/__dead?on=0');
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  // 1. v99 installs.
  await page.goto(APP);
  await until(page, async () => (await caches.keys()).includes('exercises-v99') && !!navigator.serviceWorker.controller && (await navigator.serviceWorker.ready).active.state === 'activated');
  await until(page, async () => { const c = await caches.open('exercises-v99'); return (await c.keys()).length >= 130; });
  check('v99 installs and controls the page', true);

  // Another app's cache on the same origin, and some real-looking data.
  await page.evaluate(async () => {
    const c = await caches.open('espanol-v13');
    await c.put('/espanol/index.html', new Response('hola', { headers: { 'content-type': 'text/html' } }));
    const v2c = await caches.open("exv2-store");
    await v2c.put("/exercises/v2/_store/abc", new Response("wasm"));
    const t = Date.now(), dt = new Date(t), p = n => String(n).padStart(2, '0');
    const d = `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())}`;
    localStorage.setItem('exercises.log', JSON.stringify([
      { t, d, ex: 'push-up', mode: 'reps', v: 12 }, { t: t + 1, d, ex: 'push-up', mode: 'reps', v: 12 },
      { t: t + 2, d, ex: 'pigeon', mode: 'time', v: 60, side: 'L' }]));
  });
  const before = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith('exercises.'))));

  const openSettings = async () => {
    await page.click('nav.tabbar button[data-tab="history"]');
    await page.click('[data-act="gear"]');
    await page.waitForSelector('#appVer');
    await page.waitForFunction(() => document.querySelector('#appVer').textContent !== '…');
  };
  await openSettings();
  check('v99 shows its own label', (await page.textContent('#appVer')) === 'v99', await page.textContent('#appVer'));

  // 2. Deploy the new build and let the app find it by itself.
  await ctl('/__root?to=' + encodeURIComponent(NEW_ROOT));
  await page.reload();
  await until(page, async () => (await caches.keys()).includes('exercises-v100'));
  // The page reloads itself once the new worker takes control.
  await until(page, async () => {
    const keys = await caches.keys();
    return !keys.includes('exercises-v99') && !!navigator.serviceWorker.controller;
  });
  await sleep(3500);   // past the app's own reloadIfStale timer
  await page.waitForLoadState('load');
  const keys = await page.evaluate(() => caches.keys());
  check('the old build\'s cache is removed', !keys.includes('exercises-v99'), keys.join(','));
  check('another app\'s cache survives the update', keys.includes('espanol-v13'), keys.join(','));
  check('v2\'s own cache survives the update', keys.includes('exv2-store'), keys.join(','));
  const swVersion = await page.evaluate(() => new Promise(res => {
    const ch = new MessageChannel(); ch.port1.onmessage = e => res(e.data.version);
    navigator.serviceWorker.controller.postMessage('version', [ch.port2]);
  }));
  check('the new worker is in charge', swVersion === 'exercises-v100', swVersion);

  await openSettings();
  const label = await page.textContent('#appVer');
  check('Settings says Version 1.99', label === '1.99', label);
  await page.waitForFunction(() => /Classic · build 100 · up to date/.test(document.querySelector('#verSub')?.textContent || ''), null, { timeout: 10000 }).catch(() => {});
  const sub = await page.textContent('#verSub');
  check('the sub-line names the build and that it is current', /Classic · build 100 · up to date/.test(sub), sub);
  const row = page.locator('[data-act="open-v2"]');
  check('Settings has a "Try v2" row', await row.count() === 1, await row.first().textContent().catch(() => ''));
  await page.screenshot({ path: '/tmp/harness/classic-settings.png' });

  const after = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith('exercises.'))));
  delete before['exercises.reloadedFor']; delete after['exercises.reloadedFor'];
  check('no stored data changed across the update', JSON.stringify(before) === JSON.stringify(after), Object.keys(after).join(','));
  const diag = await page.evaluate(() => JSON.parse(localStorage.getItem('exdiag.classic') || 'null'));
  check('the classic records its own start time for comparison', diag && diag.build === 'v100' && diag.ms > 0 && diag.fromWorker === true, JSON.stringify(diag));

  // 3. Requests under v2/ are left alone: not answered and not cached.
  await ctl('/__log');
  const probe = await page.evaluate(async () => {
    const r = await fetch('v2/probe.txt?x=1').catch(e => ({ status: 'error ' + e }));
    const c = await caches.open('exercises-v100');
    const cached = (await c.keys()).map(k => new URL(k.url).pathname).filter(p => p.includes('/v2/'));
    return { status: r.status, cached };
  });
  const seen = JSON.parse(await ctl('/__log')).filter(l => l.path.includes('/v2/'));
  check('a request under v2/ reaches the network', seen.length === 1, JSON.stringify(seen));
  check('nothing under v2/ is kept in the classic cache', probe.cached.length === 0, JSON.stringify(probe));

  // 4. Offline: the classic still starts, and "Try v2" explains itself instead of failing.
  await ctl('/__dead?on=1');
  await ctx.setOffline(true);
  await page.reload();
  await page.waitForSelector('nav.tabbar');
  await openSettings();
  check('the classic starts offline', (await page.textContent('#appVer')) === '1.99');
  await page.click('[data-act="open-v2"]');
  await sleep(600);
  const toast = await page.textContent('#toast');
  check('offline, "Try v2" says a connection is needed', /needs a connection/.test(toast) && page.url() === APP, toast + ' @ ' + page.url());
  await ctx.setOffline(false);
  await ctl('/__dead?on=0');

  // 5. Online, the row leaves for v2/.
  await page.reload();
  await openSettings();
  await Promise.all([page.waitForURL(/\/exercises\/v2\/$/, { timeout: 10000 }).catch(() => {}), page.click('[data-act="open-v2"]')]);
  check('online, "Try v2" opens v2/', /\/exercises\/v2\/$/.test(page.url()), page.url());

  check('no page errors', errors.filter(e => !/404|Failed to load resource/.test(e)).length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
  const failed = results.filter(r => !r.ok);
  console.log('\n' + (results.length - failed.length) + ' of ' + results.length + ' checks passed');
  process.exit(failed.length ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
