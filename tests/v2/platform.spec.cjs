// The platform module (platform/): the browser's side of the core's ports.
// Storage, the clock, the device's name, sound, vibration and the screen
// staying on, each tried against the browser itself, in Chromium and WebKit.
//
// The page under test is tests/platform/, which loads a small program built
// from platform/probe. It puts one function on the page, `__probe.run`, and a
// test calls the ports through it. Where the classic app does the same thing,
// its own code runs beside it in the same page and the two are compared.
//
// What the app says to the shell and asks of it is tried against the shell
// itself: the same program is then the app of a real release, assembled like
// any other, and runs in v2's own page under shell/boot.js.
//
// The probe is built by Gradle and needs no Compose:
//   ./gradlew -Pexercises.withoutCompose :platform:probe:wasmJsBrowserDistribution

const fs = require('node:fs');
const path = require('node:path');
const { test, expect, REPO, sleep, until, settled, checkForUpdate } = require('./support.cjs');
const { SKIP, address, open, run, toldSoon, probeApp, loaded } = require('./probe.cjs');
const { wordsAt } = require('./app.cjs');

test.skip(...SKIP);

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

// How the classic app's History screen reads a stored day and writes days and numbers, as it stands
// in its source: a program that puts its own functions on the page as `__classic`. A page's policy
// allows no program made of text, so the test hands it to the browser itself (`evaluate` with a text).
function classicHistoryWords() {
  const source = fs.readFileSync(path.join(REPO, 'js', 'app.js'), 'utf8');
  const find = (what, pattern) => {
    const found = pattern.exec(source);
    if (!found) throw new Error(`js/app.js ${what} another way now: read how, and bring core/, platform/ and this test in step`);
    return found[1];
  };
  const split = String.raw`\.split\('-'\)\.map\(Number\);`;
  return `globalThis.__classic = (() => {
    ${find('reads a day', /^(const dateOf = d => \{.*\};)$/m)}
    ${find('counts months', /^(const monthIdx = ymd => \{.*\};)$/m)}
    ${find('names a month', /^(const monthName = mi => .*;)$/m)}
    ${find('writes a time of day', /^(const clockOf = t => \{.*\};)$/m)}
    return {
      dateOf,
      clockOf,
      weekdayAndDay: d => { ${find('writes the label of a day', new RegExp(`^(  const \\[y, m, day\\] = d${split}\\n  return new Date\\(y, m - 1, day\\)\\.toLocaleDateString\\(.*\\);)$`, 'm'))} },
      month: d => monthName(monthIdx(d)),
      monthAndYear: d => { const days = [d]; return ${find('writes the first day of the log', /^    \? (dateOf\(days\[days\.length - 1\]\)\.toLocaleDateString\(.*\))$/m)}; },
      wholeMonthAndYear: d => { const k = d.slice(0, 7); ${find('writes the title of a month', new RegExp(`^(    const \\[y, m\\] = k${split}\\n    const title = new Date\\(y, m - 1, 1\\)\\.toLocaleDateString\\(.*\\);)$`, 'm'))} return title; },
      date: d => { const ts = dateOf(d).getTime(); return ${find('writes the day a device was seen on', /^  return (new Date\(ts\)\.toLocaleDateString\(\));$/m)}; },
      number: vol => ${find('writes the volume of a day', /^      \+ \(vol \? ` · \$\{(vol\.toLocaleString\(\))\} kg` : ''\);$/m)},
    };
  })()`;
}

test('the clock: a day begins when the classic app has it begin, also where the clocks turn at midnight', async ({ browser, server }) => {
  const errors = [];
  const words = classicHistoryWords();
  // Clocks that are put forward and back at midnight (São Paulo until 2019, Santiago, Cairo), at two in the morning, at one,
  // and by half an hour. In Apia a whole day never came: 30 December 2011.
  const zones = ['America/Sao_Paulo', 'America/Santiago', 'Africa/Cairo', 'America/New_York', 'Europe/Lisbon', 'Australia/Lord_Howe', 'Pacific/Apia', 'Asia/Kathmandu', 'Pacific/Kiritimati'];
  for (const timezoneId of zones) {
    const { context, page } = await another(browser, { timezoneId }, errors);
    await open(page, server);
    await page.evaluate(words);
    const found = await page.evaluate(() => {
      const two = n => String(n).padStart(2, '0');
      const days = [];
      for (let t = Date.UTC(2005, 0, 1); t < Date.UTC(2032, 0, 1); t += 86400000) {
        const d = new Date(t);
        days.push(`${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}`);
      }
      const recent = days.length;
      // Long ago and far ahead.
      days.push('1970-01-01', '1900-01-01', '1883-11-18', '100-1-1', '1999-12-31', '9999-12-31', '275760-09-12');
      const midnights = days => globalThis.__probe.run('clock.midnights', days.join(' ')).split(' ');
      const core = midnights(days);
      const differ = [], begins = new Set();
      days.forEach((day, i) => {
        const at = globalThis.__classic.dateOf(day);
        if (String(at.getTime()) !== core[i]) differ.push([day, String(at.getTime()), core[i]]);
        if (i < recent) begins.add(at.getHours() * 60 + at.getMinutes());
      });
      // A year below 100 is that year here, where the classic app's text of a day means one of the last century.
      const [ancient] = midnights(['50-5-6']).map(Number);
      return {
        compared: days.length, differ: differ.slice(0, 5), begins: [...begins].sort((a, b) => a - b),
        ancient: [ancient - 1, ancient].map(at => globalThis.__probe.run('clock.day', String(at))),
      };
    });
    expect(found.differ, `in ${timezoneId}, every day begins when the classic app has it begin`).toEqual([]);
    expect(found.compared).toBeGreaterThan(9800);
    expect(found.ancient, 'the year 50').toEqual(['50-05-05', '50-05-06']);
    // Where the clocks go forward at midnight, a day begins at one o'clock.
    if (/Sao_Paulo|Santiago|Cairo/.test(timezoneId)) expect(found.begins, `${timezoneId} has days without a midnight`).toEqual([0, 60]);
    await context.close();
  }
  expect(errors, 'no page errors').toEqual([]);
});

test('the clock: a time of day is written as the classic app writes it, in any time zone and on the days when the clocks turn', async ({ browser, server }) => {
  const errors = [];
  const words = classicHistoryWords();
  // Zones that are off by a half and by three quarters of an hour among them, and clocks that turn at midnight and by half an hour.
  for (const timezoneId of ['America/Sao_Paulo', 'America/New_York', 'Europe/Lisbon', 'Africa/Cairo', 'Asia/Kathmandu', 'Asia/Kolkata', 'Australia/Lord_Howe', 'Pacific/Kiritimati']) {
    const { context, page } = await another(browser, { timezoneId }, errors);
    await open(page, server);
    await page.evaluate(words);
    const found = await page.evaluate(() => {
      // Every hour and a half and a little of two years, so that every minute of an hour comes up, and the ends of the calendar.
      const moments = [0, -1, 59999, 60000, -86400000 * 365 * 100, 8.64e15, -8.64e15];
      for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2028, 0, 1); t += 91 * 60000) moments.push(t);
      const core = globalThis.__probe.run('clock.times', moments.join(' ')).split(' ');
      const classic = moments.map(globalThis.__classic.clockOf);
      const differ = moments.map((t, i) => [t, classic[i], core[i]]).filter(([, a, b]) => a !== b);
      return { compared: moments.length, differ: differ.slice(0, 5), times: new Set(core).size, early: core.find(t => t.startsWith('0:0')) };
    });
    expect(found.differ, `in ${timezoneId}, every time of day reads as the classic app's clockOf`).toEqual([]);
    expect(found.compared).toBeGreaterThan(11000);
    expect(found.times, 'every minute of a day came up').toBe(1440);
    expect(found.early, 'the hour has one digit where it needs no more, and the minutes always two').toMatch(/^0:0\d$/);
    await context.close();
  }
  expect(errors, 'no page errors').toEqual([]);
});

// ————— the language —————

test('the language: days and numbers are written as the classic app writes them, in the browser\'s own language and any time zone', async ({ browser, server }) => {
  const errors = [];
  const words = classicHistoryWords();
  const samples = {};
  // Languages with other letters, other digits and other calendars among them, and time zones at both ends of the date line.
  const places = [['en-US', 'America/Sao_Paulo'], ['pt-BR', 'America/Santiago'], ['en-GB', 'Pacific/Kiritimati'], ['es-ES', 'Pacific/Pago_Pago'], ['fr-FR', 'Europe/Lisbon'],
    ['de-DE', 'Asia/Kathmandu'], ['ja-JP', 'Asia/Tokyo'], ['ar-EG', 'Africa/Cairo'], ['th-TH', 'Asia/Bangkok']];
  for (const [locale, timezoneId] of places) {
    const { context, page } = await another(browser, { locale, timezoneId }, errors);
    await open(page, server);
    await page.evaluate(words);
    const found = await page.evaluate(() => {
      const two = n => String(n).padStart(2, '0');
      const days = [];
      for (let t = Date.UTC(2025, 0, 1); t < Date.UTC(2028, 0, 1); t += 86400000) {
        const d = new Date(t);
        days.push(`${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}`);
      }
      days.push('1999-12-31', '2031-05-05', '100-01-01', '9999-12-31');
      const ways = ['weekdayAndDay', 'month', 'monthAndYear', 'wholeMonthAndYear', 'date'];
      const core = globalThis.__probe.run('language.days', days.join(' ')).split('\n').map(line => line.split('\t'));
      const differ = [];
      days.forEach((day, i) => ways.forEach((way, k) => {
        const classic = globalThis.__classic[way](day);
        if (classic !== core[i][k]) differ.push([day, way, classic, core[i][k]]);
      }));
      // The month before the year 100 is in the year 99. The core works that out, and the browser must not take that year for 1999.
      globalThis.__probe.run('language.days', '99-12-5').split('\t').forEach((says, k) => {
        const classic = globalThis.__classic[ways[k]]('100-00-05');
        if (classic !== says) differ.push(['100-00-05', ways[k], classic, says]);
      });
      const numbers = [0, 7, 999, 1000, 2700, 12345, 1234567, 0.5, 42.5, 1234.5678, 0.0005, 0.00049, -3, -0, 1e21, 123456789012, 1.005, NaN, Infinity, -Infinity];
      for (const n of numbers) {
        const classic = globalThis.__classic.number(n), says = globalThis.__probe.run('language.number', String(Object.is(n, -0) ? '-0.0' : n));
        if (classic !== says) differ.push([n, classic, says]);
      }
      return { compared: days.length, differ: differ.slice(0, 5), refusal: globalThis.__probe.run('language.refusal'), sample: [...core[358], globalThis.__probe.run('language.number', '2700.5')] };
    });
    expect(found.differ, `in ${locale}, every day and every number reads as in the classic app`).toEqual([]);
    expect(found.compared).toBeGreaterThan(1000);
    expect(found.refusal).toBe('');
    samples[locale] = found.sample;
    await context.close();
  }
  // The browser really wrote in nine languages: 25 December 2025 in some of them.
  expect(samples['en-US']).toEqual(['Thu, Dec 25', 'Dec', 'Dec 2025', 'December 2025', '12/25/2025', '2,700.5']);
  expect(samples['pt-BR'][3]).toBe('dezembro de 2025');
  expect(samples['ja-JP'][3]).toBe('2025年12月');
  expect(samples['de-DE'][4]).toBe('25.12.2025');
  expect(new Set(Object.values(samples).map(s => s.join('|'))).size, JSON.stringify(samples)).toBe(places.length);
  expect(errors, 'no page errors').toEqual([]);
});

