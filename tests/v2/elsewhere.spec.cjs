// A newer build from somewhere else (shell/elsewhere.js): the app's own
// address has gone, and an app that is installed finds the next build on
// another host, takes it if the owner has signed it, and takes nothing else.
//
// The builds are real releases of the stand-in app, made with a copy of shell/
// that has keys and addresses in its lists. The other hosts are servers of
// their own on other ports, which to a browser is another site.

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { test: base, expect, REPO, startServer, until, started, failed, settled, shellOf, storeOf, hasFile, checkForUpdate, closePanel, copiedReport,
  panelText, served, fetched, sha256 } = require('./support.cjs');
const { newKey, signature, shellWith } = require('../signing.cjs');

const test = base.extend({
  // Another host with the site on it: `await mirror()`.
  mirror: async ({}, use) => {
    const running = [];
    await use(async () => {
      const { origin, stop } = await startServer(0);
      running.push(stop);
      const ctl = p => fetch(origin + p).then(r => r.text());
      return {
        origin, at: origin + '/exercises/', ctl,
        serve: build => ctl('/__v2?to=' + encodeURIComponent(build.dir)),
        // What it was asked for since the last call, without the folder.
        asked: async () => JSON.parse(await ctl('/__log')).map(r => r.path.replace('/exercises/', '')),
      };
    });
    for (const stop of running) stop();
  },
  // A host that keeps files under their SHA-256, as a Blossom server does: `await store(build)`.
  store: async ({}, use) => {
    const running = [];
    await use(async build => {
      const files = new Map(), asked = [], open = new Set();
      const add = (name, file) => { const bytes = fs.readFileSync(file); files.set(sha256(bytes), { name, bytes }); };
      for (const name of Object.keys(build.release.files)) add(name, path.join(build.dir, name));
      for (const group of ['gen', 'thumb']) {
        for (const name of fs.readdirSync(path.join(REPO, 'img', group))) add(`${group}/${name}`, path.join(REPO, 'img', group, name));
      }
      const server = http.createServer((req, res) => {
        const file = files.get(req.url.slice(1));
        asked.push(file ? file.name : req.url);
        open.add(res);
        res.once('close', () => open.delete(res));
        res.setHeader('access-control-allow-origin', '*');
        res.statusCode = file ? 200 : 404;
        // One that is there without its bytes never ends, or never begins.
        if (file && file.silent) return;
        if (file && !file.bytes) { const more = () => { if (!res.destroyed) res.write(Buffer.alloc(65536), () => setTimeout(more, 5)); }; more(); return; }
        res.end(file ? file.bytes : 'not here');
      });
      await new Promise(done => { server.listen(0, '127.0.0.1', done); });
      running.push(server);
      return { at: `http://localhost:${server.address().port}/`, asked, files, open };
    });
    for (const server of running) { server.close(); server.closeAllConnections(); }
  },
  // A copy of shell/ with these lists in it: `lists({ SIGNERS, MIRRORS, STORES })`. A host that says
  // nothing is given up sooner in it, so that a test need not wait as long as a device does.
  lists: async ({ tmp }, use) => use(given => shellWith(given, path.join(tmp, 'shell-' + sha256(JSON.stringify(given)).slice(0, 12)), 4000)),
});

const sign = (build, ...keys) => {
  const list = fs.readFileSync(path.join(build.dir, 'release.json'));
  fs.writeFileSync(path.join(build.dir, 'release.json.sig'), keys.map(key => signature(list, key)).join(''));
  return build;
};
// A window that runs build A, with everything stored and the first look for a newer one over.
async function running(page, server, A) {
  await server.serve(A);
  await page.goto(server.v2);
  await started(page);
  await settled(page);
}
// The next launch, in a window of its own, with the app's own address gone. What is waited for is the
// app, and not the word of the browser that the page has loaded: where that address takes a request
// and never answers, WebKit holds that word back for as long as the manifest does not come.
async function next(context, server) {
  const page = await context.newPage();
  await page.goto(server.v2, { waitUntil: 'commit' });
  await started(page);
  return page;
}
const update = page => page.evaluate(() => globalThis.__exv2.update);
// WebKit writes to the console what it did not hand to a page, as an error of the page's script
// (WebCore, ThreadableLoader.cpp, logError). It is the same thing that the page was told. The test
// runner takes what stands before the first colon for the error's name, and a slash gets lost by it.
const own = (seen, ...hosts) => seen.errors.filter(text => !hosts.some(host => text.startsWith('Fetch API cannot load ' + host.origin.replace('://', ': /') + '/')));

