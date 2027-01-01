// Sync in Settings of the real app (v2/, see real.spec.cjs), with the classic
// app's own card open beside it (beside.cjs, settings.cjs) and a stand-in for
// GitHub (github.cjs). Nothing in here talks to GitHub.
//
// The field for a token and the setup code are the browser's own, laid over
// the canvas (OverTheCanvas in platform/, which fields.spec.cjs tests). Here
// they are looked at as a part of the page: a test asks what is drawn, what
// lies under a finger, and what comes of it.

const fs = require('node:fs');
const path = require('node:path');
const { test, expect, REPO } = require('./support.cjs');
const { quiet, tap, tab, button, ticks, awayAndBack, fingersOn, wordsAt } = require('./app.cjs');
const { nothingWentWrong } = require('./beside.cjs');
const { bothSettings, NOW } = require('./settings.cjs');
const { GITHUB, FILE, TOKEN, gitHubFor } = require('./github.cjs');

test.use({ deviceScaleFactor: 2, viewport: { width: 390, height: 844 }, timezoneId: 'America/Sao_Paulo' });
test.skip(({ browserName }) => browserName !== 'chromium', 'the real app is run in Chromium only');
test.skip(() => !fs.existsSync(path.join(REPO, 'v2', 'release.json')), 'there is no built app in v2/: build it, or pull the commit the "v2 build" workflow made');

// The account has a gist already, which two other devices sync through. One of them has logged a set that this device does not have.
const GIST = 'aa5a315d61ae9438b18d', DAY = 24 * 3600 * 1000;
const shared = () => ({
  app: 'exercises', v: 1, log: [{ t: NOW - 2 * DAY - 7000, d: '2026-10-12', ex: 'pec-deck', mode: 'reps', v: 12, w: 45 }], prefs: {}, deleted: [], wlog: [],
  devices: { aaaa: { id: 'aaaa', name: 'iPad', seen: NOW - 3 * DAY }, bbbb: { id: 'bbbb', name: 'iPhone', seen: NOW - 2 * DAY } },
});

// What the app holds and the classic app does not, as much of it as makes the
// question before its first sync as long as it gets: sets that were logged in
// it alone, choices for twelve exercises, and a set that was deleted there.
// The rules of it have their own tests (JoinTest in core/), and the next test
// but one does such things with the app's own buttons.
const TWELVE = ['pec-deck', 'chest-press', 'bench-press-flat', 'triceps-pushdown', 'leg-curl-lying', 'hip-abductor', 'hip-adductor', 'ab-machine', 'seated-row-high', 'seated-row-low', 'preacher-curl', 'leg-press-90'];
const holdsMore = page => page.evaluate(([now, exercises]) => {
  const read = key => JSON.parse(localStorage.getItem('exv2.data.' + key) || 'null'), write = (key, value) => localStorage.setItem('exv2.data.' + key, JSON.stringify(value));
  const [first, ...others] = read('log');
  write('log', [...others, ...Array.from({ length: 1234 }, (_, i) => ({ ...first, t: now - (1234 - i) * 1000, d: '2026-10-14' }))]);
  write('deleted', [...(read('deleted') || []), `${first.t}|${first.ex}|`]);
  write('prefs', { ...read('prefs'), ...Object.fromEntries(exercises.map(ex => [ex, { reps: 7, _ts: now }])) });
}, [NOW, TWELVE]);
const LONGEST = {
  says: [
    'Take along what you did in v2 so far?', 'v2 holds 1,234 sets that the classic app does not have, and changed weights or reps for 12 exercises.',
    'Take it along, and every device that syncs gets it. Leave it out, and it is deleted here.', 'What you deleted in v2 alone comes back.',
  ],
  answers: ['Take along', 'Leave out', 'Cancel'],
};

async function bothSyncing(fixtures, look = {}) {
  const { context, page, seen } = fixtures, gists = { files: { [GIST]: JSON.stringify(shared()) } }, asked = [];
  await gitHubFor(context, gists, asked);
  const both = await bothSettings(fixtures, look), { beside, go, says, classicSays } = both;
  // The field for a token, and the setup code.
  const field = page.locator('#app > input'), theirField = beside.locator('#syncToken'), code = page.locator('#app > div').filter({ hasText: /^exsync1:/ }), theirCode = beside.locator('#setupCode');
  // What is typed takes the place of what stood in the field.
  const type = async text => {
    for (const [of, at] of [[page, field], [beside, theirField]]) {
      await at.click();
      await of.keyboard.press('ControlOrMeta+a');
      await (text ? of.keyboard.type(text) : of.keyboard.press('Delete'));
    }
  };
  // "Connect" on both. They ask one account and so do it one after the other.
  const connect = async (words, theirs = words) => {
    await beside.click('[data-act="sync-connect"]');
    await classicSays(theirs);
    await tap(page, button(page, 'Connect'));
    await says(words);
  };
  // The message that came of it goes by itself.
  const connected = async () => {
    await type(TOKEN);
    await connect('Sync connected · 1 set pulled');
    await go(5000);
  };
  const stored = () => page.evaluate(() => ['exercises.sync', 'exv2.data.sync'].map(key => JSON.parse(localStorage.getItem(key) || 'null')));
  // What a request that came to nothing leaves in the browser's console, and the addresses that were asked.
  const wentWrong = async (...refused) => {
    expect.soft(seen.foreign.splice(0).filter(url => !GITHUB.some(address => url.startsWith(address + '/'))), 'nobody but GitHub was asked').toEqual([]);
    expect.soft(seen.errors.splice(0).filter(error => !refused.some(words => error.includes(words))), 'no page errors but for what GitHub refused').toEqual([]);
    await nothingWentWrong(page, seen);
  };
  return { ...both, gists, asked, field, theirField, code, theirCode, type, connect, connected, stored, wentWrong };
}

