// The keyboard in the real app, in Chromium: the keys that the core takes
// (App.keyboard) where Compose has an eye on the same keys.
//
// A click of the mouse on a button leaves the keyboard with that button. From
// then on Compose presses it once more at every Space and Enter, and shows
// nobody that it will. A page made of HTML has the same trouble: its buttons
// keep the keyboard as well. In the player Space is Done, and it has to be
// Done above all when a hand has just been on the mouse. So the app is asked
// first (BrowserPage.onKey), and what it takes never reaches Compose.
//
// What each key does is held in the core's tests (KeyboardTest), and which of
// the two is asked first in the platform module's, with a stand-in for the
// canvas. Here it is Compose itself.
//
// Only Chromium: the test browsers for WebKit have no graphics to draw the app with.

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { test, expect, REPO, sleep, until } = require('./support.cjs');

test.use({ deviceScaleFactor: 1, viewport: { width: 390, height: 844 } });
test.skip(({ browserName }) => browserName !== 'chromium', 'the real app is run in Chromium only');
test.skip(() => !fs.existsSync(path.join(REPO, 'v2', 'release.json')), 'there is no built app in v2/: build it, or pull the commit the "v2 build" workflow made');

const button = (page, name) => page.getByRole('button', { name, exact: true });
// A click where a thing stands once two looks agree on that: what the app
// tells of its screen follows what it draws by a moment.
const click = async (page, thing) => {
  await expect(thing, 'it is there to be clicked').toHaveCount(1);
  let box = null;
  for (let before = ''; before !== JSON.stringify(box) || !box; await sleep(150)) {
    before = JSON.stringify(box);
    box = await thing.boundingBox();
  }
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
};
// The exercise in the player, and the sets that v2 holds, newest last.
const shows = (page, name, why) => expect(page.getByRole('heading', { name, exact: true }), why).toHaveCount(1);
const logged = page => page.evaluate(() => JSON.parse(localStorage.getItem('exv2.data.log') || '[]').map(set => `${set.ex} ${set.v}`));

test('a key that the app has a use for is not also the press of the button that was clicked last', async ({ page, server, seen, tmp }) => {
  const out = path.join(tmp, 'v2-real');
  if (!fs.existsSync(out)) execFileSync(process.execPath, [path.join(REPO, 'tools', 'assemble-v2.mjs'), '--prebuilt', 'v2', '--quick', '--out', out], { stdio: 'pipe' });
  await server.serve({ dir: out, release: JSON.parse(fs.readFileSync(path.join(out, 'release.json'), 'utf8')) });
  await page.goto(server.v2);
  await until(page, () => document.getElementById('splash').hidden || !!globalThis.__exv2.failed, null, 60000);

  // The first three exercises of the gym, in the order of the grid.
  const [first, second, third] = ['Pec Deck Fly', 'Chest Press Machine', 'Flat Bench Press'];
  const tile = page.getByRole('button', { name: new RegExp('^' + first + ' ') });
  await expect(tile).toHaveCount(1);
  const box = await tile.boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height - 18);
  await shows(page, first, 'a click on a tile opens the player on its exercise');

  // The tile has the keyboard now. A second press of it would open the player on the same exercise again.
  await page.keyboard.press('Space');
  await shows(page, second, 'Space is Done, and the next exercise comes on');
  expect(await logged(page)).toEqual(Array(3).fill('pec-deck 30'));

  // The button that counts up has it, and Space counts nothing up.
  await click(page, button(page, 'Edit weight, reps and timer'));
  await click(page, button(page, 'More reps'));
  await expect(page.getByText('31', { exact: true }), 'one more by the mouse').toHaveCount(1);
  await page.keyboard.press('Space');
  await shows(page, third, 'Space is Done');
  expect((await logged(page)).slice(3), 'with the reps that stood there').toEqual(Array(3).fill('chest-press 31'));

  // Enter as well, held for as long as a slow finger holds it: done once.
  await click(page, button(page, 'Previous'));
  await shows(page, second);
  for (let times = 0; times < 5; times++) await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await shows(page, third, 'Enter is Done');
  expect((await logged(page)).length, 'once').toBe(9);
  await page.keyboard.press('ArrowLeft');
  await shows(page, second, 'the arrows go to the one before');
  await page.keyboard.press('ArrowRight');
  await shows(page, third, 'and to the one after');

  // A digit asks for the reps, on the keypad that has the weight otherwise.
  await page.keyboard.press('1');
  await expect(page.getByRole('dialog', { name: `Reps for ${third}`, exact: true })).toHaveCount(1);
  await page.keyboard.press('2');
  await expect(page.getByText('12 reps', { exact: true }), 'the number is told with its unit').toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: /^Reps for/ })).toHaveCount(0);
  await expect(page.getByText('12', { exact: true })).toHaveCount(1);
  expect((await logged(page)).length, 'the Enter that was OK is not Done as well').toBe(9);
  await page.keyboard.press('Space');
  await expect(page.getByRole('heading', { name: third, exact: true })).toHaveCount(0);
  expect((await logged(page)).slice(9)).toEqual(Array(3).fill('bench-press-flat 12'));

  // On the grid the keyboard is Compose's again: Enter presses what was clicked last.
  await click(page, button(page, 'Close'));
  await click(page, page.getByRole('tab', { name: 'Gym', exact: true }));
  await expect(page.getByRole('tab', { name: 'Série A', exact: true }), 'Gym has a second row of chips, which moves the grid down').toHaveCount(1);
  await click(page, button(page, `Undo today’s set of ${first}`));
  await expect(button(page, `Quick-log ${first}`)).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(button(page, `Undo today’s set of ${first}`), 'the tick that was clicked last').toHaveCount(1);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});
