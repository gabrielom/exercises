// What the v2 tests share: a server per worker, builds of a stand-in app, and
// the questions the tests keep asking a page.
//
// A build here is a real release, assembled by tools/assemble-v2.mjs from
// shell/ as it is now, around tests/standin instead of the Compose app. The
// label ends up in the stand-in's files, so a page can be asked which build
// its files came from.

const base = require('playwright/test');
const { spawn, execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const REPO = path.resolve(__dirname, '..', '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

// ————— builds —————
function standin(tmp, label) {
  const app = path.join(tmp, 'app-' + label);
  if (!fs.existsSync(app)) {
    fs.mkdirSync(app, { recursive: true });
    fs.copyFileSync(path.join(REPO, 'tests', 'standin', 'app.mjs'), path.join(app, 'app.mjs'));
    fs.writeFileSync(path.join(app, 'label.mjs'), `export const label = ${JSON.stringify(label)};\n`);
    fs.writeFileSync(path.join(app, 'late.mjs'), `export const late = ${JSON.stringify(label)};\n`);
    // The WebAssembly file differs from build to build too, as the real one
    // does: the label goes into a section of its own, which a browser skips.
    const name = Buffer.from('label'), text = Buffer.from(label);
    const section = Buffer.concat([Buffer.from([name.length]), name, text]);
    if (section.length > 127) throw new Error('a label this long needs a longer length field');
    fs.writeFileSync(path.join(app, 'tiny.wasm'),
      Buffer.concat([fs.readFileSync(path.join(REPO, 'tests', 'standin', 'tiny.wasm')), Buffer.from([0, section.length]), section]));
  }
  return app;
}

// A copy of shell/ with a line added to its page and to its start script. A
// build made from it differs from today's in the files a change to the shell
// changes, and in nothing else.
function otherShell(tmp, name = 'other') {
  const dir = path.join(tmp, 'shell-' + name);
  if (!fs.existsSync(dir)) {
    fs.cpSync(path.join(REPO, 'shell'), dir, { recursive: true });
    fs.appendFileSync(path.join(dir, 'boot.js'), `\n// The start script of the "${name}" shell.\n`);
    fs.appendFileSync(path.join(dir, 'index.html'), `\n<!-- The page of the "${name}" shell. -->\n`);
  }
  return dir;
}

// A copy of a build that lists other bytes for one of its pictures: the same
// build with one figure redrawn. (The server has to serve those bytes too.)
function withPicture(build, name, bytes) {
  const dir = build.dir + '-' + sha256(bytes).slice(0, 6);
  if (!fs.existsSync(dir)) {
    fs.cpSync(build.dir, dir, { recursive: true });
    const release = JSON.parse(fs.readFileSync(path.join(dir, 'release.json'), 'utf8'));
    if (!release.figures.files[name]) throw new Error('the build has no figure ' + name);
    release.figures.files[name] = { size: bytes.length, sha256: sha256(bytes) };
    release.id = sha256(release.id + sha256(bytes)).slice(0, 12);     // other content, so another build
    fs.writeFileSync(path.join(dir, 'release.json'), JSON.stringify(release, null, 1) + '\n');
  }
  return { dir, label: build.label, release: JSON.parse(fs.readFileSync(path.join(dir, 'release.json'), 'utf8')) };
}

// A release of the stand-in, as the build script makes it today.
//   logic: true   with the logic-only module, taken from the committed v2/
//   shell: dir    another copy of shell/
function assemble(tmp, label, seq, { logic = false, shell = '' } = {}) {
  const out = path.join(tmp, ['v2', label, seq, logic ? 'logic' : '', shell ? sha256(shell).slice(0, 6) : ''].filter(Boolean).join('-'));
  if (!fs.existsSync(out)) {
    execFileSync(process.execPath, [path.join(REPO, 'tools', 'assemble-v2.mjs'), '--standin', '--quick',
      '--app', standin(tmp, label), ...(logic ? ['--prebuilt', 'v2'] : ['--logic', 'none']), ...(shell ? ['--shell', shell] : []),
      '--out', out, '--seq', String(seq), '--version', '2.0.0-test' + label], { stdio: 'pipe' });
  }
  return { dir: out, label, release: JSON.parse(fs.readFileSync(path.join(out, 'release.json'), 'utf8')) };
}

// A release as milestone 0 laid it out: its shell (tests/fixtures/m0, a copy
// of what milestone 0 shipped), every file under its plain name, and a
// release.json without "names". This is what a device that installed v2 before
// milestone 2 has in its store, and its page and worker are what meet the
// first milestone 2 release.
function assembleM0(tmp, label, seq) {
  const out = path.join(tmp, ['v2', 'm0', label, seq].join('-'));
  const file = path.join(out, 'release.json');
  if (!fs.existsSync(file)) {
    fs.mkdirSync(path.join(out, 'app'), { recursive: true });
    fs.mkdirSync(path.join(out, 'fonts'), { recursive: true });
    const shell = path.join(REPO, 'tests', 'fixtures', 'm0');
    for (const name of fs.readdirSync(shell)) fs.copyFileSync(path.join(shell, name), path.join(out, name));
    for (const name of fs.readdirSync(path.join(REPO, 'shell', 'fonts'))) fs.copyFileSync(path.join(REPO, 'shell', 'fonts', name), path.join(out, 'fonts', name));
    for (const name of ['app.mjs', 'label.mjs', 'late.mjs', 'tiny.wasm']) fs.copyFileSync(path.join(standin(tmp, label), name), path.join(out, 'app', name));
    const describe = full => { const bytes = fs.readFileSync(full); return { size: bytes.length, sha256: sha256(bytes), gzip: bytes.length }; };
    const files = {};
    const walk = (dir, prefix) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.isDirectory()) walk(path.join(dir, e.name), prefix + e.name + '/');
        else if (prefix + e.name !== 'sw.js') files[prefix + e.name] = describe(path.join(dir, e.name));
      }
    };
    walk(out, '');
    const figures = {};
    const gen = path.join(REPO, 'img', 'gen');
    for (const name of fs.readdirSync(gen).filter(n => n.endsWith('.webp')).sort()) {
      const bytes = fs.readFileSync(path.join(gen, name));
      figures[name] = { size: bytes.length, sha256: sha256(bytes) };
    }
    const sum = (group, key) => Object.values(group).reduce((n, f) => n + f[key], 0);
    fs.writeFileSync(file, JSON.stringify({
      format: 1, name: 'exercises-v2', version: '2.0.0-test' + label,
      id: sha256(JSON.stringify([files, figures])).slice(0, 12), seq, commit: '0'.repeat(40),
      entry: 'app/app.mjs', fonts: { 400: 'fonts/Inter-Regular.otf', 600: 'fonts/Inter-SemiBold.otf' },
      totals: {
        start: { files: Object.keys(files).length, size: sum(files, 'size'), gzip: sum(files, 'gzip') },
        optional: { files: 0, size: 0, gzip: 0 },
        figures: { files: Object.keys(figures).length, size: sum(figures, 'size') },
      },
      files, optional: {}, figures: { base: '../img/gen/', files: figures },
    }, null, 1));
  }
  return { dir: out, label, release: JSON.parse(fs.readFileSync(file, 'utf8')) };
}