test('a token in the device\'s own field connects the app, and what comes of an attempt is said and drawn as in the classic app', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(300_000);
  const { beside, gists, asked, alike, same, open, go, says, classicSays, field, type, connect, stored, wentWrong, itself, neverMeasured, appTop } = await bothSyncing({ context, page, server, seen, tmp });
  await open();
  await alike('how to begin');
  await expect(field).toHaveAccessibleName('Setup code or ghp_… token');
  expect(await field.evaluate(input => [input.type, input.autocomplete, input.spellcheck]), 'what is typed is hidden, and nothing is made up about it').toEqual(['password', 'off', false]);

  // ————— no —————
  await connect('Sync failed: paste a token or setup code first');
  await go(5000);
  await type('g');
  await type('');
  await alike('the field that is typed into, with nothing in it any more');
  expect(await quiet(page), 'an empty field is nothing to lose').toBe(true);
  await type('ghp_theWrongToken');
  await alike('what is typed into it');
  expect(await quiet(page), 'while something stands in it no other build is started').toBe(false);
  await connect('Sync failed: token rejected — check it has the gist scope');
  await go(5000);
  await alike('the same after GitHub has said no');
  expect(await field.inputValue(), 'it can be mended').toBe('ghp_theWrongToken');
  gists.gone = true;
  await connect('Sync failed: no connection to GitHub', 'Sync failed: Failed to fetch');
  gists.gone = false;
  await go(5000);
  expect(await stored(), 'neither is connected').toEqual([null, null]);

  // ————— yes —————
  await type(TOKEN);
  asked.length = 0;
  let answer;
  gists.held = new Promise(done => { answer = done; });
  await beside.click('[data-act="sync-connect"]');
  await tap(page, button(page, 'Connect'));
  await expect.poll(() => asked.length, 'both ask').toBe(2);
  await alike('the page while it connects');
  await expect(button(page, 'Connecting…')).toBeDisabled();
  await tap(page, button(page, 'Connecting…'));
  await go(300);
  expect(asked, 'and ask once').toEqual(['GET /gists?per_page=100', 'GET /gists?per_page=100']);
  gists.held = null;
  answer();
  await classicSays('Sync connected · 1 set pulled');
  await says('Sync connected · 1 set pulled');
  await go(5000);
  await expect(field, 'the field has gone, and what stood in it').toHaveCount(0);
  expect(await quiet(page)).toBe(true);
  await alike('the page of a device that is connected');
  expect((await stored()).map(({ token, gistId }) => [token, gistId]), 'each has kept the token and the name of the gist').toEqual([[TOKEN, GIST], [TOKEN, GIST]]);
  expect((await itself()).devices, 'itself and then the others, the one that was seen last before the rest. The two came at one moment and do not know of each other').toBe('Linux v2 · iPhone · iPad');
  // When each of them was seen last, a mouse is told that rests on the names.
  const names = beside.locator('.sync-devices'), seenLast = await names.getAttribute('title'), box = await names.boundingBox(), at = [box.x + box.width / 2, box.y + box.height / 2 + appTop];
  expect(seenLast.split('\n')).toHaveLength(3);
  await page.mouse.move(...at);
  expect(await wordsAt(page, ...at)).toBe(seenLast.replace(/^Linux · /, 'Linux v2 · '));
  expect(neverMeasured().filter(name => /token|stands in|Connect|the dot|Synced|gist|the devices/i.test(name)), 'and everything on the card was measured').toEqual([]);
  await wentWrong('status of 401', 'ERR_INTERNET_DISCONNECTED');
});

