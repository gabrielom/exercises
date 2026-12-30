// Links into the real app (v2/, see real.spec.cjs): what stands behind the #
// of its address leads to one place in it. What each kind of link leads to is
// the core's (Places, with a test for every one of them). Here it is the page
// that is handed one: opened with it, or open already.
//
// A page that is opened with a link shows an exercise that nobody has tapped.
// The browser's Back jumps over what a page puts on its trail before it is
// touched, and a page may make no sound before that. So the first touch does
// both, whatever it is.

const fs = require('node:fs');
const path = require('node:path');
const { test, expect, REPO, until } = require('./support.cjs');
const { realBuild, started, tab, tap, button, fingersOn, countKindsOfDrawing, trailOf, watchTheTrail } = require('./app.cjs');
const { nothingWentWrong } = require('./beside.cjs');

test.use({ deviceScaleFactor: 2, viewport: { width: 390, height: 844 }, timezoneId: 'America/Sao_Paulo', hasTouch: true });
test.skip(({ browserName }) => browserName !== 'chromium', 'the real app is run in Chromium only');
test.skip(() => !fs.existsSync(path.join(REPO, 'v2', 'release.json')), 'there is no built app in v2/: build it, or pull the commit the "v2 build" workflow made');

// The app, opened with a link or with none. The page keeps a list of what it makes sound with and of what it puts on the browser's trail.
async function open({ page, server, tmp }, link = '', stored = {}) {
  await server.serve(realBuild(tmp));
  await countKindsOfDrawing(page);
  await watchTheTrail(page);
  await page.addInitScript(stored => {
    const Sound = globalThis.AudioContext;
    globalThis.__sounds = [];
    globalThis.AudioContext = class extends Sound { constructor(...how) { super(...how); globalThis.__sounds.push(this); } };
    if (location.protocol === 'about:' || localStorage.getItem('exercises.log')) return;
    for (const [key, value] of Object.entries(stored)) localStorage.setItem('exercises.' + key, JSON.stringify(value));
  }, stored);
  await page.goto(server.v2 + link);
  await started(page);
}
const address = page => page.evaluate(() => location.hash);
const sounds = page => page.evaluate(() => globalThis.__sounds.map(sound => sound.state));
const exercise = (page, name) => page.getByRole('heading', { name, exact: true });

test('a page that is open goes where a link leads that is put behind its address, and takes it out again. One that leads nowhere stays there', async ({ page, server, seen, tmp }) => {
  test.setTimeout(120_000);
  // A set on each of forty days, so that the first of them is far below what History shows by itself.
  const NOW = Date.now(), DAY = 24 * 3600 * 1000, dayOf = t => new Date(t - 3 * 3600 * 1000).toISOString().slice(0, 10);
  const log = Array.from({ length: 40 }, (_, i) => NOW - (40 - i) * 2 * DAY).map(t => ({ t, d: dayOf(t), ex: 'pec-deck', mode: 'reps', v: 30, w: 50 })), first = log[0].d;
  await open({ page, server, tmp }, '', { log });
  await tab(page, 'Routine').waitFor();
  const follow = link => page.evaluate(link => { location.hash = link; }, link);
  const chosen = name => expect(tab(page, name), `${name} is chosen`).toHaveAttribute('aria-selected', 'true');
  for (const [link, leads] of [
    ['gym-e', () => chosen('Série E')],
    ['stretch', async () => { await chosen('Stretching'); await expect(tab(page, 'Hamstrings'), 'all of it, and no block').toHaveAttribute('aria-selected', 'false'); }],
    ['today', () => chosen('Today')],
    ['settings', () => expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()],
    ['corpo-psoas', async () => { await chosen('Routine'); await expect(button(page, 'Pause'), 'the série waits for its button').toHaveCount(0); }],
    ['history', () => chosen('History')],
    // Older than the thirty days that show: it gets a row of its own, open, and the page is scrolled to it.
    ['day-' + first, async () => {
      const [, month, day] = first.split('-').map(Number), name = new RegExp(`${new Intl.DateTimeFormat('en-US', { month: 'short' }).format(new Date(2000, month - 1, 1))} ${day}\\b`);
      const row = page.getByRole('button', { name }).first();
      await expect(row).toBeVisible();
      await expect.poll(async () => { const { y, height } = await row.boundingBox(); return y > 44 && y + height < 740; }, 'it lies between the two bars').toBe(true);
      await expect(page.getByRole('button', { name: /^Pec Deck Fly/ }), 'and is open, as no other day is').toHaveCount(1);
    }],
    ['ex-pigeon', () => expect(exercise(page, 'Pigeon Pose')).toBeVisible()],
  ]) {
    await follow(link);
    await leads();
    await expect.poll(() => address(page), `#${link} was followed and is gone from the address`).toBe('');
  }
  // The exercise is open. An address that is changed now is a step along the browser's trail, which closes it, and then the link is looked at.
  await follow('gym');
  await chosen('Gym');
  await expect(exercise(page, 'Pigeon Pose')).toHaveCount(0);
  await follow('ex-nothing');
  await page.waitForTimeout(500);
  expect(await address(page), 'nobody knows that one').toBe('#ex-nothing');
  await chosen('Gym');
  await nothingWentWrong(page, seen);
});

