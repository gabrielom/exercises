// Settings of the real app (v2/, see real.spec.cjs), with the classic app's
// own page open beside it at the same size, in the same font and on one clock
// that the test stops and moves (beside.cjs, settings.cjs). The device is not
// connected to a gist here. sync.spec.cjs has the rest of the sync card.

const fs = require('node:fs');
const path = require('node:path');
const { test, expect, REPO } = require('./support.cjs');
const { quiet, tap, tab, button, said } = require('./app.cjs');
const { nothingWentWrong } = require('./beside.cjs');
const { bothSettings, KEYS } = require('./settings.cjs');

test.use({ deviceScaleFactor: 2, viewport: { width: 390, height: 844 }, timezoneId: 'America/Sao_Paulo' });
test.skip(({ browserName }) => browserName !== 'chromium', 'the real app is run in Chromium only');
test.skip(() => !fs.existsSync(path.join(REPO, 'v2', 'release.json')), 'there is no built app in v2/: build it, or pull the commit the "v2 build" workflow made');

test('Settings say and draw what the classic app\'s do, from the top of the page to its end, by day and in the dark, and the themes and the arrow do what they do there', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(300_000);
  const { build, beside, appTop, alike, same, open, show, onBoth, push, go, neverMeasured, itself, theme, place } = await bothSettings({ context, page, server, tmp });
  await open();
  await alike('the page');
  const { version, says } = await itself();
  expect([version, says.replace(/checked \d\d?:\d\d( [AP]M)?$/, 'checked')], 'which build it is, and what is known of a newer one').toEqual([build.release.version, `Preview · build ${build.release.id.slice(0, 7)} · up to date · checked`]);
  await push(3000);
  expect(await place(), 'it is longer than the window').toBeGreaterThan(20);
  await alike('its end');
  await push(-3000);
  const corner = await button(page, 'Back').boundingBox();
  expect([corner.x, corner.y - appTop, corner.x + corner.width, corner.y - appTop + corner.height].map(Math.round), 'a finger has the whole corner for the arrow, as far as to the title').toEqual([0, 4, 52, 54]);
  await theme('Dark');
  await alike('the page in the dark that was chosen');
  await theme('Light');
  await alike('the page in the light');
  await theme('Auto');
  await alike('the page as the device says');
  expect(await quiet(page), 'nothing on it keeps a newer build from starting').toBe(true);

  // ————— how it is left —————
  const left = async why => {
    await go(450);
    await expect(page.getByRole('heading', { name: 'Settings', exact: true }), why).toHaveCount(0);
    await expect(button(page, 'Settings'), why).toHaveCount(1);
    await expect(beside.locator('.set-title'), 'as in the classic app').toHaveCount(0);
  };
  await onBoth('[data-act="h-back"]', button(page, 'Back'));
  await left('the arrow leads to the days');
  await open();
  await push(3000);
  await onBoth('.tabbar [data-tab="history"]', tab(page, 'History'));
  await go(450);
  await same('the tab that shows leaves it as it is');
  await show('Routine');
  await show('History');
  await left('who comes back from another tab finds the days');
  await open();
  await same('and the gear leads to its top each time');
  expect(neverMeasured().filter(name => !/Exercises|Routine|History/.test(name)), 'and everything on it was measured, but for the bar at the foot').toEqual([]);
  await nothingWentWrong(page, seen);
});