test('the app\'s own address is gone: the next build comes from another one, and starts with no network at all', async ({ context, page, server, mirror, lists, seen }) => {
  const key = newKey(), silent = await mirror(), good = await mirror();
  const shell = lists({ SIGNERS: [key.line], MIRRORS: [silent.at, good.at], STORES: [] });
  const A = server.build('A', 1000, { shell }), B = sign(server.build('B', 2000, { shell }), key);
  await good.serve(B);
  await running(page, server, A);
  expect.soft([await silent.asked(), await good.asked()], 'while the app\'s own address answers, nobody else is asked').toEqual([[], []]);
  expect.soft(seen.foreign, 'by the browser\'s own account as well').toEqual([]);

  await server.ctl('/__dead?on=1');
  await silent.ctl('/__dead?on=1');
  await checkForUpdate(page);
  expect.soft(await update(page), 'the look ends with a newer build').toMatchObject({ result: 'waiting', error: null, from: good.at });
  expect.soft((await update(page)).elsewhere, 'and says who had it').toEqual([{ at: silent.at, said: expect.stringMatching(/./) }, { at: good.at, said: 'a newer build' }]);
  expect.soft(await storeOf(page), 'it is downloaded and left waiting').toMatchObject({ active: A.release.id, next: B.release.id });
  const files = ['app/app.mjs', 'app/label.mjs', 'app/late.mjs', 'app/tiny.wasm'].map(name => 'v2/' + served(B, name));
  expect.soft((await good.asked()).sort(), 'the host was asked for the build, for its signature, and for what is new in it').toEqual(['v2/release.json', 'v2/release.json.sig', ...files].sort());
  expect.soft((await silent.asked()).sort(), 'and one that has no build for no file of it').toEqual(['v2/release.json', 'v2/release.json.sig']);
  expect.soft(await panelText(page), 'the Diagnostics screen says where it is from').toContain(`${B.release.version} · ${B.release.id} is downloaded from ${new URL(good.at).host}`);
  expect.soft((await copiedReport(page)).update, 'and so does the report').toMatchObject({ result: 'waiting', from: good.at });
  await closePanel(page);
  expect.soft((await shellOf(page)).text, 'the running page is still the old build').toBe('stand-in A · release ' + A.release.id);

  // Every host is gone now.
  await good.ctl('/__dead?on=1');
  const two = await next(context, server);
  expect.soft((await shellOf(two)).text, 'the next launch starts it').toBe('stand-in B · release ' + B.release.id);
  await settled(two);
  expect.soft(await storeOf(two), 'with the old one remembered').toMatchObject({ active: B.release.id, next: null, previous: A.release.id });
  expect.soft((await update(two)).result, 'its own look finds nobody').toBe('unreachable');
  expect.soft(own(seen, silent, good)).toEqual([]);
});