test('a connected device syncs at a tap, hands out its setup code, and is disconnected once it has asked', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(300_000);
  const { beside, gists, asked, alike, same, drawnAlike, open, go, onBoth, message, code, theirCode, connected, stored, wentWrong, itself, classicAsks, neverMeasured } = await bothSyncing({ context, page, server, seen, tmp });
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open();
  await connected();

  // ————— "Sync now" —————
  asked.length = 0;
  let answer;
  gists.held = new Promise(done => { answer = done; });
  await onBoth('[data-act="sync-now"]', button(page, 'Sync now'));
  await expect.poll(() => asked.length, 'both ask').toBe(2);
  await alike('the page while it syncs');
  await expect(button(page, 'Syncing…')).toBeDisabled();
  const more = JSON.parse(gists.files[GIST]);
  more.log.push({ ...more.log.find(set => set.w === 45), t: NOW - DAY - 7000 });
  gists.files[GIST] = JSON.stringify(more);
  gists.held = null;
  answer();
  await message('Synced · 1 new set pulled');
  await go(5000);
  await alike('the page after a sync');
  expect((await itself()).devices).toBe('Linux v2 · Linux · iPhone · iPad');
  await onBoth('[data-act="sync-now"]', button(page, 'Sync now'));
  await message('Synced ✓');
  await go(5000);

  // ————— the setup code —————
  const clipboard = of => of.evaluate(() => navigator.clipboard.readText()), COPIED = 'Setup code copied — paste it on the other device';
  const handsOut = async (act, locator) => {
    for (const [of, press] of [[beside, () => beside.click(`[data-act="${act}"]`)], [page, () => tap(page, locator)]]) {
      await of.evaluate(() => navigator.clipboard.writeText('nothing yet'));
      await press();
      await go(300);
      await expect.poll(() => clipboard(of)).toBe(await (of === page ? code : theirCode).textContent());
    }
  };
  await handsOut('sync-code', button(page, 'Setup code'));
  await message(COPIED);
  const text = await code.textContent();
  expect(text, 'the same code, because they sync through the same gist with the same token').toBe(await theirCode.textContent());
  expect(JSON.parse(atob(text.slice('exsync1:'.length)))).toEqual({ t: TOKEN, g: GIST });
  await go(5000);
  await alike('the page with the setup code');
  // One click takes all of it, and it can be copied by hand.
  for (const [of, at] of [[beside, theirCode], [page, code]]) {
    await at.click();
    expect(await of.evaluate(() => String(getSelection()))).toBe(text);
    await of.evaluate(() => navigator.clipboard.writeText('nothing yet'));
    await of.keyboard.press('ControlOrMeta+c');
    expect(await clipboard(of)).toBe(text);
  }
  // What is left of its ground then is a strip under it, and that is another one with each pixel that the code stands lower: it is compared, and not measured.
  await drawnAlike('the setup code when it is selected is drawn as in the classic app', { only: thing => !thing.foot, measure: thing => !thing.foot && thing.name !== 'the code' });
  await handsOut('sync-code-copy', button(page, 'Copy'));
  await message(COPIED);
  for (const of of [beside, page]) {
    await of.evaluate(() => {
      Clipboard.prototype.writeText = () => Promise.reject(new DOMException('Write permission denied.', 'NotAllowedError'));
      Document.prototype.execCommand = () => false;
    });
  }
  await onBoth('[data-act="sync-code-copy"]', button(page, 'Copy'));
  await message('Clipboard unavailable — select the code below and copy it');
  await go(5000);
  await onBoth('[data-act="sync-code"]', button(page, 'Hide setup code'));
  await alike('the page without the code');
  await expect(code).toHaveCount(0);

  // ————— "Disconnect" —————
  const words = await classicAsks('sync-off', false);
  const ask = async () => { await tap(page, button(page, 'Disconnect')); await go(600); return (await itself()).asked; };
  expect(await ask(), 'the classic app\'s own question').toEqual({ says: words, answers: ['Cancel', 'Disconnect'] });
  await alike('the question', thing => !!thing.over);
  await tap(page, button(page, 'Cancel'));
  await go(450);
  await same('Cancel leaves everything as it was');
  expect((await stored()).map(connection => !!connection)).toEqual([true, true]);
  await ask();
  await tap(page, button(page, 'Disconnect'));
  await classicAsks('sync-off', true);
  await message('Sync disconnected');
  expect(await stored()).toEqual([null, null]);
  await go(5000);
  await alike('how to begin again');
  expect(neverMeasured().filter(name => /[Ss]ync|code|Copy|Disconnect/.test(name)), 'and everything on the card was measured').toEqual([]);
  await wentWrong();
});

