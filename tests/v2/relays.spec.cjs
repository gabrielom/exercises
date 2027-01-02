// Sync through relays, in Chromium and WebKit: the lines to them and what is
// secret (platform/, BrowserSockets and BrowserSecrets), what signs
// (shell/sign.js), and the core's own rounds over all of it with two devices.
//
// The relays are the tests' own (tests/relay.cjs). No test talks to a real
// one, and none could by mistake: the page's policy names the tests' relays
// for as long as a test runs (`mayAsk`), and no address outside.

const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { test: base, expect, until, settled } = require('./support.cjs');
const { SKIP, open, run, atOnce, toldSoon, probeApp, loaded, mayAsk, shellThatMayAsk } = require('./probe.cjs');
const { startRelay, startLines, signedBy } = require('../relay.cjs');

const test = base.extend({
  // Relays and servers for lines that end with the test: relays(3), relays(1, { signIn: true }), lines(serve).
  relays: async ({}, use) => {
    const all = [];
    await use(async (count, options) => {
      const some = [];
      for (let i = 0; i < count; i++) some.push(await startRelay(options));
      all.push(...some);
      return some;
    });
    for (const relay of all) await relay.gone();
  },
  lines: async ({}, use) => {
    const all = [];
    await use(async serve => { const server = await startLines(serve); all.push(server); return server; });
    for (const server of all) await server.gone();
  },
});
test.skip(...SKIP);

// WebKit writes one thing of its own to the console as an error of the page's script, whether or not the script dealt with it:
// that an address is none (WebCore, WebSocket.cpp, connect).
const withoutRemarks = errors => errors.filter(error => !/^Invalid url for WebSocket /.test(error));

// What has been told since the last look, as a list, once there are so many.
async function told(page, count) {
  const all = [];
  await expect.poll(async () => { all.push(...(await run(page, 'told')).split('\n').filter(Boolean)); return all.length; }, { message: `the module says ${count} things` }).toBeGreaterThanOrEqual(count);
  return all;
}

// ————— lines —————