test('the language: a browser that refuses to write days leaves the app with English, and says why', async ({ page, server, seen }) => {
  await page.addInitScript(() => { Intl.DateTimeFormat = function () { throw new RangeError('Incorrect locale information provided'); }; });
  await open(page, server);
  expect(await run(page, 'language.days', '2025-12-25 2026-01-01')).toBe('Thu, Dec 25\tDec\tDec 2025\tDecember 2025\t12/25/2025\nThu, Jan 1\tJan\tJan 2026\tJanuary 2026\t1/1/2026');
  expect(await run(page, 'language.number', '1234567.891')).toBe('1,234,567.891');
  expect(await run(page, 'language.refusal')).toBe('RangeError: Incorrect locale information provided');
  expect.soft(seen.errors, 'no page errors').toEqual([]);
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

// ————— the page's keys —————

// The classic app's own listener for keys, as it stands in its source. It
// knows one key, Escape, and asks three things of its page, which the test
// stands in for: the viewer is open, and each closing of it is counted.
function classicKeys() {
  const found = /^addEventListener\('keydown', e => \{\n[\s\S]*?\n\}\);$/m.exec(fs.readFileSync(path.join(REPO, 'js', 'app.js'), 'utf8'));
  if (!found) throw new Error('js/app.js listens for keys another way now: read how, and bring platform/ and this test in step');
  return found[0];
}
// Beside the module's listener: the classic app's, and one that notes what the
// browser itself says of each key once the module has heard it.
const listenForKeys = page => page.evaluate(`(() => {
  globalThis.__closed = 0;
  const viewerEl = () => ({ hidden: false });
  const closeViewer = () => { globalThis.__closed++; };
  const closeSheet = () => { throw new Error('the viewer is open, so nothing else is closed'); };
  ${classicKeys()}
  globalThis.__heard = [];
  addEventListener('keydown', e => { globalThis.__heard.push([e.key, e.ctrlKey, e.altKey, e.metaKey, e.defaultPrevented, e.repeat]); });
})()`);
// What happened since the last asking: the keys the module handed on, each with
// whether it was pressed alone, which of them it said are commands and which
// are held, the keys the browser sent, and how often the classic app closed
// its viewer.
async function keysSince(page) {
  const lines = (await run(page, 'page.keys')).split('\n').filter(line => line);
  const handed = lines.map(line => [line.slice(3), line[0] === '+']);
  const [heard, closed] = await page.evaluate(() => {
    const now = [globalThis.__heard, globalThis.__closed];
    globalThis.__heard = [];
    globalThis.__closed = 0;
    return now;
  });
  return { handed, commands: lines.map(line => line[1] === 'c'), held: lines.map(line => line[2] === 'h'), heard, closed };
}
// Every key the browser sent was handed on, in order and under the browser's
// own name for it, with the browser's own word on whether it is held, the
// module took none of them from the browser, and the classic app closed its
// viewer once for each that was handed on as Escape.
function expectTheBrowsersKeys({ handed, held, heard, closed }, why) {
  expect(handed.map(([key]) => key), why).toEqual(heard.map(([key]) => key));
  expect(held, why + ': whether it is held').toEqual(heard.map(([, , , , , repeat]) => repeat));
  expect(heard.filter(([, , , , prevented]) => prevented), why + ': nothing is taken from the browser').toEqual([]);
  expect(handed.filter(([key]) => key === 'Escape').length, why + ': Escape whenever the classic app hears it').toBe(closed);
}

test('the page: a key is handed on wherever it was pressed, under the browser\'s own name, and Escape whenever the classic app hears it', async ({ page, server, seen }) => {
  await open(page, server);
  await listenForKeys(page);
  expect(await page.evaluate(() => document.activeElement === document.body), 'nothing on the page has the keyboard').toBe(true);

  const plain = ['Escape', 'Enter', 'Backspace', 'Delete', '5', '0', '.', ',', 'a', ' ', 'ArrowLeft', 'F2'];
  for (const key of plain) await page.keyboard.press(key);
  let now = await keysSince(page);
  expectTheBrowsersKeys(now, 'plain keys');
  expect(now.handed).toEqual(plain.map(key => [key, true]));

  await page.keyboard.press('Shift+A');
  now = await keysSince(page);
  expectTheBrowsersKeys(now, 'with Shift');
  expect(now.handed, 'Shift makes another key of a key, and no shortcut').toEqual([['Shift', true], ['A', true]]);

  // A key that is held down comes again and again, and says so of itself from the second time on.
  for (let times = 0; times < 3; times++) await page.keyboard.down('7');
  await page.keyboard.up('7');
  await page.keyboard.press('7');
  now = await keysSince(page);
  expectTheBrowsersKeys(now, 'a key held down');
  expect(now.handed).toEqual([['7', true], ['7', true], ['7', true], ['7', true]]);
  expect(now.held).toEqual([false, true, true, false]);

  // With Ctrl, Alt or the command key a key is a shortcut. The classic app
  // closes its viewer at Escape whatever is held with it, so that is handed on too.
  for (const held of ['Control', 'Alt', 'Meta']) {
    await page.keyboard.down(held);
    await page.keyboard.press('5');
    await page.keyboard.press('Escape');
    await page.keyboard.up(held);
    now = await keysSince(page);
    expectTheBrowsersKeys(now, held);
    expect(now.heard.map(([, ctrl, alt, meta]) => [ctrl, alt, meta]), `the browser says that ${held} is held`)
      .toEqual(Array(3).fill([held === 'Control', held === 'Alt', held === 'Meta']));
    expect(now.handed.map(([, alone]) => alone), `no key is pressed alone while ${held} is held`).toEqual([false, false, false]);
    expect(now.handed[2][0]).toBe('Escape');
  }

  // Something else on the page takes a key for itself.
  await page.evaluate(() => { addEventListener('keydown', e => { if (e.key === 'x') e.preventDefault(); }, true); });
  await page.keyboard.press('x');
  await page.keyboard.press('y');
  now = await keysSince(page);
  expect(now.heard.map(([key, , , , prevented]) => [key, prevented]), 'taken by the page\'s own listener, and by nothing else').toEqual([['x', true], ['y', false]]);
  expect(now.handed).toEqual([['x', false], ['y', true]]);

  // A keydown that names no key is none: a browser that fills a field in by
  // itself sends such a one. And one that does not reach the window is heard by nobody.
  await page.evaluate(() => {
    globalThis.dispatchEvent(new Event('keydown'));
    document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true }));
    document.body.dispatchEvent(Object.assign(new Event('keydown', { bubbles: true }), { key: 5 }));
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });
  now = await keysSince(page);
  expect(now.heard.map(([key]) => key), 'what reached the window').toEqual([undefined, '', 5, 'Escape']);
  expect(now.handed).toEqual([['Escape', true]]);
  expect(now.closed, 'the classic app heard the same one').toBe(1);

  // The classic app listens at the window itself, so what is sent there and nowhere else is heard as well.
  await page.evaluate(() => { globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
  now = await keysSince(page);
  expectTheBrowsersKeys(now, 'sent to the window alone');
  expect([now.handed, now.closed]).toEqual([[['Escape', true]], 1]);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('the page: a key pressed on a link, a button or a field is theirs, and they still get it', async ({ page, server, seen }) => {
  await open(page, server);
  await listenForKeys(page);
  await page.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', `
      <a id="k-link" href="#there">there</a>
      <button id="k-button" type="button">press</button>
      <input id="k-input">
      <input id="k-check" type="checkbox">
      <textarea id="k-area"></textarea>
      <details><summary id="k-summary">more</summary>and more</details>
      <div id="k-edit" contenteditable></div>
      <div id="k-edit-true" contenteditable="true"></div>
      <select id="k-select"><option>one</option><option>two</option></select>
      <div id="k-plain" tabindex="0">plain</div>
      <div id="k-kept" contenteditable="false" tabindex="0">not to be changed</div>
      <canvas id="k-canvas" tabindex="0"></canvas>
      <div id="k-host"></div>`);
    // As Compose keeps what it tells a screen reader: apart from the page, under an element of the page.
    const apart = document.getElementById('k-host').attachShadow({ mode: 'open' });
    apart.innerHTML = '<canvas id="k-canvas-apart" tabindex="0"></canvas><button id="k-button-apart" type="button">7</button>';
    globalThis.__clicks = 0;
    document.getElementById('k-button').onclick = () => { globalThis.__clicks++; };
    globalThis.__find = id => document.getElementById(id) || apart.getElementById(id);
  });
  // The keyboard is given to one thing, and the page says that it has it.
  const give = async id => expect(await page.evaluate(id => {
    const it = globalThis.__find(id);
    it.focus();
    return (it.getRootNode().activeElement || document.activeElement) === it;
  }, id), `${id} has the keyboard`).toBe(true);

  const theirs = ['k-link', 'k-button', 'k-input', 'k-check', 'k-area', 'k-summary', 'k-edit', 'k-edit-true', 'k-select', 'k-button-apart'];
  const nobodys = ['k-plain', 'k-kept', 'k-canvas', 'k-canvas-apart'];
  for (const id of [...theirs, ...nobodys]) {
    await give(id);
    await page.keyboard.press('5');
    await page.keyboard.press('Escape');
    const now = await keysSince(page);
    expectTheBrowsersKeys(now, id);
    expect(now.handed, id).toEqual([['5', nobodys.includes(id)], ['Escape', nobodys.includes(id)]]);
    expect(now.closed, `${id}: the classic app closes its viewer at Escape wherever it is pressed`).toBe(1);
  }

  // What a key does there by itself, it still does.
  expect(await page.evaluate(() => ['k-input', 'k-area'].map(id => document.getElementById(id).value)), 'the fields hold what was typed').toEqual(['5', '5']);
  expect(await page.evaluate(() => ['k-edit', 'k-edit-true'].map(id => document.getElementById(id).textContent))).toEqual(['5', '5']);
  await give('k-button');
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => globalThis.__clicks), 'Enter presses the button').toBe(1);
  await give('k-check');
  await page.keyboard.press(' ');
  expect(await page.evaluate(() => document.getElementById('k-check').checked), 'the space bar ticks the box').toBe(true);
  // Emptied first: where a field that gets the keyboard back puts what is typed next is the browser's own affair.
  await page.evaluate(() => { document.getElementById('k-input').value = ''; });
  await give('k-input');
  await page.keyboard.type('2,5');
  expect(await page.evaluate(() => document.getElementById('k-input').value)).toBe('2,5');
  const now = await keysSince(page);
  expectTheBrowsersKeys(now, 'keys that did something by themselves');
  expect(now.handed).toEqual([['Enter', false], [' ', false], ['2', false], [',', false], ['5', false]]);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('the page: a command is a key with the command key or Ctrl and nothing else', async ({ page, server, seen }) => {
  await open(page, server);
  await listenForKeys(page);
  const said = [
    ['Meta+k', true], ['Control+k', true], ['Control+5', true],
    // Together the two are the system's own, and with Alt or Shift it is another shortcut.
    ['Control+Meta+k', false], ['Alt+k', false], ['Control+Alt+k', false], ['Meta+Alt+k', false], ['Control+Shift+K', false], ['Meta+Shift+K', false],
    ['k', false], ['Shift+K', false],
  ];
  for (const [keys, command] of said) {
    await page.keyboard.press(keys);
    const now = await keysSince(page);
    expectTheBrowsersKeys(now, keys);
    expect(now.commands.at(-1), keys).toBe(command);
    expect(now.handed.at(-1)[1], `${keys}: pressed alone`).toBe(keys === 'k' || keys === 'Shift+K');
  }
  // In a field it is one all the same. A key that something else on the page has taken is nobody's any more.
  await page.evaluate(() => { document.body.insertAdjacentHTML('beforeend', '<input id="k-field">'); document.getElementById('k-field').focus(); });
  await page.keyboard.press('Meta+k');
  expect((await keysSince(page)).commands.at(-1), 'with a field that has the keyboard').toBe(true);
  await page.evaluate(() => { addEventListener('keydown', e => { if (e.key === 'k') e.preventDefault(); }, true); });
  await page.keyboard.press('Meta+k');
  expect((await keysSince(page)).commands.at(-1), 'taken by the page').toBe(false);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('the page: with a key that the app takes the browser does nothing more, and with every other what it always does', async ({ page, server, seen }) => {
  await open(page, server);
  await listenForKeys(page);
  await page.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', '<button id="k-button" type="button">press</button><input id="k-input">');
    globalThis.__clicks = 0;
    document.getElementById('k-button').onclick = () => { globalThis.__clicks++; };
  });
  const taken = ['Enter', ' ', '/', 'x', 'Escape'];
  await run(page, 'page.takes', taken.join('\n'));
  for (const key of ['Enter', 'y', ' ', '/', '5', 'x', 'Escape', 'ArrowLeft']) {
    await page.keyboard.press(key);
    const { handed, heard } = await keysSince(page);
    expect(handed, 'it is handed on once').toEqual([[key, true]]);
    expect(heard.map(([name, , , , prevented]) => [name, prevented]), 'whoever listens after the app is told whether it was taken').toEqual([[key, taken.includes(key)]]);
  }

  // What a browser does with a key by itself: a letter goes into its field, and Enter presses its button. The app is
  // told that such a key is not its own (it was not pressed alone), and its word counts all the same.
  await page.focus('#k-input');
  for (const key of ['a', 'x', 'y', '/', '1']) await page.keyboard.press(key);
  expect(await page.inputValue('#k-input')).toBe('ay1');
  await page.focus('#k-button');
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => globalThis.__clicks)).toBe(0);
  await run(page, 'page.takes', 'x');
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => globalThis.__clicks), 'not taken, it presses the button').toBe(1);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

// The canvas the app draws on, as Compose puts it on the page: in a shadow
// root, with the keyboard once it was clicked. Compose hears of a key there as
// it goes down and as it lifts, and presses the button that was clicked last
// when Space or Enter has done both.
const stage = page => page.evaluate(() => {
  const root = document.body.appendChild(document.createElement('div')).attachShadow({ mode: 'open' });
  const canvas = root.appendChild(document.createElement('canvas'));
  canvas.tabIndex = 0;
  globalThis.__onCanvas = [];
  for (const kind of ['keydown', 'keyup']) canvas.addEventListener(kind, e => { globalThis.__onCanvas.push((kind === 'keydown' ? 'down ' : 'up ') + e.key); });
  canvas.focus();
  globalThis.__canvas = canvas;
});
const canvasHeard = page => page.evaluate(() => globalThis.__onCanvas.splice(0));

test('the page: a key on the canvas is offered to the app first, and the canvas hears nothing of one that the app takes', async ({ page, server, seen }) => {
  await open(page, server);
  await stage(page);
  await listenForKeys(page);
  await run(page, 'page.takes', [' ', 'Enter', 'Escape', 'k', '?'].join('\n'));
  for (const [key, takes] of [[' ', true], ['x', false], ['Enter', true], ['Tab', false], ['Escape', true], ['ArrowDown', false]]) {
    await page.evaluate(() => { globalThis.__canvas.focus(); });
    await page.keyboard.press(key);
    const { handed, heard } = await keysSince(page);
    expect(handed, `${key}: the app is asked once, and told that the key was pressed alone`).toEqual([[key, true]]);
    expect(await canvasHeard(page), key).toEqual(takes ? [] : key === 'Tab' ? ['down Tab'] : ['down ' + key, 'up ' + key]);
    expect(heard.map(([name]) => name), `${key}: whoever listens on the window as the app does hears of it only where the canvas did`).toEqual(takes ? [] : [key]);
  }

  // A command on the canvas is the app's as well, and one that it has no use for is the canvas's (Compose copies and pastes by them).
  await page.evaluate(() => { globalThis.__canvas.focus(); });
  await page.keyboard.press('Control+k');
  await page.keyboard.press('Control+c');
  const now = await keysSince(page);
  expect(now.handed.map(([key], i) => [key, now.commands[i]]).filter(([key]) => key !== 'Control'), 'the app is offered both, as commands').toEqual([['k', true], ['c', true]]);
  expect(await canvasHeard(page)).toEqual(['down Control', 'up Control', 'down Control', 'down c', 'up c', 'up Control']);

  // Shift is let go before the key is: the question mark that went down lifts as a stroke. It is one key.
  await page.keyboard.down('Shift');
  await page.keyboard.down('Slash');
  await page.keyboard.up('Shift');
  await page.keyboard.up('Slash');
  expect((await keysSince(page)).handed.map(([key]) => key).filter(key => key !== 'Shift')).toEqual(['?']);
  expect(await canvasHeard(page), 'nothing of the key with the question mark').toEqual(['down Shift', 'up Shift']);
  // Two keys that have no place on a keyboard, as those that a phone draws, are two.
  await page.evaluate(() => {
    for (const [type, key] of [['keydown', '?'], ['keydown', 'x'], ['keyup', '?'], ['keyup', 'x']]) {
      globalThis.__canvas.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true, composed: true, cancelable: true }));
    }
  });
  expect(await canvasHeard(page)).toEqual(['down x', 'up x']);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('the page: a key that the app took as it went down is nobody else\'s before it lifts', async ({ page, server, seen }) => {
  await open(page, server);
  await stage(page);
  await listenForKeys(page);
  const hold = async (key, times) => { for (let i = 0; i < times; i++) await page.keyboard.down(key); };

  // The app takes the key that closes what lies on top, and has no use for the same key while it is still down.
  for (const where of ['the canvas', 'the page']) {
    if (where === 'the page') await page.evaluate(() => { globalThis.__canvas.blur(); });
    await run(page, 'page.takes', 'Enter');
    await hold('Enter', 1);
    await run(page, 'page.takes', '');
    await hold('Enter', 3);
    let now = await keysSince(page);
    expect([now.handed, now.held], `on ${where}: the app is told of all of it, and that it is held`).toEqual([Array(4).fill(['Enter', true]), [false, true, true, true]]);
    expect(now.heard.filter(([, , , , prevented]) => !prevented), `on ${where}: the browser does nothing with it`).toEqual([]);
    await page.keyboard.up('Enter');
    expect(await canvasHeard(page), `on ${where}: and the canvas hears nothing of it`).toEqual([]);

    // The next time it goes down it is a new key.
    await page.keyboard.press('Enter');
    now = await keysSince(page);
    expect([now.handed, now.heard.map(([key, , , , prevented]) => [key, prevented])], `on ${where}: pressed anew`).toEqual([[['Enter', true]], [['Enter', false]]]);
    expect(await canvasHeard(page), `on ${where}: pressed anew`).toEqual(where === 'the canvas' ? ['down Enter', 'up Enter'] : []);
  }

  // One that went down for the canvas stays the canvas's until the app takes it.
  await page.evaluate(() => { globalThis.__canvas.focus(); });
  await hold(' ', 2);
  expect(await canvasHeard(page)).toEqual(['down  ', 'down  ']);
  await page.keyboard.up(' ');
  expect(await canvasHeard(page)).toEqual(['up  ']);

  // A Mac keeps the lift to itself where the command key is down: the key is not the app's for good.
  await run(page, 'page.takes', 'k');
  await page.evaluate(() => { globalThis.__canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', code: 'KeyK', metaKey: true, bubbles: true, composed: true, cancelable: true })); });
  await run(page, 'page.takes', '');
  expect(await canvasHeard(page)).toEqual([]);
  await page.keyboard.press('k');
  expect(await canvasHeard(page), 'the next k is a letter for the canvas').toEqual(['down k', 'up k']);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('the page\'s keys and the app: reps are typed, an exercise is done with the space bar, and one is found by its name', async ({ page, server, seen }) => {
  await open(page, server);
  await run(page, 'app.begin');
  // Whoever listens after the app is told whether it took the key.
  await page.evaluate(() => { addEventListener('keydown', e => { globalThis.__taken = e.defaultPrevented; }); });
  const shows = () => run(page, 'app.shows');
  const press = async (...keys) => { for (const key of keys) await page.keyboard.press(key); return shows(); };
  const taken = async key => { await page.keyboard.press(key); return page.evaluate(() => globalThis.__taken); };
  expect(await shows()).toBe('ex:all:all');
  expect(await press('Space', 'ArrowRight', '5', 'Enter'), 'with nothing open the keys do nothing').toBe('ex:all:all');
  expect(await taken('Space'), 'and stay the browser\'s').toBe(false);

  expect(await taken('/'), '"/" opens no search of the browser\'s').toBe(true);
  expect(await shows()).toBe('find:  (Today), ex:all:all');
  expect(await press('c', 'h', 'i', 'n')).toBe('find: chin (Chin-up), ex:all:all');
  expect(await press('Escape')).toBe('ex:all:all');
  expect(await press('Control+k', 'Shift+P', 'u', 's', 'h')).toBe('find: Push (Push-up), ex:all:all');
  expect(await press('ArrowDown')).toBe('find: Push (Triceps Pushdown), ex:all:all');
  expect(await press('ArrowUp', 'Enter')).toBe('player: push-up, ex:all:all');
  expect(await press('Meta+k'), 'over an exercise nothing is looked for').toBe('player: push-up, ex:all:all');

  // A digit that is held stands there once, and so does what follows it.
  for (let times = 0; times < 4; times++) await page.keyboard.down('1');
  await page.keyboard.up('1');
  expect(await press('2')).toBe('keypad: 12, player: push-up, ex:all:all');
  for (let times = 0; times < 4; times++) await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  expect([await shows(), await run(page, 'app.logged')], 'the Enter that was OK is not Done as well, however long it is held').toEqual(['player: push-up, ex:all:all', '0']);
  expect(await taken('Space')).toBe(true);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('exv2.data.log')).map(set => [set.ex, set.v])), 'its three sets').toEqual(Array(3).fill(['push-up', 12]));
  expect(await press('Space'), 'and from the page after the last back to the list').toBe('ex:all:all');
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

// ————— links into the app —————
//
// What stands behind the # of the page's address (BrowserLinks in platform/).
// What each link leads to is the core's, and is held there (PlacesTest).

// The links that were handed on since the last asking, once so many things
// have come. "(walked)" stands where the browser said that it had walked its
// trail, which it says of a new # as well.
async function linksCame(page, atLeast) {
  const came = [];
  await expect.poll(async () => {
    const more = await run(page, 'links.came');
    if (more) came.push(...more.split(' ').map(link => link === '' ? '(nothing)' : link));
    return came.length;
  }, { message: 'the browser says that the address has changed' }).toBeGreaterThanOrEqual(atLeast);
  return came.join(' ');
}
const ready = page => until(page, () => document.getElementById('state').textContent === 'ready');

test('the links: what the page was opened on is handed on at once, and a link that was followed leaves the address and nothing else', async ({ page, server, seen }) => {
  await page.goto(address(server) + '?x=1#ex-pigeon');
  await ready(page);
  const opened = await trail(page);
  expect(opened.address).toBe(address(server) + '?x=1#ex-pigeon');
  // In one step of the page: it is there as soon as somebody listens, and gone from the address by then.
  expect(await page.evaluate(() => [globalThis.__probe.run('links.listen', 'ex-pigeon'), globalThis.__probe.run('links.came'), location.hash])).toEqual(['', 'ex-pigeon', '']);
  expect(await trail(page), 'the same entry').toEqual({ says: null, length: opened.length, address: address(server) + '?x=1' });

  // Loaded again, the page is opened on no link.
  await page.reload();
  await ready(page);
  await run(page, 'links.listen', 'ex-pigeon');
  expect(await run(page, 'links.came')).toBe('');

  // What the entry says of itself stays as it was: it can be one that the app made before the page was loaded again.
  const says = { theirs: 'kept', exv2: { depth: 2 } };
  await page.evaluate(says => history.replaceState(says, '', '#ex-pigeon'), says);
  await page.reload();
  await ready(page);
  await run(page, 'links.listen', 'ex-pigeon');
  expect(await run(page, 'links.came')).toBe('ex-pigeon');
  expect(await trail(page)).toMatchObject({ says, address: address(server) + '?x=1' });

  // One that leads nowhere stays where it is, and so does a # with nothing behind it, which is no link.
  for (const [opened, came] of [['?y=2#no-such-place', 'no-such-place'], ['?z=3#', '']]) {
    await page.goto(address(server) + opened);
    await ready(page);
    await run(page, 'links.listen', 'ex-pigeon');
    expect(await run(page, 'links.came'), opened).toBe(came);
    expect((await trail(page)).address).toBe(address(server) + opened);
  }
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('the links: an address that is changed later is handed on after the browser\'s word that it has walked, and the same link can be followed twice', async ({ page, server, seen }) => {
  await open(page, server);
  await run(page, 'links.listen', 'ex-pigeon gym-e');
  expect(await run(page, 'links.came')).toBe('');
  const change = hash => page.evaluate(hash => { location.hash = hash; }, hash);
  const plain = (await trail(page)).address;

  // The core counts on this order: what lies over the screens is closed by the walk, and the link then finds nothing open.
  await change('ex-pigeon');
  expect(await linksCame(page, 2)).toBe('(walked) ex-pigeon');
  await expect.poll(async () => (await trail(page)).address).toBe(plain);
  await change('ex-pigeon');
  expect(await linksCame(page, 2)).toBe('(walked) ex-pigeon');
  await expect.poll(async () => (await trail(page)).address).toBe(plain);

  // One that is not followed stays in the address of its entry, and is handed on whenever the browser comes back to it.
  await change('nowhere');
  expect(await linksCame(page, 2)).toBe('(walked) nowhere');
  expect((await trail(page)).address).toBe(plain + '#nowhere');
  await page.goBack();
  expect(await linksCame(page, 1), 'an address without a link hands nothing on').toBe('(walked)');
  await page.goForward();
  expect(await linksCame(page, 2)).toBe('(walked) nowhere');
  await change('gym-e');
  expect(await linksCame(page, 2)).toBe('(walked) gym-e');
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('the links: where the browser will not write the address again the link is followed all the same, and stays', async ({ page, server, seen }) => {
  await page.goto(address(server) + '#ex-pigeon');
  await ready(page);
  await page.evaluate(() => { History.prototype.replaceState = () => { throw new DOMException('Attempt to use history.replaceState() more than 100 times per 30 seconds', 'SecurityError'); }; });
  await run(page, 'links.listen', 'ex-pigeon');
  expect(await run(page, 'links.came')).toBe('ex-pigeon');
  expect((await trail(page)).address).toBe(address(server) + '#ex-pigeon');
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('the links and the app: an exercise is opened by one, the first touch gives it an entry for Back, and a later link closes what is open', async ({ page, server, seen }) => {
  await page.goto(address(server) + '#ex-push-up');
  await ready(page);
  const opened = await trail(page);
  // The app touches the trail only at a tap, so each finger that lifts is a real one, on the page's button.
  await run(page, 'app.begin');
  expect(await run(page, 'app.shows')).toBe('player: push-up, ex:all:all');
  expect(await trail(page), 'no entry before a touch').toEqual({ says: null, length: opened.length, address: address(server) });
  await atATap(page, 'app.touched');
  expect(await trail(page)).toEqual({ says: { exv2: { depth: 1 } }, length: opened.length + 1, address: address(server) });
  await page.goBack();
  await expect.poll(() => run(page, 'app.shows'), { message: 'Back closes the exercise' }).toBe('ex:all:all');

  // An address that is changed by hand while something is open. (The button of the test's own page has the keyboard
  // now, and a letter is that button's. The command key with K is a command wherever it is pressed.)
  await page.keyboard.press('/');
  expect(await run(page, 'app.shows')).toBe('ex:all:all');
  await page.keyboard.press('Meta+k');
  expect(await run(page, 'app.shows')).toBe('find:  (Today), ex:all:all');
  await page.evaluate(() => { location.hash = 'stretch-hams'; });
  await expect.poll(() => run(page, 'app.shows')).toBe('ex:stretch:hams');
  await page.evaluate(() => { location.hash = 'ex-pigeon'; });
  await expect.poll(() => run(page, 'app.shows')).toBe('player: pigeon, ex:stretch:hams');
  await atATap(page, 'app.touched');
  await page.evaluate(() => { location.hash = 'ex-chin-up'; });
  await expect.poll(() => run(page, 'app.shows')).toBe('player: chin-up, ex:stretch:hams');
  await expect.poll(async () => (await trail(page)).address).toBe(address(server));
  expect(await run(page, 'app.logged')).toBe('0');
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

// ————— the browser's trail —————
//
// What the core's way back asks of the browser (BrowserHistory in platform/).
// The classic app asks its browser nothing of the kind, so no code of its own
// runs beside this.
//
// An entry is made here as the app makes it, at a tap: a real press of the
// mouse on the page's button. What a browser does with an entry that no touch
// made is another matter, and the last test of this part looks at it.

// One call into the probe, made by the page itself at a real tap on its button.
async function atATap(page, what, a = '', b = '') {
  await page.evaluate(([what, a, b]) => {
    document.getElementById('tap').onclick = e => { e.target.answer = globalThis.__probe.run(what, a, b); };
  }, [what, String(a), String(b)]);
  await page.click('#tap');
  return page.evaluate(() => document.getElementById('tap').answer);
}

// How deep the browser stood each time it said it had walked, since the last
// asking, once it has said so at least so many times.
async function walked(page, atLeast = 1) {
  const heard = [];
  await expect.poll(async () => {
    const more = await run(page, 'history.walks');
    if (more) heard.push(...more.split(' '));
    return heard.length;
  }, { message: 'the browser says that it has walked' }).toBeGreaterThanOrEqual(atLeast);
  return heard.join(' ');
}

const trail = page => page.evaluate(() => ({ says: history.state, length: history.length, address: location.href }));

test('the trail: an entry says how deep it is under the address the page has, and the page hears of every walk and of nothing else', async ({ page, server, seen }) => {
  await open(page, server);
  const first = await trail(page);
  expect(first.says, 'the entry a page is opened on says nothing').toBeNull();
  expect(await run(page, 'history.depth'), 'which is as deep as nothing').toBe('0');

  expect(await atATap(page, 'history.push', 1)).toBe('true');
  expect(await atATap(page, 'history.push', 2)).toBe('true');
  expect(await run(page, 'history.depth')).toBe('2');
  expect(await trail(page), 'two entries more, and the address as it was').toEqual({ says: { exv2: { depth: 2 } }, length: first.length + 2, address: first.address });
  expect(await run(page, 'history.walks'), 'an entry that is made is no walk').toBe('');

  await page.goBack();
  expect(await walked(page), 'the browser\'s Back').toBe('1');
  expect(await run(page, 'history.depth')).toBe('1');
  await page.goBack();
  expect(await walked(page)).toBe('0');
  expect((await trail(page)).says, 'the first entry still says nothing').toBeNull();
  await page.goForward();
  expect(await walked(page), 'and its Forward').toBe('1');

  // A new entry takes the place of what came after the one the page stands on.
  expect(await atATap(page, 'history.push', 7)).toBe('true');
  expect(await trail(page)).toEqual({ says: { exv2: { depth: 7 } }, length: first.length + 2, address: first.address });
  expect(await run(page, 'history.walks')).toBe('');

  // No entry is as deep as nothing or deeper than anything of the app could lie, and none is made that says so.
  for (const depth of [0, -1, 100]) expect(await atATap(page, 'history.push', depth), `an entry ${depth} deep`).toBe('false');
  for (const depth of [-1, 100]) expect(await run(page, 'history.mark', depth), `an entry written over as ${depth} deep`).toBe('false');
  expect(await trail(page)).toEqual({ says: { exv2: { depth: 7 } }, length: first.length + 2, address: first.address });
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('the trail: a walk that the app asks for happens a moment later, only ever back, and never loads the page again', async ({ page, server, seen }) => {
  await open(page, server);
  for (const depth of [1, 2, 3]) expect(await atATap(page, 'history.push', depth)).toBe('true');
  await page.evaluate(() => { globalThis.__samePage = true; });

  // Asked for, and not there yet: a browser walks once the script that asked has ended. So the core waits to hear of it.
  expect(await page.evaluate(() => [globalThis.__probe.run('history.go', '-2'), globalThis.__probe.run('history.depth')])).toEqual(['true', '3']);
  expect(await walked(page)).toBe('1');
  expect(await run(page, 'history.depth')).toBe('1');

  // 0 would load the page again, and forward is nobody's wish: neither reaches the browser.
  for (const by of [0, 1, 2]) expect(await run(page, 'history.go', by), `a walk by ${by}`).toBe('false');
  // Where the browser lists the page's entries, it is not asked for a walk that would end before the first of them.
  // Without that list a browser is asked, and WebKit then walks as far as it can, off this page: that is not tried.
  const lists = await page.evaluate(() => !!globalThis.navigation && !!globalThis.navigation.currentEntry && typeof globalThis.navigation.entries === 'function');
  if (lists) {
    for (const by of [-2, -3, -50]) expect(await run(page, 'history.go', by), `a walk by ${by} from the second entry`).toBe('false');
    expect(await page.evaluate(() => globalThis.navigation.entries().slice(-4).map(entry => entry.sameDocument)), 'the page\'s own four entries, by the browser\'s word').toEqual([true, true, true, true]);
  }
  expect(await run(page, 'history.go', -1)).toBe('true');
  expect(await walked(page), 'one walk was heard, the one that was asked for').toBe('0');
  expect(await page.evaluate(() => globalThis.__samePage), 'and the page is the page it was').toBe(true);
  expect(page.url()).toBe(address(server));
  if (lists) expect(await run(page, 'history.go', -1), 'before the first entry of the page lies another page, or nothing').toBe('false');
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('the trail: a walk that would end on another page of the site is not asked for, where the browser can tell', async ({ page, server, seen, browserName }) => {
  // Another page of the same site lies before the app's in the trail, as the classic app's does for whoever came from it by a link.
  await page.goto(address(server) + '?before');
  await until(page, () => document.getElementById('state').textContent === 'ready');
  await open(page, server);
  expect(await atATap(page, 'history.push', 1)).toBe('true');
  expect(await atATap(page, 'history.push', 2)).toBe('true');
  await page.evaluate(() => { globalThis.__samePage = true; });
  const lists = await page.evaluate(() => !!globalThis.navigation && !!globalThis.navigation.currentEntry && typeof globalThis.navigation.entries === 'function');
  console.log(`[${browserName}] this browser ${lists ? 'lists the entries of its trail, and says which are the page\'s' : 'keeps no list of the entries of its trail for a page to read'}`);
  if (lists) {
    expect(await page.evaluate(() => globalThis.navigation.entries().slice(-4).map(entry => entry.sameDocument)), 'the page before, and the page\'s own three').toEqual([false, true, true, true]);
    for (const by of [-3, -4]) expect(await run(page, 'history.go', by), `a walk by ${by} from the page's third entry`).toBe('false');
    expect(await run(page, 'history.go', -2), 'as far as the page\'s first entry').toBe('true');
    expect(await walked(page)).toBe('0');
    expect(await run(page, 'history.go', -1), 'the entry before is another page\'s').toBe('false');
    expect(await run(page, 'history.walks'), 'and no walk follows a no').toBe('');
    expect(await page.evaluate(() => globalThis.__samePage), 'the page is the page it was').toBe(true);
    expect(page.url()).toBe(address(server));
  } else {
    // A browser that keeps no such list is asked, and walks: the page before stands there again. The core asks for
    // no such walk while its count of the entries is right, and this browser has no second word on it.
    expect(await run(page, 'history.go', -3)).toBe('true');
    await page.waitForURL(url => url.search === '?before');
    await until(page, () => document.getElementById('state').textContent === 'ready');
  }
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('the trail: an entry that says nothing, or something else, is as deep as nothing, and what else an entry says is kept', async ({ page, server, seen }) => {
  await open(page, server);
  const depthOf = says => page.evaluate(says => { history.replaceState(says, ''); return globalThis.__probe.run('history.depth'); }, says);
  const nothing = [null, 'text', 7, true, [1], {}, { exv2: 3 }, { exv2: null }, { exv2: 'deep' }, { exv2: [2] }, { exv2: {} }, { exv2: { depth: '2' } },
    { exv2: { depth: 1.5 } }, { exv2: { depth: -1 } }, { exv2: { depth: 0 } }, { exv2: { depth: 100 } }, { exv2: { depth: 1e9 } }, { exv2: { depth: null } },
    { depth: 2 }, { other: { depth: 2 } }];
  for (const says of nothing) expect(await depthOf(says), JSON.stringify(says)).toBe('0');
  for (const depth of [1, 2, 99]) expect(await depthOf({ exv2: { depth } }), `${depth} deep`).toBe(String(depth));
  expect(await depthOf({ exv2: { depth: 4, more: 'x' }, theirs: 1 }), 'with more beside it').toBe('4');

  // Written over: the depth, and nothing else that the entry says.
  await page.evaluate(() => history.replaceState({ theirs: 'kept', exv2: { depth: 5, more: 'x' } }, ''));
  expect(await run(page, 'history.mark', 0)).toBe('true');
  expect((await trail(page)).says).toEqual({ theirs: 'kept', exv2: { depth: 0, more: 'x' } });
  expect(await run(page, 'history.depth')).toBe('0');
  expect(await run(page, 'history.mark', 3)).toBe('true');
  expect((await trail(page)).says).toEqual({ theirs: 'kept', exv2: { depth: 3, more: 'x' } });
  // An entry that says something of another shape says only the depth afterwards.
  for (const says of [null, 'text', [1, 2], { exv2: 'deep' }]) {
    await page.evaluate(says => history.replaceState(says, ''), says);
    expect(await run(page, 'history.mark', 1), JSON.stringify(says)).toBe('true');
    expect((await trail(page)).says, JSON.stringify(says)).toEqual({ exv2: { depth: 1 } });
  }
  expect(await run(page, 'history.walks'), 'writing on an entry is no walk').toBe('');
  expect((await trail(page)).address).toBe(address(server));
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('the trail: what an entry says outlives the page, and a page that is loaded again finds its trail as it was', async ({ page, server, seen }) => {
  await open(page, server);
  expect(await atATap(page, 'history.push', 1)).toBe('true');
  expect(await atATap(page, 'history.push', 2)).toBe('true');
  const before = await trail(page);
  await page.reload();
  await until(page, () => document.getElementById('state').textContent === 'ready');
  expect(await run(page, 'history.depth'), 'the page that was loaded again stands on the entry it stood on').toBe('2');
  expect(await trail(page)).toEqual(before);
  expect(await run(page, 'history.walks'), 'and a load is no walk').toBe('');

  // Back from there: the entry below, which the page before made. Whether the browser walks there within the page
  // or loads the page again for it is the browser's choice. Either way the page then stands on an entry that says 1.
  await page.evaluate(() => { globalThis.__samePage = true; });
  await page.goBack();
  await until(page, () => !!globalThis.__probe && globalThis.__probe.run('history.depth') === '1');
  const same = await page.evaluate(() => globalThis.__samePage === true);
  console.log(`[${test.info().project.name}] Back onto an entry that the page made before it was loaded again: ${same ? 'a walk within the page' : 'the page is loaded again'}`);
  if (same) expect(await walked(page), 'a walk within the page is heard').toBe('1');
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('the trail: an address changed by hand is an entry that says nothing, and the page hears of it', async ({ page, server, seen }) => {
  await open(page, server);
  expect(await atATap(page, 'history.push', 1)).toBe('true');
  const before = await trail(page);
  await page.evaluate(() => { location.hash = 'elsewhere'; });
  expect(await walked(page)).toBe('0');
  expect(await trail(page)).toEqual({ says: null, length: before.length + 1, address: before.address + '#elsewhere' });
  await page.goBack();
  expect(await walked(page)).toBe('1');
  expect((await trail(page)).address).toBe(before.address);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('the trail: a browser that refuses says so through the module, and nothing is thrown', async ({ page, server, seen, browserName }) => {
  await open(page, server);
  // An entry to walk back over, made while the browser still makes one: a walk from the page's first entry would
  // not reach the browser at all, where it lists its entries.
  expect(await atATap(page, 'history.push', 1)).toBe('true');
  // Replaced on the prototype, where WebKit keeps what a test puts in the browser's place.
  await page.evaluate(() => {
    const real = { push: History.prototype.pushState, replace: History.prototype.replaceState, go: History.prototype.go };
    globalThis.__history = { real, calls: [] };
    const refuse = name => function () { globalThis.__history.calls.push(name); throw new DOMException('Attempt to use history.' + name + '() more than 100 times per 30 seconds', 'SecurityError'); };
    History.prototype.pushState = refuse('pushState');
    History.prototype.replaceState = refuse('replaceState');
    History.prototype.go = refuse('go');
  });
  expect(await run(page, 'history.push', 2), 'an entry that the browser throws at').toBe('false');
  expect(await run(page, 'history.mark', 0)).toBe('false');
  expect(await run(page, 'history.go', -1), 'a walk that the browser throws at').toBe('false');
  expect(await page.evaluate(() => globalThis.__history.calls), 'each was asked of the browser, once').toEqual(['pushState', 'replaceState', 'go']);
  expect(await trail(page), 'and the page stands where it stood').toMatchObject({ says: { exv2: { depth: 1 } } });
  expect(await run(page, 'history.walks'), 'with no walk heard of').toBe('');

  // A browser that does nothing and says nothing, as Chromium did with a page that asked too often.
  await page.evaluate(() => { History.prototype.pushState = function () {}; History.prototype.replaceState = function () {}; });
  expect(await run(page, 'history.push', 2), 'an entry that was not made').toBe('false');
  expect(await run(page, 'history.mark', 3)).toBe('false');
  expect(await run(page, 'history.depth')).toBe('1');

  // One that will not say what an entry says.
  await page.evaluate(() => {
    History.prototype.pushState = globalThis.__history.real.push;
    Object.defineProperty(History.prototype, 'state', { configurable: true, get() { throw new DOMException('no', 'SecurityError'); } });
  });
  expect(await run(page, 'history.depth'), 'an entry that cannot be asked is as deep as nothing').toBe('0');
  expect(await run(page, 'history.push', 1), 'and one that cannot be asked afterwards counts as not made').toBe('false');

  // The real browser, asked more often than any app asks: every answer is true to where the page stands.
  await page.goto(address(server) + '?again');
  await until(page, () => document.getElementById('state').textContent === 'ready');
  const asked = await page.evaluate(() => {
    const answers = [];
    for (let i = 0; i < 120; i++) {
      const depth = i % 99 + 1;
      const made = globalThis.__probe.run('history.push', String(depth));
      const says = history.state && history.state.exv2 ? history.state.exv2.depth : 0;
      answers.push([made, depth, says]);
    }
    return answers;
  });
  const made = asked.filter(([answer]) => answer === 'true');
  const refused = asked.filter(([answer]) => answer === 'false');
  expect(made.length + refused.length, 'a plain yes or no each time').toBe(120);
  for (const [, depth, says] of made) expect(says, 'an entry that was made says its depth').toBe(depth);
  let last = 0;
  for (const [answer, depth, says] of asked) {
    if (answer === 'true') last = depth;
    else expect(says, 'after a refusal the page stands where it stood').toBe(last);
  }
  console.log(`[${browserName}] 120 entries asked for in a row: ${made.length} made, ${refused.length} refused`);
  if (browserName === 'webkit') expect(refused.length, 'WebKit refuses a page that asks more than a hundred times in half a minute').toBeGreaterThan(0);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('the way back on a real browser: Back closes what is on top, and what the app closes by itself is walked back over', async ({ page, server, seen }) => {
  await open(page, server);
  await run(page, 'way.start');
  const first = await trail(page);
  expect(first.says, 'a start on a fresh entry writes nothing on it').toBeNull();

  await atATap(page, 'way.on', 'player');
  await atATap(page, 'way.on', 'figure');
  expect(await trail(page)).toEqual({ says: { exv2: { depth: 2 } }, length: first.length + 2, address: first.address });

  // The browser's Back: the figure goes, the player stays, and the browser is asked for nothing more.
  await page.goBack();
  await expect.poll(() => run(page, 'way.top')).toBe('player');
  expect(await run(page, 'way.closed')).toBe('figure');
  expect(await run(page, 'history.depth')).toBe('1');

  // The app closes something by itself: the browser walks back over its entry, and that walk closes nothing.
  await atATap(page, 'way.on', 'keypad');
  expect(await run(page, 'history.depth')).toBe('2');
  await run(page, 'history.walks');
  await run(page, 'way.off', 'keypad');
  expect(await walked(page)).toBe('1');
  expect(await run(page, 'way.top')).toBe('player');
  expect(await run(page, 'way.closed'), 'the app\'s own walk is not taken for the user\'s').toBe('');

  // Something goes and something else comes on before the browser has walked: its entry is made after the walk.
  await atATap(page, 'way.on', 'figure');
  await run(page, 'history.walks');
  expect(await page.evaluate(() => {
    globalThis.__probe.run('way.off', 'figure');
    globalThis.__probe.run('way.on', 'keypad');
    return [globalThis.__probe.run('way.top'), globalThis.__probe.run('history.depth')];
  }), 'not walked yet: the browser still stands on the figure\'s entry').toEqual(['player keypad', '2']);
  expect(await walked(page)).toBe('1');
  await expect.poll(() => run(page, 'history.depth'), { message: 'the keypad has its entry' }).toBe('2');
  expect(await run(page, 'way.closed')).toBe('');
  await page.goBack();
  await expect.poll(() => run(page, 'way.top')).toBe('player');
  expect(await run(page, 'way.closed')).toBe('keypad');

  // Back again closes the player, and Forward onto the entry of something that is gone is walked back at once.
  await page.goBack();
  await expect.poll(() => run(page, 'way.top')).toBe('');
  expect(await run(page, 'way.closed')).toBe('player');
  await run(page, 'history.walks');
  await page.goForward();
  expect(await walked(page, 2), 'forward by the browser, and back by the app').toBe('1 0');
  expect(await run(page, 'way.top')).toBe('');
  expect(await run(page, 'way.closed')).toBe('');
  expect((await trail(page)).address).toBe(first.address);

  // Loaded again with two things on top: the new page starts with nothing on top, writes that on the entry it
  // stands on, and walks nowhere.
  await atATap(page, 'way.on', 'player');
  await atATap(page, 'way.on', 'figure');
  const deep = await trail(page);
  expect(deep.says).toEqual({ exv2: { depth: 2 } });
  await page.reload();
  await until(page, () => document.getElementById('state').textContent === 'ready');
  expect(await run(page, 'history.depth')).toBe('2');
  await run(page, 'way.start');
  expect(await trail(page)).toEqual({ says: { exv2: { depth: 0 } }, length: deep.length, address: deep.address });
  await atATap(page, 'way.on', 'player');
  expect(await run(page, 'history.depth')).toBe('1');
  await page.goBack();
  await expect.poll(() => run(page, 'way.top')).toBe('');
  expect(await run(page, 'way.closed')).toBe('player');
  expect(await run(page, 'history.walks'), 'the one walk was the browser\'s own').toBe('0');
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

// What the browser's own Back does with an entry that the page made by itself,
// with no touch of the user's in the seconds before. Safari and Chrome jump
// over the entry that such a one was made from (WebKit bugs 241885 and 261611,
// Chromium's docs/history_manipulation_intervention.md). Their Back button is
// not within a test's reach: a test asks the browser to go back through its
// own steering, which may or may not be held to the same rule. So this test
// judges nothing about the jump. It says what this browser's steering does,
// and holds only what has to be true either way: the page is told where it
// has landed, or it is gone.
test('the trail: what this browser\'s Back does with an entry that no touch made is said, whatever it is', async ({ page, server, seen, browserName }) => {
  test.setTimeout(60_000);
  await open(page, server);
  expect(await atATap(page, 'history.push', 1), 'the first entry is made at a tap').toBe('true');
  // The second is made by the page itself, once the browser no longer counts the tap as recent. Asking the page
  // anything from here would count as a touch in a test, so the page waits by itself and says when it is done.
  await page.evaluate(() => {
    const active = () => !!(navigator.userActivation && navigator.userActivation.isActive);
    const began = Date.now();
    const wait = () => {
      if (active() && Date.now() - began < 20000) return setTimeout(wait, 250);
      globalThis.__alone = { made: globalThis.__probe.run('history.push', '2'), active: active(), knows: !!navigator.userActivation, afterMs: Date.now() - began };
    };
    setTimeout(wait, 250);
  });
  await page.waitForFunction(() => !!globalThis.__alone, null, { timeout: 40_000 });
  const alone = await page.evaluate(() => globalThis.__alone);
  expect(alone.made, 'the browser makes the entry').toBe('true');
  await page.goBack().catch(() => null);
  // Either the page hears that the browser has walked, or it is another page that stands there now.
  const heard = [];
  let now = null;
  await expect.poll(async () => {
    now = await page.evaluate(() => globalThis.__probe
      ? { depth: globalThis.__probe.run('history.depth'), walks: globalThis.__probe.run('history.walks') }
      : { gone: location.href }).catch(() => ({ gone: 'a page that cannot be asked' }));
    if (now.walks) heard.push(...now.walks.split(' '));
    return heard.length > 0 || 'gone' in now;
  }, { message: 'the page has been told of a walk, or it is gone' }).toBe(true);
  const recent = alone.knows ? `counted a touch as recent for ${alone.afterMs} ms` : 'cannot say whether a touch is recent';
  const landed = 'gone' in now ? `another page: ${now.gone}` : `depth ${now.depth} (walks heard: ${heard.join(' ')})`;
  console.log(`[${browserName}] an entry made with no touch (the browser ${recent}): Back from it lands on ${landed}`);
  if (!('gone' in now)) {
    expect(['0', '1'], 'the page stands on one of its own entries below').toContain(now.depth);
    expect(heard.join(' '), 'and was told that the browser walked there').toBe(now.depth);
  }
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
  // Every chime of the core: the player's two and the routine's three. And the
  // one note that is v2's own, at Done: a tone like the others, half as loud.
  const chimes = [[[660, 0.14], [880, 0.2]], [[660, 0.15], [880, 0.15], [1100, 0.3]], [[660, 0.14], [520, 0.18]], [[880, 0.16]], [[660, 0.1]]];
  for (const pattern of chimes) {
    const loudness = pattern === chimes.at(-1) ? 0.5 : 1;
    const played = {};
    for (const [who, text] of Object.entries(source)) {
      await page.evaluate(() => { globalThis.__audio.tones = []; });
      // The routine keeps its context in a variable of its module. Here it is one of the function's own.
      await page.evaluate(`(() => { let audio; const play = (${text}); play(${JSON.stringify(pattern)}); })()`);
      played[who] = (await audio(page)).tones;
    }
    const time = (await page.evaluate(() => { globalThis.__audio.tones = []; return globalThis.__audio.time; }));
    expect(await chime(page, pattern.map(([hertz, seconds]) => hertz + '/' + seconds + (loudness === 1 ? '' : 'x' + loudness)).join(' '))).toBe('');
    played.platform = (await audio(page)).tones;

    expect(played.chime.length, 'one tone for each note').toBe(pattern.length);
    expect(played.chime[0], 'the classic app\'s first tone, to be sure of what is compared').toMatchObject({
      type: 'sine', into: 'a gain', gainInto: 'the speaker', start: time + 0.02, frequency: [['value', pattern[0][0]]],
    });
    expect(played.beep, 'the classic app\'s two functions play alike').toEqual(played.chime);
    const swells = played.chime.map(tone => tone.gain.map(([, to]) => to));
    expect(swells, 'each swells to one loudness and fades').toEqual(pattern.map(() => [0.0001, 0.18, 0.0001]));
    const wanted = played.chime.map(tone => ({ ...tone, gain: tone.gain.map(([how, to, at]) => [how, to === 0.18 ? 0.18 * loudness : to, at]) }));
    expect(played.platform, `${JSON.stringify(pattern)}: and the platform module plays what they play, ${loudness} times as loud`).toEqual(wanted);
  }
  // Past the moment at which the module looks whether the sound's clock moves.
  await sleep(600);
  const end = await audio(page);
  expect(end.tones.every(tone => tone.disconnected === 0 && tone.gainDisconnected === 0 && tone.stop.length === 1), 'no tone was taken back').toBe(true);
  expect([end.suspends, end.resumes], 'and sound in working order is left alone').toEqual([0, 0]);
  expect(await run(page, 'sound.state')).toBe('running');
  expect(await run(page, 'sound.counts'), 'five chimes, none given up, the clock never stood').toBe('5 0 0');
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

// ————— files —————

// What JavaScript makes of a file: how many bytes, how many different ones,
// and the probe's fingerprint of them (FNV-1a, 32 bits).
const fileInPage = (page, url) => page.evaluate(async url => {
  const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
  let h = 0x811c9dc5;
  for (const b of bytes) { h ^= b; h = Math.imul(h, 16777619); }
  return { answer: `=${bytes.length} ${(h >>> 0).toString(16)}`, size: bytes.length, values: new Set(bytes).size };
}, url);
// The same file through the module. Its answer comes later: the test waits for the answer, not for a time.
async function fileThroughModule(page, url) {
  const ticket = await run(page, 'files.fetch', url);
  await until(page, ticket => globalThis.__probe.run('files.result', ticket) !== '', ticket);
  return run(page, 'files.result', ticket);
}

test('files: the bytes of a thumbnail, a figure and a font arrive as they are', async ({ page, server, seen }) => {
  await open(page, server);
  const files = ['../../img/thumb/ab-machine.webp', '../../img/gen/calf-press.webp', '../../shell/fonts/Inter-SemiBold.otf'];
  const inPage = [];
  for (const url of files) {
    inPage.push(await fileInPage(page, url));
    expect(inPage.at(-1).size, url).toBeGreaterThan(1000);
    expect(await fileThroughModule(page, url), url).toBe(inPage.at(-1).answer);
  }
  expect(inPage.some(file => file.values === 256), 'one of them holds every value a byte can have').toBe(true);
  // Asked for all at once, each is answered for itself.
  const tickets = await page.evaluate(files => files.map(url => globalThis.__probe.run('files.fetch', url)), [...files].reverse());
  await until(page, tickets => tickets.every(ticket => globalThis.__probe.run('files.result', ticket) !== ''), tickets);
  expect(await page.evaluate(tickets => tickets.map(ticket => globalThis.__probe.run('files.result', ticket)), tickets)).toEqual(inPage.map(file => file.answer).reverse());
  expect(await run(page, 'files.failed'), 'nothing failed').toBe('0');
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('files: one that is not there, is refused or cannot be reached is counted, and nothing is thrown', async ({ page, server, seen }) => {
  await open(page, server);
  // Three files that this window has not had yet: one it has, the browser hands over again without asking.
  const [there, refusedOne, unreachable] = ['ab-machine', 'ankle-cars', 'ab-iso-hold'].map(name => `../../img/thumb/${name}.webp`);
  expect(await fileThroughModule(page, '../../img/thumb/no-such-figure.webp')).toBe('!HTTP 404 for ../../img/thumb/no-such-figure.webp');
  await server.ctl('/__refuse?path=ankle-cars.webp');
  expect(await fileThroughModule(page, refusedOne), 'the server refuses it').toBe('!HTTP 503 for ' + refusedOne);
  await server.ctl('/__refuse?path=');
  // No answer at all. What the browser calls that is its own affair: it is kept as the browser said it.
  await server.ctl('/__dead?on=1');
  const dead = await fileThroughModule(page, unreachable);
  await server.ctl('/__dead?on=0');
  expect(dead, 'the server cannot be reached').toMatch(/^!(?!HTTP )\S.* for \.\.\/\.\.\/img\/thumb\/ab-iso-hold\.webp$/);
  expect(await run(page, 'files.failed')).toBe('3');
  // And the next one arrives whole, as do the two that did not come before.
  for (const url of [there, refusedOne, unreachable]) expect(await fileThroughModule(page, url), url).toBe((await fileInPage(page, url)).answer);
  expect(await run(page, 'files.failed')).toBe('3');
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

// ————— the user's own files, and the clipboard —————
//
// A browser opens its list of files, lets a page hand one out and lets it
// write on the clipboard only while it answers a touch of the user's. So all
// of it is asked for here at a real tap on the page's button (atATap), and so
// is what the classic app does.

// How the classic app hands out a backup and how it copies a text, as they
// stand in its source: a program that puts both on the page as `__classic`,
// with the parts of the app that they ask replaced by what the test says.
function classicFilesAndClipboard() {
  const source = fs.readFileSync(path.join(REPO, 'js', 'app.js'), 'utf8');
  const find = (what, pattern) => {
    const found = pattern.exec(source);
    if (!found) throw new Error(`js/app.js ${what} another way now: read how, and bring platform/ and this test in step`);
    return found[1];
  };
  return `globalThis.__classic = {
    said: [],
    export(name, text) {
      const store = { exportData: () => text, localDate: () => name.replace(/^exercises-backup-|\\.json$/g, '') }, toast = words => { globalThis.__classic.said.push(words); };
      ${find('tells the Mac app\'s window', /^export (const NATIVE = .*;)$/m)}
      ${find('calls the native side', /^(function invoke\(cmd, args\) \{\n[\s\S]*?\n\})$/m)}
      ${find('exports a backup', /^(async function doExport\(\) \{\n[\s\S]*?\n\})$/m)}
      return doExport();
    },
    copy: (${find('copies a text', /^(async function copyText\(text\) \{\n[\s\S]*?\n\})$/m)}),
  };`;
}

// One of those, at a real tap, and what it came to.
async function classicAtATap(page, what, ...args) {
  await page.evaluate(([what, args]) => {
    document.getElementById('tap').onclick = e => { e.target.answer = globalThis.__classic[what](...args); };
  }, [what, args]);
  await page.click('#tap');
  return page.evaluate(async () => document.getElementById('tap').answer);
}

// What an export could hold: a figure outside the basic plane, both line separators, quotes, and a size of a few years.
const BACKUP = JSON.stringify({ app: 'exercises', note: 'Elevação · 🏋️ · \u2028 · "x"', log: Array.from({ length: 20000 }, (_, i) => ({ t: 1.7e12 + i, ex: 'calf-press', v: 30 })) }, null, 2) + '\n';

test('a backup goes out as a download, under its name and to the character, as the classic app hands it out', async ({ page, server, seen }) => {
  await page.clock.install();
  await open(page, server);
  await page.evaluate(classicFilesAndClipboard());
  // What the browser is handed, and when it is taken back.
  await page.evaluate(() => {
    const { createObjectURL, revokeObjectURL } = URL;
    globalThis.__blobs = [];
    URL.createObjectURL = blob => {
      const url = createObjectURL.call(URL, blob);
      globalThis.__blobs.push({ url, type: blob.type, size: blob.size, taken: null });
      return url;
    };
    URL.revokeObjectURL = url => {
      revokeObjectURL.call(URL, url);
      globalThis.__blobs.find(blob => blob.url === url).taken = Date.now();
    };
  });
  const name = 'exercises-backup-2026-12-25.json';
  const out = async (way, ...args) => {
    const [download] = await Promise.all([page.waitForEvent('download'), way(page, ...args)]);
    return { name: download.suggestedFilename(), text: fs.readFileSync(await download.path(), 'utf8') };
  };
  const classic = await out(classicAtATap, 'export', name, BACKUP);
  const ours = await out(atATap, 'backup.save', name, BACKUP);
  expect(await toldSoon(page), 'it is out, and no place is named: a browser says none').toBe('saved');
  expect(ours.name).toBe(name);
  expect(ours.text === BACKUP, 'every character').toBe(true);
  expect({ ...ours, text: ours.text.length }, 'the same file as the classic app\'s').toEqual({ ...classic, text: classic.text.length });
  expect(ours.text === classic.text).toBe(true);
  expect(await page.evaluate(() => globalThis.__classic.said)).toEqual(['Backup downloaded']);

  // The classic app takes the text back from under the link at once. The browser may still be reading it: v2 leaves it there for a minute.
  const blobs = () => page.evaluate(() => globalThis.__blobs.map(({ type, size, taken }) => ({ type, size, taken: taken !== null })));
  const size = Buffer.byteLength(BACKUP);
  expect(await blobs()).toEqual([{ type: 'application/json', size, taken: true }, { type: 'application/json', size, taken: false }]);
  await page.clock.fastForward(61000);
  expect((await blobs())[1].taken, 'and no longer').toBe(true);
  expect(await run(page, 'told'), 'nothing more is said of it').toBe('');

  // A browser that makes no file of it.
  await page.evaluate(() => { URL.createObjectURL = () => { throw new TypeError('no room for it'); }; });
  await atATap(page, 'backup.save', name, '{}');
  expect(await toldSoon(page)).toBe('not saved: no room for it');
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('a backup in the window of the Mac app is written by its native side, as for the classic app, and nothing is downloaded', async ({ page, server, seen }) => {
  await open(page, server);
  await page.evaluate(classicFilesAndClipboard());
  let downloads = 0;
  page.on('download', () => { downloads++; });
  // The native side as Tauri puts it on the page: a call by name that ends in a value, or in the text of a refusal.
  await page.evaluate(() => {
    globalThis.__asked = [];
    globalThis.__answer = () => '/Users/one/Downloads/exercises-backup-2026-12-25.json';
    const invoke = by => async (command, args) => { globalThis.__asked.push([by, command, args]); return globalThis.__answer(); };
    globalThis.__TAURI_INTERNALS__ = { invoke: invoke('internals') };
    globalThis.__both = () => { globalThis.__TAURI__ = { core: { invoke: invoke('core') } }; };
  });
  const name = 'exercises-backup-2026-12-25.json', text = '{"log":[]}\n';
  const both = async () => {
    await classicAtATap(page, 'export', name, text);
    await atATap(page, 'backup.save', name, text);
    const ours = await toldSoon(page);
    const [asked, said] = await page.evaluate(() => [globalThis.__asked.splice(0), globalThis.__classic.said.splice(0)]);
    expect(asked.length, 'each asks once').toBe(2);
    expect(asked[1], 'and both ask the same').toEqual(asked[0]);
    return { ours, asked: asked[1], classic: said };
  };
  expect(await both()).toEqual({ ours: 'saved as /Users/one/Downloads/' + name, asked: ['internals', 'save_backup', { name, contents: text }], classic: ['Saved to Downloads/' + name] });

  // A refusal comes as a text from the native side, and as an error from what stands in between.
  await page.evaluate(() => { globalThis.__answer = () => { throw 'could not write the file: No space left on device'; }; });
  expect(await both()).toMatchObject({ ours: 'not saved: could not write the file: No space left on device', classic: ['Export failed: could not write the file: No space left on device'] });
  await page.evaluate(() => { globalThis.__answer = () => { throw new Error('the window is closing'); }; });
  expect(await both()).toMatchObject({ ours: 'not saved: the window is closing', classic: ['Export failed: the window is closing'] });

  // Where the window offers its other way to call, that one is asked.
  await page.evaluate(() => { globalThis.__both(); globalThis.__answer = () => '/a/b/c.json'; });
  expect(await both()).toMatchObject({ ours: 'saved as /a/b/c.json', asked: ['core', 'save_backup', { name, contents: text }] });

  // A window with nobody to call.
  await page.evaluate(() => { delete globalThis.__TAURI__; globalThis.__TAURI_INTERNALS__ = {}; });
  await classicAtATap(page, 'export', name, text);
  await atATap(page, 'backup.save', name, text);
  expect(await toldSoon(page)).toBe('not saved: desktop bridge unavailable');
  expect(await page.evaluate(() => globalThis.__classic.said)).toEqual(['Export failed: desktop bridge unavailable']);
  expect(downloads, 'no download anywhere').toBe(0);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('a backup that is chosen comes in to the character, and a list of files that is closed again says so', async ({ page, context, server, seen, browserName }) => {
  await open(page, server);
  const ask = async () => (await Promise.all([page.waitForEvent('filechooser'), atATap(page, 'backup.choose')]))[0];
  const fields = () => page.evaluate(() => [...document.querySelectorAll('input[type=file]')].map(field => [field.accept, field.multiple, field.checkVisibility()]));

  const chooser = await ask();
  expect(chooser.isMultiple()).toBe(false);
  expect(await fields(), 'the classic app\'s own asking: one file, a JSON one, and nothing of it to be seen').toEqual([['application/json', false, false]]);
  expect(fs.readFileSync(path.join(REPO, 'js', 'app.js'), 'utf8')).toContain('<input type="file" id="importFile" accept="application/json" hidden>');
  await chooser.setFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(BACKUP) });
  expect(await toldSoon(page) === 'chosen: ' + BACKUP, 'every character').toBe(true);
  expect(await fields(), 'nothing is left on the page').toEqual([]);

  // The same file once more, one that is empty, and one that is no text: what a browser makes of it, as `file.text()` in the classic app does.
  for (const bytes of [Buffer.from(BACKUP), Buffer.alloc(0), Buffer.from([0xef, 0xbb, 0xbf, 0x7b, 0xff, 0x7d])]) {
    await (await ask()).setFiles({ name: 'backup.json', mimeType: 'application/json', buffer: bytes });
    expect(await toldSoon(page) === 'chosen: ' + new TextDecoder().decode(bytes), `${bytes.length} bytes`).toBe(true);
  }

  // The list is closed and nothing chosen. Chromium can be told to close it. For WebKit the page says what a browser says then.
  if (browserName === 'chromium') {
    const session = await context.newCDPSession(page);
    await session.send('Page.setInterceptFileChooserDialog', { enabled: true, cancel: true });
    await atATap(page, 'backup.choose');
    expect(await toldSoon(page)).toBe('none chosen');
    await session.send('Page.setInterceptFileChooserDialog', { enabled: true });
    await session.detach();
  } else {
    await ask();
    await page.evaluate(() => { document.querySelector('input[type=file]').dispatchEvent(new Event('cancel', { bubbles: true })); });
    expect(await toldSoon(page)).toBe('none chosen');
  }
  expect(await fields()).toEqual([]);
  // And one that says it with an empty list.
  await (await ask()).setFiles([]);
  const emptied = await page.evaluate(() => {
    const field = document.querySelector('input[type=file]');
    if (field) field.dispatchEvent(new Event('change', { bubbles: true }));
    return field !== null;
  });
  expect(await toldSoon(page), `the browser ${emptied ? 'said nothing by itself' : 'said it'}`).toBe('none chosen');
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('a backup that cannot be read says why, and of two askings only the last one counts', async ({ page, server, seen }) => {
  await open(page, server);
  const ask = async () => (await Promise.all([page.waitForEvent('filechooser'), atATap(page, 'backup.choose')]))[0];
  const file = text => ({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  // The browser reads a file when the test lets it.
  await page.evaluate(() => {
    const read = Blob.prototype.text;
    globalThis.__reads = [];
    Blob.prototype.text = function () {
      return new Promise((done, failed) => {
        globalThis.__reads.push({ read: () => read.call(this).then(done, failed), fail: () => failed(new DOMException('The requested file could not be read.', 'NotReadableError')) });
      });
    };
  });
  const then = (k, how) => page.evaluate(([k, how]) => { globalThis.__reads[k][how](); }, [k, how]);

  await (await ask()).setFiles(file('one'));
  await then(0, 'fail');
  expect(await toldSoon(page)).toBe('not read: The requested file could not be read.');

  // A file that takes its time, and another asking meanwhile: the first one is no longer waited for.
  await (await ask()).setFiles(file('two'));
  const later = await ask();
  await then(1, 'read');
  await later.setFiles(file('three'));
  await then(2, 'read');
  expect(await toldSoon(page)).toBe('chosen: three');
  // The same with one that failed, and with a list that was left open: its field goes with the next asking.
  await (await ask()).setFiles(file('four'));
  await ask();
  await then(3, 'fail');
  const last = await ask();
  expect(await page.evaluate(() => document.querySelectorAll('input[type=file]').length)).toBe(1);
  await last.setFiles(file('five'));
  await then(4, 'read');
  expect(await toldSoon(page)).toBe('chosen: five');
  // And with a list that is closed only after the next asking: what the browser says of it then, it says to a field that has gone.
  await ask();
  await page.evaluate(() => { globalThis.__before = document.querySelector('input[type=file]'); });
  const next = await ask();
  await page.evaluate(() => { globalThis.__before.dispatchEvent(new Event('cancel')); });
  expect(await run(page, 'told')).toBe('');
  await next.setFiles(file('six'));
  await then(5, 'read');
  expect(await toldSoon(page)).toBe('chosen: six');
  expect(await run(page, 'told')).toBe('');
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('the clipboard: a text is copied as the classic app copies it, also where the browser has only the old way', async ({ page, context, server, seen, browserName }) => {
  await open(page, server);
  await page.evaluate(classicFilesAndClipboard());
  const code = 'exsync1:' + Buffer.from(JSON.stringify({ token: 'x'.repeat(93), gist: 'aa5a315d61ae9438b18d' })).toString('base64');
  // Every text that is copied by selection, as the browser is about to copy it, and what the page then holds.
  await page.evaluate(() => {
    globalThis.__copied = [];
    addEventListener('copy', () => {
      const field = document.activeElement;
      globalThis.__copied.push([field.localName, field.value.slice(field.selectionStart, field.selectionEnd), field.readOnly]);
    });
    globalThis.__left = () => document.querySelectorAll('textarea').length;
  });
  const both = async text => {
    const classic = await classicAtATap(page, 'copy', text);
    await atATap(page, 'clipboard.copy', text);
    const told = await toldSoon(page);
    expect(told, 'both say the same of it').toBe(classic ? 'copied' : 'not copied');
    const copied = await page.evaluate(() => globalThis.__copied.splice(0));
    expect(copied[1], 'and copied the same way').toEqual(copied[0]);
    expect(await page.evaluate(() => globalThis.__left()), 'nothing is left on the page').toBe(0);
    return { told, by: copied.length ? 'selection' : 'the browser', field: copied[1] };
  };

  // As this browser is, with nothing stood in.
  if (browserName === 'chromium') {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    expect(await both(code)).toEqual({ told: 'copied', by: 'the browser', field: undefined });
    await classicAtATap(page, 'copy', 'something else');
    await atATap(page, 'clipboard.copy', code);
    expect(await toldSoon(page)).toBe('copied');
    expect(await page.evaluate(() => navigator.clipboard.readText()), 'it is on the clipboard').toBe(code);
  } else {
    const found = await both(code);
    console.log(`[${browserName}] a text that is copied at a tap, with nothing stood in: ${found.told}, by ${found.by}`);
  }

  // The browser's clipboard, asked and answering.
  await page.evaluate(() => {
    globalThis.__written = [];
    globalThis.__write = async text => { globalThis.__written.push(text); };
    Object.defineProperty(Navigator.prototype, 'clipboard', { configurable: true, get: () => globalThis.__write && { writeText: text => globalThis.__write(text) } });
  });
  expect(await both(code)).toEqual({ told: 'copied', by: 'the browser', field: undefined });
  expect(await page.evaluate(() => globalThis.__written.splice(0))).toEqual([code, code]);

  // It says no, or there is none on this page: the text is selected in a field and copied from there.
  const text = code + '\nand a second line · 🏋️';
  for (const without of ['refuses', 'none']) {
    await page.evaluate(without => { globalThis.__write = without === 'none' ? null : async () => { throw new DOMException('Write permission denied.', 'NotAllowedError'); }; }, without);
    expect(await both(text), without).toEqual({ told: 'copied', by: 'selection', field: ['textarea', text, true] });
  }

  // Nor can that be done.
  for (const how of ['says no', 'throws']) {
    await page.evaluate(how => { Document.prototype.execCommand = () => { if (how === 'throws') throw new Error('not allowed'); return false; }; }, how);
    expect(await both(text), how).toEqual({ told: 'not copied', by: 'the browser', field: undefined });
  }
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('the clipboard: copying by selection gives the keyboard back to what had it, also inside a shadow root', async ({ page, server, seen }) => {
  await open(page, server);
  // The app's canvas stands in a shadow root, and what has the keyboard there is not the document's to name.
  await page.evaluate(() => {
    Object.defineProperty(Navigator.prototype, 'clipboard', { configurable: true, get: () => undefined });
    const host = document.createElement('div');
    host.id = 'host';
    host.attachShadow({ mode: 'open' }).innerHTML = '<p id="inner" tabindex="0">Copy</p>';
    document.body.append(host);
    host.shadowRoot.getElementById('inner').onclick = () => { globalThis.__probe.run('clipboard.copy', 'a text'); };
  });
  await page.click('#inner');
  expect(await toldSoon(page)).toBe('copied');
  expect(await page.evaluate(() => [document.activeElement.id, document.activeElement.shadowRoot?.activeElement?.id])).toEqual(['host', 'inner']);
  // Where nothing had it, nothing gets it.
  await page.evaluate(() => { document.activeElement.shadowRoot.activeElement.blur(); globalThis.__probe.run('clipboard.copy', 'a text'); });
  await toldSoon(page);
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

// ————— the edge of the screen, and keys on their way —————

// The classic app's function that measures what a device keeps of the bottom
// edge, as it stands in its source.
function classicSafeBottom() {
  const found = /^function safeBottom\(\) \{\n[\s\S]*?\n\}$/m.exec(fs.readFileSync(path.join(REPO, 'js', 'app.js'), 'utf8'));
  if (!found) throw new Error('js/app.js has no function safeBottom() any more: read how it measures the edge now, and bring platform/ and this test in step');
  return found[0];
}
// Chromium can be told to keep a part of the screen's edges, as a phone does. WebKit's test browser cannot.
// An edge that is not named is kept no longer.
async function keepEdges(context, page, edges) {
  const insets = {};
  for (const [edge, pixels] of Object.entries(edges)) Object.assign(insets, { [edge]: pixels, [edge + 'Max']: pixels });
  const session = await context.newCDPSession(page);
  await session.send('Emulation.setSafeAreaInsetsOverride', { insets });
  await session.detach();
}
const keepBottom = (context, page, pixels) => keepEdges(context, page, { bottom: pixels });
// How the classic app's stylesheet stands the cross of its image viewer off
// the right edge, as it is written there: so many pixels at least, and so
// many beside what the device keeps.
function classicCross() {
  const rule = /^\.v-close \{\n([\s\S]*?)\n\}$/m.exec(fs.readFileSync(path.join(REPO, 'css', 'style.css'), 'utf8'));
  const right = rule && /^\s*right: (.+);$/m.exec(rule[1]);
  const read = right && /^max\((\d+)px, calc\(env\(safe-area-inset-right, 0px\) \+ (\d+)px\)\)$/.exec(right[1]);
  if (!read) throw new Error('css/style.css stands the cross of the viewer off the right edge another way now: read how, and bring platform/ and this test in step');
  return { right: right[1], least: Number(read[1]), beside: Number(read[2]) };
}

test('the page: what a device keeps of the bottom edge is measured as the classic app measures it', async ({ page, context, server, seen, browserName }) => {
  await open(page, server);
  const classic = () => page.evaluate(`(${classicSafeBottom()})()`);
  const children = () => page.evaluate(() => document.body.childElementCount);
  const before = await children();
  expect(await run(page, 'page.safeBottom'), 'a build machine\'s screen keeps nothing').toBe('0');
  expect(await classic()).toBe(0);
  if (browserName === 'chromium') {
    // A phone held upright, the same phone on its side, and a screen that keeps nothing again.
    for (const pixels of [34, 21, 0]) {
      await keepBottom(context, page, pixels);
      expect(await classic(), `the classic app's own function, with ${pixels} pixels kept`).toBe(pixels);
      expect(await run(page, 'page.safeBottom')).toBe(String(pixels));
    }
  }
  expect(await children(), 'what was put on the page to measure is taken off again').toBe(before);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('the page: what a device keeps of the right edge is what the classic app\'s stylesheet stands its cross by', async ({ page, context, server, seen, browserName }) => {
  await open(page, server);
  const cross = classicCross();
  // Something that is placed by the classic app's own rule: how far it then
  // stands from the right edge, and whether the browser took the rule at all.
  const classic = () => page.evaluate(right => {
    const placed = document.createElement('div');
    placed.style.cssText = 'position:fixed;top:0;width:38px;height:38px;visibility:hidden';
    placed.style.right = right;
    document.body.appendChild(placed);
    const stands = [placed.style.right !== '', document.documentElement.clientWidth - placed.getBoundingClientRect().right];
    placed.remove();
    return stands;
  }, cross.right);
  const children = () => page.evaluate(() => document.body.childElementCount);
  const before = await children();
  expect(await run(page, 'page.safeRight'), 'a build machine\'s screen keeps nothing').toBe('0');
  expect(await classic(), 'so the classic app\'s cross stands as near the edge as it ever does').toEqual([true, cross.least]);
  if (browserName === 'chromium') {
    // A phone on its side with its camera to the right, an older one, a screen that keeps a little, and one that keeps nothing.
    for (const pixels of [59, 44, 3, 0]) {
      // No phone keeps more on one side than on the other. Here the left side does, so that the two are told apart.
      await keepEdges(context, page, { right: pixels, left: pixels + 7, top: 11, bottom: 21 });
      const kept = Number(await run(page, 'page.safeRight'));
      expect(kept).toBe(pixels);
      expect(await classic(), `the classic app's own rule, with ${pixels} pixels kept`).toEqual([true, Math.max(cross.least, kept + cross.beside)]);
      expect(await run(page, 'page.safeBottom'), 'each edge is measured by itself').toBe('21');
    }
    // Upright again: the phone keeps the bottom edge and leaves the right one free.
    await keepEdges(context, page, { bottom: 34 });
    expect([await run(page, 'page.safeRight'), await run(page, 'page.safeBottom')]).toEqual(['0', '34']);
  }
  expect(await children(), 'what was put on the page to measure is taken off again').toBe(before);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('the page: how fine the screen is and whether motion is to be kept down are asked of the browser each time', async ({ browser, server, seen }) => {
  for (const [ratio, reduced] of [[3, true], [1, false], [2, false]]) {
    const { context, page } = await another(browser, { deviceScaleFactor: ratio, reducedMotion: reduced ? 'reduce' : 'no-preference' }, seen.errors);
    await open(page, server);
    expect(await page.evaluate(() => [devicePixelRatio, matchMedia('(prefers-reduced-motion: reduce)').matches]), 'the browser was set up as meant').toEqual([ratio, reduced]);
    expect(Number(await run(page, 'page.pixelRatio'))).toBe(ratio);
    expect(await run(page, 'page.reducedMotion')).toBe(String(reduced));
    // The person changes the setting while the page is open: the next asking has it.
    await page.emulateMedia({ reducedMotion: reduced ? 'no-preference' : 'reduce' });
    expect(await run(page, 'page.reducedMotion')).toBe(String(!reduced));
    await context.close();
  }
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('the page: the words beside a mouse that rests are those of the last who said some, wherever on the page the mouse is, and none leaves nothing behind', async ({ page, server, seen }) => {
  await open(page, server);
  const kept = () => page.evaluate(() => document.body.getAttribute('title'));
  expect(await kept()).toBe(null);
  for (const words of ['2026-10-14 · 11 sets', 'iPhone · just now · this device\niPad · 3 d ago', '"40" & <b>more</b>']) {
    await run(page, 'page.says', words);
    expect(await kept()).toBe(words);
    expect(await wordsAt(page, 20, 20), 'which is where a browser looks for them').toBe(words);
  }
  for (const again of [1, 2]) {
    await run(page, 'page.says', '');
    expect(await kept(), `none, for the ${again === 1 ? 'first' : 'second'} time`).toBe(null);
  }
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('the page: a browser that cannot say how fine its screen is or what the person asked for is taken as a plain one', async ({ page, server, seen }) => {
  // Both belong to the window itself, which is the one object a page keeps for as long as it lives.
  await page.addInitScript(() => {
    const real = globalThis.matchMedia;
    Object.defineProperty(globalThis, 'devicePixelRatio', { get: () => globalThis.__ratio, configurable: true });
    globalThis.matchMedia = function (query) {
      if (globalThis.__media === 'throws') throw new TypeError('no media here');
      return globalThis.__media === 'odd' ? { matches: 'yes' } : globalThis.__media === 'reduce' ? { matches: true } : real.call(this, query);
    };
  });
  await open(page, server);
  for (const ratio of [undefined, null, 0, -2, NaN, 'fine']) {
    await page.evaluate(ratio => { globalThis.__ratio = ratio; }, ratio);
    expect(await page.evaluate(() => String(devicePixelRatio)), 'the browser says what the test stood in').toBe(String(ratio));
    expect(Number(await run(page, 'page.pixelRatio')), String(ratio)).toBe(1);
  }
  await page.evaluate(() => { globalThis.__ratio = '2.5'; });
  expect(Number(await run(page, 'page.pixelRatio')), 'a number that came as text').toBe(2.5);

  await page.evaluate(() => { globalThis.__media = 'reduce'; });
  expect(await run(page, 'page.reducedMotion'), 'the stand-in is the one that is asked').toBe('true');
  for (const media of ['throws', 'odd']) {
    await page.evaluate(media => { globalThis.__media = media; }, media);
    expect(await run(page, 'page.reducedMotion'), media).toBe('false');
  }
  await page.evaluate(() => { globalThis.matchMedia = undefined; });
  expect(await run(page, 'page.reducedMotion'), 'a browser that cannot be asked').toBe('false');
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

// ————— what a browser draws of a number —————

// The classic app writes numbers into its Routine screen as styles: how wide the filling of a bar
// is, and how far the ring around the clock is moved along. A screen of v2 draws the same bar and
// the same ring from what the core says a browser makes of such a number (Drawn in core/). So the
// classic app's own markup is put into a page with its own stylesheet here, the browser draws it,
// and the picture is read: how much of the bar is filled and which part of the ring is lit.
//
// What is taken from js/routine.js is its text, so that a change to how it writes its ring or its
// bars stops this test before it can go on agreeing with a page that is no longer written.
function classicRoutineDrawing() {
  const source = fs.readFileSync(path.join(REPO, 'js', 'routine.js'), 'utf8');
  const find = (what, pattern) => {
    const found = pattern.exec(source);
    if (!found) throw new Error(`js/routine.js writes ${what} another way now: read how, and bring Drawn in core/ and this test in step`);
    return found;
  };
  const size = find('the size of its ring', /^const RING_R = (\d+);\nconst RING_C = 2 \* Math\.PI \* RING_R;$/m);
  const turn = find('the turn of its ring', /^const ringOffset = \(\) => (RING_C \* \(1 - Math\.max\(0, currentRemaining\(\)\) \/ phaseTotal\(\)\));$/m);
  const ring = find('its ring', /<div class="rp-ring">\s*(<svg viewBox="0 0 180 180" aria-hidden="true">\s*<circle class="rr-track" cx="90" cy="90" r="\$\{RING_R\}"><\/circle>\s*<circle class="rr-arc" id="pArc" cx="90" cy="90" r="\$\{RING_R\}"\s*style="stroke-dasharray:\$\{RING_C\};stroke-dashoffset:\$\{ringOffset\(\)\}"><\/circle>\s*<\/svg>)/);
  const piece = find('a piece of the cycle\'s bar', /<span class="cy-seg"><i style="width:\$\{pct\}%"><\/i><\/span>/);
  const card = find('the bar of a card', /<div class="sc-bar"><i style="width:\$\{pct\}%"><\/i><\/div>/);
  const session = find('the bar of a série', /<div class="rp-sess"><i id="pBar" style="width:\$\{(\(elapsedSeconds\(\) \/ TOTAL\) \* 100)\}%"><\/i><\/div>/);
  find('how it moves its ring in place', /^  if \(arc\) arc\.style\.strokeDashoffset = ringOffset\(\);$/m);
  find('how it changes a bar in place', /^  if \(bar\) bar\.style\.width = `\$\{\(elapsedSeconds\(\) \/ TOTAL\) \* 100\}%`;$/m);
  const R = Number(size[1]);
  const C = 2 * Math.PI * R;
  const template = (text, ...names) => new Function(...names, 'return `' + text + '`');
  return {
    R, C,
    /** How far the ring is moved along with so many seconds left of a phase, by the classic app's own sum. */
    turn: (remaining, phase) => new Function('RING_C', 'currentRemaining', 'phaseTotal', `return ${turn[1]}`)(C, () => remaining, () => phase),
    /** The ring as the classic app writes it into the page, moved along by so much. */
    ring: offset => `<div class="rp-ring">${template(ring[1], 'RING_R', 'RING_C', 'ringOffset')(R, C, () => offset)}</div>`,
    /** The three bars, each with the number the classic app would write into it. */
    piece: pct => `<div class="cy-bar">${template(piece[0], 'pct')(pct)}</div>`,
    card: pct => template(card[0], 'pct')(pct),
    session: (elapsed, total) => template(session[0], 'elapsedSeconds', 'TOTAL')(() => elapsed, total),
    /** The width the classic app writes into a série's bar in place. */
    sessionWidth: (elapsed, total) => new Function('elapsedSeconds', 'TOTAL', `return \`\${${session[1]}}%\``)(() => elapsed, total),
  };
}

// The colours of so many points of a picture of one element, as the browser drew it. A change in
// place that the classic app's stylesheet lets glide is taken at its end.
async function coloursOf(page, selector, points) {
  const element = page.locator(selector);
  const box = await element.boundingBox();
  const png = (await element.screenshot({ animations: 'disabled' })).toString('base64');
  return page.evaluate(async ({ png, points, box }) => {
    const bytes = Uint8Array.from(atob(png), c => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const g = canvas.getContext('2d');
    g.drawImage(bitmap, 0, 0);
    const data = g.getImageData(0, 0, bitmap.width, bitmap.height).data;
    // A point is given in shares of the element's box.
    return points.map(([x, y]) => {
      const at = (Math.min(bitmap.height - 1, Math.floor(y * bitmap.height)) * bitmap.width + Math.min(bitmap.width - 1, Math.floor(x * bitmap.width))) * 4;
      return [data[at], data[at + 1], data[at + 2]];
    });
  }, { png, points, box });
}

const rgb = text => text.match(/[\d.]+/g).slice(0, 3).map(Number);
const nearer = (colour, a, b) => Math.hypot(...colour.map((v, k) => v - a[k])) < Math.hypot(...colour.map((v, k) => v - b[k]));

test('the routine: the part of its ring that a browser lights is the part the core says is lit', async ({ page, server, seen }) => {
  await open(page, server);
  const classic = classicRoutineDrawing();
  await page.evaluate(async () => {
    const sheet = document.createElement('link');
    sheet.rel = 'stylesheet';
    sheet.href = '../../css/style.css';
    await new Promise((done, failed) => { sheet.onload = done; sheet.onerror = () => failed(new Error('the classic app\'s stylesheet did not load')); document.head.appendChild(sheet); });
    const at = document.createElement('div');
    at.id = 'drawn';
    document.body.appendChild(at);
  });

  // The ring as the browser shows it: for 200 places around it, from the top and clockwise, whether the place is lit.
  const PLACES = 200;
  const lit = async () => {
    const [arc, track] = await page.evaluate(() => ['.rr-arc', '.rr-track'].map(s => getComputedStyle(document.querySelector(s)).stroke));
    const places = Array.from({ length: PLACES }, (_, k) => {
      const share = (k + 0.5) / PLACES;
      // The middle of the line: the circle is 78 of the picture's 180 from its middle.
      return [0.5 + (classic.R / 180) * Math.sin(2 * Math.PI * share), 0.5 - (classic.R / 180) * Math.cos(2 * Math.PI * share)];
    });
    return (await coloursOf(page, '#drawn .rp-ring', places)).map(c => nearer(c, rgb(arc), rgb(track)));
  };
  // Where the picture and the core differ. The line has round ends, which reach half its width past
  // an end of the lit part, a hundredth of the circle: within two hundredths of an end either may be so.
  const differs = (shown, from, to) => {
    const off = [];
    const away = (a, b) => Math.min(Math.abs(a - b), 1 - Math.abs(a - b));
    shown.forEach((isLit, k) => {
      const share = (k + 0.5) / PLACES;
      if (away(share, from) < 0.02 || away(share, to) < 0.02) return;
      if (isLit !== (share >= from && share <= to)) off.push(`${share} is ${isLit ? 'lit' : 'dark'}`);
    });
    return off;
  };
  const core = async gone => {
    const took = await run(page, 'drawn.ring', String(gone));
    const [from, to] = (await run(page, 'drawn.arc', took)).split(' ').map(Number);
    return { took, from, to };
  };

  // Seconds left of a hold of 60 or a rest of 30, as they can be stored: a phase as it should be, its two ends,
  // more time than a phase has (once, twice, many times over), and what is no time at all.
  const cases = [[60, 60], [45, 60], [30, 60], [12.5, 60], [0.2, 60], [0, 60], [-5, 60], [30, 30], [7.5, 30], [90, 60], [120, 60], [150, 60], [180, 60], [200, 60], [75, 30],
    [1e6, 60], [NaN, 60], [Infinity, 60]];
  const seenArcs = [];
  for (const [remaining, phase] of cases) {
    const offset = classic.turn(remaining, phase);
    await page.evaluate(html => { document.getElementById('drawn').innerHTML = html; }, classic.ring(offset));
    const says = await core(1 - Math.max(0, remaining) / phase);
    const took = await page.evaluate(() => document.querySelector('#pArc').style.strokeDashoffset);
    expect(took === '', `${remaining} s of ${phase}: the browser ${took === '' ? 'took no turn' : 'took ' + took}, and the core says ${says.took}`).toBe(says.took === 'none');
    expect(differs(await lit(), says.from, says.to), `${remaining} s of ${phase}: the core says the ring is lit from ${says.from} to ${says.to}`).toEqual([]);
    seenArcs.push(`${says.from.toFixed(3)}-${says.to.toFixed(3)}`);
  }
  // The list above is not all one picture: a whole ring, none, one that begins at the top and one that ends there.
  expect(new Set(seenArcs).size, seenArcs.join(' ')).toBeGreaterThan(8);

  // In place, as the classic app's clock moves it: a turn that is no number leaves the ring where it was.
  await page.evaluate(html => { document.getElementById('drawn').innerHTML = html; }, classic.ring(classic.turn(45, 60)));
  const before = await core(1 - 45 / 60);
  for (const [remaining, phase] of [[NaN, 60], [Infinity, 60]]) {
    await page.evaluate(offset => { document.querySelector('#pArc').style.strokeDashoffset = offset; }, classic.turn(remaining, phase));
    expect((await core(1 - Math.max(0, remaining) / phase)).took).toBe('none');
    expect(differs(await lit(), before.from, before.to), `after ${remaining} in place the ring is as it was`).toEqual([]);
  }
  await page.evaluate(offset => { document.querySelector('#pArc').style.strokeDashoffset = offset; }, classic.turn(24, 60));
  const after = await core(1 - 24 / 60);
  expect(differs(await lit(), after.from, after.to), 'and a turn that is a number moves it').toEqual([]);
  expect(after.to).toBeCloseTo(0.4, 10);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('the routine: a bar is filled as far as the core says, and full where the browser took no width', async ({ page, server, seen }) => {
  await open(page, server);
  const classic = classicRoutineDrawing();
  await page.evaluate(async () => {
    const sheet = document.createElement('link');
    sheet.rel = 'stylesheet';
    sheet.href = '../../css/style.css';
    await new Promise((done, failed) => { sheet.onload = done; sheet.onerror = () => failed(new Error('the classic app\'s stylesheet did not load')); document.head.appendChild(sheet); });
    const at = document.createElement('div');
    at.id = 'drawn';
    at.style.cssText = 'width:300px;padding:0 20px';
    document.body.appendChild(at);
  });

  // How much of a bar the browser shows as filled: of 100 places along its middle, those in the filling's colour.
  const PLACES = 100;
  const filled = async bar => {
    const [fill, track] = await page.evaluate(bar => {
      const el = document.querySelector(bar);
      return [getComputedStyle(el.querySelector('i')).backgroundColor, getComputedStyle(el).backgroundColor];
    }, bar);
    const places = Array.from({ length: PLACES }, (_, k) => [(k + 0.5) / PLACES, 0.5]);
    return (await coloursOf(page, bar, places)).filter(c => nearer(c, rgb(fill), rgb(track))).length / PLACES;
  };
  const core = async percent => {
    const took = await run(page, 'drawn.width', String(percent));
    return { took, filled: Number(await run(page, 'drawn.filled', took)) };
  };
  const taken = bar => page.evaluate(bar => document.querySelector(bar + ' i').style.width, bar);

  // Hundredths of a bar as the classic app can come to write them: a share, nothing, all of it, more than
  // all, less than nothing, and what is no number.
  const widths = [0, 5, 26, 50, 95, 100, 250, 1e21, -14, -0.5, NaN, Infinity, -Infinity];
  const shares = [];
  for (const [bar, write] of [['#drawn .cy-seg', classic.piece], ['#drawn .sc-bar', classic.card]]) {
    for (const percent of widths) {
      await page.evaluate(html => { document.getElementById('drawn').innerHTML = html; }, write(percent));
      const says = await core(percent);
      const took = await taken(bar);
      expect(took === '', `${bar} at ${percent}: the browser ${took === '' ? 'took no width' : 'took ' + took}, and the core says ${says.took}`).toBe(says.took === 'none');
      // The filling's ends are round, and a place is a hundredth of the bar.
      const shown = await filled(bar);
      expect(Math.abs(shown - says.filled), `${bar} at ${percent}: the browser fills ${shown} of it, and the core says ${says.filled}`).toBeLessThanOrEqual(0.03);
      shares.push(says.filled);
    }
  }
  expect(shares.filter(x => x === 1).length, 'more than full, and no width at all').toBeGreaterThanOrEqual(12);
  expect(shares.filter(x => x > 0 && x < 1).length).toBeGreaterThanOrEqual(8);

  // The bar of a série, at the drawing and in place: a width that is none leaves the one before.
  const TOTAL = 21 * 90;
  await page.evaluate(html => { document.getElementById('drawn').innerHTML = html; }, classic.session(630, TOTAL));
  const third = await core((630 / TOTAL) * 100);
  expect(Math.abs(await filled('#drawn .rp-sess') - third.filled)).toBeLessThanOrEqual(0.03);
  for (const elapsed of [-140, NaN, -Infinity]) {
    await page.evaluate(width => { document.querySelector('#pBar').style.width = width; }, classic.sessionWidth(elapsed, TOTAL));
    expect((await core((elapsed / TOTAL) * 100)).took, `a série ${elapsed} s along`).toBe('none');
    expect(Math.abs(await filled('#drawn .rp-sess') - third.filled), `after ${elapsed} in place the bar is as it was`).toBeLessThanOrEqual(0.03);
  }
  await page.evaluate(width => { document.querySelector('#pBar').style.width = width; }, classic.sessionWidth(1512, TOTAL));
  expect(Math.abs(await filled('#drawn .rp-sess') - 0.8), 'and a width that is one moves it').toBeLessThanOrEqual(0.03);
  // Drawn with a width that is none, it is full from the start.
  await page.evaluate(html => { document.getElementById('drawn').innerHTML = html; }, classic.session(-140, TOTAL));
  expect(await taken('#drawn .rp-sess')).toBe('');
  expect(await filled('#drawn .rp-sess')).toBeGreaterThanOrEqual(0.97);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

// ————— the chips of a day —————

// The classic app's own `fitChips`, as it stands in its source: a program that puts it on the page,
// working on what lies in the element with this id.
function classicFitChips(id) {
  const found = /^function fitChips\(\) \{\n[\s\S]*?\n\}$/m.exec(fs.readFileSync(path.join(REPO, 'js', 'app.js'), 'utf8'));
  if (!found) throw new Error('js/app.js fits the chips of a day another way now: read how, and bring Chips in core/ and this test in step');
  return `globalThis.__fitChips = (view => { ${found[0]}\nreturn fitChips; })(document.getElementById('${id}'))`;
}

test('the chips of a day: as many show as the classic app shows, whatever the width', async ({ page, server, seen }) => {
  await open(page, server);
  await page.evaluate(async () => {
    const sheet = document.createElement('link');
    sheet.rel = 'stylesheet';
    sheet.href = '../../css/style.css';
    await new Promise((done, failed) => { sheet.onload = done; sheet.onerror = () => failed(new Error('the classic app\'s stylesheet did not load')); document.head.appendChild(sheet); });
    // Days that touched nothing, one thing, and more than any row has room for.
    const days = [[], ['Core'], ['Séries E · F'], ['Série G', 'Stretching'], ['Séries A · B · C', 'Chest opening', 'Hips'], ['Core', 'Core', 'Core', 'Core', 'Core', 'Core', 'Core', 'Core', 'Core'],
      ['Séries A · B · C · D · E · F · G', 'Calisthenics', 'Spine & back', 'Hamstrings', 'Hips', 'Shoulders & chest', 'Neck'], ['I', 'I', 'I'], ['A chip that is wider than a phone has room for in one row of the list', 'Core']];
    const row = chips => `<div class="swipe"><div class="swipe-body"><button class="d-row">
        <span class="d-main"><b>Yesterday</b><small>12 sets · 144 reps · 2,700 kg</small></span>
        <span class="d-chips">${chips.map(c => `<span class="d-chip">${c}</span>`).join('')}<span class="d-chip d-more" hidden>…</span></span>
        <i class="d-chev"><svg viewBox="0 0 24 24"></svg></i>
      </button></div></div>`;
    const at = document.createElement('div');
    at.id = 'days';
    at.innerHTML = days.map(row).join('');
    document.body.appendChild(at);
  });
  await page.evaluate(classicFitChips('days'));
  const found = await page.evaluate(() => {
    const at = document.getElementById('days');
    const differ = [], counts = {};
    let compared = 0;
    for (let width = 180; width <= 1000; width += 7) {
      at.style.width = width + 'px';
      globalThis.__fitChips();
      for (const box of at.querySelectorAll('.d-chips')) {
        const chips = [...box.querySelectorAll('.d-chip:not(.d-more)')], more = box.querySelector('.d-more');
        const classic = chips.filter(c => !c.hidden).length, says = !more.hidden;
        // The numbers that the classic app measured: everything laid out for the chips, and the row without the chip that says "…".
        for (const c of chips) c.hidden = false;
        more.hidden = false;
        const widths = chips.map(c => c.offsetWidth), moreWidth = more.offsetWidth;
        more.hidden = true;
        const core = chips.length ? Number(globalThis.__probe.run('chips.shown', widths.join(' '), `${moreWidth} ${box.clientWidth}`)) : 0;
        if (core !== classic || says !== (core < chips.length)) differ.push({ width, chips: widths, moreWidth, room: box.clientWidth, classic, says, core });
        compared++;
        const kind = classic === chips.length ? 'all' : classic ? 'some' : 'only the one that says there are more';
        counts[kind] = (counts[kind] ?? 0) + 1;
      }
    }
    // A row that is not laid out has no width, and there nothing is dropped.
    at.style.display = 'none';
    globalThis.__fitChips();
    const hidden = [...at.querySelectorAll('.d-chip')].filter(c => c.hidden).every(c => c.classList.contains('d-more'));
    return { differ: differ.slice(0, 5), compared, counts, hidden, core: globalThis.__probe.run('chips.shown', '40 50 60', '20 0') };
  });
  expect(found.differ, 'the core shows as many chips as the classic app').toEqual([]);
  expect(found.compared).toBeGreaterThan(1000);
  for (const kind of ['all', 'some', 'only the one that says there are more']) expect(found.counts[kind] ?? 0, `rows that show ${kind}: ${JSON.stringify(found.counts)}`).toBeGreaterThan(20);
  expect([found.hidden, found.core], 'a row that is not laid out').toEqual([true, '3']);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('what is put off until typed keys are in their field runs after the frames asked for before it', async ({ page, server, seen }) => {
  await open(page, server);
  const order = await page.evaluate(() => new Promise(done => {
    globalThis.__order = [];
    requestAnimationFrame(() => globalThis.__order.push('a frame asked for before'));
    globalThis.__probe.run('input.after', 'what was put off');
    globalThis.__order.push('the same turn');
    requestAnimationFrame(() => { globalThis.__order.push('a frame asked for after'); done(globalThis.__order); });
  }));
  expect(order).toEqual(['the same turn', 'a frame asked for before', 'what was put off', 'a frame asked for after']);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

// ————— the shell, as the app talks to it —————

// The file names the app has from the shell, 'figures' or 'thumbs'. The probe
// says how many there are and then names them, and the two have to agree.
async function names(page, list) {
  const [count, ...found] = (await run(page, 'shell.' + list)).split('\n');
  expect(found.length, `the app counts ${count} ${list}`).toBe(Number(count));
  return found;
}

test('the shell: on a page without one every question has an answer and nothing is thrown', async ({ page, server, seen }) => {
  await open(page, server);
  const none = () => page.evaluate(() => !('__exv2' in globalThis));
  expect(await none(), 'the test page has no shell').toBe(true);
  expect(await run(page, 'shell.ready')).toBe('');
  expect(await run(page, 'shell.report', 'grid', '{"tiles":122}')).toBe('');
  expect(await names(page, 'figures'), 'no figure and no thumbnail').toEqual([]);
  expect(await names(page, 'thumbs')).toEqual([]);
  expect(await run(page, 'shell.figureBase'), 'where the figures are when nobody says').toBe('../img/gen/');
  expect(await run(page, 'shell.thumbBase')).toBe('../img/thumb/');
  expect(await run(page, 'shell.font', '400')).toBe('');
  expect(await run(page, 'shell.quiet', 'yes')).toBe('');
  expect(await run(page, 'shell.persist')).toBe('');
  expect(await run(page, 'shell.offer', 'scroll')).toBe('');
  expect(await run(page, 'shell.asked')).toBe('');
  expect(await run(page, 'shell.look', 'dark')).toBe('');
  expect(await page.evaluate(() => document.documentElement.getAttributeNames()), 'the app puts no look on the page itself').toEqual(['lang']);
  expect(await none(), 'and the app makes no shell of its own').toBe(true);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('the shell: what the app says reaches it as said, what it offers can be asked for, and its question gets a plain yes or no', async ({ page, server, seen }) => {
  await open(page, server);
  // A shell that writes down what it is told, with what the real one never holds:
  // lists that are empty, a place that is empty, names with a space and an accent.
  await page.evaluate(() => {
    const told = globalThis.__told = { ready: 0, changed: 0, persist: 0, reports: [], looks: [] };
    globalThis.__exv2 = {
      ready() { told.ready++; },
      report(key, json) { told.reports.push([key, json]); },
      persist() { told.persist++; return Promise.resolve(true); },
      changed() { told.changed++; },
      look(theme) { told.looks.push(theme); },
      figures: ['a.webp', 'two words.webp', 'elevação.webp'], figureBase: 'figures/', thumbs: [], thumbBase: '',
      fonts: { 400: 'https://example.test/regular.otf' }, quiet: null,
    };
  });
  const told = () => page.evaluate(() => JSON.parse(JSON.stringify(globalThis.__told)));

  await run(page, 'shell.ready');
  await run(page, 'shell.persist');
  expect(await told()).toMatchObject({ ready: 1, persist: 1, changed: 0 });

  // A key and a value go over as they are: quotes, a line break, a figure outside the basic plane.
  const odd = '{"note":"say \\"hi\\"\\n🏋️ é"}';
  await run(page, 'shell.report', 'a key · with "marks"', odd);
  await run(page, 'shell.report', 'plain', 'no JSON at all');
  expect((await told()).reports).toEqual([['a key · with "marks"', odd], ['plain', 'no JSON at all']]);

  expect(await names(page, 'figures')).toEqual(['a.webp', 'two words.webp', 'elevação.webp']);
  expect(await run(page, 'shell.figureBase')).toBe('figures/');
  expect(await names(page, 'thumbs'), 'a build from before there were thumbnails').toEqual([]);
  expect(await run(page, 'shell.thumbBase'), 'a place that is empty is no place').toBe('../img/thumb/');
  expect(await run(page, 'shell.font', '400')).toBe('https://example.test/regular.otf');
  expect(await run(page, 'shell.font', '600'), 'a weight the build has no font for').toBe('');

  // The theme chosen in the app, word for word: which words are a choice is the shell's to say.
  for (const theme of ['dark', 'light', 'auto', '', 'sépia "9"']) await run(page, 'shell.look', theme);
  expect((await told()).looks).toEqual(['dark', 'light', 'auto', '', 'sépia "9"']);
  // A shell from before the app could say it is told nothing, and nothing breaks.
  await page.evaluate(() => { globalThis.__look = globalThis.__exv2.look; globalThis.__exv2.look = undefined; });
  expect(await run(page, 'shell.look', 'dark')).toBe('');
  await page.evaluate(() => { globalThis.__exv2.look = globalThis.__look; });
  expect((await told()).looks.length, 'nothing more was told').toBe(5);

  // The question the shell asks before it starts a newer build under the app.
  const quiet = () => page.evaluate(() => { try { return globalThis.__exv2.quiet(); } catch { return 'it broke'; } });
  expect(await page.evaluate(() => globalThis.__exv2.quiet), 'until the app has said, there is nothing to ask').toBe(null);
  await run(page, 'shell.quiet', 'yes');
  expect(await quiet(), 'true itself, which is what the shell asks for').toBe(true);
  await run(page, 'shell.quiet.now', 'no');
  expect(await quiet(), 'the same question, asked again later').toBe(false);
  await run(page, 'shell.quiet.now', 'whatever');
  expect(await quiet(), 'an answer that breaks is for the shell to catch').toBe('it broke');
  await run(page, 'shell.quiet.now', 'yes');
  expect(await quiet(), 'and the next one is an answer again').toBe(true);

  // What the Diagnostics screen may ask the app to do.
  await run(page, 'shell.offer', 'scroll');
  await run(page, 'shell.offer', 'other');
  expect(await page.evaluate(() => Object.keys(globalThis.__exv2.offers).map(name => name + ' ' + typeof globalThis.__exv2.offers[name]))).toEqual(['scroll function', 'other function']);
  expect((await told()).changed, 'the shell is told each time that there is something new to show').toBe(2);
  await page.evaluate(() => { globalThis.__exv2.offers.scroll(); globalThis.__exv2.offers.other(); globalThis.__exv2.offers.scroll(); });
  expect(await run(page, 'shell.asked')).toBe('scroll other scroll');
  // Offered again under the same name, the new one takes the old one's place.
  await run(page, 'shell.offer', 'scroll', 'the second');
  await page.evaluate(() => globalThis.__exv2.offers.scroll());
  expect(await run(page, 'shell.asked')).toBe('the second');
  // What cannot be taken back comes with a question for the screen to put first, and what leaves
  // the running app behind what is stored with the wish for a new start. Neither is there unasked.
  const wishes = name => page.evaluate(name => { const offer = globalThis.__exv2.offers[name]; return [offer.ask, offer.restart]; }, name);
  expect(await wishes('scroll'), 'an offer as it was: no question, no new start').toEqual(['', false]);
  await run(page, 'shell.offer.asking', 'replace', 'Replace it all? "é"');
  expect(await wishes('replace')).toEqual(['Replace it all? "é"', true]);
  expect(await run(page, 'shell.asked'), 'offering is not doing').toBe('');
  await page.evaluate(() => globalThis.__exv2.offers.replace());
  expect(await run(page, 'shell.asked')).toBe('replace');
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

const splashShows = page => page.evaluate(() => !document.getElementById('splash').hidden);

test('in a real release: the app reads from the shell what the build holds, and says when it has drawn', async ({ page, context, server, seen, browserName }) => {
  const A = server.build('A', 1000, { app: probeApp });
  await server.serve(A);
  await page.goto(server.v2);
  await loaded(page, 'A');
  expect(await splashShows(page), 'loaded, and nothing drawn yet: the splash stays').toBe(true);
  expect(await page.evaluate(() => 'ready' in globalThis.__exv2.marks)).toBe(false);
  const before = Number(await run(page, 'shell.since'));
  await run(page, 'shell.ready');
  await until(page, () => document.getElementById('splash').hidden);
  // The app's stopwatch is on the clock of the shell's own marks.
  const mark = await page.evaluate(() => globalThis.__exv2.marks.ready);
  const after = Number(await run(page, 'shell.since'));
  expect(before, 'the app drew before the shell noted it').toBeLessThan(mark + 1);
  expect(mark).toBeLessThan(after + 1);

  const release = A.release;
  expect(await names(page, 'figures'), 'the figures as the release lists them').toEqual(Object.keys(release.figures.files));
  expect(await names(page, 'thumbs')).toEqual(Object.keys(release.thumbs.files));
  expect(release.thumbs.files, 'and the release lists them all').toHaveProperty(['calf-press.webp']);
  expect(await run(page, 'shell.figureBase')).toBe(release.figures.base);
  expect(await run(page, 'shell.thumbBase')).toBe(release.thumbs.base);
  // Asked for where the shell says they are, a figure and its thumbnail are the files the release lists.
  const name = Object.keys(release.thumbs.files)[7];
  const size = answer => Number(/^=(\d+) /.exec(answer)?.[1] ?? NaN);
  expect(size(await fileThroughModule(page, (await run(page, 'shell.thumbBase')) + name)), 'a thumbnail').toBe(release.thumbs.files[name].size);
  expect(size(await fileThroughModule(page, (await run(page, 'shell.figureBase')) + name)), 'its figure').toBe(release.figures.files[name].size);
  for (const weight of ['400', '600']) {
    const url = await run(page, 'shell.font', weight);
    expect(url, 'the font of weight ' + weight).toBe(new URL(release.fonts[weight], server.v2).href);
    expect(size(await fileThroughModule(page, url)), 'arrives whole').toBe(release.files[release.fonts[weight]].size);
  }
  expect(await run(page, 'shell.font', '500')).toBe('');

  // What the app reports is what the Diagnostics screen has to show.
  await run(page, 'shell.report', 'grid', '{"tiles":122,"note":"é"}');
  await run(page, 'shell.report', 'plain', 'no JSON at all');
  expect(await page.evaluate(() => [globalThis.__exv2.values.grid, globalThis.__exv2.values.plain])).toEqual([{ tiles: 122, note: 'é' }, 'no JSON at all']);

  await run(page, 'shell.persist');
  await until(page, () => typeof globalThis.__exv2.persisted === 'boolean');

  await run(page, 'shell.offer', 'scroll');
  await page.evaluate(() => globalThis.__exv2.offers.scroll());
  expect(await run(page, 'shell.asked')).toBe('scroll');

  // The theme chosen in the app is what the shell's own bar wears, and what
  // the next start's splash wears before the app is there to say it.
  const look = () => page.evaluate(() => [document.documentElement.getAttribute('data-theme'), localStorage.getItem('exv2.look'),
    getComputedStyle(document.getElementById('bar')).backgroundColor]);
  await run(page, 'shell.look', 'dark');
  expect(await look()).toEqual(['dark', 'dark', 'rgb(27, 28, 22)']);
  await run(page, 'shell.look', 'light');
  expect(await look()).toEqual(['light', 'light', 'rgb(246, 246, 241)']);
  await run(page, 'shell.look', 'auto');
  expect((await look()).slice(0, 2), 'any other word leaves it to the device').toEqual([null, null]);

  // On v2's own page, which reaches under the edges a phone keeps.
  expect([await run(page, 'page.safeBottom'), await run(page, 'page.safeRight')]).toEqual(['0', '0']);
  if (browserName === 'chromium') {
    await keepBottom(context, page, 34);
    expect(await run(page, 'page.safeBottom')).toBe('34');
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--safe-bottom').trim()), 'which is what the shell\'s own styles count with').toBe('34px');
    // The phone on its side.
    await keepEdges(context, page, { left: 52, right: 59, bottom: 21 });
    expect([await run(page, 'page.safeBottom'), await run(page, 'page.safeRight')]).toEqual(['21', '59']);
  }
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('in a real release: asked to start a waiting build now, the shell asks the app first, and an answer that breaks is a no', async ({ page, server, seen }) => {
  const A = server.build('A', 1000, { app: probeApp }), B = server.build('B', 2000, { app: probeApp });
  await server.serve(A);
  await page.goto(server.v2);
  await loaded(page, 'A');
  await run(page, 'shell.ready');
  await settled(page);
  await server.serve(B);
  await checkForUpdate(page);
  await until(page, () => !!globalThis.__exv2.waiting);

  // The note is emptied before each asking, so that the words are this asking's.
  const askNow = async () => {
    await page.evaluate(() => { document.getElementById('note').textContent = ''; });
    await page.click('#applyUpdate');
  };
  const refused = why => expect(page.locator('#note'), why).toHaveText('Something is running. Finish it first.');

  await run(page, 'shell.quiet', 'no');
  await askNow();
  await refused('the app says something is running');
  await run(page, 'shell.quiet.now', 'whatever');
  await askNow();
  await refused('the app\'s answer breaks, which is no yes');
  expect(await page.evaluate(() => [globalThis.__probe.label, globalThis.__exv2.release.id]), 'the page is the one it was').toEqual(['A', A.release.id]);
  expect(Number(await run(page, 'clock.now')), 'and the app goes on answering').toBeGreaterThan(0);

  await run(page, 'shell.quiet.now', 'yes');
  await page.click('#applyUpdate');
  await loaded(page, 'B');
  await run(page, 'shell.ready');
  await until(page, id => !!globalThis.__exv2.release && globalThis.__exv2.release.id === id && document.getElementById('splash').hidden, B.release.id);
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
