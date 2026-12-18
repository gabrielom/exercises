// The v2 shell, run in Chromium against tests/server.mjs with a stand-in for
// the Compose app (tests/standin). It covers what the shell promises: a first
// install with a progress bar, starting again with no network, an update that
// waits for the next launch, one build per open window, refusing a file that
// is not the one the release lists, and the way between the classic app and v2.
//
//   node tests/server.mjs &          (once)
//   node tests/v2-shell.test.cjs     needs Playwright with Chromium installed
//
// Each scenario runs in a browser profile of its own.

const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const REPO = path.resolve(__dirname, '..');
const BASE = process.env.BASE || 'http://localhost:8765';
const CLASSIC = BASE + '/exercises/';
const V2 = CLASSIC + 'v2/';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'exv2-test-'));
const ONLY = process.argv[2] || '';

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok });
  console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (detail !== '' ? '  [' + detail + ']' : ''));
}
const ctl = p => fetch(BASE + p).then(r => r.text());
const requests = async () => JSON.parse(await ctl('/__log'));
const sleep = ms => new Promise(r => setTimeout(r, ms));

// page.waitForFunction does not await an async predicate (a pending promise is
// truthy), so poll with page.evaluate, which does.
async function until(page, fn, arg, timeout = 30000) {
  const end = Date.now() + timeout;
  for (;;) {
    let ok = false;
    try { ok = await page.evaluate(fn, arg); } catch { /* navigating */ }
    if (ok) return;
    if (Date.now() > end) throw new Error('timed out waiting for: ' + String(fn).slice(0, 200));
    await sleep(60);
  }
}

// A release of the stand-in app. The label ends up in its files, so a page can
// be asked which build it is running.
function build(label, seq) {
  const app = path.join(TMP, 'app-' + label);
  fs.mkdirSync(app, { recursive: true });
  fs.copyFileSync(path.join(__dirname, 'standin', 'app.mjs'), path.join(app, 'app.mjs'));
  fs.writeFileSync(path.join(app, 'label.mjs'), `export const label = ${JSON.stringify(label)};\n`);
  fs.writeFileSync(path.join(app, 'late.mjs'), `export const late = ${JSON.stringify(label)};\n`);
  const out = path.join(TMP, 'v2-' + label);
  execFileSync('node', [path.join(REPO, 'tools', 'assemble-v2.mjs'), '--standin', '--quick',
    '--app', app, '--out', out, '--seq', String(seq), '--version', '2.0.0-test' + label], { stdio: 'pipe' });
  return { dir: out, release: JSON.parse(fs.readFileSync(path.join(out, 'release.json'), 'utf8')) };
}
const serve = b => ctl('/__v2?to=' + encodeURIComponent(b.dir));

const started = page => until(page, () => document.getElementById('splash').hidden && !!document.getElementById('standin'));
const failed = page => until(page, () => document.getElementById('splash').classList.contains('failed'));
const shellOf = page => page.evaluate(() => {
  const s = globalThis.__exv2;
  return {
    release: s.release && s.release.id, waiting: s.waiting && s.waiting.id, controlled: s.controlled, install: s.install,
    marks: s.marks, errors: s.errors, failed: s.failed || null, values: s.values, figuresStored: s.figuresStored || null,
    text: document.getElementById('standin') ? document.getElementById('standin').textContent : null,
    status: document.getElementById('status').textContent, detail: document.getElementById('detail').textContent,
    worker: navigator.serviceWorker.controller ? navigator.serviceWorker.controller.scriptURL : null,
  };
});
const storeOf = page => page.evaluate(async () => {
  const read = async name => {
    const hit = await (await caches.open('exv2-meta')).match(new URL('_meta/' + name + '.json', location.href).href);
    return hit ? (await hit.json()).id : null;
  };
  return { files: (await (await caches.open('exv2-store')).keys()).length, active: await read('active'), next: await read('next'), caches: await caches.keys() };
});
const hasFile = (page, sha) => page.evaluate(async sha =>
  !!(await (await caches.open('exv2-store')).match(new URL('_store/' + sha, location.href).href)), sha);