test('a page that is opened with a link begins there. The first touch puts the exercise on the browser\'s trail and wakes the sound, and Back then closes it', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(120_000);
  await open({ page, server, tmp }, '#ex-thoracic-rotation');
  // What is told of the first frame that says anything: the exercise and not the grid.
  await until(page, () => { const root = [...document.querySelectorAll('#app *')].find(element => element.shadowRoot)?.shadowRoot; return !!root && !!root.querySelector('[role]'); });
  await expect(exercise(page, 'Thoracic Rotation')).toBeVisible();
  await expect(tab(page, 'Exercises'), 'the grid lies under it').toHaveCount(0);
  await expect(button(page, 'Pause or resume'), 'its countdown runs, as after a tap on its tile').toHaveCount(1);
  expect(await address(page)).toBe('');
  const { at, depth, made } = await trailOf(page);
  expect([depth, made], 'nobody has touched the page, and it has put nothing on the trail').toEqual([0, []]);
  expect(await sounds(page), 'nor asked for sound').toEqual([]);

  // A finger that the device takes away is no touch to a browser, and none to the app.
  const finger = await fingersOn(context, [[page, 0]]), name = await exercise(page, 'Thoracic Rotation').boundingBox(), [x, y] = [name.x + 20, name.y + name.height / 2];
  await finger.down(1, x, y);
  await finger.takenAway();
  expect((await trailOf(page)).made).toEqual([]);
  // One that lifts where nothing is to be tapped is.
  await finger.down(1, x, y);
  await finger.lift(1);
  await expect.poll(async () => (await trailOf(page)).made).toEqual(['1 at a pointerup']);
  expect((await trailOf(page)).at - at).toBe(1);
  await expect.poll(() => sounds(page), 'for the end of the countdown that runs').toEqual(['running']);
  await finger.down(1, x, y);
  await finger.lift(1);
  expect((await trailOf(page)).made, 'once').toHaveLength(1);
  await page.goBack();
  await expect(exercise(page, 'Thoracic Rotation')).toHaveCount(0);
  await expect(tab(page, 'Exercises')).toHaveAttribute('aria-selected', 'true');
  expect((await trailOf(page)).depth).toBe(0);
  await nothingWentWrong(page, seen);
});

test('where the first touch is the cross, the exercise of a link leaves nothing on the trail. A key is a touch as well', async ({ page, server, seen, tmp }) => {
  test.setTimeout(120_000);
  await open({ page, server, tmp }, '#ex-pec-deck');
  await expect(exercise(page, 'Pec Deck Fly')).toBeVisible();
  await tap(page, button(page, 'Close'));
  await expect(tab(page, 'Exercises')).toHaveCount(1);
  expect((await trailOf(page)).made).toEqual([]);

  await page.goto('about:blank');
  await page.goto(server.v2 + '#ex-pec-deck');
  await started(page);
  await expect(exercise(page, 'Pec Deck Fly')).toBeVisible();
  await page.keyboard.press('x');
  await expect.poll(async () => (await trailOf(page)).made, 'one that does nothing').toEqual(['1 at a keydown']);
  await expect.poll(() => sounds(page)).toEqual(['running']);
  await page.goBack();
  await expect(tab(page, 'Exercises')).toHaveCount(1);
  await nothingWentWrong(page, seen);
});
