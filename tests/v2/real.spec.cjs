// The real app, in Chromium: the Compose build committed in v2/, with the
// shell as it is now wrapped around it, so that it also runs where Compose
// cannot be compiled.
//
// What it can say: the app starts under the page's content security policy
// and asks nothing of any other site; it takes in what the classic app holds
// and writes nothing there; its grid, its two bars of filters, its ticks, its
// message, its theme and its tab bar do what a tap asks, as a screen reader is
// told and as the pixels show; each view comes back where it was left; a tap
// on a tile opens the player, which stands and counts as the classic app's
// does; the scroll test runs from the Diagnostics screen; a device that holds
// the build that is live takes this one; and Chromium gets its compiled code
// back at the next start. What it cannot say is how fast any of that is on a
// phone: headless Chromium draws in software.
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
// A grid tells of the tiles that it shows, and of no other.
const ticks = page => page.getByRole('button', { name: /^(Quick-log|Undo today’s set of) / });
// The tiles that are on the screen, in reading order: whose it is, and where
// its tick stands. A grid counts a row among what it shows until the room
// under that row has left the screen as well, so what counts here is what
// lies within the grid's own box.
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
// A grid holds more cells than it shows: the row that comes next, and rows
// that have just left. Compose 1.13 tells a screen reader of those as well,
// each where it or another cell last stood, which is anywhere: on a tile that
// shows, or screens away. The app tells of a cell only while the grid shows
// it (docs/rewrite/M3.md, "What a screen reader is told of a grid"). So no
// two things that a grid tells of lie on one another, and none lies further
// outside the grid than a row that is just leaving it.
const toldBesideTheScreen = page => page.getByRole('list').evaluate(grid => {
  const view = grid.getBoundingClientRect(), found = [];
  const told = [...grid.querySelectorAll(':scope > [role]')].map(cell => [(cell.textContent || '').split('\n')[0], cell.getBoundingClientRect()]);
  told.forEach(([name, box], at) => {
    if (box.bottom < view.top - 48 || box.top > view.bottom + 48) found.push(`${name}, far outside the grid`);
    for (const [other, there] of told.slice(at + 1)) {
      if (box.left < there.right - 1 && there.left < box.right - 1 && box.top < there.bottom - 1 && there.top < box.bottom - 1) found.push(`${name} on ${other}`);
    }
  });
  return found;
});
const onlyWhatShowsIsTold = (page, when) => expect.poll(() => toldBesideTheScreen(page), { message: when + ', a screen reader is told of what the grid shows and of nothing else', timeout: 10000 }).toEqual([]);
// What each tile on the screen says under its picture, in the same order: its
// name, the weight where one shows, and the line of what is prescribed. A
// tile is one button, as the classic app's is: a screen reader is told its
// words line by line, and finds the tick as a button inside it.
const linesOf = page => page.getByRole('list').evaluate(grid => {
  const view = grid.getBoundingClientRect(), found = [];
  for (const tile of grid.querySelectorAll(':scope > [role="button"]')) {
    const tick = tile.querySelector('[role="button"][aria-label]');
    if (!tick) throw new Error('a tile without a tick: ' + tile.textContent);
    const at = tick.getBoundingClientRect();
    if (at.bottom <= view.top || at.top >= view.bottom) continue;
    const texts = [...tile.childNodes].filter(node => node.nodeType === Node.TEXT_NODE).map(node => node.nodeValue).join('').split('\n');
    if (texts.length < 2 || texts.length > 3) throw new Error('a tile of ' + texts.length + ' lines: ' + tile.textContent);
    found.push({ left: Math.round(at.left), top: Math.round(at.top), says: texts.length === 3 ? texts : [texts[0], null, texts[1]], bottom: tile.getBoundingClientRect().bottom });
  }
  return found.sort((a, b) => a.top - b.top || a.left - b.left).map(tile => ({ says: tile.says, bottom: tile.bottom }));
});
// One tile, by the name it shows. What a screen reader is told of it begins with that name.
const tileOf = (page, name) => page.getByRole('button', { name: new RegExp('^' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' ') });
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
// A colour as a page names it ("rgb(92, 122, 82)").
const rgb = text => text.match(/[\d.]+/g).slice(0, 3).map(Number);
// How many points of a box are drawn in one colour.
async function pointsOf(of, box, colour) {
  const picture = await drawn(of, { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) });
  let points = 0;
  for (let y = 0; y < picture.height; y++) for (let x = 0; x < picture.width; x++) if (near(picture.at(x, y), colour)) points++;
  return points;
}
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
  // The mark of a logged exercise is filled with the classic app's accent: which colour that is, and how many points of a tick's square have it.
  const accent = rgb(await page.evaluate(() => getComputedStyle(document.querySelector('.qlog.logged i')).backgroundColor));
  const classicMark = await pointsOf(page, await page.locator('.qlog.logged').first().boundingBox(), accent);
  expect(classicMark, 'the classic app fills the mark of a logged exercise').toBeGreaterThan(100);
  const markOf = async name => pointsOf(page, await page.getByRole('button', { name: new RegExp('^(Quick-log|Undo today’s set of) ' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') }).boundingBox(), accent);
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
  // The mark of a tick is a drawing that the app keeps as a picture, one for each state and theme (Kept.kt of app/).
  const asTheClassicMark = points => Math.abs(points - classicMark) <= classicMark * 0.2;
  let mark = await markOf(first);
  expect.soft(asTheClassicMark(mark), `the mark of a logged exercise is filled with the classic app's colour, as much as there (${mark} points, and there ${classicMark})`).toBe(true);
  expect.soft(await markOf(second), 'and the mark of one that is not logged has none of that colour').toBe(0);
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
  const saysOf = async name => (await told()).find(lines => lines[0] === name) || null;
  // Pushed by less than a screen at a time, and read each time where the grid
  // has come to rest: read sooner, a tile that passes can be missed.
  await page.mouse.move(195, 520);
  for (let turn = 0; turn < 40 && !(await saysOf(arrows)); turn++) await push(page, 400, (await settledTiles(page))[0][0]);
  expect(classicSays[arrows][1], 'the classic app writes a stopwatch into the line under that name').toContain('⏱');
  expect.soft(await saysOf(arrows), 'the name with the arrows is on its tile as it is written, over the line of an exercise that is timed').toEqual([arrows, ...classicSays[arrows]]);
  await expect(button(page, 'Quick-log ' + arrows), 'and in what its tick is called').toHaveCount(1);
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
  await expect.poll(async () => asTheClassicMark(await markOf(second)), { message: 'with its mark filled' }).toBe(true);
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
  await expect.poll(() => markOf(second), { message: 'and its mark is empty again' }).toBe(0);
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
  // The mark of an exercise that is not logged is a picture that the app
  // keeps, one for each theme: whether the round mark in the middle of a
  // tick's square is nearer to the light page or to the dark one.
  const emptyMark = async () => {
    const boxes = await page.getByRole('button', { name: /^Quick-log / }).evaluateAll(marks => marks.map(mark => mark.getBoundingClientRect()).map(box => ({ x: box.x, y: box.y })));
    const box = boxes.find(({ y }) => y > 200 && y < page.viewportSize().height - 250);
    if (!box) throw new Error('no tick of an exercise that is not logged in the middle of the screen');
    const picture = await drawn(page, { x: Math.round(box.x) + 9, y: Math.round(box.y) + 9, width: 26, height: 26 }), sum = [0, 0, 0];
    for (let y = 0; y < 26; y++) for (let x = 0; x < 26; x++) picture.at(x, y).forEach((v, i) => { sum[i] += v; });
    const far = from => Math.hypot(...sum.map((v, i) => v / 676 - from[i]));
    return far(DARK) < far(LIGHT) ? 'dark' : 'light';
  };
  expect.soft(await emptyMark(), 'on the light page the mark of an exercise that is not logged is light').toBe('light');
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
  await expect.poll(emptyMark, { message: 'with the mark of an exercise that is not logged dark as well' }).toBe('dark');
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
  await onlyWhatShowsIsTold(page, 'after the scroll test, which went to the end of the grid and back');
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
  await page.mouse.move(195, 400);
  await push(page, 700, (await settledTiles(page))[0][0]);
  await onlyWhatShowsIsTold(page, 'among the heads of the sub-groups, pushed down a few rows');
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
  await onlyWhatShowsIsTold(page, 'after a few pushes of the wheel');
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
  await onlyWhatShowsIsTold(page, 'at the end of the grid, after one push all the way');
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

// ————— the player —————
// The classic app's player is the model, open beside the app's. The shell's
// bar stands above the app and the classic app has none, so the classic app's
// page is made as large as the app's own box.
async function classicBeside(context, page, server) {
  const size = page.viewportSize();
  const appTop = await page.evaluate(() => document.getElementById('app').getBoundingClientRect().top);
  const beside = await context.newPage();
  await beside.setViewportSize({ width: size.width, height: size.height - appTop });
  // Its page is read where it comes to rest. An exercise that slides in is on its way for a moment.
  await beside.emulateMedia({ reducedMotion: 'reduce' });
  // A thing that the classic app's page does not hold is a mistake of the test's, and is said at once.
  beside.setDefaultTimeout(15000);
  await beside.goto(server.classic + '?classic=1');
  await beside.waitForSelector('nav.tabbar');
  return { beside, appTop };
}
// What stands on the classic app's player: for each thing the middle of its
// box, its size, and its words.
const classicPlayer = page => page.evaluate(() => {
  const found = {};
  const q = selector => document.querySelector('#player ' + selector);
  const put = (name, element) => {
    if (!element || getComputedStyle(element).visibility === 'hidden') return;
    const box = element.getBoundingClientRect();
    if (!box.width || !box.height) return;
    if (found[name]) throw new Error('the classic app\'s player holds two of: ' + name);
    // Of the two ways of counting, the one that is lit says so.
    const lit = element.matches('.seg button.on') ? ', chosen' : '';
    found[name] = [box.left + box.width / 2, box.top + box.height / 2, box.width, box.height, element.textContent.trim().replace(/\s+/g, ' ') + lit];
  };
  put('close', q('.p-top [data-p="close"]')); put('count', q('.p-count')); put('previous', q('[data-p="prev"]'));
  put('figure', q('.p-img')); put('name', q('.p-name')); put('pt', q('.p-pt')); put('cue', q('.p-cue'));
  put('kg', q('.kg')); put('lessWeight', q('[data-p="wminus"]')); put('weight', q('[data-p="wtype"]')); put('moreWeight', q('[data-p="wplus"]'));
  put('fewerSets', q('[data-p="sminus"]')); put('setsBetween', q('.wval.flat')); put('moreSets', q('[data-p="splus"]'));
  for (const badge of document.querySelectorAll('#player .bside')) put(badge.textContent === 'per side' ? 'side' : 'sets', badge);
  put('edit', q('.editbtn')); put('reps', q('.seg [data-mode="reps"]')); put('timer', q('.seg [data-mode="time"]'));
  put('less', q('.stepper button:first-child')); put('number', q('.stepper .val b')); put('label', q('.stepper .val span')); put('more', q('.stepper button:last-child'));
  put('clock', q('.p-clock')); put('done', q('.p-card > .donebtn')); put('next', q('.p-nextline'));
  put('closingTitle', q('.p-done-screen h2')); put('closingLine', q('.p-done-screen p')); put('back', q('.p-done-screen .donebtn'));
  return found;
});
// The same of the app's player, by the same names, as a screen reader is told
// it, from the top of the app's own box. The two lines under the name, the
// Portuguese name and the hint, are looked for by the words that the classic
// app has there.
async function appPlayer(page, appTop, model) {
  // Only what the app tells: the shell's own screens stand in the same page and hold numbers too.
  const app = page.locator('#app'), found = {};
  // Each thing is read in one go, box and words together, and nothing waits
  // for a thing that is not there: the page may be between two drawings.
  const put = async (name, locator) => {
    const all = await locator.evaluateAll(elements => elements.map(element => {
      const box = element.getBoundingClientRect();
      const lit = element.getAttribute('aria-selected') === 'true' ? ', chosen' : '';
      return [box.left + box.width / 2, box.top + box.height / 2, box.width, box.height, (element.textContent || '').trim().replace(/\s+/g, ' ') + lit];
    }));
    if (all.length > 1) found[name + ', ' + all.length + ' times'] = all[1];
    if (all.length) found[name] = [all[0][0], all[0][1] - appTop, ...all[0].slice(2)];
  };
  const text = words => app.getByText(words, { exact: true }).and(page.locator(':not([role="heading"])'));
  await put('close', button(app, 'Close')); await put('count', app.getByText(/^\d+ \/ \d+$/)); await put('previous', button(app, 'Previous'));
  await put('figure', button(app, 'View image full screen')); await put('name', app.getByRole('heading').filter({ hasNotText: /^Done\.$/ }));
  for (const line of ['pt', 'cue']) if (model[line]) await put(line, text(model[line][4]));
  await put('kg', app.getByText(/^[\d.]+ kg$/).and(page.locator(':not([role="button"])'))); await put('lessWeight', button(app, 'Less weight')); await put('weight', button(app, 'Weight — long-press to type')); await put('moreWeight', button(app, 'More weight'));
  await put('fewerSets', button(app, 'Fewer sets')); await put('moreSets', button(app, 'More sets'));
  await put(await button(app, 'Fewer sets').count() ? 'setsBetween' : 'sets', app.getByText(/^\d+ sets?$/)); await put('side', text('per side'));
  await put('edit', app.getByRole('button', { name: /^(Edit weight, reps and timer|Finish editing)$/ }));
  await put('reps', tab(app, 'Reps')); await put('timer', tab(app, 'Timer'));
  await put('less', app.getByRole('button', { name: /^(Fewer reps|Shorter timer)$/ })); await put('more', app.getByRole('button', { name: /^(More reps|Longer timer)$/ }));
  if (await button(app, 'Pause or resume').count()) await put('clock', button(app, 'Pause or resume'));
  else { await put('number', app.getByText(/^(\d+|\d+:\d\d)$/)); await put('label', app.getByText(/^(reps|timer)( · per side)?$/)); }
  await put('done', app.getByRole('button', { name: /^Done( early)?$/ })); await put('next', app.getByText(/^(Next · .*|Last one)$/));
  await put('closingTitle', app.getByRole('heading', { name: 'Done.', exact: true })); await put('closingLine', app.getByText(/ logged today/)); await put('back', button(app, 'Back to the list'));
  return found;
}
// Where the two players differ. A box that no font decides is compared whole:
// the cross, the arrow, the figure, the round buttons beside the number, the
// wide button. Everything else is compared by how far down the page its
// middle stands, which the heights of the lines above it decide and no font
// does, and by its words where both apps write the same words on it. The
// round buttons beside the weight and the sets are as high as the classic
// app's and stand as far down. How far across they stand is their row's
// matter, which is as wide as its words. What no font decides of that row is
// the room between two neighbours, and that is the classic app's wherever
// both apps have the two on one line.
const WHOLE = ['close', 'previous', 'figure', 'less', 'more', 'done', 'back'];
const ROUND = ['lessWeight', 'moreWeight', 'fewerSets', 'moreSets'];
const WORDS = ['count', 'name', 'pt', 'cue', 'kg', 'weight', 'sets', 'setsBetween', 'side', 'reps', 'timer', 'number', 'label', 'done', 'next', 'closingTitle', 'closingLine', 'back'];
const ROW = ['lessWeight', 'kg', 'weight', 'moreWeight', 'fewerSets', 'sets', 'setsBetween', 'moreSets', 'side', 'edit'];
function differences(model, app, { across = true } = {}) {
  const out = [], off = (a, b) => Math.abs(a - b) > 2, r = n => Math.round(n * 10) / 10;
  for (const name of [...new Set([...Object.keys(model), ...Object.keys(app)])]) {
    const m = model[name], a = app[name];
    if (!m || !a) { out.push(`${name} is only in ${m ? 'the classic app' : 'v2'}`); continue; }
    const wrong = [];
    if (off(m[1], a[1])) wrong.push(`${r(a[1])} down, in the classic app ${r(m[1])}`);
    if (WHOLE.includes(name)) {
      // The number between its two round buttons is as wide as its digits once it is a time: then the buttons' places are the font's.
      if ((across || !['less', 'more'].includes(name)) && off(m[0], a[0])) wrong.push(`${r(a[0])} across, in the classic app ${r(m[0])}`);
      if (off(m[2], a[2]) || off(m[3], a[3])) wrong.push(`${r(a[2])} by ${r(a[3])}, in the classic app ${r(m[2])} by ${r(m[3])}`);
    }
    if (ROUND.includes(name) && off(m[3], a[3])) wrong.push(`${r(a[3])} high, in the classic app ${r(m[3])}`);
    if (WORDS.includes(name) && m[4] !== a[4]) wrong.push(`says "${a[4]}", in the classic app "${m[4]}"`);
    if (wrong.length) out.push(`${name}: ${wrong.join(', ')}`);
  }
  const row = ROW.filter(name => model[name] && app[name]), left = thing => thing[0] - thing[2] / 2, right = thing => thing[0] + thing[2] / 2;
  for (let i = 1; i < row.length; i++) {
    const [one, next] = [row[i - 1], row[i]];
    if ([model, app].some(of => Math.abs(of[one][1] - of[next][1]) > 3)) continue;
    const [there, here] = [left(model[next]) - right(model[one]), left(app[next]) - right(app[one])];
    if (Math.abs(there - here) > 1) out.push(`${r(here)} between ${one} and ${next}, in the classic app ${r(there)}`);
  }
  return out;
}
// The app's player stands as the classic app's does. Each of the two pages may
// be read a moment before it has drawn its next frame: asked until they agree.
const standsAs = (page, beside, appTop, message, how) => agree(async () => {
  const model = await classicPlayer(beside), found = differences(model, await appPlayer(page, appTop, model), how);
  return [found.length === 0, found.join(' · ')];
}, message);
// The marks at the top of the player: one for each exercise of its list, lit
// up to the one that shows. The classic app's page says where its marks
// stand, how many there are and which colours they have, and both pages are
// then read as they are drawn, along the row of points that holds most of
// the marks: where the lit ones begin and end, where the last mark ends, and
// how much colour the whole row holds. A point belongs to what it is nearest
// to in colour, so a mark that is narrower than a point still counts. The
// colour of a row is summed up point by point, each for as much of the lit
// colour as it holds: a browser that draws a mark on whole points and one
// that draws its edge half as strong then come to the same sum.
const classicMarks = page => page.evaluate(() => {
  const marks = document.querySelector('#player .p-segments'), box = marks.getBoundingClientRect();
  const colourOf = lit => {
    const probe = marks.appendChild(document.createElement('i'));
    probe.style.display = 'none';
    if (lit) probe.className = 'done';
    const colour = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return colour;
  };
  return {
    top: box.top, left: box.left, right: box.right, count: marks.children.length,
    lit: colourOf(true), rest: colourOf(false), ground: getComputedStyle(document.querySelector('#player .p-card')).backgroundColor,
  };
});
async function marksDrawn(of, top, marks) {
  const from = Math.floor(marks.left) - 3, band = await drawn(of, { x: from, y: Math.round(top) - 2, width: Math.ceil(marks.right) + 3 - from, height: 7 });
  const colours = [rgb(marks.lit), rgb(marks.rest), rgb(marks.ground)], far = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  const [full, , ground] = colours, way = full.map((v, i) => v - ground[i]), whole = way.reduce((sum, v) => sum + v * v, 0);
  let best = null;
  for (let y = 0; y < band.height; y++) {
    const kinds = [];
    let ink = 0;
    for (let x = 0; x < band.width; x++) {
      const pixel = band.at(x, y), [lit, rest, none] = colours.map(colour => far(pixel, colour));
      kinds.push(lit < rest && lit < none ? 'lit' : rest < none ? 'rest' : 'ground');
      ink += Math.min(1, Math.max(0, pixel.reduce((sum, v, i) => sum + (v - ground[i]) * way[i], 0) / whole));
    }
    const row = { from: from + kinds.indexOf('lit'), to: from + kinds.lastIndexOf('lit'), end: from + Math.max(kinds.lastIndexOf('lit'), kinds.lastIndexOf('rest')), ink: Math.round(ink * 10) / 10 };
    if (!best || row.ink > best.ink) best = row;
  }
  return best;
}
async function marksAsClassic(page, beside, appTop, message) {
  const marks = await classicMarks(beside);
  await agree(async () => {
    const [classic, app] = [await marksDrawn(beside, marks.top, marks), await marksDrawn(page, appTop + marks.top, marks)];
    // Where a mark begins and ends is the same to two points, and the colour of the row to three points and a twentieth of a point for each mark.
    const same = ['from', 'to', 'end'].every(edge => Math.abs(classic[edge] - app[edge]) <= 2) && Math.abs(classic.ink - app.ink) <= 3 + marks.count / 20;
    return [same && classic.ink > 0, JSON.stringify({ marks: marks.count, app, classic })];
  }, message);
}
// The colour something is written in: the colour that most points of its box
// have which are not the ground's. The points inside a large letter are of
// the colour itself, and only its edges are mixed with the ground.
async function inkOf(of, box, ground) {
  const picture = await drawn(of, { x: Math.floor(box.x), y: Math.floor(box.y), width: Math.ceil(box.width), height: Math.ceil(box.height) }), counted = new Map();
  for (let y = 0; y < picture.height; y++) {
    for (let x = 0; x < picture.width; x++) {
      const pixel = picture.at(x, y);
      if (!near(pixel, ground)) counted.set(pixel.join(' '), (counted.get(pixel.join(' ')) || 0) + 1);
    }
  }
  const most = [...counted].sort((a, b) => b[1] - a[1])[0];
  return most ? most[0].split(' ').map(Number) : null;
}
// A tap on both players: the classic app's by what it calls the thing, the app's where the app says it is.
async function onBoth(page, beside, classicSelector, appLocator) {
  await beside.click('#player ' + classicSelector);
  await tap(page, appLocator);
}
// The grid, pushed until the tile of one exercise stands clear of the tab bar
// that floats over the grid's foot.
async function bringOn(page, name) {
  const floor = (await tab(page, 'Exercises').boundingBox()).y - 8;
  await page.mouse.move(page.viewportSize().width / 2, 420);
  for (let turn = 0; turn < 60; turn++) {
    const box = (await topOf(page, name)) === null ? null : await tileOf(page, name).boundingBox();
    if (box && box.y + box.height <= floor) {
      await settledTiles(page);
      return;
    }
    await push(page, box ? Math.ceil(box.y + box.height - floor) + 4 : 400, (await settledTiles(page))[0][0]);
  }
  throw new Error('the tile of ' + name + ' never came clear of the tab bar');
}
// A tile is opened by a tap on its words, clear of its tick.
async function open(page, name) {
  const box = await tileOf(page, name).boundingBox();
  if (!box) throw new Error('no tile of ' + name + ' on the screen');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height - 18);
  await expect(page.getByRole('heading', { name, exact: true }), 'a tap on a tile opens the player on its exercise').toHaveCount(1);
}
// How many kinds of drawing the app has asked the browser for. Each is a small
// program that the browser compiles on first use, and the screen waits for it
// (docs/rewrite/M3.md, "The kinds of drawing").
const countKindsOfDrawing = page => page.addInitScript(() => {
  const asked = globalThis.__kinds = [];
  for (const kind of [globalThis.WebGL2RenderingContext, globalThis.WebGLRenderingContext]) {
    if (!kind) continue;
    const link = kind.prototype.linkProgram;
    kind.prototype.linkProgram = function (...given) {
      asked.push(performance.now());
      return link.apply(this, given);
    };
  }
});
const kindsOfDrawing = page => page.evaluate(() => globalThis.__kinds);

test('a tap on a tile opens the player, which stands as the classic app\'s does and whose buttons do what the classic app\'s do', async ({ context, page, server, seen, tmp }, info) => {
  test.setTimeout(300_000);
  const real = realBuild(tmp);
  await server.serve(real);
  await countKindsOfDrawing(page);
  // A button that the app does not show is said at once, not at the end of the test's time.
  page.setDefaultTimeout(20000);
  await page.goto(server.v2);
  await started(page);
  const shot = async name => info.attach(name, { body: await page.screenshot(), contentType: 'image/png' });
  const { beside, appTop } = await classicBeside(context, page, server);
  const stands = (message, how) => standsAs(page, beside, appTop, message, how);
  // A tap on both players that makes the classic app say something at the foot
  // of its screen. Its words are read as soon as they are said, because the
  // message goes by itself, and the app has to say the same.
  const saysOnBoth = async (classicSelector, appLocator, message) => {
    await beside.click('#player ' + classicSelector);
    const words = await beside.evaluate(() => { const toast = document.getElementById('toast'); return toast.classList.contains('show') ? toast.textContent.trim() : null; });
    expect(words, 'the classic app says something here').toBeTruthy();
    await tap(page, appLocator);
    await expect(said(page, words), `${message}: "${words}"`).toHaveCount(1);
  };

  // ————— the kinds of drawing of a start —————
  // Four before the first frame: a plain field, written text, a round field
  // and a picture. The tab bar's shadow is a fifth and is left to the frame
  // after, so that the first screen does not wait for it.
  await until(page, () => !!globalThis.__exv2.values['app.start']);
  const start = (await shellOf(page)).values['app.start'];
  const atStart = await kindsOfDrawing(page);
  expect.soft(atStart.filter(at => at < start.frame).length, 'the first frame asks the browser for four kinds of drawing at most: ' + JSON.stringify({ asked: atStart.map(Math.round), start })).toBeLessThanOrEqual(4);

  // ————— the first exercise, in both players —————
  const [first, second] = (await settledTiles(page)).map(tile => tile[0]);
  await beside.locator('.gcard .g-name').first().click();
  await open(page, first);
  expect.soft(await quiet(page), 'a player that is open is not to be interrupted by a build that waits').toBe(false);
  await expect.soft(ticks(page), 'a screen reader is told of nothing under the player').toHaveCount(0);
  await expect.soft(tab(page, 'Exercises'), 'nor of the tab bar').toHaveCount(0);
  await stands('the player of the first exercise stands as the classic app\'s, and says what it says');
  await marksAsClassic(page, beside, appTop, 'of the marks at its top, one for each exercise of the list, the first is lit, as in the classic app');
  await shot('1-player');

  // ————— Edit: round buttons beside the weight, the sets and the number —————
  await onBoth(page, beside, '[data-p="edit"]', button(page, 'Edit weight, reps and timer'));
  await stands('with Edit tapped, the weight, the sets and the number stand between their round buttons as in the classic app');
  for (let i = 0; i < 2; i++) await onBoth(page, beside, '.stepper button:last-child', button(page, 'More reps'));
  await onBoth(page, beside, '.stepper button:first-child', button(page, 'Fewer reps'));
  await stands('two reps more and one fewer: the number that the classic app shows');
  // A tap on the weight says how one is typed.
  await saysOnBoth('[data-p="wtype"]', button(page, 'Weight — long-press to type'), 'a tap on the weight says what the classic app says');
  // Two steps up and one down, of the weight and of the sets.
  for (const [more, less, sayMore, sayLess] of [['wplus', 'wminus', 'More weight', 'Less weight'], ['splus', 'sminus', 'More sets', 'Fewer sets']]) {
    for (let i = 0; i < 2; i++) await onBoth(page, beside, `[data-p="${more}"]`, button(page, sayMore));
    await onBoth(page, beside, `[data-p="${less}"]`, button(page, sayLess));
  }
  await stands('two steps more and one less of the weight and of the sets: what the classic app counts');
  await shot('2-editing');
  await onBoth(page, beside, '[data-p="edit"]', button(page, 'Finish editing'));
  await stands('after Edit: one step more of weight and one set more, as the classic app counts them');

  // ————— a timer in place of the reps —————
  await onBoth(page, beside, '[data-p="edit"]', button(page, 'Edit weight, reps and timer'));
  await onBoth(page, beside, '[data-mode="time"]', tab(page, 'Timer'));
  await onBoth(page, beside, '.stepper button:last-child', button(page, 'Longer timer'));
  await stands('counted as a timer, the page shows the length that the classic app shows', { across: false });
  await onBoth(page, beside, '[data-p="edit"]', button(page, 'Finish editing'));
  // The countdown runs from here. Each is stopped at once: the two were started a moment apart.
  await onBoth(page, beside, '[data-p="pausetime"]', button(page, 'Pause or resume'));
  await stands('the countdown stands where the classic app\'s stands, over "Done early"');
  await shot('3-countdown');

  // ————— the scroll test is not for now —————
  // It runs on the grid, which lies under the player. Asked for now, the app says so and does nothing.
  await openPanel(page);
  await page.locator('#panel').getByRole('button', { name: 'Scroll test', exact: true }).click();
  await expect(page.locator('#note'), 'the Diagnostics screen comes back and says why the scroll test did not run').toHaveText('Close the player first. The scroll test runs on the grid under it.');
  await expect(page.locator('#panel'), 'and is on the screen again').toBeVisible();
  expect.soft(await panelText(page), 'and shows the figures that the player has decoded at their full size').toMatch(/Figures in the player\s*\d+ decoded in \d+ ms · the slowest \d+ ms/);
  await closePanel(page);
  await expect(page.getByRole('heading', { name: first, exact: true }), 'the player is still open').toHaveCount(1);

  // ————— Done —————
  await onBoth(page, beside, '[data-mode="reps"]', tab(page, 'Reps'));
  const before = await lengthOf(page, 'exv2.data.log');
  await saysOnBoth('[data-p="done"]', button(page, 'Done'), 'Done says what the classic app says');
  expect.soft(await lengthOf(page, 'exv2.data.log') - before, 'and logs as many sets as the classic app logged').toBe(await lengthOf(page, 'exercises.log'));
  await expect(page.getByRole('heading', { name: second, exact: true }), 'the next exercise comes on').toHaveCount(1);
  await stands('the second exercise stands as the classic app\'s, with the arrow back');
  await marksAsClassic(page, beside, appTop, 'and two of its marks are lit');
  await onBoth(page, beside, '[data-p="prev"]', button(page, 'Previous'));
  await expect(page.getByRole('heading', { name: first, exact: true }), 'the arrow goes back to the first').toHaveCount(1);
  await stands('which stands as it stands in the classic app after it was done');

  // ————— the cross —————
  await onBoth(page, beside, '[data-p="close"]', button(page, 'Close'));
  await expect(button(page, 'Undo today’s set of ' + first), 'the cross closes the player, and the tile of what was done is ticked').toHaveCount(1);
  await expect.soft(tab(page, 'Exercises'), 'the tab bar is back').toHaveAttribute('aria-selected', 'true');
  expect.soft(await quiet(page), 'with the player closed, a waiting build may start').toBe(true);
  await expect.poll(async () => (await shellOf(page)).values.playerFigures.held, { message: 'and no figure is held at its full size any more' }).toBe(0);
  const classicSays = await classicTiles(beside), shown = await settledTiles(page);
  expect.soft((await linesOf(page)).map(tile => tile.says), 'the tiles say what was changed in the player, as the classic app\'s tiles do')
    .toEqual(shown.map(([name]) => [name, ...classicSays[name]]));

  // ————— the page after the last exercise —————
  await tap(page, tab(page, 'Calisthenics'));
  await expect(tab(page, 'Calisthenics')).toHaveAttribute('aria-selected', 'true');
  await beside.locator('.chip[data-cat="cal"]').click();
  const last = await beside.locator('.gcard .g-name').last().textContent();
  await bringOn(page, last);
  await beside.locator('.gcard .g-name').last().click();
  await open(page, last);
  await stands('the last exercise of a list says that it is the last, as in the classic app');
  await marksAsClassic(page, beside, appTop, 'and all the marks of a short list are lit, as wide and as far apart as the classic app\'s');
  await onBoth(page, beside, '.p-card > .donebtn', page.getByRole('button', { name: /^Done( early)?$/ }));
  await expect(page.getByRole('heading', { name: 'Done.', exact: true }), 'after the last exercise of a list the player says that it is done').toHaveCount(1);
  await stands('and that page stands as the classic app\'s, with its line of what was logged today');
  await shot('4-after-the-last');
  await onBoth(page, beside, '.p-done-screen .donebtn', button(page, 'Back to the list'));
  await expect(button(page, 'Undo today’s set of ' + last), 'its button goes back to the list, where the last exercise is ticked').toHaveCount(1);

  // ————— the kinds of drawing, after all of it —————
  const kinds = await kindsOfDrawing(page);
  expect.soft(kinds.length, 'through the grid and every state of the player the app asked the browser for five kinds of drawing in all: ' + JSON.stringify(kinds.map(Math.round))).toBeLessThanOrEqual(5);
  expect.soft((await shellOf(page)).errors, 'no errors in the shell').toEqual([]);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
  expect.soft(seen.foreign, 'no request left the origin').toEqual([]);
});

test('a countdown runs by the clock as the classic app\'s does: a tap holds it, at its end the sets are logged and the next exercise comes on, and nothing slides in over a countdown', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(300_000);
  const real = realBuild(tmp);
  await server.serve(real);
  page.setDefaultTimeout(20000);
  // From here the clock of both pages is the test's. It runs as any clock does
  // until the test stops it, and then goes on only as far as the test says. So
  // a minute of countdown takes a few seconds, and what a page shows at a
  // given moment does not depend on how busy this machine is.
  await context.clock.install();
  await page.goto(server.v2);
  await started(page);
  const { beside, appTop } = await classicBeside(context, page, server);
  const stop = async () => context.clock.pauseAt(await page.evaluate(() => Date.now() + 100));
  const go = ms => context.clock.runFor(ms);
  const words = text => (text || '').trim().replace(/\s+/g, ' ');
  // What each of the two shows of its countdown: the time, and the line under it.
  const clocks = async () => ({
    classic: words(await beside.locator('#pTime').textContent()) + ' · ' + words(await beside.locator('#player .p-clock span').textContent()),
    app: words(await button(page, 'Pause or resume').textContent()).replace(' ', ' · '),
  });
  const names = async () => ({ classic: await beside.locator('#player .p-name').textContent(), app: await page.getByRole('heading').textContent() });
  const seconds = shown => { const [, minutes, rest] = /^(\d+):(\d\d)/.exec(shown); return 60 * minutes + +rest; };
  // The strip of the screen that the message at the foot crosses on its way
  // in and out: the top of the wide button, which stands still under it. And
  // that strip as it is drawn, twenty times a second: a message that fades
  // is drawn in a new way at every look while it comes or goes.
  const strip = async () => {
    const box = await page.getByRole('button', { name: /^Done( early)?$/ }).boundingBox();
    return { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: 20 };
  };
  const watch = async (clip, looks, seen = []) => {
    for (let i = 0; i < looks; i++) {
      await go(50);
      seen.push((await page.screenshot({ clip, scale: 'css' })).toString('base64'));
    }
    return seen;
  };
  const ways = seen => new Set(seen).size;
  // How much of the line of an exercise's name is drawn otherwise a moment
  // after the tap that brought the exercise on than once the page has come to
  // rest: a share of that line's points. An exercise that slides in is still
  // on its way after four frames, aside of its place and under a veil. The
  // foot of the screen is watched meanwhile, where a strip of it is named.
  const nameMoves = async (locator, foot) => {
    await tap(page, locator);
    await go(64);
    const early = pixelsOf(await page.screenshot({ scale: 'css' }));
    const seen = foot ? await watch(foot, 46) : [];
    if (!foot) await go(1500);
    const rest = pixelsOf(await page.screenshot({ scale: 'css' })), line = await page.getByRole('heading').boundingBox();
    let moved = 0, all = 0;
    for (let y = Math.ceil(line.y); y < Math.floor(line.y + line.height); y++) {
      for (let x = 20; x < page.viewportSize().width - 20; x++) {
        all++;
        if (!near(early.at(x, y), rest.at(x, y))) moved++;
      }
    }
    return { share: moved / all, foot: seen };
  };
  // What a countdown is written in, in both apps: the colour of most points of its digits, and the colour the classic app's page names.
  const inks = async () => {
    const box = await button(page, 'Pause or resume').boundingBox();
    return { app: await inkOf(page, { ...box, height: box.height * 0.6 }, LIGHT), classic: rgb(await beside.evaluate(() => getComputedStyle(document.getElementById('pTime')).color)) };
  };

  // ————— where nothing counts down, the next exercise slides in —————
  const first = (await settledTiles(page))[0][0];
  await open(page, first);
  await stop();
  const slid = await nameMoves(button(page, 'Done'));
  expect(slid.share, 'after Done on an exercise that is counted in reps the next one comes in from the side: this test can see a slide').toBeGreaterThan(0.02);
  // The message of that Done has gone by now. The next one fades in, as in the classic app.
  await go(700);
  const foot = await strip();
  await tap(page, button(page, 'Done'));
  expect(ways(await watch(foot, 8)), 'where nothing counts down, the message at the foot of the screen fades in: this test can see one fade').toBeGreaterThanOrEqual(3);
  await tap(page, button(page, 'Close'));
  await go(600);
  await context.clock.resume();
  await expect(button(page, 'Undo today’s set of ' + first)).toHaveCount(1);

  // ————— a list of exercises that are timed —————
  await tap(page, tab(page, 'Stretching'));
  await expect(tab(page, 'Stretching')).toHaveAttribute('aria-selected', 'true');
  await beside.locator('.chip[data-cat="stretch"]').click();
  const [one, two, three] = (await settledTiles(page)).map(tile => tile[0]);
  expect(await beside.locator('.gcard .g-name').first().textContent(), 'both lists begin with the same exercise').toBe(one);
  // Both players are opened at one moment of the stopped clock, so their countdowns begin together.
  await stop();
  await beside.locator('.gcard .g-name').first().click();
  const tile = await tileOf(page, one).boundingBox();
  await page.mouse.click(tile.x + tile.width / 2, tile.y + tile.height - 18);
  // Each look is three quarters of a second after a full second of the classic
  // app's countdown. The app looks at the clock four times a second, as the
  // classic app does, but not at the same moments: there both show the same.
  await go(750);
  const begun = await clocks();
  expect(begun.app, 'a timed exercise begins its countdown as it comes on, at the length that the classic app shows').toBe(begun.classic);
  expect.soft(await quiet(page), 'a countdown is not to be interrupted by a build that waits').toBe(false);
  await marksAsClassic(page, beside, appTop, 'of the marks of a long list the first is lit, as in the classic app');
  const written = await inks();
  expect.soft(written.app, 'a countdown that runs is written in the colour of the classic app\'s').toEqual(isNear(written.classic));
  await go(1000);
  const running = await clocks();
  expect(running.app, 'a second later both show a second less').toBe(running.classic);
  expect(seconds(running.app)).toBe(seconds(begun.app) - 1);

  // ————— a tap holds it —————
  await onBoth(page, beside, '[data-p="pausetime"]', button(page, 'Pause or resume'));
  await go(3000);
  const held = await clocks();
  expect(held.app, 'held by a tap, the time stands as the classic app\'s does').toBe(held.classic);
  expect(seconds(held.app), 'for three seconds').toBe(seconds(running.app));
  expect.soft(await quiet(page), 'a countdown that is held is still not to be interrupted').toBe(false);
  const standing = await inks();
  expect.soft(near(standing.classic, written.classic), 'the classic app writes a countdown that stands in another colour').toBe(false);
  expect.soft(standing.app, 'and so does the app, in the same one').toEqual(isNear(standing.classic));
  await onBoth(page, beside, '[data-p="pausetime"]', button(page, 'Pause or resume'));
  await go(1000);
  const on = await clocks();
  expect(on.app, 'tapped again it goes on from where it stood').toBe(on.classic);
  expect(seconds(on.app)).toBe(seconds(held.app) - 1);

  // ————— its end —————
  await go((seconds(on.app) - 2) * 1000);
  const ending = await clocks();
  expect(ending.app, 'near its end the countdown shows what the classic app\'s shows').toBe(ending.classic);
  expect(seconds(ending.app)).toBe(2);
  const [sets, classicSets] = [await lengthOf(page, 'exv2.data.log'), await lengthOf(page, 'exercises.log')];
  await go(2000);
  // The countdown ran out three quarters of a second ago.
  const after = await names();
  expect(after.classic, 'when a countdown has run out the classic app goes on to the next exercise').toBe(two);
  expect(after.app, 'and so does the app').toBe(two);
  const logged = await lengthOf(page, 'exv2.data.log') - sets;
  expect(logged, 'the sets of the exercise are logged').toBeGreaterThan(0);
  expect(logged, 'as many as the classic app logged').toBe(await lengthOf(page, 'exercises.log') - classicSets);
  const next = await clocks();
  expect(next.app, 'the next exercise is timed too, and its countdown has begun by itself as the classic app\'s has').toBe(next.classic);
  await marksAsClassic(page, beside, appTop, 'and two of the marks are lit now');
  await go(1000);
  const nextRunning = await clocks();
  expect(nextRunning.app, 'and runs').toBe(nextRunning.classic);
  expect(seconds(nextRunning.app)).toBe(seconds(next.app) - 1);

  // ————— nothing moves over a countdown but the countdown —————
  // "Done early" logs the sets, says so at the foot of the screen and brings
  // on the next exercise, whose countdown runs at once. The classic app
  // slides that exercise in and lets its message fade in and out. Here the
  // exercise stands in its place at once, and the message is there at once
  // and gone at once (rule 6): over the two seconds and more that it takes,
  // the foot of the screen is drawn in two ways and no more.
  const under = await strip(), without = (await watch(under, 1))[0];
  await beside.click('#player [data-p="done"]');
  const moved = await nameMoves(button(page, 'Done early'), under);
  expect(moved.share, 'an exercise that comes on with its countdown running stands in its place at once').toBe(0);
  expect((await names()).app, 'that was the third exercise coming on').toBe(three);
  expect(moved.foot[0], 'the message that the sets are logged is there at the first look').not.toBe(without);
  expect(ways([without, ...moved.foot]), 'it is drawn in one way for as long as it is there: it does not fade over a countdown').toBe(2);
  expect(moved.foot.at(-1), 'and then it has gone').toBe(without);

  // ————— closed —————
  await context.clock.resume();
  // A figure at its full size is 2.4 MB of memory: the player holds the one that shows, the next and the one before.
  await expect.poll(async () => (await shellOf(page)).values.playerFigures.held, { message: 'with the third exercise on the screen, three figures are held at their full size and no more' }).toBe(3);
  await tap(page, button(page, 'Close'));
  for (const name of [one, two]) await expect(button(page, 'Undo today’s set of ' + name), 'closed, the tile of ' + name + ' is ticked').toHaveCount(1);
  expect.soft(await quiet(page), 'and nothing is running any more').toBe(true);
  await expect.poll(async () => (await shellOf(page)).values.playerFigures.held, { message: 'and no figure is held at its full size' }).toBe(0);
  // What the player did with sound and with the screen is on the Diagnostics screen, for a report from a phone.
  await until(page, () => !!globalThis.__exv2.values.effects && globalThis.__exv2.values.effects.chimes > 0);
  await openPanel(page);
  const panel = await panelText(page);
  expect.soft(panel, 'the chime at the end of the countdown').toMatch(/Chimes\s*\d+ chimes? · /);
  expect.soft(panel, 'and what the browser answered to the wish that the screen stay on').toMatch(/Screen kept on in a countdown\s*\S/);
  await closePanel(page);
  expect.soft((await shellOf(page)).errors, 'no errors in the shell').toEqual([]);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
  expect.soft(seen.foreign, 'no request left the origin').toEqual([]);
});

test('in a wide window the player is a card in the middle of the dimmed screen, as in the classic app, and on a phone its row of badges wraps whole where the classic app\'s is squeezed', async ({ context, page, server, seen, tmp }, info) => {
  test.setTimeout(240_000);
  const real = realBuild(tmp);
  await server.serve(real);
  page.setDefaultTimeout(20000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(server.v2);
  await started(page);
  const { beside, appTop } = await classicBeside(context, page, server);
  const stands = (message, how) => standsAs(page, beside, appTop, message, how);
  // Both apps in a box of one size: the app's own box under the shell's bar, and the classic app's window.
  const sized = async (width, height) => {
    await page.setViewportSize({ width, height: height + appTop });
    await beside.setViewportSize({ width, height });
    expect(await page.evaluate(() => { const box = document.getElementById('app').getBoundingClientRect(); return [box.top, box.width, box.height]; }), 'the app\'s box is of that size, under the shell\'s bar').toEqual([appTop, width, height]);
  };
  const classicIsCard = () => beside.evaluate(() => getComputedStyle(document.querySelector('#player .p-card')).borderTopLeftRadius !== '0px');
  // The longest row of badges there is: an exercise with a weight that is done one side at a time.
  const sided = await beside.evaluate(() => [...document.querySelectorAll('.gcard')]
    .find(card => card.querySelector('.kg') && / · per side$/.test(card.querySelector('.g-meta').textContent.trim())).querySelector('.g-name').textContent);
  const classicTile = beside.locator('.gcard .g-name').filter({ hasText: new RegExp('^' + sided.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') });

  // ————— the card —————
  await bringOn(page, sided);
  await classicTile.click();
  await open(page, sided);
  await stands('from 768 by 600 on the player is a card of the classic app\'s size, where the classic app\'s stands');
  // Beside the card the screen is dimmed, as dark as in the classic app: a point of the page's own margin.
  const margin = async (of, top) => (await drawn(of, { x: 8, y: top + 300, width: 1, height: 1 })).at(0, 0);
  const dimmed = await margin(beside, 0);
  expect.soft(near(dimmed, LIGHT), 'the classic app dims the screen around its card').toBe(false);
  await expect.poll(() => margin(page, appTop), { message: 'and the app dims it as much' }).toEqual(isNear(dimmed));

  // ————— from which size on —————
  // A card from 768 wide and 600 high, as the classic app's style sheet says.
  // One point narrower or one lower, and the player fills the screen.
  for (const [width, height, card] of [[768, 600, true], [767, 600, false], [768, 599, false]]) {
    await sized(width, height);
    expect(await classicIsCard(), `the classic app's player is ${card ? 'a card' : 'no card'} at ${width} by ${height}`).toBe(card);
    await stands(card ? 'the smallest window in which the player is a card: it stands as the classic app\'s' : `at ${width} by ${height} the player fills the screen, as the classic app\'s does`);
  }
  await sized(1280, 800 - appTop);
  await stands('and in the wide window again it is the card it was');

  await onBoth(page, beside, '[data-p="edit"]', button(page, 'Edit weight, reps and timer'));
  await stands('in the card the row of badges has room for all eight of its things, as in the classic app');
  await info.attach('1-card', { body: await page.screenshot(), contentType: 'image/png' });
  // A tap on the card, between two of its things, is the card's own. A tap beside the card closes the player.
  const cross = await button(page, 'Close').boundingBox();
  await page.mouse.click(cross.x + 90, cross.y + cross.height / 2);
  await page.mouse.click(40, appTop + 300);
  await expect(page.getByRole('heading', { name: sided, exact: true }), 'a tap beside the card closes the player').toHaveCount(0);
  await expect.soft(tab(page, 'Exercises'), 'and the tab bar is back').toHaveAttribute('aria-selected', 'true');
  await expect.poll(() => margin(page, appTop), { message: 'on the page as it was' }).toEqual(isNear(LIGHT));
  await beside.mouse.click(40, 300);
  await expect(beside.locator('#player'), 'as it closes the classic app\'s').toBeHidden();

  // ————— the page after the last exercise, in a card —————
  await tap(page, tab(page, 'Calisthenics'));
  await expect(tab(page, 'Calisthenics')).toHaveAttribute('aria-selected', 'true');
  await beside.locator('.chip[data-cat="cal"]').click();
  const last = await beside.locator('.gcard .g-name').last().textContent();
  await bringOn(page, last);
  await beside.locator('.gcard .g-name').last().click();
  await open(page, last);
  await onBoth(page, beside, '.p-card > .donebtn', page.getByRole('button', { name: /^Done( early)?$/ }));
  await expect(page.getByRole('heading', { name: 'Done.', exact: true })).toHaveCount(1);
  await stands('the page after the last exercise is a card as high as what it holds, as in the classic app');
  await info.attach('2-card-after-the-last', { body: await page.screenshot(), contentType: 'image/png' });
  await onBoth(page, beside, '.p-done-screen .donebtn', button(page, 'Back to the list'));
  await expect(page.getByRole('heading', { name: 'Done.', exact: true })).toHaveCount(0);
  await tap(page, tab(page, 'All'));
  await expect(tab(page, 'All')).toHaveAttribute('aria-selected', 'true');
  await beside.locator('.chip[data-cat="all"]').click();

  // ————— a phone, with its home bar, and a small phone —————
  // The page reaches under a phone's home bar, and the player keeps its foot
  // clear of it as the classic app's does. On a small phone the figure is
  // about half as wide as the screen.
  for (const of of [page, beside]) await (await context.newCDPSession(of)).send('Emulation.setSafeAreaInsetsOverride', { insets: { bottom: 34, bottomMax: 34 } });
  await sized(390, 844 - appTop);
  await expect.poll(async () => columns(await settledTiles(page)), { message: 'the grid is a phone\'s' }).toBe(2);
  await bringOn(page, sided);
  await classicTile.click();
  await open(page, sided);
  await stands('on a phone with a home bar of 34 the player\'s foot stands as far above the edge as the classic app\'s');
  const lifted = (await appPlayer(page, appTop, {})).next;
  expect.soft(844 - appTop - lifted[1] - lifted[3] / 2, 'which is the home bar and the room that a phone without one leaves').toBeGreaterThan(34 + 14);
  await sized(320, 568 - appTop);
  await stands('on a small phone the figure is as large as the classic app\'s, and everything else stands as there');
  await info.attach('3-small-phone', { body: await page.screenshot(), contentType: 'image/png' });
  await tap(page, button(page, 'Close'));
  await expect(page.getByRole('heading', { name: sided, exact: true })).toHaveCount(0);
  for (const of of [page, beside]) await (await context.newCDPSession(of)).send('Emulation.setSafeAreaInsetsOverride', { insets: { bottom: 0, bottomMax: 0 } });

  // ————— the same row on a phone —————
  // Eight things are wider than a phone. The classic app squeezes them: the
  // weight and the sets go onto two lines each and the round buttons lose
  // their shape, and on a small phone the row runs off the edge. Here whole
  // badges go onto a second row (docs/rewrite/M3.md, "The player's screen").
  await sized(390, 844 - appTop);
  await expect.poll(async () => columns(await settledTiles(page)), { message: 'the grid is a phone\'s again' }).toBe(2);
  await bringOn(page, sided);
  await open(page, sided);
  await tap(page, button(page, 'Edit weight, reps and timer'));
  await expect(button(page, 'Finish editing')).toHaveCount(1);
  let row = null;
  await agree(async () => {
    row = await appPlayer(page, appTop, {});
    const things = ['lessWeight', 'moreWeight', 'fewerSets', 'setsBetween', 'moreSets', 'side', 'edit'].map(name => row[name]);
    if (things.some(thing => !thing)) return [false, 'not all of the row is on the page yet: ' + Object.keys(row).join(' ')];
    const [lessWeight, moreWeight, fewerSets, between, moreSets, side, edit] = things;
    const round = [lessWeight, moreWeight, fewerSets, moreSets].every(([, , width, height]) => width === height);
    const oneRow = [moreWeight, fewerSets, between, moreSets].every(([, down]) => Math.abs(down - lessWeight[1]) <= 3);
    const within = things.every(([across, , width]) => across - width / 2 >= 20 && across + width / 2 <= 370);
    const under = edit[1] > lessWeight[1] + lessWeight[3] / 2 && side[1] <= edit[1] + 3;
    // Each of the two rows stands in the middle of the page: as far from its left edge as from its right.
    const rows = [things.filter(([, down]) => Math.abs(down - lessWeight[1]) <= 3), things.filter(([, down]) => Math.abs(down - edit[1]) <= 3)];
    const middle = rows[0].length + rows[1].length === things.length && rows.every(row => {
      const from = Math.min(...row.map(([across, , width]) => across - width / 2)), to = Math.max(...row.map(([across, , width]) => across + width / 2));
      return Math.abs(from - (390 - to)) <= 2;
    });
    return [round && oneRow && within && under && middle, JSON.stringify({ round, oneRow, within, under, middle, things: things.map(thing => thing.slice(0, 4).map(Math.round)) })];
  }, 'on a phone the round buttons keep their shape, nothing leaves the page\'s margins, and what has no room in the row stands under it, each row in the middle');
  await info.attach('4-wrapped', { body: await page.screenshot(), contentType: 'image/png' });
  await tap(page, button(page, 'Finish editing'));
  await tap(page, button(page, 'Close'));
  await expect(page.getByRole('heading', { name: sided, exact: true })).toHaveCount(0);
  expect.soft((await shellOf(page)).errors, 'no errors in the shell').toEqual([]);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

// The classic app rounds the corners of the figure in its player. The app
// draws the figure as its file holds it, in a box of the same size: a clip
// along a round edge would be a kind of drawing of its own (Kept.kt of
// app/). That is the same picture as long as no figure has paint in the
// corners that the classic app cuts away, which is asked of every file here.
test('no figure has paint in the corners that the classic app\'s player rounds off', async ({ page, server }) => {
  test.setTimeout(180_000);
  await page.goto(server.classic + '?classic=1');
  await page.waitForSelector('nav.tabbar');
  await page.locator('.gcard .g-name').first().click();
  // How round, as a share of the figure's width: the classic app's own page says it.
  const round = await page.locator('#player .p-img img').evaluate(image => parseFloat(getComputedStyle(image).borderTopLeftRadius) / image.getBoundingClientRect().width);
  expect(round, 'the classic app rounds its figure\'s corners').toBeGreaterThan(0.02);
  const files = fs.readdirSync(path.join(REPO, 'img', 'gen')).filter(name => name.endsWith('.webp')).sort();
  expect(files.length, 'the figures of the catalog').toBeGreaterThan(100);
  const painted = await page.evaluate(async ({ files, round }) => {
    const found = [];
    for (const file of files) {
      const image = new Image();
      image.src = 'img/gen/' + file;
      await image.decode();
      const side = image.naturalWidth, r = round * side, canvas = document.createElement('canvas');
      if (image.naturalHeight !== side) { found.push(file + ' is not square'); continue; }
      canvas.width = canvas.height = side;
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0);
      const data = context.getImageData(0, 0, side, side).data;
      let most = 0;
      for (let y = 0; y < r; y++) {
        for (let x = 0; x < r; x++) {
          // A point of the top left corner that lies outside the round edge, and the same point of the three other corners.
          if ((r - x - 0.5) ** 2 + (r - y - 0.5) ** 2 <= r * r) continue;
          for (const [px, py] of [[x, y], [side - 1 - x, y], [x, side - 1 - y], [side - 1 - x, side - 1 - y]]) most = Math.max(most, data[(py * side + px) * 4 + 3]);
        }
      }
      // Paint at all: the edge of a figure fades out over a point or two, which no one sees.
      if (most > 8) found.push(`${file} (as opaque as ${most} of 255)`);
    }
    return found;
  }, { files, round });
  expect(painted, 'figures with paint where the classic app cuts the corner away').toEqual([]);
});

// The build that is live: v2/ on the default branch. A device that holds it
// meets this commit's build at its next opening. GitHub fetches that branch
// for this (the "v2 build" workflow). On a machine of one's own the test is
// skipped where the branch is not known.
function liveBuild(tmp) {
  const out = path.join(tmp, 'v2-live');
  try {
    const packed = execFileSync('git', ['archive', '--format=tar', 'origin/main', 'v2'], { cwd: REPO, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 });
    fs.mkdirSync(out, { recursive: true });
    execFileSync('tar', ['-x', '-C', out], { input: packed, stdio: ['pipe', 'ignore', 'ignore'] });
    return { dir: path.join(out, 'v2'), release: JSON.parse(fs.readFileSync(path.join(out, 'v2', 'release.json'), 'utf8')) };
  } catch {
    return null;
  }
}

test('a device that holds the build that is live takes this one: it fetches it under the old one, starts it at the opening after, and keeps what was logged', async ({ page, server, seen, tmp }) => {
  test.setTimeout(300_000);
  const live = liveBuild(tmp), real = realBuild(tmp);
  if (process.env.CI) expect(live, 'the build that is live (origin/main:v2/), which the workflow fetches for this test').not.toBeNull();
  test.skip(!live, 'the default branch is not known here (git fetch origin main)');
  test.skip(live.release.id === real.release.id, 'the build that is live is this build');
  const waited = (fn, what) => until(page, fn, null, 180000).catch(() => { throw new Error('waited in vain for ' + what); });

  // ————— the device today: the classic app with two ticks, and the live build with one of its own —————
  const [first, third] = await classicWithTwoTicks(page, server);
  const classic = await classicData(page);
  await server.serve(live);
  await page.goto(server.v2);
  await started(page);
  expect((await shellOf(page)).release, 'the build that is live installs and starts').toBe(live.release.id);
  // The classic app ticked the first tile and the third. The one between them gets the old build's own tick.
  const own = (await settledTiles(page))[1][0];
  await tap(page, button(page, 'Quick-log ' + own));
  await expect(button(page, 'Undo today’s set of ' + own), 'a tick of its own, in the old build').toHaveCount(1);
  const logged = await lengthOf(page, 'exv2.data.log');
  await waited(() => !!globalThis.__exv2.figuresStored && !!globalThis.__exv2.update, 'the old build to finish its downloads');

  // ————— the site serves this build —————
  await server.serve(real);
  await page.reload();
  await started(page);
  expect((await shellOf(page)).release, 'the next opening still runs the old build, from the device').toBe(live.release.id);
  await waited(() => !!globalThis.__exv2.waiting, 'the new build to be fetched');
  expect(await page.evaluate(() => globalThis.__exv2.waiting.id), 'under it the new build is fetched, and waits').toBe(real.release.id);
  await expect.soft(page.locator('#updateDot'), 'the dot on the Diagnostics button says so').toBeVisible();

  // ————— the opening after that —————
  await page.reload();
  await started(page);
  let s = await shellOf(page);
  expect(s, 'the opening after that runs this build').toMatchObject({ release: real.release.id, failed: null, controlled: true });
  for (const name of [first, third, own]) await expect(button(page, 'Undo today’s set of ' + name), 'with the tick of ' + name).toHaveCount(1);
  expect.soft(await lengthOf(page, 'exv2.data.log'), 'what the old build logged is all there').toBe(logged);
  expect.soft(await classicData(page), 'and the classic app\'s data is as it was, to the character').toBe(classic);
  // The player, which the old build did not have, on the data that the old build left.
  await open(page, own);
  await tap(page, button(page, 'Close'));
  await expect(button(page, 'Undo today’s set of ' + own)).toHaveCount(1);

  // ————— and with no network —————
  await waited(() => !!globalThis.__exv2.figuresStored && !!globalThis.__exv2.update, 'this build to finish its downloads');
  await server.ctl('/__dead?on=1');
  await page.reload();
  await started(page);
  const offline = await shellOf(page);
  expect.soft(offline, 'with no network this build starts from the device').toMatchObject({ release: real.release.id, failed: null });
  await expect.soft(button(page, 'Undo today’s set of ' + own), 'with what was logged').toHaveCount(1);
  await server.ctl('/__dead?on=0');
  expect.soft(s.errors.concat(offline.errors), 'no errors in the shell').toEqual([]);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
  expect.soft(seen.foreign, 'no request left the origin').toEqual([]);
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
