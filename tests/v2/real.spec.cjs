// The real app, in Chromium: the Compose build committed in v2/, with the
// shell as it is now wrapped around it, so that it also runs where Compose
// cannot be compiled.
//
// What it can say: the app starts under the page's content security policy
// and asks nothing of any other site; it takes in what the classic app holds
// and writes nothing there; its grid, its two bars of filters, its ticks, its
// message, its theme and its tab bar do what a tap asks, as a screen reader is
// told and as the pixels show; each view comes back where it was left; the
// scroll test runs from the Diagnostics screen; and Chromium gets its compiled
// code back at the next start. What it cannot say is how fast any of that is
// on a phone: headless Chromium draws in software.
//
// Where a thing stands and what a tile says is not written into a test as a
// number or a text. The classic app's own page says it: read before the app
// starts, or open beside the app at the same size. Only what no font decides
// is compared, because this machine writes the classic app in another font
// than a phone does.
//
// The app is drawn on a canvas. What a test can ask about is what Compose
// tells assistive technology, which it keeps as elements in a shadow root and
// brings up to date a moment after each frame: Playwright's locators find
// them, and a test waits for them. A tap goes to the canvas at the place such
// an element says, as a finger's would.
//
// Only Chromium: the test browsers for WebKit have no graphics to draw the app with.

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { test, expect, REPO, sleep, until, openPanel, closePanel, panelText } = require('./support.cjs');

test.use({ deviceScaleFactor: 2, viewport: { width: 390, height: 844 } });
test.skip(({ browserName }) => browserName !== 'chromium', 'the real app is run in Chromium only');
test.skip(() => !fs.existsSync(path.join(REPO, 'v2', 'release.json')), 'there is no built app in v2/: build it, or pull the commit the "v2 build" workflow made');

// The shell as it is now around the committed app.
function realBuild(tmp) {
  const out = path.join(tmp, 'v2-real');
  if (!fs.existsSync(out)) execFileSync(process.execPath, [path.join(REPO, 'tools', 'assemble-v2.mjs'), '--prebuilt', 'v2', '--quick', '--out', out], { stdio: 'pipe' });
  return { dir: out, release: JSON.parse(fs.readFileSync(path.join(out, 'release.json'), 'utf8')) };
}

const started = page => until(page, () => document.getElementById('splash').hidden || !!globalThis.__exv2.failed, null, 60000);
const shellOf = page => page.evaluate(() => {
  const s = globalThis.__exv2;
  return { release: s.release && s.release.id, controlled: s.controlled, install: s.install, marks: s.marks, errors: s.errors, failed: s.failed || null, values: s.values };
});
const quiet = page => page.evaluate(() => globalThis.__exv2.quiet());

// A tap where the app says the thing is.
async function tap(page, locator) {
  const box = await locator.first().boundingBox();
  if (!box) throw new Error('nothing there to tap: ' + locator);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}
const tab = (page, name) => page.getByRole('tab', { name, exact: true });
const button = (page, name) => page.getByRole('button', { name, exact: true });
const said = (page, words) => page.getByText(words, { exact: true });
// Every tile has a tick, named for its exercise and for what a tap on it does.
// A grid only holds the tiles that are on the screen or about to be.
const ticks = page => page.getByRole('button', { name: /^(Quick-log|Undo today’s set of) / });
// The tiles that are on the screen, in reading order: whose it is, and where
// its tick stands. A grid that was scrolled keeps a row or two that have left
// the screen, so what counts is what lies within the grid's own box.
const tiles = page => page.getByRole('list').evaluate(grid => {
  const view = grid.getBoundingClientRect();
  return [...grid.querySelectorAll('[role="button"][aria-label]')].map(tick => {
    const box = tick.getBoundingClientRect();
    return box.bottom > view.top && box.top < view.bottom
      ? [tick.getAttribute('aria-label').replace(/^(Quick-log|Undo today’s set of) /, ''), Math.round(box.left), Math.round(box.top)] : null;
  }).filter(Boolean).sort((a, b) => a[2] - b[2] || a[1] - b[1]);
});
// The same answer twice in a row: what the app tells follows what it draws by a moment, and a grid that was pushed runs on for a while.
async function settledTiles(page) {
  let last = null;
  for (let i = 0; i < 100; i++) {
    const now = await tiles(page);
    if (last && JSON.stringify(now) === JSON.stringify(last)) return now;
    last = now;
    await sleep(150);
  }
  throw new Error('the grid never came to rest');
}
const columns = shown => shown.filter(tile => tile[2] === shown[0][2]).length;
// Where the tick of one exercise stands from the top of the window, or null while its tile is not on the screen.
const topOf = async (page, name) => ((await tiles(page)).find(tile => tile[0] === name) || [])[2] ?? null;
// The grid, pushed with the wheel. What the app tells follows what it draws
// by up to a second, so the test goes on when the tile it watches has moved,
// and then come to rest.
async function push(page, by, watched) {
  const before = await topOf(page, watched);
  await page.mouse.wheel(0, by);
  await expect.poll(() => topOf(page, watched), { message: `the grid moves under the wheel, and ${watched} with it`, timeout: 15000 }).not.toBe(before);
  return settledTiles(page);
}
// What each tile on the screen says under its picture, in the same order: its
// name, the weight where one shows, and the line of what is prescribed. A
// grid tells a screen reader of each tile in turn: the picture's box, the
// tick, and then the texts.
const linesOf = page => page.getByRole('list').evaluate(grid => {
  const view = grid.getBoundingClientRect(), found = [];
  let tile = null;
  for (const element of grid.children) {
    const words = element.textContent.trim(), box = element.getBoundingClientRect();
    if (element.getAttribute('role') === 'button' && element.hasAttribute('aria-label')) {
      tile = { on: box.bottom > view.top && box.top < view.bottom, left: Math.round(box.left), top: Math.round(box.top), texts: [], bottom: 0 };
      found.push(tile);
    } else if (!words || element.getAttribute('role') === 'heading') {
      tile = null;                                    // the next tile's picture, or the head of a sub-group
    } else if (tile) {
      tile.texts.push(words);
      tile.bottom = Math.max(tile.bottom, box.bottom);
    }
  }
  return found.filter(tile => tile.on).sort((a, b) => a.top - b.top || a.left - b.left)
    .map(tile => ({ says: tile.texts.length === 3 ? tile.texts : [tile.texts[0], null, ...tile.texts.slice(1)], bottom: tile.bottom }));
});
// What the classic app writes on each of its tiles, by the exercise's name:
// the weight where one shows, and the line of what is prescribed. Its page of
// all exercises holds every tile.
const classicTiles = page => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.gcard')].map(card => {
  const weight = card.querySelector('.g-meta .kg');
  return [card.querySelector('.g-name').textContent, [weight ? weight.textContent : null, card.querySelector('.g-meta > span:not(.kg)').textContent]];
})));
// Where a filter stands, from the window's left edge. A bar can be pushed sideways.
const leftOf = async (page, name) => Math.round((await tab(page, name).boundingBox()).x);
// The same place twice in a row: a bar that was pushed runs on for a moment as well.
async function restingLeftOf(page, name) {
  let last = null;
  for (let i = 0; i < 100; i++) {
    const now = await leftOf(page, name);
    if (now === last) return now;
    last = now;
    await sleep(150);
  }
  throw new Error('the bar never came to rest');
}

