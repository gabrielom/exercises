// The network through the platform module (platform/, BrowserNetwork), in
// Chromium and WebKit, and the core's own sync over it.
//
// The app asks GitHub, which is not the address the page came from. So the
// tests run a server of their own on another port (`hub`). It answers what a
// browser asks beforehand (CORS) as GitHub's documentation says GitHub does:
//   https://docs.github.com/en/rest/using-the-rest-api/using-cors-and-jsonp-to-make-cross-origin-requests
// and the page's policy names that address for as long as such a test runs
// (`mayAsk`), as it will name GitHub's two. That the policy decides is a test
// of its own. The test runner's way around a policy (`bypassCSP`) is none in its
// WebKit: the page's process lets the request pass, and then the network's
// process asks the policy again (WebKit, NetworkLoadChecker.cpp, checkRequest).
//
// Nothing in here talks to GitHub.

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const zlib = require('node:zlib');
const { test: base, expect, REPO, until, settled } = require('./support.cjs');
const { SKIP, open, run, toldSoon, probeApp, loaded, mayAsk, shellThatMayAsk } = require('./probe.cjs');

const ALLOWED = 'Authorization, Content-Type, If-Match, If-Modified-Since, If-None-Match, If-Unmodified-Since, X-Requested-With';

const test = base.extend({
  // A server at another address than the page's. `answer(asked, res)` is the
  // test's to set. `asked` is every request that came, `before` every question
  // a browser asked beforehand, and `left` on a request says that the browser
  // hung up before its answer was out.
  hub: async ({}, use) => {
    const hub = { asked: [], before: [], open: true, answer: (asked, res) => { res.end('{}'); } };
    const server = http.createServer((req, res) => {
      if (hub.open) res.setHeader('access-control-allow-origin', '*');
      if (req.method === 'OPTIONS') {
        hub.before.push([req.headers['access-control-request-method'], req.headers['access-control-request-headers'] || '']);
        // GitHub lets a browser remember this for a day. Here it asks each time, so that each request shows what it asks.
        res.writeHead(204, { 'access-control-allow-headers': ALLOWED, 'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE', 'access-control-max-age': '0' });
        res.end();
        return;
      }
      const pieces = [];
      req.on('data', piece => pieces.push(piece));
      req.on('end', () => {
        const asked = { method: req.method, path: req.url, headers: req.headers, body: Buffer.concat(pieces), left: false };
        res.on('close', () => { asked.left = !res.writableFinished; });
        hub.asked.push(asked);
        hub.answer(asked, res);
      });
    });
    await new Promise(done => { server.listen(0, '127.0.0.1', done); });
    hub.address = `http://127.0.0.1:${server.address().port}`;
    hub.gone = () => new Promise(done => { server.close(done); server.closeAllConnections(); });
    await use(hub);
    if (server.listening) await hub.gone();
  },
});
test.skip(...SKIP);

// How the classic app asks GitHub, as it stands in its source, asking the hub instead. `whole` is how it fetches a file that GitHub's answer holds only the start of.
function classicAsking(hub) {
  const source = fs.readFileSync(path.join(REPO, 'js', 'sync.js'), 'utf8');
  const gh = /^(async function gh\(path, opts, token\) \{\n[\s\S]*?\n\})$/m.exec(source);
  const whole = 'fetch(file.raw_url).then(r => r.text())';
  if (!gh || !source.includes(`await ${whole}`)) throw new Error('js/sync.js asks GitHub another way now: read how, and bring platform/ and this test in step');
  return `globalThis.__classic = (() => {
    const API = ${JSON.stringify(hub.address)};
    ${gh[1]}
    return { gh, whole: file => ${whole} };
  })();`;
}

const send = (page, request, breaking = '') => run(page, 'network.send', JSON.stringify(request), breaking);
// One request through the module, and what is told of it: the status and the text, or null for "no answer".
async function answered(page, request) {
  await send(page, request);
  return read(await toldSoon(page));
}
function read(told) {
  if (told === 'no answer') return null;
  const found = /^(\d+) (".*")$/s.exec(told);
  if (!found) throw new Error('told in other words: ' + told.slice(0, 200));
  return { status: Number(found[1]), text: JSON.parse(found[2]) };
}

