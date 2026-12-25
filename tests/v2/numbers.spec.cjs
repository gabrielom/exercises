// A change that Compose takes for none, in the real app, in Chromium.
//
// Compose keeps the items of the grid, and whatever else it derives from the
// app's state, for as long as a number that it makes of the state's records
// stays the same. On the web two records can give the same number, when the
// snapshots that Compose took between them are exactly as many as their own
// numbers say, and then a change is never drawn: a tile keeps a tick that has
// gone, or lacks one that was just set. tools/assemble-v2.mjs cures that where
// the numbers are made ("the numbers Compose tells objects apart by"). What was
// found, and how, is in docs/rewrite/M4.md, "A change that was taken for none".
//
// It hangs on a count, so this test goes through the counts. A set is logged,
// the date is moved to the next day and back, and before each such change the
// mouse is moved over the grid once more often than before the last one. A
// move of the mouse is one snapshot and draws nothing.
//
// The test does that twice. First with the cure kept back: some change must
// then be lost, or the test shows nothing. When that half fails, Compose
// spreads its numbers itself, and the assembler's part can go, with this test.
// Then with the app as it ships: every change is drawn.
//
// Only Chromium: the test browsers for WebKit have no graphics to draw the app with.

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { test, expect, REPO, until } = require('./support.cjs');

test.use({ deviceScaleFactor: 1, viewport: { width: 390, height: 844 } });
test.skip(({ browserName }) => browserName !== 'chromium', 'the real app is run in Chromium only');
test.skip(() => !fs.existsSync(path.join(REPO, 'v2', 'release.json')), 'there is no built app in v2/: build it, or pull the commit the "v2 build" workflow made');

// Before the app starts: the date can be moved, and the look at the calendar
// that the app takes every half minute can be asked for.
const inTheTestsHands = keptBack => {
  const now = Date.now.bind(Date), every = window.setInterval.bind(window);
  window.__daysOn = 0;
  Date.now = () => now() + window.__daysOn * 86400000;
  window.setInterval = (look, ms, ...rest) => {
    if (ms === 30000) window.__look = look;
    return every(look, ms, ...rest);
  };
  // The cure, kept back: Compose gets the numbers 1, 2, 3 that it would have counted by itself.
  if (keptBack) {
    const times = Math.imul;
    Math.imul = (a, b) => (b === 0x9E3779B1 ? a : times(a, b));
  }
};

// Goes through the counts, from none to `most`, and says at which of them a
// change was not drawn. A change has `patience` milliseconds to show. With
// `first` it stops at the first that does not.
const changes = async ({ name, most, patience, first }) => {
  const every = (root, css, found = []) => {
    for (const element of root.querySelectorAll('*')) {
      if (element.matches(css)) found.push(element);
      if (element.shadowRoot) every(element.shadowRoot, css, found);
    }
    return found;
  };
  const canvas = every(document, 'canvas')[0], at = canvas.getBoundingClientRect();
  const frame = () => new Promise(done => requestAnimationFrame(done));
  // What the tile's tick says of itself, which is what a tap on it does.
  const tick = () => every(document, '[role="button"][aria-label]').map(element => element.getAttribute('aria-label'))
    .find(says => says === 'Quick-log ' + name || says === 'Undo today’s set of ' + name);
  const lost = [];
  let changed = 0;
  for (let moves = 0; moves <= most; moves++) {
    for (const daysOn of [1, 0]) {
      for (let i = 0; i < moves; i++) {
        canvas.dispatchEvent(new PointerEvent('pointermove', {
          pointerId: 1, pointerType: 'mouse', isPrimary: true, bubbles: true, composed: true, clientX: at.left + 100 + i % 7, clientY: at.top + 300,
        }));
      }
      window.__daysOn = daysOn;
      window.__look();
      changed++;
      const says = (daysOn ? 'Quick-log ' : 'Undo today’s set of ') + name, end = performance.now() + patience;
      // A few frames at least: after a change that was lost, what stands there can be right by itself.
      for (let i = 0; i < 3; i++) await frame();
      while (tick() !== says && performance.now() < end) await frame();
      if (tick() !== says) {
        lost.push(`${moves} moves of the mouse before the ${daysOn ? 'next day' : 'day before'}`);
        if (first) return { lost, changed, moves };
      }
    }
  }
  return { lost, changed, moves: most };
};

test('every change is drawn, however many snapshots Compose took since the one before', async ({ browser, server, tmp }) => {
  test.setTimeout(300_000);
  const out = path.join(tmp, 'v2-real');
  if (!fs.existsSync(out)) execFileSync(process.execPath, [path.join(REPO, 'tools', 'assemble-v2.mjs'), '--prebuilt', 'v2', '--quick', '--out', out], { stdio: 'pipe' });
  await server.serve({ dir: out, release: JSON.parse(fs.readFileSync(path.join(out, 'release.json'), 'utf8')) });

  // A fresh install, with a set logged on its first tile, and its message gone again.
  const open = async keptBack => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    await page.addInitScript(inTheTestsHands, keptBack);
    await page.goto(server.v2);
    await until(page, () => document.getElementById('splash').hidden || !!globalThis.__exv2.failed, null, 60000);
    const tick = page.getByRole('button', { name: /^Quick-log / }).first();
    const name = (await tick.getAttribute('aria-label')).replace(/^Quick-log /, '');
    const box = await tick.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.getByRole('button', { name: 'Undo today’s set of ' + name, exact: true }), 'a set is logged').toHaveCount(1);
    await expect(page.getByText(`Logged · ${name} ✓`, { exact: true })).toHaveCount(0, { timeout: 10000 });
    expect(await page.evaluate(() => typeof window.__look), 'the app looks at the calendar every half minute').toBe('function');
    return { context, page, name };
  };

  const before = await open(true);
  const without = await before.page.evaluate(changes, { name: before.name, most: 300, patience: 5000, first: true });
  await before.context.close();
  console.log(`      without the cure: ${without.lost.length ? 'lost at ' + without.lost[0] : 'none lost'}, after ${without.changed} changes`);
  expect(without.lost.length, 'with the numbers that Compose counts by itself, a change is lost. If none is: see the top of this file').toBeGreaterThan(0);

  // The same stretch and some more.
  const { context, page, name } = await open(false);
  const as = await page.evaluate(changes, { name, most: Math.max(125, without.moves + 40), patience: 10000, first: false });
  await context.close();
  console.log(`      as it ships: ${as.lost.length} lost of ${as.changed} changes`);
  expect(as.lost, 'every change is drawn').toEqual([]);
});
