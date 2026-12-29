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
const { tap, tab, button, said, tileOf } = require('./app.cjs');
const { nothingWentWrong } = require('./beside.cjs');
const { NOW, DAY, catalog, trained, bothExercises } = require('./today.cjs');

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
  const both = await bothExercises({ context, page, server, tmp }, { log: await trained(TWO_A_DAY) }), { beside, says, onBoth, go, push } = both, alike = compared(both);
  await says({ plan: plan(0) });
  await alike('under "All" the card says what comes next');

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

// ————— the end of a list —————
// All of série E but its last exercise, done from five past eight this morning on, three sets of ten each. Two weights went up on the way, and one went down.
async function allButOne() {
  const { ofSeries } = await catalog(), done = ofSeries('e').slice(0, -1), at = i => NOW - 115 * 60000 + i * 6 * 60000, change = (ex, from, to, i) => ({ t: at(i), d: '2026-10-16', ex, from, to });
  return {
    log: done.flatMap(ex => [0, 1, 2].map(() => ex)).map((ex, i) => ({ t: at(i), d: '2026-10-16', ex: ex.id, mode: 'reps', v: 10, w: ex.weight })),
    wlog: [change('smith-bench-press', 27.5, 30, 1), change('crossover-single', 6, 5, 9), change('french-press-cable', 35, 40, 12)],
  };
}
// Three sets of thirty with 20 kg come to that at ten o'clock.
const LAST = { line: '18 sets · 240 reps · 5,490 kg · 1h 55', up: [['Smith Machine Bench Press', '27.5 → 30 kg'], ['Cable French Press', '35 → 40 kg']] };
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
