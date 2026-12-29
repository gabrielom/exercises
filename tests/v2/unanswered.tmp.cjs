// An experiment, and gone again after it. In one run of "files of the running
// build that are missing come from another address too" WebKit's test browser
// left one of thirteen questions to the store unanswered until the test's two
// minutes were over. This asks many, with a limit in the page and one out here.

const path = require('node:path');
const { test: base, startServer, until, started, settled, served, sha256, sleep } = require('./support.cjs');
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

// Many questions inside one step of the page. "fresh" opens the cache for each, as the test's helper does, and "kept" holds one handle.
const inside = (page, how, count, pressure) => page.evaluate(async ([how, count, pressure]) => {
  const name = 'exv2-store';
  const urls = (await (await caches.open(name)).keys()).map(r => r.url);
  const limit = (p, ms) => Promise.race([p, new Promise(d => setTimeout(() => d('silent'), ms))]);
  const kept = await caches.open(name), said = { asked: 0, silent: 0, wrong: 0, notes: [] }, t0 = performance.now();
  for (let i = 0; i < count; i++) {
    const url = urls[i % urls.length];
    const question = how === 'kept' ? kept.match(url) : (async () => await (await caches.open(name)).match(url))();
    if (pressure) { let junk = []; for (let k = 0; k < 200; k++) junk.push(new Array(500).fill(k)); junk = null; }
    const answer = await limit(question.then(hit => !!hit), 5000);
    said.asked++;
    if (answer === 'silent') {
      said.silent++;
      const again = await limit(caches.open(name).then(c => c.match(url)).then(hit => !!hit), 5000);
      said.notes.push(`question ${i} after ${Math.round(performance.now() - t0)} ms, asked again: ${again}`);
      if (said.silent > 5) break;
    } else if (answer !== true) said.wrong++;
  }
  return { ...said, ms: Math.round(performance.now() - t0) };
}, [how, count, pressure]);

// As the test's helper asks it, each in a step of its own, with a word of how far it got.
const step = (page, sha) => Promise.race([
  page.evaluate(async sha => {
    const trace = globalThis.__trace = ['begun'], t0 = performance.now(), note = w => trace.push(w + ' ' + Math.round(performance.now() - t0));
    return Promise.race([
      (async () => {
        const store = await (note('opening'), caches.open('exv2-store'));
        const hit = await store.match((note('asking'), new URL('_store/' + sha, location.href).href));
        note('answered');
        return hit ? 'yes' : 'no';
      })(),
      new Promise(done => setTimeout(() => done('silent: ' + trace.join(', ')), 5000)),
    ]);
  }, sha),
  sleep(8000).then(() => 'the page did not answer the test runner'),
]);

// What a page still answers: each asked by itself, with a limit out here.
const probe = async page => {
  const ask = async (name, what) => {
    const t0 = Date.now();
    const said = await Promise.race([page.evaluate(what).then(v => 'said ' + JSON.stringify(v), e => 'failed ' + String(e).slice(0, 80)), sleep(4000).then(() => 'NOTHING')]);
    return `${name}: ${said} after ${Date.now() - t0} ms`;
  };
  const out = [];
  out.push(await ask('a number', () => 1));
  out.push(await ask('a promise', () => Promise.resolve(2)));
  out.push(await ask('a timer', () => new Promise(done => setTimeout(() => done(3), 5))));
  out.push(await ask('a frame', () => new Promise(done => requestAnimationFrame(() => done(4)))));
  out.push(await ask('the trace', () => globalThis.__trace));
  out.push(await ask('names of caches', () => caches.keys()));
  out.push(await ask('opening the other cache', () => caches.open('exv2-meta').then(c => c.keys()).then(k => k.length)));
  out.push(await ask('opening the store', () => caches.open('exv2-store').then(() => 'open')));
  out.push(await ask('what is in the store', () => caches.open('exv2-store').then(c => c.keys()).then(k => k.length)));
  out.push(await ask('the server', () => fetch('/__recent').then(r => r.status)));
  return out.join('\n      ');
};

test.skip('a page with a store, asked many times', async ({ page, server }) => {
  const A = server.build('A', 1000);
  await server.serve(A);
  await page.goto(server.v2);
  await started(page);
  await settled(page);
  for (const [how, count, pressure] of [['fresh', 3000, false], ['kept', 3000, false], ['fresh', 1500, true], ['kept', 1500, true]]) {
    console.log(`INSIDE ${how}${pressure ? ' with memory in use' : ''}: ${JSON.stringify(await inside(page, how, count, pressure))}`);
  }
  const shas = Object.values(A.release.figures.files).map(f => f.sha256), said = {};
  const t0 = Date.now();
  for (let i = 0; i < 1500 && Date.now() - t0 < 60000; i++) { const a = await step(page, shas[i % shas.length]); said[a] = (said[a] || 0) + 1; }
  console.log(`STEPS on a page at rest: ${JSON.stringify(said)} in ${Date.now() - t0} ms`);
});

for (const muted of [true]) {
  test(`the test's own steps, with the app's address ${muted ? 'silent' : 'there'}`, async ({ context, page, server, mirror, lists }) => {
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
    if (muted) await server.ctl('/__mute?on=1');
    const two = await context.newPage();
    await two.goto(server.v2);
    await started(two);
    await until(two, () => !!(globalThis.__exv2.update && globalThis.__exv2.figuresStored), undefined, 60000);
    const said = {}, t0 = Date.now();
    let bad = 0;
    for (let round = 0; round < 8 && bad < 6; round++) for (const [i, sha] of [late, ...pictures].entries()) {
      const t1 = Date.now(), a = await step(two, sha);
      said[a] = (said[a] || 0) + 1;
      if (a === 'yes' && Date.now() - t1 < 1000) continue;
      if (++bad > 6) break;
      console.log(`LOST ${Date.now() - t0} ms, round ${round}, question ${i}: ${a} after ${Date.now() - t1} ms\n    asked again: ${await step(two, sha)}\n    the page:\n      ${await probe(two)}\n    the other page:\n      ${await probe(page)}`);
    }
    console.log(`STEPS ${muted ? 'silent' : 'there'}: ${JSON.stringify(said)}`);
    console.log(`INSIDE ${muted ? 'silent' : 'there'}: ${JSON.stringify(await inside(two, 'fresh', 400, false))}`);
    await server.ctl('/__mute?on=0');
  });
}
