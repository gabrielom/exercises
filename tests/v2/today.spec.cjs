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
// A set of an exercise today, so many minutes ago.
const today = (ex, ago, v = 10, w = 20) => ({ t: NOW - ago * 60000, d: '2026-10-16', ex, mode: 'reps', v, w });

test('above the exercises stands what comes next, how far it has got, and a button that goes on with it', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(240_000);
  const { beside, same, drawnAlike, says, onBoth, go, push, neverMeasured } = await bothExercises({ context, page, server, tmp }, { log: await trained(TWO_A_DAY) });
  // Down a long page what each row is higher or lower adds up.
  const alike = async (message, off) => { await same(message, off); await drawnAlike(message, { off }); };
  await says({ plan: plan(0) });
  await alike('under "All" the card says what comes next');

  // A tap on it, or on the word in the bar, shows its exercises and no others. The classic app has no such view: its own of all gym exercises stands for it, without the others.
  const theirToday = async () => { await beside.locator('.chip[data-cat="gym"]').click(); await says({ view: ['e', 'f'] }); };
  await tap(page, page.getByRole('button', { name: /^Today Séries E · F / }));
  await theirToday();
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
  await expect(said(page, '1/14')).toBeVisible();
  await tap(page, button(page, 'Done'));
  await go(300);
  await expect(page.getByRole('heading', { name: 'Dumbbell Bench Press' }), 'the next in the list, which is done already').toBeVisible();
  await tap(page, button(page, 'Close'));
  await go(300);
  await tap(page, button(page, 'Continue Séries E · F'));
  await go(300);
  await expect(page.getByRole('heading', { name: 'Incline Dumbbell Fly' }), 'it goes on behind the two that are done').toBeVisible();
  await expect(said(page, '3/14')).toBeVisible();
  await tap(page, button(page, 'Close'));
  await go(300);
  console.log(neverMeasured().join(' · '));
  await nothingWentWrong(page, seen);
});