test('what the owner has not signed is not taken, and neither is what is not newer', async ({ context, page, server, mirror, lists, seen }) => {
  const key = newKey(), thief = newKey('somebody else'), host = await mirror();
  const shell = lists({ SIGNERS: [key.line], MIRRORS: [host.at], STORES: [] });
  const A = server.build('A', 1500, { shell }), B = server.build('B', 2000, { shell }), older = server.build('C', 1000, { shell });
  await running(page, server, A);
  await server.ctl('/__dead?on=1');
  await host.serve(B);

  const list = path.join(B.dir, 'release.json'), its = list + '.sig', right = fs.readFileSync(list), text = right.toString();
  const forged = (as, sealed = signature(Buffer.from(as), key)) => { fs.writeFileSync(list, as); fs.writeFileSync(its, sealed); };
  const nobody = 'no key that this build knows has signed it';
  const cases = {
    'with no signature': [() => fs.rmSync(its, { force: true }), 'release.json.sig: HTTP 404'],
    'with a text in its place': [() => forged(text, 'signed, the owner'), nobody],
    'signed with another key': [() => forged(text, signature(right, thief)), nobody],
    'with its signature cut short': [() => forged(text, signature(right, key).replace(/\n.{70}\n/, '\n')), nobody],
    'changed after it was signed': [() => forged(text.replace('"seq": 2000', '"seq": 9000'), signature(right, key)), 'its signature is not right'],
    'signed for something else': [() => forged(text, signature(right, key, { purpose: 'file' })), nobody],
    'of another app, although signed': [() => forged(text.replace('"name": "exercises-v2"', '"name": "another-app"')), 'it is not a build that this one can follow'],
    'in a form that is not known, although signed': [() => forged(text.replace('"format": 1', '"format": 2')), 'it is not a build that this one can follow'],
    'that is the running one, although signed': [() => forged(fs.readFileSync(path.join(A.dir, 'release.json'), 'utf8')), 'nothing newer'],
    'that is older, although signed': [() => forged(fs.readFileSync(path.join(older.dir, 'release.json'), 'utf8')), 'nothing newer'],
    'on a host that hands out a page for everything': [() => forged('<h1>Blocked</h1>', '<h1>Blocked</h1>'), nobody],
    'that never ends': [() => forged(' '.repeat(4_000_001) + text), 'release.json is longer than it can be'],
    'with a signature that never ends': [() => forged(text, signature(right, key) + ' '.repeat(100_001)), 'release.json.sig is longer than it can be'],
  };
  for (const [what, [make, said]] of Object.entries(cases)) {
    make();
    await host.asked();
    await checkForUpdate(page);
    const u = await update(page);
    expect.soft(u.result, `a build ${what}: the app is where it was`).toBe('unreachable');
    expect.soft(u.elsewhere, `a build ${what}: and says why`).toEqual([{ at: host.at, said }]);
    expect.soft((await host.asked()).sort(), `a build ${what}: nothing else was fetched`).toEqual(['v2/release.json', 'v2/release.json.sig']);
  }
  expect.soft(await panelText(page), 'the Diagnostics screen says it in words').toContain('Asked at ' + new URL(host.at).host);
  expect.soft(await storeOf(page), 'nothing was noted').toMatchObject({ active: A.release.id, next: null });
  expect.soft(await hasFile(page, B.release.files[served(B, 'app/label.mjs')].sha256), 'or stored').toBe(false);

  // The same host, the same build, signed as it should be.
  forged(text);
  await checkForUpdate(page);
  expect.soft((await update(page)).result, 'signed by the owner, it is taken').toBe('waiting');
  const two = await next(context, server);
  expect.soft((await shellOf(two)).text).toBe('stand-in B · release ' + B.release.id);
  expect.soft(own(seen, host)).toEqual([]);
});

