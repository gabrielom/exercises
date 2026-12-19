// The platform module (platform/): the browser's side of the core's ports.
// Storage, the clock, the device's name, sound, vibration and the screen
// staying on, each tried against the browser itself, in Chromium and WebKit.
//
// The page under test is tests/platform/, which loads a small program built
// from platform/probe. It puts one function on the page, `__probe.run`, and a
// test calls the ports through it. Where the classic app does the same thing,
// its own code runs beside it in the same page and the two are compared.
//
// The probe is built by Gradle and needs no Compose:
//   ./gradlew -Pexercises.withoutCompose :platform:probe:wasmJsBrowserDistribution

const fs = require('node:fs');
const path = require('node:path');
const { test, expect, REPO, sleep, until } = require('./support.cjs');

const PROBE = path.join(REPO, 'platform', 'probe', 'build', 'dist', 'wasmJs', 'productionExecutable', 'probe.mjs');
// On a machine of one's own the probe may not be built yet. On GitHub it has
// to be there: a build that leaves it out must not pass for lack of it.
test.skip(() => !fs.existsSync(PROBE) && !process.env.CI,
  'the probe is not built: ./gradlew -Pexercises.withoutCompose :platform:probe:wasmJsBrowserDistribution');

const address = server => server.origin + '/exercises/tests/platform/';

async function open(page, server) {
  await page.goto(address(server));
  await until(page, () => document.getElementById('state').textContent !== 'loading');
  expect(await page.textContent('#state'), 'the probe loads under the page\'s policy').toBe('ready');
}

// One call into the probe. An answer that starts with "!" is a refusal.
const run = (page, what, a = '', b = '') => page.evaluate(([what, a, b]) => globalThis.__probe.run(what, a, b), [what, a, b]);

// A context of its own, for a test that needs another time zone or another
// device. Its pages' errors are gathered like those of the test's own page.
async function another(browser, options, errors) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  return { context, page };
}

// ————— the page —————