// ————— questions to a page —————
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

const started = page => until(page, () => document.getElementById('splash').hidden && !!document.getElementById('standin'));
const failed = page => until(page, () => document.getElementById('splash').classList.contains('failed'));
// The pictures are stored and the first look for a newer build is over.
const settled = page => until(page, () => !!globalThis.__exv2.figuresStored && !!globalThis.__exv2.update);

const shellOf = page => page.evaluate(() => {
  const s = globalThis.__exv2;
  return {
    release: s.release && s.release.id, waiting: s.waiting && s.waiting.id, controlled: s.controlled, install: s.install,
    marks: s.marks, errors: s.errors, failed: s.failed || null, values: s.values, figuresStored: s.figuresStored || null,
    update: s.update, snapshot: s.snapshot,
    text: document.getElementById('standin') ? document.getElementById('standin').textContent : null,
    status: document.getElementById('status').textContent, detail: document.getElementById('detail').textContent,
    worker: navigator.serviceWorker.controller ? navigator.serviceWorker.controller.scriptURL : null,
  };
});

// The copies of the stored data that are on the device, newest first, with
// everything in them. Runs in the page, and reads the database without making
// it. With `exact` it says instead whether the newest copy holds, for every key
// of the two apps, exactly the text that is stored now: half of a surrogate
// pair would not survive the way out of the page, so that is compared inside.
const copiesIn = async exact => {
  const request = r => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
  let all = [];
  if ((await indexedDB.databases()).some(d => d.name === 'exv2-snapshots')) {
    const db = await request(indexedDB.open('exv2-snapshots'));
    try {
      if (db.objectStoreNames.contains('copies')) all = await request(db.transaction('copies').objectStore('copies').getAll());
    } finally { db.close(); }
  }
  all.sort((a, b) => (a.at < b.at ? 1 : -1));
  if (!exact) return all;
  const newest = all[0];
  const mine = Object.keys(localStorage).filter(k => k.startsWith('exercises.') || k.startsWith('exv2.data.'));
  const note = localStorage.getItem('exercises.note');
  return {
    same: mine.length === Object.keys(newest.keys).length && mine.every(k => newest.keys[k] === localStorage.getItem(k)),
    half: note.charCodeAt(note.length - 2) === 0xd83d && newest.keys['exercises.note'].charCodeAt(note.length - 2) === 0xd83d,
  };
};
const copiesOf = page => page.evaluate(copiesIn, false);