// The picture a screen shows, as rows of pixels. Playwright hands over a PNG:
// a header that says how wide and how high, the pixels deflated, each row
// behind the number of the filter it was written with.
function pixelsOf(png) {
  let at = 8, width = 0, height = 0, channels = 0;
  const parts = [];
  while (at < png.length) {
    const length = png.readUInt32BE(at), kind = png.toString('latin1', at + 4, at + 8), data = png.subarray(at + 8, at + 8 + length);
    if (kind === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      if (data[8] !== 8 || ![2, 6].includes(data[9]) || data[12] !== 0) throw new Error('a PNG of a kind this test does not read');
      channels = data[9] === 6 ? 4 : 3;
    }
    if (kind === 'IDAT') parts.push(data);
    at += 12 + length;
  }
  const raw = zlib.inflateSync(Buffer.concat(parts)), stride = width * channels, out = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const left = i >= channels ? out[y * stride + i - channels] : 0, up = y ? out[(y - 1) * stride + i] : 0, upLeft = y && i >= channels ? out[(y - 1) * stride + i - channels] : 0;
      const p = left + up - upLeft, pa = Math.abs(p - left), pb = Math.abs(p - up), pc = Math.abs(p - upLeft);
      const guess = [0, left, up, (left + up) >> 1, pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft][filter];
      out[y * stride + i] = (line[i] + guess) & 255;
    }
  }
  return { width, height, at: (x, y) => [...out.subarray(y * stride + x * channels, y * stride + x * channels + 3)] };
}
// A part of the page as it is drawn, one pixel of the picture to one of the page's own.
const drawn = async (page, clip) => pixelsOf(await page.screenshot({ clip, scale: 'css' }));
const LIGHT = [246, 246, 241], DARK = [27, 28, 22];                // the app's two backgrounds (css/style.css of the classic app)
const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 3);
const isNear = colour => ({ asymmetricMatch: other => Array.isArray(other) && near(other, colour), toString: () => 'about ' + colour.join(' ') });

// The classic app, with two exercises ticked today: the first tile and the third.
async function classicWithTwoTicks(page, server) {
  await page.goto(server.classic + '?classic=1');
  await page.waitForSelector('nav.tabbar');
  await page.locator('.qlog').nth(0).click();
  await page.locator('.qlog').nth(2).click();
  return page.evaluate(() => [...document.querySelectorAll('.gcard')].filter(card => card.querySelector('.qlog.logged')).map(card => card.querySelector('.g-name').textContent));
}
// Where the figure of a thumbnail stands in a box of the given size when it
// is shown whole, as large as fits and in the middle: the edges of what the
// file itself holds that is not transparent. What lies under the tick, in the
// box's corner, is left out, as it is where the screen is read.
const figureIn = (page, file, box) => page.evaluate(async ({ file, box }) => {
  const image = new Image();
  image.src = globalThis.__exv2.thumbBase + file;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0);
  const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
  const scale = Math.min(box.width / canvas.width, box.height / canvas.height);
  const dx = (box.width - canvas.width * scale) / 2, dy = (box.height - canvas.height * scale) / 2;
  const edges = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      if (data[(y * canvas.width + x) * 4 + 3] < 128) continue;
      const sx = dx + x * scale, sy = dy + y * scale;
      if (sx > box.tickLeft && sy < box.tickBottom) continue;
      edges.left = Math.min(edges.left, sx); edges.right = Math.max(edges.right, sx);
      edges.top = Math.min(edges.top, sy); edges.bottom = Math.max(edges.bottom, sy);
    }
  }
  return { side: canvas.width, edges };
}, { file, box });
// The page goes out of view and comes back, as when a phone is locked and
// woken or the app is left for another. A test browser's page is always in
// view, so the page is told otherwise for a moment.
const awayAndBack = page => page.evaluate(() => {
  let state = 'hidden';
  Object.defineProperty(document, 'visibilityState', { get: () => state, configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
  state = 'visible';
  document.dispatchEvent(new Event('visibilitychange'));
  delete document.visibilityState;
});
// Two readings that have to agree, each of which may be taken a moment before
// its page has drawn its next frame: asked until they do. `read` answers
// with whether they agree and with what it found, which a failure then shows.
const agree = (read, message) => expect.poll(async () => {
  const [ok, found] = await read();
  return ok ? 'they agree' : found;
}, { message, timeout: 15000 }).toBe('they agree');
// Everything the classic app keeps, to the character.
const classicData = page => page.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([key]) => key.startsWith('exercises.')).sort()));
const lengthOf = (page, key) => page.evaluate(key => JSON.parse(localStorage.getItem(key) || '[]').length, key);

