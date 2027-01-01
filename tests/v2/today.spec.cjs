// What to train today, above the exercises of the real app (v2/, see
// real.spec.cjs): the card, the word "Today" in the bar, and a view with the
// day's exercises and no others (Today in core/, where it is worked out and
// tested).
//
// The classic app has none of it. It is written into the classic app's own
// page (today.cjs), which stands open beside the app, and then the whole
// screen has to be alike in both: what is said, where it stands and how it is
// drawn, down to the last tile.

const fs = require('node:fs');
const path = require('node:path');
const { test, expect, REPO } = require('./support.cjs');
const { tap, tab, button, said, started, tileOf, listenForSound, sounds, wordsAt } = require('./app.cjs');
const { nothingWentWrong } = require('./beside.cjs');
const { NOW, DAY, FIRST, LAST, catalog, trained, allButOne, bothExercises } = require('./today.cjs');

test.use({ deviceScaleFactor: 2, viewport: { width: 390, height: 844 }, timezoneId: 'America/Sao_Paulo' });
test.skip(({ browserName }) => browserName !== 'chromium', 'the real app is run in Chromium only');
test.skip(() => !fs.existsSync(path.join(REPO, 'v2', 'release.json')), 'there is no built app in v2/: build it, or pull the commit the "v2 build" workflow made');

// Two séries on a day, and C and D the day before yesterday. After those two came E and F the last time.
const TWO_A_DAY = { 7: 'ab', 6: 'cd', 5: 'ef', 4: 'gh', 3: 'ab', 2: 'cd' };
// What the card says of E and F, with so many of their 14 exercises done.
const plan = (done, more = {}) => ({
  title: 'Séries E · F', about: 'chest & triceps · legs & abs', status: done ? `${done} of 14 done` : '14 exercises', filled: done / 14, action: done ? 'Continue' : 'Start', ...more,
});
// All of them done this morning, three sets of ten each, from five past eight to three minutes to ten. Two weights went up on the way, and one went down.
async function morning() {
  const { ofSeries } = await catalog(), log = [...'ef'].flatMap(ofSeries).flatMap(ex => [0, 1, 2].map(() => ({ d: '2026-10-16', ex: ex.id, mode: 'reps', v: 10, w: ex.weight || 0 })));
  const at = i => NOW - 115 * 60000 + (i * 112 * 60000) / (log.length - 1), change = (ex, from, to, i, d = '2026-10-16') => ({ t: at(i), d, ex, from, to });
  return {
    log: log.map((set, i) => ({ t: at(i), ...set })),
    wlog: [change('hip-thrust', 95, 100, -400, '2026-10-15'), change('smith-bench-press', 30, 32.5, 2), change('crossover-single', 5, 4, 11), change('sumo-squat', 24, 26, 26)],
  };
}
const ALL_DONE = plan(14, {
  status: 'All 14 done', done: true, about: '42 sets · 420 reps · 9,090 kg · 1h 52', action: null, up: [['Smith Machine Bench Press', '30 → 32.5 kg'], ['Sumo Squat', '24 → 26 kg']],
});
// The routine's second série, for someone who finished the first one three days ago.
const FIRST_DONE = { feet: NOW - 3 * DAY };
const SECOND = { title: 'Série 2', about: 'Psoas & Hip Flexors · Hamstrings', status: '19 holds · ~29 min', filled: 0, action: 'Start' };
const BEGUN = { ...SECOND, status: '7 of 19 holds', filled: 0.37, action: 'Resume' };
// Down a long page what each row is higher or lower adds up. The bar at the foot is compared where nothing goes by under it (routine.spec.cjs).
const compared = ({ same, drawnAlike }) => async (message, off) => { await same(message, off); await drawnAlike(message, { off, only: thing => !thing.foot }); };