test('a file that one host has lost or changed comes from another, and one that nobody has stops the update', async ({ context, page, server, mirror, store, lists, seen }) => {
  const key = newKey(), first = await mirror(), second = await mirror();
  // The second host has no list. It has files, and so has the third, under their hashes.
  const plain = server.build('B', 2000), third = await store(plain);
  const shell = lists({ SIGNERS: [key.line], MIRRORS: [first.at, second.at], STORES: [third.at] });
  const A = server.build('A', 1000, { shell }), B = sign(server.build('B', 2000, { shell }), key);
  const name = file => served(B, file), kept = path.join(B.dir, 'elsewhere-only');
  fs.mkdirSync(path.join(kept, 'app'), { recursive: true });
  fs.copyFileSync(path.join(B.dir, name('app/app.mjs')), path.join(kept, name('app/app.mjs')));
  await running(page, server, A);
  await server.ctl('/__dead?on=1');
  await first.serve(B);
  await second.serve({ dir: kept });

  // Changed at the first host, and not at the others: one byte of label.mjs. Refused by it: app.mjs.
  await first.ctl('/__tamper?path=' + name('app/label.mjs'));
  await first.ctl('/__refuse?path=' + name('app/app.mjs'));
  third.files.delete(sha256(fs.readFileSync(path.join(B.dir, name('app/label.mjs')))));
  await checkForUpdate(page);
  expect.soft(await update(page), 'nobody has label.mjs as the list has it').toMatchObject({ result: 'failed', error: expect.stringMatching(/./) });
  expect.soft(await storeOf(page), 'so nothing is noted, and the running build is as it was').toMatchObject({ active: A.release.id, next: null });
  expect.soft(await hasFile(page, B.release.files[name('app/app.mjs')].sha256), 'what came from the others is kept for the next try').toBe(true);

  await first.ctl('/__refuse?path=' + name('app/late.mjs'));
  const label = fs.readFileSync(path.join(B.dir, name('app/label.mjs')));
  third.files.set(sha256(label), { name: 'app/label.mjs' });
  await checkForUpdate(page);
  expect.soft(await update(page), 'a file without end is given up where it should have ended').toMatchObject({ result: 'failed', error: name('app/label.mjs') + ' is longer than it can be' });
  await expect.poll(() => third.open.size, 'and the app has hung up').toBe(0);
  third.files.set(sha256(label), { name: 'app/label.mjs', silent: true });
  await checkForUpdate(page);
  expect.soft(await update(page), 'and one that does not come after a while').toMatchObject({ result: 'failed', error: name('app/label.mjs') + ': no answer for 4 seconds' });
  third.files.set(sha256(label), { name: 'app/label.mjs', bytes: label });
  third.asked.length = 0;
  await second.asked();
  await checkForUpdate(page);
  expect.soft((await update(page)).result, 'one that has it is enough').toBe('waiting');
  expect.soft(third.asked, 'the server that knows files by their hashes was asked for it by its hash').toContain('app/label.mjs');
  expect.soft(await second.asked(), 'the second host was asked before it').toContain('v2/' + name('app/label.mjs'));
  const two = await next(context, server);
  expect.soft((await shellOf(two)).text).toBe('stand-in B · release ' + B.release.id);
  expect.soft(own(seen, first, second, { origin: third.at.slice(0, -1) })).toEqual([]);
});

test('the app\'s own address has nothing newer: the others are asked when somebody looks, and not before', async ({ page, server, mirror, lists }) => {
  const key = newKey(), host = await mirror();
  const shell = lists({ SIGNERS: [key.line], MIRRORS: [host.at], STORES: [] });
  const A = server.build('A', 1000, { shell }), B = sign(server.build('B', 2000, { shell }), key), C = server.build('C', 3000, { shell });
  await host.serve(B);
  await running(page, server, A);
  expect.soft(await host.asked(), 'at the start nobody else is asked').toEqual([]);

  // Somebody looks while the app's own address has something newer: that is taken from there, and it needs no signature.
  // It does not hand out one of the files. That one comes from somebody else, who is not asked for a build.
  const late = served(C, 'app/late.mjs'), kept = path.join(C.dir, 'elsewhere-only');
  fs.mkdirSync(path.join(kept, 'app'), { recursive: true });
  fs.copyFileSync(path.join(C.dir, late), path.join(kept, late));
  await host.serve({ dir: kept });
  await server.serve(C);
  await server.ctl('/__refuse?path=' + late);
  await server.requests();
  await checkForUpdate(page);
  expect.soft(await update(page)).toMatchObject({ result: 'waiting' });
  expect.soft((await update(page)).from, 'from the app\'s own address').toBeUndefined();
  expect.soft((await update(page)).elsewhere).toBeUndefined();
  const asked = await host.asked();
  expect.soft(asked, 'the one it did not hand out came from somebody else').toContain('v2/' + late);
  expect.soft(asked.filter(name => name.includes('release.json')), 'who was not asked for a build').toEqual([]);
  expect.soft(fetched(await server.requests(), C)).toContain('app/label.mjs');
  await server.ctl('/__refuse?path=');
  await host.serve(B);

  // A page that runs a build with nothing newer at its own address.
  await page.evaluate(async () => { for (const name of await caches.keys()) if (name.startsWith('exv2-')) await caches.delete(name); });
  await running(page, server, A);
  expect.soft((await shellOf(page)).text).toBe('stand-in A · release ' + A.release.id);
  await host.asked();
  await checkForUpdate(page);
  expect.soft(await update(page), 'somebody looks, the app\'s own address has nothing newer, and another has').toMatchObject({ result: 'waiting', from: host.at });
  expect.soft((await storeOf(page)).next).toBe(B.release.id);
});

