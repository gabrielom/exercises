// Measurements of the real build in Chromium, for the milestone write-ups. Not
// a test: it prints numbers and judges none of them.
//
//   node tests/server.mjs &
//   node tests/measure-chromium.cjs > chromium.json
//
// Headless Chromium on a build machine draws in software and has no network
// between it and the server, so these numbers say how the pieces behave, not
// how fast a phone is. Device numbers come from the Diagnostics screen in v2.

const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const REPO = path.resolve(__dirname, '..');
const BASE = process.env.BASE || 'http://localhost:8765';
const CLASSIC = BASE + '/exercises/';
const V2 = CLASSIC + 'v2/';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'exv2-measure-'));
const REPEATS = 6;
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 };

const ctl = p => fetch(BASE + p).then(r => r.text());
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(page, fn, arg, timeout = 120000) {
  const end = Date.now() + timeout;
  for (;;) {
    let ok = false;
    try { ok = await page.evaluate(fn, arg); } catch { /* navigating */ }
    if (ok) return;
    if (Date.now() > end) throw new Error('timed out waiting for: ' + String(fn).slice(0, 160));
    await sleep(80);
  }
}
async function startV2(page) {
  await page.goto(V2);
  await until(page, () => document.getElementById('splash').hidden || !!globalThis.__exv2.failed);
  await until(page, () => !!globalThis.__exv2.values['app.density'] || !!globalThis.__exv2.failed);
}
async function press(page, name) {
  const box = await page.getByRole('button', { name, exact: true }).boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}
const marksOf = page => page.evaluate(() => {
  const s = globalThis.__exv2, k = s.marks;
  const paint = (performance.getEntriesByType('paint').find(p => p.name === 'first-contentful-paint') || {}).startTime;
  const download = s.install ? k.installEnd - k.installStart : 0;
  return {
    kind: s.install ? 'first install' : 'repeat', splashPaintedMs: Math.round(paint), bootMs: k.boot,
    downloadMs: download, importMs: k.imported - k.import, firstFrameMs: k.ready - k.imported,
    readyMs: k.ready, readyWithoutDownloadMs: k.ready - download,
    fontMs: s.values['app.fontMs'], errors: s.errors,
  };
});

// Memory of the browser that runs on a profile folder, by kind of process, in
// MiB, from /proc (Linux). The proportional size is used: it counts a page that
// three processes share once, where the resident size counts it three times.
function memory(profile) {
  const all = [];
  for (const pid of fs.readdirSync('/proc').filter(n => /^\d+$/.test(n))) {
    try {
      // Chromium's child processes rewrite their command line into one string, so it is read as text.
      const cmd = fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').replace(/\0/g, ' ');
      const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
      all.push({ pid: Number(pid), parent: Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]), cmd });
    } catch { /* gone in the meantime */ }
  }
  const kindOf = p => (p.cmd.match(/--type=([\w-]+)/) || [, 'browser'])[1];
  const main = all.find(p => p.cmd.includes('--user-data-dir=' + profile + ' ') && kindOf(p) === 'browser');
  if (!main) throw new Error('no browser is running on ' + profile);
  const family = new Set([main.pid]);
  for (let grew = true; grew;) {
    grew = false;
    for (const p of all) if (!family.has(p.pid) && family.has(p.parent)) { family.add(p.pid); grew = true; }
  }
  const out = { total: 0 };
  for (const p of all) {
    if (!family.has(p.pid)) continue;
    let kb = 0;
    try { kb = Number(fs.readFileSync(`/proc/${p.pid}/smaps_rollup`, 'utf8').match(/^Pss:\s+(\d+) kB/m)[1]); } catch { continue; }
    const kind = { renderer: 'page', 'gpu-process': 'graphics', browser: 'browser' }[kindOf(p)] || 'other';
    out[kind] = (out[kind] || 0) + kb / 1024;
    out.total += kb / 1024;
  }
  for (const k of Object.keys(out)) out[k] = Math.round(out[k]);
  return out;
}

// Runs one page under a trace and returns how many WebAssembly modules V8
// compiled, offered to the browser's cache, and got back from it.
async function traced(ctx, page, work) {
  const cdp = await ctx.newCDPSession(page);
  const events = [];
  cdp.on('Tracing.dataCollected', d => events.push(...d.value));
  const done = new Promise(r => cdp.once('Tracing.tracingComplete', r));
  await cdp.send('Tracing.start', { categories: 'disabled-by-default-devtools.timeline,v8.wasm', transferMode: 'ReportEvents' });
  await work();
  await cdp.send('Tracing.end');
  await done;
  const count = n => events.filter(e => e.name === n).length;
  return { compiled: count('v8.wasm.compiledModule'), offeredToCache: count('v8.wasm.cachedModule'), readFromCache: count('v8.wasm.moduleCacheHit') };
}

