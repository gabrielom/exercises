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

const http = require('node:http');
const { chromium } = require('playwright');

const [rounds = '40', how = 'kill', watch = '0'] = process.argv.slice(2);
if (!['kill', 'crash', 'close', 'leave', 'blank'].includes(how) || !(Number(rounds) > 0)) {
  console.error('usage: node tests/silent-cache.cjs [rounds] [kill|crash|close|leave|blank] [seconds to watch a silent cache]');
  process.exit(2);
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Four writers, each putting 12 kB after 12 kB into the cache "probe". A
// second cache, "other", has one entry and is left alone.
const write = () => {
  globalThis.wrote = 0;
  (async () => {
    const other = await caches.open('other');
    await other.put('/k/other', new Response('other'));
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
  return label.padEnd(52) + end + ' (' + (Date.now() - t0) + ' ms)';
}

// What is asked once a cache has gone silent. The request to delete it comes
// last, because of what it does to everything after it.
const QUESTIONS = [
  ['the list of caches: caches.keys()', () => caches.keys()],
  ['caches.has("probe")', () => caches.has('probe')],
  ['opening it: caches.open("probe")', () => caches.open('probe').then(() => 'opened')],
  ['a put into it', () => caches.open('probe').then(c => c.put('/k/x', new Response('x'))).then(() => 'put')],
  ['the other cache, by its name', () => caches.match('/k/other', { cacheName: 'other' }).then(r => r && r.text())],
  ['all caches at once: caches.match("/k/other")', () => caches.match('/k/other').then(r => r && r.text())],
  ['how much is stored: navigator.storage.estimate()', () => navigator.storage.estimate().then(e => e.usage), 3000],
  ['deleting it: caches.delete("probe")', () => caches.delete('probe'), 3000],
  ['after that, the list of caches', () => caches.keys()],
  ['after that, the other cache by its name', () => caches.match('/k/other', { cacheName: 'other' }).then(r => r && r.text())],
];

(async () => {
  const server = http.createServer((req, res) => { res.setHeader('content-type', 'text/html'); res.end('<!doctype html><title>a page</title>'); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://localhost:' + server.address().port;
  const browser = await chromium.launch();
  console.log(`Chromium ${browser.version()}, ${rounds} rounds, the page ends by: ${how}`);
  let silent = 0, watched = false;
  for (let round = 1; round <= Number(rounds); round++) {
    const context = await browser.newContext();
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
    const keys = () => ask(probe, 'its keys', () => caches.open('probe').then(c => c.keys()).then(k => k.length + ' entries'));
    const first = await keys();
    if (!first.includes('NO ANSWER')) {
      console.log(`round ${String(round).padStart(3)}: ${wrote} entries written, then ended. The cache answers: ${first.replace(/^its keys\s+/, '')}`);
    } else {
      silent++;
      console.log(`round ${String(round).padStart(3)}: ${wrote} entries written, then ended. THE CACHE DOES NOT ANSWER.`);
      if (Number(watch) > 0 && !watched) {
        watched = true;
        const t0 = Date.now();
        let again = first;
        while (again.includes('NO ANSWER') && Date.now() - t0 < Number(watch) * 1000) { await sleep(5000); again = await keys(); }
        console.log(`    watched for ${Math.round((Date.now() - t0) / 1000)} s: ` + (again.includes('NO ANSWER') ? 'still no answer' : 'it answered, ' + again));
      }
      for (const [label, fn, ms] of QUESTIONS) console.log('    ' + await ask(probe, label, fn, ms));
    }
    await context.close();
  }
  console.log(`The cache stopped answering in ${silent} of ${rounds} rounds.`);
  await browser.close();
  server.close();
})().catch(e => { console.error(e); process.exit(1); });