test('above the exercises stands what comes next, how far it has got, and a button that goes on with it', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(240_000);
  const both = await bothExercises({ context, page, server, tmp }, { log: await trained(TWO_A_DAY) }), { beside, says, onBoth, go, push, hold, letGo, drawnAlike } = both, alike = compared(both);
  await says({ plan: plan(0) });
  await alike('under "All" the card says what comes next');
  // The word that the classic app has for a mouse that rests on the sun.
  const sun = await beside.locator('.themebtn').boundingBox();
  for (const [of, down] of [[beside, 0], [page, both.appTop]]) {
    const at = [sun.x + sun.width / 2, sun.y + sun.height / 2 + down];
    await of.mouse.move(...at);
    expect(await wordsAt(of, ...at)).toBe('Theme');
  }
  // It answers a finger that rests on it, and its button does for itself.
  for (const [what, selector] of [['the card', '.td-words'], ['its button', '.td-go']]) {
    await hold(beside.locator(selector));
    await drawnAlike(`a finger rests on ${what}`, { only: thing => !thing.foot });
    await letGo();
  }

  // A tap on it, or on the word in the bar, shows its exercises and no others. The classic app has no such view: its own of all gym exercises stands for it, without the others.
  await tap(page, page.getByRole('button', { name: /^Today Séries E · F / }));
  await beside.locator('.chip[data-cat="gym"]').click();
  await says({ view: ['e', 'f'] });
  await go(300);
  await expect(tab(page, 'Today')).toHaveAttribute('aria-selected', 'true');
  await expect(tab(page, 'All')).toHaveAttribute('aria-selected', 'false');
  await alike('the view of its own has the exercises of the two séries, under their names');
  await push(500);
  await alike('pushed down, to the second série', 4);
  await expect(button(page, 'Start Séries E · F'), 'the card has left the screen, and nobody is told of it any more').toHaveCount(0);

  // A set that is logged here counts at once.
  await push(-2000);
  await onBoth('.qlog[data-q="dumbbell-bench-press"]', button(page, 'Quick-log Dumbbell Bench Press'));
  await says({ plan: plan(1) });
  await go(5600);
  await alike('one exercise is done, and nothing below the card has moved');

  // "Continue" begins with the first that is still to do, and goes on to the others.
  await tap(page, button(page, 'Continue Séries E · F'));
  await go(300);
  await expect(page.getByRole('heading', { name: 'Smith Machine Bench Press' })).toBeVisible();
  await expect(said(page, '1 / 14')).toBeVisible();
  await tap(page, button(page, 'Done'));
  await go(1300);
  await expect(page.getByRole('heading', { name: 'Dumbbell Bench Press' }), 'the next in the list, which is done already').toBeVisible();
  await tap(page, button(page, 'Close'));
  await go(300);
  await tap(page, button(page, 'Continue Séries E · F'));
  await go(300);
  await expect(page.getByRole('heading', { name: 'Incline Dumbbell Fly' }), 'it goes on behind the two that are done').toBeVisible();
  await expect(said(page, '3 / 14')).toBeVisible();
  await tap(page, button(page, 'Close'));
  await go(300);

  // Under "All" the word in the bar leads to the same view as the card.
  await tap(page, tab(page, 'All'));
  await go(300);
  await expect(page.getByRole('heading'), 'all exercises, with no names between them').toHaveCount(0);
  await tap(page, tab(page, 'Today'));
  await go(300);
  await expect(page.getByRole('heading', { name: 'Série E', exact: true })).toBeVisible();
  await expect(tab(page, 'Today')).toHaveAttribute('aria-selected', 'true');
  await nothingWentWrong(page, seen);
});

test.describe('in the dark', () => {
  test('once all of it is done the card says what was done and in how much time, and which weights went up, in both of its views', async ({ context, page, server, seen, tmp }) => {
    test.setTimeout(240_000);
    const stored = { ...await morning(), log: [...await trained(TWO_A_DAY), ...(await morning()).log] };
    const both = await bothExercises({ context, page, server, tmp }, stored, { dark: true }), { beside, says, go } = both, alike = compared(both);
    await says({ plan: ALL_DONE });
    await alike('all is done: a tick in place of the button, and the bar is full');
    // It still leads to its exercises, but there is no button in it any more.
    await expect(page.getByRole('button', { name: /Séries E · F$/ })).toHaveCount(0);
    await tap(page, page.getByRole('button', { name: /^Today Séries E · F / }));
    await beside.locator('.chip[data-cat="gym"]').click();
    await says({ view: ['e', 'f'] });
    await go(300);
    await alike('the same above its exercises, which are all ticked');
    await nothingWentWrong(page, seen);
  });
});

