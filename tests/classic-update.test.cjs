// The classic app's update from the build before to this one, run in Chromium
// against tests/server.mjs. It installs the old build first, then switches the
// server to this checkout and checks what the update does and does not touch.
// Which two builds they are is read from their own files.
//
//   git worktree add /tmp/exercises-before <a commit that holds the build before>
//   node tests/server.mjs &
//   OLD_BUILD=/tmp/exercises-before node tests/classic-update.test.cjs
//
// It was first run from v99 (cbb246d) to 1.99, build 100, and then from build
// 100 (92773d0) to 101, the build whose Import adds to the log.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const BASE = process.env.BASE || 'http://localhost:8765';
const APP = BASE + '/exercises/';
const NEW_ROOT = path.resolve(__dirname, '..');
const OLD_ROOT = process.env.OLD_BUILD || '';
if (!OLD_ROOT || !fs.existsSync(path.join(OLD_ROOT, 'sw.js'))) {
  console.error('Set OLD_BUILD to a checkout of the build before this one (see the top of this file).');
  process.exit(2);
}

// A build as its own files name it: its cache, its number, and what its Settings screen calls it
// (the name for people since 1.99, the build itself before).
function buildOf(root) {
  const cache = /const VERSION = "(exercises-v(\d+))"/.exec(fs.readFileSync(path.join(root, 'sw.js'), 'utf8'));
  const app = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
  const release = /const RELEASE = '([^']+)'/.exec(app);
  if (!cache) throw new Error('no build is named in ' + path.join(root, 'sw.js'));
  if (!app.includes(`const BUILD = 'v${cache[2]}'`)) throw new Error(`${root}: sw.js says build ${cache[2]}, and js/app.js another one. The two are bumped together.`);
  return { cache: cache[1], n: Number(cache[2]), label: release ? release[1] : 'v' + cache[2] };
}
const OLD = buildOf(OLD_ROOT), NEW = buildOf(NEW_ROOT);
if (OLD.n >= NEW.n) { console.error(`OLD_BUILD holds build ${OLD.n}, and this checkout build ${NEW.n}: nothing to update to.`); process.exit(2); }
console.log(`from build ${OLD.n} ("${OLD.label}") to build ${NEW.n} ("${NEW.label}")`);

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

  // 1. The old build installs.
  await page.goto(APP);
  await until(page, async name => (await caches.keys()).includes(name) && !!navigator.serviceWorker.controller && (await navigator.serviceWorker.ready).active.state === 'activated', OLD.cache);
  await until(page, async name => { const c = await caches.open(name); return (await c.keys()).length >= 130; }, OLD.cache);
  check(`build ${OLD.n} installs and controls the page`, true);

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
  check(`build ${OLD.n} shows its own label`, (await page.textContent('#appVer')) === OLD.label, await page.textContent('#appVer'));

  // 2. Deploy the new build and let the app find it by itself.
  await ctl('/__root?to=' + encodeURIComponent(NEW_ROOT));
  await page.reload();
  await until(page, async name => (await caches.keys()).includes(name), NEW.cache);
  // The page reloads itself once the new worker takes control.
  await until(page, async name => {
    const keys = await caches.keys();
    return !keys.includes(name) && !!navigator.serviceWorker.controller;
  }, OLD.cache);
  await sleep(3500);   // past the app's own reloadIfStale timer
  await page.waitForLoadState('load');
  const keys = await page.evaluate(() => caches.keys());
  check('the old build\'s cache is removed', !keys.includes(OLD.cache), keys.join(','));
  check('another app\'s cache survives the update', keys.includes('espanol-v13'), keys.join(','));
  check('v2\'s own cache survives the update', keys.includes('exv2-store'), keys.join(','));
  const swVersion = await page.evaluate(() => new Promise(res => {
    const ch = new MessageChannel(); ch.port1.onmessage = e => res(e.data.version);
    navigator.serviceWorker.controller.postMessage('version', [ch.port2]);
  }));
  check('the new worker is in charge', swVersion === NEW.cache, swVersion);

  await openSettings();
  const label = await page.textContent('#appVer');
  check('Settings says Version ' + NEW.label, label === NEW.label, label);
  const current = `Classic · build ${NEW.n} · up to date`;
  await page.waitForFunction(text => (document.querySelector('#verSub')?.textContent || '').includes(text), current, { timeout: 10000 }).catch(() => {});
  const sub = await page.textContent('#verSub');
  check('the sub-line names the build and that it is current', sub.includes(current), sub);
  const row = page.locator('[data-act="open-v2"]');
  check('Settings has a "Try v2" row', await row.count() === 1, await row.first().textContent().catch(() => ''));
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });

  const after = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith('exercises.'))));
  delete before['exercises.reloadedFor']; delete after['exercises.reloadedFor'];
  check('no stored data changed across the update', JSON.stringify(before) === JSON.stringify(after), Object.keys(after).join(','));
  const diag = await page.evaluate(() => JSON.parse(localStorage.getItem('exdiag.classic') || 'null'));
  check('the classic records its own start time for comparison', diag && diag.build === 'v' + NEW.n && diag.ms > 0 && diag.fromWorker === true, JSON.stringify(diag));

  // 3. Requests under v2/ are left alone: not answered and not cached.
  await ctl('/__log');
  const probe = await page.evaluate(async name => {
    const r = await fetch('v2/probe.txt?x=1').catch(e => ({ status: 'error ' + e }));
    const c = await caches.open(name);
    const cached = (await c.keys()).map(k => new URL(k.url).pathname).filter(p => p.includes('/v2/'));
    return { status: r.status, cached };
  }, NEW.cache);
  const seen = JSON.parse(await ctl('/__log')).filter(l => l.path.includes('/v2/'));
  check('a request under v2/ reaches the network', seen.length === 1, JSON.stringify(seen));
  check('nothing under v2/ is kept in the classic cache', probe.cached.length === 0, JSON.stringify(probe));

  // 4. Offline: the classic still starts, and "Try v2" explains itself instead of failing.
  await ctl('/__dead?on=1');
  await ctx.setOffline(true);
  await page.reload();
  await page.waitForSelector('nav.tabbar');
  await openSettings();
  check('the classic starts offline', (await page.textContent('#appVer')) === NEW.label);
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