test('a line: what is said arrives whole and in its order at either end, and what is said too early goes nowhere', async ({ page, server, lines, seen }) => {
  const heard = [];
  const echo = await lines(line => ({ text: message => { heard.push(message); line.raw(message); } }));
  await mayAsk(server, echo.address);
  await open(page, server);
  // Said in the same step, when no line can be open yet.
  expect(await atOnce(page, ['sockets.open', echo.address], ['sockets.say', '0', 'too early'])).toEqual(['0', '']);
  expect(await toldSoon(page)).toBe('0 open');
  const texts = ['["REQ","a",{"kinds":[30078]}]', '', 'Elevação 🏋️ \\ " \n', 'x'.repeat(125), 'x'.repeat(126), 'x'.repeat(65_535), 'é'.repeat(40_000), JSON.stringify('y'.repeat(1_500_000))];
  await atOnce(page, ...texts.map(text => ['sockets.say', '0', text]));
  expect(await told(page, texts.length)).toEqual(texts.map(text => '0 heard ' + JSON.stringify(text)));
  expect(heard, 'and the first one never left').toEqual(texts);

  // Two at once are two.
  await run(page, 'sockets.open', echo.address);
  expect(await toldSoon(page)).toBe('1 open');
  await atOnce(page, ['sockets.say', '1', 'one'], ['sockets.say', '0', 'nought']);
  expect((await told(page, 2)).sort()).toEqual(['0 heard "nought"', '1 heard "one"']);
  // What is no text is not handed on.
  const [first] = echo.lines;
  first.bytes(Buffer.from([1, 2, 3]));
  first.raw('after it');
  expect(await toldSoon(page)).toBe('0 heard "after it"');
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('a line: how it ends is told once, with the reason that was given, and nothing after that', async ({ page, server, lines, seen }) => {
  const ended = [];
  const other = await lines(line => ({ text: message => { line.raw(message); }, closed: () => { ended.push(line); } }));
  await mayAsk(server, other.address);
  await open(page, server);
  const opened = async n => { expect(await run(page, 'sockets.open', other.address)).toBe(String(n)); expect(await toldSoon(page)).toBe(`${n} open`); };
  await opened(0);
  other.hangUp('restricted: não é para você');
  expect(await toldSoon(page)).toBe('0 closed "restricted: não é para você"');
  // It can still be spoken to and closed. Nothing comes of either.
  await atOnce(page, ['sockets.say', '0', 'still there?'], ['sockets.close', '0'], ['sockets.close', '0']);
  await opened(1);
  other.hangUp();
  expect(await toldSoon(page)).toBe('1 closed ""');
  // One that breaks off.
  await opened(2);
  for (const line of other.lines) line.cut();
  expect(await toldSoon(page)).toBe('2 closed ""');
  // One that the page ends itself, with an answer on its way. The other end hears of it, and the page has heard the last.
  await opened(3);
  await expect.poll(() => ended.length).toBe(3);
  await atOnce(page, ['sockets.say', '3', 'the last'], ['sockets.close', '3']);
  await expect.poll(() => ended.length, { message: 'the line is over at the other end too' }).toBe(4);
  // And one that is ended before it is open.
  await atOnce(page, ['sockets.open', other.address], ['sockets.close', '4']);
  await opened(5);
  await run(page, 'sockets.say', '5', 'here');
  expect(await told(page, 1), 'nothing was said of the two in between').toEqual(['5 heard "here"']);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('a line: nobody there, an address that the page may not call and one that is none are each told as a line that was closed', async ({ page, server, lines, seen }) => {
  const [gone, unnamed] = [await lines(() => ({})), await lines(() => ({}))];
  await gone.gone();
  await mayAsk(server, gone.address);
  await open(page, server);
  for (const [n, address] of [gone.address, unnamed.address, 'ws://127.0.0.1:99999', 'ws://999.999.999.999'].entries()) {
    // Never while it is still being asked for: whoever asks has nothing in hand yet.
    expect(await atOnce(page, ['sockets.open', address], ['told'])).toEqual([String(n), '']);
    expect(await toldSoon(page), address).toBe(`${n} closed ""`);
  }
  expect(unnamed.lines.size).toBe(0);
  // Each can be spoken to and closed like any other, also in the very moment in which it is asked for. Then nothing is told of it any more.
  for (const [n, address] of [gone.address, unnamed.address, 'ws://127.0.0.1:99999', 'ws://999.999.999.999'].entries())
    expect(await atOnce(page, ['sockets.open', address], ['sockets.say', String(4 + n), 'anyone?'], ['sockets.close', String(4 + n)])).toEqual([String(4 + n), '', '']);
  await run(page, 'sockets.open', gone.address);
  expect(await toldSoon(page), 'and each of them once').toBe('8 closed ""');
  expect.soft(withoutRemarks(seen.errors), 'no page errors').toEqual([]);
});

test('whether relays can be called at all is the page\'s policy to say', async ({ page, server }) => {
  await open(page, server);
  expect(await run(page, 'sockets.may'), 'today\'s page names none').toBe('false');
  // What the module reads is the policy as the page has it written down. What the browser goes by is the one that the page came with, and may be
  // the changed one as well.
  for (const [policy, may] of [
    ["default-src 'self'; connect-src 'self' https://api.github.com wss: ws://127.0.0.1:9; object-src 'none'", 'true'], ['connect-src wss:', 'true'],
    ["connect-src 'self' ws://127.0.0.1:9; img-src wss:", 'false'], ["connect-src 'self' wss://relay.example.org", 'false'], ["default-src 'self' wss:", 'false'], ['', 'false'],
  ]) {
    await page.evaluate(policy => { document.querySelector('meta[http-equiv="Content-Security-Policy"]').content = policy; }, policy);
    expect(await run(page, 'sockets.may'), policy).toBe(may);
  }
  await page.evaluate(() => { document.querySelector('meta[http-equiv="Content-Security-Policy"]').remove(); });
  expect(await run(page, 'sockets.may'), 'a page without one is not ours').toBe('false');
});

// ————— what is secret —————

const hex = bytes => Buffer.from(bytes).toString('hex');
const word = text => hex(Buffer.from(text));
// What the shell puts on the page for it (shell/boot.js).
const withSigning = page => page.evaluate(() => { globalThis.__exv2 = { signing: () => import('/exercises/shell/sign.js') }; });

test('what is sealed opens again with the same key, bytes and name and with nothing else, and other software reads and writes it alike', async ({ page, server, seen }) => {
  await open(page, server);
  const random = (await atOnce(page, ...Array(20).fill(['secrets.random', '32']), ['secrets.random', '12']));
  expect(random.map(bytes => bytes.length)).toEqual([...Array(20).fill(64), 24]);
  expect(new Set(random).size, 'each is another one').toBe(21);
  // And every byte is drawn by chance: twenty such draws of a byte bring ten numbers or fewer less than once in 10^9 runs of this test.
  for (let i = 0; i < 64; i += 2) expect(new Set(random.slice(0, 20).map(bytes => bytes.slice(i, i + 2))).size, `byte ${i / 2} by chance`).toBeGreaterThan(10);

  const [key, once, about] = [random[0], random[20], word('exercises relays 1: 00ff')];
  const asked = async (what, text, ...with_) => { await run(page, what, text, with_.join(' ')); return toldSoon(page); };
  // Node's own cryptography and packing, which have nothing of a browser's in them.
  const theirs = {
    seal: (plain, [key, once, about]) => { const c = crypto.createCipheriv('aes-256-gcm', Buffer.from(key, 'hex'), Buffer.from(once, 'hex')); c.setAAD(Buffer.from(about, 'hex')); return hex(Buffer.concat([c.update(plain), c.final(), c.getAuthTag()])); },
    open: (sealed, [key, once, about]) => {
      const bytes = Buffer.from(sealed, 'hex'), d = crypto.createDecipheriv('aes-256-gcm', Buffer.from(key, 'hex'), Buffer.from(once, 'hex'));
      d.setAAD(Buffer.from(about, 'hex'));
      d.setAuthTag(bytes.subarray(-16));
      return hex(zlib.inflateRawSync(Buffer.concat([d.update(bytes.subarray(0, -16)), d.final()])));
    },
  };
  const log = JSON.stringify({ app: 'exercises', log: Array.from({ length: 900 }, (_, i) => ({ t: 1.79e12 + i * 7e6, d: '2026-12-01', ex: 'calf-press', k: 'rep', v: i % 30 })) });
  for (const text of ['{}', 'Elevação 🏋️', log]) {
    const sealed = await asked('secrets.seal', word(text), key, once, about);
    expect(theirs.open(sealed, [key, once, about]), 'Node opens it').toBe(word(text));
    expect(await asked('secrets.open', sealed, key, once, about)).toBe(word(text));
    expect(await asked('secrets.open', theirs.seal(zlib.deflateRawSync(Buffer.from(text)), [key, once, about]), key, once, about), 'and what Node has sealed is opened').toBe(word(text));
    if (text === log) expect(sealed.length / 2, 'it is packed before it is sealed').toBeLessThan(log.length / 4);
  }

  const sealed = await asked('secrets.seal', word('{"app":"exercises"}'), key, once, about);
  const other = bytes => (bytes.startsWith('0') ? '1' : '0') + bytes.slice(1);
  for (const [what, ...args] of [
    ['another text', other(sealed), key, once, about], ['a shorter one', sealed.slice(0, -2), key, once, about], ['none', '', key, once, about],
    ['another key', sealed, other(key), once, about], ['other bytes', sealed, key, other(once), about], ['another name', sealed, key, once, word('exercises relays 1: 00fe')],
    ['a key of the wrong length', sealed, key.slice(2), once, about],
    ['a text that was sealed and not packed', theirs.seal(Buffer.from('{"app":"exercises"}'), [key, once, about]), key, once, about],
  ]) expect(await asked('secrets.open', ...args), what).toBe('none');
  expect(await asked('secrets.seal', word('{}'), key.slice(2), once, about), 'and nothing is sealed with one').toBe('none');
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('what signs: the public key and the signatures are those of BIP-340', async ({ page, server, seen }) => {
  await open(page, server);
  await withSigning(page);
  const asked = async (...args) => { await run(page, ...args); return toldSoon(page); };
  // The first four secrets of the document's own list, with the public key of each (https://bips.dev/340/, test vectors 0 to 3).
  const known = {
    '0000000000000000000000000000000000000000000000000000000000000003': 'f9308a019258c31049344f85f89d5229b531c845836f99b08601f113bce036f9',
    'b7e151628aed2a6abf7158809cf4f3c762e7160f38b4da56a784d9045190cfef': 'dff1d77f2a671c5f36183726db2341be58feae1da2deced843240f7b502ba659',
    'c90fdaa22168c234c4c6628b80dc1cd129024e088a67cc74020bbea63b14e5c9': 'dd308afec5777e13121fa72b9cc1b7cc0139715309b086c960e18fd969774eb8',
    '0b432b2677937381aef05bb02a66ecd012773062cf3fa2549e44f58ed2401710': '25d1dff95105f5253c4022f628a996ad3a0d95fbf21d468a1b33f8c160d8f517',
  };
  for (const [secret, key] of Object.entries(known)) {
    expect(await asked('secrets.public', secret)).toBe(key);
    const hash = crypto.randomBytes(32), signed = async () => Buffer.from(await asked('secrets.sign', hex(hash), secret), 'hex');
    const [one, two] = [await signed(), await signed()];
    for (const signature of [one, two]) expect(signedBy(Buffer.from(key, 'hex'), hash, signature), 'the tests\' own arithmetic finds it right').toBe(true);
    expect(signedBy(Buffer.from(key, 'hex'), crypto.randomBytes(32), one), 'for this hash and for no other').toBe(false);
    expect(hex(one), 'and no two are alike').not.toBe(hex(two));
  }
  // What is no secret: nought, as many as the curve has points, and too few bytes.
  for (const none of ['0'.repeat(64), 'fffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141', '03']) {
    expect(await asked('secrets.public', none), none).toBe('none');
    expect(await asked('secrets.sign', '11'.repeat(32), none), none).toBe('none');
  }
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('where the browser has no encryption or the page no shell, each question is answered with nothing, and nothing is thrown', async ({ page, server, seen }) => {
  await open(page, server);
  const [key, once] = ['11'.repeat(32), '22'.repeat(12)];
  const asked = async (...args) => { await run(page, ...args); return toldSoon(page); };
  const sealed = await asked('secrets.seal', word('{}'), `${key} ${once} 00`);
  expect(await asked('secrets.public', key), 'no shell').toBe('none');
  expect(await asked('secrets.sign', key, key)).toBe('none');
  // A shell of before, or one whose library cannot be had.
  await page.evaluate(() => { globalThis.__exv2 = {}; });
  expect(await asked('secrets.sign', key, key)).toBe('none');
  await page.evaluate(() => { globalThis.__exv2 = { signing: () => import('/exercises/shell/nowhere.js') }; });
  expect(await asked('secrets.public', key)).toBe('none');
  // A browser that cannot pack, one that keeps its encryption from this page, and one that has nothing of it.
  await page.evaluate(() => { globalThis.__kept = [CompressionStream, DecompressionStream]; delete globalThis.CompressionStream; delete globalThis.DecompressionStream; });
  expect(await asked('secrets.seal', word('{}'), `${key} ${once} 00`)).toBe('none');
  expect(await asked('secrets.open', sealed, `${key} ${once} 00`)).toBe('none');
  await page.evaluate(() => { [globalThis.CompressionStream, globalThis.DecompressionStream] = globalThis.__kept; });
  expect(await asked('secrets.open', sealed, `${key} ${once} 00`), 'as before').toBe(word('{}'));
  await page.evaluate(() => { Object.defineProperty(Crypto.prototype, 'subtle', { get: () => undefined, configurable: true }); });
  expect(await asked('secrets.seal', word('{}'), `${key} ${once} 00`)).toBe('none');
  expect(await asked('secrets.open', sealed, `${key} ${once} 00`)).toBe('none');
  await page.evaluate(() => { Crypto.prototype.getRandomValues = () => { throw new Error('none here'); }; });
  expect(await run(page, 'secrets.random', '32')).toBe('none');
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

// ————— two devices —————

// The app on a device of its own, with its Settings open, beside what the classic app has stored there. What it says goes over the relays that
// `meet` names, in place of those it proposes.
async function device(browser, server, errors, { clock = false, stored = {} } = {}) {
  const context = await browser.newContext({ serviceWorkers: 'block' }), page = await context.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  if (clock) await page.clock.install();
  await open(page, server);
  await withSigning(page);
  await page.evaluate(stored => { for (const [key, value] of Object.entries(stored)) localStorage.setItem(key, JSON.stringify(value)); }, stored);
  await run(page, 'app.relays');
  return withWords({ context, page });
}
function withWords(device) {
  const { page } = device;
  const card = async () => (await run(page, 'relays.card')).split('\n');
  // Does something that the app says a word about when it is through, and gives back that word.
  const said = async (what, a = '') => {
    await run(page, what, a);
    await expect.poll(async () => (await card()).includes('work none'), { message: 'it is through', timeout: 20_000 }).toBe(true);
    return run(page, 'app.message');
  };
  return Object.assign(device, {
    card,
    // Where the devices will meet, on one that does not sync yet.
    meet: async addresses => {
      const proposed = (await card()).slice(3).map(row => 'wss://' + row.split(' ')[0]);
      for (const address of addresses) expect(await run(page, 'relays.add', address), address).toBe('true');
      for (const address of proposed) await run(page, 'relays.remove', address);
      expect((await card()).slice(3)).toEqual(addresses.map(address => address + ' nothing'));
    },
    said,
    // The same where the preview holds sets of its own: it asks what is to become of them first, before any relay is called.
    takenAlong: async (what, a = '') => {
      await run(page, what, a);
      expect((await run(page, 'app.asks')).split('\n')[0]).toBe('Take along what you did in v2 so far?');
      expect((await card()).slice(0, 2)).toEqual(['setup', 'work none']);
      return said('app.answer', 'yes');
    },
    log: (exercise, count) => run(page, 'app.log', exercise, String(count)),
    sets: async exercise => Number(await run(page, 'app.sets', exercise)),
    code: async () => (await run(page, 'relays.invite')).split('\n'),
    // How it stands with each relay.
    with: async () => Object.fromEntries((await card()).filter(line => line.startsWith('ws://')).map(line => [line.split(' ')[0], line.slice(line.indexOf(' ') + 1)])),
  });
}
const EVERYTHING = 'Has everything';
const placeOf = event => event.tags[0][1];

test('two devices sync through three relays with no account anywhere, and the relays learn sizes and times and nothing else', async ({ browser, server, relays }) => {
  const errors = [], three = await relays(3), addresses = three.map(relay => relay.address);
  await mayAsk(server, ...addresses);
  const one = await device(browser, server, errors);
  await one.log('calf-press', 2);
  await one.meet(addresses);
  expect(await one.takenAlong('relays.start')).toBe('Sync connected');
  expect(await one.with()).toEqual(Object.fromEntries(addresses.map(address => [address, EVERYTHING])));

  // Its code, on the other one.
  await run(one.page, 'relays.code');
  const [code, link, squares] = await one.code();
  expect(code).toMatch(/^exsync2:[\w-]{48}\./);
  expect(link).toBe(server.origin + '/exercises/tests/platform/#' + code);
  expect(Number(squares), 'and as a picture').toBeGreaterThan(20);
  const two = await device(browser, server, errors);
  await two.log('squat', 3);
  expect(await two.takenAlong('relays.join', code)).toBe('Sync connected · 2 sets pulled');
  expect([await two.sets('calf-press'), await two.sets('squat')]).toEqual([2, 3]);
  expect(await two.with(), 'it has the relays from the code').toEqual(await one.with());
  expect(await one.said('relays.sync')).toBe('Synced · 3 new sets pulled');
  expect(await one.said('relays.sync')).toBe('Synced ✓');
  expect((await one.card())[2].split(', ').length, 'each is on the other\'s list').toBe(2);
  // Both hold the same, to the character.
  const stored = page => page.evaluate(() => Object.fromEntries(['log', 'deleted', 'prefs', 'wlog', 'devices'].map(k => [k, localStorage.getItem('exv2.data.' + k)])));
  expect(await stored(two.page)).toEqual(await stored(one.page));
  expect(await stored(two.page).then(all => JSON.parse(all.log).length)).toBe(5);

  // Whatever has come to a relay: nothing in it says what is trained, on which device, or what the secret is.
  const ofOurs = [...Object.values(await stored(one.page)).filter(Boolean).flatMap(text => text.match(/[\w-]{4,}/g)), ...code.split(/[:.,/]/).filter(piece => piece.length > 6)];
  expect(ofOurs).toEqual(expect.arrayContaining(['calf-press', 'squat']));
  const authors = new Set();
  for (const relay of three) {
    expect(relay.heard.length).toBeGreaterThan(5);
    for (const text of relay.heard) {
      const [kind, ...rest] = JSON.parse(text);
      if (kind === 'EVENT') {
        const [event] = rest;
        expect(Object.keys(event)).toEqual(['id', 'pubkey', 'created_at', 'kind', 'tags', 'content', 'sig']);
        expect([event.kind, event.tags]).toEqual([30078, [['d', expect.stringMatching(/^[0-9a-f]{32}$/)]]]);
        expect(event.content).toMatch(/^A[Q-Za-f][A-Za-z0-9+/]+=*$/);
        authors.add(event.pubkey);
      } else if (kind === 'REQ') {
        expect(rest[0]).toMatch(/^exercises-\d+$/);
        expect(Object.keys(rest[1]).filter(k => !['kinds', 'authors', 'since', 'until', 'limit'].includes(k))).toEqual([]);
      } else expect(kind).toBe('CLOSE');
      for (const word of ofOurs) if (!['log', 'exercises'].includes(word) && text.includes(word)) throw new Error(`a relay has read "${word}"`);
    }
    // What it holds is what both have, once for each part, and all three hold the same parts.
    expect(relay.events.map(e => e.tags[0][1]).sort()).toEqual(three[0].events.map(e => e.tags[0][1]).sort());
  }
  expect(authors.size, 'both devices are one author to them').toBe(1);
  expect(errors, 'no page errors').toEqual([]);
  await Promise.all([one, two].map(d => d.context.close()));
});

test('any one of three relays can be gone, one may ask who is there, and one that has lost everything gets it back', async ({ browser, server, relays }) => {
  const errors = [], three = [...await relays(2), ...await relays(1, { signIn: true })], addresses = three.map(relay => relay.address);
  await mayAsk(server, ...addresses);
  const [one, two] = [await device(browser, server, errors), await device(browser, server, errors)];
  await one.meet(addresses);
  expect(await one.said('relays.start')).toBe('Sync connected');
  await run(one.page, 'relays.code');
  expect(await two.said('relays.join', (await one.code())[0])).toBe('Sync connected');
  let sets = 0;
  for (const [i, gone] of three.entries()) {
    await gone.gone();
    await one.log('row', 1);
    sets++;
    const there = Object.fromEntries(addresses.map((address, k) => [address, k === i ? 'No connection' : EVERYTHING]));
    expect(await one.said('relays.sync'), `without the ${i + 1}. relay`).toBe('Synced ✓');
    expect(await one.with()).toEqual(there);
    expect(await two.said('relays.sync')).toBe('Synced · 1 new set pulled');
    expect(await two.with()).toEqual(there);
    // It is back, without what it has missed. Whoever syncs next leaves it there.
    await gone.back();
    expect(await two.said('relays.sync')).toBe('Synced ✓');
    expect(await two.with()).toEqual(Object.fromEntries(addresses.map(address => [address, EVERYTHING])));
  }
  expect([await one.sets('row'), await two.sets('row')]).toEqual([sets, sets]);

  // The one that has to know who asks was told, each time, and has answered nobody else.
  const [asks] = three.slice(2);
  expect(asks.heard.filter(text => text.startsWith('["AUTH"')).length).toBeGreaterThan(1);
  // One loses everything, and two are gone at once.
  const held = three[0].events.map(e => e.tags[0][1]).sort();
  expect(held.length).toBeGreaterThan(1);
  three[0].events = [];
  await three[1].gone();
  await asks.gone();
  expect(await one.said('relays.sync')).toBe('Synced ✓');
  expect(three[0].events.map(e => e.tags[0][1]).sort(), 'it has all of it again').toEqual(held);
  // With all of them gone it says so, and what is logged meanwhile waits on the device.
  await three[0].gone();
  await one.log('row', 1);
  expect(await one.said('relays.sync')).toBe('Sync failed: no relay could be reached');
  await three[1].back();
  expect(await one.said('relays.sync')).toBe('Synced ✓');
  expect(await two.said('relays.sync')).toBe('Synced · 1 new set pulled');
  expect(await two.sets('row')).toBe(sets + 1);
  expect(errors, 'no page errors').toEqual([]);
  await Promise.all([one, two].map(d => d.context.close()));
});

test('by itself: a change goes out a moment later, and comes in when the other device is looked at again', async ({ browser, server, relays }) => {
  const errors = [], [relay] = await relays(1);
  await mayAsk(server, relay.address);
  const [one, two] = [await device(browser, server, errors, { clock: true }), await device(browser, server, errors, { clock: true })];
  await one.meet([relay.address]);
  expect(await one.said('relays.start')).toBe('Sync connected');
  await run(one.page, 'relays.code');
  expect(await two.said('relays.join', (await one.code())[0])).toBe('Sync connected');
  // The time of both devices is the test's from here on.
  const now = Date.now() + 60_000;
  for (const { page } of [one, two]) await page.clock.pauseAt(now);
  await expect.poll(() => relay.lines.size, { message: 'nothing is under way' }).toBe(0);

  const before = relay.events.length, asked = relay.heard.length;
  await one.log('plank', 1);
  await one.page.clock.runFor(5000);
  await one.log('plank', 1);
  await one.page.clock.runFor(5900);
  expect(relay.heard.length, 'it waits until nothing more is logged').toBe(asked);
  await one.page.clock.runFor(200);
  await expect.poll(() => relay.events.length).toBeGreaterThan(before);
  await expect.poll(() => relay.lines.size).toBe(0);

  // The other one, put away and taken out again.
  const view = (page, state) => page.evaluate(state => {
    Object.defineProperty(Document.prototype, 'visibilityState', { get: () => state, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
  await view(two.page, 'hidden');
  await two.page.clock.runFor(300_000);
  expect(await two.sets('plank')).toBe(0);
  await view(two.page, 'visible');
  await two.page.clock.runFor(1500);
  await expect.poll(() => two.sets('plank')).toBe(2);
  expect(errors, 'no page errors').toEqual([]);
  await Promise.all([one, two].map(d => d.context.close()));
});

test('a relay that takes only so much a minute gets it a few parts at a time, by itself, and has everything in the end', async ({ browser, server, relays }) => {
  const errors = [], [quick] = await relays(1), [slow] = await relays(1, { aMinute: 6 });
  await mayAsk(server, quick.address, slow.address);
  // A set in each of fourteen months. Each month is a part, and who syncs is one more.
  const log = Array.from({ length: 14 }, (_, i) => Date.now() - (13 - i) * 31 * 86_400_000).map(t => ({ t, d: new Date(t).toISOString().slice(0, 10), ex: 'squat', mode: 'reps', v: 12 }));
  const one = await device(browser, server, errors, { clock: true, stored: { 'exercises.v': 1, 'exercises.log': log } });
  await one.meet([quick.address, slow.address]);
  expect(await one.said('relays.start')).toBe('Sync connected');
  const lacking = count => ({ [quick.address]: EVERYTHING, [slow.address]: count ? `Takes a few at a time, ${count} to go` : EVERYTHING });
  expect(quick.events.length).toBe(15);
  expect(slow.events.length).toBe(6);
  expect(await one.with()).toEqual(lacking(9));
  // From here on time is the test's, for the device and for the relay.
  await one.page.clock.pauseAt(Date.now() + 1000);
  const asked = quick.heard.length;
  for (const there of [9, 12, 15]) {
    const due = Number(await run(one.page, 'relays.due'));
    expect(due).toBeGreaterThan(60_000);
    slow.pass(due);
    await one.page.clock.runFor(due + 50);
    await expect.poll(() => slow.events.length).toBe(there);
    await expect.poll(one.with).toEqual(lacking(15 - there));
  }
  expect(await run(one.page, 'relays.due')).toBe('never');
  expect(slow.events.map(placeOf).sort()).toEqual(quick.events.map(placeOf).sort());
  expect(slow.heard.filter(text => text.startsWith('["EVENT"')).length, 'it had to ask for a pause once').toBe(16);
  expect(quick.heard.length, 'nobody else is asked for it').toBe(asked);
  expect(errors, 'no page errors').toEqual([]);
  await one.context.close();
});

// ————— a real release —————

test('in a real release: a link brings a setup code and joining takes a tap, and what signs comes from the store when the app\'s own address is gone', async ({ page, server, relays, seen, tmp }) => {
  const [relay] = await relays(1);
  const A = server.build('A', 1000, { app: probeApp, shell: shellThatMayAsk(tmp, relay.address) });
  // What signs is a part of the app that is there from the first start on.
  for (const name of ['sign.js', 'vendor/noble-secp256k1.js']) expect(A.release.files[A.release.names[name]], name).toMatchObject({ size: expect.any(Number) });
  await server.serve(A);
  const start = async (at = '') => {
    await page.goto(server.v2 + at);
    await loaded(page, 'A');
    await run(page, 'shell.ready');
    await run(page, 'app.relays');
    return withWords({ page });
  };
  const first = await start();
  await settled(page);
  await first.log('calf-press', 2);
  await first.meet([relay.address]);
  expect(await first.takenAlong('relays.start')).toBe('Sync connected');
  await run(page, 'relays.code');
  const [code, link] = await first.code();
  expect(link).toBe(server.v2 + '#' + code);
  // This device leaves, and forgets.
  await run(page, 'relays.off');
  expect((await first.card())[0]).toBe('setup');
  expect(await page.evaluate(code => Object.values(localStorage).filter(text => text.includes(code.slice(13, 56))), code), 'nothing of the secret stays').toEqual([]);

  // Its host is gone. The link opens the app from the device all the same.
  await until(page, () => !!navigator.serviceWorker.controller);
  await server.ctl('/__dead?on=1');
  relay.heard = [];
  await page.goto('about:blank');
  const again = await start('?from=a-note#' + code);
  expect(await again.card()).toEqual(['setup', 'work none', 'brought ' + code, expect.any(String), expect.any(String), expect.any(String)]);
  expect(relay.heard, 'nobody has been asked anything').toEqual([]);
  expect(new URL(page.url()).hash, 'the code does not stay in the address').toBe('');
  expect(await again.takenAlong('relays.join', code)).toBe('Sync connected');
  expect(await again.with()).toEqual({ [relay.address]: EVERYTHING });
  await run(page, 'relays.code');
  expect((await again.code())[1], 'its own link is the same, whatever stood behind the address it was opened with').toBe(link);
  await again.log('squat', 1);
  expect(await again.said('relays.sync')).toBe('Synced ✓');
  expect(relay.heard.filter(text => text.startsWith('["EVENT"')).length, 'and it has signed something').toBeGreaterThan(0);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});