test('the real app installs, shows what the classic app holds, filters, ticks, changes its theme, measures its scrolling, and starts again with no network', async ({ context, page, server, seen, tmp }, info) => {
  test.setTimeout(300_000);
  const real = realBuild(tmp);
  await server.serve(real);
  const shot = async name => info.attach(name, { body: await page.screenshot(), contentType: 'image/png' });

  const [first, third] = await classicWithTwoTicks(page, server);
  const firstId = await page.locator('.gcard').first().getAttribute('data-ex');
  const classicSays = await classicTiles(page);
  expect(Object.keys(classicSays).length, 'every tile of the classic app, each under a name of its own').toBe(await page.locator('.gcard').count());
  // What the app's tiles on the screen say, and what the classic app's tiles of the same exercises say.
  const told = async () => (await linesOf(page)).map(tile => tile.says);
  const classicOf = shown => shown.map(([name]) => [name, ...classicSays[name]]);
  // How far above the bottom edge the words of the classic app's message end: the message's own place, and the room around its words.
  const classicMessage = await page.evaluate(() => {
    const style = getComputedStyle(document.getElementById('toast'));
    return parseFloat(style.bottom) + parseFloat(style.paddingBottom);
  });
  let classic = await classicData(page);
  const sets = await lengthOf(page, 'exercises.log');
  expect(sets, 'the classic app logged the sets of two exercises').toBeGreaterThan(1);

  // ————— first install —————
  await page.goto(server.v2);
  await started(page);
  let s = await shellOf(page);
  expect(s.failed, 'the app starts').toBeNull();
  expect.soft(s.install, 'the first install stored every start file').toMatchObject({ first: true, files: Object.keys(real.release.files).length, whole: 2 });
  expect.soft(s.controlled, 'and v2\'s worker answers').toBe(true);
  await until(page, () => !!globalThis.__exv2.values['app.density']);
  s = await shellOf(page);
  expect.soft(s.values['app.fontMs'] >= 0 && !s.values['app.fontError'], 'the bundled font loaded').toBe(true);
  expect.soft(s.values['app.density'], 'Compose draws at the screen\'s pixel density').toEqual({ compose: 2, devicePixelRatio: 2 });
  expect.soft(Object.keys((real.release.thumbs || {}).files || {}).length, 'the build lists a thumbnail for every figure').toBe(Object.keys(real.release.figures.files).length);

  // ————— the screen, as a screen reader is told —————
  await expect(tab(page, 'All'), 'the first bar: every exercise').toHaveAttribute('aria-selected', 'true');
  for (const name of ['Gym', 'Stretching', 'Calisthenics']) await expect.soft(tab(page, name)).toHaveAttribute('aria-selected', 'false');
  await expect.soft(tab(page, 'Exercises'), 'the tab bar: this screen').toHaveAttribute('aria-selected', 'true');
  for (const name of ['Routine', 'History']) await expect.soft(tab(page, name)).toHaveAttribute('aria-selected', 'false');
  await expect.soft(button(page, 'Toggle theme')).toHaveCount(1);
  let shown = await settledTiles(page);
  expect.soft(columns(shown), 'a phone has two tiles to a row').toBe(2);
  expect.soft(shown[0][0], 'in the classic app\'s order').toBe(first);
  expect.soft(await told(), 'each tile says under its name what the classic app\'s tile says').toEqual(classicOf(shown));

  // ————— what the classic app holds is here, and stays its own —————
  // The app's data is a copy of its own, brought up to the classic app's
  // before the first frame. Nothing goes the other way.
  await expect(button(page, 'Undo today’s set of ' + first), 'the classic app\'s two ticks are on').toHaveCount(1);
  await expect(button(page, 'Undo today’s set of ' + third)).toHaveCount(1);
  expect.soft(s.values.data, 'the app says when it took the classic app\'s data in, and that nothing stood in the way').toMatchObject({ followedAt: expect.any(Number), trouble: null, failedWrites: 0 });
  expect.soft(await lengthOf(page, 'exv2.data.log'), 'set for set').toBe(sets);
  const second = shown[1][0];
  await expect(button(page, 'Quick-log ' + second), 'and the tile between them is not ticked').toHaveCount(1);
  expect.soft(await quiet(page), 'with the grid on the screen and nothing running, a waiting build may start').toBe(true);

  // ————— what is drawn —————
  // The first tile's picture lies left of its tick and under the tick's top
  // edge, 1.2 times as wide as high. A thumbnail has a transparent
  // background: its corners are the page's own colour, and the figure is not.
  const picture = async () => {
    const tick = await ticks(page).first().boundingBox();
    expect.soft([tick.width, tick.height], 'the round mark is 26 across, and what takes the tap is 44, as in the classic app').toEqual([44, 44]);
    const width = Math.round(tick.x + tick.width - 1 - 18), height = Math.round(width / 1.2);
    return { clip: { x: 18, y: Math.round(tick.y + 1), width, height }, tick };
  };
  const inked = async background => {
    const { clip, tick } = await picture();
    const image = await drawn(page, clip);
    const tickLeft = tick.x - clip.x - 4, tickBottom = tick.height + 4;       // the tick itself is not the figure
    const edges = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
    let other = 0, all = 0;
    for (let y = 0; y < image.height; y++) {
      for (let x = 0; x < image.width; x++) {
        if (x > tickLeft && y < tickBottom) continue;
        const figure = !near(image.at(x, y), background);
        if (figure) {
          edges.left = Math.min(edges.left, x); edges.right = Math.max(edges.right, x);
          edges.top = Math.min(edges.top, y); edges.bottom = Math.max(edges.bottom, y);
        }
        if (x % 4 !== 2 || y % 4 !== 2 || x < 2 || y < 2 || x >= image.width - 2 || y >= image.height - 2) continue;
        all++;
        if (figure) other++;
      }
    }
    return {
      share: Math.round((100 * other) / all), edges, box: { width: clip.width, height: clip.height, tickLeft, tickBottom },
      corners: [image.at(2, 2), image.at(2, image.height - 3), image.at(image.width - 3, image.height - 3)],
    };
  };
  await expect.poll(async () => (await inked(LIGHT)).share, { message: 'the first tile shows its figure', timeout: 20000 }).toBeGreaterThan(8);
  const light = await inked(LIGHT);
  expect.soft(light.share, 'which leaves most of its box to the page').toBeLessThan(70);
  expect.soft(light.corners, 'on a transparent background').toEqual([isNear(LIGHT), isNear(LIGHT), isNear(LIGHT)]);
  // "Figures are never cropped" (the roadmap's list of what must survive). The
  // figure stands where its file puts it when the whole picture is shown as
  // large as fits: cropped to fill the box, it would be a fifth larger.
  const whole = await figureIn(page, firstId + '.webp', light.box);
  expect.soft(whole.side, 'the small copy of the figure is 320 pixels square').toBe(320);
  for (const edge of ['left', 'top', 'right', 'bottom']) {
    expect.soft(Math.abs(light.edges[edge] - whole.edges[edge]), `the figure is shown whole: its ${edge} edge is at ${light.edges[edge]}, and the file puts it at ${whole.edges[edge].toFixed(1)}`).toBeLessThanOrEqual(3);
  }
  await shot('1-started');

  // ————— a category, its sub-groups, and the place each view was left at —————
  // A tap anywhere from the top of the bar to its bottom counts for the word
  // above or under it, so that a thumb need not aim. The bar is as high as
  // the theme's button beside the words. This tap lands at its foot.
  const sun = await button(page, 'Toggle theme').boundingBox(), gym = await tab(page, 'Gym').boundingBox();
  await page.mouse.click(gym.x + gym.width / 2, sun.y + sun.height - 2);
  await expect(tab(page, 'Gym'), 'a tap at the foot of the bar, under a word, chooses that word').toHaveAttribute('aria-selected', 'true');
  await expect(tab(page, 'All'), 'one of the first bar at a time').toHaveAttribute('aria-selected', 'false');
  await expect(tab(page, 'All groups'), 'the second bar shows, on all of the category\'s sub-groups').toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: 'Série A', exact: true }), 'each sub-group under its name, told as it is written').toHaveCount(1);
  const top = await settledTiles(page);
  expect(classicOf(top).every(tile => tile[1]), 'the classic app shows a weight on each of these').toBe(true);
  expect.soft(await told(), 'a gym exercise shows its weight before its line, as the classic app\'s tile does').toEqual(classicOf(top));
  await page.mouse.move(195, 520);
  await page.mouse.wheel(0, 900);
  await expect.poll(async () => (await tiles(page))[0][0], { message: 'the grid scrolls' }).not.toBe(top[0][0]);
  const left = await settledTiles(page);
  // The second bar is wider than a phone, and is pushed sideways. It stays
  // where it was pushed to when one of its filters is tapped, and each
  // category has a bar of its own, as in the classic app.
  const barStart = await leftOf(page, 'All groups');
  const offScreen = await leftOf(page, 'Série H');
  expect(offScreen, 'on a phone the last sub-group is off the screen at first').toBeGreaterThan(390);
  const bar = await tab(page, 'Série A').boundingBox();
  const overTheBar = () => page.mouse.move(bar.x + bar.width / 2, bar.y + bar.height / 2);
  await overTheBar();
  await page.mouse.wheel(4000, 0);
  await expect.poll(() => leftOf(page, 'Série H'), { message: 'the second bar is pushed sideways' }).toBeLessThan(offScreen);
  const pushed = await restingLeftOf(page, 'Série H');
  expect(pushed + (await tab(page, 'Série H').boundingBox()).width, 'to its end, where the last sub-group is on the screen').toBeLessThanOrEqual(390);
  await tap(page, tab(page, 'Série H'));
  await expect(tab(page, 'Série H')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading'), 'one sub-group alone has no heading').toHaveCount(0);
  const groupH = await settledTiles(page);
  expect.soft(groupH[0][2] > shown[0][2] && groupH[0][2] < top[0][2], 'and starts at its top: under the two bars, with no heading between').toBe(true);
  // The chosen filter is written bolder, so the words move by a pixel or two. Back at its start the bar would be 160 away.
  const keptAt = await restingLeftOf(page, 'Série H');
  expect.soft(Math.abs(keptAt - pushed), `the bar stays where it was pushed to (${pushed}, then ${keptAt})`).toBeLessThanOrEqual(8);
  await tap(page, tab(page, 'Stretching'));
  await expect(tab(page, 'Stretching')).toHaveAttribute('aria-selected', 'true');
  expect.soft(await restingLeftOf(page, 'All groups'), 'another category has a second bar of its own, which stands at its start').toBe(barStart);
  const stretching = await settledTiles(page);
  expect.soft(await told(), 'an exercise that is timed says what the classic app\'s tile says').toEqual(classicOf(stretching));
  // The app writes with the font it brings along, which has no arrows that
  // go both ways and no stopwatch. One name in the catalog holds the first
  // and the line under every timed exercise the second. The app draws them
  // (`Words` in app/), and a screen reader is told both as they are written.
  const arrows = 'Lunge ⇄ Half-split Flow';
  await page.mouse.move(195, 520);
  for (let turn = 0; turn < 40 && !(await said(page, arrows).count()); turn++) {
    await page.mouse.wheel(0, 600);
    await settledTiles(page);
  }
  await expect(said(page, arrows), 'the name with the arrows is on its tile as it is written').toHaveCount(1);
  await expect(button(page, 'Quick-log ' + arrows), 'and in what its tick is called').toHaveCount(1);
  await expect(said(page, '⏱ 1:00 · per side').first(), 'and so is the line of an exercise that is timed').toBeAttached();
  await shot('1-arrows');
  await tap(page, tab(page, 'Gym'));
  await expect(tab(page, 'Série H'), 'a category comes back on the sub-group it was left on').toHaveAttribute('aria-selected', 'true');
  expect.soft(await settledTiles(page), 'and that sub-group where it stood').toEqual(groupH);
  expect.soft(await restingLeftOf(page, 'Série H'), 'under its second bar as that was left').toBe(keptAt);
  await overTheBar();
  await page.mouse.wheel(-4000, 0);
  await expect.poll(() => leftOf(page, 'All groups'), { message: 'the bar is pushed back to its start' }).toBe(barStart);
  await tap(page, tab(page, 'All groups'));
  await expect(tab(page, 'All groups')).toHaveAttribute('aria-selected', 'true');
  expect.soft(await settledTiles(page), 'and all sub-groups where they were scrolled to').toEqual(left);
  await tap(page, tab(page, 'Routine'));
  await expect(tab(page, 'Routine')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: 'Routine', exact: true }), 'a screen that is not built yet says so').toHaveCount(1);
  await expect(said(page, 'Not in the preview yet. It is in the classic app.')).toHaveCount(1);
  await expect(ticks(page), 'and the grid is not there meanwhile').toHaveCount(0);
  await tap(page, tab(page, 'Exercises'));
  await expect(tab(page, 'Gym'), 'back on the Exercises screen, on the category it was left on').toHaveAttribute('aria-selected', 'true');
  expect.soft(await settledTiles(page), 'and at the same place').toEqual(left);
  await tap(page, tab(page, 'All'));
  await expect(tab(page, 'All')).toHaveAttribute('aria-selected', 'true');
  expect.soft(await settledTiles(page), 'as is the view the test began on').toEqual(shown);

  // ————— a tick —————
  await tap(page, button(page, 'Quick-log ' + second));
  await expect(said(page, `Logged · ${second} ✓`), 'the message says what was done').toHaveCount(1);
  await expect.soft(said(page, `Logged · ${second} ✓`), 'where a screen reader hears it').toHaveAttribute('aria-live', 'polite');
  // The message floats above the tab bar, where the classic app's does. It slides up by 8 as it appears.
  await agree(async () => {
    const box = await said(page, `Logged · ${second} ✓`).boundingBox(), under = box ? page.viewportSize().height - box.y - box.height : null;
    return [under !== null && Math.abs(under - classicMessage) <= 9, `${under}, and in the classic app ${classicMessage}`];
  }, 'the words of the message end as far above the bottom edge as the classic app\'s');
  await expect(button(page, 'Undo today’s set of ' + second), 'and the tick is on').toHaveCount(1);
  let logged = await lengthOf(page, 'exv2.data.log');
  expect.soft(logged, 'the sets are in the app\'s own data').toBeGreaterThan(sets);
  expect.soft(await classicData(page), 'and the classic app\'s data is as it was, to the character').toBe(classic);
  await until(page, () => typeof globalThis.__exv2.persisted === 'boolean');   // the first set asks the browser to keep this site's storage
  await shot('2-ticked');
  await expect(said(page, `Logged · ${second} ✓`), 'the message goes by itself').toHaveCount(0, { timeout: 10000 });
  // A tap on a tick that is on takes today's sets back off.
  await tap(page, button(page, 'Undo today’s set of ' + second));
  await expect(said(page, `Removed · ${second}`)).toHaveCount(1);
  await expect(button(page, 'Quick-log ' + second)).toHaveCount(1);
  expect.soft(await lengthOf(page, 'exv2.data.log'), 'the sets are gone again').toBe(sets);
  await tap(page, button(page, 'Quick-log ' + second));
  await expect(button(page, 'Undo today’s set of ' + second), 'ticked once more, for the start after this one').toHaveCount(1);

  // ————— back into view —————
  // The classic app logs a set while this page is out of view: in another tab
  // here, in the same installed app on a phone. When the page comes back, the
  // app takes the classic app's data in again, and keeps what it logged itself.
  const other = await context.newPage();
  await other.goto(server.classic + '?classic=1');
  await other.waitForSelector('nav.tabbar');
  const fourth = await other.locator('.gcard .g-name').nth(3).textContent();
  await other.locator('.qlog').nth(3).click();
  await expect(other.locator('.qlog').nth(3)).toHaveClass(/logged/);
  classic = await classicData(other);
  await other.close();
  await expect(button(page, 'Quick-log ' + fourth), 'the app has not looked yet').toHaveCount(1);
  await awayAndBack(page);
  await expect(button(page, 'Undo today’s set of ' + fourth), 'back in view, the set that the classic app logged meanwhile is ticked').toHaveCount(1);
  await expect(button(page, 'Undo today’s set of ' + second), 'and the app\'s own tick stays').toHaveCount(1);
  expect.soft(await lengthOf(page, 'exv2.data.log'), 'its sets beside the app\'s own').toBeGreaterThan(logged);
  logged = await lengthOf(page, 'exv2.data.log');
  expect.soft(await classicData(page), 'and the classic app\'s data is what the classic app made of it').toBe(classic);

  // ————— the theme —————
  // Light, dark and the device's own, in turn. The shell's bar above the app
  // wears what the app wears.
  const worn = () => page.evaluate(() => ({
    bar: getComputedStyle(document.getElementById('bar')).backgroundColor, kept: localStorage.getItem('exv2.look'),
    stored: (JSON.parse(localStorage.getItem('exv2.data.settings') || '{}')).theme || null,
  }));
  const background = async () => (await drawn(page, { x: 2, y: 400, width: 1, height: 1 })).at(0, 0);
  expect.soft(await background(), 'nothing chosen, on a light device: light').toEqual(isNear(LIGHT));
  expect.soft(await worn()).toEqual({ bar: 'rgb(246, 246, 241)', kept: null, stored: null });
  // Nothing chosen means as the device says, and a device changes its mind in the evening, with the app open.
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(background, { message: 'nothing chosen, and the device goes dark: dark' }).toEqual(isNear(DARK));
  expect.soft(await worn(), 'the shell\'s bar goes with it, and nothing is stored').toEqual({ bar: 'rgb(27, 28, 22)', kept: null, stored: null });
  await page.emulateMedia({ colorScheme: 'light' });
  await expect.poll(background, { message: 'and light again with the device' }).toEqual(isNear(LIGHT));
  for (let i = 0; i < 3 && (await worn()).stored !== 'dark'; i++) {
    await tap(page, button(page, 'Toggle theme'));
    await expect(page.getByText(/^Theme: /), 'each tap says which theme it is now').toHaveCount(1);
    await until(page, () => !!localStorage.getItem('exv2.data.settings'));
    await sleep(100);
    const now = (await worn()).stored;
    await expect(said(page, 'Theme: ' + now)).toHaveCount(1);
    if (now !== 'dark') await expect(said(page, 'Theme: ' + now)).toHaveCount(0, { timeout: 10000 });
  }
  await expect.poll(worn, { message: 'dark: stored in the app\'s own settings, and worn by the shell\'s bar' }).toEqual({ bar: 'rgb(27, 28, 22)', kept: 'dark', stored: 'dark' });
  await expect.poll(background, { message: 'and drawn' }).toEqual(isNear(DARK));
  const dark = await inked(DARK);
  expect.soft(dark.share > 8 && dark.share < 70, 'the figure stands on the dark page as it stood on the light one: ' + dark.share + '%').toBe(true);
  expect.soft(dark.corners, 'with nothing of a light background around it').toEqual([isNear(DARK), isNear(DARK), isNear(DARK)]);
  expect.soft(await classicData(page), 'the classic app\'s theme is its own, and as it was').toBe(classic);
  await shot('3-dark');

  // ————— the Diagnostics screen, and the scroll test it starts —————
  // The test is started from somewhere else: another category, and another
  // screen. It is a test of the grid of every exercise, and goes there by itself.
  await tap(page, tab(page, 'Calisthenics'));
  await expect(tab(page, 'Calisthenics')).toHaveAttribute('aria-selected', 'true');
  await tap(page, tab(page, 'History'));
  await expect(tab(page, 'History')).toHaveAttribute('aria-selected', 'true');
  await openPanel(page);
  await until(page, () => /Files of v2/.test(document.getElementById('panel').textContent));
  await expect(page.locator('#panel'), 'the screen wears the app\'s theme').toHaveCSS('background-color', 'rgb(27, 28, 22)');
  let panel = await panelText(page);
  expect.soft(panel, 'the app\'s own copy of the data is counted, and when it last took the classic app\'s in').toMatch(/v2's own copy of it\s*[\d.]+ kB · the classic app's data last taken in /);
  expect.soft(panel, 'the pictures the app holds').toMatch(/Pictures\s*\d+ decoded in \d+ ms · \d+ in memory, [\d.]+ MB/);
  await page.locator('#panel').getByRole('button', { name: 'Scroll test', exact: true }).click();
  await until(page, () => globalThis.__exv2.values.doing === 'scroll test');
  expect.soft(await page.evaluate(() => document.getElementById('panel').hidden), 'the screen steps aside for the app').toBe(true);
  expect.soft(await quiet(page), 'a test that is running is not to be interrupted').toBe(false);
  await expect(tab(page, 'Exercises'), 'the test shows the Exercises screen').toHaveAttribute('aria-selected', 'true');
  await tap(page, tab(page, 'Routine'));
  await sleep(300);
  expect.soft(await tab(page, 'Exercises').getAttribute('aria-selected'), 'and takes no tap meanwhile').toBe('true');
  await until(page, () => !document.getElementById('panel').hidden, null, 120000);
  const sc = (await shellOf(page)).values.scroll;
  expect.soft(sc.frames > 50 && sc.p50 > 0 && sc.columns === 2, 'the scroll test runs to the end of the grid and back: ' + JSON.stringify(sc)).toBe(true);
  expect.soft(await quiet(page), 'after it nothing is running').toBe(true);
  panel = await panelText(page);
  expect.soft(panel, 'the gate reads the app\'s scroll test').toMatch(/% of \d+ frames · 95 in 100 took/);
  expect.soft(panel, 'the page counted the frames of the scroll test itself').toMatch(/Counted by the page: \d+ frames/);
  expect.soft(panel, 'and names the compiled code it keeps').toMatch(/Compiled code kept for the next start\s*app\.wasm, skiko\.wasm/);
  const held = (await shellOf(page)).values.figures;
  expect.soft(held.decoded >= Object.keys(real.release.figures.files).length && held.failed === 0, 'every exercise got its picture on the way: ' + JSON.stringify(held)).toBe(true);
  expect.soft(held.held, 'and no more than a few screens of them are kept in memory').toBeLessThanOrEqual(60);
  expect.soft(held.decodedBytes, 'at 320 pixels square').toBe(held.held * 320 * 320 * 4);
  await shot('4-diagnostics');
  await closePanel(page);
  await expect(tab(page, 'All'), 'the test left the app on every exercise').toHaveAttribute('aria-selected', 'true');

  // ————— start again, from the device, with no network —————
  await until(page, () => !!globalThis.__exv2.figuresStored);
  await server.ctl('/__dead?on=1');
  const again = await context.newPage();
  await again.goto(server.v2);
  await started(again);
  const o = await shellOf(again);
  expect.soft(o, 'with no network it starts from the device').toMatchObject({ failed: null, install: null, controlled: true });
  expect.soft(await again.evaluate(() => document.documentElement.getAttribute('data-theme')), 'in the theme that was chosen').toBe('dark');
  for (const name of [first, second, third, fourth]) await expect.soft(button(again, 'Undo today’s set of ' + name), 'with the tick of ' + name).toHaveCount(1);
  expect.soft(await lengthOf(again, 'exv2.data.log'), 'what was logged in v2 is still there beside the classic app\'s sets').toBe(logged);
  // A report is copied at the end of a round on a device: after the app was
  // closed and opened again, in airplane mode. This visit has measured nothing
  // and cannot reach the host, and still shows what the first one found.
  await again.click('#openPanel');
  await until(again, () => /No network now/.test(document.getElementById('panel').textContent), null, 20000).catch(() => {});
  const later = await again.evaluate(() => document.getElementById('panel').innerText);
  expect.soft(later, 'a later visit still shows the scroll test').toMatch(/Scrolling\s*[\d.]+% of \d+ frames within 16\.7 ms/);
  expect.soft(later, 'and what the host answered while there was a network').toMatch(/No network now\s*asked [^\n]+\n[\s\S]*app\.wasm/);
  await server.ctl('/__dead?on=0');

  s = await shellOf(page);
  expect.soft(await classicData(page), 'through all of it the classic app\'s data stayed as it was').toBe(classic);
  expect.soft(s.errors.concat(o.errors), 'no errors in the shell, and the content security policy stopped nothing').toEqual([]);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
  expect.soft(seen.foreign, 'no request left the origin').toEqual([]);
});