const storeOf = async page => ({
  ...(await page.evaluate(async () => {
    const read = async name => {
      const hit = await (await caches.open('exv2-meta')).match(new URL('_meta/' + name + '.json', location.href).href);
      return hit ? (await hit.json()).id : null;
    };
    const count = async name => ((await caches.has(name)) ? (await (await caches.open(name)).keys()).length : 0);
    return {
      files: await count('exv2-store'), compiled: await count('exv2-code'),
      active: await read('active'), next: await read('next'), previous: await read('previous'), caches: await caches.keys(),
    };
  })),
  copies: (await copiesOf(page)).length,
});

const hasFile = (page, sha) => page.evaluate(async sha =>
  !!(await (await caches.open('exv2-store')).match(new URL('_store/' + sha, location.href).href)), sha);
// The hash of what the store keeps under a hash, or null if it keeps nothing there.
const storedAs = (page, sha) => page.evaluate(async sha => {
  const hit = await (await caches.open('exv2-store')).match(new URL('_store/' + sha, location.href).href);
  if (!hit) return null;
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await hit.arrayBuffer())), b => b.toString(16).padStart(2, '0')).join('');
}, sha);
// Leaves a note in the store by hand: which build is being served ("active"),
// waiting ("next") or was served before ("previous").
const writeMeta = (page, name, release) => page.evaluate(async ([name, release]) => {
  await (await caches.open('exv2-meta')).put(new URL('_meta/' + name + '.json', location.href).href,
    new Response(JSON.stringify(release), { headers: { 'content-type': 'application/json' } }));
}, [name, release]);

// Which build a page's files come from: the ones loaded at the start, and one
// that is only fetched when asked for.
const lateOf = page => page.evaluate(() => globalThis.__standin.late());

// The Diagnostics screen's own button for "look for a newer build now".
async function checkForUpdate(page) {
  if (!(await page.isVisible('#checkUpdate'))) await page.click('#openPanel');
  await page.waitForSelector('#checkUpdate');
  const before = await page.evaluate(() => (globalThis.__exv2.update ? globalThis.__exv2.update.at : 0));
  await page.click('#checkUpdate');
  // Milestone 0's shell has no record of the look; there the caller waits for what it expects.
  await until(page, before => !('update' in globalThis.__exv2) || (!!globalThis.__exv2.update && globalThis.__exv2.update.at > before), before);
}
const closePanel = page => page.click('#closePanel');