test('Export hands out the file that the classic app hands out, and Import adds one to what is there as the classic app does', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(300_000);
  const { beside, same, open, go, row, told, message, says, storedAlike, theme, classicAsks } = await bothSettings({ context, page, server, tmp });
  await open();
  const handedOut = async () => {
    const taken = [];
    for (const [of, press] of [[beside, () => beside.click('[data-act="export"]')], [page, () => tap(page, row('Export'))]]) {
      const [download] = await Promise.all([of.waitForEvent('download'), press()]);
      taken.push({ name: download.suggestedFilename(), text: fs.readFileSync(await download.path(), 'utf8') });
    }
    await message('Backup downloaded');
    return taken;
  };
  const [classic, app] = await handedOut();
  expect(app, 'the same file, under the same name').toEqual(classic);
  expect(classic.name).toBe('exercises-backup-2026-10-14.json');
  const backup = JSON.parse(app.text);
  expect(backup.log.length).toBe(1290);

  const file = (name, holds) => { const at = path.join(tmp, name); fs.writeFileSync(at, holds); return at; };
  const takeIn = async files => {
    for (const [of, press] of [[beside, () => beside.click('[data-act="import"]')], [page, () => tap(page, row('Import'))]]) {
      const [chooser] = await Promise.all([of.waitForEvent('filechooser'), press()]);
      if (of === page) expect(await quiet(page), 'while a file is being chosen no other build is started').toBe(false);
      await chooser.setFiles(files);
    }
  };
  // An import adds what is missing here, and takes nothing away.
  const last = backup.log.at(-1);
  await takeIn(file('one-more.json', JSON.stringify({ ...backup, log: [last, { ...last, t: last.t + 60000 }], wlog: [], prefs: {} })));
  await message('Backup imported · 1 new set');
  expect((await storedAlike('of the two sets in the file one was here, and all that was here still is')).log.length).toBe(1291);
  await go(5000);
  await same('and one set more is what an export would hold now');
  expect(await quiet(page)).toBe(true);
  await takeIn(file('all.json', app.text));
  await message('Backup imported · no new sets');
  await storedAlike('the first file has nothing that is not here');
  await go(5000);
  for (const [name, holds, why] of [
    ['no-backup.json', '{"app":"another"}', 'Not an Exercises backup file'],
    ['damaged.json', JSON.stringify({ ...backup, log: [{ ...last, t: last.t + 120000 }, { ex: last.ex }] }), 'This backup file is damaged'],
  ]) {
    await takeIn(file(name, holds));
    await message('Import failed: ' + why);
    expect((await storedAlike('of such a file nothing is taken')).log.length, name).toBe(1291);
    await go(5000);
  }
  // What the browser finds wrong with a file that is no JSON is in its own words. The app has one for all of them.
  await takeIn(file('no-json.json', 'nothing'));
  await says('Import failed: Not an Exercises backup file');
  await storedAlike('nor of one that is no JSON');
  await go(5000);

  // Whoever wants just what a file holds resets everything first. Then its theme counts as well, which is worn at once. The classic app wears it from its next start on.
  await classicAsks('reset', true);
  await tap(page, row('Reset all data'));
  await go(600);
  await tap(page, button(page, 'Delete'));
  await message('Data reset');
  await go(5000);
  await takeIn(file('dark.json', JSON.stringify({ ...backup, settings: { theme: 'dark' } })));
  await message('Backup imported · 1290 new sets');
  expect((await storedAlike('both hold what the file holds')).log.length).toBe(1290);
  await go(5000);
  expect((await told()).filter(thing => thing.role === 'radio' && thing.chosen === 'true').map(thing => thing.says)).toEqual(['Dark']);
  expect(await page.evaluate(() => localStorage.getItem('exv2.look'))).toBe('dark');
  await theme('Auto');
  await same('one of the three is always the chosen one');
  await nothingWentWrong(page, seen);
});