test('where the classic app on the device syncs already, one tap joins its gist, and nothing of the classic app\'s is changed', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(300_000);
  const { beside, gists, asked, alike, open, go, show, says, classicSays, theirField, stored, wentWrong, itself, neverMeasured } = await bothSyncing({ context, page, server, seen, tmp });
  await open();
  await theirField.click();
  await beside.keyboard.type(TOKEN);
  await beside.click('[data-act="sync-connect"]');
  await classicSays('Sync connected · 1 set pulled');
  await go(5000);
  const [theirs] = await stored();
  expect(theirs.gistId).toBe(GIST);
  // When it comes back into view the app takes in what the classic app has by now. The page says what is offered when it is drawn the next time.
  await awayAndBack(page);
  await show('Routine');
  await open();
  expect((await itself()).join).toEqual({ says: 'The classic app on this device syncs already. Join its gist, and what you log in either app shows up in both.', button: 'Join its sync', idle: false });
  await alike('what is offered');
  asked.length = 0;
  let answer;
  gists.held = new Promise(done => { answer = done; });
  await tap(page, button(page, 'Join its sync'));
  await expect.poll(() => asked).toEqual(['GET /gists/' + GIST]);
  await alike('the page while it joins');
  expect((await itself()).join).toMatchObject({ button: 'Connecting…', idle: true });
  gists.held = null;
  answer();
  await says('Sync connected');
  await go(5000);
  const [after, own] = await stored();
  expect([own.token, own.gistId]).toEqual([TOKEN, GIST]);
  expect(after, 'the classic app\'s connection is as it was').toEqual(theirs);
  await alike('the page of the two that sync');
  expect(neverMeasured().filter(name => /Join|classic app on/.test(name)), 'and what is offered was measured').toEqual([]);
  await wentWrong();
});

test('before the app syncs for the first time it asks what is to become of what was done in it alone, on a card with three answers, and does as it is told', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(300_000);
  const { beside, gists, asked, alike, same, drawnAlike, told, open, go, show, push, hold, letGo, says, classicSays, field, theirField, stored, wentWrong, itself, neverMeasured } = await bothSyncing({ context, page, server, seen, tmp });
  const press = async locator => { await tap(page, locator); await go(450); };
  // The gist, and what each of the two apps holds: how many sets, how many of them were logged in this test, how many deletions, and the weight of an exercise.
  const held = async () => {
    const own = await page.evaluate(() => ['exercises.', 'exv2.data.'].map(prefix => Object.fromEntries(['log', 'deleted', 'prefs'].map(key => [key, JSON.parse(localStorage.getItem(prefix + key) || 'null')]))));
    return [JSON.parse(gists.files[GIST]), ...own].map(({ log, deleted, prefs }) => ({ sets: log.length, logged: log.filter(set => set.t >= NOW).length, deleted: deleted.length, weight: prefs['chest-press']?.weight ?? null }));
  };
  // ————— the app is tried out —————
  // An exercise is logged, the weight of another one is raised, and yesterday's three sets are deleted: in the app alone.
  const triedOut = async () => {
    await show('Exercises');
    await go(450);
    await press(ticks(page).nth(1));
    await press(page.getByRole('button', { name: /^Chest Press/ }).first());
    await press(button(page, 'Edit weight, reps and timer'));
    await press(button(page, 'More weight'));
    await press(button(page, 'Close'));
    await press(tab(page, 'History'));
    await press(page.getByRole('button', { name: /^Yesterday/ }));
    await press(page.getByRole('button', { name: /^Pec Deck/ }).first());
    await press(button(page, 'Delete these sets'));
    await go(5000);
    await open();
    asked.length = 0;
  };
  const asks = async name => { await tap(page, button(page, name)); await go(600); return (await itself()).asked; };
  await open();
  await theirField.click();
  await beside.keyboard.type(TOKEN);
  await beside.click('[data-act="sync-connect"]');
  await classicSays('Sync connected · 1 set pulled');
  await go(5000);
  await awayAndBack(page);
  const before = { sets: 1291, logged: 0, deleted: 1, weight: null }, alone = { sets: 1291, logged: 3, deleted: 4, weight: 51 };
  expect(await held(), 'the app has taken in what the classic app got from the gist').toEqual([before, before, before]);
  await triedOut();
  expect(await held(), 'what is done in the app stays there for now').toEqual([before, before, alone]);

  // ————— "Cancel" —————
  const question = { ...LONGEST, says: LONGEST.says.with(1, 'v2 holds 3 sets that the classic app does not have, and changed weights or reps for 1 exercise.') };
  // So far down the page no words of it lie right behind the edges of the card.
  await push(113);
  expect(await asks('Join its sync')).toEqual(question);
  const card = thing => !!thing.over;
  await alike('the question', card);
  expect(await quiet(page), 'while it is open no other build is started').toBe(false);
  for (const answer of question.answers) {
    await hold(beside.locator('.asked button', { hasText: answer }));
    await drawnAlike(`the question with a finger on "${answer}" is drawn as it is to be`, { only: card });
    await letGo();
  }
  expect(neverMeasured().filter(name => /question|dimmed|Take|Leave|Cancel|v2 holds|you deleted/.test(name)), 'and everything on the card was measured').toEqual([]);
  const gone = why => expect.poll(async () => (await told()).some(thing => thing.role === 'dialog'), { message: why }).toBe(false);
  for (const [how, no] of [['"Cancel"', () => tap(page, button(page, 'Cancel'))], ['Back', () => page.goBack()]]) {
    await no();
    await go(450);
    await gone(how + ' takes the question away');
    await same('and leaves the page as it was');
    expect((await stored())[1], 'the app does not sync').toBe(null);
    expect(await asks('Join its sync'), 'and asks again the next time').toEqual(question);
  }
  expect(await held(), 'nothing has become of anything').toEqual([before, before, alone]);
  expect(asked, 'and GitHub was not asked').toEqual([]);

  // ————— "Leave out" —————
  const ROUND = ['GET /gists/' + GIST, 'PATCH /gists/' + GIST];
  await tap(page, button(page, 'Leave out'));
  await says('Sync connected');
  await go(5000);
  expect(asked).toEqual(ROUND);
  expect(await held(), 'the app has what the classic app has, and nobody has heard of the rest').toEqual([before, before, before]);
  await same('the page of an app that syncs');

  // ————— "Take along" —————
  // The app leaves the gist, is tried out again, and is connected with a token this time.
  expect((await asks('Disconnect')).answers).toEqual(['Cancel', 'Disconnect']);
  await press(button(page, 'Disconnect'));
  await itself();
  await go(5000);
  await triedOut();
  expect(await held()).toEqual([before, before, alone]);
  await field.click();
  await page.keyboard.type(TOKEN);
  expect(await asks('Connect')).toEqual(question);
  await tap(page, button(page, 'Cancel'));
  await go(450);
  expect(await field.inputValue(), 'what was typed stands there still').toBe(TOKEN);
  await asks('Connect');
  await tap(page, button(page, 'Take along'));
  await says('Sync connected · 3 sets pulled');
  await go(5000);
  expect(asked).toEqual(['GET /gists?per_page=100', ...ROUND]);
  const after = { sets: 1294, logged: 3, deleted: 1, weight: 51 };
  expect(await held(), 'the sets and the weight are shared, and what was deleted is back').toEqual([after, before, after]);
  await wentWrong();
});

