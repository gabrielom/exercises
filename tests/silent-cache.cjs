// Chromium can leave a cache without an answer until the browser is closed.
// This shows it with an empty page and no app: the page writes to a cache
// without pause, it is ended, and another page asks the same cache a question.
// Not a test: it prints what happened and judges nothing. The shell's answer
// to it is tested in tests/v2/silent.spec.cjs, and the story is in
// docs/rewrite/M2.md, "A cache that stops answering".
//
//   node tests/silent-cache.cjs                 40 rounds, the page's process killed
//   node tests/silent-cache.cjs 80 close        80 rounds, the tab closed while it writes
//   node tests/silent-cache.cjs 40 kill 300     and the first silent cache is watched for 300 seconds
//   node tests/silent-cache.cjs 24 crash disk   the profile on disk, and the browser closed and started again after each silent round
//
// How the page ends:
//   kill    its process is killed, as a system does when it wants the memory back
//   crash   the same, asked of the browser (what the tests do)
//   close   the tab is closed
//   leave   the page goes to another address in the same tab
//   blank   the page goes to an empty page first, and that is closed
//
// It needs no server but its own, and each round has a browser profile of its
// own, so one round's silent cache is gone before the next begins.
//
// With "disk", a silent round ends with what the browser says is stored after
// the restart, once the cache has been written to again. Where the cache was
// left as it was, the browser then counts it twice until it is next started.
// The files on disk are there once.