(async () => {
  if (!fs.existsSync(path.join(REPO, 'v2', 'release.json'))) {
    console.error('There is no built app in v2/. Build it, or pull the commit the "v2 build" workflow made.');
    process.exit(2);
  }
  const out = path.join(TMP, 'v2');
  execFileSync('node', [path.join(REPO, 'tools', 'assemble-v2.mjs'), '--prebuilt', 'v2', '--quick', '--out', out], { stdio: 'pipe' });
  await ctl('/__root?to=' + encodeURIComponent(REPO));
  await ctl('/__v2?to=' + encodeURIComponent(out));
  for (const p of ['/__dead?on=0', '/__slow?ms=0', '/__tamper?path=']) await ctl(p);

  const committed = JSON.parse(fs.readFileSync(path.join(REPO, 'v2', 'release.json'), 'utf8'));
  const version = await chromium.launch().then(async b => { const v = b.version(); await b.close(); return v; });
  const result = {
    at: new Date().toISOString(), chromium: version, machine: `${os.cpus().length} × ${os.cpus()[0].model}`,
    app: `the build in v2/ (release ${committed.id}, built from ${committed.commit.slice(0, 7)}), inside the shell as it is in shell/`,
    v2: {}, classic: {},
  };

  // ————— starts: a profile on disk, as an installed app has —————
  {
    const ctx = await chromium.launchPersistentContext(path.join(TMP, 'profile'), PHONE);
    const launches = [];
    for (let i = 0; i <= REPEATS; i++) {
      const page = await ctx.newPage();
      await startV2(page);
      launches.push(await marksOf(page));
      await sleep(i === 0 ? 4000 : 1500);                         // let background work end before the next start
      await page.close();
    }
    result.v2.launches = launches;

    // Three more under a trace: is compiled code read back from the browser's cache?
    const cache = [];
    for (let i = 0; i < 3; i++) {
      const page = await ctx.newPage();
      cache.push(await traced(ctx, page, async () => { await startV2(page); await sleep(4000); }));
      await page.close();
    }
    result.v2.compiledCodeCache = cache;

    // With the server gone.
    await ctl('/__dead?on=1');
    const offline = await ctx.newPage();
    await startV2(offline);
    result.v2.offlineLaunch = await marksOf(offline);
    await offline.close();
    await ctl('/__dead?on=0');

    // The classic app in the same profile, for the baseline.
    const starts = [];
    for (let i = 0; i < 6; i++) {
      const c = await ctx.newPage();
      await c.goto(CLASSIC + '?classic=1');
      await c.waitForSelector('nav.tabbar');
      await until(c, () => !!localStorage.getItem('exdiag.classic'));
      await sleep(1200);
      starts.push(await c.evaluate(() => { const d = JSON.parse(localStorage.getItem('exdiag.classic')); localStorage.removeItem('exdiag.classic'); return { ms: d.ms, fromWorker: d.fromWorker }; }));
      await c.close();
    }
    result.classic.starts = starts;
    await ctx.close();
  }

  // ————— memory: one page, no trace, a browser of its own each time —————
  // Pages of one site share a process, and what a closed page leaves behind is
  // freed when the browser gets round to it. So each app is measured in a
  // browser that has opened nothing else. Both are installed already, above.
  const profile = path.join(TMP, 'profile');
  const alone = async work => {
    const ctx = await chromium.launchPersistentContext(profile, PHONE);
    try { await work(ctx.pages()[0] || await ctx.newPage()); } finally { await ctx.close(); }
  };
  const mem = {};
  await alone(async page => {
    await page.goto('about:blank');
    await sleep(2000);
    mem.emptyPage = memory(profile);
    await page.goto(CLASSIC + '?classic=1');
    await page.waitForSelector('nav.tabbar');
    await sleep(4000);
    mem.classicOpen = memory(profile);
  });
  await alone(async page => {
    await startV2(page);
    await sleep(4000);
    mem.v2Started = memory(profile);
    await press(page, 'Load all');
    await until(page, () => { const f = globalThis.__exv2.values.figures; return f && f.loadAllMs > 0; });
    await sleep(4000);
    mem.v2AllFiguresDecoded = memory(profile);
    await press(page, 'Scroll test');
    await until(page, () => !!globalThis.__exv2.values.scroll);
    await sleep(4000);
    mem.v2AfterScrolling = memory(profile);
    result.v2.memoryMiB = mem;
    result.v2.figures = await page.evaluate(() => globalThis.__exv2.values.figures);
    result.v2.scroll = await page.evaluate(() => globalThis.__exv2.values.scroll);

    // The panel's own compile test, three times.
    await page.click('#openPanel');
    await page.waitForSelector('#runCompile');
    const compiles = [];
    for (let i = 0; i < 3; i++) {
      await page.click('#runCompile');
      await until(page, n => JSON.parse(localStorage.getItem('exv2.diag.compiles') || '[]').length > n, i);
      compiles.push(await page.evaluate(() => JSON.parse(localStorage.getItem('exv2.diag.compiles')).pop().files));
    }
    result.v2.compileStreaming = compiles;
  });

  console.log(JSON.stringify(result, null, 1));
})().then(() => 0, e => { console.error('CRASH', e); return 2; }).then(async code => {
  await ctl('/__dead?on=0').catch(() => {});
  await ctl('/__v2?to=').catch(() => {});
  fs.rmSync(TMP, { recursive: true, force: true });
  process.exit(code);
});