test('whoever trains with the routine as well finds its next série there, begins or carries it on with its button, and gets to the Routine screen with a tap beside it', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(240_000);
  const both = await bothExercises({ context, page, server, tmp }, { log: await trained(TWO_A_DAY, { 3: 'feet' }), routineDone: FIRST_DONE }), { says, go } = both, alike = compared(both);
  await says({ plan: plan(0), corpo: SECOND });
  await alike('under what is next of the gym programme stands the routine');

  // Its button begins the série: its first hold runs, and with it the sound that will end it.
  await tap(page, button(page, 'Start Série 2'));
  await go(300);
  await expect(tab(page, 'Exercises'), 'a série is live, and the bar holds its buttons').toHaveCount(0);
  await expect(button(page, 'Pause')).toBeVisible();
  await go(3000);
  await tap(page, button(page, 'End'));
  await go(300);
  await tap(page, tab(page, 'Exercises'));
  await go(300);
  await says({ corpo: { ...SECOND, status: '0 of 19 holds', action: 'Resume' } });
  await alike('left in its first hold, it can be carried on');

  // Beside the button the same card leads to the Routine screen, and nothing begins.
  await tap(page, page.getByRole('button', { name: /^Routine Série 2 / }));
  await go(300);
  await expect(tab(page, 'Routine')).toHaveAttribute('aria-selected', 'true');
  await expect(button(page, 'Pause')).toHaveCount(0);
  await nothingWentWrong(page, seen);
});

test('whoever trains with the routine only is offered that and no word in the bar. Once a série is done today there is no card at all, and after midnight it is back at the top of the grid', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(240_000);
  // Twenty seconds to midnight, and the first série is done today.
  const both = await bothExercises({ context, page, server, tmp }, { log: await trained({}, { 0: 'feet' }), routineDone: { feet: NOW - 5 * 3600 * 1000 } }, { now: Date.UTC(2026, 9, 17, 2, 59, 40) }), { says, go } = both, alike = compared(both);
  await alike('with nothing to offer the screen is the classic app\'s');
  await expect(tab(page, 'Today')).toHaveCount(0);
  await go(60_000);
  await says({ corpo: SECOND });
  await alike('a new day, and the next série stands above the exercises, at the top of the grid');
  await expect(tab(page, 'Today'), 'the gym programme has no part in it').toHaveCount(0);
  await tap(page, button(page, 'Start Série 2'));
  await go(300);
  await expect(button(page, 'Pause'), 'and begins from there').toBeVisible();
  await nothingWentWrong(page, seen);
});

for (const { how, far } of [
  { how: 'a little', far: () => 60 },
  { how: 'by a whole row', far: ([one, , below]) => below.y - one.y },
]) test(`when the card comes in above a grid that was pushed down ${how}, what is on the screen stays where it is`, async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(240_000);
  const both = await bothExercises({ context, page, server, tmp }, { log: await trained({}, { 0: 'feet' }), routineDone: { feet: NOW - 5 * 3600 * 1000 } }, { now: Date.UTC(2026, 9, 17, 2, 59, 40) }), { says, go, push } = both;
  const { ofSeries } = await catalog(), tiles = ofSeries('a').slice(0, 5).map(({ name }) => tileOf(page, name)), boxes = of => Promise.all(of.map(tile => tile.boundingBox()));
  const by = far(await boxes(tiles.slice(0, 3)));
  await push(by);
  const before = await boxes(tiles.slice(2));
  await go(60_000);
  expect(await boxes(tiles.slice(2))).toEqual(before);
  await expect(button(page, 'Start Série 2'), 'the card is above them, out of sight').toHaveCount(0);
  await push(-2000);
  await says({ corpo: SECOND });
  await compared(both)('and there it is, at the top of the grid');
  await nothingWentWrong(page, seen);
});

