// What scrolls a page of the real app (v2/, see real.spec.cjs) and what does
// not, with the classic app's own page open beside it (beside.cjs).
//
// In the classic app the filters above the exercises and the bar at the foot
// lie in the page or over it. So a finger that goes up or down on one of them
// scrolls the page, and the wheel does. The app draws its bars beside a screen
// and over it, where a canvas lets that screen hear nothing of them, and has
// them scroll it all the same. And a browser scrolls a page for nothing that
// is only touched, which Compose does by itself. How far a page has gone is
// read off everything that the app tells of it, and off the window of the
// classic app.

const fs = require('node:fs');
const path = require('node:path');
const { test, expect, REPO } = require('./support.cjs');
const { quiet, tab, button, tileOf, tap, fingersOn } = require('./app.cjs');
const { bothApps, nothingWentWrong } = require('./beside.cjs');

// A low window, in which every screen is longer than what shows of it.
test.use({ deviceScaleFactor: 2, viewport: { width: 390, height: 600 }, timezoneId: 'America/Sao_Paulo', hasTouch: true });
test.skip(({ browserName }) => browserName !== 'chromium', 'the real app is run in Chromium only');
test.skip(() => !fs.existsSync(path.join(REPO, 'v2', 'release.json')), 'there is no built app in v2/: build it, or pull the commit the "v2 build" workflow made');

// Two sets on each of sixty days, one of two exercises in turn.
const NOW = new Date('2026-10-14T18:20:00-03:00').getTime();
const holdsLog = now => {
  if (location.protocol === 'about:' || localStorage.getItem('exercises.log')) return;
  const two = n => String(n).padStart(2, '0'), dayOf = t => { const d = new Date(t); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
  const log = Array.from({ length: 60 }, (_, back) => now - back * 24 * 3600 * 1000 - 3600 * 1000)
    .flatMap((t, back) => [t, t + 60_000].map(t => ({ t, d: dayOf(t), ex: back % 2 ? 'chest-press' : 'pec-deck', mode: 'reps', v: 30, w: 40 })));
  localStorage.setItem('exercises.log', JSON.stringify(log.sort((a, b) => a.t - b.t)));
};

async function bothOpen({ context, page, server, tmp }) {
  const both = await bothApps({ context, page, server, tmp }, { store: [holdsLog, NOW], read: () => ({ told: [], things: [] }), now: NOW, long: true });
  const { beside, appTop, go, show, onBoth, told, place } = both;
  await beside.evaluate(() => document.fonts.ready);
  // How far the two pages have gone up by what a step does: the app's, and the
  // classic app's. Of what the app tells, most things have gone as far as the
  // page. What stands in a bar stays, and what an edge of the window cuts is
  // told as far as it shows.
  const went = async step => {
    const [were, was] = [await told(), await place()];
    await step();
    const are = await told(), ways = new Map();
    const only = (list, { role, says }) => { const found = list.filter(thing => thing.role === role && thing.says === says); return found.length === 1 ? found[0] : null; };
    for (const thing of were) {
      const then = only(were, thing) && only(are, thing), way = then && Math.round((thing.box[1] - then.box[1]) * 10) / 10;
      if (way) ways.set(way, (ways.get(way) || 0) + 1);
    }
    const [most = [0]] = [...ways].sort((a, b) => b[1] - a[1]);
    return [most[0], await place() - was];
  };
  // The middle of something that both show at one place: a bar's tab, a word of the filters.
  const middle = async locator => { const { x, y, width, height } = await locator.boundingBox(); return [x + width / 2, y + height / 2 - appTop]; };
  const shows = async name => expect((await told()).filter(thing => thing.role === 'tab' && thing.chosen === 'true').map(thing => thing.says), `${name} shows`).toContain(name);
  const screens = {
    Exercises: { open: async () => {}, bars: { 'the categories': tab(page, 'Gym'), 'the sun': button(page, 'Toggle theme'), 'the bar at the foot': tab(page, 'Routine') } },
    'a category': {
      open: () => onBoth('.chips [data-cat="stretch"]', tab(page, 'Stretching')),
      bars: { 'the categories': tab(page, 'Gym'), 'the blocks under them': tab(page, 'Warm-up'), 'the bar at the foot': tab(page, 'History') },
    },
    Routine: { open: () => show('Routine'), bars: { 'the bar at the foot': tab(page, 'Exercises') } },
    'a série': { open: () => onBoth('.sc-act', button(page, 'Start Série 1')), bars: { 'its buttons': button(page, 'End') } },
    History: {
      open: async () => { await onBoth('.tabbar [data-r="exit"]', button(page, 'End')); await go(450); await show('History'); },
      bars: { 'the bar at the foot': tab(page, 'History') },
    },
    Settings: { open: () => onBoth('[data-act="gear"]', button(page, 'Settings')), bars: { 'the bar at the foot': tab(page, 'Routine') } },
  };
  return { ...both, went, middle, shows, screens };
}

test('the wheel over a bar scrolls the page as in the classic app: over the filters above the exercises, and over the bar at the foot of every screen', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(240_000);
  const { go, push, went, middle, screens } = await bothOpen({ context, page, server, tmp });
  for (const [screen, { open, bars }] of Object.entries(screens)) {
    await open();
    await go(450);
    for (const [bar, locator] of Object.entries(bars)) {
      const at = await middle(locator);
      for (const [way, by] of [['down', 120], ['down once more', 90], ['up', -150], ['back to the top', -400]]) {
        const [app, classic] = await went(() => push(by, at));
        expect(Math.abs(classic), `${screen}, the wheel over ${bar}, ${way}: the classic app's page goes`).toBeGreaterThan(50);
        expect(Math.abs(app - classic), `${screen}, the wheel over ${bar}, ${way}: the app's page has gone ${app}, the classic app's ${classic}`).toBeLessThanOrEqual(1);
      }
    }
  }
  expect(await quiet(page)).toBe(true);
  await nothingWentWrong(page, seen);
});