test('the test page carries the policy of v2\'s own page', () => {
  const policy = file => /Content-Security-Policy" content="([^"]+)"/.exec(fs.readFileSync(path.join(REPO, file), 'utf8'))[1];
  expect(policy('tests/platform/index.html')).toBe(policy('shell/index.html'));
});

// ————— storage —————

test('storage: what is written is what is read, whatever the text, and other apps\' keys are listed and left alone', async ({ page, server, seen }) => {
  await open(page, server);
  await page.evaluate(() => {
    localStorage.setItem('exercises.log', '[{"t":1}]');
    localStorage.setItem('melodable.songs', 'not ours');
  });

  expect(await run(page, 'storage.read', 'probe.none'), 'a key that holds nothing').toBe('');
  expect(await run(page, 'storage.write', 'probe.a', 'one')).toBe('');
  expect(await run(page, 'storage.read', 'probe.a')).toBe('=one');
  expect(await page.evaluate(() => localStorage.getItem('probe.a')), 'it is in the browser\'s own storage').toBe('one');

  // Values that look like the probe's own marks, and one that is empty.
  for (const value of ['', '=', '!', '=!x', '!The browser refused', ' ', '\n', 'null', '\u0000']) {
    expect(await run(page, 'storage.write', 'probe.odd', value)).toBe('');
    expect(await run(page, 'storage.read', 'probe.odd'), JSON.stringify(value)).toBe('=' + value);
  }

  // Text that the classic app could have stored, through the module and back:
  // accents, a figure outside the basic plane, and half of one. The halves
  // are compared inside the page: a lone half does not survive the way out.
  const same = await page.evaluate(() => {
    const text = 'Elevação pélvica · 🏋️ · ' + '\ud83d' + ' · ' + '\udc00' + ' · \u2028 · ' + 'x'.repeat(200000);
    localStorage.setItem('exercises.note', text);
    const read = globalThis.__probe.run('storage.read', 'exercises.note');
    globalThis.__probe.run('storage.write', 'probe.copy', read.slice(1));
    return { read: read === '=' + text, written: localStorage.getItem('probe.copy') === text, length: text.length };
  });
  expect(same, 'every character survives the way into Kotlin and back').toEqual({ read: true, written: true, length: same.length });

  const keys = (await run(page, 'storage.keys')).split('\n').sort();
  expect(keys, 'every key at the address, also other apps\'').toEqual(['exercises.log', 'exercises.note', 'melodable.songs', 'probe.a', 'probe.copy', 'probe.odd']);

  expect(await run(page, 'storage.remove', 'probe.a')).toBe('');
  expect(await run(page, 'storage.read', 'probe.a')).toBe('');
  expect(await run(page, 'storage.remove', 'probe.a'), 'removing what is not there is no error').toBe('');
  expect(await page.evaluate(() => [localStorage.getItem('exercises.log'), localStorage.getItem('melodable.songs')]), 'nothing else was touched')
    .toEqual(['[{"t":1}]', 'not ours']);
  expect(await run(page, 'storage.refusal'), 'this browser keeps things').toBe('');
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('storage: a store that is full refuses the write, says so, and the core notes which key', async ({ page, server, seen }) => {
  await open(page, server);
  // Fill it for real, down to the last character.
  const filled = await page.evaluate(() => {
    let n = 0, characters = 0;
    for (let size = 1 << 20; size >= 1; size >>= 1) {
      for (;;) {
        try { localStorage.setItem('fill.' + n, 'x'.repeat(size)); n++; characters += size; } catch { break; }
        if (n > 4000) throw new Error('this browser\'s storage has no end');
      }
    }
    return { n, characters };
  });
  expect(filled.characters, 'the browser allows a few million characters').toBeGreaterThan(1_000_000);

  const refused = await run(page, 'storage.write', 'probe.full', 'yy');
  expect(refused, 'the write is refused, in the browser\'s words').toMatch(/^!The browser refused to write "probe\.full": QuotaExceededError: /);
  expect(await run(page, 'storage.read', 'probe.full'), 'and nothing was written').toBe('');
  // Reading, listing and removing still work.
  expect(await run(page, 'storage.read', 'fill.0')).toMatch(/^=x+$/);
  expect((await run(page, 'storage.keys')).split('\n').length).toBe(filled.n);
  expect(await run(page, 'storage.refusal'), 'a full store is not a store that is refused').toBe('');

  // The core's own store on top: the write fails, and it says which key.
  expect(await run(page, 'store.failed', 'probe.', '"a text that does not fit any more"')).toBe('probe');
  expect(await page.evaluate(() => localStorage.getItem('probe.probe'))).toBeNull();

  // With room again, the same write goes through and the note is taken back.
  await page.evaluate(() => { for (const key of Object.keys(localStorage)) if (key.startsWith('fill.')) localStorage.removeItem(key); });
  expect(await run(page, 'storage.write', 'probe.full', 'yy')).toBe('');
  expect(await run(page, 'store.failed', 'probe.', '"a text that fits"')).toBe('');
  expect(await page.evaluate(() => localStorage.getItem('probe.probe'))).toBe('"a text that fits"');
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('storage: a browser that keeps nothing for the site is told apart, and nothing is thrown at the page', async ({ page, server, seen }) => {
  // What a browser does with a site's data blocked: every look at localStorage throws.
  await page.addInitScript(() => {
    const no = () => { throw new DOMException('The operation is insecure.', 'SecurityError'); };
    for (const name of ['getItem', 'setItem', 'removeItem', 'key']) Storage.prototype[name] = no;
    Object.defineProperty(Storage.prototype, 'length', { get: no, configurable: true });
  });
  await open(page, server);
  expect(await run(page, 'storage.refusal')).toBe('SecurityError: The operation is insecure.');
  expect(await run(page, 'storage.read', 'exercises.log')).toBe('!The browser refused to read "exercises.log": SecurityError: The operation is insecure.');
  expect(await run(page, 'storage.write', 'probe.a', '1')).toBe('!The browser refused to write "probe.a": SecurityError: The operation is insecure.');
  expect(await run(page, 'storage.remove', 'probe.a')).toBe('!The browser refused to remove "probe.a": SecurityError: The operation is insecure.');
  expect(await run(page, 'storage.keys')).toBe('!The browser refused to list what is stored: SecurityError: The operation is insecure.');
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('storage: a key that goes while the keys are listed is left out, and a listing refused half way is a refusal', async ({ page, server, seen }) => {
  await open(page, server);
  await page.evaluate(() => { for (const key of ['probe.a', 'probe.b', 'probe.c', 'probe.d']) localStorage.setItem(key, '1'); });
  // Another tab removes a key between the count and the look: the browser has nothing at the last place then.
  await page.evaluate(() => {
    const key = Storage.prototype.key;
    globalThis.__key = key;
    Storage.prototype.key = function (i) { return i === 1 ? null : key.call(this, i > 1 ? i - 1 : i); };
  });
  const expected = await page.evaluate(() => [globalThis.__key.call(localStorage, 0), globalThis.__key.call(localStorage, 1), globalThis.__key.call(localStorage, 2)].sort());
  expect((await run(page, 'storage.keys')).split('\n').sort(), 'the keys after the gap are listed all the same').toEqual(expected);

  await page.evaluate(() => {
    Storage.prototype.key = function (i) { if (i === 2) throw new DOMException('The operation is insecure.', 'SecurityError'); return globalThis.__key.call(this, i); };
  });
  expect(await run(page, 'storage.keys'), 'half a list is not handed out as the list').toBe('!The browser refused to list what is stored: SecurityError: The operation is insecure.');
  await page.evaluate(() => { Storage.prototype.key = globalThis.__key; });
  expect((await run(page, 'storage.keys')).split('\n').sort()).toEqual(['probe.a', 'probe.b', 'probe.c', 'probe.d']);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

// ————— the clock —————

test('the clock: the time is the browser\'s, and a day is the day the classic app would write, in any time zone', async ({ browser, server }) => {
  const errors = [];
  // West and east of Greenwich, with and without summer time, a quarter hour
  // off, and both ends of the date line.
  for (const timezoneId of ['America/Sao_Paulo', 'Europe/Lisbon', 'Asia/Kathmandu', 'Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Australia/Lord_Howe']) {
    const { context, page } = await another(browser, { timezoneId }, errors);
    await open(page, server);
    const found = await page.evaluate(async () => {
      const classic = await import('/exercises/js/store.js');
      const probe = globalThis.__probe;
      const now = [Date.now(), Number(probe.run('clock.now')), Date.now()];
      // Two years in steps of 97 minutes, which lands on every hour of the day
      // and passes every change of the clocks; then the edges.
      const moments = [];
      for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2028, 0, 1); t += 97 * 60 * 1000) moments.push(t);
      for (const day of [Date.UTC(2026, 11, 31), Date.UTC(2027, 0, 1), Date.UTC(2028, 1, 29)]) {
        for (let hour = -14; hour <= 14; hour++) for (const ms of [-1, 0, 1]) moments.push(day + hour * 3600000 + ms);
      }
      moments.push(0, -1, 1, 951782400000, 253402300799999, -62135596800000, 1e12, 8.64e15, -8.64e15);
      const differ = [];
      for (const t of moments) {
        const a = classic.localDate(t), b = probe.run('clock.day', String(t));
        if (a !== b) differ.push([t, a, b]);
      }
      return { now, compared: moments.length, differ: differ.slice(0, 5), today: [classic.localDate(), probe.run('store.today', 'probe.')] };
    });
    expect(found.now[1], 'the time is Date.now()').toBeGreaterThanOrEqual(found.now[0]);
    expect(found.now[1]).toBeLessThanOrEqual(found.now[2]);
    expect(found.compared).toBeGreaterThan(10000);
    expect(found.differ, `in ${timezoneId}, every day reads as the classic app's localDate`).toEqual([]);
    expect(found.today[1], 'and today is today').toBe(found.today[0]);
    await context.close();
  }
  expect(errors, 'no page errors').toEqual([]);
});

test('time passes in steps until it is told to stop', async ({ page, server, seen }) => {
  await open(page, server);
  await run(page, 'tick.start', '20');
  await until(page, () => Number(globalThis.__probe.run('tick.count')) >= 5);
  await run(page, 'tick.stop');
  const stopped = Number(await run(page, 'tick.count'));
  await sleep(200);
  expect(Number(await run(page, 'tick.count')), 'no call after the stop').toBe(stopped);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

// ————— the page's coming and going —————

test('the page: leaving the screen, closing and coming back are each said, and nothing else is', async ({ page, server, seen }) => {
  await page.addInitScript(steeredWakeLock);
  await open(page, server);
  const told = () => run(page, 'page.told');
  expect([await run(page, 'page.inView'), await told()], 'in view, and nothing has happened yet').toEqual(['true', '']);

  await steer(page, 'show', false);
  expect([await run(page, 'page.inView'), await told()], 'out of view').toEqual(['false', 'away']);
  await steer(page, 'show', true);
  expect([await run(page, 'page.inView'), await told()]).toEqual(['true', 'back']);

  // Closed, or left for another page: said too, also when it was out of view already.
  await page.evaluate(() => globalThis.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false })));
  expect(await told(), 'closed while in view').toBe('away');
  await steer(page, 'show', false);
  await page.evaluate(() => globalThis.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
  expect(await told(), 'out of view, then put away: said twice, as the classic app has it').toBe('away away');

  // Brought back whole by the browser, which does not always say "visible" again.
  await page.evaluate(() => { globalThis.__wake.visible = true; globalThis.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); });
  expect(await told(), 'back from the browser\'s back and forward cache').toBe('back');
  // A page that is shown for the first time, or shown while it is hidden, is not back.
  await page.evaluate(() => globalThis.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false })));
  await page.evaluate(() => { globalThis.__wake.visible = false; globalThis.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); globalThis.__wake.visible = true; });
  // Other things that happen to a page are not its coming or going.
  await page.evaluate(() => { for (const kind of ['focus', 'blur', 'resize', 'online', 'offline']) globalThis.dispatchEvent(new Event(kind)); });
  expect(await told()).toBe('');
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

// ————— the device —————

const DEVICES = [
  ['iPhone', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1' }, 5],
  // An iPad says it is a Mac. Its touch screen gives it away.
  ['iPad', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Safari/605.1.15' }, 5],
  ['Mac', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Safari/605.1.15' }, 0],
  ['Android phone', { userAgent: 'Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36' }, 5],
  ['Android tablet', { userAgent: 'Mozilla/5.0 (Linux; Android 16; Pixel Tablet) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36' }, 10],
  ['Windows PC', { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36' }, 0],
  ['Linux', { userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36' }, 0],
  ['This device', { userAgent: 'SomethingElse/1.0' }, 0],
];

test('the device: it is called what the classic app calls it, and gets an id of the classic app\'s make', async ({ browser, server }) => {
  const errors = [];
  for (const [name, options, touchPoints] of DEVICES) {
    const { context, page } = await another(browser, options, errors);
    await page.addInitScript(n => Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => n, configurable: true }), touchPoints);
    await open(page, server);
    const found = await page.evaluate(async () => {
      const classic = await import('/exercises/js/store.js');
      const probe = globalThis.__probe;
      const stored = JSON.parse(probe.run('store.device', 'probe.'));
      return {
        classic: classic.device(), name: probe.run('device.name'), ids: [probe.run('device.id'), probe.run('device.id')],
        lengths: Array.from({ length: 200 }, () => probe.run('device.id').length),
        stored, text: localStorage.getItem('probe.device'), again: JSON.parse(probe.run('store.device', 'probe.')), now: Date.now(),
      };
    });
    expect(found.name, `${name}: the name`).toBe(name);
    expect(found.classic.name, 'which is the classic app\'s own answer here').toBe(name);
    // The time in base 36, which is eight characters until the year 2059, then
    // up to six random ones. The classic app's own id is held to the same.
    for (const id of [found.classic.id, ...found.ids, found.stored.id]) {
      expect(id).toMatch(/^[0-9a-z]{9,14}$/);
      expect(Math.abs(parseInt(id.slice(0, 8), 36) - found.now), `${id} starts with the time`).toBeLessThan(5000);
    }
    expect(found.ids[0].slice(8), 'and no two end alike').not.toBe(found.ids[1].slice(8));
    // Six random characters, but for the one random number in very many that is written with fewer.
    expect(found.lengths.filter(length => length === 14).length, 'eight characters of time and six random ones').toBeGreaterThan(190);
    expect(Math.max(...found.lengths)).toBe(14);
    // The core's store keeps what the ports gave it, in the classic app's shape, and keeps it.
    expect(found.text).toBe(JSON.stringify({ id: found.stored.id, name }));
    expect(found.again).toEqual(found.stored);
    await context.close();
  }
  expect(errors, 'no page errors').toEqual([]);
});

// ————— the core on this browser, beside the classic app —————

test('a set logged through the core is stored as the classic app stores it, to the character', async ({ browser, server }) => {
  const errors = [];
  // Half a second before midnight in São Paulo, which is already tomorrow in
  // Greenwich: the day in a set is the device's own.
  const { context, page } = await another(browser, { timezoneId: 'America/Sao_Paulo' }, errors);
  await page.clock.setFixedTime(new Date('2026-12-20T02:59:59.500Z'));
  await open(page, server);
  const found = await page.evaluate(async () => {
    const classic = await import('/exercises/js/store.js');
    const probe = globalThis.__probe;
    const sets = [
      [3, { ex: 'supino-reto', mode: 'reps', v: 30, w: 22.5 }],
      [1, { ex: 'pigeon', mode: 'time', v: 60, side: 'L' }],
      [2, { ex: 'elevação', mode: 'reps', v: 1e21, w: 0.1 + 0.2, routine: true, note: 'São Paulo · 🏋️' }],
    ];
    classic.init();
    const answers = [probe.run('store.init', 'exv2.data.')];
    for (const [n, entry] of sets) {
      classic.logSets(entry, n);
      answers.push(probe.run('store.log', 'exv2.data.', n + ' ' + JSON.stringify(entry)));
    }
    return {
      answers,
      log: [localStorage.getItem('exercises.log'), localStorage.getItem('exv2.data.log')],
      v: [localStorage.getItem('exercises.v'), localStorage.getItem('exv2.data.v')],
      keys: Object.keys(localStorage).sort(),
    };
  });
  expect(found.answers, 'nothing was refused').toEqual(['', '', '', '']);
  expect(found.log[0].length, 'the classic app wrote six sets').toBeGreaterThan(400);
  expect(found.log[0]).toContain('"d":"2026-12-19"');
  expect(found.log[1], 'the same text under the preview\'s own key').toBe(found.log[0]);
  expect(found.v).toEqual(['1', '1']);
  expect(found.keys, 'each app under its own prefix, and nothing besides').toEqual(['exercises.log', 'exercises.v', 'exv2.data.log', 'exv2.data.v']);
  await context.close();
  expect(errors, 'no page errors').toEqual([]);
});

// ————— sound —————

// Web Audio as far as a chime uses it, written down call by call. Runs in the
// page before anything else does.
//
// Its clock stands still unless something moves it. `chime` below moves it on
// after each chime, as a clock in working order would have moved. `passes` is
// what every look at it adds, and `mends` says what stopping and starting does
// for it: 'for good' sets it going, 'for a moment' moves it on once.
function recordingAudio(start) {
  const made = globalThis.__audio = {
    contexts: 0, resumes: 0, suspends: 0, tones: [], handed: [], state: start.state, time: start.time, wakes: start.wakes,
    passes: 0, mends: start.mends || false, stopped: false,
  };
  const param = log => ({
    set value(v) { log.push(['value', v]); },
    setValueAtTime(v, t) { log.push(['set', v, t]); },
    exponentialRampToValueAtTime(v, t) { log.push(['ramp', v, t]); },
  });
  class Recording {
    constructor() { made.contexts++; this.destination = { is: 'the speaker' }; }
    get state() { return made.state; }
    get currentTime() { if (made.state === 'running') made.time += made.passes; return made.time; }
    suspend() { made.suspends++; made.state = 'suspended'; made.stopped = true; return Promise.resolve(); }
    resume() {
      made.resumes++;
      if (made.wakes) {
        made.state = 'running';
        if (made.stopped && made.mends === 'for good') made.passes = 0.001;
        if (made.stopped && made.mends === 'for a moment') made.time += 0.5;
      }
      made.stopped = false;
      return Promise.resolve();
    }
    createOscillator() {
      const tone = { frequency: [], type: null, into: null, start: null, stop: [], disconnected: 0, gain: null, gainInto: null, gainDisconnected: 0 };
      // When it was handed over, by the page's clock. Not part of the tone: kept apart from what is compared.
      made.handed.push(performance.now());
      made.tones.push(tone);
      return {
        frequency: param(tone.frequency),
        set type(v) { tone.type = v; },
        connect(node) { tone.into = node.is; return node; },
        start(t) { tone.start = t; },
        stop(t) { tone.stop.push(t === undefined ? 'now' : t); },
        disconnect() { tone.disconnected++; },
      };
    }
    createGain() {
      const tone = made.tones[made.tones.length - 1];
      tone.gain = [];
      return { is: 'a gain', gain: param(tone.gain), connect(node) { tone.gainInto = node.is; return node; }, disconnect() { tone.gainDisconnected++; } };
    }
  }
  globalThis.AudioContext = Recording;
  globalThis.webkitAudioContext = undefined;
}
const audio = page => page.evaluate(() => JSON.parse(JSON.stringify(globalThis.__audio)));
// A chime through the module, and then a second passes in the sound's clock,
// in one step: nothing can come between the two.
const chime = (page, notes) => page.evaluate(notes => {
  const answer = globalThis.__probe.run('sound.chime', notes);
  globalThis.__audio.time += 1;
  return answer;
}, notes);
const takenBack = tone => [tone.gainDisconnected, tone.disconnected, tone.stop.includes('now')];
// Waits until the module has counted this many chimes asked for, given up,
// and times the clock stood. What the module does a moment after a chime, it
// does on a timer of the page: a test waits for the outcome, not for the time.
const counted = (page, counts) => until(page, counts => globalThis.__probe.run('sound.counts') === counts, counts, 15000)
  .catch(async () => { expect(await run(page, 'sound.counts'), 'chimes asked for, given up, times the clock stood').toBe(counts); });

// The classic app's two functions that play a chime, as they stand in its
// source: the player's and the routine's.
function classicChimes() {
  const cut = (file, name) => {
    const found = new RegExp('^function ' + name + '\\(pattern\\) \\{\\n[\\s\\S]*?\\n\\}$', 'm').exec(fs.readFileSync(path.join(REPO, file), 'utf8'));
    if (!found) throw new Error(`${file} has no function ${name}(pattern) any more: read how it plays a chime now, and bring platform/ and this test in step`);
    return found[0];
  };
  return { chime: cut('js/app.js', 'chime'), beep: cut('js/routine.js', 'beep') };
}

test('sound: a chime is played tone for tone as the classic app plays it', async ({ page, server, seen }) => {
  await page.addInitScript(recordingAudio, { state: 'running', time: 5.3, wakes: true });
  await open(page, server);
  const source = classicChimes();
  // Every chime of the core: the player's two and the routine's three.
  const chimes = [[[660, 0.14], [880, 0.2]], [[660, 0.15], [880, 0.15], [1100, 0.3]], [[660, 0.14], [520, 0.18]], [[880, 0.16]]];
  for (const pattern of chimes) {
    const played = {};
    for (const [who, text] of Object.entries(source)) {
      await page.evaluate(() => { globalThis.__audio.tones = []; });
      // The routine keeps its context in a variable of its module. Here it is one of the function's own.
      await page.evaluate(`(() => { let audio; const play = (${text}); play(${JSON.stringify(pattern)}); })()`);
      played[who] = (await audio(page)).tones;
    }
    const time = (await page.evaluate(() => { globalThis.__audio.tones = []; return globalThis.__audio.time; }));
    expect(await chime(page, pattern.map(([hertz, seconds]) => hertz + '/' + seconds).join(' '))).toBe('');
    played.platform = (await audio(page)).tones;

    expect(played.chime.length, 'one tone for each note').toBe(pattern.length);
    expect(played.chime[0], 'the classic app\'s first tone, to be sure of what is compared').toMatchObject({
      type: 'sine', into: 'a gain', gainInto: 'the speaker', start: time + 0.02, frequency: [['value', pattern[0][0]]],
    });
    expect(played.beep, 'the classic app\'s two functions play alike').toEqual(played.chime);
    expect(played.platform, `${JSON.stringify(pattern)}: and the platform module plays what they play`).toEqual(played.chime);
  }
  // Past the moment at which the module looks whether the sound's clock moves.
  await sleep(600);
  const end = await audio(page);
  expect(end.tones.every(tone => tone.disconnected === 0 && tone.gainDisconnected === 0 && tone.stop.length === 1), 'no tone was taken back').toBe(true);
  expect([end.suspends, end.resumes], 'and sound in working order is left alone').toEqual([0, 0]);
  expect(await run(page, 'sound.state')).toBe('running');
  expect(await run(page, 'sound.counts'), 'four chimes, none given up, the clock never stood').toBe('4 0 0');
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('sound: asleep, it is woken by the next touch, and a chime that cannot sound within a second is dropped', async ({ page, server, seen }) => {
  await page.addInitScript(recordingAudio, { state: 'suspended', time: 0, wakes: false });
  await open(page, server);
  expect(await run(page, 'sound.state'), 'no sound is made ready before it is asked for').toBe('none');
  expect((await audio(page)).contexts).toBe(0);
  await page.click('#tap');
  expect((await audio(page)).contexts, 'nor by a touch alone').toBe(0);

  // A chime while the browser keeps the sound asleep.
  const asked = Date.now();
  expect(await run(page, 'sound.chime', '660/0.14 880/0.2')).toBe('');
  let a = await audio(page);
  expect([a.contexts, a.tones.length, a.resumes], 'it was asked to wake, and the tones are with the browser').toEqual([1, 2, 1]);
  expect(await run(page, 'sound.state')).toBe('suspended');
  expect(await run(page, 'sound.prime'), 'asked whether it is ready, it says no').toBe('false');
  await counted(page, '1 1 0');
  expect(Date.now() - asked, 'given up after a second, not before').toBeGreaterThan(950);
  a = await audio(page);
  expect(a.tones.map(takenBack), 'after a second both tones are taken back').toEqual([[1, 1, true], [1, 1, true]]);

  // A touch wakes it, and the next chime sounds.
  await page.evaluate(() => { globalThis.__audio.wakes = true; });
  await page.click('#tap');
  expect(await run(page, 'sound.state'), 'the touch woke it').toBe('running');
  expect(await run(page, 'sound.prime'), 'and now it says yes').toBe('true');
  a = await audio(page);
  expect(a.resumes).toBeGreaterThanOrEqual(2);
  expect(await chime(page, '880/0.16')).toBe('');
  await sleep(1300);
  a = await audio(page);
  expect(a.contexts, 'one context for the page').toBe(1);
  expect([a.tones.length, a.tones[2].gainDisconnected, a.tones[2].stop], 'and this chime stays').toEqual([3, 0, [0.02 + 0.16 + 0.02]]);

  // A browser that wakes within the second: the chime stays too.
  // The page's own timer wakes it, so that it is woken before the module looks, however busy the machine.
  expect(await page.evaluate(() => {
    const made = globalThis.__audio;
    made.state = 'suspended';
    made.wakes = false;
    const answer = globalThis.__probe.run('sound.chime', '520/0.18');
    setTimeout(() => { made.state = 'running'; made.time += 1; }, 300);
    return answer;
  })).toBe('');
  await sleep(1300);
  a = await audio(page);
  expect([a.tones.length, a.tones[3].gainDisconnected, a.tones[3].disconnected], 'a chime that started late within the second is left alone').toEqual([4, 0, 0]);
  expect(await run(page, 'sound.counts'), 'three chimes, and only the first was given up').toBe('3 1 0');
  expect(a.suspends, 'sound that sleeps is never stopped').toBe(0);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('sound: taken away by the device, it is asked for at every touch and when the page is back in view', async ({ page, server, seen }) => {
  await page.addInitScript(recordingAudio, { state: 'running', time: 2, wakes: false });
  await page.addInitScript(steeredWakeLock);
  await open(page, server);
  // Sound is asked for more than once, as it will be: each touch is still heard once.
  expect(await chime(page, '880/0.16')).toBe('');
  expect(await run(page, 'sound.prime')).toBe('true');
  expect(await chime(page, '660/0.14 880/0.2')).toBe('');
  expect(await run(page, 'sound.prime')).toBe('true');
  // The routine's chime goes through the same sound as the player's: one for the page.
  expect(await page.evaluate(() => { const answer = globalThis.__probe.run('sound.chime', '880/0.16', 'routine'); globalThis.__audio.time += 1; return answer; })).toBe('');
  expect((await audio(page)).contexts, 'one sound for the page, whoever chimes').toBe(1);
  expect(await run(page, 'sound.counts')).toBe('3 0 0');
  expect((await audio(page)).resumes, 'running: there is nothing to wake').toBe(0);

  // What each kind of touch, and the page coming back, does for sound in each state.
  const asked = (state, how) => page.evaluate(([state, how]) => {
    const made = globalThis.__audio;
    made.state = state;
    const before = made.resumes;
    if (how === 'out of view') globalThis.__wake.show(false);
    else if (how === 'back in view') globalThis.__wake.show(true);
    else if (how === 'back whole') globalThis.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    else document.body.dispatchEvent(new Event(how, { bubbles: true }));
    return made.resumes - before;
  }, [state, how]);
  // "suspended" is sound that waits for a touch. "interrupted" is sound that
  // the device took: a call, another app, the page leaving the screen.
  for (const state of ['suspended', 'interrupted']) {
    for (const how of ['pointerdown', 'pointerup', 'touchend', 'keydown']) expect(await asked(state, how), `${state}, ${how}`).toBe(1);
    expect(await asked(state, 'out of view'), `${state}, the page leaves`).toBe(0);
    expect(await asked(state, 'back in view'), `${state}, the page is back`).toBe(1);
    expect(await asked(state, 'back whole'), `${state}, the browser brings the page back as it left it`).toBe(1);
  }
  // Sound that runs, and sound that was closed for good, are left alone.
  for (const state of ['running', 'closed']) {
    for (const how of ['pointerdown', 'pointerup', 'touchend', 'keydown', 'out of view', 'back in view', 'back whole']) expect(await asked(state, how), `${state}, ${how}`).toBe(0);
  }
  // Something else on the page that is no touch asks for nothing.
  for (const how of ['pointermove', 'scroll', 'keyup']) expect(await asked('suspended', how), how).toBe(0);
  expect((await audio(page)).suspends).toBe(0);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('sound: running by its own account while no time passes in it, it is stopped and started, and the chime played once more', async ({ page, server, seen }) => {
  // Safari on a phone, back from the background (WebKit bug 263627): the
  // sound says "running", its clock stands, and what it is given sounds
  // whenever the clock moves on again. Stopping and starting it sets it going.
  await page.addInitScript(recordingAudio, { state: 'running', time: 7, wakes: true, mends: 'for good' });
  await open(page, server);

  // The clock stands. A chime is with the browser, and nothing has happened yet.
  expect(await run(page, 'sound.chime', '660/0.14 520/0.18')).toBe('');
  let a = await audio(page);
  expect([a.tones.length, a.suspends, a.resumes, a.tones[0].start]).toEqual([2, 0, 0, 7 + 0.02]);
  await counted(page, '1 0 1');
  await until(page, () => globalThis.__audio.tones.length === 4, undefined, 15000);
  // Past the look at the clock that follows the second playing.
  await sleep(700);
  a = await audio(page);
  expect([a.suspends, a.resumes], 'stopped once and started once').toEqual([1, 1]);
  expect(a.tones.slice(0, 2).map(takenBack), 'what was given to the standing clock is taken back').toEqual([[1, 1, true], [1, 1, true]]);
  expect(a.tones.length, 'and the chime is played once more, by the clock as it runs now').toBe(4);
  expect(a.tones[2].start).toBeGreaterThan(7);
  // 0.3 s until the look at the clock and 0.4 s for the stop and start. The
  // upper limit is wide: a busy machine is late with a page's timers.
  const late = a.handed[2] - a.handed[0];
  expect(late, 'played again 0.7 s after it was asked for').toBeGreaterThan(690);
  expect(late, 'and not much later').toBeLessThan(2500);
  const shape = (tone, from) => ({
    type: tone.type, into: tone.into, gainInto: tone.gainInto, frequency: tone.frequency,
    // The stop it was given at first. One that was taken back has a second.
    start: +(tone.start - from).toFixed(9), stop: +(tone.stop[0] - from).toFixed(9),
    gain: tone.gain.map(([how, value, t]) => [how, value, +(t - from).toFixed(9)]),
  });
  expect([shape(a.tones[2], a.tones[2].start), shape(a.tones[3], a.tones[2].start)], 'tone for tone as it was first asked for')
    .toEqual([shape(a.tones[0], a.tones[0].start), shape(a.tones[1], a.tones[0].start)]);
  expect(a.tones.slice(2).map(takenBack), 'and this time it stays').toEqual([[0, 0, false], [0, 0, false]]);
  expect(await run(page, 'sound.counts'), 'one chime, not given up, the clock stood once').toBe('1 0 1');

  // Stopping and starting moves the clock on and it stands again: the chime
  // is played once more, once, and then given up.
  await page.evaluate(() => { const made = globalThis.__audio; made.passes = 0; made.mends = 'for a moment'; made.tones = []; });
  expect(await run(page, 'sound.chime', '880/0.16')).toBe('');
  await counted(page, '2 1 3');
  await sleep(900);
  a = await audio(page);
  expect(a.tones.map(takenBack), 'two tries, both taken back, and no third').toEqual([[1, 1, true], [1, 1, true]]);
  expect([a.suspends, a.resumes]).toEqual([3, 3]);
  expect(await run(page, 'sound.counts')).toBe('2 1 3');

  // Stopping and starting does nothing for it: the chime is given up, and nothing is played late.
  await page.evaluate(() => { const made = globalThis.__audio; made.mends = false; made.tones = []; });
  expect(await run(page, 'sound.chime', '880/0.16')).toBe('');
  await counted(page, '3 2 4');
  await sleep(600);
  a = await audio(page);
  expect(a.tones.map(takenBack)).toEqual([[1, 1, true]]);
  expect([a.suspends, a.resumes]).toEqual([4, 4]);
  expect(await run(page, 'sound.counts')).toBe('3 2 4');

  // And once time passes in it again, a chime is a chime.
  await page.evaluate(() => { globalThis.__audio.tones = []; });
  expect(await chime(page, '880/0.16')).toBe('');
  await sleep(600);
  a = await audio(page);
  expect([a.tones.map(takenBack), a.suspends]).toEqual([[[0, 0, false]], 4]);
  expect(await run(page, 'sound.counts')).toBe('4 2 4');
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

for (const [how, without] of [
  ['has no sound', () => { globalThis.AudioContext = undefined; globalThis.webkitAudioContext = undefined; }],
  ['refuses to make sound', () => { globalThis.AudioContext = class { constructor() { throw new Error('no audio device'); } }; globalThis.webkitAudioContext = undefined; }],
  ['has sound that breaks at every call', () => {
    const broken = new Proxy({}, { get: (_, name) => (name === 'state' ? 'running' : name === 'currentTime' ? 1 : () => { throw new Error('broken'); }) });
    globalThis.AudioContext = function () { return broken; };
    globalThis.webkitAudioContext = undefined;
  }],
]) {
  test(`sound: a browser that ${how} stays silent and nothing is thrown`, async ({ page, server, seen }) => {
    await page.addInitScript(without);
    await open(page, server);
    expect(await run(page, 'sound.chime', '660/0.14 880/0.2')).toBe('');
    await page.click('#tap');
    expect(await run(page, 'sound.chime', '880/0.16')).toBe('');
    await sleep(1200);
    expect(['none', 'running']).toContain(await run(page, 'sound.state'));
    expect.soft(seen.errors, 'no page errors').toEqual([]);
  });
}

// ————— vibration —————

test('vibration: the pattern reaches the browser as it is, and a device without vibration is left in peace', async ({ page, server, seen }) => {
  await page.addInitScript(() => {
    globalThis.__vibrated = [];
    Navigator.prototype.vibrate = function (pattern) { globalThis.__vibrated.push(pattern); return true; };
  });
  await open(page, server);
  // Every pattern the core asks for.
  for (const pattern of ['8', '12', '20', '30', '40', '70,60,70', '80,80,160', '60,60,60', '80,80,80,80,200']) expect(await run(page, 'haptics.vibrate', pattern)).toBe('');
  expect(await page.evaluate(() => globalThis.__vibrated)).toEqual([[8], [12], [20], [30], [40], [70, 60, 70], [80, 80, 160], [60, 60, 60], [80, 80, 80, 80, 200]]);
  expect(await run(page, 'haptics.vibrate', ''), 'no pattern, no call').toBe('');
  expect(await page.evaluate(() => globalThis.__vibrated.length)).toBe(9);

  // An iPhone has no such function, and some browsers refuse the call.
  await page.evaluate(() => { Navigator.prototype.vibrate = undefined; });
  expect(await run(page, 'haptics.vibrate', '70,60,70')).toBe('');
  await page.evaluate(() => { Navigator.prototype.vibrate = () => { throw new Error('not allowed'); }; });
  expect(await run(page, 'haptics.vibrate', '70,60,70')).toBe('');
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

// ————— the screen staying on —————

// The browser's wake lock, handed out and taken back by the test. Runs in the
// page before anything else does.
function steeredWakeLock() {
  const made = globalThis.__wake = { requests: [], waiting: [], locks: [], visible: true, late: false, unsaid: [] };
  const wakeLock = {
    request(kind) {
      made.requests.push(kind);
      return new Promise((grant, refuse) => made.waiting.push({
        grant() {
          const lock = new EventTarget();
          lock.released = false;
          lock.release = () => {
            if (!lock.released) {
              lock.released = true;
              // A browser says so a moment later. `late` keeps the word back until the test lets it go.
              if (made.late) made.unsaid.push(lock); else lock.dispatchEvent(new Event('release'));
            }
            return Promise.resolve();
          };
          made.locks.push(lock);
          grant(lock);
        },
        refuse(name) { refuse(new DOMException('The request is not allowed.', name)); },
      }));
    },
  };
  Object.defineProperty(Navigator.prototype, 'wakeLock', { get: () => wakeLock, configurable: true });
  Object.defineProperty(Document.prototype, 'visibilityState', { get: () => (made.visible ? 'visible' : 'hidden'), configurable: true });
  made.show = visible => { made.visible = visible; document.dispatchEvent(new Event('visibilitychange')); };
  // What the next one in line gets, and the browser taking a lock back.
  made.grant = () => made.waiting.shift().grant();
  made.refuse = name => made.waiting.shift().refuse(name);
  made.takeBack = i => made.locks[i].release();
  // Taken back and nothing said: no event, only the lock's own word for it.
  made.vanish = i => { made.locks[i].released = true; };
  made.keepBack = late => { made.late = late; };
  made.say = () => { for (const lock of made.unsaid.splice(0)) lock.dispatchEvent(new Event('release')); };
}
const wake = page => page.evaluate(() => ({
  requests: globalThis.__wake.requests.length, waiting: globalThis.__wake.waiting.length,
  held: globalThis.__wake.locks.map(lock => !lock.released), state: globalThis.__probe.run('wake.state'),
}));
const steer = (page, what, arg) => page.evaluate(([what, arg]) => { globalThis.__wake[what](arg); }, [what, arg]);

test('the screen stays on for as long as the core wants it, whatever the browser does with its lock meanwhile', async ({ page, server, seen }) => {
  await page.addInitScript(steeredWakeLock);
  await open(page, server);
  expect(await wake(page), 'nothing is asked before the core asks').toEqual({ requests: 0, waiting: 0, held: [], state: 'off' });

  // Asked once, however often the core says so.
  await run(page, 'wake.acquire');
  await run(page, 'wake.acquire');
  expect(await wake(page)).toEqual({ requests: 1, waiting: 1, held: [], state: 'asking' });
  await steer(page, 'grant');
  await run(page, 'wake.acquire');
  expect(await wake(page), 'one lock, held').toEqual({ requests: 1, waiting: 0, held: [true], state: 'held' });
  expect(await page.evaluate(() => globalThis.__wake.requests[0])).toBe('screen');

  // The browser takes it back while the page is in view (a low battery, say): asked for again.
  await steer(page, 'takeBack', 0);
  expect(await wake(page)).toEqual({ requests: 2, waiting: 1, held: [false], state: 'asking' });
  await steer(page, 'grant');
  expect(await wake(page)).toEqual({ requests: 2, waiting: 0, held: [false, true], state: 'held' });

  // The page leaves the screen: the browser takes the lock, and none is asked for until the page is back.
  await steer(page, 'show', false);
  await steer(page, 'takeBack', 1);
  expect(await wake(page), 'out of view: waiting, not asking').toEqual({ requests: 2, waiting: 0, held: [false, false], state: 'waiting' });
  await run(page, 'wake.acquire');
  expect((await wake(page)).requests, 'also if the core asks again meanwhile').toBe(2);
  await steer(page, 'show', true);
  expect(await wake(page), 'back in view: asked for again').toEqual({ requests: 3, waiting: 1, held: [false, false], state: 'asking' });
  await steer(page, 'grant');
  expect((await wake(page)).state).toBe('held');

  // The core no longer wants it: given back, and coming back into view asks for nothing.
  await run(page, 'wake.release');
  expect(await wake(page)).toEqual({ requests: 3, waiting: 0, held: [false, false, false], state: 'off' });
  await run(page, 'wake.release');
  await steer(page, 'show', false);
  await steer(page, 'show', true);
  expect(await wake(page), 'nothing is asked for a screen that may switch off').toEqual({ requests: 3, waiting: 0, held: [false, false, false], state: 'off' });

  // Wanted, and no longer wanted before the browser has answered: the lock is given back as it arrives.
  await run(page, 'wake.acquire');
  await run(page, 'wake.release');
  expect(await wake(page)).toEqual({ requests: 4, waiting: 1, held: [false, false, false], state: 'off' });
  await steer(page, 'grant');
  expect(await wake(page), 'a lock that comes too late goes straight back').toEqual({ requests: 4, waiting: 0, held: [false, false, false, false], state: 'off' });

  // No longer wanted and wanted again before the answer: the one request serves, and the lock is kept.
  await run(page, 'wake.acquire');
  await run(page, 'wake.release');
  await run(page, 'wake.acquire');
  expect((await wake(page)).requests).toBe(5);
  await steer(page, 'grant');
  expect(await wake(page)).toEqual({ requests: 5, waiting: 0, held: [false, false, false, false, true], state: 'held' });
  await run(page, 'wake.release');

  // Refused: it says why, and asks again the next time the core asks or the page comes back.
  await run(page, 'wake.acquire');
  await steer(page, 'refuse', 'NotAllowedError');
  expect(await wake(page)).toMatchObject({ requests: 6, waiting: 0, state: 'refused (NotAllowedError)' });
  await run(page, 'wake.acquire');
  expect(await wake(page)).toMatchObject({ requests: 7, waiting: 1, state: 'asking' });
  await steer(page, 'refuse', 'NotAllowedError');
  await steer(page, 'show', false);
  await steer(page, 'show', true);
  expect(await wake(page)).toMatchObject({ requests: 8, waiting: 1, state: 'asking' });
  await steer(page, 'grant');
  expect((await wake(page)).state).toBe('held');

  // The browser takes the lock back and says nothing. It is found out when
  // the page is back in view. (The classic app's routine does not ask again
  // after the page was away: it still holds the old lock, released. M1.md.)
  let before = (await wake(page)).requests;
  await steer(page, 'vanish', (await wake(page)).held.length - 1);
  expect(await wake(page), 'no lock is counted as held on its word alone').toMatchObject({ requests: before, waiting: 0, state: 'taken back' });
  await steer(page, 'show', false);
  expect((await wake(page)).state).toBe('waiting');
  await steer(page, 'show', true);
  expect(await wake(page)).toMatchObject({ requests: before + 1, waiting: 1, state: 'asking' });
  await steer(page, 'grant');
  expect((await wake(page)).state).toBe('held');
  // Or when the core next asks.
  await steer(page, 'vanish', (await wake(page)).held.length - 1);
  await run(page, 'wake.acquire');
  expect(await wake(page)).toMatchObject({ requests: before + 2, waiting: 1, state: 'asking' });
  await steer(page, 'grant');
  expect((await wake(page)).state).toBe('held');
  // Given back by the core, a lock like that is not released a second time, and nothing is asked.
  await steer(page, 'vanish', (await wake(page)).held.length - 1);
  await run(page, 'wake.release');
  expect(await wake(page)).toMatchObject({ requests: before + 2, waiting: 0, state: 'off' });

  // One timer ends and the next begins: the lock is given back and asked for
  // again at once, and the browser's word that the first one is gone arrives
  // after the second was handed out. That word is about the first.
  await run(page, 'wake.acquire');
  await steer(page, 'grant');
  before = (await wake(page)).requests;
  await steer(page, 'keepBack', true);
  await run(page, 'wake.release');
  await run(page, 'wake.acquire');
  await steer(page, 'grant');
  expect(await wake(page)).toMatchObject({ requests: before + 1, waiting: 0, state: 'held' });
  await steer(page, 'say');
  await steer(page, 'keepBack', false);
  expect(await wake(page), 'the second lock is kept, and none is asked for').toMatchObject({ requests: before + 1, waiting: 0, state: 'held' });
  expect((await wake(page)).held.slice(-2)).toEqual([false, true]);
  await run(page, 'wake.release');
  expect((await wake(page)).held.slice(-2)).toEqual([false, false]);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('the screen: the player and the routine each have their say, and it stays on until both have let go', async ({ page, server, seen }) => {
  await page.addInitScript(steeredWakeLock);
  await open(page, server);
  // The routine runs. An exercise is opened and its timer started: one lock serves both.
  await run(page, 'wake.acquire', 'routine');
  await steer(page, 'grant');
  await run(page, 'wake.acquire', 'player');
  expect(await wake(page), 'no second lock is asked for').toEqual({ requests: 1, waiting: 0, held: [true], state: 'held' });
  // The player is closed, and closed again: the routine still runs, and the screen stays on.
  await run(page, 'wake.release', 'player');
  await run(page, 'wake.release', 'player');
  expect(await wake(page), 'the player letting go takes nothing from the routine').toEqual({ requests: 1, waiting: 0, held: [true], state: 'held' });
  // The browser takes the lock while one of the two still wants it: asked for again.
  await steer(page, 'takeBack', 0);
  expect(await wake(page)).toEqual({ requests: 2, waiting: 1, held: [false], state: 'asking' });
  await steer(page, 'grant');
  // The routine ends: now the screen may switch off.
  await run(page, 'wake.release', 'routine');
  expect(await wake(page)).toEqual({ requests: 2, waiting: 0, held: [false, false], state: 'off' });

  // The other way round, and with the player asking at every timer as it does.
  await run(page, 'wake.acquire', 'player');
  await run(page, 'wake.acquire', 'player');
  await run(page, 'wake.acquire', 'routine');
  await run(page, 'wake.acquire', 'player');
  await steer(page, 'grant');
  expect(await wake(page)).toEqual({ requests: 3, waiting: 0, held: [false, false, true], state: 'held' });
  await run(page, 'wake.release', 'routine');
  expect((await wake(page)).state, 'the player still wants it, however often it asked').toBe('held');
  await run(page, 'wake.release', 'player');
  expect(await wake(page), 'one letting go for all its askings').toEqual({ requests: 3, waiting: 0, held: [false, false, false], state: 'off' });
  // Someone who never asked lets go: nothing happens, now or later.
  await run(page, 'wake.release', 'routine');
  await run(page, 'wake.acquire', 'player');
  await steer(page, 'grant');
  await run(page, 'wake.release', 'routine');
  expect((await wake(page)).state).toBe('held');
  await run(page, 'wake.release', 'player');
  expect((await wake(page)).state).toBe('off');
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('the screen: a browser without a wake lock, or one that throws when asked, changes nothing else', async ({ page, server, seen }) => {
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'wakeLock', { get: () => globalThis.__lock, configurable: true }));
  await open(page, server);
  await run(page, 'wake.acquire');
  expect(await run(page, 'wake.state')).toBe('unsupported');
  await run(page, 'wake.release');
  expect(await run(page, 'wake.state')).toBe('off');

  await page.evaluate(() => { globalThis.__lock = { request() { throw new TypeError('not today'); } }; });
  await run(page, 'wake.acquire');
  expect(await run(page, 'wake.state')).toBe('refused (TypeError)');
  await run(page, 'wake.release');
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

// ————— the browser as it is —————

test('with nothing stood in: sound, vibration and the wake lock of this browser are asked and none of them throws', async ({ page, server, seen, browserName }, info) => {
  await open(page, server);
  await page.click('#tap');
  const primed = await run(page, 'sound.prime');
  expect(await run(page, 'sound.chime', '660/0.14 880/0.2')).toBe('');
  expect(await run(page, 'haptics.vibrate', '8')).toBe('');
  await run(page, 'wake.acquire');
  await until(page, () => globalThis.__probe.run('wake.state') !== 'asking');
  const held = await run(page, 'wake.state');
  await sleep(1200);
  const sound = await run(page, 'sound.state');
  const [chimes, dropped, stuck] = (await run(page, 'sound.counts')).split(' ').map(Number);
  await run(page, 'wake.release');
  expect(await run(page, 'wake.state')).toBe('off');
  // What a test browser on a build machine has differs: this says what it was.
  // A machine with no sound at all may well have a clock that stands still.
  const said = `sound primed ${primed}, then ${sound} (${chimes} chime, ${dropped} given up, clock stood ${stuck} times); the wake lock was ${held}`;
  info.annotations.push({ type: 'note', description: `${browserName}: ${said}` });
  console.log(`The browser as it is (${browserName}): ${said}`);
  expect(['running', 'suspended', 'interrupted', 'none']).toContain(sound);
  expect(sound === 'none' ? 0 : 1, 'the chime was counted where there is sound').toBe(chimes);
  expect(dropped).toBeLessThanOrEqual(1);
  expect(held).toMatch(/^(held|unsupported|refused \(\w+\))$/);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});