test('each of the two buttons wakes the sound that ends a countdown, for a finger and for a screen reader. While the app measures how it scrolls neither of them takes a tap, nor does what is beside them, the word in the bar or a key', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(240_000);
  await listenForSound(page);
  const { go } = await bothExercises({ context, page, server, tmp }, { log: await trained(TWO_A_DAY, { 3: 'feet' }), routineDone: FIRST_DONE });
  const [start, begin] = [button(page, 'Start Séries E · F'), button(page, 'Start Série 2')], doing = () => page.evaluate(() => globalThis.__exv2.values.doing);
  const all = [start, begin, page.getByRole('button', { name: /^Today Séries E · F / }), page.getByRole('button', { name: /^Routine Série 2 / }), tab(page, 'Today')];
  await expect.poll(() => Promise.all(all.map(one => one.count()))).toEqual([1, 1, 1, 1, 1]);
  // The clock stands still, and the grid with it: it is at its top while all of them are tapped.
  await page.evaluate(() => { globalThis.__exv2.offers['Scroll test'](); });
  await go(16);
  expect(await doing()).toBe('scroll test');
  for (const one of all) await tap(page, one);
  await page.keyboard.press('/');
  expect(await sounds(page), 'none of them was taken').toEqual([]);
  // A second and more without a frame, as when the page was out of view: the app stops measuring.
  await go(160);
  await context.clock.fastForward(1500);
  await go(1000);
  expect(await doing()).toBe('');
  await expect(tab(page, 'All'), 'and is where it was').toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // Each of the two is the first thing to be touched on its page. A screen reader presses what it is told of, and the page hears of a click on that and of no finger.
  await context.clock.resume();
  const press = one => one.evaluate(told => told.click()), goesOn = page.getByRole('button', { name: /^(Start|Resume) Série 2$/ });
  for (const [how, touch] of [['a finger', one => tap(page, one)], ['a screen reader', press]]) {
    for (const [one, leads] of [[start, page.getByRole('heading', { name: 'Smith Machine Bench Press' })], [goesOn, button(page, 'Pause')]]) {
      await page.reload();
      await started(page);
      await one.waitFor();
      expect(await sounds(page)).toEqual([]);
      await touch(one);
      await expect(leads, `where ${one} leads, for ${how}`).toBeVisible();
      expect(await sounds(page), `woken at ${one} by ${how}`).toHaveLength(1);
    }
  }
  await nothingWentWrong(page, seen);
});

// ————— the end of a list —————
// Both apps on the page that comes after the last exercise of série E.
async function atTheEnd(fixtures, look) {
  const both = await bothExercises(fixtures, await allButOne(), look), { page } = fixtures, { says, go, onBoth } = both;
  await says({ last: LAST });
  await onBoth('.chip[data-cat="gym"]', tab(page, 'Gym'));
  await go(300);
  await onBoth('.chip[data-group="e"]', tab(page, 'Série E'));
  await go(300);
  await onBoth('.gcard[data-ex="french-press-single"]', tileOf(page, 'Single-arm French Press'));
  await go(300);
  await onBoth('#player .p-card > .donebtn', button(page, 'Done'));
  await go(5600);
  return both;
}
test('after the last exercise of a list its page says what was done of it, in how much time, and which weights went up', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(240_000);
  const both = await atTheEnd({ context, page, server, tmp }), { go, onBoth } = both, alike = compared(both);
  await alike('the page after série E');
  await onBoth('.p-done-screen .donebtn', button(page, 'Back to the list'));
  await go(300);
  await expect(page.getByRole('heading', { name: 'Done.' })).toHaveCount(0);
  await nothingWentWrong(page, seen);
});