test('a finger that goes up or down from a bar scrolls the page as in the classic app, and taps nothing. One that goes sideways moves the filters, and one that stays taps', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(240_000);
  const { beside, appTop, go, went, middle, shows, screens, place } = await bothOpen({ context, page, server, tmp });
  const all = await fingersOn(context, [[page, appTop], [beside, 0]]);
  const draw = async ([x, y], ...ways) => {
    await all.down(1, x, y);
    for (const [across, down] of ways) await all.move(1, x + across, y + down);
    await go(450);
    await all.lift(1);
    await go(450);
  };
  // Chromium leaves out the first 15 points that a finger goes, and Compose the first 8.
  const ROOM = 9;
  for (const [screen, { open, bars }] of Object.entries(screens)) {
    await open();
    await go(450);
    for (const [bar, locator] of Object.entries(bars)) {
      const at = await middle(locator), chosen = () => beside.locator('.tabbar .on, .chip.on').allTextContents(), was = await chosen();
      const [app, classic] = await went(() => draw(at, [0, -12], [1, -30], [2, -70], [2, -130]));
      expect(classic, `${screen}, a finger up from ${bar}: the classic app's page goes`).toBeGreaterThan(100);
      expect(Math.abs(app - classic), `${screen}, a finger up from ${bar}: the app's page has gone ${app}, the classic app's ${classic}`).toBeLessThan(ROOM);
      // Beside everything that has a scroll of its own.
      const [back] = await went(() => draw([8, 300], [0, 20], [0, 60], [0, 160], [0, 240]));
      expect(back, `${screen}: and back to the top`).toBeCloseTo(-app, 0);
      expect(await place(), `${screen}: and the classic app's page`).toBe(0);
      expect(await chosen(), 'nothing was tapped').toEqual(was);
      for (const name of was) await shows(name.trim());
    }
  }

  // ————— sideways —————
  await onExercises();
  async function onExercises() {
    await all.down(1, ...await middle(tab(page, 'Exercises')));
    await all.lift(1);
    await go(450);
    await shows('Exercises');
    expect(await beside.locator('.tabbar .on').textContent(), 'a finger that stays on a tab taps it, on both').toContain('Exercises');
  }
  const hams = tab(page, 'Hamstrings'), [x, y] = await middle(hams), rowIs = () => beside.evaluate(() => document.querySelector('.chips.sub').scrollLeft), before = await rowIs();
  const [down, downThere] = await went(() => draw([300, y], [-20, 0], [-60, 1], [-150, 2]));
  expect([down, downThere], 'a finger that goes sideways on the blocks scrolls neither page').toEqual([0, 0]);
  const aside = x - (await middle(hams))[0], there = await rowIs() - before;
  expect(there, 'it moves the blocks').toBeGreaterThan(100);
  expect(Math.abs(aside - there), `the app's have gone ${aside}, the classic app's ${there}`).toBeLessThan(ROOM);
  expect(await quiet(page)).toBe(true);
  await nothingWentWrong(page, seen);
});