const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const args = process.argv.slice(2);
const disk = args.includes('disk');
const [rounds = '40', how = 'kill', watch = '0'] = args.filter(a => a !== 'disk');
if (!['kill', 'crash', 'close', 'leave', 'blank'].includes(how) || !(Number(rounds) > 0) || !(Number(watch) >= 0)) {
  console.error('usage: node tests/silent-cache.cjs [rounds] [kill|crash|close|leave|blank] [seconds to watch a silent cache] [disk]');
  process.exit(2);
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Four writers, each putting 12 kB after 12 kB into the cache "probe". Two
// more caches, "other" and "spare", have one entry each and are left alone.
const write = () => {
  globalThis.wrote = 0;
  (async () => {
    await (await caches.open('other')).put('/k/other', new Response('other'));
    await (await caches.open('spare')).put('/k/spare', new Response('spare'));
    const cache = await caches.open('probe');
    const writer = async w => {
      for (let i = 0; ; i++) {
        await cache.put('/k/' + w + '-' + i, new Response(new Uint8Array(12000), { headers: { 'content-type': 'image/webp' } }));
        globalThis.wrote++;
      }
    };
    for (let w = 0; w < 4; w++) writer(w);
  })();
};

// One question to a page, and how it ended within the time it is given.
async function ask(page, label, fn, ms = 1500) {
  const t0 = Date.now();
  const end = await Promise.race([
    page.evaluate(fn).then(value => JSON.stringify(value), e => 'failed: ' + String(e.message || e).split('\n')[0]),
    sleep(ms).then(() => 'NO ANSWER'),
  ]);
  return label.padEnd(72) + end + ' (' + (Date.now() - t0) + ' ms)';
}

// What is asked once a cache has gone silent. One set a round, in turn: some
// of these questions change what every later one gets, so each of them comes
// first in a set of its own, put to a browser that has been asked nothing else.
const list = ['the list of caches: caches.keys()', () => caches.keys()];
const otherByHandle = ['another cache through its handle: open, then match', () => caches.open('other').then(c => c.match('/k/other')).then(r => r && r.text())];
const otherByName = ['another cache by its name, not opened: caches.match(key, {cacheName})', () => caches.match('/k/other', { cacheName: 'other' }).then(r => r && r.text())];
const SETS = [
  ['what else answers while it is silent', [
    list,
    ['caches.has("probe")', () => caches.has('probe')],
    ['opening it: caches.open("probe")', () => caches.open('probe').then(() => 'opened')],
    ['how much is stored: navigator.storage.estimate()', () => navigator.storage.estimate().then(e => e.usage), 3000],
    otherByHandle,
    otherByName,
    ['a put into another cache', () => caches.open('other').then(c => c.put('/k/more', new Response('more'))).then(() => 'put')],
    ['a new cache, and a put into it', () => caches.open('fresh').then(c => c.put('/k/fresh', new Response('fresh'))).then(() => 'put')],
    ['deleting another cache: caches.delete("spare")', () => caches.delete('spare')],
    ['the silent cache through its handle: a read', () => caches.open('probe').then(c => c.match('/k/0-0')).then(r => String(r && r.status))],
    ['the silent cache through its handle: a put', () => caches.open('probe').then(c => c.put('/k/x', new Response('x'))).then(() => 'put')],
    ['after all that, the list of caches', () => caches.keys()],
    otherByHandle,
  ]],
  ['deleting it', [
    ['a question to its handle, left open', () => { globalThis.old = 'still open'; caches.open('probe').then(c => c.keys()).then(k => { globalThis.old = 'answered: ' + k.length; }, e => { globalThis.old = 'failed: ' + e; }); return 'asked'; }],
    ['how much is stored, before', () => navigator.storage.estimate().then(e => e.usage), 3000],
    ['deleting it: caches.delete("probe")', () => caches.delete('probe'), 3000],
    list,
    ['a cache of the same name: open, 50 puts of 12 kB, keys', () => caches.open('probe').then(async c => { for (let i = 0; i < 50; i++) await c.put('/n/' + i, new Response(new Uint8Array(12000))); return (await c.keys()).length; }), 5000],
    ['one of them read back', () => caches.open('probe').then(c => c.match('/n/7')).then(r => r.arrayBuffer()).then(b => b.byteLength)],
    ['how much is stored, after', () => navigator.storage.estimate().then(e => e.usage), 3000],
    ['the question left open on the old handle', () => globalThis.old],
    ['all caches at once: caches.match("/k/other")', () => caches.match('/k/other').then(r => r && r.text())],
  ]],
  ['one question to all caches at once', [
    ['all caches at once: caches.match("/k/other")', () => caches.match('/k/other').then(r => r && r.text())],
    list,
    otherByName,
    ['after that, opening another cache: caches.open("other")', () => caches.open('other').then(() => 'opened'), 3000],
    ['after that, the list of caches', () => caches.keys()],
    otherByName,
  ]],
  ['one question to the silent cache by its name', [
    ['caches.match(key, {cacheName: "probe"})', () => caches.match('/k/0-0', { cacheName: 'probe' }).then(r => String(r && r.status))],
    list,
    otherByName,
    ['after that, deleting another cache: caches.delete("spare")', () => caches.delete('spare'), 3000],
    ['after that, the list of caches', () => caches.keys()],
    otherByName,
  ]],
];

(async () => {
  const server = http.createServer((req, res) => { res.setHeader('content-type', 'text/html'); res.end('<!doctype html><title>a page</title>'); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://localhost:' + server.address().port;
  // With the profile in memory one browser does for all rounds. On disk, each round has a browser of its own.
  const shared = disk ? null : await chromium.launch();
  let silent = 0, watched = false, said = false;
  for (let round = 1; round <= Number(rounds); round++) {
    const dir = disk ? fs.mkdtempSync(path.join(os.tmpdir(), 'silent-cache-')) : null;
    let context = disk ? await chromium.launchPersistentContext(dir) : await shared.newContext();
    const browser = context.browser();
    if (!said) { said = true; console.log(`Chromium ${browser.version()}, ${rounds} rounds, the profile ${disk ? 'on disk' : 'in memory'}, the page ends by: ${how}`); }
    const page = await context.newPage();
    await page.goto(origin + '/writer');
    await page.evaluate(write);
    await sleep(120 + Math.floor(Math.random() * 200));
    const wrote = await page.evaluate(() => globalThis.wrote);

    if (how === 'close') {
      await page.close();
    } else if (how === 'leave') {
      await page.goto(origin + '/elsewhere');
    } else if (how === 'blank') {
      await page.goto('about:blank');
      await page.close();
    } else {
      const crashed = new Promise(resolve => page.once('crash', resolve));
      if (how === 'crash') {
        const cdp = await context.newCDPSession(page);
        cdp.send('Page.crash').catch(() => {});
      } else {
        const top = await browser.newBrowserCDPSession();
        const { processInfo } = await top.send('SystemInfo.getProcessInfo');
        for (const p of processInfo) if (p.type === 'renderer') { try { process.kill(p.id, 'SIGKILL'); } catch { /* gone already */ } }
        await top.detach();
      }
      await crashed;
      await page.close().catch(() => {});
    }

    const probe = await context.newPage();
    await probe.goto(origin + '/probe');
    const keys = p => ask(p, 'its keys', () => caches.open('probe').then(c => c.keys()).then(k => k.length + ' entries'));
    const first = await keys(probe);
    if (!first.includes('NO ANSWER')) {
      console.log(`round ${String(round).padStart(3)}: ${wrote} entries written, then ended. The cache answers: ${first.replace(/^its keys\s+/, '')}`);
    } else {
      const [title, questions] = SETS[silent % SETS.length];
      silent++;
      console.log(`round ${String(round).padStart(3)}: ${wrote} entries written, then ended. THE CACHE DOES NOT ANSWER. Asked next: ${title}.`);
      if (Number(watch) > 0 && !watched) {
        watched = true;
        const t0 = Date.now();
        let again = first;
        while (again.includes('NO ANSWER') && Date.now() - t0 < Number(watch) * 1000) { await sleep(5000); again = await keys(probe); }
        console.log(`    watched for ${Math.round((Date.now() - t0) / 1000)} s: ` + (again.includes('NO ANSWER') ? 'still no answer' : 'it answered, ' + again));
      }
      for (const [label, fn, ms] of questions) console.log('    ' + await ask(probe, label, fn, ms));
      if (disk) {
        await context.close();
        context = await chromium.launchPersistentContext(dir);
        const again = await context.newPage();
        await again.goto(origin + '/probe');
        console.log('    the browser closed and started again, with the same profile:');
        console.log('    ' + await ask(again, 'the list of caches', () => caches.keys()));
        console.log('    ' + await keys(again));
        console.log('    ' + await ask(again, 'a put into it', () => caches.open('probe').then(c => c.put('/k/after', new Response('after'))).then(() => 'put')));
        console.log('    ' + await ask(again, 'how much is stored, as the browser counts it now', () => navigator.storage.estimate().then(e => e.usage), 3000));
      }
    }
    await context.close();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log(`The cache stopped answering in ${silent} of ${rounds} rounds.`);
  if (shared) await shared.close();
  server.close();
})().catch(e => { console.error(e); process.exit(1); });