test('what takes data away asks first, in the classic app\'s words, on a card of the app\'s own, and is told no in four ways and yes in one', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(300_000);
  const both = await bothSettings({ context, page, server, tmp }), { beside, appTop, alike, same, itself, open, go, row, told, message, hold, letGo, stored, storedAlike, classicAsks, neverMeasured, push } = both;
  await open();
  const asked = async name => { await tap(page, row(name)); await go(600); return (await itself()).asked; };
  const gone = why => expect.poll(async () => (await told()).some(thing => thing.role === 'dialog'), { message: why }).toBe(false);
  const card = thing => !!thing.over;

  // ————— no —————
  const before = await storedAlike('nothing was taken away so far');
  const words = await classicAsks('reset-weights', false);
  expect((await asked('Reset weight changes')).says, 'the classic app\'s own question, and what a yes means in the preview').toEqual([...words, 'This clears them in the preview only. The classic app keeps its own.']);
  await alike('the question', card);
  expect(await quiet(page), 'while it is open no other build is started').toBe(false);
  for (const [at, answer] of [[0, 'Cancel'], [1, 'Clear']]) {
    await hold(beside.locator('.asked button').nth(at));
    // It is drawn a little smaller, and a screen reader is told of it as before.
    await both.drawnAlike(`the question with a finger on "${answer}" is drawn as it is to be`, { only: card });
    await letGo();
  }
  await tap(page, button(page, 'Cancel'));
  await go(450);
  await gone('Cancel takes the question away');
  await same('and leaves the page as it was');
  expect(await quiet(page)).toBe(true);
  for (const [how, no] of [
    ['a tap beside it', () => page.mouse.click(12, appTop + 60)],
    ['Escape', () => page.keyboard.press('Escape')],
    ['Back', () => page.goBack()],
  ]) {
    await asked('Reset weight changes');
    await no();
    await go(450);
    await gone(how + ' is a no');
    await same('after which the page is as it was');
  }
  // The card itself is not beside it, and no key is a yes.
  await asked('Reset weight changes');
  for (const act of [() => tap(page, page.getByRole('heading', { name: words[0] })), () => page.keyboard.press('Enter')]) {
    await act();
    await go(450);
    expect((await told()).filter(thing => thing.role === 'button').map(thing => thing.says), 'it is still asked').toEqual(['Cancel', 'Clear']);
  }
  await tap(page, button(page, 'Cancel'));
  await go(450);
  expect(await stored(), 'nothing was taken away').toEqual([before, before]);

  // ————— a second tap in the place of the first —————
  // The button that does it comes on under a finger that taps the row twice. That is no answer.
  await tap(page, row('Reset weight changes'));
  await go(200);
  const yes = await button(page, 'Clear').boundingBox(), press = () => page.mouse.click(yes.x + yes.width / 2, yes.y + yes.height / 2);
  await press();
  await go(150);
  expect((await told()).some(thing => thing.role === 'dialog'), 'a tap within a third of a second of the question is no answer').toBe(true);
  expect((await stored())[1]).toEqual(before);
  await go(250);

  // ————— yes —————
  await press();
  await classicAsks('reset-weights', true);
  await message('Cleared 2 recorded weight changes');
  const cleared = await storedAlike('the same records are gone from both');
  expect([cleared.log.length, cleared.wlog.filter(entry => !entry.deleted).length]).toEqual([1290, 0]);
  // The next question can come on while the message still shows. A screen reader is told of the question alone.
  await tap(page, row('Reset all data'));
  await go(450);
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(said(page, 'Cleared 2 recorded weight changes'), 'nothing under a question is told').toHaveCount(0);
  await tap(page, button(page, 'Cancel'));
  await go(300);
  await expect(said(page, 'Cleared 2 recorded weight changes'), 'and it shows still').toHaveCount(1);
  await go(5000);
  await same('and the page is drawn again');
  await asked('Reset weight changes');
  await tap(page, button(page, 'Clear'));
  await classicAsks('reset-weights', true);
  await message('Nothing to clear');
  const [held] = await stored();
  await go(5000);

  // ————— everything —————
  await push(-3000);
  const all = await classicAsks('reset', false), [question, note, ...more] = (await asked('Reset all data')).says;
  expect([question], 'the classic app\'s own question again').toEqual(all);
  expect([note, more], 'and what that means in the preview').toEqual(['This empties the preview only. The classic app keeps its data, and v2 takes that in again the next time it opens.', []]);
  // Under the upper edge of this card lie words of the page. The edges of the two cards are half a point apart, and so the one shows a row of their pixels that the other covers.
  await alike('the question about everything', card, thing => thing.name !== 'the question');
  await tap(page, button(page, 'Delete'));
  await both.says('Data reset');
  const [theirs, own] = await stored();
  expect(own, 'the app keeps nothing').toEqual(Object.fromEntries(KEYS.map(key => [key, null])));
  expect(theirs, 'and the classic app has all it had').toEqual(held);
  await classicAsks('reset', true);
  await go(5000);
  await same('the page says that an export would hold no set');
  expect(neverMeasured().filter(name => /question|dimmed|Cancel|Clear|Delete/.test(name)), 'and everything on the card was measured').toEqual([]);
  await nothingWentWrong(page, seen);
});