// ————— on other devices —————
test.describe('on other devices', () => {
  const HOME = [1194, 834];
  test.use({ viewport: { width: HOME[0], height: HOME[1] } });
  test('on a tablet, in a window that is wide or not quite, on a phone that lies on its side and on small ones the card stands as it is to, with its two parts side by side where there is room', async ({ context, page, server, seen, tmp }) => {
    test.setTimeout(300_000);
    const today = await morning(), stored = { ...today, log: [...await trained(TWO_A_DAY, { 3: 'feet' }), ...today.log], routineDone: FIRST_DONE, routine: { psoas: { i: 7, phase: 'hold', remaining: 41 } } };
    const both = await bothExercises({ context, page, server, tmp }, stored), { beside, says, resize, go, onBoth } = both, alike = compared(both);
    await says({ plan: ALL_DONE, corpo: BEGUN });
    for (const [width, height, where] of [[...HOME, 'on a tablet'], [1440, 900, 'on a desk'], [768, 1024, 'in a window that is just wide'], [767, 1024, 'in one that is not quite'], [844, 390, 'on a phone that lies on its side'], [430, 932, 'on a large phone'], [375, 667, 'on a small one'], [320, 568, 'on the smallest one']]) {
      await resize(width, height);
      // The classic app measures the word that is chosen when it draws.
      await onBoth('.chip[data-cat="all"]', tab(page, 'All'));
      await go(1100);
      await alike(`${where}, ${width} by ${height}`, 3);
    }
    // There the words of the bar do not all have room, and what is cut fades out. Pushed to its end, nothing does.
    expect(await beside.evaluate(() => { const bar = document.querySelector('.topbar > .chips'); return bar.scrollWidth - bar.clientWidth; }), 'they need more than there is').toBeGreaterThan(10);
    const gym = await tab(page, 'Gym').boundingBox();
    for (const [of, down] of [[beside, 0], [page, both.appTop]]) { await of.mouse.move(gym.x + 10, 25 + down); await of.mouse.wheel(400, 0); }
    await go(1450);
    await alike('pushed to its end, the last word is whole', 3);
    await nothingWentWrong(page, seen);
  });
});
test.describe('for someone new', () => {
  test.use({ viewport: { width: 1194, height: 834 } });
  test('a card with one part only is as wide as the grid, also in a wide window. Where no weight went up it says nothing of that', async ({ context, page, server, seen, tmp }) => {
    test.setTimeout(240_000);
    const both = await bothExercises({ context, page, server, tmp }, {}), { says, onBoth, go } = both, { ofSeries } = await catalog();
    await says({ plan: FIRST });
    await compared(both)('nothing is logged yet, and the first série comes first');
    // Ticked off together, which says nothing about the time it took. And no weight went up.
    for (const { id, name } of ofSeries('a')) await onBoth(`.qlog[data-q="${id}"]`, button(page, 'Quick-log ' + name));
    await go(5600);
    await says({ plan: { ...FIRST, status: 'All 7 done', done: true, filled: 1, action: null, about: '21 sets · 630 reps · 20,160 kg' } });
    await compared(both)('all of it is ticked off, with no weight that went up');
    await nothingWentWrong(page, seen);
  });
});
test.describe('on the smallest phone', () => {
  test.use({ viewport: { width: 320, height: 568 } });
  test('how far it has got stands below the name where both have no room in one line. A weight that has gone up is told of once all is done, and what was done goes over to the next line at one of its dots', async ({ context, page, server, seen, tmp }) => {
    test.setTimeout(240_000);
    // The next two are A and B. All but the first of their exercises are done, three sets of thirty each, and one weight went up.
    const { ofSeries } = await catalog(), [last, ...done] = [...'ab'].flatMap(ofSeries), at = i => NOW - 115 * 60000 + i * 2.5 * 60000;
    const today = done.flatMap(ex => [0, 1, 2].map(() => ex)).map((ex, i) => ({ t: at(i), d: '2026-10-16', ex: ex.id, mode: 'reps', v: 30, w: ex.weight }));
    const stored = { log: [...await trained({ 7: 'cd', 6: 'ef', 5: 'gh', 4: 'ab', 3: 'cd', 2: 'ef', 1: 'gh' }), ...today], wlog: [{ t: at(18), d: '2026-10-16', ex: 'leg-extension-cable', from: 22.5, to: 25 }] };
    const both = await bothExercises({ context, page, server, tmp }, stored), { beside, says, onBoth, go, same, resize } = both, alike = compared(both), it = { title: 'Séries A · B', about: 'chest & triceps · legs & core' };
    await says({ plan: { ...it, status: '15 of 16 done', filled: 15 / 16, action: 'Continue' } });
    await alike('one is still to do');
    await tap(page, page.getByRole('button', { name: /^Today Séries A · B / }));
    await beside.locator('.chip[data-cat="gym"]').click();
    await says({ view: ['a', 'b'] });
    await go(300);
    await onBoth(`.qlog[data-q="${last.id}"]`, button(page, 'Quick-log ' + last.name));
    await go(5600);
    await says({ plan: { ...it, status: 'All 16 done', done: true, about: '48 sets · 1440 reps · 49,500 kg · 1h 55', filled: 1, action: null, up: [['Cable Leg Extension', '22.5 → 25 kg']] } });
    await alike('and now it is done');
    // From how wide a window on all that was done has room in one line is counted on the classic app's page.
    const needs = await beside.locator('.td-about').evaluate(line => {
      const room = line.getBoundingClientRect().width;
      line.style.whiteSpace = 'nowrap';
      const range = document.createRange();
      range.selectNodeContents(line);
      const { width } = range.getBoundingClientRect();
      line.style.whiteSpace = '';
      return Math.ceil(innerWidth + width - room);
    });
    for (const [width, how] of [[needs - 1, 'it is a point short of one line'], [needs + 1, 'it stands in one line']]) {
      await resize(width, 568);
      await same(`in a window of ${width} points ${how}`);
    }
    await nothingWentWrong(page, seen);
  });
});
test.describe('in a window that is just wide', () => {
  test.use({ viewport: { width: 768, height: 1024 } });
  test('the two parts of the card are as high as the one that needs more lines, for someone who goes through six séries at a time', async ({ context, page, server, seen, tmp }) => {
    test.setTimeout(240_000);
    const both = await bothExercises({ context, page, server, tmp }, { log: await trained({ 9: 'abcdef', 7: 'gh', 5: 'abcdef', 3: 'gh' }, { 3: 'feet' }), routineDone: FIRST_DONE }), { says, same, drawnAlike } = both;
    await says({ plan: { title: 'Séries A · B · C · D · E · F', about: 'chest & triceps · legs & core · back & biceps · legs & glutes · legs & abs', status: '43 exercises', filled: 0, action: 'Start' }, corpo: SECOND });
    await same('six of them beside the routine');
    await drawnAlike('six of them beside the routine', { only: thing => thing.exact });
    await nothingWentWrong(page, seen);
  });
});
test.describe('on other devices by night', () => {
  test.use({ viewport: { width: 1194, height: 834 } });
  test('the page after a list is a card in the middle of a wide window, and scrolls on a phone that lies on its side', async ({ context, page, server, seen, tmp }) => {
    test.setTimeout(240_000);
    const both = await atTheEnd({ context, page, server, tmp }, { dark: true }), { same, drawnAlike, resize } = both;
    for (const [width, height, where] of [[1194, 834, 'on a tablet'], [768, 1024, 'in a window that is just wide'], [844, 390, 'on a phone that lies on its side'], [320, 568, 'on the smallest phone']]) {
      await resize(width, height);
      const how = `${where}, ${width} by ${height}`;
      await same(how);
      // Under the card of a wide window lies the dimmed screen, which is looked at elsewhere.
      await drawnAlike(how, { only: thing => thing.name !== 'the ground' });
    }
    await nothingWentWrong(page, seen);
  });
});
for (const { where, pixels, width, height } of [
  { where: 'at three pixels to a point', pixels: 3, width: 390, height: 844 },
  { where: 'on a page that is shown a tenth larger', pixels: 1.1, width: 1194, height: 834 },
]) test.describe(where, () => {
  test.use({ deviceScaleFactor: pixels, viewport: { width, height } });
  test(`${where} the card is drawn with the same five kinds of drawing`, async ({ context, page, server, seen, tmp }) => {
    test.setTimeout(240_000);
    const both = await bothExercises({ context, page, server, tmp }, { log: await trained(TWO_A_DAY, { 3: 'feet' }), routineDone: FIRST_DONE }), { says, same } = both;
    await says({ plan: plan(0), corpo: SECOND });
    if (pixels === 3) await compared(both)('on a phone with a fine screen');
    else await same('all of it stands nearly where it is to', 8, 3);
    await nothingWentWrong(page, seen);
  });
});