test('somebody looks while the app is looking by itself: it is one look, and it asks everywhere', async ({ context, page, server, mirror, lists }) => {
  const key = newKey(), host = await mirror();
  const shell = lists({ SIGNERS: [key.line], MIRRORS: [host.at], STORES: [] });
  const A = server.build('A', 1000, { shell }), B = sign(server.build('B', 2000, { shell }), key);
  await running(page, server, A);
  await host.serve(B);
  await server.ctl('/__slow?ms=3000&path=release.json');
  await server.requests();
  const two = await next(context, server);
  let asked = [];
  await until(two, () => !globalThis.__exv2.update);
  for (const end = Date.now() + 20000; !asked.length && Date.now() < end;) asked.push(...(await server.requests()).filter(r => r.path.endsWith('/release.json')));
  expect(asked.length, 'the app has begun to look by itself').toBe(1);
  expect.soft(await two.evaluate(() => globalThis.__exv2.newer()), 'and then somebody taps').toBe('waiting');
  expect.soft(await update(two)).toMatchObject({ result: 'waiting', from: host.at });
  expect.soft((await server.requests()).filter(r => r.path.endsWith('/release.json')), 'the app\'s own address was asked once').toEqual([]);
});

test('a build that does not start asks everywhere for a newer one', async ({ page, server, mirror, lists }) => {
  const key = newKey(), host = await mirror();
  const shell = lists({ SIGNERS: [key.line], MIRRORS: [host.at], STORES: [] });
  const B = sign(server.build('B', 2000, { shell }), key);
  await host.serve(B);
  await server.serve(server.build('broken', 1000, { shell }));
  await page.goto(server.v2);
  await failed(page);
  await until(page, () => /A newer build has been downloaded/.test(document.getElementById('detail').textContent));
  await page.click('#retry');
  await started(page);
  expect((await shellOf(page)).text).toBe('stand-in B · release ' + B.release.id);
});

test('an address that answers with something else, or not at all, is as good as gone', async ({ page, server, mirror, lists, tmp, seen }) => {
  const key = newKey(), silent = await mirror(), host = await mirror();
  const shell = lists({ SIGNERS: [key.line], MIRRORS: [silent.at, host.at], STORES: [] });
  const A = server.build('A', 1000, { shell }), B = sign(server.build('B', 2000, { shell }), key), C = sign(server.build('C', 3000, { shell }), key),
    D = sign(server.build('D', 4000, { shell }), key), E = sign(server.build('E', 5000, { shell }), key);
  await running(page, server, A);
  const look = async () => { await checkForUpdate(page); return update(page); };
  await silent.ctl('/__mute?on=1');

  // Taken down: the host says for everything that it is not there.
  await server.serve({ dir: server.nothing });
  await host.serve(B);
  expect.soft(await look(), 'an address with nothing there').toMatchObject({ result: 'waiting', from: host.at, elsewhere: [{ said: 'no answer yet' }, { said: 'a newer build' }] });

  // A page in place of the list, as a network shows that wants somebody to sign in.
  const blocked = path.join(tmp, 'blocked');
  fs.mkdirSync(blocked, { recursive: true });
  fs.writeFileSync(path.join(blocked, 'release.json'), '<h1>Please sign in</h1>');
  await server.serve({ dir: blocked });
  await host.serve(C);
  expect.soft(await look(), 'an address with a page of somebody else\'s').toMatchObject({ result: 'waiting', from: host.at });
  expect.soft((await storeOf(page)).next).toBe(C.release.id);

  // Silence, first of the app's own address and then half way through a file.
  await server.ctl('/__mute?on=1');
  await host.serve(D);
  expect.soft(await look(), 'an address that never answers').toMatchObject({ result: 'waiting', from: host.at });
  expect.soft((await storeOf(page)).next).toBe(D.release.id);

  await host.serve(E);
  await silent.ctl('/__mute?on=0');
  await silent.serve(E);
  await silent.ctl('/__closed?on=1');
  expect.soft(await look(), 'a host that lets no other site read what it has').toMatchObject({ result: 'waiting', from: host.at });
  expect.soft((await storeOf(page)).next).toBe(E.release.id);

  // One is waiting, and a host that is behind has the build before it.
  await host.serve(D);
  expect.soft(await look(), 'never back behind the build that is waiting').toMatchObject({ result: 'unreachable', elsewhere: [{ said: expect.stringMatching(/./) }, { said: 'nothing newer' }] });
  expect.soft((await storeOf(page)).next).toBe(E.release.id);

  // Nobody says anything at all.
  await silent.ctl('/__mute?on=1');
  await host.ctl('/__mute?on=1');
  const nothing = 'release.json: no answer for 4 seconds';
  expect.soft(await look(), 'and the look ends all the same').toMatchObject({ result: 'unreachable', error: nothing, elsewhere: [{ said: nothing }, { said: nothing }] });
  expect.soft(own(seen, silent, host)).toEqual([]);
});