// WebKit writes a request that the other side does not let the page make to the console as well: "Fetch API cannot
// load http://… due to access control checks." (WebCore, ThreadableLoader.cpp, logError). The lines about `address`,
// which a test has made fail, are the browser's own remarks. Everything else stays an error. (For "http: /" see `seen` in support.cjs.)
function withoutRemarksOn(address, errors) {
  const remark = 'Fetch API cannot load ' + address.replace(/^(https?):\/\//, '$1: /');
  const [remarks, others] = [[], []];
  for (const error of errors) (error.startsWith(remark) ? remarks : others).push(error);
  if (remarks.length) console.log('the browser remarked: ' + remarks.join(' | '));
  return others;
}

const TOKEN = 'ghp_notARealToken0123456789abcdefghijkl', GIST = 'aa5a315d61ae9438b18d', FILE = 'exercises-sync.json';
// A request as the core makes them (GistSync).
const asCore = (hub, method, at, token, body) => ({
  method, address: hub.address + at,
  headers: [['Accept', 'application/vnd.github+json'], ['Authorization', 'Bearer ' + token], ...(body === undefined ? [] : [['Content-Type', 'application/json']])],
  ...(body === undefined ? {} : { body }),
});

// GitHub, as far as the two apps ask it, at its real addresses: one account with its gists, and in `log` what
// this device has asked. Playwright answers for it, so a page that asks it must have no worker.
const GITHUB = ['https://api.github.com', 'https://gist.githubusercontent.com'];
async function gitHubFor(context, gists, log) {
  const FILES = 'https://gist.githubusercontent.com/somebody/raw/', LONGEST = 1_000_000;
  const about = (id, whole) => ({ id, public: false, files: { [FILE]: { filename: FILE, raw_url: FILES + id, size: gists.files[id].length,
    ...(whole ? { truncated: gists.files[id].length > LONGEST, content: gists.files[id].slice(0, LONGEST) } : {}) } } });
  const reply = (route, status, body) => route.fulfill({ status, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json; charset=utf-8' },
    body: typeof body === 'string' ? body : JSON.stringify(body) });
  const written = request => JSON.parse(request.postData()).files[FILE].content;
  await context.route(FILES + '**', route => {
    const id = route.request().url().slice(FILES.length);
    log.push('GET the whole of ' + id);
    return reply(route, 200, gists.files[id]);
  });
  await context.route('https://api.github.com/**', route => {
    const request = route.request(), method = request.method(), at = request.url().slice('https://api.github.com'.length), id = at.slice('/gists/'.length);
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': ALLOWED, 'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE' } });
    log.push(`${method} ${at}`);
    if (request.headers().authorization !== 'Bearer ' + TOKEN) return reply(route, 401, { message: 'Bad credentials' });
    if (at === '/gists?per_page=100' && method === 'GET') return reply(route, 200, Object.keys(gists.files).map(id => about(id, false)));
    if (at === '/gists' && method === 'POST') {
      const made = 'made' + (Object.keys(gists.files).length + 1);
      gists.files[made] = written(request);
      return reply(route, 201, about(made, true));
    }
    if (!(id in gists.files)) return reply(route, 404, { message: 'Not Found' });
    if (method === 'PATCH') gists.files[id] = written(request);
    return reply(route, 200, about(id, true));
  });
}

test.describe('the network', () => {
  test.beforeEach(({ server, hub }) => mayAsk(server, hub.address));

  test('what goes out is what the classic app sends, to the character, but that the browser is told to ask each time', async ({ page, server, hub, seen }) => {
    await open(page, server);
    await page.evaluate(classicAsking(hub));
    // What a body can hold: a figure outside the basic plane, both line separators, a quote, half a letter, and a log of some years.
    const odd = 'Elevação · 🏋️ · \u2028\u2029 · "x" · \\ · ' + '\ud83d' + ' · \u0000';
    const file = text => JSON.stringify({ files: { [FILE]: { content: text } } });
    const log = JSON.stringify({ app: 'exercises', v: 1, note: odd, log: Array.from({ length: 20000 }, (_, i) => ({ t: 1.7e12 + i, d: '2026-12-25', ex: 'calf-press', k: 'rep', v: 30 })) });
    const cases = [
      ['GET', '/gists?per_page=100', TOKEN],
      ['POST', '/gists', TOKEN, JSON.stringify({ description: 'Exercises app sync — managed by the app, do not edit', public: false, files: { [FILE]: { content: odd } } })],
      ['GET', '/gists/' + GIST, TOKEN],
      ['PATCH', '/gists/' + GIST, TOKEN, file(log)],
      ['PATCH', '/gists/' + GIST, TOKEN, odd],
      // Tokens that nobody has, but that a header can carry.
      ['GET', '/gists/' + GIST, 'tok\u00e9n \u00ff'],
      ['GET', '/gists/' + GIST, 'one\ttwo  '],
      ['GET', '/gists/' + GIST, 'null'],
    ];
    const OWN = ['cache-control', 'pragma'];
    const without = headers => Object.fromEntries(Object.entries(headers).filter(([name]) => !OWN.includes(name)));
    for (const [method, at, token, body] of cases) {
      const about = `${method} ${at} with ${JSON.stringify(token)}`;
      await page.evaluate(([method, at, token, body]) => globalThis.__classic.gh(at, method === 'GET' ? {} : { method, body }, token), [method, at, token, body]);
      expect(await answered(page, asCore(hub, method, at, token, body)), about).toEqual({ status: 200, text: '{}' });
      const [classic, ours] = hub.asked.splice(0), [before, oursBefore] = hub.before.splice(0);
      expect([ours.method, ours.path], about).toEqual([classic.method, classic.path]);
      expect([ours.method, ours.path], about).toEqual([method, at]);
      expect(ours.body.equals(classic.body), `${about}: the same ${classic.body.length} bytes`).toBe(true);
      if (body !== undefined) expect(ours.body.equals(Buffer.from(body, 'utf8')), 'the text as it was handed over').toBe(true);
      else expect(ours.body.length).toBe(0);
      expect(without(ours.headers), about).toEqual(without(classic.headers));
      // How letters beyond ASCII cross the line is the browser's affair, and both apps leave it to the browser.
      if (/^[\t -~]*$/.test(token)) expect(ours.headers.authorization, 'a browser takes the blanks off the end').toBe('Bearer ' + token.trimEnd());
      expect(ours.headers['cache-control'], 'the browser asks for what the server has now').toBe('max-age=0');
      // Asked beforehand for the same, and for nothing that GitHub would not allow.
      expect(oursBefore, about).toEqual(before);
      expect(oursBefore).toEqual([method, 'authorization' + (body === undefined ? '' : ',content-type')]);
    }

    // The whole of a long file: no header, and so nothing is asked beforehand.
    await page.evaluate(address => globalThis.__classic.whole({ raw_url: address }), hub.address + '/raw/one');
    expect(await answered(page, { method: 'GET', address: hub.address + '/raw/one' })).toEqual({ status: 200, text: '{}' });
    const [classic, ours] = hub.asked.splice(0);
    expect([ours.method, ours.path, without(ours.headers)]).toEqual([classic.method, classic.path, without(classic.headers)]);
    expect(hub.before).toEqual([]);
    expect.soft(seen.errors, 'no page errors').toEqual([]);
  });

  test('what comes back is handed on whole, whatever its status, as the classic app would read it', async ({ page, server, hub, seen }) => {
    await open(page, server);
    const long = Buffer.from('🏋️ Elevação · '.repeat(80000));
    const answers = [
      [200, '{"id":"' + GIST + '"}'], [201, '{"id":"made"}'], [204, ''], [200, ''],
      [401, '{"message":"Bad credentials"}'], [403, '{"message":"API rate limit exceeded"}'], [404, '{"message":"Not Found"}'], [422, '{}'], [500, ''], [503, '<html>Unicorn!</html>'],
      // A mark for the order of the bytes, which no text keeps, and bytes that are no letter.
      [200, Buffer.from([0xef, 0xbb, 0xbf, 0x7b, 0xff, 0x7d, 0xe2, 0x82])],
      [200, '\u2028 " \\ \u0000 \ufeff x'],
      [200, long],
    ];
    for (const [status, text] of answers) {
      const bytes = Buffer.from(text), about = `${status}, ${bytes.length} bytes`;
      // As one piece, packed as GitHub packs it, and in small pieces that cut through letters.
      for (const way of ['whole', 'packed', 'in pieces']) {
        hub.answer = (asked, res) => {
          res.statusCode = status;
          if (status === 204) res.end();
          else if (way === 'whole') res.end(bytes);
          else if (way === 'packed') { res.setHeader('content-encoding', 'gzip'); res.end(zlib.gzipSync(bytes)); }
          else {
            const step = Math.max(1, Math.ceil(bytes.length / 7) | 1);
            const next = at => { if (at >= bytes.length) res.end(); else { res.write(bytes.subarray(at, at + step)); setTimeout(next, 5, at + step); } };
            next(0);
          }
        };
        const classic = await page.evaluate(async address => {
          const answer = await fetch(address);
          return { status: answer.status, text: await answer.text() };
        }, hub.address + '/one');
        const ours = await answered(page, { method: 'GET', address: hub.address + '/one' });
        expect(ours.status, `${about}, ${way}`).toBe(status);
        expect(ours.text === classic.text, `${about}, ${way}: ${ours.text.length} characters, and the browser's own text() gives ${classic.text.length}`).toBe(true);
        expect(ours.text === new TextDecoder().decode(bytes), `${about}, ${way}`).toBe(true);
        expect(await run(page, 'told'), 'told once').toBe('');
      }
    }
    expect(hub.asked.length, 'each asked once').toBe(answers.length * 3 * 2);
    expect.soft(seen.errors, 'no page errors').toEqual([]);
  });

  test('an answer that the browser may keep for a minute is asked for each time all the same, where the classic app reads the kept one', async ({ page, server, hub, seen, browserName }) => {
    await open(page, server);
    await page.evaluate(classicAsking(hub));
    // The headers GitHub sends with a gist.
    let file = 'one';
    hub.answer = (asked, res) => {
      const mark = `W/"${file}"`;
      res.setHeader('cache-control', 'private, max-age=60, s-maxage=60');
      res.setHeader('vary', 'Accept, Authorization, Cookie, X-GitHub-OTP, Accept-Encoding, Accept, X-Requested-With');
      res.setHeader('etag', mark);
      if (asked.headers['if-none-match'] === mark) { res.statusCode = 304; res.end(); return; }
      res.end(JSON.stringify({ file }));
    };
    const ours = async () => JSON.parse((await answered(page, asCore(hub, 'GET', '/gists/' + GIST, TOKEN))).text).file;
    const classic = () => page.evaluate(([at, token]) => globalThis.__classic.gh(at, {}, token), ['/gists/' + GIST, TOKEN]).then(gist => gist.file);
    const marks = () => hub.asked.splice(0).map(asked => asked.headers['if-none-match'] || 'none');

    expect(await ours()).toBe('one');
    file = 'two';                                      // another device has sent something
    expect(await ours(), 'at once').toBe('two');
    expect(await ours()).toBe('two');
    const asked = marks();
    expect(asked.length, 'the server was asked each time').toBe(3);
    // Chromium keeps the answer and asks whether it still stands. The test browser for WebKit keeps none.
    if (browserName === 'chromium') expect(asked).toEqual(['none', 'W/"one"', 'W/"two"']);
    file = 'three';
    const kept = await classic();
    const fetched = marks().length;
    console.log(`[${browserName}] the classic app, less than a minute after the last answer: "${kept}", with ${fetched} requests`);
    if (browserName === 'chromium') expect([kept, fetched], 'the classic app reads what the browser has kept').toEqual(['two', 0]);
    expect(await ours()).toBe('three');
    expect.soft(seen.errors, 'no page errors').toEqual([]);
  });

  test('where no answer comes it says so, once, and hands on no part of one', async ({ page, server, hub, seen }) => {
    await open(page, server);
    const get = asCore(hub, 'GET', '/gists/' + GIST, TOKEN);
    const none = async (request, why) => {
      expect(await answered(page, request), why).toBeNull();
      expect(await run(page, 'told'), 'told once').toBe('');
    };
    // The connection is lost within the answer.
    hub.answer = (asked, res) => {
      res.setHeader('content-length', '1000');
      res.write('{"files":{', () => { setTimeout(() => { res.destroy(); }, 50); });
    };
    await none(get, 'half an answer');
    // The other side does not let this page read what it says.
    hub.answer = (asked, res) => { res.end('{}'); };
    hub.open = false;
    await none({ method: 'GET', address: hub.address + '/raw/one' }, 'an answer that the page may not read');
    await none(get, 'a no to what the browser asked beforehand');
    hub.open = true;
    const until = hub.asked.length;
    // What no request can carry, and what is none.
    const [accept, authorization] = get.headers;
    await none({ ...get, headers: [accept, ['Authorization', 'Bearer \u2713']] }, 'a letter that no header can carry');
    await none({ ...get, headers: [accept, ['Authorization', 'Bearer a\nb']] }, 'a line break in a header');
    await none({ ...get, headers: [accept, ['Author ization', 'x']] }, 'a name that is none');
    await none({ ...get, body: '{}' }, 'a body where none can be');
    await none({ ...get, method: 'GE T' }, 'a method that is none');
    await none({ ...get, address: 'http://' }, 'an address that is none');
    expect(hub.asked.length, 'none of these was sent').toBe(until);
    expect(await answered(page, get), 'and the next one goes through').toEqual({ status: 200, text: '{}' });
    // There is no network: nobody is at that address.
    await hub.gone();
    await none(get, 'nobody there');
    await none(asCore(hub, 'PATCH', '/gists/' + GIST, TOKEN, '{}'), 'nobody there, with a body');
    expect(authorization[1]).toBe('Bearer ' + TOKEN);
    expect.soft(withoutRemarksOn(hub.address, seen.errors), 'no page errors').toEqual([]);
  });

  test('a request of which nothing is heard for a minute is given up, and an answer may take its time', async ({ page, server, hub, seen }) => {
    await page.clock.install();
    await open(page, server);
    // Every piece of an answer that the page has taken.
    await page.evaluate(() => {
      const read = ReadableStreamDefaultReader.prototype.read;
      globalThis.__pieces = 0;
      ReadableStreamDefaultReader.prototype.read = async function (...args) {
        const piece = await read.apply(this, args);
        if (!piece.done) globalThis.__pieces++;
        return piece;
      };
    });
    const get = asCore(hub, 'GET', '/gists/' + GIST, TOKEN);
    const arrived = n => expect.poll(() => hub.asked.length, { message: `${n} requests have arrived` }).toBe(n);
    const pass = ms => page.clock.runFor(ms);

    // Nobody says a word.
    hub.answer = () => {};
    await send(page, get);
    await arrived(1);
    await pass(59_000);
    expect(await run(page, 'told'), 'not yet').toBe('');
    expect(hub.asked[0].left).toBe(false);
    await pass(1_000);
    expect(await toldSoon(page)).toBe('no answer');
    await expect.poll(() => hub.asked[0].left, { message: 'the browser has hung up' }).toBe(true);
    await pass(300_000);
    expect(await run(page, 'told'), 'told once').toBe('');

    // An answer in three pieces, with 50 seconds before each: it is whole after three minutes and a bit.
    let line;
    hub.answer = (asked, res) => { line = res; };
    await send(page, get);
    await arrived(2);
    for (const [k, piece] of ['{"a":', '1,"b"', ':2}'].entries()) {
      await pass(50_000);
      line.write(piece);
      await until(page, k => globalThis.__pieces === k, k + 1);
    }
    await pass(50_000);
    expect(await run(page, 'told'), 'it may not be all').toBe('');
    line.end();
    expect(read(await toldSoon(page))).toEqual({ status: 200, text: '{"a":1,"b":2}' });
    expect(hub.asked[1].left).toBe(false);

    // One that stops half way.
    await send(page, get);
    await arrived(3);
    line.write('{"a":');
    await until(page, () => globalThis.__pieces === 4);
    await pass(59_000);
    expect(await run(page, 'told')).toBe('');
    await pass(1_000);
    expect(await toldSoon(page), 'and what has come of it is not handed on').toBe('no answer');
    await expect.poll(() => hub.asked[2].left).toBe(true);

    // What is long to send has longer: a phone that sends 4 kB a second is through with 400 kB after 100 seconds.
    hub.answer = () => {};
    await send(page, asCore(hub, 'PATCH', '/gists/' + GIST, TOKEN, JSON.stringify('x'.repeat(400_000 - 2))));
    await arrived(4);
    await pass(159_000);
    expect(await run(page, 'told'), 'not yet').toBe('');
    await pass(1_000);
    expect(await toldSoon(page)).toBe('no answer');
    expect.soft(withoutRemarksOn(hub.address, seen.errors), 'no page errors').toEqual([]);
  });

  test('several at once each get their own answer, and one who breaks at the answer is no missing answer', async ({ page, server, hub, seen }) => {
    await open(page, server);
    // Answered in the reverse order.
    const lines = [];
    hub.answer = (asked, res) => {
      lines.push(() => res.end(asked.path));
      if (lines.length === 3) for (const answer of lines.splice(0).reverse()) answer();
    };
    for (const at of ['/a', '/b', '/c']) await send(page, { method: 'GET', address: hub.address + at });
    await expect.poll(() => hub.asked.length).toBe(3);
    const told = [];
    await expect.poll(async () => { told.push(...(await run(page, 'told')).split('\n').filter(Boolean)); return told.length; }).toBe(3);
    expect(told.sort()).toEqual(['200 "/a"', '200 "/b"', '200 "/c"']);

    hub.answer = (asked, res) => { res.end('{}'); };
    await send(page, { method: 'GET', address: hub.address + '/d' }, 'broken by the app');
    expect(await toldSoon(page), 'told once, with the answer').toBe('200 "{}"');
    await expect.poll(() => seen.errors.length, { message: 'the page hears of it' }).toBe(1);
    expect(seen.errors[0]).toContain('broken by the app');
    expect(await run(page, 'told'), 'and not a second time').toBe('');
    expect(await answered(page, { method: 'GET', address: hub.address + '/e' }), 'the next one goes on as ever').toEqual({ status: 200, text: '{}' });
    expect(seen.errors.length).toBe(1);
  });

  // A device: a browser of its own, in front of the same GitHub. `asked` is what it has asked GitHub since the last call.
  async function device(browser, gists, errors) {
    const context = await browser.newContext({ serviceWorkers: 'block' }), asked = [];
    context.on('page', page => { page.on('pageerror', e => errors.push(String(e))); });
    await gitHubFor(context, gists, asked);
    return { context, asked: () => asked.splice(0) };
  }
  // The classic app on it as it is served, and a way to its own js/sync.js and js/store.js. Time stands still on this device once the app has started, so that it syncs when the test says so and at no other moment.
  async function withClassic(device, server) {
    const page = await device.context.newPage();
    await page.clock.install();
    await page.goto(server.classic);
    await page.clock.pauseAt(Date.now() + 10_000);
    return Object.assign(device, { page, inClassic: (what, ...args) => page.evaluate(async ([what, args]) => {
      const [sync, store] = [await import('/exercises/js/sync.js'), await import('/exercises/js/store.js')];
      return {
        connect: text => sync.connect(text), now: () => sync.syncNow(), code: () => sync.setupCode(), devices: () => sync.devices().map(d => [d.label, d.self]),
        log: (entry, n) => { store.logSets(entry, n); },
        weigh: (ex, from, to) => { store.setPref(ex, { weight: to }); store.logWeightChange(ex, from, to); },
      }[what](...args);
    }, [what, args]) });
  }
  const storedAs = (page, prefix) => page.evaluate(prefix => Object.fromEntries(['log', 'deleted', 'prefs', 'wlog', 'devices'].map(k => [k, localStorage.getItem(prefix + k)])), prefix);
  const set = (ex, v) => ({ ex, k: 'rep', v });

  test('one device with the classic app and one with the core over this module share a gist', async ({ browser, server }) => {
    const errors = [], gists = { files: {} };
    await mayAsk(server, ...GITHUB);
    const classic = await withClassic(await device(browser, gists, errors), server), inClassic = classic.inClassic;
    // Nothing in the probe syncs by itself.
    const v2 = await device(browser, gists, errors);
    v2.page = await v2.context.newPage();
    await open(v2.page, server);
    await run(v2.page, 'sync.start', 'probe.');
    const soon = async (what, a = '') => { await run(v2.page, what, a); return toldSoon(v2.page); };
    const both = async () => {
      const ours = await storedAs(v2.page, 'probe.');
      expect(ours, 'both hold the same, to the character').toEqual(await storedAs(classic.page, 'exercises.'));
      return JSON.parse(ours.log).map(e => `${e.ex} ${e.v}`).sort();
    };

    // The classic app logs a little and makes the gist.
    await inClassic('log', set('calf-press', 30), 2);
    await inClassic('weigh', 'calf-press', null, 40);
    expect(await inClassic('connect', TOKEN)).toEqual({ pulled: 0 });
    expect(classic.asked()).toEqual(['GET /gists?per_page=100', 'POST /gists', 'GET /gists/made1', 'PATCH /gists/made1']);
    // The other device joins with the setup code, and has something to bring.
    await run(v2.page, 'store.log', 'probe.', '1 ' + JSON.stringify(set('squat', 60)));
    expect(await soon('sync.connect', await inClassic('code'))).toBe('synced, 2 came in');
    expect(v2.asked()).toEqual(['GET /gists/made1', 'PATCH /gists/made1']);
    expect(await run(v2.page, 'sync.code'), 'and could hand the code on').toBe(await inClassic('code'));
    expect(await inClassic('now')).toEqual({ pulled: 1 });
    expect(await both()).toEqual(['calf-press 30', 'calf-press 30', 'squat 60']);

    // Sets go both ways, a deletion too, and what is already there is not sent again.
    await inClassic('log', set('row', 'Elevação 🏋️'), 1);
    await inClassic('weigh', 'squat', 60, 62.5);
    await inClassic('now');
    expect(await run(v2.page, 'store.delete', 'probe.', 'calf-press')).toBe('2');
    expect(await soon('sync.now')).toBe('synced, 1 came in');
    expect(v2.asked()).toEqual(['GET /gists/made1', 'PATCH /gists/made1']);
    expect(await inClassic('now')).toEqual({ pulled: 0 });
    expect(await both()).toEqual(['row Elevação 🏋️', 'squat 60']);
    expect(await soon('sync.now')).toBe('synced, 0 came in');
    expect(v2.asked()).toEqual(['GET /gists/made1']);

    // A log of some years: GitHub's answer holds only how it begins, and says where the whole of it is.
    await classic.page.evaluate(() => {
      const years = Array.from({ length: 16000 }, (_, i) => ({ t: 1.6e12 + i * 1000, d: '2020-09-13', ex: 'plank', k: 'hold', v: i % 90 }));
      localStorage.setItem('exercises.log', JSON.stringify([...years, ...JSON.parse(localStorage.getItem('exercises.log'))]));
    });
    await inClassic('now');
    expect(gists.files.made1.length).toBeGreaterThan(1_000_000);
    expect(await soon('sync.now')).toBe('synced, 16000 came in');
    expect(v2.asked()).toEqual(['GET /gists/made1', 'GET the whole of made1']);
    expect((await both()).length).toBe(16002);

    // Each is on the list of devices, and one that leaves is off it.
    expect((await inClassic('devices')).map(([, self]) => self)).toEqual([true, false]);
    await run(v2.page, 'sync.off');
    await expect.poll(() => Object.keys(JSON.parse(gists.files.made1).devices).length, { message: 'it has taken itself off the list' }).toBe(1);
    expect(await run(v2.page, 'sync.code')).toBe('');
    expect(await soon('sync.now'), 'and syncs no more').toBe('nothing came of it');
    expect(JSON.parse(gists.files.made1).log.length, 'what it logged stays in the gist').toBe(16002);
    expect(errors, 'no page errors').toEqual([]);
    await Promise.all([classic, v2].map(device => device.context.close()));
  });

  test('beside the classic app on one device, the app joins its gist at one tap and leaves its data alone', async ({ browser, server }) => {
    const errors = [], gists = { files: {} };
    await mayAsk(server, ...GITHUB);
    const one = await withClassic(await device(browser, gists, errors), server), inClassic = one.inClassic;
    await inClassic('log', set('calf-press', 30), 2);
    // Another page of the same browser: the same storage, the same time.
    const v2 = await one.context.newPage();
    await open(v2, server);
    await run(v2, 'app.start');
    expect(await run(v2, 'app.sync'), 'the classic app does not sync yet').toBe('nothing is offered');

    await inClassic('connect', TOKEN);
    const theirs = page => page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith('exercises.'))));
    const before = await theirs(one.page);
    // WebKit's pages live in processes of their own, and what one has stored reaches the other a moment later.
    await expect.poll(() => theirs(v2), { message: 'the other page has all that the classic app has written' }).toEqual(before);
    one.asked();
    await run(v2, 'app.start');
    expect(await run(v2, 'app.sync')).toBe('the classic app\'s is offered');
    expect(one.asked(), 'and nobody is asked for it').toEqual([]);
    await run(v2, 'app.join');
    await expect.poll(() => run(v2, 'app.message')).toBe('Sync connected');
    expect(one.asked()).toEqual(['GET /gists/made1', 'PATCH /gists/made1']);
    const [name] = (await inClassic('devices'))[0];
    expect(await run(v2, 'app.sync'), 'one that can be told from the other').toBe(`${name} v2, ${name}`);
    expect(await theirs(v2), 'nothing of the classic app\'s was written').toEqual(before);
    // And to the classic app it is one device more.
    expect(await inClassic('now')).toEqual({ pulled: 0 });
    expect(await inClassic('devices')).toEqual([[name, true], [`${name} v2`, false]]);
    const [mine, classics] = [await storedAs(v2, 'exv2.data.'), await storedAs(one.page, 'exercises.')];
    expect(mine).toEqual(classics);
    expect(errors, 'no page errors').toEqual([]);
    await one.context.close();
  });

  test('what was deleted in the preview alone comes back when it joins, and what was logged there goes along or stays out, as it is told', async ({ browser, server }) => {
    await mayAsk(server, ...GITHUB);
    const errors = [], gists = { files: {} };
    const shared = () => { const { log, deleted } = JSON.parse(gists.files.made1); return [log.map(e => e.ex).sort(), deleted]; };
    const logged = ['calf-press', 'calf-press', 'push-up'];
    for (const answer of ['no', 'other', 'yes']) {
      // Each time another phone, with the classic app on the gist that the others are on.
      const one = await withClassic(await device(browser, gists, errors), server), inClassic = one.inClassic;
      if (!gists.files.made1) {
        await inClassic('log', set('calf-press', 30), 2);
        await inClassic('log', set('push-up', 20), 1);
      }
      await inClassic('connect', TOKEN);
      expect(shared()).toEqual([logged, []]);
      const v2 = await one.context.newPage(), theirs = await storedAs(one.page, 'exercises.');
      await open(v2, server);
      await expect.poll(() => storedAs(v2, 'exercises.'), { message: 'what the classic app has stored has reached this page' }).toEqual(theirs);
      await run(v2, 'app.start');
      expect(await run(v2, 'app.delete', 'push-up')).toBe('1');
      await run(v2, 'app.log', 'plank', '3');
      one.asked();

      await run(v2, 'app.join');
      expect(await run(v2, 'app.asks')).toBe(['Take along what you did in v2 so far?', 'v2 holds 3 sets that the classic app does not have.',
        'Take it along, and every device that syncs gets it. Leave it out, and it is deleted here.', 'What you deleted in v2 alone comes back.'].join('\n'));
      expect(one.asked(), 'nobody is asked before that').toEqual([]);
      const before = await storedAs(v2, 'exv2.data.');
      await run(v2, 'app.answer', answer);
      if (answer === 'no') {
        expect(await run(v2, 'app.sync')).toBe('the classic app\'s is offered');
        expect(await storedAs(v2, 'exv2.data.')).toEqual(before);
        expect(one.asked()).toEqual([]);
        expect(shared()).toEqual([logged, []]);
      } else {
        await expect.poll(() => run(v2, 'app.message')).toBe('Sync connected' + (answer === 'yes' ? ' · 1 set pulled' : ''));
        expect(shared()).toEqual([answer === 'yes' ? [...logged.slice(0, 2), 'plank', 'plank', 'plank', 'push-up'] : logged, []]);
        // The classic app on that phone has lost nothing, and has what came along.
        expect(await inClassic('now')).toEqual({ pulled: answer === 'yes' ? 3 : 0 });
        expect(await storedAs(v2, 'exv2.data.')).toEqual(await storedAs(one.page, 'exercises.'));
      }
      await one.context.close();
    }
    expect(errors, 'no page errors').toEqual([]);
  });

  test('in a real release: v2\'s own worker lets such a request pass and keeps nothing of it', async ({ page, server, hub, seen, tmp }) => {
    const A = server.build('A', 1000, { app: probeApp, shell: shellThatMayAsk(tmp, hub.address) });
    await server.serve(A);
    await page.goto(server.v2);
    await loaded(page, 'A');
    await run(page, 'shell.ready');
    await settled(page);
    await page.reload();
    await loaded(page, 'A');
    await run(page, 'shell.ready');
    await until(page, () => !!navigator.serviceWorker.controller && navigator.serviceWorker.controller.scriptURL.endsWith('/v2/sw.js'));
    let n = 0;
    hub.answer = (asked, res) => { res.setHeader('cache-control', 'private, max-age=60'); res.end(String(++n)); };
    const get = asCore(hub, 'GET', '/gists/' + GIST, TOKEN);
    expect(await answered(page, get)).toEqual({ status: 200, text: '1' });
    expect(await answered(page, get)).toEqual({ status: 200, text: '2' });
    expect(await answered(page, asCore(hub, 'PATCH', '/gists/' + GIST, TOKEN, '{}'))).toEqual({ status: 200, text: '3' });
    const kept = await page.evaluate(async () => {
      const addresses = [];
      for (const name of await caches.keys()) for (const request of await (await caches.open(name)).keys()) addresses.push(request.url);
      return addresses;
    });
    expect(kept.length, 'the release is kept').toBeGreaterThan(0);
    expect(kept.filter(address => !address.startsWith(server.origin)), 'and nothing else').toEqual([]);
    expect.soft(seen.errors, 'no page errors').toEqual([]);
  });
});

test('the network: which addresses may be asked is the page\'s policy to say', async ({ page, server, hub, seen }) => {
  await open(page, server);
  await page.evaluate(() => {
    globalThis.__blocked = [];
    addEventListener('securitypolicyviolation', e => { globalThis.__blocked.push([e.effectiveDirective, e.blockedURI]); });
  });
  expect(await answered(page, { method: 'GET', address: hub.address + '/one' })).toBeNull();
  await expect.poll(() => page.evaluate(() => globalThis.__blocked)).toEqual([['connect-src', expect.stringContaining(hub.address)]]);
  expect([hub.asked, hub.before], 'nothing left the page').toEqual([[], []]);
  // Its own address it may ask.
  expect((await answered(page, { method: 'GET', address: server.origin + '/exercises/manifest.webmanifest' })).status).toBe(200);
  expect.soft(withoutRemarksOn(hub.address, seen.errors), 'no page errors').toEqual([]);
});