test('under About the app looks for a newer build, starts one that lies ready, turns the start page\'s switch, and leads to the Diagnostics screen and to the classic app', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(300_000);
  const { build, alike, open, go, row, says, itself, push } = await bothSettings({ context, page, server, tmp });
  await open();
  // What the app says of itself stands at the end of the page, under the bar at the foot until it is brought up.
  await push(3000);
  await tap(page, button(page, 'Check'));
  await says('Up to date · ' + build.release.version);
  await go(5000);
  await alike('the page once the app has looked for a newer build');
  // While it looks, for as long as the server takes to answer, the button is pale and takes no tap. What stands below its line stays where it is.
  const below = await row('Diagnostics').boundingBox();
  await page.evaluate(() => {
    const shell = globalThis.__exv2, look = shell.newer;
    shell.newer = () => new Promise(done => { globalThis.__answers = () => { shell.newer = look; done(look.call(shell)); }; });
  });
  await tap(page, button(page, 'Check'));
  await go(5000);
  expect(await itself()).toMatchObject({ says: 'Checking…', pill: 'Check', idle: true });
  expect(await row('Diagnostics').boundingBox()).toEqual(below);
  await alike('the page while the app looks for one');
  await page.evaluate(() => globalThis.__answers());
  await says('Up to date · ' + build.release.version);
  await go(5000);
  expect((await itself()).idle, 'it can be asked again').toBe(false);

  // ————— the switch —————
  const launch = () => page.evaluate(() => localStorage.getItem('exv2.launch'));
  expect(await launch()).toBeNull();
  await tap(page, page.getByRole('switch', { name: /^Open v2/ }));
  await go(450);
  expect(await launch(), 'the start page opens v2 from now on').toBe('1');
  await alike('the page with the switch on');
  await tap(page, page.getByRole('switch', { name: /^Open v2/ }));
  await go(450);
  expect(await launch()).toBeNull();

  // ————— the Diagnostics screen —————
  await tap(page, row('Diagnostics'));
  await page.waitForSelector('#copyReport');
  await page.click('#closePanel');

  // ————— a newer build —————
  const newer = server.build('B', build.release.seq + 1000);
  await server.serve(newer);
  await page.evaluate(() => globalThis.__exv2.newer());
  await go(450);
  const { says: line, pill } = await itself();
  expect(line, 'one that lies ready is said to').toMatch(new RegExp(`^Build ${newer.release.id.slice(0, 7)} is ready · checked`));
  expect(pill).toBe('Update');
  await alike('the page with an update');
  await tap(page, button(page, 'Update'));
  await page.waitForFunction(id => globalThis.__exv2?.release?.id === id, newer.release.id, { timeout: 30000 });
  await nothingWentWrong(page, seen);
});

test('from Settings there is a way to the classic app', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(120_000);
  const { open, push, row } = await bothSettings({ context, page, server, tmp });
  await open();
  await push(3000);
  await tap(page, row('Open the classic version'));
  await page.waitForSelector('nav.tabbar');
  expect(page.url()).toBe(server.classic);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

// A copy of the site that does not name GitHub's addresses is one that does not sync. The page that is served names them (network.spec.cjs, sync.spec.cjs).
test('where the page may not ask GitHub, the app says that it does not sync, and offers nothing that would', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(180_000);
  const { alike, open } = await bothSettings({ context, page, server, tmp }, { sync: false });
  await open();
  // The page is short, and nothing of it lies behind the edge of the bar at the foot: so that is compared here.
  await alike('two sentences in place of the steps, the field and its button', () => true);
  await expect(button(page, 'Connect')).toHaveCount(0);
  await expect(page.locator('#app > input')).toHaveCount(0);
  await nothingWentWrong(page, seen);
});

test('a row and the arrow stand on their tint under the mouse until it is let go, as in the classic app', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(300_000);
  const { beside, alike, open, hold, holdRow, letGo, stored } = await bothSettings({ context, page, server, tmp });
  await open();
  const before = await stored();
  await hold(beside.locator('.h-head .iconbtn'));
  await alike('the page with a finger on the arrow');
  await letGo();
  for (const name of ['Export', 'Import', 'Reset all data', 'Open the classic version', 'Open v2 when the app starts', 'Diagnostics']) {
    await holdRow(name);
    await alike(`the page with a finger on "${name}"`);
    await letGo();
  }
  expect(await stored(), 'nothing was done').toEqual(before);
  expect(page.url()).toBe(server.v2);
  await nothingWentWrong(page, seen);
});