test('a host that falls silent in the middle of a file is left for another, and one that is only slow is not', async ({ context, page, server, mirror, lists, seen }) => {
  const key = newKey(), first = await mirror(), second = await mirror();
  const shell = lists({ SIGNERS: [key.line], MIRRORS: [first.at, second.at], STORES: [] });
  const A = server.build('A', 1000, { shell }), B = sign(server.build('B', 2000, { shell }), key), C = sign(server.build('C', 3000, { shell }), key);
  await running(page, server, A);
  await server.ctl('/__dead?on=1');
  await first.serve(C);
  // Longer than the app has patience, and something of it arrives all the time.
  await first.ctl('/__slow?ms=6000&path=' + served(C, 'app/label.mjs'));
  await second.serve(B);
  await second.ctl('/__mute?on=1');
  await checkForUpdate(page);
  expect.soft(await update(page), 'a slow host').toMatchObject({ result: 'waiting', from: first.at });
  expect.soft((await second.asked()).filter(name => name.includes('label')), 'is not given up').toEqual([]);

  // Twenty pieces in ten minutes: after the first of them, nothing for half a minute.
  const D = sign(server.build('D', 4000, { shell }), key), kept = path.join(D.dir, 'elsewhere-only'), label = served(D, 'app/label.mjs');
  fs.mkdirSync(path.join(kept, 'app'), { recursive: true });
  fs.copyFileSync(path.join(D.dir, label), path.join(kept, label));
  await first.serve(D);
  await first.ctl('/__slow?ms=600000&path=' + label);
  await second.ctl('/__mute?on=0');
  await second.serve({ dir: kept });
  await second.asked();
  await checkForUpdate(page);
  expect.soft(await update(page), 'a silent one').toMatchObject({ result: 'waiting', from: first.at });
  expect.soft((await second.asked()).filter(name => name.includes('label')), 'is: the file came from the other').toEqual(['v2/' + label]);
  const two = await next(context, server);
  expect.soft((await shellOf(two)).text).toBe('stand-in D · release ' + D.release.id);
  expect.soft(own(seen, first, second)).toEqual([]);
});

test('a key is changed by a build that the old one has signed', async ({ context, page, server, mirror, lists }) => {
  const before = newKey('before'), after = newKey('after'), host = await mirror();
  const old = lists({ SIGNERS: [before.line], MIRRORS: [host.at], STORES: [] });
  const both = lists({ SIGNERS: [before.line, after.line], MIRRORS: [host.at], STORES: [] });
  const only = lists({ SIGNERS: [after.line], MIRRORS: [host.at], STORES: [] });
  const A = server.build('A', 1000, { shell: old }), B = server.build('B', 2000, { shell: both }), C = server.build('C', 3000, { shell: only }), D = server.build('D', 4000, { shell: only });
  await running(page, server, A);
  await server.ctl('/__dead?on=1');

  await host.serve(sign(B, after));
  await checkForUpdate(page);
  expect.soft((await update(page)).elsewhere, 'a key that only the new build knows is no word for it').toEqual([{ at: host.at, said: 'no key that this build knows has signed it' }]);
  await host.serve(sign(B, after, before));
  await checkForUpdate(page);
  expect.soft((await update(page)).result, 'one of two signatures is enough').toBe('waiting');

  const two = await next(context, server);
  await settled(two);
  await host.serve(sign(C, after));
  await checkForUpdate(two);
  expect.soft((await update(two)).result, 'from then on the new key is good').toBe('waiting');

  const three = await next(context, server);
  expect.soft((await shellOf(three)).text).toBe('stand-in C · release ' + C.release.id);
  await settled(three);
  await host.serve(sign(D, before));
  await checkForUpdate(three);
  expect.soft((await update(three)).elsewhere, 'and the old one no longer').toEqual([{ at: host.at, said: 'no key that this build knows has signed it' }]);
});

