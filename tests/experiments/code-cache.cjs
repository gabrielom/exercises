// Does Chromium keep compiled WebAssembly for files a service worker serves?
// The roadmap asks milestone 0 to find out. This is an experiment, not a test:
// it prints what it saw and judges nothing.
//
//   node tests/server.mjs &
//   node tests/experiments/code-cache.cjs [variant ...]      default: all of them
//
// Each variant is the shell with a few lines changed, in a copy (nothing here
// touches shell/), assembled around the app files committed in v2/. The result
// is opened five times in a browser whose profile is on disk, while a trace
// records V8's WebAssembly events:
//
//   v8.wasm.cachedModule      V8 handed compiled code to the browser to keep
//   v8.wasm.moduleCacheHit    V8 got compiled code back instead of compiling
//
// A profile in memory never hits, whatever is served, so the profile is a
// folder. The first two launches run the scroll test, which gives V8 a reason
// to optimise the code it will then offer to keep.
//
// What milestone 0 found is in docs/rewrite/M0.md. In short: Chromium reads
// compiled code back only when the address the page asks for, the address the
// response came from and the address it is kept under are all the same, and
// the response is the server's own.

const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const REPO = path.resolve(__dirname, '..', '..');
const BASE = process.env.BASE || 'http://localhost:8765';
const V2 = BASE + '/exercises/v2/';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'exv2-codecache-'));
const LAUNCHES = 5;
const KEPT = 'exv2-experiment';                                   // a cache of its own, in a profile that is thrown away

// ————— where the shell is changed —————
// The lines are quoted exactly. If the shell has moved on, the experiment says
// so instead of measuring something else.
const PAGE_STORES = `    await store.put(storeKey(f.sha256), new Response(bytes, {
      headers: { "content-type": typeOf(f.path), "content-length": String(bytes.length) },
    }));
`;
const WORKER_LETS_NAMED_THROUGH = `  if (url.searchParams.has("sha")) return;`;
const WORKER_LOOKS_UP = `    find = r => r.files[path] || (r.optional && r.optional[path]);`;

const named = `f.url + "?sha=" + f.sha256.slice(0, 16)`;
const alsoKeep = (key, response) => PAGE_STORES + `    if (f.path.endsWith(".wasm")) await (await caches.open("${KEPT}")).put(${key}, ${response});\n`;
const beforeLookup = lines => lines + '\n' + WORKER_LOOKS_UP;
const answerFromKept = key => beforeLookup(`    if (path.endsWith(".wasm")) {
      e.respondWith(caches.open("${KEPT}").then(c => c.match(${key})).then(hit => hit || fetch(req)));
      return;
    }`);

const VARIANTS = {
  built: {
    about: 'the shell as it is: a response made in the page, kept under _store/<sha256>',
  },
  synthetic: {
    about: 'a response made in the page, kept under the file\'s own address',
    boot: [[PAGE_STORES, alsoKeep('f.url', 'new Response(bytes, { headers: { "content-type": "application/wasm", "content-length": String(bytes.length) } })')]],
    sw: [[WORKER_LOOKS_UP, answerFromKept('url.href')]],
  },
  moved: {
    about: 'the server\'s response, fetched from the "?sha=" address, kept under the plain address',
    boot: [[PAGE_STORES, alsoKeep('f.url', `await fetch(${named}, { cache: "no-store" })`)]],
    sw: [[WORKER_LOOKS_UP, answerFromKept('url.href')]],
  },
  kept: {
    about: 'the server\'s response kept under its "?sha=" address, while the page asks for the plain address',
    boot: [[PAGE_STORES, alsoKeep(named, `await fetch(${named}, { cache: "no-store" })`)]],
    sw: [[WORKER_LOOKS_UP, beforeLookup(`    if (path.endsWith(".wasm")) {
      e.respondWith(releaseFor(e.clientId).then(async r => {
        const entry = r && r.files[path];
        const hit = entry && await (await caches.open("${KEPT}")).match(url.origin + url.pathname + "?sha=" + entry.sha256.slice(0, 16));
        return hit || fetch(req);
      }));
      return;
    }`)]],
  },
  plain: {
    about: 'the server\'s response kept under the plain address, and the page asks for the plain address',
    boot: [[PAGE_STORES, alsoKeep('f.url', 'await fetch(f.url, { cache: "no-store" })')]],
    sw: [[WORKER_LOOKS_UP, answerFromKept('req')]],
  },
  named: {
    about: 'the server\'s response kept under its "?sha=" address, and the page asks for that address',
    boot: [[PAGE_STORES, alsoKeep(named, `await fetch(${named}, { cache: "no-store" })`)]],
    sw: [[WORKER_LETS_NAMED_THROUGH, `  if (url.searchParams.has("sha")) {
    e.respondWith(caches.open("${KEPT}").then(c => c.match(req)).then(hit => hit || fetch(req)));
    return;
  }`]],
    // The two loaders ask for the WebAssembly files by an address that names the content.
    loaders: [
      ['app/app.mjs', `fetch(new URL('./app.wasm',import.meta.url).href)`, sha => `fetch(new URL('./app.wasm?sha=${sha('app/app.wasm')}',import.meta.url).href)`],
      ['app/skiko.mjs', `return new URL("skiko.wasm",import.meta.url).href`, sha => `return new URL("skiko.wasm?sha=${sha('app/skiko.wasm')}",import.meta.url).href`],
    ],
  },
  network: {
    about: 'the worker stays out of it: the browser\'s own HTTP cache answers (needs the server after ten minutes)',
    sw: [[WORKER_LOOKS_UP, beforeLookup('    if (path.endsWith(".wasm")) return;')]],
  },
};