test('a sync begins by itself: a few seconds after something is logged, at once when the app is left before that, and when it comes back or is opened again', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(300_000);
  const { beside, gists, asked, open, go, show, connected, wentWrong } = await bothSyncing({ context, page, server, seen, tmp });
  await open();
  await connected();
  await show('Exercises');
  await go(450);
  const ROUND = ['GET /gists/' + GIST, 'PATCH /gists/' + GIST];
  // How many sets are in the gist and in the app, and how many exercises of the gist's were logged in this test: a tap on a tick logs an exercise with all its sets.
  const shares = () => JSON.parse(gists.files[GIST]).log.length, holds = () => page.evaluate(() => JSON.parse(localStorage.getItem('exv2.data.log')).length);
  const logged = () => new Set(JSON.parse(gists.files[GIST]).log.filter(set => set.t > NOW).map(set => set.ex)).size;
  // The answers come in the browser's own time, and the clock stands still meanwhile.
  const asks = async (whom, what = ROUND) => {
    await expect.poll(() => asked.length, whom).toBeGreaterThanOrEqual(what.length);
    expect(asked.splice(0), whom).toEqual(what);
  };
  // One more set in the gist, as another device puts it there.
  const another = ago => {
    const shared = JSON.parse(gists.files[GIST]);
    shared.log.push({ t: NOW - ago * DAY, d: '2026-10-10', ex: 'lat-pulldown', mode: 'reps', v: 10, w: 50 });
    gists.files[GIST] = JSON.stringify(shared);
  };

  // ————— something is logged in the classic app, and in the app a second later —————
  asked.length = 0;
  expect(logged()).toBe(0);
  await beside.locator('.qlog').first().click();
  await go(1000);
  await tap(page, ticks(page).nth(1));
  await go(4900);
  expect(asked, 'for six seconds neither asks, because another set may follow').toEqual([]);
  await go(200);
  await asks('then the classic app does');
  await go(800);
  expect(asked, 'and nobody else').toEqual([]);
  await go(200);
  await asks('and the app a second later');
  await expect.poll(logged, 'both are shared').toBe(2);

  // ————— the app is left before the time has come —————
  await tap(page, ticks(page).nth(2));
  await go(300);
  await awayAndBack(page);
  await asks('what waits goes out as the app goes out of view');
  await expect.poll(logged).toBe(3);
  await go(10_000);
  expect(asked, 'and only once').toEqual([]);

  // ————— it comes back —————
  another(5);
  await awayAndBack(page);
  await go(10_000);
  expect(asked, 'less than a minute after a sync nobody asks').toEqual([]);
  await go(50_000);
  await awayAndBack(page);
  await go(1100);
  expect(asked).toEqual([]);
  await go(200);
  await asks('after a minute the app looks for what others have logged. It has nothing to tell them', [ROUND[0]]);
  await expect.poll(holds, 'and holds it').toBe(shares());

  // ————— it is opened again —————
  another(6);
  await page.reload({ waitUntil: 'commit' });
  await expect(async () => { await go(100); expect(await page.evaluate(() => document.getElementById('splash').hidden && !!globalThis.__exv2)).toBe(true); }).toPass({ timeout: 30000 });
  await go(1600);
  await asks('and as it starts', [ROUND[0]]);
  await expect.poll(holds).toBe(shares());
  await wentWrong();
});