// ————— in other windows —————
//
// Here the page may not ask GitHub, and its card on sync is two sentences: so
// it can be pushed to where none of its lines lies right behind an edge of the
// question. An edge is looked for in the middle of its side, and the line that
// says which build this is has other letters in every build: with that one
// there, the test fails in one build and passes in the next. The whole card is
// compared in such windows by sync.spec.cjs.
test.describe('on other devices', () => {
  const HOME = [1194, 1240];
  test.use({ viewport: { width: HOME[0], height: HOME[1] } });

  // How wide and how high, how much a home bar takes, in the dark or not, and how far the page is pushed on before it asks.
  const WINDOWS = [
    [1194, 834, 20, true, 110, 'on a tablet that lies on its side'], [834, 1194, 20, false, 0, 'on a tablet that stands'], [1400, 944, 0, false, 0, 'in a wide window'], [700, 900, 0, false, 14, 'in one that is not quite wide'],
    [844, 390, 21, false, 280, 'on a phone that lies on its side'], [360, 640, 0, true, 100, 'on a small phone'], [320, 560, 0, false, 150, 'on a smaller one'],
  ];
  test('on a tablet, in a window that is wide or not quite, on a phone that lies on its side and on small ones Settings and their question stand as they are to', async ({ context, page, server, seen, tmp }) => {
    test.setTimeout(300_000);
    const { beside, go, alike, same, open, resize, push, row, itself } = await bothSettings({ context, page, server, tmp }, { dark: true, sync: false });
    await open();
    let dark = true;
    for (const [width, height, strip, darkNow, on, where] of WINDOWS) {
      if (darkNow !== dark) {
        for (const of of [page, beside]) await of.emulateMedia({ colorScheme: darkNow ? 'dark' : 'light' });
        await go(450);
        dark = darkNow;
      }
      await resize(width, height, strip);
      // In a window that has become lower the app keeps the row in sight that a mouse pressed last.
      await push(-5000, [8, 200]);
      await alike(`${where} the page`);
      await push(5000, [8, 200]);
      await same(`${where} the page ends where it does in the classic app`);
      await push(-5000, [8, 200]);
      if (on) await push(on, [8, 200]);
      await tap(page, row('Reset weight changes'));
      await go(600);
      expect((await itself()).asked.answers).toEqual(['Cancel', 'Clear']);
      await alike(`${where} the question`, thing => !!thing.over);
      await page.keyboard.press('Escape');
      await go(450);
      await push(-5000, [8, 200]);
    }
    await nothingWentWrong(page, seen);
  });
});

for (const { pixels, where, width, height, fine } of [
  { pixels: 3, where: 'on a phone with three pixels to a point', width: 400, height: 884, fine: true },
  { pixels: 1, where: 'on a screen with one pixel to a point', width: 400, height: 884 },
  { pixels: 1.1, where: 'on a page that is shown a tenth larger there', width: 1280, height: 1100 },
]) test.describe(where, () => {
  test.use({ deviceScaleFactor: pixels, viewport: { width, height } });
  test(`${where} Settings and their question are drawn with the same five kinds of drawing`, async ({ context, page, server, seen, tmp }) => {
    test.setTimeout(300_000);
    const { alike, same, open, go, row, theme, holdRow, letGo } = await bothSettings({ context, page, server, tmp }, { sync: false });
    await open();
    if (fine) await alike('the page'); else await same('the page says what it is to say, and nearly where', 3);
    // Whatever a row's height comes to in pixels, its tint asks for no kind of drawing of its own.
    for (const name of ['Export', 'Import', 'Reset all data']) {
      await holdRow(name);
      if (fine) await alike(`the page with a finger on "${name}"`);
      await letGo();
    }
    await theme('Light');
    await tap(page, row('Reset all data'));
    await go(600);
    if (fine) await alike('the question', thing => !!thing.over); else await same('and so does the question', 3);
    await nothingWentWrong(page, seen);
  });
});