test('a tap on a bar counts while the page is still on its way, and with the player over it a bar scrolls nothing', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(120_000);
  const { appTop, go, push, went, middle, shows } = await bothOpen({ context, page, server, tmp }), finger = await fingersOn(context, [[page, appTop]]);
  const tapOn = async locator => { const at = await middle(locator); await finger.down(1, ...at); await finger.lift(1); };
  // The wheel over the bar at the foot, once the page has heard of it.
  const [x, y] = await middle(tab(page, 'Routine')), heard = () => page.evaluate(() => globalThis.__turns);
  await page.evaluate(() => { globalThis.__turns = 0; addEventListener('wheel', () => { globalThis.__turns++; }, { capture: true, passive: true }); });
  const turn = async by => {
    const before = await heard();
    await page.mouse.move(x, y + appTop);
    await page.mouse.wheel(0, by);
    await expect.poll(heard).toBe(before + 1);
  };
  // ————— on its way —————
  await turn(500);
  await go(30);
  const [on] = await went(() => go(300));
  expect(on, 'the page is still on its way after thirty milliseconds').toBeGreaterThan(20);
  await turn(-500);
  await go(30);
  await tapOn(tab(page, 'Gym'));
  await go(450);
  await shows('Gym');
  await turn(500);
  await go(30);
  await tapOn(tab(page, 'History'));
  await go(450);
  await shows('History');
  await tapOn(tab(page, 'Exercises'));
  await go(450);

  // ————— under the player —————
  await push(-3000, [x, y]);
  await push(30, [x, y]);
  const top = async () => (await tileOf(page, 'Chest Press Machine').boundingBox()).y, stood = await top();
  await tapOn(tileOf(page, 'Chest Press Machine'));
  await go(450);
  await expect(page.getByRole('heading', { name: 'Chest Press Machine', exact: true })).toBeVisible();
  await push(300, [x, y]);
  await finger.down(1, x, y);
  for (const by of [20, 60, 140]) await finger.move(1, x, y - by);
  await finger.lift(1);
  await go(450);
  // The player's own page has gone up, and its cross with it.
  await push(-3000, [x, y]);
  await tapOn(button(page, 'Close'));
  await go(450);
  expect(await top(), 'the grid stands where it stood').toBe(stood);
  expect(await quiet(page)).toBe(true);
  await nothingWentWrong(page, seen);
});

// A finger on both pages, and what it does there: resting, and a tap.
async function touchesBoth({ context, page, server, tmp }) {
  const both = await bothOpen({ context, page, server, tmp }), { beside, appTop, go, push, told, middle } = both;
  const all = await fingersOn(context, [[page, appTop], [beside, 0]]);
  // Scrolls both until the edge that a screen begins at goes through the middle of one of its buttons, and says where a finger comes down on the half that shows.
  const cutByTheEdge = async edge => {
    const [next] = (await told()).filter(({ role, box: [, top, , high] }) => role === 'button' && high > 20 && top > edge + 30).sort((a, b) => a.box[1] - b.box[1]);
    const [left, top, wide, high] = next.box;
    await push(Math.round(top + high / 2 - edge), [8, 300]);
    await go(450);
    return [left + wide / 3, edge + high / 4, next.says];
  };
  const tapAt = async (x, y) => { await all.down(1, x, y); await all.lift(1); await go(450); };
  return { ...both, all, cutByTheEdge, tapAt, tapOn: async locator => tapAt(...await middle(locator)) };
}

test('a finger that rests on what the edge of the screen cuts moves nothing, on any screen', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(240_000);
  const { go, push, went, screens, place, all, cutByTheEdge } = await touchesBoth({ context, page, server, tmp });
  // Where a screen begins under the filters that stand above it.
  const edges = { Exercises: 47, 'a category': 91 };
  for (const [screen, { open }] of Object.entries(screens)) {
    await open();
    await go(450);
    if (screen === 'a série') continue;
    const [x, y, name] = await cutByTheEdge(edges[screen] || 0);
    expect(await place(), `${screen}: the page has been scrolled`).toBeGreaterThan(30);
    expect(await went(async () => { await all.down(1, x, y); await go(900); }), `${screen}, a finger that rests on "${name}": how far the two pages have gone`).toEqual([0, 0]);
    await all.takenAway(1);
    await go(450);
    await push(-5000, [8, 300]);
  }
  expect(await quiet(page)).toBe(true);
  await nothingWentWrong(page, seen);
});