// The served name of a source file in a build ("app/late.mjs" → "app/late.<hash>.mjs").
const served = (build, name) => (build.release.names ? build.release.names[name] : name);
// The files of a build that crossed the network, from the server's list of requests.
const fetched = (log, build) => {
  const byPath = Object.fromEntries(Object.entries(build.release.names || {}).map(([name, as]) => [as, name]));
  return log.filter(r => r.method === 'GET' && r.status === 200 && /\/v2\//.test(r.path))
    .map(r => r.path.replace(/^.*\/v2\//, '').split('?')[0] || 'index.html')
    .filter(p => p in build.release.files).map(p => byPath[p] || p).sort();
};

// ————— fixtures —————
const test = base.test.extend({
  // A folder for this worker's builds.
  tmp: [async ({}, use) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'exv2-test-'));
    await use(dir);
    fs.rmSync(dir, { recursive: true, force: true });
  }, { scope: 'worker' }],

  // tests/server.mjs, one per worker, on a port of its own.
  serverProcess: [async ({}, use, info) => {
    const port = 8770 + info.parallelIndex;
    const child = spawn(process.execPath, [path.join(REPO, 'tests', 'server.mjs'), REPO, String(port)], { stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise((resolve, reject) => {
      child.stdout.once('data', resolve);
      child.once('exit', code => reject(new Error('tests/server.mjs stopped with code ' + code + ' (is port ' + port + ' taken?)')));
    });
    await use('http://localhost:' + port);
    child.kill();
  }, { scope: 'worker' }],

  // The server, as each test finds it: serving this repository, with nothing
  // slowed, cut or changed.
  server: async ({ serverProcess, tmp }, use) => {
    const origin = serverProcess;
    const ctl = p => fetch(origin + p).then(r => r.text());
    const calm = async () => { for (const p of ['/__dead?on=0', '/__slow?ms=0', '/__tamper?path=', '/__drop?path=']) await ctl(p); };
    await ctl('/__root?to=' + encodeURIComponent(REPO));
    await ctl('/__v2?to=');
    await calm();
    await ctl('/__log');
    await use({
      origin, classic: origin + '/exercises/', v2: origin + '/exercises/v2/', ctl, calm,
      // The requests since the last call.
      requests: async () => JSON.parse(await ctl('/__log')),
      serve: build => ctl('/__v2?to=' + encodeURIComponent(build.dir)),
      build: (label, seq, options) => assemble(tmp, label, seq, options),
      buildM0: (label, seq) => assembleM0(tmp, label, seq),
      nothing: path.join(tmp, 'nothing-here'),
    });
    await calm();
  },

  // Whether this browser has WebGL 2 at all. The shell asks for it because the
  // real app draws with it. The stand-in does not, so where a test browser
  // lacks it (WebKit without a graphics card, on a build machine), the shell's
  // question is answered for it and everything else is tested as it is.
  webgl2: [async ({ browser }, use) => {
    const page = await browser.newPage();
    const has = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'));
    await page.close();
    await use(has);
  }, { scope: 'worker' }],

  // What went wrong in any page of this test: errors, and requests to anywhere
  // else. Every test gets it, asked for or not.
  //
  // An error is an exception nobody caught. WebKit also writes three failures
  // of its own to the console as errors of the page's script, whether or not a
  // script dealt with them, and Playwright cannot tell those from exceptions:
  //   "Cache API operation failed: Context is stopped"
  //       a cache was being read when the page was reloaded or closed
  //       (WebCore, DOMCacheEngine.cpp, convertToExceptionAndLog)
  //   "Connection terminated unexpectedly"
  //   "FetchEvent.respondWith received an error: Load failed"
  //       a download that the worker passed on to the network broke off: the
  //       first when the answer had begun to arrive, the second when it had
  //       not, and the worker's own fetch failed (WebKit,
  //       ServiceWorkerClientFetch.cpp, didFail; the words of the second are
  //       from WebCore, FetchEvent.cpp, createResponseError)
  //   "Cannot load http://…/sw.js due to access control checks."
  //       the browser was fetching a worker's file for itself when the page
  //       went somewhere else (WebCore, ThreadableLoader.cpp, logError; what a
  //       script fetches reads "Fetch API cannot load" and stays an error)
  // An exception reads "TypeError: …" there, and a promise nobody caught
  // "Unhandled Promise Rejection: …". So these lines, to the letter, are
  // listed apart as remarks, and everything else is an error. (Playwright
  // splits a console line at its first colon, hence "http: /".)
  seen: [async ({ context, server, webgl2, browserName }, use, info) => {
    const seen = { errors: [], remarks: [], foreign: [] };
    const remark = /^(Cache API operation failed: Context is stopped|Connection terminated unexpectedly|FetchEvent\.respondWith received an error: Load failed|Cannot load https?: ?\/\S+\/sw\.js due to access control checks\.)$/;
    const watch = page => {
      page.on('pageerror', e => {
        const text = String(e);
        if (browserName === 'webkit' && remark.test(text)) { seen.remarks.push(text); return; }
        // With where it was thrown, and in which page: a failure on a build machine is read from its log alone.
        const frames = String(e.stack || '').split('\n').filter(l => /^\s+at /.test(l)).slice(0, 3).map(l => l.trim());
        seen.errors.push([text, ...frames, 'in ' + page.url()].join(' | '));
      });
      page.on('request', r => { if (!r.url().startsWith(server.origin) && !/^(data|blob|about):/.test(r.url())) seen.foreign.push(r.url()); });
    };
    context.pages().forEach(watch);
    context.on('page', watch);
    if (!webgl2) {
      info.annotations.push({ type: 'note', description: 'This browser has no WebGL 2: the shell\'s check for it is answered by the test.' });
      await context.addInitScript(() => {
        const real = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return kind === 'webgl2' ? {} : real.call(this, kind, ...rest); };
      });
    }
    await use(seen);
    if (seen.remarks.length) {
      info.annotations.push({ type: 'remarks', description: seen.remarks.join(' | ') });
      console.log('WebKit remarked: ' + seen.remarks.join(' | '));
    }
  }, { auto: true }],
});

module.exports = {
  test, expect: base.expect, REPO, sleep, until, started, failed, settled, shellOf, storeOf, copiesOf, copiesIn, hasFile, storedAs,
  writeMeta, lateOf, checkForUpdate, closePanel, served, fetched, otherShell, withPicture, sha256,
};