test('files of the running build that are missing come from another address too, and need no signature', async ({ context, page, server, mirror, lists }) => {
  const key = newKey(), host = await mirror();
  // The app's own address is among the others: this same build also runs at each of them.
  const shell = lists({ SIGNERS: [key.line], MIRRORS: [server.origin + '/exercises/', host.at], STORES: [] });
  const A = server.build('A', 1000, { shell });
  await running(page, server, A);
  await host.serve(A);
  const late = A.release.files[served(A, 'app/late.mjs')].sha256, pictures = Object.entries(A.release.figures.files).slice(0, 12);
  await page.evaluate(async shas => {
    const store = await caches.open('exv2-store');
    for (const sha of shas) await store.delete(new URL('_store/' + sha, location.href).href);
  }, [late, ...pictures.map(([, { sha256: sha }]) => sha)]);
  await server.ctl('/__mute?on=1');
  await server.requests();
  await host.asked();
  const two = await next(context, server);
  await until(two, () => !!(globalThis.__exv2.update && globalThis.__exv2.figuresStored), undefined, 60000);
  expect.soft(await hasFile(two, late), 'a file the build starts from').toBe(true);
  for (const [name, { sha256: sha }] of pictures) expect.soft(await hasFile(two, sha), name).toBe(true);
  expect.soft((await host.asked()).filter(name => !/release\.json/.test(name)).sort(), 'came from the other host')
    .toEqual(['v2/' + served(A, 'app/late.mjs'), ...pictures.map(([name, { sha256: sha }]) => `img/gen/${name}?sha=${sha.slice(0, 16)}`)].sort());
  const asked = (await server.requests()).filter(r => /\/img\/gen\//.test(r.path)).length;
  expect.soft(asked, 'and once the app\'s own address had said nothing to the first few, it was asked for no more').toBeLessThanOrEqual(3);
  expect.soft((await update(two)).elsewhere, 'the app\'s own address is not asked again as if it were another').toEqual([{ at: host.at, said: expect.stringMatching(/signed|404/) }]);
  await server.ctl('/__mute?on=0');
});

test('the page may ask the addresses that are listed and no others', async ({ page, server, mirror, lists }) => {
  const key = newKey(), listed = await mirror(), other = await mirror();
  const shell = lists({ SIGNERS: [key.line], MIRRORS: [listed.at], STORES: ['http://localhost:1/files/'] });
  await running(page, server, server.build('A', 1000, { shell }));
  expect(await page.evaluate(() => document.querySelector('meta[http-equiv="Content-Security-Policy"]').content))
    .toContain(`connect-src 'self' ${listed.at} http://localhost:1/files/; `);
  const ask = address => page.evaluate(address => fetch(address).then(r => r.status, () => 'refused'), address);
  expect.soft(await ask(listed.at + 'v2/release.json')).toBe(200);
  expect.soft(await ask(other.at + 'v2/release.json')).toBe('refused');
  expect.soft(await ask(listed.origin + '/elsewhere/'), 'another folder of a host that is listed').toBe('refused');
  expect.soft(await other.asked(), 'and nothing reached it').toEqual([]);
});

test('today\'s build lists nobody, and asks nobody', async ({ page, server, seen }) => {
  await running(page, server, server.build('A', 1000));
  await server.ctl('/__dead?on=1');
  await checkForUpdate(page);
  expect.soft(await update(page)).toMatchObject({ result: 'unreachable' });
  expect.soft((await update(page)).elsewhere).toBeUndefined();
  expect.soft(await page.evaluate(() => document.querySelector('meta[http-equiv="Content-Security-Policy"]').content)).toContain("connect-src 'self';");
  expect.soft(seen.foreign).toEqual([]);
});