test('nor does a tap: the exercises stand where they stood when the player closes, and a word at the edge stays cut. In a window that becomes lower the page stays too', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(240_000);
  const { beside, go, push, resize, told, went, shows, place, onBoth, tapAt, tapOn } = await touchesBoth({ context, page, server, tmp });
  const tileAt = async (x, y) => (await told()).find(({ role, says, box: [left, top, wide, high] }) => role === 'button' && high > 100 && !/Quick-log|Undo/.test(says) && left < x && x < left + wide && top < y && y < top + high);
  const throughThePlayer = async (x, y) => {
    await tapAt(x, y);
    await expect(beside.locator('#player')).toBeVisible();
    await tapOn(button(page, 'Close'));
    await go(450);
  };
  await onBoth('.chips [data-cat="gym"]', tab(page, 'Gym'));
  await go(450);
  await push(100, [8, 300]);
  await go(450);
  // The filters end at 91, and the bar at the foot lies on the window's last seventy.
  const edges = { 'the filters': [120, ([, top]) => top < 91], 'the window': [460, ([, top, , high]) => top + high > 556], neither: [300, () => true] };
  for (const [edge, [y, cut]] of Object.entries(edges)) {
    const tile = await tileAt(100, y);
    expect(cut(tile.box), `"${tile.says}" at ${tile.box} is cut by ${edge}`).toBe(true);
    expect(await went(() => throughThePlayer(100, y)), `"${tile.says}", cut by ${edge}: how far the two pages have gone when its player has closed`).toEqual([0, 0]);
  }
  expect(await place()).toBe(100);

  // ————— a window that becomes lower —————
  const top = async () => (await tileAt(100, 300)).box[1], stood = await top();
  await resize(390, 420);
  await go(450);
  const { box: [, now, , high] } = await tileAt(100, 300);
  expect(now + high, 'its edge goes through the tile that was tapped last').toBeGreaterThan(420 - 44);
  expect([now, await place()], 'and the two pages stand where they stood').toEqual([stood, 100]);
  await resize(390, 600);

  // ————— a word of the filters —————
  const word = tab(page, 'Série F'), theirs = beside.locator('.chips.sub .chip', { hasText: 'Série F' });
  const stand = async () => [(await word.boundingBox()).x, (await theirs.boundingBox()).x].map(Math.round);
  const [x] = await stand(), { y, height } = await theirs.boundingBox();
  expect(x + 15, 'the word is cut by the edge of the screen').toBeLessThan(390);
  expect(x + (await theirs.boundingBox()).width).toBeGreaterThan(400);
  await tapAt(x + 10, y + height / 2);
  await go(450);
  await shows('Série F');
  // Its letters are bolder now, and those of the word that was chosen before are not any more, which takes a few points.
  for (const now of await stand()) expect(Math.abs(now - x), `the word stood at ${x} and stands at ${now}`).toBeLessThan(8);
  expect(await quiet(page)).toBe(true);
  await nothingWentWrong(page, seen);
});

test('what the Tab key walks to comes into sight, and so does a field that is typed into. A finger after that moves nothing', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(120_000);
  const { go, push, show, went, screens, all, cutByTheEdge } = await touchesBoth({ context, page, server, tmp });
  const rests = async edge => {
    const [x, y, name] = await cutByTheEdge(edge), [way] = await went(async () => { await all.down(1, x, y); await go(900); });
    expect(way, `how far the app's page has gone under a finger that rests on "${name}"`).toBe(0);
    await all.takenAway(1);
    await go(450);
  };
  await tap(page, tab(page, 'Gym'));
  await go(450);
  let way = 0, keys = 0;
  while (!way && keys++ < 40) [way] = await went(async () => { await page.keyboard.press('Tab'); await go(300); });
  expect(way, `the page has gone on after ${keys} keys`).toBeGreaterThan(20);
  await rests(91);

  // ————— a field of the browser's, which lies over the canvas —————
  await show('History');
  await go(450);
  await screens.Settings.open();
  await go(450);
  await page.locator('#app > input').click();
  await push(400, [8, 300]);
  const [back] = await went(async () => { await page.keyboard.type('g'); await go(900); });
  expect(back, 'the page comes back to what is typed into').toBeLessThan(-100);
  await rests(0);
  await nothingWentWrong(page, seen);
});