test('the grid has two tiles to a row on a phone, four on a tablet and five in a wide window, and its tab bar keeps clear of a phone\'s home bar', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(240_000);
  const real = realBuild(tmp);
  await server.serve(real);
  await page.goto(server.v2);
  await started(page);
  // The classic app in a second tab, at the same size. Its page is the model
  // for where things stand. Only what no font decides is compared: the test
  // machine writes the classic app in another font than a phone does.
  const beside = await context.newPage();
  await beside.goto(server.classic + '?classic=1');
  await beside.waitForSelector('nav.tabbar');
  const classicStands = () => beside.evaluate(() => {
    const ticks = [...document.querySelectorAll('.qlog')].map(tick => tick.getBoundingClientRect()), button = document.querySelector('nav.tabbar button').getBoundingClientRect();
    return { lefts: ticks.filter(tick => tick.top === ticks[0].top).map(tick => tick.left), top: ticks[0].top, tabsUnder: innerHeight - button.bottom, tabsHigh: button.height };
  });
  // The shell's bar stands above the app, so the app's page begins under it.
  const appTop = await page.evaluate(() => document.getElementById('app').getBoundingClientRect().top);
  const tabs = async () => {
    const box = await tab(page, 'Exercises').boundingBox(), last = await tab(page, 'History').boundingBox();
    return { left: box.x, right: last.x + last.width, top: box.y, under: page.viewportSize().height - box.y - box.height, high: box.height };
  };
  const about = (a, b, by = 1) => Math.abs(a - b) <= by;
  for (const [width, height, want] of [[390, 844, 2], [767, 900, 2], [768, 1024, 4], [1199, 900, 4], [1200, 900, 5], [1600, 1000, 5], [390, 844, 2]]) {
    await page.setViewportSize({ width, height });
    await beside.setViewportSize({ width, height });
    // The page is 1180 wide at most and stands in the middle of a wider window.
    // Its margins, the room between two tiles and the tick's place in its tile are all in this.
    await agree(async () => {
      const model = await classicStands(), now = await tiles(page), row = now.filter(tile => tile[2] === now[0][2]).map(tile => tile[1]);
      const same = model.lefts.length === want && row.length === want && row.every((left, i) => about(left, model.lefts[i]));
      return [same, `${row.join(' ')}, and in the classic app ${model.lefts.map(left => left.toFixed(1)).join(' ')}`];
    }, `${width} wide: ${want} tiles to a row, and each tick of the first row where the classic app's stands`);
    await agree(async () => {
      const model = await classicStands(), top = (await tiles(page))[0][2] - appTop;
      return [about(top, model.top), `${top}, and in the classic app ${model.top}`];
    }, `${width} wide: the first row begins as far under the bars as in the classic app`);
    await agree(async () => {
      const model = await classicStands(), bar = await tabs();
      return [about(bar.under, model.tabsUnder) && about(bar.high, model.tabsHigh), `${bar.high} high and ${bar.under} above the edge, and in the classic app ${model.tabsHigh.toFixed(1)} and ${model.tabsUnder.toFixed(1)}`];
    }, `${width} wide: the tab bar's buttons are as high as the classic app's, and as far above the edge`);
    const bar = await tabs();
    expect.soft(about(bar.left + bar.right, width, 2), `${width} wide: the tab bar stands in the middle`).toBe(true);
  }

  // ————— a category with sub-groups —————
  // Under the second bar and the head of the first sub-group, the first row
  // begins where the classic app's begins.
  await tap(page, tab(page, 'Gym'));
  await expect(tab(page, 'All groups')).toHaveAttribute('aria-selected', 'true');
  await beside.locator('.chip[data-cat="gym"]').click();
  await expect(beside.locator('.group-head').first(), 'the classic app shows the gym exercises under the heads of their sub-groups').toBeVisible();
  await agree(async () => {
    const model = await classicStands(), top = ((await tiles(page))[0] || [])[2] - appTop;
    return [about(top, model.top), `${top}, and in the classic app ${model.top}`];
  }, 'among the gym exercises the first row begins as far under the two bars and the head of its sub-group as in the classic app');
  await tap(page, tab(page, 'All'));
  await expect(tab(page, 'All')).toHaveAttribute('aria-selected', 'true');
  await beside.locator('.chip[data-cat="all"]').click();
  await expect(beside.locator('.group-head')).toHaveCount(0);

  // ————— a tap on the bar's rim —————
  // The bar floats over the grid. A tap that lands on it, between its rim
  // and its buttons, is the bar's own: the tick of the tile under it gets
  // none of it. The grid is pushed until a tick lies under the rim.
  const bar = await tabs();
  const rim = bar.top - 3;                                         // six pixels of line and room lie above the buttons
  await page.mouse.move(195, 400);
  let under = null;
  // Some way down first, so that the grid can be pushed either way. A tick
  // takes a tap in a square of 44: the middle of the one that is nearest is
  // brought to the rim, give or take 14.
  for (let turn = 0, shown = await push(page, 400, (await settledTiles(page))[0][0]); turn < 12 && !under; turn++) {
    const nearest = shown.filter(tile => tile[1] < 195).reduce((a, b) => (Math.abs(b[2] + 22 - rim) < Math.abs(a[2] + 22 - rim) ? b : a));
    if (Math.abs(nearest[2] + 22 - rim) <= 14) under = nearest;
    else shown = await push(page, nearest[2] + 22 - rim, nearest[0]);
  }
  expect(under, 'the grid was pushed until a tick lay under the bar\'s rim').not.toBeNull();
  const onTheRim = { x: under[1] + 22, y: rim };
  expect(onTheRim.x > bar.left - 6 && onTheRim.x < bar.right + 6 && onTheRim.y > bar.top - 6, 'that place is on the bar').toBe(true);
  await expect(button(page, 'Quick-log ' + under[0])).toHaveCount(1);
  await page.mouse.click(onTheRim.x, onTheRim.y);
  // Taps are taken in turn: once the next ones have done their work, this one has been dealt with.
  await tap(page, tab(page, 'Routine'));
  await expect(tab(page, 'Routine')).toHaveAttribute('aria-selected', 'true');
  await tap(page, tab(page, 'Exercises'));
  await expect(tab(page, 'Exercises')).toHaveAttribute('aria-selected', 'true');
  await expect(button(page, 'Quick-log ' + under[0]), 'a tap on the bar\'s rim does not reach the tick under it').toHaveCount(1);
  expect.soft(await lengthOf(page, 'exv2.data.log'), 'and nothing was logged').toBe(0);

  // ————— the end of the grid —————
  // Under the last row there is room, so that it can be pushed clear of the
  // tab bar: as much as in the classic app, whose page is pushed to its end too.
  const lastOfAll = await beside.locator('.gcard .g-name').last().textContent();
  const underTheLastRow = async () => {
    await page.mouse.move(195, 400);
    await page.mouse.wheel(0, 100000);
    await expect.poll(() => topOf(page, lastOfAll), { message: 'pushed far enough, the last tile of all comes onto the screen', timeout: 20000 }).not.toBeNull();
    // Where the grid ends: pushed back a little and to its end again, the last tile stands where it stood.
    let end = (await settledTiles(page)).find(tile => tile[0] === lastOfAll)[2];
    for (let turn = 0, now = null; turn < 6 && now !== end; turn++) {
      if (now !== null) end = now;
      await push(page, -200, lastOfAll);
      now = (await push(page, 100000, lastOfAll)).find(tile => tile[0] === lastOfAll)[2];
    }
    return page.viewportSize().height - Math.max(...(await linesOf(page)).map(tile => tile.bottom));
  };
  const underTheClassicLastRow = () => beside.evaluate(() => {
    scrollTo(0, document.documentElement.scrollHeight);
    return innerHeight - Math.max(...[...document.querySelectorAll('.g-meta')].map(line => line.getBoundingClientRect().bottom));
  });
  let room = await underTheLastRow(), classicRoom = await underTheClassicLastRow();
  expect.soft(room, 'the last row ends above the tab bar').toBeGreaterThan(page.viewportSize().height - bar.top + 6);
  expect.soft(about(room, classicRoom, 2), `as far above the bottom edge as in the classic app (${room}, and there ${classicRoom})`).toBe(true);

  // ————— a phone's home bar —————
  // What a phone keeps of the bottom edge for its home bar. The page reaches
  // under it, so the tab bar moves up by itself: 14 above the edge without
  // one, and with one of 34 pixels 16 above the edge, as in the classic app.
  // The app asks again when the window changes, as it does when a phone is turned.
  expect.soft(bar.under, 'no home bar: the tab bar\'s buttons end 20 above the edge').toBe(20);
  for (const tabOfTheBrowser of [page, beside]) {
    const cdp = await context.newCDPSession(tabOfTheBrowser);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { bottom: 34, bottomMax: 34 } });
    await tabOfTheBrowser.setViewportSize({ width: 390, height: 843 });
  }
  // The classic app measures the home bar once, when its page starts.
  await beside.reload();
  await beside.waitForSelector('nav.tabbar');
  await expect.poll(async () => (await tabs()).under, { message: 'a home bar of 34: the buttons end 22 above the edge' }).toBe(22);
  await expect.poll(async () => (await classicStands()).tabsUnder, { message: 'as the classic app\'s do' }).toBeCloseTo(22, 0);
  room = await underTheLastRow();
  classicRoom = await underTheClassicLastRow();
  expect.soft(room, 'with a home bar the room under the last row is larger by the home bar').toBeGreaterThan(150);
  expect.soft(about(room, classicRoom, 2), `and still what the classic app leaves (${room}, and there ${classicRoom})`).toBe(true);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('asked to, and after a question, the app puts the classic app\'s data in place of its own and starts anew', async ({ page, server, seen, tmp }) => {
  test.setTimeout(180_000);
  const real = realBuild(tmp);
  await server.serve(real);
  const [first, third] = await classicWithTwoTicks(page, server);
  const classic = await classicData(page);
  const sets = await lengthOf(page, 'exercises.log');
  await page.goto(server.v2);
  await started(page);
  const second = (await settledTiles(page))[1][0];
  await tap(page, button(page, 'Quick-log ' + second));
  await expect(button(page, 'Undo today’s set of ' + second)).toHaveCount(1);
  expect(await lengthOf(page, 'exv2.data.log'), 'a set that is in v2 alone').toBeGreaterThan(sets);
  await expect(said(page, `Logged · ${second} ✓`)).toHaveCount(0, { timeout: 10000 });

  await openPanel(page);
  const replace = page.locator('#panel').getByRole('button', { name: 'Replace v2\'s data with the classic app\'s', exact: true });
  await replace.click();
  await expect(page.locator('#asking'), 'the question says what will be gone').toContainText('Everything that was logged or changed in v2 alone is removed.');
  await page.locator('#panel').getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(await lengthOf(page, 'exv2.data.log'), 'Cancel leaves it all').toBeGreaterThan(sets);
  await page.evaluate(() => { globalThis.__first = true; });
  await replace.click();
  await page.locator('#panel').getByRole('button', { name: 'Go ahead', exact: true }).click();
  await until(page, () => !globalThis.__first && !!globalThis.__exv2 && !!globalThis.__exv2.marks.ready, null, 60000);
  await started(page);
  await expect(button(page, 'Quick-log ' + second), 'the app has started anew, without the set that was v2\'s alone').toHaveCount(1);
  for (const name of [first, third]) await expect.soft(button(page, 'Undo today’s set of ' + name), 'and with the classic app\'s tick of ' + name).toHaveCount(1);
  expect.soft(await lengthOf(page, 'exv2.data.log'), 'set for set what the classic app holds').toBe(sets);
  expect.soft((await shellOf(page)).values.data, 'taken in without trouble').toMatchObject({ followedAt: expect.any(Number), trouble: null, failedWrites: 0 });
  expect.soft(await classicData(page), 'and the classic app\'s data is as it was').toBe(classic);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
  expect.soft(seen.foreign, 'no request left the origin').toEqual([]);
});