test('the field lies in the page as if it were drawn there: the wheel and a finger move the page from it, and whatever the app draws over it covers it', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(300_000);
  const { beside, appTop, alike, same, open, go, field, theirField, resize, push, row, show, onBoth, theme, place, classicSays, says, wentWrong } = await bothSyncing({ context, page, server, seen, tmp });
  await open();
  const boxOf = async () => { const { x, y, width, height } = await field.boundingBox(); return { x, y: y - appTop, width, height }; };
  // What takes a tap at a place of the app's part of the window.
  const takes = (x, y) => page.evaluate(([x, y]) => document.elementFromPoint(x, y).tagName, [x, y + appTop]);
  const middle = ({ x, y, width, height }) => [x + width / 2, y + height / 2];
  const standsAsTheirs = async why => {
    const [own, theirs] = [await boxOf(), await theirField.boundingBox()];
    expect([own.x, own.width].map((v, i) => Math.abs(v - [theirs.x, theirs.width][i]) <= 0.5), why).toEqual([true, true]);
    expect(Math.abs(own.y - theirs.y), why).toBeLessThanOrEqual(2.5);
  };
  await standsAsTheirs('it stands where the classic app\'s does');

  // ————— under a question —————
  await field.click();
  await page.keyboard.type('half a token');
  expect(await takes(...middle(await boxOf()))).toBe('INPUT');
  await tap(page, row('Reset weight changes'));
  await go(600);
  await expect(field, 'nothing of it is to be seen under a question').toBeHidden();
  expect(await takes(...middle(await theirField.boundingBox())), 'and nothing of it takes a tap').not.toBe('INPUT');
  await page.keyboard.press('Escape');
  await go(450);
  await expect(field).toBeVisible();
  expect(await field.inputValue(), 'after it the field is as it was').toBe('half a token');

  // ————— under the bar at the foot —————
  // A window that is so low that the bar lies on the field.
  const foot = 800 - middle(await beside.locator('.tabbar').boundingBox())[1];
  await field.fill('');
  await field.blur();
  await resize(390, Math.round(middle(await boxOf())[1] + foot) + appTop);
  // In a window that has become lower the app keeps the row in sight that a mouse pressed last.
  await push(-3000, [195, 60]);
  await standsAsTheirs('in another window as well');
  // The shadow around the bar falls on lines that stand a little higher here and there, and is left out.
  await alike('the bar over the field', thing => thing.name !== 'the bar at the foot');
  const routine = middle(await beside.locator('.tabbar [data-tab="routine"]').boundingBox());
  expect(await takes(...routine), 'a tap on the bar is one on the bar').not.toBe('INPUT');
  expect(await takes((await boxOf()).x + 4, routine[1]), 'and beside it one on the field').toBe('INPUT');
  await onBoth('.tabbar [data-tab="routine"]', tab(page, 'Routine'));
  await go(450);
  await expect(field, 'the field has left with the page').toHaveCount(0);
  await open();

  // ————— the wheel —————
  await push(60, [(await boxOf()).x + 10, middle(await boxOf())[1]]);
  expect(await place(), 'the classic app\'s page').toBe(60);
  await standsAsTheirs('the wheel moves the page from the field as from anywhere, and the field with it');
  await same('the page after a turn of the wheel');

  // ————— under a message —————
  await beside.click('[data-act="sync-connect"]');
  await tap(page, button(page, 'Connect'));
  await classicSays('Sync failed: paste a token or setup code first');
  await says('Sync failed: paste a token or setup code first');
  await go(300);
  const message = await beside.locator('#toast').boundingBox(), [across, down] = middle(message);
  const { y, height } = await boxOf();
  expect(down > y && down < y + height, 'the message lies on the field').toBe(true);
  expect(await takes(across, down)).not.toBe('INPUT');
  await alike('the message over the field', () => true);
  await go(5000);
  expect(await takes(across, down), 'and when it has gone the field is whole again').toBe('INPUT');

  // ————— a finger —————
  const { devtools, down: touches, move, lift } = await fingersOn(context, [[page, appTop]]);
  const slides = async ([x, y]) => {
    const before = (await boxOf()).y;
    await touches(1, x, y);
    for (let far = 20; far <= 100; far += 20) {
      await move(1, x, y - far);
      await go(20);
    }
    await lift(1);
    await go(1450);
    return Math.round((await boxOf()).y - before);
  };
  const [x, at] = middle(await boxOf());
  const from = await slides([x, at]);
  expect(from, 'a finger that comes down on the field moves the page').toBeLessThan(-70);
  expect(await field.evaluate(input => input === document.activeElement), 'and is not taken for a tap').toBe(false);
  await push(-3000, [195, 60]);
  await push(60, [195, 60]);
  expect(await slides([x, at - 60]), 'as far as one that comes down above it').toBe(from);
  await push(-3000, [195, 60]);
  await resize(390, 844);
  // A finger that lifts within a tenth of a second is one that taps. Those above rest longer, and are none to the browser.
  const [tapX, tapY] = middle(await boxOf()), later = Date.now() / 1000 + 3600;
  await devtools[0][0].send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tapX, y: tapY + appTop }], timestamp: later });
  await devtools[0][0].send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp: later + 0.06 });
  await expect.poll(() => field.evaluate(input => input === document.activeElement), 'one that taps it is about to type').toBe(true);
  await beside.locator('#syncToken').click();
  await alike('the field after a finger\'s tap');
  await theme('Dark');
  await alike('the field in another theme');
  await wentWrong();
});