async function profile(browser, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, ...opts });
  const errors = [], foreign = [];
  ctx.on('page', page => {
    page.on('pageerror', e => errors.push(String(e)));
    page.on('request', r => { if (!r.url().startsWith(BASE) && !/^(data|blob|about):/.test(r.url())) foreign.push(r.url()); });
  });
  return { ctx, errors, foreign };
}

const scenarios = {};

// ————— 1. first install, then a start with no network —————
scenarios.install = async browser => {
  const A = build('A', 1000);
  await serve(A);
  await ctl('/__slow?ms=250');
  const { ctx, errors, foreign } = await profile(browser);
  const page = await ctx.newPage();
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
  await requests();
  await page.goto(V2);
  await started(page);
  await ctl('/__slow?ms=0');
  const s = await shellOf(page);
  const seen = await page.evaluate(() => window.__seen);
  const widths = seen.map(x => x.width).filter(w => w > 0);
  const paint = await page.evaluate(() => (performance.getEntriesByType('paint').find(p => p.name === 'first-contentful-paint') || {}).startTime);

  check('first visit: the splash paints before anything is downloaded', paint > 0 && paint < s.marks.installEnd, Math.round(paint) + ' ms');
  check('first visit: says it is getting the app', seen.some(x => x.status === 'Getting the app'));
  check('first visit: the bar advances in steps and ends full', widths.length >= 4 && widths.every((w, i) => i === 0 || w >= widths[i - 1]) && widths[widths.length - 1] >= 99,
    widths.length + ' steps, last ' + widths[widths.length - 1] + '%');
  check('first visit: the text counts megabytes on the wire', seen.some(x => /^\d+\.\d of \d+\.\d MB$/.test(x.detail)), (seen.find(x => / MB$/.test(x.detail)) || {}).detail);
  check('first visit: the app starts and shows its release', s.text === 'stand-in A · release ' + A.release.id, s.text);
  check('first visit: answered by v2\'s own worker', s.controlled && /\/v2\/sw\.js$/.test(s.worker || ''), s.worker);
  check('first visit: recorded as a first install', s.install && s.install.first && s.install.files === Object.keys(A.release.files).length, JSON.stringify(s.install));

  await until(page, () => !!globalThis.__exv2.figuresStored);
  const st = await storeOf(page);
  const s2 = await shellOf(page);
  const want = new Set([...Object.values(A.release.files), ...Object.values(A.release.figures.files)].map(f => f.sha256)).size;
  check('the release is active and every file is in the store', st.active === A.release.id && st.next === null && st.files === want, st.files + ' of ' + want);
  check('the figures were stored in the background', s2.figuresStored.files === 122, JSON.stringify(s2.figuresStored));
  const log = await requests();
  const starts = log.filter(r => /\/v2\/.*\?sha=/.test(r.path));
  // The page and its start script are loaded by the browser before there is a
  // store to put them in, so those two are fetched once more for the store.
  const twice = Object.keys(A.release.files).filter(p => log.filter(r => r.path.split('?')[0].endsWith('/v2/' + p)).length > 1);
  check('each file of the app crossed the network once', starts.length === Object.keys(A.release.files).length && twice.join(' ') === 'boot.js',
    starts.length + ' downloads, twice: ' + twice.join(' '));

  // No network at all.
  await ctl('/__dead?on=1');
  const again = await ctx.newPage();
  await again.goto(V2);
  await started(again);
  const o = await shellOf(again);
  check('no network: the app starts from the device', o.text === 'stand-in A · release ' + A.release.id && !o.install && o.controlled, o.marks.ready + ' ms');
  check('no network: a lazily loaded file comes from the store too', (await again.evaluate(() => globalThis.__standin.late())) === 'A');
  check('no network: a failed update check is not an app error', o.errors.length === 0, o.errors.join(' | '));
  await again.reload();
  await started(again);
  check('no network: reloading works as well', true);
  await ctl('/__dead?on=0');

  check('no request left the origin', foreign.length === 0, foreign.join(' '));
  check('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
};

// ————— 2. an update waits for the next launch; each window keeps its build —————
scenarios.update = async browser => {
  const A = build('A', 1000), B = build('B', 2000), C = build('C', 3000);
  await serve(A);
  const { ctx, errors } = await profile(browser);
  const one = await ctx.newPage();
  await one.goto(V2);
  await started(one);
  await until(one, () => !!globalThis.__exv2.figuresStored);

  await serve(B);
  await requests();
  await one.click('#openPanel');
  await one.waitForSelector('#checkUpdate');
  await one.click('#checkUpdate');
  await until(one, () => !!globalThis.__exv2.waiting);
  const s = await shellOf(one), st = await storeOf(one);
  const fetched = (await requests()).filter(r => /\?sha=/.test(r.path)).map(r => r.path.replace(/^.*\/v2\//, '').split('?')[0]).sort();
  check('update: downloaded while the app runs, and left waiting', s.waiting === B.release.id && st.next === B.release.id && st.active === A.release.id);
  check('update: only the files that changed were fetched', fetched.join(' ') === 'app/label.mjs app/late.mjs', fetched.join(' '));
  check('update: the running page is still the old build', s.text.startsWith('stand-in A') && s.release === A.release.id);
  check('update: the panel offers it', await one.isVisible('#applyUpdate') && !(await one.evaluate(() => document.getElementById('updateDot').hidden)));
  await one.click('#closePanel');

  // A second window is opened: that is a launch, so it gets the new build.
  const two = await ctx.newPage();
  await two.goto(V2);
  await started(two);
  const t = await shellOf(two), st2 = await storeOf(two);
  check('next launch: the new build starts', t.text === 'stand-in B · release ' + B.release.id && st2.active === B.release.id && st2.next === null, t.text);
  // The first window was not reloaded and must not be handed the new build's files.
  check('the window that was already open keeps its build', (await one.evaluate(() => globalThis.__standin.late())) === 'A');
  check('the new window gets its own', (await two.evaluate(() => globalThis.__standin.late())) === 'B');
  const oldOnly = A.release.files['app/label.mjs'].sha256;
  check('the previous build\'s files are kept for one more round', await hasFile(two, oldOnly));

  await one.reload();
  await started(one);
  check('the first window gets the new build when it is opened again', (await shellOf(one)).text.startsWith('stand-in B'));

  // A third build: the first one's files can go now.
  await serve(C);
  await two.click('#openPanel');
  await two.waitForSelector('#checkUpdate');
  await two.click('#checkUpdate');
  await until(two, () => !!globalThis.__exv2.waiting);
  await two.reload();
  await started(two);
  const st3 = await storeOf(two);
  check('two builds later: the oldest build\'s files are gone', st3.active === C.release.id && !(await hasFile(two, oldOnly)) && await hasFile(two, B.release.files['app/label.mjs'].sha256));

  // The site goes back to an older build: devices do not follow it backwards.
  await serve(A);
  await two.click('#openPanel');
  await two.waitForSelector('#checkUpdate');
  await two.click('#checkUpdate');
  await sleep(600);
  const back = await storeOf(two);
  check('an older build on the server is not installed over a newer one', back.next === null && back.active === C.release.id,
    JSON.stringify(back) + ' ' + JSON.stringify([A.release.id, B.release.id, C.release.id]));

  check('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
};

// ————— 3. a file that is not the one the release lists —————
scenarios.tamper = async browser => {
  const A = build('A', 1000);
  await serve(A);
  await ctl('/__tamper?path=' + encodeURIComponent('app/app.mjs'));
  const { ctx } = await profile(browser);
  const page = await ctx.newPage();
  await page.goto(V2);
  await failed(page);
  const s = await shellOf(page), st = await storeOf(page);
  check('a changed file stops the install', /is not the file this release lists/.test(s.detail) && s.text === null, s.status + ' · ' + s.detail);
  check('nothing is activated', st.active === null);
  check('the way back to the classic app is offered', await page.isVisible('#actions a[href="../?classic=1"]') && await page.isVisible('#retry'));
  await page.click('#failDetails');
  await page.waitForSelector('#copyReport');
  check('details open without a running app', (await page.textContent('#panel')).includes('Did not start'));
  await page.click('#closePanel');

  await ctl('/__tamper?path=');
  await requests();
  await page.click('#retry');
  await started(page);
  const refetched = (await requests()).filter(r => /\?sha=/.test(r.path)).length;
  check('"Try again" finishes the install, fetching only what was missing', (await shellOf(page)).text.startsWith('stand-in A') && refetched < Object.keys(A.release.files).length, refetched + ' files');
  await ctx.close();
};

// ————— 4. a browser that cannot run it —————
scenarios.unsupported = async browser => {
  const A = build('A', 1000);
  await serve(A);
  const { ctx } = await profile(browser);
  const page = await ctx.newPage();
  await page.addInitScript(() => { WebAssembly.validate = () => false; });
  await requests();
  await page.goto(V2);
  await failed(page);
  const s = await shellOf(page);
  check('says so before downloading anything', s.status === 'This browser cannot run v2' && /garbage collection/.test(s.detail)
    && (await requests()).every(r => !/\?sha=/.test(r.path) && !/release\.json/.test(r.path)), s.detail);
  check('and offers the classic app', await page.isVisible('#actions a[href="../?classic=1"]'));
  await ctx.close();
};

// ————— 5. the measurements panel and its report —————
scenarios.panel = async browser => {
  const A = build('A', 1000);
  await serve(A);
  const { ctx, errors } = await profile(browser, { permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  await page.goto(CLASSIC);                       // some classic data, to see that it is counted and not copied
  await page.evaluate(() => localStorage.setItem('exercises.log', JSON.stringify([{ t: 1, d: '2026-12-01', ex: 'secret-exercise', mode: 'reps', v: 12 }])));
  await page.goto(V2);
  await started(page);
  await page.click('#openPanel');
  await page.waitForSelector('#copyReport');
  await until(page, () => /not present here|present here/.test(document.getElementById('panel').textContent));
  await until(page, () => /index\.html/.test(document.getElementById('panel').textContent));
  const text = await page.textContent('#panel');
  check('panel: device, start, release, browser and host sections are filled',
    ['Splash painted', 'Usable screen', '2.0.0-testA', 'WebAssembly with garbage collection', 'Safari 27.2 float bug', 'release.json', 'Log entries'].every(t => text.includes(t)));
  check('panel: the Safari bug is not reported in Chromium', /Safari 27\.2 float bug\s*not present here/.test(text));
  await page.fill('#deviceNote', 'Test phone, OS 1.0');
  await page.click('#runLogic');
  await until(page, () => /Logic-only start/.test(document.getElementById('panel').textContent), null, 20000);
  check('panel: the logic-only module runs', /\d+ ms/.test(await page.textContent('#panel')), await page.textContent('#logic-root'));
  await page.click('#copyReport');
  await until(page, async () => (await navigator.clipboard.readText()).includes('exercises-v2-m0'));
  const report = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
  check('report: one block of JSON with the device note, release, launch and host',
    report.note === 'Test phone, OS 1.0' && report.release.id === A.release.id && report.thisLaunch.marks.ready > 0
    && report.launches.length === 1 && report.serverHeaders['release.json'].status === 200 && report.tailCallBug.present === false
    && report.features.webAssemblyGc === true && report.logicOnly && report.logicOnly.startMs > 0);
  check('report: classic data is counted, never copied', report.classic.storage.logEntries === 1 && !JSON.stringify(report).includes('secret-exercise'));
  check('report: no third-party origins, and no errors', report.thirdPartyOrigins.length === 0 && report.errors.length === 0, report.errors.join(' | '));
  // The page's content security policy: a request to anywhere else is refused
  // by the browser, and the shell notes it.
  const outside = await page.evaluate(() => fetch('https://example.com/').then(() => 'sent', () => 'refused'));
  const noted = await page.evaluate(() => globalThis.__exv2.errors.join(' | '));
  check('a request to another site is refused by the browser and noted', outside === 'refused' && /content security policy: connect-src/.test(noted), noted);
  check('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
};

// ————— 6. a visit the system ends —————
// A phone that runs out of memory closes the page without a word. The next
// visit has to be able to say so, and to say what the page was doing.
scenarios.ended = async browser => {
  const A = build('A', 1000);
  await serve(A);
  const { ctx, errors } = await profile(browser);
  const endings = page => page.evaluate(() => JSON.parse(localStorage.getItem('exv2.diag.endings') || '[]'));
  const settled = page => until(page, () => {
    const all = JSON.parse(localStorage.getItem('exv2.diag.visits') || '{}');
    return Object.keys(all).length >= 1 && document.visibilityState === 'visible';
  });

  // Left in the ordinary way: nothing to report.
  let page = await ctx.newPage();
  await page.goto(V2);
  await started(page);
  await settled(page);
  await page.goto(CLASSIC + '?classic=1');
  await page.waitForSelector('nav.tabbar');
  await page.goto(V2);
  await started(page);
  await settled(page);
  check('a visit that was left leaves no note behind', (await endings(page)).length === 0 && (await page.evaluate(() => globalThis.__exv2.lastVisit)) === null);

  // A second window while the first is still open: the first is not mistaken for a dead one.
  const second = await ctx.newPage();
  await second.goto(V2);
  await started(second);
  await settled(second);
  await sleep(300);
  check('a window that is still open is not taken for an ended visit',
    (await endings(second)).length === 0 && (await second.evaluate(() => globalThis.__exv2.lastVisit)) === null
    && (await second.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('exv2.diag.visits'))).length)) === 2);
  await second.close();

  // The app says what it is doing, and then the page dies.
  await page.evaluate(() => {
    globalThis.__exv2.report('doing', '"load all"');
    globalThis.__exv2.report('figures', '{"listed":122,"decoded":80}');
  });
  const cdp = await ctx.newCDPSession(page);
  const crashed = new Promise(resolve => page.once('crash', resolve));
  cdp.send('Page.crash').catch(() => {});
  await crashed;
  await page.close().catch(() => {});

  page = await ctx.newPage();
  await page.goto(V2);
  await started(page);
  await until(page, () => !!globalThis.__exv2.lastVisit);
  const last = await page.evaluate(() => globalThis.__exv2.lastVisit);
  check('a visit that ended in view is noticed at the next start, with what it was doing',
    last.values.doing === 'load all' && last.values.figures.decoded === 80 && last.values.standin.label === 'A', JSON.stringify(last.values));
  await page.click('#openPanel');
  await page.waitForSelector('#copyReport');
  const text = await page.textContent('#panel');
  check('the panel says so', /Visits the system ended/.test(text) && /during load all · 80 of 122 figures decoded/.test(text));
  await page.close();

  // It is told once, and kept for the report.
  page = await ctx.newPage();
  await page.goto(V2);
  await started(page);
  await settled(page);
  await sleep(300);
  check('it is noticed once and kept for the report',
    (await page.evaluate(() => globalThis.__exv2.lastVisit)) === null && (await endings(page)).length === 1);
  check('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
};

// ————— 7. between the classic app and v2 —————
scenarios.classic = async browser => {
  const A = build('A', 1000), broken = build('broken', 2000);
  await serve(A);
  const { ctx, errors } = await profile(browser);
  const page = await ctx.newPage();
  await page.goto(CLASSIC);
  await until(page, async () => !!navigator.serviceWorker.controller && (await caches.keys()).some(k => /^exercises-v\d+$/.test(k)));
  await until(page, async () => { const k = (await caches.keys()).find(k => /^exercises-v\d+$/.test(k)); return (await (await caches.open(k)).keys()).length >= 130; }, null, 60000);
  await page.evaluate(() => {
    const t = Date.now(), dt = new Date(t), p = n => String(n).padStart(2, '0');
    const d = `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())}`;
    localStorage.setItem('exercises.log', JSON.stringify([{ t, d, ex: 'push-up', mode: 'reps', v: 12 }]));
  });
  const data = () => page.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => k.startsWith('exercises.')).sort()));
  const before = await data();

  // Classic → v2, through Settings.
  await page.reload();
  await page.click('nav.tabbar button[data-tab="history"]');
  await page.click('[data-act="gear"]');
  await requests();
  await page.click('[data-act="open-v2"]');
  await started(page);
  await until(page, () => !!globalThis.__exv2.figuresStored);
  const s = await shellOf(page);
  const figureRequests = (await requests()).filter(r => /img\/gen\//.test(r.path)).length;
  check('"Try v2" in the classic app\'s Settings opens v2', page.url() === V2 && s.text.startsWith('stand-in A'));
  check('v2\'s worker takes the page over from the classic app\'s', /\/v2\/sw\.js$/.test(s.worker || ''), s.worker);
  check('the figures come from the classic app\'s copy, not the network', s.figuresStored.reused === 122 && figureRequests === 0, s.figuresStored.reused + ' reused, ' + figureRequests + ' requests');

  // v2 → classic.
  await page.click('#toClassic');
  await page.waitForSelector('nav.tabbar');
  check('"Classic" leads back, and the address is clean', page.url() === CLASSIC, page.url());
  check('the classic app\'s data is untouched', (await data()) === before);
  const caches1 = await page.evaluate(() => caches.keys());
  check('each app keeps its own caches', caches1.some(k => /^exercises-v\d+$/.test(k)) && caches1.includes('exv2-store') && caches1.includes('exv2-meta'), caches1.join(' '));

  // The launch switch.
  await page.goto(V2);
  await started(page);
  await page.click('#openPanel');
  await page.click('#toggleLaunch');
  check('the switch is stored', (await page.evaluate(() => localStorage.getItem('exv2.launch'))) === '1' && (await page.getAttribute('#toggleLaunch', 'aria-checked')) === 'true');
  await page.close();

  const launch = await ctx.newPage();              // a new tab is a new visit
  await launch.goto(CLASSIC);
  await started(launch);
  check('switch on: opening the app lands in v2', launch.url() === V2 && (await launch.evaluate(() => localStorage.getItem('exv2.pending'))) === null);
  await launch.click('#toClassic');
  await launch.waitForSelector('nav.tabbar');
  await launch.reload();
  await launch.waitForSelector('nav.tabbar');
  check('switch on: "Classic" still leads to the classic app, and a reload stays there', launch.url() === CLASSIC);
  await launch.close();

  // v2's app fails to start: the shell turns the switch off.
  await serve(broken);
  const p3 = await ctx.newPage();
  await p3.goto(V2);
  await started(p3);
  await p3.click('#openPanel');
  await p3.waitForSelector('#checkUpdate');
  await p3.click('#checkUpdate');
  await until(p3, () => !!globalThis.__exv2.waiting);
  await p3.close();
  const p4 = await ctx.newPage();
  await p4.goto(CLASSIC);                          // switch on → v2 → the broken build
  await failed(p4);
  const f = await shellOf(p4);
  check('a build that fails to start: says so and turns the switch off', /From now on the app opens the classic version/.test(f.detail)
    && (await p4.evaluate(() => localStorage.getItem('exv2.launch'))) === null, f.status + ' · ' + f.detail);
  // …and it looks for a fixed build by itself.
  await serve(build('fixed', 3000));
  await p4.reload();
  await failed(p4);
  await until(p4, () => /newer build has been downloaded/.test(document.getElementById('detail').textContent));
  await p4.click('#retry');
  await started(p4);
  check('a fixed build is fetched from the failure screen, and "Try again" starts it', (await shellOf(p4)).text.startsWith('stand-in fixed'));
  await p4.close();

  // v2 does not come up at all: not even its page loads. The classic app
  // notices at the next start. (v2's worker, its caches and the browser's own
  // cache are emptied first; otherwise v2's page would still load from one of
  // them, fail by itself and turn the switch off, as tested above.)
  const p5 = await ctx.newPage();
  await p5.goto(V2);
  await started(p5);
  await p5.evaluate(async () => {
    localStorage.setItem('exv2.launch', '1');
    for (const r of await navigator.serviceWorker.getRegistrations()) if (r.scope.endsWith('/v2/')) await r.unregister();
    for (const k of await caches.keys()) if (k.startsWith('exv2-')) await caches.delete(k);
  });
  await (await ctx.newCDPSession(p5)).send('Network.clearBrowserCache');
  await p5.close();
  await ctl('/__v2?to=' + encodeURIComponent(path.join(TMP, 'nothing-here')));
  const p6 = await ctx.newPage();
  await p6.goto(CLASSIC);
  await until(p6, () => document.body && /404/.test(document.body.textContent));
  check('v2 missing: the hand-over ends on an error page, with no shell on it', p6.url() === V2 && !(await p6.evaluate(() => !!document.getElementById('splash'))));
  await p6.close();
  const p7 = await ctx.newPage();
  await p7.goto(CLASSIC);
  await p7.waitForSelector('nav.tabbar');
  await until(p7, () => document.getElementById('toast').classList.contains('show'), null, 5000);
  check('the next start stays in the classic app, turns the switch off and says so', p7.url() === CLASSIC
    && (await p7.evaluate(() => localStorage.getItem('exv2.launch'))) === null && /v2 did not start/.test(await p7.textContent('#toast')));
  await p7.reload();
  await p7.waitForSelector('nav.tabbar');
  await sleep(900);
  check('and says it only once', !(await p7.evaluate(() => document.getElementById('toast').classList.contains('show'))) && p7.url() === CLASSIC);
  check('the classic app\'s data is still untouched', (await p7.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => k.startsWith('exercises.')).sort()))) === before);

  const real = errors.filter(e => !/asked to fail/.test(e));
  check('no page errors beyond the stand-in\'s deliberate one', real.length === 0, real.join(' | '));
  await ctx.close();
};

(async () => {
  await ctl('/__root?to=' + encodeURIComponent(REPO));
  await ctl('/__dead?on=0');
  await ctl('/__slow?ms=0');
  await ctl('/__tamper?path=');
  const browser = await chromium.launch();
  let crashed = 0;
  for (const [name, run] of Object.entries(scenarios)) {
    if (ONLY && name !== ONLY) continue;
    console.log('\n— ' + name);
    try { await run(browser); } catch (e) { crashed++; check(name + ': ran to the end', false, String(e && e.message || e).split('\n')[0]); }
    await ctl('/__dead?on=0'); await ctl('/__slow?ms=0'); await ctl('/__tamper?path=');
  }
  await browser.close();
  await ctl('/__v2?to=');
  fs.rmSync(TMP, { recursive: true, force: true });
  const bad = results.filter(r => !r.ok);
  console.log(`\n${results.length - bad.length} of ${results.length} checks pass` + (bad.length ? '\nFAILED:\n  ' + bad.map(r => r.name).join('\n  ') : ''));
  process.exit(bad.length ? 1 : 0);
})();