test('a tick is about today: after midnight the grid asks again, when the page comes back into view and when it stays open', async ({ page, server, seen, tmp }) => {
  test.setTimeout(240_000);
  const real = realBuild(tmp);
  await server.serve(real);
  // Only the date that the page reads is set here. Its timers and its frames run as they always do.
  await page.clock.setFixedTime(new Date(2026, 11, 23, 23, 59, 40));
  await page.goto(server.v2);
  await started(page);
  const began = Date.now();
  const name = (await settledTiles(page))[0][0];
  await tap(page, button(page, 'Quick-log ' + name));
  await expect(button(page, 'Undo today’s set of ' + name), 'logged late in the evening').toHaveCount(1);
  const sets = await lengthOf(page, 'exv2.data.log');
  expect(sets).toBeGreaterThan(0);

  // The phone is woken on the next morning, with the app still open.
  await page.clock.setFixedTime(new Date(2026, 11, 24, 7, 0, 0));
  await awayAndBack(page);
  await expect(button(page, 'Quick-log ' + name), 'back in view on the next day: yesterday\'s set is not today\'s').toHaveCount(1);
  // The app also looks at the calendar by itself, every half minute. It had not yet, so coming back is what did it.
  expect(Date.now() - began, 'the test was quick enough to tell the two apart').toBeLessThan(25_000);
  expect.soft(await lengthOf(page, 'exv2.data.log'), 'the set is still in the log, under its own day').toBe(sets);

  // A page that stays in view over midnight, as on a desk.
  await tap(page, button(page, 'Quick-log ' + name));
  await expect(button(page, 'Undo today’s set of ' + name)).toHaveCount(1);
  expect.soft(await lengthOf(page, 'exv2.data.log'), 'a set of the new day beside it').toBeGreaterThan(sets);
  await page.clock.setFixedTime(new Date(2026, 11, 25, 0, 0, 20));
  await expect(button(page, 'Quick-log ' + name), 'left open over midnight: within half a minute the tick is off').toHaveCount(1, { timeout: 60_000 });
  expect.soft((await shellOf(page)).errors, 'no errors in the shell').toEqual([]);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

// Chromium keeps compiled WebAssembly between starts only for a response that
// is the server's own and is served again from the address it came from
// (docs/rewrite/M0.md, "Compiled code"). The shell keeps such a response for
// each of the two modules, in the cache exv2-code. Two things are read here.
//
// What the shell does, which is the same on every machine: at every start both
// files reach the page out of exv2-code.
//
// What V8 then does with that, from its own account:
//   v8.wasm.compiledModule    V8 handed a module's compiled code to the browser to keep
//   v8.wasm.moduleCacheHit    V8 got a module's compiled code back instead of compiling
// V8 hands a module's code over when it has optimised a megabyte of it, or two
// seconds after it last finished optimising one of its functions. When that
// is depends on the machine: on GitHub's, V8 has not once handed over the
// app's own module in a launch of up to forty seconds, and here it does so
// within seconds. So what is asked of V8 is what does not depend on that:
// whatever it handed over comes back at the next start, and at least one
// module does. Which modules came back, and how busy V8 was, is printed.
test('Chromium gets its compiled code back at the next start', async ({ playwright, server, tmp }) => {
  test.setTimeout(300_000);
  const MODULES = ['app', 'skiko'];
  const moduleOf = url => (/\/app\/([a-z]+)\.[0-9a-f]{16}\.wasm$/.exec(url || '') || [])[1];
  const real = realBuild(tmp);
  await server.serve(real);
  // A profile in memory never gets compiled code back, so this one is a folder.
  const profile = fs.mkdtempSync(path.join(tmp, 'profile-'));
  const context = await playwright.chromium.launchPersistentContext(profile, { viewport: { width: 390, height: 844 } });
  const launches = [];
  let whole = 0;
  try {
    // Until two starts in a row got both modules back, and four at most.
    for (let i = 0; i < 4 && whole < 2; i++) {
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      const from = {}, back = {}, kept = {}, handed = [];
      let zero = 0;                                               // the first moment the trace knows of
      await cdp.send('Network.enable');
      cdp.on('Network.responseReceived', e => {
        const name = moduleOf(e.response.url);
        if (name) from[name] = (e.response.serviceWorkerResponseSource || 'no worker') + (e.response.cacheStorageCacheName ? ' ' + e.response.cacheStorageCacheName : '');
      });
      // A trace gives its events up only when it ends. It is read twice: once
      // the app is up, for what came back, and before the page closes, for
      // what was handed over. Nothing is handed over in a launch's first two
      // seconds, so nothing falls between the two.
      const begin = () => cdp.send('Tracing.start', { categories: 'devtools.timeline,disabled-by-default-devtools.timeline,v8.wasm', transferMode: 'ReportEvents' });
      const read = async () => {
        const events = [];
        const collect = d => events.push(...d.value);
        cdp.on('Tracing.dataCollected', collect);
        const ended = new Promise(r => cdp.once('Tracing.tracingComplete', r));
        await cdp.send('Tracing.end');
        await ended;
        cdp.off('Tracing.dataCollected', collect);
        events.sort((a, b) => (a.ts || 0) - (b.ts || 0));
        if (!zero) zero = (events.find(e => e.ts) || {}).ts || 0;
        for (const e of events) {
          const name = moduleOf(e.args && e.args.url);
          if (name && e.name === 'v8.wasm.moduleCacheHit') back[name] = true;
          if (name && e.name === 'v8.wasm.compiledModule') {
            kept[name] = true;
            handed.push({ module: name, atS: Math.round((e.ts - zero) / 1e5) / 10 });
          }
          // What the browser made of the last module handed over, in kB.
          if (e.name === 'v8.wasm.cachedModule' && handed.length) handed[handed.length - 1].kB = Math.round(e.args.producedCacheSize / 1000);
        }
        return events;
      };
      await begin();
      await page.goto(server.v2);
      await started(page);
      const state = await shellOf(page);
      expect(state.failed, 'launch ' + (i + 1) + ' starts').toBeNull();
      await read();
      await begin();
      const all = MODULES.every(m => back[m]);
      whole = all ? whole + 1 : 0;
      if (i === 0) {
        // The scroll test gives V8 a reason to optimise the code it will then offer to keep.
        await page.evaluate(() => globalThis.__exv2.offers['Scroll test']());
        await until(page, () => !!globalThis.__exv2.values.scroll, null, 90000);
      }
      const stay = all ? 1000 : i === 0 ? 8000 : 12000;
      await sleep(stay);
      // How busy V8 and the page were while the launch stayed open: functions
      // optimised, how long before the end the last one was, when each module
      // was handed over, and animation frames the page ran.
      const events = await read();
      const end = events.reduce((latest, e) => Math.max(latest, e.ts || 0), 0);
      const tiered = events.filter(e => e.name === 'wasm.TopTierCompilation');
      await sleep(1500);                                          // what was handed over is on its way to the disk
      launches.push({
        readyMs: state.marks.ready, importMs: state.marks.imported - state.marks.import,
        from, back: Object.keys(back).sort(), stayMs: stay, kept: Object.keys(kept).sort(), handed,
        optimised: tiered.length, quietMs: tiered.length ? Math.round((end - tiered[tiered.length - 1].ts) / 1000) : null,
        frames: events.filter(e => e.name === 'FireAnimationFrame').length,
      });
      await page.close();
    }
  } finally {
    await context.close();
  }
  const said = JSON.stringify(launches);
  test.info().annotations.push({ type: 'launches', description: said });
  console.log('compiled code, launch by launch: ' + said);
  for (const [i, l] of launches.entries()) {
    expect.soft(l.from, `at start ${i + 1} both modules reach the page out of exv2-code, as the server sent them`)
      .toEqual({ app: 'cache-storage exv2-code', skiko: 'cache-storage exv2-code' });
  }
  expect.soft(launches[0].back, 'the first start has nothing to get back').toEqual([]);
  const handed = new Set();
  for (const [i, l] of launches.entries()) {
    if (i) expect.soft(l.back, `start ${i + 1} gets back what V8 handed over before it (${said})`).toEqual(expect.arrayContaining([...handed]));
    for (const m of l.kept) handed.add(m);
  }
  expect.soft(launches[0].kept.length, `V8 hands compiled code over in the first launch (${said})`).toBeGreaterThan(0);
  expect.soft(launches[launches.length - 1].back.length, `and the last start gets some of it back (${said})`).toBeGreaterThan(0);
  if (whole < 2) console.log('compiled code: V8 did not hand over every module on this machine, so not every module came back');
});