test('typing goes to the field: what is pasted, what is typed right before a tap, and what is typed when the page has been scrolled on', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(300_000);
  const { appTop, open, go, field, resize, push, show, says, stored, wentWrong } = await bothSyncing({ context, page, server, seen, tmp }), { height } = page.viewportSize();
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open();
  await page.evaluate(() => navigator.clipboard.writeText('  ghp_theWrongToken  '));
  await field.click();
  await page.keyboard.press('ControlOrMeta+v');
  expect(await field.inputValue(), 'what was copied elsewhere can be pasted').toBe('  ghp_theWrongToken  ');
  await tap(page, button(page, 'Connect'));
  await says('Sync failed: token rejected — check it has the gist scope');
  await go(5000);

  // ————— on another page —————
  expect(await quiet(page)).toBe(false);
  await show('Routine');
  await go(450);
  await expect(field).toHaveCount(0);
  expect(await quiet(page), 'who leaves the page leaves what was typed').toBe(true);
  await open();
  expect(await field.inputValue()).toBe('');

  // ————— scrolled out of sight —————
  // Down the page there is less than a window more, so the test makes the window low enough for the field to leave it.
  await field.click();
  await resize(390, 500);
  await push(400, [195, 60]);
  const { y: away } = await field.boundingBox();
  expect(away, 'the page has been scrolled on, and the field with it').toBeLessThan(appTop - 42);
  await page.keyboard.type('g');
  await go(1450);
  const { y } = await field.boundingBox();
  expect(y >= appTop + 8 && y + 50 <= 500, 'the page comes back to the field').toBe(true);
  expect(await page.evaluate(() => [...document.querySelectorAll('#app *')].find(element => element.shadowRoot).getBoundingClientRect().top), 'and the window itself has not moved').toBe(appTop);
  // And in a window that ends where the field begins.
  await push(-3000, [195, 60]);
  await resize(390, Math.round((await field.boundingBox()).y));
  await page.keyboard.type('h');
  await go(1450);
  const below = await field.boundingBox(), foot = await tab(page, 'Routine').boundingBox();
  expect(below.y >= appTop + 8 && below.y + below.height + 8 <= foot.y, 'it comes back to between the edge of the window and the bar at the foot').toBe(true);
  await resize(390, height);

  // ————— in one breath —————
  await push(-3000);
  await field.fill('');
  await field.click();
  await page.keyboard.type(TOKEN);
  await tap(page, button(page, 'Connect'));
  await says('Sync connected · 1 set pulled');
  expect((await stored())[1].token, 'every letter was there').toBe(TOKEN);
  await wentWrong('status of 401');
});