const ctl = p => fetch(BASE + p).then(r => r.text());
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(page, fn, timeout = 90000) {
  const end = Date.now() + timeout;
  for (;;) {
    let ok = false;
    try { ok = await page.evaluate(fn); } catch { /* navigating */ }
    if (ok) return;
    if (Date.now() > end) throw new Error('timed out waiting for: ' + String(fn).slice(0, 160));
    await sleep(80);
  }
}

function change(file, pairs) {
  let text = fs.readFileSync(file, 'utf8');
  for (const [from, to] of pairs || []) {
    if (text.split(from).length !== 2) throw new Error(`${path.basename(file)} no longer has the line this experiment changes:\n${from}`);
    text = text.replace(from, () => to);
  }
  fs.writeFileSync(file, text);
}

function assemble(name, variant) {
  const shell = path.join(TMP, 'shell-' + name), out = path.join(TMP, 'v2-' + name);
  fs.cpSync(path.join(REPO, 'shell'), shell, { recursive: true });
  change(path.join(shell, 'boot.js'), variant.boot);
  change(path.join(shell, 'sw.js'), variant.sw);
  execFileSync('node', [path.join(REPO, 'tools', 'assemble-v2.mjs'), '--prebuilt', 'v2', '--shell', shell, '--quick', '--out', out], { stdio: 'pipe' });
  if (variant.loaders) {
    // Changed after assembling, so the list of files has to be put right by hand.
    const file = path.join(out, 'release.json');
    const release = JSON.parse(fs.readFileSync(file, 'utf8'));
    const sha = p => release.files[p].sha256.slice(0, 16);
    for (const [p, from, to] of variant.loaders) {
      change(path.join(out, p), [[from, to(sha)]]);
      const bytes = fs.readFileSync(path.join(out, p));
      release.files[p].sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
      release.files[p].size = bytes.length;
    }
    release.id = crypto.createHash('sha256').update(JSON.stringify(release.files)).digest('hex').slice(0, 12);
    fs.writeFileSync(file, JSON.stringify(release));
  }
  return out;
}

async function run(name, variant) {
  await ctl('/__v2?to=' + encodeURIComponent(assemble(name, variant)));
  const ctx = await chromium.launchPersistentContext(path.join(TMP, 'profile-' + name), { viewport: { width: 390, height: 844 } });
  const launches = [];
  for (let i = 0; i < LAUNCHES; i++) {
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    const events = [];
    cdp.on('Tracing.dataCollected', d => events.push(...d.value));
    const traced = new Promise(r => cdp.once('Tracing.tracingComplete', r));
    await cdp.send('Tracing.start', { categories: 'disabled-by-default-devtools.timeline,v8.wasm', transferMode: 'ReportEvents' });
    await page.goto(V2);
    await until(page, () => document.getElementById('splash').hidden || !!globalThis.__exv2.failed);
    const state = await page.evaluate(() => ({ failed: globalThis.__exv2.failed || null, importMs: globalThis.__exv2.marks.imported - globalThis.__exv2.marks.import, readyMs: globalThis.__exv2.marks.ready }));
    if (state.failed) throw new Error(name + ' did not start: ' + JSON.stringify(state.failed));
    if (i < 2) {
      const box = await page.getByRole('button', { name: 'Scroll test', exact: true }).boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await until(page, () => !!globalThis.__exv2.values.scroll);
    }
    await sleep(5000);                                            // optimised code is offered to the cache a while after the start
    await cdp.send('Tracing.end');
    await traced;
    const count = n => events.filter(e => e.name === n).length;
    const hits = events.filter(e => e.name === 'v8.wasm.moduleCacheHit');
    launches.push({
      readyMs: state.readyMs, importMs: state.importMs,
      written: count('v8.wasm.cachedModule'), hits: hits.length,
      hitBytes: hits.reduce((sum, e) => sum + ((e.args && e.args.consumedCacheSize) || 0), 0),
    });
    await page.close();
  }
  await ctx.close();
  return launches;
}

(async () => {
  if (!fs.existsSync(path.join(REPO, 'v2', 'app', 'app.wasm'))) {
    console.error('There is no built app in v2/. Build it, or pull the commit the "v2 build" workflow made.');
    process.exit(2);
  }
  const asked = process.argv.slice(2);
  for (const n of asked) if (!VARIANTS[n]) { console.error(`No variant named ${n}. There are: ${Object.keys(VARIANTS).join(', ')}`); process.exit(2); }
  await ctl('/__root?to=' + encodeURIComponent(REPO));
  for (const p of ['/__dead?on=0', '/__slow?ms=0', '/__tamper?path=']) await ctl(p);

  const result = { at: new Date().toISOString(), chromium: null, launches: LAUNCHES, variants: {} };
  { const b = await chromium.launch(); result.chromium = b.version(); await b.close(); }
  for (const name of asked.length ? asked : Object.keys(VARIANTS)) {
    const launches = await run(name, VARIANTS[name]);
    const repeats = launches.slice(1);
    result.variants[name] = {
      about: VARIANTS[name].about,
      repeatLaunchesWithHits: repeats.filter(l => l.hits > 0).length + ' of ' + repeats.length,
      launches,
    };
    console.error(`${name.padEnd(10)} hits on ${result.variants[name].repeatLaunchesWithHits} repeat launches; ready ${repeats.map(l => l.readyMs).join(', ')} ms`);
  }
  console.log(JSON.stringify(result, null, 1));
})().then(() => 0, e => { console.error('CRASH', e); return 2; }).then(async code => {
  await ctl('/__v2?to=').catch(() => {});
  fs.rmSync(TMP, { recursive: true, force: true });
  process.exit(code);
});
