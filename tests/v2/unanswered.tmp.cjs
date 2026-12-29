// An experiment, and gone again after it. In "files of the running build that
// are missing come from another address too" WebKit's test browser leaves a
// question of the test unanswered while the app's own address is silent, every
// time. What does the test wait for then, and does it depend on which of the
// two requests that the browser makes by itself (the manifest, the worker's
// script) gets no answer?

const path = require('node:path');
const { test: base, startServer, until, started, settled, served, sha256, sleep, hasFile } = require('./support.cjs');
const { newKey, shellWith } = require('../signing.cjs');

const test = base.extend({
  mirror: async ({}, use) => {
    const running = [];
    await use(async () => {
      const { origin, stop } = await startServer(0);
      running.push(stop);
      const ctl = p => fetch(origin + p).then(r => r.text());
      return { origin, at: origin + '/exercises/', ctl, serve: build => ctl('/__v2?to=' + encodeURIComponent(build.dir)) };
    });
    for (const stop of running) stop();
  },
  lists: async ({ tmp }, use) => use(given => shellWith(given, path.join(tmp, 'shell-' + sha256(JSON.stringify(given)).slice(0, 12)), 4000)),
});

for (const [name, but] of [['all of it', ''], ['all but the worker\'s script', 'sw.js'], ['all but the manifest', 'manifest.webmanifest'], ['all but both', 'sw.js,manifest.webmanifest']]) {
  test(`silent: ${name}`, async ({ context, page, server, mirror, lists }) => {
    const t0 = Date.now(), say = what => console.log(`  ${new Date().toISOString()} ${((Date.now() - t0) / 1000).toFixed(2)} s  ${what}`);
    let last = Date.now();
    const heart = setInterval(() => { const now = Date.now(); if (now - last > 700) say(`the test runner itself stood still for ${now - last - 250} ms`); last = now; }, 250);
    // Says every second that a thing is still waited for, and gives up on it after a while.
    const watched = async (what, promise, limit = 6000) => {
      const from = Date.now();
      let timer = null, late = false;
      const answer = await Promise.race([
        promise.then(v => 'said ' + JSON.stringify(v), e => 'failed: ' + String(e.message || e).split('\n')[0]),
        new Promise(done => { timer = setTimeout(() => { late = true; done('NOTHING'); }, limit); }),
      ]);
      clearTimeout(timer);
      if (late || Date.now() - from > 700) say(`${what}: ${answer} after ${Date.now() - from} ms`);
      return answer;
    };
    const key = newKey(), host = await mirror();
    const shell = lists({ SIGNERS: [key.line], MIRRORS: [server.origin + '/exercises/', host.at], STORES: [] });
    const A = server.build('A', 1000, { shell });
    await server.serve(A);
    await page.goto(server.v2);
    await started(page);
    await settled(page);
    await host.serve(A);
    const late = A.release.files[served(A, 'app/late.mjs')].sha256, pictures = Object.values(A.release.figures.files).slice(0, 12).map(f => f.sha256);
    await page.evaluate(async shas => {
      const store = await caches.open('exv2-store');
      for (const sha of shas) await store.delete(new URL('_store/' + sha, location.href).href);
    }, [late, ...pictures]);
    await server.ctl('/__mute?on=1&but=' + but);
    const two = await context.newPage();
    say('the second page is asked for');
    await watched('going there', two.goto(server.v2).then(() => 'there'), 30000);
    await watched('its start', started(two).then(() => 'started'), 30000);
    await watched('update and figures', until(two, () => !!(globalThis.__exv2.update && globalThis.__exv2.figuresStored), undefined, 40000).then(() => 'both'), 45000);
    say('MARK the questions begin');
    await watched('the mark', two.evaluate(() => 'MARK the questions begin'));
    let bad = 0;
    for (let round = 0; round < 4 && bad < 3; round++) for (const [i, sha] of [late, ...pictures].entries()) {
      const answer = await watched(`round ${round}, question ${i}`, hasFile(two, sha));
      if (answer === 'said true') continue;
      bad++;
      say(`round ${round}, question ${i} is LOST: ${answer}`);
      for (const [who, at] of [['two', two], ['one', page]]) {
        say(`${who}: a number: ${await watched('a number', at.evaluate(() => 1), 3000)}`);
        say(`${who}: a timer: ${await watched('a timer', at.evaluate(() => new Promise(done => setTimeout(() => done(3), 5))), 3000)}`);
        say(`${who}: the caches: ${await watched('the caches', at.evaluate(() => caches.keys()), 3000)}`);
        say(`${who}: the store: ${await watched('the store', at.evaluate(() => caches.open('exv2-store').then(c => c.keys()).then(k => k.length)), 3000)}`);
      }
      say(`the same question again: ${await watched('again', hasFile(two, sha))}`);
      if (bad >= 3) break;
    }
    say(`MARK the end, ${bad} questions lost`);
    clearInterval(heart);
    await server.ctl('/__mute?on=0');
  });
}