// ————— in other windows —————
test.describe('on other devices', () => {
  const HOME = [1194, 1240];
  test.use({ viewport: { width: HOME[0], height: HOME[1] } });

  const WINDOWS = [
    [1194, 834, 20, true, 'on a tablet that lies on its side'], [700, 900, 0, false, 'in a window that is not quite wide'], [844, 390, 21, false, 'on a phone that lies on its side'],
    [360, 640, 0, true, 'on a small phone'], [320, 560, 0, false, 'on a smaller one'],
  ];
  test('on a tablet, in a narrower window, on a phone that lies on its side and on small ones the card stands as in the classic app, before a device is connected and after', async ({ context, page, server, seen, tmp }) => {
    test.setTimeout(300_000);
    const { beside, go, alike, open, onBoth, resize, push, code, connected, wentWrong } = await bothSyncing({ context, page, server, seen, tmp }, { dark: true });
    await open();
    let dark = true;
    const inEachWindow = async what => {
      for (const [width, height, strip, darkNow, where] of WINDOWS) {
        if (darkNow !== dark) {
          for (const of of [page, beside]) await of.emulateMedia({ colorScheme: darkNow ? 'dark' : 'light' });
          await go(450);
          dark = darkNow;
        }
        await resize(width, height, strip);
        await push(-5000, [8, 60]);
        await alike(`${where} ${what}`);
      }
      await resize(...HOME);
      await push(-5000, [8, 60]);
    };
    await inEachWindow('how to begin');
    await connected();
    await onBoth('[data-act="sync-code"]', button(page, 'Setup code'));
    await go(5000);
    await expect(code).toBeVisible();
    await inEachWindow('a device that is connected');
    await wentWrong();
  });

  test('in such windows the question about what was done in the app alone stands as it is to. Where there is no height for its three answers they stand side by side, and where it does not fit at all it can be scrolled', async ({ context, page, server, seen, tmp }) => {
    test.setTimeout(300_000);
    const { beside, go, alike, open, resize, push, itself, field, theirField, asked, wentWrong } = await bothSyncing({ context, page, server, seen, tmp }, { dark: true });
    await open();
    await holdsMore(page);
    // The same is typed into both, so that the page under the question is the same.
    for (const at of [theirField, field]) await at.fill('ghp');
    let dark = true;
    // So far down the page no words of it lie right behind the edges of the card.
    for (const [width, height, strip, darkNow, down, where] of [
      [1194, 834, 20, true, 59, 'on a tablet that lies on its side'], [700, 900, 0, false, 26, 'in a window that is not quite wide'], [844, 390, 21, false, 135, 'on a phone that lies on its side'], [568, 320, 0, false, 170, 'on a small one that does'],
      [360, 640, 0, true, 142, 'on a small phone'], [320, 560, 0, false, 20, 'on a smaller one'], [320, 400, 0, false, 53, 'in a window that is lower than the question'],
    ]) {
      if (darkNow !== dark) {
        for (const of of [page, beside]) await of.emulateMedia({ colorScheme: darkNow ? 'dark' : 'light' });
        await go(450);
        dark = darkNow;
      }
      await resize(width, height, strip);
      await push(-5000, [8, 60]);
      await push(down, [8, 60]);
      await tap(page, button(page, 'Connect'));
      await go(600);
      expect((await itself()).asked, where).toEqual(width > 500 && height < 440 ? { ...LONGEST, answers: LONGEST.answers.toReversed() } : LONGEST);
      await alike(`${where} the question`, thing => !!thing.over);
      if (height === 400) {
        await push(5000, [160, 200]);
        await alike(`${where} the end of it`, thing => !!thing.over);
      }
      await tap(page, button(page, 'Cancel'));
      await go(450);
      expect((await itself()).asked, '"Cancel" takes it away').toBe(null);
    }
    expect(asked, 'GitHub was not asked').toEqual([]);
    await wentWrong();
  });
});

for (const { pixels, where, width, height, fine } of [
  { pixels: 3, where: 'on a phone with three pixels to a point', width: 400, height: 884, fine: true },
  { pixels: 1, where: 'on a screen with one pixel to a point', width: 400, height: 884 },
  { pixels: 1.1, where: 'on a page that is shown a tenth larger there', width: 1280, height: 1100 },
]) test.describe(where, () => {
  test.use({ deviceScaleFactor: pixels, viewport: { width, height } });
  test(`${where} the card is drawn with the same five kinds of drawing`, async ({ context, page, server, seen, tmp }) => {
    test.setTimeout(300_000);
    const { alike, same, open, go, onBoth, push, field, beside, connected, itself, wentWrong } = await bothSyncing({ context, page, server, seen, tmp });
    const looks = async what => (fine ? alike(what) : (await go(450), same(what, 5)));
    await open();
    await looks('how to begin');
    await field.click();
    await page.keyboard.type('ghp');
    await beside.locator('#syncToken').click();
    await beside.keyboard.type('ghp');
    await looks('what is typed into the field');
    await connected();
    await onBoth('[data-act="sync-code"]', button(page, 'Setup code'));
    await go(5000);
    await looks('the page with the setup code');
    await tap(page, button(page, 'Disconnect'));
    await go(600);
    await tap(page, button(page, 'Disconnect'));
    await go(5000);
    await holdsMore(page);
    await itself();
    // So far down the page no words of it lie right behind the edges of the card.
    await push(113);
    await tap(page, button(page, 'Join its sync'));
    await go(600);
    expect((await itself()).asked).toEqual(LONGEST);
    if (fine) await alike('the question with three answers', thing => !!thing.over); else await same('the question with three answers', 5);
    await wentWrong();
  });
});
