// What the app runs in, as its own Settings ask it (BrowserHost in platform/):
// which build this is, whether there is a newer one, and the ways out of the
// app. The answers are the shell's (shell/boot.js), so most of this runs in a
// real release whose app is the platform module's probe.

const fs = require('node:fs');
const path = require('node:path');
const { test, expect, REPO, until, settled, served, openPanel, closePanel } = require('./support.cjs');
const { SKIP, open, run, atOnce, toldSoon, probeApp, loaded } = require('./probe.cjs');

test.skip(...SKIP);

const ALL = ['version', 'build', 'looked', 'lookedAt', 'coming', 'ready', 'first'];
const host = async page => Object.fromEntries(await Promise.all(ALL.map(async what => [what, await run(page, 'host.' + what)])));
const look = async page => { await run(page, 'host.look'); return toldSoon(page); };
const stored = page => page.evaluate(() => localStorage.getItem('exv2.launch'));

// A release of the probe on the screen, with its pictures stored and its own first look over.
async function start(page, server, build) {
  await server.serve(build);
  await page.goto(server.v2);
  await loaded(page, build.label);
  await run(page, 'shell.ready');
  await settled(page);
}

test('on a page without a shell there is no build to speak of, nobody to ask and no way out, and nothing is thrown', async ({ page, server, seen }) => {
  await open(page, server);
  const address = page.url();
  const nothing = { version: '', build: '', looked: 'none', lookedAt: 'none', coming: 'none', ready: 'none', first: 'false' };
  expect(await host(page)).toEqual(nothing);
  expect(await look(page)).toBe('the look: NO_ANSWER');
  for (const what of ['start', 'classic', 'diagnostics', 'listen']) expect(await run(page, 'host.' + what), what).toBe('');
  await run(page, 'host.first.set', 'true');
  expect(await host(page), 'a switch that nobody keeps stays off').toEqual(nothing);
  expect(await stored(page)).toBeNull();
  expect(await page.evaluate(() => '__exv2' in globalThis), 'and the app makes no shell of its own').toBe(false);
  expect(page.url()).toBe(address);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

// What each word of the shell's for what came of a look is to the app. Two of
// them say nothing of a build, so they are no last look either.
const WORDS = {
  current: 'CURRENT', older: 'CURRENT', waiting: 'READY', unreachable: 'NO_ANSWER', offline: 'NO_ANSWER', failed: 'CUT_SHORT', none: null,
};

test('every word the shell has for what came of a look is one the app knows, and a word it does not know is no answer', async ({ page, server, seen }) => {
  const shell = fs.readFileSync(path.join(REPO, 'shell', 'boot.js'), 'utf8');
  const looking = /\nasync function lookForUpdate\([^)]*\) \{[\s\S]*?\n\}\n/.exec(shell)[0];
  expect(new Set([...looking.matchAll(/\b(?:return |done\()"(\w+)"/g)].map(m => m[1])), 'the words in shell/boot.js').toEqual(new Set(Object.keys(WORDS)));

  await open(page, server);
  await page.evaluate(() => { globalThis.__exv2 = { release: { id: 'c2abc9bddfe7', version: '2.0.0 "é"' }, update: null, waiting: null, coming: null, newer: null }; });
  expect(await host(page)).toMatchObject({ version: '2.0.0 "é"', build: 'c2abc9bddfe7', looked: 'none', lookedAt: 'none' });
  for (const [word, means] of [...Object.entries(WORDS), ['a word of a later build', null], ['', null]]) {
    await page.evaluate(word => { globalThis.__exv2.newer = async () => word; globalThis.__exv2.update = { at: 1798211188337, result: word, error: null }; }, word);
    expect(await look(page), JSON.stringify(word)).toBe('the look: ' + (means || 'NO_ANSWER'));
    expect(await host(page), 'as the last look: ' + JSON.stringify(word)).toMatchObject({ looked: means || 'none', lookedAt: '1798211188337' });
  }
  // A shell that breaks where it promised a word is one that gave no answer.
  for (const broken of ['at once', 'later', 'says nothing']) {
    await page.evaluate(broken => {
      globalThis.__exv2.newer = () => {
        if (broken === 'at once') throw new Error(broken);
        return broken === 'later' ? Promise.reject(new Error(broken)) : undefined;
      };
    }, broken);
    expect(await look(page), broken).toBe('the look: NO_ANSWER');
  }
  // Builds are named by their id, and one without a name of its own is none.
  await page.evaluate(() => { Object.assign(globalThis.__exv2, { coming: { id: '0c3304914c0d' }, waiting: { id: '' } }); });
  expect(await host(page)).toMatchObject({ coming: '0c3304914c0d', ready: 'none' });
  await page.evaluate(() => { Object.assign(globalThis.__exv2, { coming: {}, waiting: { id: '0c3304914c0d' } }); });
  expect(await host(page)).toMatchObject({ coming: 'none', ready: '0c3304914c0d' });
  expect.soft(seen.errors, 'no page errors').toEqual([]);

  // Whoever is told breaks: that is an error of the page like any other, and told once.
  await page.evaluate(() => { globalThis.__exv2.newer = async () => 'current'; });
  await run(page, 'host.look', 'the app broke');
  expect(await toldSoon(page)).toBe('the look: CURRENT');
  await expect.poll(() => seen.errors.length, { message: 'the page hears of it' }).toBe(1);
  expect(await run(page, 'told'), 'and it is not told again').toBe('');
});

test('in a real release: a look finds none, nobody, half of a newer build and then all of it, which starts when the app says so', async ({ page, server, seen }) => {
  const A = server.build('A', 1000, { app: probeApp }), B = server.build('B', 2000, { app: probeApp });
  await start(page, server, A);
  const now = () => page.evaluate(() => Date.now());
  const running = { version: A.release.version, build: A.release.id, coming: 'none', ready: 'none', first: 'false' };
  const first = await host(page);
  expect(first, 'the shell looks by itself after a start').toMatchObject({ ...running, looked: 'CURRENT' });
  expect(Math.abs((await now()) - Number(first.lookedAt)), 'and says when that was').toBeLessThan(60000);

  // From here on the app hears of every change, and each time it notes what is coming and what is there.
  await run(page, 'host.listen');
  await page.evaluate(() => {
    globalThis.__seen = [];
    globalThis.__exv2.listeners.add(() => {
      const both = ['coming', 'ready'].map(what => globalThis.__probe.run('host.' + what)).join(' ');
      if (globalThis.__seen.at(-1) !== both) globalThis.__seen.push(both);
    });
  });
  const seenSince = () => page.evaluate(() => globalThis.__seen.splice(0));
  const heardAgain = async was => { await expect.poll(async () => Number(await run(page, 'host.heard'))).toBeGreaterThan(was); return Number(await run(page, 'host.heard')); };

  expect(await look(page)).toBe('the look: CURRENT');
  let heard = await heardAgain(0);
  const second = await host(page);
  expect(second).toMatchObject({ ...running, looked: 'CURRENT' });
  expect(Number(second.lookedAt), 'a look that is asked for is the last one').toBeGreaterThanOrEqual(Number(first.lookedAt));

  // With no network nobody is asked, and what was found last still stands.
  const online = on => page.evaluate(on => { Object.defineProperty(Navigator.prototype, 'onLine', { get: () => on, configurable: true }); }, on);
  await online(false);
  expect(await look(page)).toBe('the look: NO_ANSWER');
  expect(await host(page)).toEqual(second);
  await online(true);
  // A server that does not answer has been asked.
  await server.ctl('/__dead?on=1');
  expect(await look(page)).toBe('the look: NO_ANSWER');
  expect(await host(page)).toMatchObject({ ...running, looked: 'NO_ANSWER' });
  await server.ctl('/__dead?on=0');
  heard = await heardAgain(heard);
  expect(await seenSince(), 'no newer build so far').toEqual(['none none']);

  // Half of a newer build: it is on its way until it is not.
  await server.serve(B);
  await server.ctl('/__refuse?path=' + encodeURIComponent(served(B, 'app/app.mjs')));
  expect(await look(page)).toBe('the look: CUT_SHORT');
  expect(await host(page)).toMatchObject({ ...running, looked: 'CUT_SHORT' });
  expect(await seenSince()).toEqual([`${B.release.id} none`, 'none none']);
  // Nothing is there yet, so there is nothing to start: the page stays the one it is.
  await page.evaluate(() => { globalThis.__stays = true; });
  await run(page, 'host.start');
  await server.ctl('/__refuse?path=');
  expect(await look(page)).toBe('the look: READY');
  expect(await page.evaluate(() => [globalThis.__stays, globalThis.__probe.label])).toEqual([true, 'A']);
  expect(await host(page), 'the running build is the one it was').toEqual({ ...running, looked: 'READY', lookedAt: expect.stringMatching(/^\d+$/), ready: B.release.id });
  expect(await seenSince()).toEqual([`${B.release.id} none`, `none ${B.release.id}`]);
  await heardAgain(heard);
  // Asked once more, it is there already.
  expect(await look(page)).toBe('the look: READY');

  await run(page, 'host.start');
  await loaded(page, 'B');
  await run(page, 'shell.ready');
  await settled(page);
  expect(await host(page)).toMatchObject({ version: B.release.version, build: B.release.id, looked: 'CURRENT', coming: 'none', ready: 'none' });
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('in a real release: the ways out, and the switch that the Diagnostics screen has as well', async ({ page, context, server, seen }) => {
  const A = server.build('A', 1000, { app: probeApp });
  await start(page, server, A);

  expect(await page.isVisible('#panel')).toBe(false);
  await run(page, 'host.diagnostics');
  await page.waitForSelector('#copyReport');
  await closePanel(page);

  // The switch, from the app and from the Diagnostics screen. Each hears of the other.
  await run(page, 'host.listen');
  await run(page, 'host.first.set', 'true');
  expect([await run(page, 'host.first'), await stored(page)]).toEqual(['true', '1']);
  const heard = Number(await run(page, 'host.heard'));
  expect(heard, 'whoever listens hears of it').toBeGreaterThan(0);
  await openPanel(page);
  expect(await page.getAttribute('#toggleLaunch', 'aria-checked')).toBe('true');
  await page.click('#toggleLaunch');
  expect(await page.getAttribute('#toggleLaunch', 'aria-checked')).toBe('false');
  expect([await run(page, 'host.first'), await stored(page)]).toEqual(['false', null]);
  expect(Number(await run(page, 'host.heard')), 'and the app hears of that').toBeGreaterThan(heard);
  await page.click('#toggleLaunch');
  expect([await run(page, 'host.first'), await stored(page)]).toEqual(['true', '1']);
  await closePanel(page);

  // With the switch on, a start of the app opens v2, and the way to the classic app still leads there.
  await run(page, 'host.classic');
  await page.waitForSelector('nav.tabbar');
  await expect.poll(() => page.url()).toBe(server.classic);
  const again = await context.newPage();
  await again.goto(server.classic);
  await loaded(again, 'A');
  await expect.poll(() => again.url()).toBe(server.v2);
  await run(again, 'shell.ready');
  // Off again, from the app.
  await run(again, 'host.first.set', 'false');
  expect([await run(again, 'host.first'), await stored(again)]).toEqual(['false', null]);
  // While v2 is being taken off the device nothing is written any more.
  await again.evaluate(() => { globalThis.__exv2.removed = true; });
  await run(again, 'host.first.set', 'true');
  expect([await run(again, 'host.first'), await stored(again)]).toEqual(['false', null]);
  await again.evaluate(() => { globalThis.__exv2.removed = false; });
  // Storage that refuses is no error, and the switch stays what it is.
  await again.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  await run(again, 'host.first.set', 'true');
  expect(await run(again, 'host.first')).toBe('false');
  await again.close();
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('in a real release: the app\'s Settings say what the shell knows, and an update that is found waits for what is going on', async ({ page, server, seen }) => {
  const A = server.build('A', 1000, { app: probeApp }), B = server.build('B', 2000, { app: probeApp });
  await start(page, server, A);
  await run(page, 'app.start');
  const about = async () => (await run(page, 'app.about')).split('\n');
  // The time of the last look, as the app writes a time of day everywhere.
  const checked = async () => run(page, 'clock.times', String(await page.evaluate(() => globalThis.__exv2.update.at)));
  const [a, b] = [A, B].map(build => build.release.id.slice(0, 7));
  expect(await about()).toEqual([A.release.version, `Preview · build ${a} · up to date · checked ${await checked()}`, 'nothing ready', 'not looking', 'classic first']);

  const [, atFirst] = await atOnce(page, ['app.check'], ['app.about']);
  expect(atFirst.split('\n').slice(1, 4), 'it says at once that it is looking').toEqual(['Checking…', 'nothing ready', 'looking']);
  await expect.poll(() => run(page, 'app.message')).toBe('Up to date · ' + A.release.version);
  expect((await about())[3]).toBe('not looking');

  // What is changed on the Diagnostics screen shows in Settings without being asked for.
  await openPanel(page);
  await page.click('#toggleLaunch');
  await closePanel(page);
  expect((await about())[4]).toBe('v2 first');
  await openPanel(page);
  await page.click('#toggleLaunch');
  await closePanel(page);
  expect((await about())[4]).toBe('classic first');

  // The look goes on while the user has begun to train.
  await server.serve(B);
  await atOnce(page, ['app.check'], ['app.train']);
  await expect.poll(() => run(page, 'app.message')).toBe('Update ready — it starts when nothing is running');
  expect(await page.evaluate(() => globalThis.__probe.label)).toBe('A');
  await run(page, 'app.rest');
  expect((await about()).slice(1, 4)).toEqual([`Build ${b} is ready · checked ${await checked()}`, 'ready', 'not looking']);
  await run(page, 'app.check');
  await loaded(page, 'B');
  await run(page, 'shell.ready');
  await settled(page);
  await run(page, 'app.start');
  expect((await about()).slice(0, 2)).toEqual([B.release.version, `Preview · build ${b} · up to date · checked ${await checked()}`]);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});
