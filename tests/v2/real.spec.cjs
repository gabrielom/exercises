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
// the cross, the arrow, the figure, the wide button. Everything else is
// compared by how far down the page its middle stands, which the heights of
// the lines above it decide and no font does, and by its words where both
// apps write the same words on it. The round buttons beside the weight and
// the sets are as high as the classic app's and stand as far down. How far
// across they stand is their row's matter, which is as wide as its words.
// What no font decides of that row is the room between two neighbours, and
// that is the classic app's wherever both apps have the two on one line.
//
// The two round buttons beside the large number are as large as the classic
// app's and stand as far down. Across, they stand 18 from a box that is as
// wide as the number and the words under it, and 96 at the least, so their
// places are the font's as soon as either is wider than that: "REPS · PER
// SIDE" is, in the font of one machine and not of another. What no font
// decides is that the middle between the two is the classic app's, and that
// each app's two are as far apart as its own number and words make them.
const WHOLE = ['close', 'previous', 'figure', 'done', 'back'];
const ROUND = ['lessWeight', 'moreWeight', 'fewerSets', 'moreSets'];
const WORDS = ['count', 'name', 'pt', 'cue', 'kg', 'weight', 'sets', 'setsBetween', 'side', 'reps', 'timer', 'number', 'label', 'done', 'next', 'closingTitle', 'closingLine', 'back'];
const ROW = ['lessWeight', 'kg', 'weight', 'moreWeight', 'fewerSets', 'sets', 'setsBetween', 'moreSets', 'side', 'edit'];
const BESIDE = ['less', 'more'];
// What stands in the middle of the page in both apps, whatever the font makes
// of its width: the count between the cross and the arrow, which keeps its
// place when there is no arrow, and each line that is written in the middle.
const MIDDLE = ['count', 'name', 'pt', 'cue', 'next', 'closingTitle', 'closingLine'];
function differences(model, app) {
  const out = [], off = (a, b) => Math.abs(a - b) > 2, r = n => Math.round(n * 10) / 10;
  for (const name of [...new Set([...Object.keys(model), ...Object.keys(app)])]) {
    const m = model[name], a = app[name];
    if (!m || !a) { out.push(`${name} is only in ${m ? 'the classic app' : 'v2'}`); continue; }
    const wrong = [];
    if (off(m[1], a[1])) wrong.push(`${r(a[1])} down, in the classic app ${r(m[1])}`);
    if (WHOLE.includes(name) || BESIDE.includes(name)) {
      if (WHOLE.includes(name) && off(m[0], a[0])) wrong.push(`${r(a[0])} across, in the classic app ${r(m[0])}`);
      if (off(m[2], a[2]) || off(m[3], a[3])) wrong.push(`${r(a[2])} by ${r(a[3])}, in the classic app ${r(m[2])} by ${r(m[3])}`);
    }
    if (ROUND.includes(name) && off(m[3], a[3])) wrong.push(`${r(a[3])} high, in the classic app ${r(m[3])}`);
    if (MIDDLE.includes(name) && off(m[0], a[0])) wrong.push(`its middle ${r(a[0])} across, in the classic app ${r(m[0])}`);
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
  if (BESIDE.every(name => model[name] && app[name])) {
    const middle = of => (of.less[0] + of.more[0]) / 2, apart = of => of.more[0] - of.less[0];
    if (off(middle(model), middle(app))) out.push(`the middle between less and more is ${r(middle(app))} across, in the classic app ${r(middle(model))}`);
    for (const [of, whose] of [[model, 'the classic app'], [app, 'v2']]) {
      // A round button, 18, the box, 18, a round button, counted from middle to middle of the two buttons.
      const box = Math.max(96, of.number ? of.number[2] : 0, of.label ? of.label[2] : 0), wanted = of.less[2] / 2 + 18 + box + 18 + of.more[2] / 2;
      if (Math.abs(apart(of) - wanted) > 1.5) out.push(`less and more are ${r(apart(of))} apart in ${whose}, and its number and the words under it make that ${r(wanted)}`);
    }
  }
  return out;
}
// The app's player stands as the classic app's does. Each of the two pages may
// be read a moment before it has drawn its next frame: asked until they agree.
const standsAs = (page, beside, appTop, message) => agree(async () => {
  const model = await classicPlayer(beside), found = differences(model, await appPlayer(page, appTop, model));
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
  const stands = message => standsAs(page, beside, appTop, message);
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
  await stands('counted as a timer, the page shows the length that the classic app shows');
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

  // ————— a tile under a finger —————
  // A tile is drawn a little smaller while it is pressed, and its figure and
  // its tick then stand between the screen's pixels. A picture whose edge is
  // smoothed there is a kind of drawing of its own, which the browser would
  // build at the first press of a visit, while the finger is down.
  const pressedTile = await tileOf(page, (await settledTiles(page))[0][0]).boundingBox();
  const itsPlace = { x: Math.round(pressedTile.x), y: Math.round(pressedTile.y), width: Math.round(pressedTile.width), height: Math.round(pressedTile.height) };
  const unpressed = await drawnFine(page, itsPlace), kindsBefore = (await kindsOfDrawing(page)).length;
  await page.mouse.move(pressedTile.x + pressedTile.width / 2, pressedTile.y + pressedTile.height - 18);
  await page.mouse.down();
  await expect.poll(async () => apart(await drawnFine(page, itsPlace), unpressed), { message: 'a tile is drawn smaller while it is pressed: this test can see a pressed tile' }).toBeGreaterThan(0.5);
  expect.soft((await kindsOfDrawing(page)).length - kindsBefore, 'a tile that is drawn smaller under a finger asks the browser for no new kind of drawing').toBe(0);
  // The press lifts beside the tile, which is no tap.
  await page.mouse.move(pressedTile.x + pressedTile.width / 2, pressedTile.y + pressedTile.height + 60, { steps: 3 });
  await page.mouse.up();
  await expect.poll(async () => apart(await drawnFine(page, itsPlace), unpressed), { message: 'lifted beside the tile, the press is no tap: the tile is drawn as before, and nothing has opened over it' }).toBe(0);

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
  // And how dark the darkest point of that line is, then and at rest: under
  // its veil a name is written paler, wherever on the line it stands. And
  // how far to the right of its place the name begins on its way: a name
  // that only fades in begins where it will stand.
  const nameMoves = async (locator, foot) => {
    await tap(page, locator);
    await go(64);
    const early = pixelsOf(await page.screenshot({ scale: 'css' }));
    const seen = foot ? await watch(foot, 46) : [];
    if (!foot) await go(1500);
    const rest = pixelsOf(await page.screenshot({ scale: 'css' })), line = await page.getByRole('heading').boundingBox();
    const light = ([red, green, blue]) => (red + green + blue) / 3;
    let moved = 0, all = 0, darkestEarly = 255, darkestAtRest = 255;
    for (let y = Math.ceil(line.y); y < Math.floor(line.y + line.height); y++) {
      for (let x = 20; x < page.viewportSize().width - 20; x++) {
        all++;
        if (!near(early.at(x, y), rest.at(x, y))) moved++;
        darkestEarly = Math.min(darkestEarly, light(early.at(x, y)));
        darkestAtRest = Math.min(darkestAtRest, light(rest.at(x, y)));
      }
    }
    // Where the line's ink begins, from the left: the first point that is not of the page's own colour.
    const ground = rest.at(4, Math.ceil(line.y));
    const begins = picture => {
      for (let x = 20; x < page.viewportSize().width - 20; x++) {
        for (let y = Math.ceil(line.y); y < Math.floor(line.y + line.height); y++) if (!near(picture.at(x, y), ground)) return x;
      }
      return null;
    };
    return { share: moved / all, foot: seen, ink: { early: Math.round(darkestEarly), atRest: Math.round(darkestAtRest) }, aside: begins(early) - begins(rest) };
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
  // The classic app's exercise fades in while it slides. Four frames into
  // its 220 ms the app's stands under about half of its veil: its name is
  // written much paler than at rest, which a slide alone would not do.
  expect.soft(slid.ink.atRest, 'at rest the name is written in the page\'s dark ink').toBeLessThan(80);
  expect.soft(slid.ink.early - slid.ink.atRest, `and it fades in as it comes: on its way the name's darkest point is ${slid.ink.early} of 255, at rest ${slid.ink.atRest}`).toBeGreaterThan(50);
  // And it comes from the right, from no further than the classic app's 26: a fade alone leaves the name where it will stand.
  expect.soft(slid.aside, 'on its way the name begins to the right of its place').toBeGreaterThan(5);
  expect.soft(slid.aside, 'by no more than the 26 that the classic app\'s exercise comes from').toBeLessThanOrEqual(26);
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
  const [one, two, three, four, five] = (await settledTiles(page)).map(tile => tile[0]);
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
  // A browser lets a page start its sound inside a touch, and a countdown
  // runs out by itself. So the tap that opened the player has woken the
  // sound: the app looks once a second while something counts down, and
  // what it saw is that sound runs before anything has chimed.
  const woken = await page.evaluate(() => globalThis.__exv2.values.effects || {});
  expect.soft([woken.sound, woken.chimes], 'the tap that opened the player has woken the sound, before anything chimed').toEqual(['running', 0]);
  // And at each of those looks it notes what the browser has answered to
  // the wish that the screen stay on: a test browser refuses, a phone holds
  // it, and neither says nothing while a countdown runs.
  const answered = /^(held|asking|refused \(.+\))$/;
  expect.soft(woken.screenWhileCounting && woken.screenWhileCounting.length, 'while the countdown runs the app notes what the browser answers to the wish that the screen stay on').toBeGreaterThan(0);
  for (const answer of woken.screenWhileCounting || []) expect.soft(answer, 'an answer of the browser\'s').toMatch(answered);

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

  // ————— the figure on a screen of its own, over a countdown —————
  // The figure of the exercise that counts down is opened on a screen of its
  // own. The countdown goes on under it, as the classic app's does: at its
  // end the sets are logged and the next exercise comes on, under the figure
  // of the one before, which stays on the screen until it is closed.
  const zoom = await button(page, 'View image full screen').boundingBox();
  await page.mouse.click(zoom.x + zoom.width / 2, zoom.y + zoom.height / 2);
  await beside.locator('#player .p-img').click();
  await go(250);
  const viewers = async () => [await classicViewer(beside), await appViewer(page, appTop)];
  let [model, shown] = await viewers();
  expect(viewersDiffer(model, shown).join(' · '), 'the figure of an exercise that counts down is shown on a screen of its own, as in the classic app').toBe('');
  expect(model && model.name, 'the classic app shows the figure of the exercise that is on').toBe(two);
  expect.soft(await quiet(page), 'under the figure the countdown is still not to be interrupted').toBe(false);
  // Three quarters of a second after a full second again, where the two apps show the same.
  await go(750);
  const left = seconds(words(await beside.locator('#pTime').textContent()));
  const [setsUnder, classicSetsUnder] = [await lengthOf(page, 'exv2.data.log'), await lengthOf(page, 'exercises.log')];
  await go(left * 1000);
  expect(await beside.locator('#player .p-name').textContent(), 'under its viewer the classic app has gone on to the next exercise when the countdown ran out').toBe(three);
  expect(await lengthOf(page, 'exv2.data.log') - setsUnder, 'under the figure the app has logged the sets of the exercise that ran out, as many as the classic app').toBe(await lengthOf(page, 'exercises.log') - classicSetsUnder);
  [model, shown] = await viewers();
  expect(viewersDiffer(model, shown).join(' · '), 'the figure stays on the screen as it was').toBe('');
  expect(model && model.name, 'in the classic app it is still the figure that was opened, of the exercise before').toBe(two);
  const screen = { x: 0, y: 0, width: page.viewportSize().width, height: page.viewportSize().height - appTop };
  expect.soft(apart(await drawnFine(page, { ...screen, y: appTop }), await drawnFine(beside, screen)), 'and the app still draws it: the figure of an exercise that has left the player is held for as long as it is on the screen').toBeLessThan(0.5);
  // The exercise that came on under the figure runs out as well. The figure
  // on the screen is then neither the player's nor the one before or after
  // it, which the player holds anyway: it is held because it is on the screen.
  const [setsUnderThree, classicSetsUnderThree] = [await lengthOf(page, 'exv2.data.log'), await lengthOf(page, 'exercises.log')];
  await go(seconds(words(await beside.locator('#pTime').textContent())) * 1000);
  expect(await beside.locator('#player .p-name').textContent(), 'under its viewer the classic app has gone on once more when that countdown ran out').toBe(four);
  expect(await lengthOf(page, 'exv2.data.log') - setsUnderThree, 'and the app has logged those sets as well, as many as the classic app').toBe(await lengthOf(page, 'exercises.log') - classicSetsUnderThree);
  [model, shown] = await viewers();
  expect(viewersDiffer(model, shown).join(' · '), 'the figure still stands on the screen as it was').toBe('');
  expect(model && model.name, 'and in the classic app it is still the figure that was opened, of the exercise two before').toBe(two);
  expect.soft(apart(await drawnFine(page, { ...screen, y: appTop }), await drawnFine(beside, screen)), 'and the app still draws it, two exercises on').toBeLessThan(0.5);
  const cross = [model.cross[0] + model.cross[2] / 2, model.cross[1] + model.cross[3] / 2];
  const covered = seconds(words(await beside.locator('#pTime').textContent()));
  await page.mouse.click(cross[0], cross[1] + appTop);
  await beside.mouse.click(cross[0], cross[1]);
  await go(1000);
  const under3 = await names();
  expect(under3.classic, 'closed by its cross, the classic app\'s viewer leaves the player on the exercise that came on under it').toBe(four);
  expect(under3.app, 'and so does the app\'s').toBe(four);
  const counting = await clocks();
  expect(counting.app, 'the countdown of that exercise has been running under the figure, as the classic app\'s has').toBe(counting.classic);
  expect(seconds(counting.app), 'a second on from what the classic app\'s player showed under its viewer a second ago').toBe(covered - 1);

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
  expect((await names()).app, 'that was the fifth exercise coming on').toBe(five);
  expect(moved.foot[0], 'the message that the sets are logged is there at the first look').not.toBe(without);
  expect(ways([without, ...moved.foot]), 'it is drawn in one way for as long as it is there: it does not fade over a countdown').toBe(2);
  expect(moved.foot.at(-1), 'and then it has gone').toBe(without);

  // ————— closed —————
  await context.clock.resume();
  // A figure at its full size is 2.4 MB of memory: the player holds the one that shows, the next and the one before.
  await expect.poll(async () => (await shellOf(page)).values.playerFigures.held, { message: 'with the fifth exercise on the screen, three figures are held at their full size and no more' }).toBe(3);
  await tap(page, button(page, 'Close'));
  for (const name of [one, two, three, four]) await expect(button(page, 'Undo today’s set of ' + name), 'closed, the tile of ' + name + ' is ticked').toHaveCount(1);
  expect.soft(await quiet(page), 'and nothing is running any more').toBe(true);
  await expect.poll(async () => (await shellOf(page)).values.playerFigures.held, { message: 'and no figure is held at its full size' }).toBe(0);
  // What the player did with sound and with the screen is on the Diagnostics screen, for a report from a phone.
  await until(page, () => !!globalThis.__exv2.values.effects && globalThis.__exv2.values.effects.chimes > 0);
  await openPanel(page);
  const panel = await panelText(page);
  expect.soft(panel, 'the chime at the end of the countdown').toMatch(/Chimes\s*\d+ chimes? · /);
  expect.soft(panel, 'and what the browser answered to the wish that the screen stay on').toMatch(/Screen kept on in a countdown\s*(held|asking|refused \()/);
  await closePanel(page);
  expect.soft((await shellOf(page)).errors, 'no errors in the shell').toEqual([]);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
  expect.soft(seen.foreign, 'no request left the origin').toEqual([]);
});

test('in a wide window the player is a card in the middle of the dimmed screen, as in the classic app, and on a phone its row of badges wraps whole where the classic app\'s is squeezed', async ({ context, page, server, seen, tmp }, info) => {
  test.setTimeout(240_000);
  const real = realBuild(tmp);
  await server.serve(real);
  await countKindsOfDrawing(page);
  page.setDefaultTimeout(20000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(server.v2);
  await started(page);
  const { beside, appTop } = await classicBeside(context, page, server);
  const stands = message => standsAs(page, beside, appTop, message);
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

  // ————— a page that was pushed starts at its top again —————
  // The classic app makes its card anew at every drawing: after Edit, after
  // Reps and Timer, and when another exercise comes on. A page that was
  // pushed up stands at its top again after each of them, and so does the
  // app's. A phone held on its side is low enough for the page to be pushed
  // far, and wide enough for the row of badges to be one row in both apps.
  await sized(568, 400);
  const pushedBy = () => beside.evaluate(() => Math.round(document.querySelector('#player .p-card').scrollTop));
  const bothPlayers = async () => [await classicPlayer(beside), await appPlayer(page, appTop, {})];
  const asFarDown = (model, app, name) => !!model[name] && !!app[name] && Math.abs(model[name][1] - app[name][1]) <= 2;
  const atItsTop = when => agree(async () => {
    const [model, app] = await bothPlayers(), pushed = await pushedBy();
    return [pushed === 0 && asFarDown(model, app, 'close') && asFarDown(model, app, 'figure'),
      JSON.stringify({ pushed, classic: [model.close, model.figure], app: [app.close, app.figure] })];
  }, when + ' the page stands at its top, as the classic app\'s does');
  // Both pages take a turn of the wheel a moment after it was sent, and the
  // app tells a screen reader of it a moment after that. So the classic
  // app's page is asked first how far it was pushed, and only a page that was
  // pushed is read: read before, it stands as the app is still told to
  // stand, and the two would agree about a page that neither has pushed yet.
  // The thing that is tapped next is asked for by name, and the wide button
  // under it, which the app is asked for last.
  const pushedToItsEnd = async next => {
    await page.mouse.move(284, appTop + 200);
    await page.mouse.wheel(0, 900);
    await beside.mouse.move(284, 200);
    await beside.mouse.wheel(0, 900);
    await agree(async () => {
      const pushed = await pushedBy();
      if (pushed <= 100) return [false, 'the classic app\'s page is pushed by ' + pushed];
      const [model, app] = await bothPlayers();
      return [asFarDown(model, app, next) && asFarDown(model, app, 'done'),
        JSON.stringify({ pushed, classic: [model[next], model.done], app: [app[next], app.done] })];
    }, 'pushed to its end, the page ends where the classic app\'s ends');
  };
  await atItsTop('in a low window');
  for (const [when, next, classicThing, appThing] of [
    ['after Edit', 'edit', '[data-p="edit"]', () => button(page, 'Edit weight, reps and timer')],
    ['after Timer', 'timer', '[data-mode="time"]', () => tab(page, 'Timer')],
    ['after Reps', 'reps', '[data-mode="reps"]', () => tab(page, 'Reps')],
    ['after the end of editing', 'edit', '[data-p="edit"]', () => button(page, 'Finish editing')],
    ['when the next exercise has come on', 'done', '.p-card > .donebtn', () => page.getByRole('button', { name: /^Done( early)?$/ })],
  ]) {
    await pushedToItsEnd(next);
    await onBoth(page, beside, classicThing, appThing());
    await atItsTop(when);
  }

  await tap(page, button(page, 'Close'));
  await expect(page.getByRole('heading', { name: sided, exact: true })).toHaveCount(0);
  await beside.click('#player .p-top [data-p="close"]');
  await expect(beside.locator('#player')).toBeHidden();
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
  // The card throws a shadow, as the tab bar does, and a shadow is one kind of drawing however wide it falls.
  const kinds = await kindsOfDrawing(page);
  expect.soft(kinds.length, 'as a card, in a wide window and in small ones, the player asked the browser for no kind of drawing beyond the five: ' + JSON.stringify(kinds.map(Math.round))).toBeLessThanOrEqual(5);
  expect.soft((await shellOf(page)).errors, 'no errors in the shell').toEqual([]);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

// ————— the figure on a screen of its own —————
//
// A tap on the player's figure shows the figure alone, and what a finger,
// two fingers, a mouse and the wheel do to it there is the core's (Viewer),
// which is held to the classic app's code case by case. What is held here is
// the screen: that it hands on what the browser sends, draws what the core
// says, and holds on to a finger as the classic app's page does. So the
// classic app's own viewer is open beside the app's, both get the same
// fingers through the browser's own input at the same moments of one clock,
// and after every step the two are asked where the figure's box is. The app
// says that as it tells a screen reader of the figure.

// What stands in the classic app's viewer, or null while it is closed: where
// the browser says the figure's box and the cross are, and what each is called.
const classicViewer = page => page.evaluate(() => {
  const viewer = document.getElementById('viewer');
  if (viewer.hidden) return null;
  const box = element => { const b = element.getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; };
  const figure = viewer.querySelector('img'), cross = viewer.querySelector('.v-close');
  return { figure: box(figure), name: figure.alt, cross: box(cross), says: cross.getAttribute('aria-label') };
});
// The same of the app's, as a screen reader is told it, from the top of the
// app's own box. While the viewer is open the app tells of the figure and of
// one cross, the viewer's, and of nothing under them.
async function appViewer(page, appTop) {
  const app = page.locator('#app');
  const read = locator => locator.evaluateAll(elements => elements.map(element => { const b = element.getBoundingClientRect(); return [[b.left, b.top, b.width, b.height], element.getAttribute('aria-label')]; }));
  const figures = await read(app.getByRole('img')), crosses = await read(button(app, 'Close'));
  if (!figures.length) return null;
  const from = ([x, y, w, h]) => [x, y - appTop, w, h];
  return { figures: figures.length, crosses: crosses.length, figure: from(figures[0][0]), name: figures[0][1], cross: crosses.length ? from(crosses[0][0]) : null, says: crosses.length ? crosses[0][1] : null };
}
// Where the two viewers differ. A box is the same when no edge of it is more
// than a point off: the app draws on whole points of the screen.
function viewersDiffer(model, app) {
  const r = n => Math.round(n * 10) / 10, box = b => b ? b.map(r).join(' ') : 'none';
  if (!model || !app) return !model === !app ? [] : [`the viewer is ${app ? 'open' : 'closed'}, and the classic app's is ${model ? 'open' : 'closed'}`];
  const out = [], off = (a, b) => !a || !b || a.some((n, i) => Math.abs(n - b[i]) > 1);
  if (app.figures !== 1 || app.crosses !== 1) out.push(`a screen reader is told of ${app.figures} figures and ${app.crosses} crosses`);
  if (off(model.figure, app.figure)) out.push(`the figure's box is ${box(app.figure)}, in the classic app ${box(model.figure)}`);
  if (off(model.cross, app.cross)) out.push(`the cross's box is ${box(app.cross)}, in the classic app ${box(model.cross)}`);
  if (model.name !== app.name) out.push(`the figure is called "${app.name}", in the classic app "${model.name}"`);
  if (model.says !== app.says) out.push(`the cross is called "${app.says}", in the classic app "${model.says}"`);
  return out;
}
// How far apart two pictures of one size are: the mean difference of a
// point's colour, of 255, over the points that `counts` lets in. Two
// renderers draw the edge of a shape and the fall of a shadow a little
// differently, which comes to a few tenths. A shape that is missing, of
// another colour or a point aside comes to more, and how much more the
// viewer's test asks the classic app's own page each time.
function apart(one, other, counts = null) {
  let sum = 0, points = 0;
  for (let y = 0; y < one.height; y++) for (let x = 0; x < one.width; x++) {
    if (counts && !counts(x, y)) continue;
    const a = one.at(x, y), b = other.at(x, y);
    sum += Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
    points++;
  }
  return Math.round(sum / (3 * points) * 100) / 100;
}
// A part of the page as it is drawn, every pixel of the screen.
const drawnFine = async (page, clip) => pixelsOf(await page.screenshot({ clip }));
// What stands in such a picture of the round button with the cross. `middle`
// and `radius` are the button's, in pixels of the picture, `dense` is how
// many pixels a point of the page has each way, `card` is the colour of the
// button and `ink` the cross's.
//   ring   the colour in the ring around the button, half a point inside its
//          edge, straight left, right, above and below of the middle
//   disc   the colour of the button between its ring and the cross, likewise
//   mass   how much the cross is drawn with, in pixels of full ink
//   across, down   where the middle of that ink is
function crossButton(picture, [cx, cy], radius, dense, card, ink) {
  const four = far => [[-far, 0], [far - 1, 0], [0, -far], [0, far - 1]].map(([dx, dy]) => picture.at(Math.floor(cx + dx), Math.floor(cy + dy)));
  const full = card.reduce((sum, value, i) => sum + value - ink[i], 0), half = 12 * dense;
  let mass = 0, across = 0, down = 0;
  for (let y = Math.floor(cy - half); y < cy + half; y++) for (let x = Math.floor(cx - half); x < cx + half; x++) {
    const here = picture.at(x, y), weight = Math.min(1, Math.max(0, card.reduce((sum, value, i) => sum + value - here[i], 0) / full));
    mass += weight; across += weight * (x + 0.5); down += weight * (y + 0.5);
  }
  return { ring: four(radius - dense / 2), disc: four(Math.round(radius * 0.68)), mass: Math.round(mass * 10) / 10, across: Math.round(across / mass * 100) / 100, down: Math.round(down / mass * 100) / 100 };
}
// The pointer that the page shows over the app, where a mouse is over it.
const pointerOver = page => page.evaluate(() => {
  const host = [...document.querySelectorAll('#app *')].find(element => element.shadowRoot);
  return getComputedStyle(host.shadowRoot.querySelector('canvas')).cursor;
});

// The app and the classic app side by side for a test of the viewer: on one
// clock, which the test stops and moves, and under the same hands, which are
// a mouse, the wheel, and fingers through the browser's own input.
// The app's canvas has taken the size of a window that was changed: so many
// points across and down. It does so at the browser's next frame, which is
// none of a clock's that a test moves.
const canvasSized = (page, width, height) => until(page, ([across, down]) => {
  const canvas = [...document.querySelectorAll('#app *')].find(element => element.shadowRoot).shadowRoot.querySelector('canvas');
  return canvas.width === across * devicePixelRatio && canvas.height === down * devicePixelRatio;
}, [width, height]);
// A page that counts the touches it hears, and a touch that is sent to it
// and waited for until the page has heard it. The count is taken where a
// touch arrives first, so whatever the page does with the touch is done in
// the same step. A finger is counted as a pointer as well as a touch: the
// lift of a finger whose element has left the screen under it (the classic
// app's viewer, closed by a wait that ran out) arrives as a pointer alone.
const hearsTouches = of => of.evaluate(() => {
  globalThis.__touchesHeard = 0;
  // The pointer of every finger that is down, in the order in which they came down.
  globalThis.__fingersDown = [];
  const count = () => { globalThis.__touchesHeard++; };
  for (const kind of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) addEventListener(kind, count, { capture: true, passive: true });
  for (const kind of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
    addEventListener(kind, event => {
      if (event.pointerType !== 'touch') return;
      count();
      if (kind === 'pointerdown') globalThis.__fingersDown.push(event.pointerId);
      else if (kind !== 'pointermove') globalThis.__fingersDown = globalThis.__fingersDown.filter(id => id !== event.pointerId);
    }, { capture: true, passive: true });
  }
});
async function heard(of, send) {
  const before = await of.evaluate(() => globalThis.__touchesHeard);
  await send();
  await until(of, count => globalThis.__touchesHeard > count, before, 10000);
}
async function twoViewers(context, page, server) {
  const { beside, appTop } = await classicBeside(context, page, server);
  const sized = () => ({ width: page.viewportSize().width, height: page.viewportSize().height - appTop });
  const stop = async () => context.clock.pauseAt(await page.evaluate(() => Date.now() + 100));
  const go = ms => context.clock.runFor(ms);
  // The two viewers after a step, a moment later: the app tells a screen
  // reader of a frame a tenth of a second after it has drawn it.
  const both = async (rest = 200) => {
    await go(rest);
    return [await classicViewer(beside), await appViewer(page, appTop)];
  };
  const same = async (message, rest) => {
    const [model, app] = await both(rest);
    expect(viewersDiffer(model, app).join(' · '), message).toBe('');
    return model;
  };
  // A window of another size for both: the classic app's, and the app's box
  // under the shell's bar. The app's canvas takes a new size at the browser's
  // next frame, which is none of the clock's that the test moves: that it has
  // is waited for.
  const resize = async (width, height, classicToo = true) => {
    await page.setViewportSize({ width, height: height + appTop });
    if (classicToo) await beside.setViewportSize({ width, height });
    await canvasSized(page, width, height);
  };
  // A mouse, on both pages alike.
  const click = async (x, y) => { await page.mouse.click(x, y + appTop); await beside.mouse.click(x, y); };
  const drag = async (fromX, fromY, toX, toY) => {
    for (const [of, top] of [[page, appTop], [beside, 0]]) {
      await of.mouse.move(fromX, fromY + top);
      await of.mouse.down();
      await of.mouse.move(toX, toY + top, { steps: 5 });
      await of.mouse.up();
    }
  };
  const wheel = async (x, y, turn, ctrl) => {
    for (const [of, top] of [[page, appTop], [beside, 0]]) {
      await of.mouse.move(x, y + top);
      if (ctrl) await of.keyboard.down('Control');
      await of.mouse.wheel(0, turn);
      if (ctrl) await of.keyboard.up('Control');
    }
  };
  // A finger, as a touch screen sends it, through the browser's own input.
  // Every touch tells the browser a time of its own, a second after the
  // one before: a swipe that ended fast would be a flick to Chromium, and
  // it gives no click to the tap after one (tests/chromium-touch.cjs),
  // which the classic app's cross and figure wait for.
  //
  // And every touch is heard by its page before the next thing happens. The
  // browser does not wait for a page to take a move of a finger where the
  // page has no say in what the browser does with it, and the classic app's
  // viewer asks the browser to do nothing with a finger: such a move is
  // handed to the page at the browser's next frame. On a slow machine the
  // viewer was read before that frame, and was as the move before had left
  // it (docs/rewrite/M3.md, "A finger's move that the page had not heard").
  const devtools = [[await context.newCDPSession(page), appTop, page], [await context.newCDPSession(beside), 0, beside]];
  for (const of of [page, beside]) await hearsTouches(of);
  const fingers = new Map();
  let stamp = Date.now() / 1000;
  const touch = async (type, points) => {
    stamp += 1;
    for (const [session, top, of] of devtools) await heard(of, () => session.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([id, [x, y]]) => ({ id, x, y: y + top })), timestamp: stamp }));
  };
  const down = async (finger, x, y) => { fingers.set(finger, [x, y]); await touch('touchStart', [...fingers]); };
  const move = async (finger, x, y) => { fingers.set(finger, [x, y]); await touch('touchMove', [...fingers]); };
  const lift = async finger => { const at = fingers.get(finger); fingers.delete(finger); await touch('touchEnd', [[finger, at]]); };
  const fingerTap = async (x, y) => { await down(1, x, y); await lift(1); };
  // A finger that presses harder where it is. A phone tells a page of that
  // as a move of no length. Chromium tells a page nothing of it through its
  // own input, whatever force or size the touch is given
  // (tests/chromium-touch.cjs). So this one event is said in the browser's
  // place: a move of the finger's own pointer, where the finger is, to what
  // hears the viewer's pointers on each page.
  const harder = async finger => {
    const [x, y] = fingers.get(finger), nth = [...fingers.keys()].indexOf(finger);
    for (const [, top, of] of devtools) {
      await heard(of, () => of.evaluate(([nth, x, y]) => {
        const host = [...document.querySelectorAll('#app *')].find(element => element.shadowRoot);
        const hears = host ? host.shadowRoot.querySelector('canvas') : document.getElementById('viewer');
        hears.dispatchEvent(new PointerEvent('pointermove', { pointerId: globalThis.__fingersDown[nth], pointerType: 'touch', clientX: x, clientY: y, pressure: 0.8, bubbles: true, composed: true }));
      }, [nth, x, y + top]));
    }
  };

  // As each is drawn: the whole of the screen, every pixel of it. A picture
  // that the browser has made smaller says less: it makes a canvas smaller
  // in another way than a page, and that alone came to ten times what the
  // two differ by. And what a mistake comes to in the measure of `apart`,
  // which the classic app's own page says: its figure a point aside.
  const wholeOf = (of, top) => drawnFine(of, { x: 0, y: top, ...sized() });
  const classicWith = async (css, picture) => {
    const tag = await beside.addStyleTag({ content: css });
    try { return await picture(); } finally { await tag.evaluate(element => element.remove()); }
  };
  const figuresApart = async () => apart(await wholeOf(page, appTop), await wholeOf(beside, 0));
  const aPointAside = async () => apart(await classicWith('#viewer img { position: relative; left: 1px; }', () => wholeOf(beside, 0)), await wholeOf(beside, 0));
  // The corner with the cross, every pixel of the screen: the round button,
  // its ring, the cross in it and the shadow it throws. `cross` is the box of
  // the classic app's. The answer is what is wrong with the app's, and how
  // far apart the two shadows are beside what half a shadow comes to.
  const CORNER = 66;
  const crossesApart = async cross => {
    const dense = await page.evaluate(() => devicePixelRatio), width = sized().width;
    const cornerOf = (of, top) => drawnFine(of, { x: width - CORNER, y: top, width: CORNER, height: CORNER });
    const middle = [(cross[0] + cross[2] / 2 - (width - CORNER)) * dense, (cross[1] + cross[3] / 2) * dense], radius = cross[2] / 2 * dense;
    const [card, line, ink] = (await beside.evaluate(() => { const style = getComputedStyle(document.querySelector('#viewer .v-close')); return [style.backgroundColor, style.borderTopColor, style.color]; })).map(rgb);
    const [appCorner, classicCorner] = [await cornerOf(page, appTop), await cornerOf(beside, 0)];
    const [app, classic] = [appCorner, classicCorner].map(picture => crossButton(picture, middle, radius, dense, card, ink));
    const allNear = (colours, colour) => colours.every(one => near(one, colour));
    expect(allNear(classic.ring, line) && allNear(classic.disc, card) && classic.mass > 100, 'this test finds the classic app\'s round button, its ring and its cross where it looks for them: ' + JSON.stringify(classic)).toBe(true);
    const wrong = [];
    if (!allNear(app.ring, line)) wrong.push(`the ring around the cross is ${JSON.stringify(app.ring)}, in the classic app ${line}`);
    if (!allNear(app.disc, card)) wrong.push(`the round button is ${JSON.stringify(app.disc)}, in the classic app ${card}`);
    if (Math.abs(app.mass / classic.mass - 1) >= 0.05) wrong.push(`the cross is drawn with ${app.mass} pixels of ink, the classic app's with ${classic.mass}: it is not as long or not as thick`);
    // The test browser lays the classic app's page out on whole points, which
    // puts its cross half a point from the middle of its button. The app's
    // stands in the middle, as the classic app's does on a screen that has
    // two pixels to the point.
    if (Math.max(Math.abs(app.across - classic.across), Math.abs(app.down - classic.down)) > 0.75 * dense) wrong.push(`the middle of the cross is at ${app.across} ${app.down}, in the classic app at ${classic.across} ${classic.down}`);
    // The shadow is what is drawn beyond the button.
    const beyond = (x, y) => Math.hypot(x + 0.5 - middle[0], y + 0.5 - middle[1]) > radius + dense;
    const halfTheShadow = apart(await classicWith('.v-close { box-shadow: 0 2px 10px rgba(0, 0, 0, 0.09) !important; }', () => cornerOf(beside, 0)), classicCorner, beyond);
    return { wrong, shadow: apart(appCorner, classicCorner, beyond), halfTheShadow };
  };
  return { beside, appTop, sized, stop, go, both, same, resize, click, drag, wheel, down, move, lift, harder, fingerTap, figuresApart, aPointAside, crossesApart };
}
// ————— the keypad —————
// The keypad as a screen reader is told it, or null while there is none:
// what it asks, the number as far as it is typed, and each key by its name
// with its box, from the top of the app's own box, and whether it is dimmed.
const appKeypad = (page, appTop) => page.locator('#app').getByRole('dialog').evaluateAll((dialogs, appTop) => {
  if (!dialogs.length) return null;
  const box = element => { const b = element.getBoundingClientRect(); return [b.left, b.top - appTop, b.width, b.height]; };
  const dialog = dialogs[0], keys = {}, numbers = [...dialog.querySelectorAll('[aria-live]')];
  for (const key of dialog.querySelectorAll('[role="button"]')) {
    const name = key.getAttribute('aria-label') || key.textContent.trim();
    if (keys[name]) throw new Error('the keypad has two keys called ' + name);
    keys[name] = { at: box(key), dimmed: key.getAttribute('aria-disabled') === 'true' };
  }
  return {
    keypads: dialogs.length, asks: dialog.getAttribute('aria-label'), modal: dialog.getAttribute('aria-modal'),
    headings: [...dialog.querySelectorAll('[role="heading"]')].map(heading => heading.textContent.trim()),
    number: numbers.map(number => number.textContent.trim()).join(' | '), told: numbers.map(number => number.getAttribute('aria-live')).join(' | '),
    numberAt: numbers.length ? box(numbers[0]) : null, at: box(dialog), keys,
  };
}, appTop);
const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
const KEYS = [...DIGITS, 'Decimal point', 'Delete'];
// What is wrong with where the keypad stands in a window of `size`, the
// app's own box. The classic app has no keypad to hold it to, so it is held
// to what a keypad is for: all of it is on the screen and within its card,
// no key lies on another, each is large enough for a finger (44 each way,
// and no lower than 40 where the window is low), and the keys stand as on a
// telephone, four rows of three. `under` is how far its card ends above the
// bottom edge, where that is said. `how` is 'foot' for a phone (the card at
// the foot of the screen, as wide as the screen but for 12 at either side
// and 400 at most, the number over the keys and Cancel and OK under them),
// 'low' for the same in a window that is low, 'beside' for a low window that
// is wide enough for the keys to stand beside the number, and 'middle' for a
// wide one.
function keysDiffer(board, size, under, how = 'foot') {
  if (!board) return ['there is no keypad'];
  const wrong = [], r = n => Math.round(n * 10) / 10, [left, top, width, height] = board.at, names = Object.keys(board.keys);
  const right = left + width, bottom = top + height, off = (a, b) => Math.abs(a - b) > 1;
  if (left < 0 || top < 0 || right > size.width || bottom > size.height) wrong.push(`the card (${board.at.map(r).join(' ')}) is not on a screen of ${size.width} by ${size.height}`);
  if (off(left + width / 2, size.width / 2)) wrong.push(`the card's middle is ${r(left + width / 2)} across, and the screen's ${size.width / 2}`);
  if (under !== null && off(size.height - bottom, under)) wrong.push(`the card ends ${r(size.height - bottom)} above the bottom edge, not ${under}`);
  const side = Math.max(12, (size.width - 400) / 2);
  if ((how === 'foot' || how === 'low') && (off(left, side) || off(size.width - right, side))) wrong.push(`the card is ${r(left)} and ${r(size.width - right)} from the sides, not ${side}`);
  if (how === 'middle' && off(top + height / 2, size.height / 2)) wrong.push(`the card's middle is ${r(top + height / 2)} down, and the screen's ${size.height / 2}`);
  const within = ([x, y, w, h]) => x >= left + 15 && y >= top + 15 && x + w <= right - 15 && y + h <= bottom - 15;
  for (const name of names) if (!within(board.keys[name].at)) wrong.push(`${name} is not within the card`);
  if (!board.numberAt || !within(board.numberAt)) wrong.push('the number is not within the card');
  for (const name of names) {
    const [, , w, h] = board.keys[name].at, least = how === 'beside' || how === 'low' ? 40 : 44;
    if (w < 44 || h < least) wrong.push(`${name} is ${r(w)} by ${r(h)}: too small for a finger`);
  }
  const overlap = (a, b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) if (overlap(board.keys[names[i]].at, board.keys[names[j]].at)) wrong.push(`${names[i]} and ${names[j]} lie on each other`);
  for (const name of names) if (board.numberAt && overlap(board.keys[name].at, board.numberAt)) wrong.push(`${name} lies on the number`);
  const rows = [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['Decimal point', '0', 'Delete']].map(row => row.map(name => board.keys[name].at));
  rows.forEach((row, i) => {
    if (row.some(key => off(key[1], row[0][1]) || off(key[3], row[0][3]))) wrong.push(`row ${i + 1} of the keys is not one row`);
    if (!(row[0][0] + row[0][2] <= row[1][0] && row[1][0] + row[1][2] <= row[2][0])) wrong.push(`row ${i + 1} of the keys is not in its order`);
    if (i && row.some((key, column) => off(key[0], rows[0][column][0]) || off(key[2], rows[0][column][2]))) wrong.push(`row ${i + 1} of the keys does not stand under the first`);
    if (i && row[0][1] < rows[i - 1][0][1] + rows[i - 1][0][3]) wrong.push(`row ${i + 1} of the keys is not under row ${i}`);
  });
  const [cancel, ok] = [board.keys.Cancel.at, board.keys.OK.at], [firstKey, lastKey] = [rows[0][0], rows[3][2]];
  if (off(cancel[1], ok[1]) || cancel[0] + cancel[2] > ok[0]) wrong.push('Cancel and OK are not side by side, OK to the right');
  if (board.numberAt) {
    if (how === 'beside') {
      if (firstKey[0] < board.numberAt[0] + board.numberAt[2] || firstKey[0] < ok[0] + ok[2]) wrong.push('the keys do not stand beside the number and the two buttons');
      if (cancel[1] < board.numberAt[1] + board.numberAt[3]) wrong.push('Cancel and OK are not under the number');
    } else {
      if (firstKey[1] < board.numberAt[1] + board.numberAt[3]) wrong.push('the keys are not under the number');
      if (cancel[1] < lastKey[1] + lastKey[3]) wrong.push('Cancel and OK are not under the keys');
    }
  }
  return wrong;
}
// A colour that the classic app's page names, as its browser works it out.
const classicColour = async (beside, name) => rgb(await beside.evaluate(name => {
  const probe = document.body.appendChild(document.createElement('i'));
  probe.style.color = `var(${name})`;
  const colour = getComputedStyle(probe).color;
  probe.remove();
  return colour;
}, name));

const isOpen = model => model !== null, isClosed = model => model === null;
const wide = model => Math.round(model.figure[2]);

// Fingers need a screen that takes them.
test.describe('on a touch screen', () => {
  test.use({ hasTouch: true });

  test('a tap on the player\'s figure shows it on a screen of its own, and a mouse, the wheel, one finger and two do to it there what they do in the classic app', async ({ context, page, server, seen, tmp }, info) => {
    test.setTimeout(300_000);
    const real = realBuild(tmp);
    await server.serve(real);
    await countKindsOfDrawing(page);
    page.setDefaultTimeout(20000);
    // The clock of both pages is the test's, as in the test of the countdown:
    // the viewer waits 300 ms after a tap to see whether a second one follows.
    await context.clock.install();
    await page.goto(server.v2);
    await started(page);
    const { beside, appTop, sized, stop, go, same, click, drag, wheel, down, move, lift, harder, fingerTap, figuresApart, aPointAside, crossesApart } = await twoViewers(context, page, server);
    const size = sized();
    const shot = async name => info.attach(name, { body: await page.screenshot(), contentType: 'image/png' });
    // The moment itself, where a tenth of a second is too long to wait: what
    // the app has on the screen two frames later, as it is drawn, and whether
    // the classic app's viewer is open. The app has the player on the screen
    // when a point of the wide button at its foot is in that button's colour.
    let playerShows = null;
    const now = async () => {
      await go(34);
      return { app: (await playerShows()) ? 'closed' : 'open', classic: (await classicViewer(beside)) ? 'open' : 'closed' };
    };
    const OPEN = { app: 'open', classic: 'open' }, CLOSED = { app: 'closed', classic: 'closed' };
    // The browser itself zooms a page under two fingers that move apart, this
    // test browser as well (it does so on an empty page), unless the page
    // takes each move for its own. The app's page is not zoomed.
    const pageZoom = () => page.evaluate(() => [visualViewport.scale, visualViewport.width]);
    const unzoomed = [1, size.width];
    // A turn of the wheel with ctrl held is a browser's sign to zoom the page
    // as well. This test browser zooms no page at it, so what is held is that
    // the page takes the turn for its own, as the classic app's does.
    for (const of of [page, beside]) await of.evaluate(() => { globalThis.__turns = []; addEventListener('wheel', event => globalThis.__turns.push((event.ctrlKey ? 'with ctrl' : 'plain') + (event.defaultPrevented ? ', taken' : ', left to the browser'))); });
    const turns = async of => of.evaluate(() => globalThis.__turns.splice(0));

    // ————— the player, and its figure decoded —————
    const first = (await settledTiles(page))[0][0];
    await beside.locator('.gcard .g-name').first().click();
    await open(page, first);
    await expect.poll(async () => ((await shellOf(page)).values.playerFigures || {}).held, { message: 'the player holds its figure at its full size' }).toBeGreaterThanOrEqual(1);
    await stop();
    await go(600);
    const kinds = (await kindsOfDrawing(page)).length;
    const done = await button(page, 'Done').boundingBox();
    const accent = rgb(await beside.evaluate(() => getComputedStyle(document.querySelector('#player .p-card > .donebtn')).backgroundColor));
    playerShows = async () => near((await drawn(page, { x: Math.round(done.x + 12), y: Math.round(done.y + done.height / 2), width: 1, height: 1 })).at(0, 0), accent);
    expect(await now(), 'the player is on the screen, and this test can tell').toEqual(CLOSED);
    const figure = async () => { const box = await button(page, 'View image full screen').boundingBox(); return [Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2 - appTop)]; };
    const [figureX, figureY] = await figure();
    expect.soft(await (async () => { await page.mouse.move(figureX, figureY + appTop); await go(50); return pointerOver(page); })(), 'over the player\'s figure the pointer is the classic app\'s magnifying glass')
      .toBe(await beside.evaluate(() => getComputedStyle(document.querySelector('#player .p-img')).cursor));

    // ————— opened by a mouse —————
    await click(figureX, figureY);
    // The clock goes on by less than a frame at a time until the figure's
    // screen is there, and that frame is kept: the figure has to be in it,
    // and not come one frame later.
    for (let steps = 0; steps < 30 && await playerShows(); steps++) await go(4);
    const firstFrame = await drawnFine(page, { x: 0, y: appTop, ...size });
    let model = await same('a tap on the figure shows it on a screen of its own: as large as the window lets it be and in its middle, with the cross where the classic app has it');
    expect.soft(apart(firstFrame, await drawnFine(page, { x: 0, y: appTop, ...size })), 'the first frame of the figure\'s screen has the figure in it, as it stands from then on').toBeLessThan(0.3);
    expect(isOpen(model), 'the classic app opens its viewer at a tap on the figure: this test can see one').toBe(true);
    expect(model.name, 'and calls the picture by the exercise\'s name').toBe(first);
    for (const name of ['Done', 'View image full screen', 'Edit weight, reps and timer']) await expect.soft(button(page, name), 'a screen reader is told of nothing under the figure: ' + name).toHaveCount(0);
    await expect.soft(page.getByRole('heading'), 'nor of the exercise\'s name').toHaveCount(0);
    await page.mouse.move(100, appTop + 650);
    await go(50);
    expect.soft(await pointerOver(page), 'over the figure\'s screen the pointer is a magnifying glass, as in the classic app').toBe(await beside.evaluate(() => getComputedStyle(document.getElementById('viewer')).cursor));
    // As it is drawn, beside what a mistake comes to: each is held to under half of that.
    const looks = { fit: await figuresApart(), aside: await aPointAside(), ...await crossesApart(model.cross) };
    expect(looks.aside, 'this test can tell a figure that stands a point aside: ' + JSON.stringify(looks)).toBeGreaterThan(0.8);
    expect(looks.halfTheShadow, 'and a round button that throws half the shadow: ' + JSON.stringify(looks)).toBeGreaterThan(0.8);
    expect.soft(looks.fit, 'the figure as it fits is drawn as the classic app draws it: ' + JSON.stringify(looks)).toBeLessThan(looks.aside / 2.5);
    expect.soft(looks.wrong, 'the cross in its round button is drawn as the classic app draws it').toEqual([]);
    expect.soft(looks.shadow, 'and the button throws the classic app\'s shadow: ' + JSON.stringify(looks)).toBeLessThan(looks.halfTheShadow / 2.5);
    await shot('1-figure');

    // ————— a double click, a drag, a single click on a zoomed figure —————
    await click(250, 300);
    await go(100);
    await click(250, 300);
    model = await same('two taps within 300 ms zoom to two and a half times, on the spot under the pointer');
    expect(wide(model), 'the classic app zooms at a double tap: this test can see a zoom').toBe(Math.round(size.width * 2.5));
    await page.mouse.move(100, appTop + 650);
    await go(50);
    expect.soft(await pointerOver(page), 'over a zoomed figure the pointer is a hand, as in the classic app').toBe(await beside.evaluate(() => getComputedStyle(document.getElementById('viewer')).cursor));
    expect.soft(await figuresApart(), 'the zoomed figure is drawn as the classic app draws it').toBeLessThan(looks.aside / 2.5);
    await shot('2-zoomed');
    await drag(250, 300, 150, 380);
    const dragged = await same('a zoomed figure follows a drag');
    expect(dragged.figure[0], 'the classic app\'s figure follows a drag: this test can see one').toBeLessThan(model.figure[0] - 50);
    await drag(20, 400, 380, 400);
    await drag(20, 400, 380, 400);
    model = await same('and goes no further than its own edge');
    expect(Math.round(model.figure[0]), 'the classic app holds a zoomed figure at its edge').toBe(0);
    await click(200, 500);
    await same('a single tap on a zoomed figure: nothing yet');
    model = await same('and nothing once 300 ms have passed: a zoomed figure is not closed by a tap');
    expect(isOpen(model), 'the classic app keeps a zoomed figure open at a single tap').toBe(true);
    await click(200, 500);
    await go(100);
    await click(200, 500);
    model = await same('two taps on a zoomed figure put it back as it fits');
    expect(wide(model), 'the classic app zooms out at a double tap').toBe(size.width);

    // ————— the wheel —————
    for (const of of [page, beside]) await turns(of);
    await wheel(100, 250, -90, true);
    model = await same('the wheel with ctrl held zooms about the pointer, which is how two fingers spreading on a trackpad arrive', 400);
    expect(wide(model), 'the classic app zooms at a turn of the wheel with ctrl held: this test can see one').toBeGreaterThan(size.width + 50);
    expect(await turns(beside), 'the classic app takes that turn for its own, so that the browser does not zoom the page at it').toEqual(['with ctrl, taken']);
    expect.soft(await turns(page), 'and so does the app').toEqual(['with ctrl, taken']);
    await wheel(300, 500, 60, false);
    await same('the wheel without ctrl does nothing', 400);
    await wheel(100, 250, 400, true);
    model = await same('and turned back with ctrl held, the figure is as it fits again', 400);
    expect(wide(model), 'the classic app zooms out at a turn back').toBe(size.width);

    // ————— a single tap closes, once 300 ms have passed —————
    await click(200, 650);
    await go(250);
    expect(await now(), 'a single tap on a figure that fits: a little under 300 ms later it is still there, as in the classic app, which waits to see whether a second tap follows').toEqual(OPEN);
    await go(16);
    expect(await now(), 'and 300 ms after the tap it is gone, as in the classic app').toEqual(CLOSED);
    model = await same('a screen reader is told so');
    expect(isClosed(model)).toBe(true);
    await expect(button(page, 'Done'), 'and is told of the player again').toHaveCount(1);
    await standsAs(page, beside, appTop, 'the player under the figure is as it was: no tap and no turn of the wheel reached it');

    // ————— a press that comes after the wait, before the app has come back for it —————
    // The wait after a tap is the core's, which keeps no timer: the screen
    // comes back for it with a timer of the page. A page that was busy hears
    // of a press after the wait has run out and before that timer. The screen
    // asks the core about the wait before it looks at what has arrived, so
    // the figure's screen is closed from that moment on, and not from the
    // moment the press lifts or the timer comes: here the press is on the
    // cross and stays down. The classic app's timer has no such moment to be
    // asked in, so the app is asked alone: its clock is set on and no timer
    // fires.
    await click(figureX, figureY);
    model = await same('opened again');
    expect(isOpen(model)).toBe(true);
    await page.mouse.click(200, appTop + 650);
    await go(100);
    await context.clock.setSystemTime(await page.evaluate(() => Date.now() + 400));
    await page.mouse.move(model.cross[0] + model.cross[2] / 2, model.cross[1] + model.cross[3] / 2 + appTop);
    await page.mouse.down();
    expect(await now(), 'a press on the cross that arrives 500 ms after a tap, before the app has come back for the wait, finds the figure\'s screen closed: it is gone while the button is still down (the classic app\'s was not tapped)').toEqual({ app: 'closed', classic: 'open' });
    await page.mouse.up();
    await page.mouse.click(figureX, figureY + appTop);
    model = await same('the figure is opened again and stays, as it stands in the classic app, where it was open all the while', 400);
    expect(isOpen(model)).toBe(true);

    // ————— the cross —————
    const [crossX, crossY] = [model.cross[0] + model.cross[2] / 2, model.cross[1] + model.cross[3] / 2];
    // A press on the cross that lifts beside it is no tap on the cross and none on the figure.
    for (const [of, top] of [[page, appTop], [beside, 0]]) {
      await of.mouse.move(crossX, crossY + top);
      await of.mouse.down();
      await of.mouse.move(crossX - 120, crossY + 150 + top, { steps: 4 });
      await of.mouse.up();
    }
    model = await same('a press on the cross that lifts beside it closes nothing, at once or 300 ms later, as in the classic app', 400);
    expect(isOpen(model), 'the classic app keeps its viewer open when a press on its cross lifts elsewhere').toBe(true);
    await down(1, crossX, crossY);
    await move(1, crossX - 60, crossY + 80);
    await move(1, crossX - 120, crossY + 150);
    await lift(1);
    model = await same('and so with a finger that comes down on the cross and lifts beside it', 400);
    expect(isOpen(model), 'the classic app keeps its viewer open then as well').toBe(true);
    await click(crossX, crossY);
    expect(await now(), 'a tap on the cross closes the figure\'s screen at once, as in the classic app').toEqual(CLOSED);
    await same('and a screen reader is told so');
    await click(figureX, figureY);
    await same('opened once more');
    model = await same('and it stays: the tap on the cross was no tap on the figure, so no wait was left over', 400);
    expect(isOpen(model)).toBe(true);

    // ————— two fingers that stay where they are —————
    // Two fingers that come down and lift again are a tap to the classic app,
    // and it closes after its wait. With one of them pressing harder in
    // between they are none: a phone tells a page of that as a move, and the
    // classic app takes every move of two fingers for one, whether or not
    // anything moved.
    await down(1, 150, 400);
    await down(2, 250, 400);
    await lift(2);
    await lift(1);
    await go(250);
    expect(await now(), 'two fingers that come down and lift where they are: a little under 300 ms after the second lift the figure is still there').toEqual(OPEN);
    await go(16);
    expect(await now(), 'and 300 ms after it its screen has closed, as in the classic app: the two were a tap').toEqual(CLOSED);
    await same('and a screen reader is told so');
    await click(figureX, figureY);
    model = await same('opened again', 400);
    expect(isOpen(model)).toBe(true);
    await down(1, 150, 400);
    await down(2, 250, 400);
    await harder(1);
    await lift(2);
    await lift(1);
    await go(300);
    expect(await now(), 'with one of the two pressing harder in between, which is a move of no length, they are no tap: 300 ms after the second lift the figure is still there, as in the classic app').toEqual(OPEN);
    model = await same('and it stays', 400);
    expect(isOpen(model), 'the classic app\'s stays').toBe(true);

    // ————— two fingers —————
    await down(1, 150, 400);
    await down(2, 250, 400);
    await move(2, 350, 400);
    model = await same('two fingers that move apart zoom the figure, and the spot between them stays between them');
    expect(wide(model), 'the classic app zooms to twice when two fingers move twice as far apart').toBe(size.width * 2);
    await move(1, 60, 320);
    const pinched = await same('and so with the other finger');
    expect(wide(pinched), 'the classic app zooms on').toBeGreaterThan(wide(model));
    expect.soft(await pageZoom(), 'the browser does not zoom the page under the two fingers').toEqual(unzoomed);
    await lift(2);
    await move(1, 120, 360);
    model = await same('one of the two lifts: the finger that is left does not drag');
    expect(model.figure, 'in the classic app a finger left over from two does not drag').toEqual(pinched.figure);
    await lift(1);
    await same('nor is its lift a tap', 400);
    // ————— one finger —————
    await down(1, 200, 400);
    await move(1, 240, 430);
    await move(1, 260, 450);
    await lift(1);
    model = await same('one finger drags a zoomed figure');
    expect([model.figure[0] - pinched.figure[0], model.figure[1] - pinched.figure[1]].map(Math.round), 'the classic app\'s figure follows one finger').toEqual([60, 50]);
    await fingerTap(300, 500);
    await go(100);
    await fingerTap(300, 500);
    model = await same('a finger\'s double tap puts a zoomed figure back as it fits');
    expect(wide(model)).toBe(size.width);
    await fingerTap(100, 300);
    await go(100);
    await fingerTap(100, 300);
    model = await same('and the next zooms in under the finger');
    expect(wide(model)).toBe(Math.round(size.width * 2.5));
    await fingerTap(100, 300);
    await go(100);
    await fingerTap(100, 300);
    await same('and out again');
    expect.soft(await pageZoom(), 'the browser has not zoomed the page under any of these').toEqual(unzoomed);

    // ————— the viewer holds on to a finger, also when it has closed —————
    // A tap, then a finger that comes down and stays. The wait after the tap
    // runs out and closes the viewer under that finger. Its lift is then a
    // tap like any other, as on the classic app's page, which goes on hearing
    // of a finger it has captured: it starts a wait of its own. The figure is
    // tapped again within that wait, and the wait closes the viewer that was
    // just opened. An app that had lost the finger would keep it open.
    await fingerTap(8, 420);
    await go(100);
    await down(1, 8, 420);
    await go(150);
    expect(await now(), 'a tap, and a finger that comes down and stays: a little under 300 ms after the tap the figure is still there').toEqual(OPEN);
    await go(16);
    expect(await now(), 'and 300 ms after the tap its screen has closed under the finger, as in the classic app').toEqual(CLOSED);
    // 334 ms after the tap. The finger lifts at 400, and the figure is tapped at 500.
    await go(66);
    await lift(1);
    await go(100);
    await fingerTap(figureX, figureY);
    model = await same('a finger\'s tap on the figure opens it again', 150);
    expect(isOpen(model), 'the classic app opens its viewer at a finger\'s tap on the figure').toBe(true);
    // 650 ms after the tap. The lift at 400 was a tap, and its wait is over at 700.
    expect(await now(), 'a little under 300 ms after that finger\'s lift the figure is still there').toEqual(OPEN);
    await go(16);
    expect(await now(), 'and 300 ms after the lift the figure that was opened again closes by itself, as in the classic app: the lift was a tap, though the viewer had closed under the finger').toEqual(CLOSED);
    await same('and a screen reader is told so');

    // ————— a finger on the cross, and beside it —————
    await go(400);
    await fingerTap(figureX, figureY);
    model = await same('opened by a finger');
    expect(isOpen(model)).toBe(true);
    await fingerTap(crossX, crossY);
    expect(await now(), 'a finger on the cross closes at once, as in the classic app').toEqual(CLOSED);
    await same('and a screen reader is told so');
    // A finger is not as fine as a mouse, and a browser knows: it takes a
    // finger that comes down just beside a button for one on it. No browser
    // does that for what is drawn on a canvas, so the app does it for its
    // cross. On a zoomed figure, where a tap beside the cross closes nothing:
    // a mouse three points beside the cross is beside it, and a finger there
    // is on it.
    await go(400);
    await fingerTap(figureX, figureY);
    await same('opened by a finger again');
    await click(200, 500);
    await go(100);
    await click(200, 500);
    model = await same('and zoomed');
    expect(wide(model)).toBe(Math.round(size.width * 2.5));
    const besideX = model.cross[0] - 3;
    await click(besideX, crossY);
    model = await same('a mouse three points beside the cross is a tap on the zoomed figure, which closes nothing', 400);
    expect(isOpen(model), 'the classic app keeps its viewer open at a click beside its cross').toBe(true);
    await fingerTap(besideX, crossY);
    expect(await now(), 'a finger three points beside the cross closes, as the browser makes it do in the classic app').toEqual(CLOSED);
    await same('and a screen reader is told so');
    await go(400);

    // ————— nothing new for the browser to draw —————
    expect.soft((await kindsOfDrawing(page)).length - kinds, 'the figure on its own screen, zoomed and dragged, and its cross ask the browser for no kind of drawing that the screens before did not').toBe(0);
    await context.clock.resume();
    expect.soft((await shellOf(page)).errors, 'no errors in the shell').toEqual([]);
    expect.soft(seen.errors, 'no page errors').toEqual([]);
  });

  // ————— the page itself is never zoomed —————
  //
  // The classic app refuses what would zoom its page (js/app.js, "no zooming
  // the app itself"): a fixed layout has nothing to zoom into. The app's page
  // refuses the same, in the shell (shell/boot.js, "no zooming the page"). It
  // has more to refuse: the canvas that the app draws on tells the browser
  // that it may zoom the page under two fingers which the app has no use for.
  test('the page itself is never zoomed: not under two fingers on the grid, on the bar above it or on the Diagnostics screen, and not by the wheel with ctrl held, which scrolls nothing either', async ({ context, page, server, seen, tmp }) => {
    test.setTimeout(180_000);
    const real = realBuild(tmp);
    await server.serve(real);
    page.setDefaultTimeout(20000);
    await page.goto(server.v2);
    await started(page);
    const { beside, appTop } = await classicBeside(context, page, server);
    const empty = await context.newPage();
    await empty.setContent('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><body style="margin: 0"><p style="height: 3000px">A page that refuses nothing.</p>');
    // Two fingers that come down side by side and move apart, as a touch
    // screen sends them, each touch with a time of its own. What comes back
    // is how far the browser has zoomed the page under them.
    let stamp = Date.now() / 1000;
    const underTwoFingers = async (of, y) => {
      const session = await context.newCDPSession(of);
      const touch = async (type, points) => { stamp += 1; await session.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([id, x]) => ({ id, x, y })), timestamp: stamp }); };
      await of.bringToFront();
      await touch('touchStart', [[1, 170]]);
      await touch('touchStart', [[1, 170], [2, 230]]);
      for (const far of [20, 50, 80, 110]) await touch('touchMove', [[1, 170 - far], [2, 230 + far]]);
      await touch('touchEnd', [[2, 340]]);
      await touch('touchEnd', [[1, 60]]);
      await session.detach();
      await sleep(300);
      return of.evaluate(() => Math.round(visualViewport.scale * 100) / 100);
    };
    expect(await underTwoFingers(empty, 400), 'two fingers that move apart zoom a page in this browser: a page that refuses nothing is zoomed by them').toBeGreaterThan(1.2);
    expect(await underTwoFingers(beside, 400), 'the classic app\'s page is not zoomed by them').toBe(1);
    expect(await beside.evaluate(() => [document.getElementById('player').hidden, scrollY, document.querySelectorAll('.qlog.logged').length]), 'and nothing on it is tapped or pushed by them: no player opens, the page stays where it is, nothing is ticked').toEqual([true, 0, 0]);
    // Each of the two fingers comes down on a tile, moves within it and lifts
    // on it. To a canvas that is a tap on each, unless the app says otherwise.
    const tiles = await settledTiles(page);
    expect.soft(await underTwoFingers(page, appTop + 400), 'and the app\'s page is not zoomed: on its grid').toBe(1);
    await sleep(600);
    await expect(page.getByRole('list'), 'where the two fingers opened no player either').toHaveCount(1);
    expect.soft(await settledTiles(page), 'and were no push of the grid').toEqual(tiles);
    await expect.soft(page.getByRole('button', { name: /^Undo today’s set of / }), 'and no tick').toHaveCount(0);
    expect.soft(await underTwoFingers(page, Math.round(appTop / 2)), 'on the bar above the app').toBe(1);
    await openPanel(page);
    expect.soft(await underTwoFingers(page, 400), 'and on the Diagnostics screen').toBe(1);
    await closePanel(page);

    // Two fingers on a trackpad arrive as a turn of the wheel with ctrl held.
    // This test browser zooms no page at it, so what is held is that the page
    // takes the turn for its own, and that nothing scrolls by it.
    for (const of of [page, beside]) await of.evaluate(() => { globalThis.__turns = []; addEventListener('wheel', event => globalThis.__turns.push((event.ctrlKey ? 'with ctrl' : 'plain') + (event.defaultPrevented ? ', taken' : ', left to the browser'))); });
    const turns = of => of.evaluate(() => globalThis.__turns.splice(0));
    const turn = async (of, x, y, by, ctrl) => {
      await of.bringToFront();
      await of.mouse.move(x, y);
      if (ctrl) await of.keyboard.down('Control');
      await of.mouse.wheel(0, by);
      if (ctrl) await of.keyboard.up('Control');
      await sleep(300);
    };
    await turn(beside, 200, 400, 300, true);
    expect(await turns(beside), 'the classic app takes a turn of the wheel with ctrl held for its own').toEqual(['with ctrl, taken']);
    expect(await beside.evaluate(() => scrollY), 'and its page does not scroll by it').toBe(0);
    await turn(beside, 200, 400, 300, false);
    expect(await beside.evaluate(() => scrollY), 'as it does by a turn without ctrl: this test can see a page scroll').toBeGreaterThan(50);
    await turn(page, 200, appTop + 400, 300, true);
    expect.soft(await turns(page), 'the app takes a turn with ctrl held on its grid').toEqual(['with ctrl, taken']);
    expect.soft(await settledTiles(page), 'and its grid does not scroll by it').toEqual(tiles);
    await turn(page, 200, appTop + 400, 300, false);
    expect(await settledTiles(page), 'as it does by a turn without ctrl: this test can see the grid scroll').not.toEqual(tiles);
    await turns(page);
    await turn(page, 200, Math.round(appTop / 2), 300, true);
    expect.soft(await turns(page), 'and on the bar above the app the shell takes the turn with ctrl held').toEqual(['with ctrl, taken']);
    expect.soft((await shellOf(page)).errors, 'no errors in the shell').toEqual([]);
    expect.soft(seen.errors, 'no page errors').toEqual([]);
  });

  // ————— a finger that left without a word —————
  //
  // Compose holds a finger to be down until the browser says that its pointer
  // lifted or was taken away, and names it with every finger that comes
  // after it. The app takes two fingers on a screen for nobody's. So a
  // browser that leaves one lift out would leave the app deaf to every touch
  // after it, until it is closed, and Compose's own sources say of Safari on
  // iOS 27 that it can leave one out. The shell asks the browser's own list
  // of fingers and says the missing lift itself (shell/boot.js, "a finger
  // that left without a word"). What it makes of each order of events is in
  // diagnostics.spec.cjs, in both browsers. Here a real finger is taken away
  // under the real app. What the browser is to have left out is kept back by
  // listeners that are on the page before any of its own.
  test('a finger that the browser takes off the screen without a word is told to the app by the page: the tap after it opens the player, and with the page\'s word kept back as well the app takes no touch any more', async ({ context, page, server, seen, tmp }) => {
    test.setTimeout(120_000);
    await page.addInitScript(() => {
      globalThis.__leftOut = [];
      for (const kind of ['pointerup', 'pointercancel', 'touchend', 'touchcancel']) {
        addEventListener(kind, event => { if (globalThis.__leftOut.includes(kind)) event.stopImmediatePropagation(); }, true);
      }
    });
    const real = realBuild(tmp);
    await server.serve(real);
    page.setDefaultTimeout(20000);
    await page.goto(server.v2);
    await started(page);
    const tiles = await settledTiles(page);
    const appTop = await page.evaluate(() => document.getElementById('app').getBoundingClientRect().top);
    const fingers = await context.newCDPSession(page);
    // Each touch with a time of its own, a second after the one before. A lift names the finger that lifts.
    let stamp = Date.now() / 1000;
    const touch = async (type, ...points) => { stamp += 1; await fingers.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([id, x, y]) => ({ id, x, y })), timestamp: stamp }); };
    const leaveOut = (...kinds) => page.evaluate(kinds => { globalThis.__leftOut = kinds; }, kinds);
    const lost = () => page.evaluate(() => globalThis.__exv2.lostFingers);
    // The grid's edges, where a tap does nothing, and the first tile's name, where one opens the player.
    const left = [5, appTop + 300], right = [page.viewportSize().width - 5, appTop + 300];
    const firstTile = await tileOf(page, tiles[0][0]).boundingBox();
    const onItsName = [Math.round(firstTile.x + firstTile.width / 2), Math.round(firstTile.y + firstTile.height - 18)];
    const itsPlayer = page.getByRole('heading', { name: tiles[0][0], exact: true });
    const aTapOpensThePlayer = async why => {
      await touch('touchStart', [3, ...onItsName]);
      await touch('touchEnd', [3, ...onItsName]);
      await expect(itsPlayer, why).toHaveCount(1);
      await tap(page, button(page, 'Close'));
      await expect(itsPlayer).toHaveCount(0);
    };
    await aTapOpensThePlayer('a finger\'s tap on a tile opens the player');
    expect(await lost(), 'and no finger has been lost').toBe(0);

    // ————— the pointer does not lift, the touch ends —————
    await leaveOut('pointerup');
    await touch('touchStart', [1, ...left]);
    await touch('touchEnd', [1, ...left]);
    await leaveOut();
    await expect.poll(lost, 'a finger whose pointer never lifted, with no finger left in the browser\'s list: the page says the lift').toBe(1);
    await aTapOpensThePlayer('and the tap after it opens the player');

    // ————— no word at all —————
    await leaveOut('pointerup', 'touchend');
    await touch('touchStart', [1, ...left]);
    await touch('touchEnd', [1, ...left]);
    await leaveOut();
    await sleep(300);
    expect(await lost(), 'a finger that went with no word at all: nothing has told the page yet').toBe(1);
    await touch('touchStart', [2, ...left]);
    await touch('touchEnd', [2, ...left]);
    await expect.poll(lost, 'the next finger has come and gone, the list is empty, and the page says the lift of the one before').toBe(2);
    await aTapOpensThePlayer('and the tap after that opens the player');

    // ————— one of two —————
    await touch('touchStart', [1, ...left]);
    await touch('touchStart', [1, ...left], [2, ...right]);
    await leaveOut('pointerup', 'touchend');
    await touch('touchEnd', [2, ...right]);
    await leaveOut();
    await touch('touchEnd', [1, ...left]);
    await expect.poll(lost, 'of two fingers, one went with no word while the other was down: the page says its lift when the other has lifted').toBe(3);
    await aTapOpensThePlayer('and the tap after it opens the player');
    expect.soft((await shellOf(page)).errors, 'no errors in the shell').toEqual([]);
    expect.soft(seen.errors, 'no page errors').toEqual([]);

    // ————— and what the page's word is for —————
    // The same finger as at first, and this time the page's word is kept from
    // the app as well. This is the app as Compose alone leaves it: the day
    // this stops holding, Compose sees to its fingers itself and the shell
    // need not.
    await leaveOut('pointerup', 'pointercancel');
    await touch('touchStart', [1, ...left]);
    await touch('touchEnd', [1, ...left]);
    await expect.poll(lost, 'the page has said the lift, and this time the app has not heard it').toBe(4);
    await leaveOut();
    await touch('touchStart', [3, ...onItsName]);
    await touch('touchEnd', [3, ...onItsName]);
    await sleep(800);
    await expect(itsPlayer, 'without the page\'s word the app holds the lost finger to be down, takes the tap for a second finger, and opens nothing').toHaveCount(0);
    await expect(page.getByRole('list'), 'the grid stands as it stood').toHaveCount(1);
    await fingers.detach();
  });

  // ————— the keypad —————
  //
  // A long press on the player's weight asks for the weight as a whole. The
  // classic app has the browser ask (`prompt` in js/app.js), and v2 has a
  // keypad of its own. Its rules are the core's (Keypad), and are held there
  // to the classic app at their two ends: what is asked and from which
  // text, and what becomes of the answer. What is held here is the screen:
  // that a finger has to rest as long as in the classic app, that the
  // keypad shows and tells what the core says, that its keys, a keyboard's
  // keys, OK and Cancel reach the core, that nothing under it takes a tap,
  // and that the page afterwards is the classic app's page after the same
  // answer. So the classic app is open beside the app, its browser's
  // question is answered with the text that the keypad is given key by key,
  // and the two players are compared after each answer.
  test('a long press on the weight asks for it on a keypad: after half a second as in the classic app, with the classic app\'s question and number, typed by taps, by two thumbs and on a keyboard, and answered as the classic app\'s question is', async ({ context, page, server, seen, tmp }, info) => {
    test.setTimeout(300_000);
    const real = realBuild(tmp);
    await server.serve(real);
    await countKindsOfDrawing(page);
    page.setDefaultTimeout(20000);
    // The clock of both pages is the test's: a finger has to rest on the weight for half a second.
    await context.clock.install();
    await page.goto(server.v2);
    await started(page);
    const { beside, appTop } = await classicBeside(context, page, server);
    const stop = async () => context.clock.pauseAt(await page.evaluate(() => Date.now() + 100));
    const go = ms => context.clock.runFor(ms);
    const size = { width: page.viewportSize().width, height: page.viewportSize().height - appTop };
    const shot = async name => info.attach(name, { body: await page.screenshot(), contentType: 'image/png' });
    // The two players a moment after whatever was done, and the keypad: the
    // app tells a screen reader of a frame a tenth of a second after it has
    // drawn it.
    // A keypad that has closed is read 600 ms later: the message at the foot
    // comes in over a fifth of a second, and a screen reader is told once
    // the screen has come to rest.
    const stands = async message => { await go(300); await standsAs(page, beside, appTop, message); };
    const keypad = async (rest = 200) => { await go(rest); return appKeypad(page, appTop); };
    const classicSays = () => beside.evaluate(() => { const toast = document.getElementById('toast'); return toast.classList.contains('show') ? toast.textContent.trim() : null; });
    const appSays = async words => { await go(200); return said(page, words).count(); };
    const playersOpen = async () => [!await beside.evaluate(() => document.getElementById('player').hidden), await button(page, 'Done').count() === 1];

    // The classic app has the browser ask. What it asks and from which text
    // is kept here, and the question is answered with what `answer` holds: a
    // text, the text it started from, or Cancel. The app never has the
    // browser ask anything.
    const SAME = Symbol('the text as it stands'), CANCEL = Symbol('Cancel');
    const asked = [], appAsked = [];
    let answer = CANCEL;
    beside.on('dialog', dialog => {
      asked.push({ asks: dialog.message(), from: dialog.defaultValue() });
      return answer === CANCEL ? dialog.dismiss() : dialog.accept(answer === SAME ? dialog.defaultValue() : answer);
    });
    page.on('dialog', dialog => { appAsked.push(dialog.message()); return dialog.dismiss(); });

    // ————— both players, with the weight between its round buttons —————
    const first = (await settledTiles(page))[0][0];
    await beside.locator('.gcard .g-name').first().click();
    await open(page, first);
    await expect.poll(async () => ((await shellOf(page)).values.playerFigures || {}).held, { message: 'the player holds its figure at its full size' }).toBeGreaterThanOrEqual(1);
    await onBoth(page, beside, '[data-p="edit"]', button(page, 'Edit weight, reps and timer'));
    await expect(button(page, 'Finish editing')).toHaveCount(1);
    await stop();
    await go(600);
    await stands('this test starts from two players that stand alike, each with its weight between two round buttons');
    const kinds = (await kindsOfDrawing(page)).length;
    const [ground, soft, ink] = [await classicColour(beside, '--bg'), await classicColour(beside, '--accent-soft'), await classicColour(beside, '--ink')];
    const weightAt = async () => {
      const [there, here] = [await beside.locator('#player [data-p="wtype"]').boundingBox(), await button(page, 'Weight — long-press to type').boundingBox()];
      return { classic: [there.x + there.width / 2, there.y + there.height / 2], app: [here.x + here.width / 2, here.y + here.height / 2] };
    };
    // A mouse button that goes down on the weight of both, rests for so long, and comes up.
    const rest = async ms => {
      const at = await weightAt();
      for (const [of, where] of [[beside, at.classic], [page, at.app]]) { await of.mouse.move(...where); await of.mouse.down(); }
      await go(ms);
      for (const of of [beside, page]) await of.mouse.up();
    };
    // A key of the keypad, by its name: a tap in its middle, and how a part of it is drawn.
    const middleOf = async name => { const [x, y, w, h] = (await appKeypad(page, appTop)).keys[name].at; return [Math.round(x + w / 2), Math.round(y + h / 2 + appTop)]; };
    const press = async name => page.mouse.click(...await middleOf(name));
    const number = async () => (await keypad()).number;
    const dimmed = board => KEYS.filter(key => board.keys[key].dimmed);
    // The darkest point of what stands on a key: a digit that is lit is written in the page's ink, and a dimmed one is nowhere near as dark.
    const darkestOn = async name => {
      const [x, y, w, h] = (await appKeypad(page, appTop)).keys[name].at;
      const picture = await drawnFine(page, { x: Math.round(x + 10), y: Math.round(y + appTop + 10), width: Math.round(w - 20), height: Math.round(h - 20) });
      let least = [255, 255, 255];
      for (let down = 0; down < picture.height; down++) for (let across = 0; across < picture.width; across++) {
        const point = picture.at(across, down);
        if (point[0] + point[1] + point[2] < least[0] + least[1] + least[2]) least = point;
      }
      return least;
    };
    const sum = colour => colour[0] + colour[1] + colour[2];

    // ————— half a second, as in the classic app —————
    await rest(480);
    const hint = await classicSays();
    expect(hint, 'a press on the weight that lifts a little under half a second later is a tap to the classic app, which then says how a weight is typed').toBeTruthy();
    expect(asked, 'and has the browser ask nothing').toEqual([]);
    expect(await keypad(), 'so it is in the app: no keypad').toBe(null);
    expect(await appSays(hint), `and the same words: "${hint}"`).toBe(1);
    await go(4000);
    answer = '72.5';
    await rest(520);
    let words = await classicSays();
    expect(asked, 'a press that rests a little over half a second: the classic app has the browser ask for the weight').toHaveLength(1);
    let board = await keypad();
    expect(board, 'and the app opens its keypad').not.toBe(null);
    expect((await kindsOfDrawing(page)).length, 'the keypad needs no kind of drawing that the app had not used before it').toBe(kinds);

    // ————— what it asks, and from which number —————
    expect.soft(board.asks, 'the keypad asks what the classic app has the browser ask').toBe(asked[0].asks);
    expect.soft(board.headings, 'and writes that over its number').toEqual([asked[0].asks]);
    expect.soft(board.asks, 'which names the exercise').toContain(first);
    expect.soft(board.number, 'it starts from the text that the classic app\'s question starts from').toBe(asked[0].from + ' kg');
    expect.soft([board.keypads, board.modal, board.told], 'a screen reader is told of one question that waits for its answer, and is told the number again whenever it changes').toEqual([1, 'true', 'polite']);
    expect.soft(Object.keys(board.keys).sort(), 'its keys are the ten digits, the point, the key that erases, Cancel and OK').toEqual([...KEYS, 'Cancel', 'OK'].sort());
    expect.soft(dimmed(board), 'and no key is dimmed while the stored weight stands there').toEqual([]);
    // How the number is written, which no screen reader is told. While no key
    // was taken the stored weight stands there whole, in the ink that the
    // classic app writes on its soft tint. Once a key was taken it is written
    // in the page's ink, and a line in the accent colour, 30 high, stands
    // where the next character goes. The tallest digit is lower than that
    // line, so the longest run down of that colour tells the two apart.
    const numberBox = { x: board.numberAt[0], y: board.numberAt[1] + appTop, width: board.numberAt[2], height: board.numberAt[3] };
    const [tintInk, accent] = [await classicColour(beside, '--accent-dark'), await classicColour(beside, '--accent')];
    const lineDown = async () => {
      const picture = await drawn(page, { x: Math.round(numberBox.x), y: Math.round(numberBox.y), width: Math.round(numberBox.width), height: Math.round(numberBox.height) });
      let longest = 0;
      for (let across = 0; across < picture.width; across++) for (let down = 0, run = 0; down < picture.height; down++) {
        run = near(picture.at(across, down), accent) ? run + 1 : 0;
        longest = Math.max(longest, run);
      }
      return longest;
    };
    expect.soft([await pointsOf(page, numberBox, tintInk) > 20, await pointsOf(page, numberBox, ink)], 'the stored weight is written in the ink of the classic app\'s tint, and none of it in the page\'s ink').toEqual([true, 0]);
    expect.soft(await lineDown(), 'with no line after it, as nothing was typed yet').toBeLessThan(26);
    const pointToBeHad = await darkestOn('Decimal point');
    for (const name of ['Done', 'Close', 'Finish editing', 'More weight', 'Weight — long-press to type']) await expect.soft(button(page, name), 'a screen reader is told of nothing under the keypad: ' + name).toHaveCount(0);
    expect.soft(await quiet(page), 'a weight that is being typed is not to be interrupted by a build that waits').toBe(false);
    expect.soft(keysDiffer(board, size, 12), 'on a phone the keypad stands at the foot of the screen, 12 from its edges, with its keys in four rows of three under the number and Cancel and OK under them').toEqual([]);
    await shot('1-keypad-on-the-stored-weight');

    // ————— typed by taps —————
    await press('7');
    expect(await number(), 'the first key takes the place of the stored weight, as it would in the browser\'s question, where that text stands selected').toBe('7 kg');
    expect.soft([await pointsOf(page, numberBox, ink) > 20, await pointsOf(page, numberBox, tintInk)], 'what is typed is written in the page\'s ink, and none of it in the tint\'s').toEqual([true, 0]);
    expect.soft(await lineDown(), 'and a line stands where the next character goes').toBeGreaterThanOrEqual(28);
    await press('2');
    await press('Decimal point');
    board = await keypad();
    expect(board.number, 'a digit and the point are added').toBe('72. kg');
    expect.soft(dimmed(board), 'a number has one point: its key is dimmed once it was taken').toEqual(['Decimal point']);
    const pointTaken = await darkestOn('Decimal point');
    expect.soft(sum(pointToBeHad) < 400 && sum(pointTaken) > sum(pointToBeHad) + 200, `and it is written much paler from then on (${pointTaken}) than while it was to be had (${pointToBeHad})`).toBe(true);
    await press('Decimal point');
    expect(await number(), 'and does nothing').toBe('72. kg');
    await press('5');
    expect(await number()).toBe('72.5 kg');
    // The last digit that a weight has room for, with the mouse button held:
    // the key is lit for as long as it is down, though it is dimmed from then on.
    const five = (await appKeypad(page, appTop)).keys['5'].at, fieldOfFive = async () => (await drawn(page, { x: Math.round(five[0] + 8), y: Math.round(five[1] + appTop + 8), width: 1, height: 1 })).at(0, 0);
    await page.mouse.move(...await middleOf('5'));
    await page.mouse.down();
    await go(50);
    const lit = await fieldOfFive();
    await page.mouse.up();
    board = await keypad();
    expect(board.number, 'a weight has two digits after its point').toBe('72.55 kg');
    expect.soft(dimmed(board), 'after which no digit is taken and no point: they are dimmed').toEqual([...DIGITS, 'Decimal point']);
    expect.soft([near(lit, soft), near(await fieldOfFive(), ground)], `a key that was taken is lit while the finger is on it, in the classic app's soft tint (${lit}, and that tint is ${soft}), and not after`).toEqual([true, true]);
    const pale = await darkestOn('8');
    // A dimmed key under a finger: nothing is taken, so nothing is lit either.
    const nine = (await appKeypad(page, appTop)).keys['9'].at, fieldOfNine = async () => (await drawn(page, { x: Math.round(nine[0] + 8), y: Math.round(nine[1] + appTop + 8), width: 1, height: 1 })).at(0, 0);
    await page.mouse.move(...await middleOf('9'));
    await page.mouse.down();
    await go(50);
    const underADimmedKey = await fieldOfNine();
    await page.mouse.up();
    expect(await number(), 'a dimmed key does nothing').toBe('72.55 kg');
    expect.soft(near(underADimmedKey, ground), `and is not lit while the finger is on it (${underADimmedKey}, and the page's ground is ${ground})`).toBe(true);
    await press('Delete');
    board = await keypad();
    expect(board.number, 'the key that erases takes the last character').toBe('72.5 kg');
    expect.soft(dimmed(board), 'and the digits are to be had again').toEqual(['Decimal point']);
    const dark = await darkestOn('8');
    expect.soft(sum(dark) < sum(ink) + 60 && sum(pale) > sum(dark) + 250, `a digit that is to be had is written in the page's ink (${dark}, ink ${ink}), and a dimmed one much paler (${pale})`).toBe(true);

    // ————— only OK and Cancel close it —————
    // The player's cross lies beside the keypad, under what dims the screen.
    // The core would take no tap of the player's while the keypad is open,
    // but a button that a press reaches is drawn pressed: so the screen is
    // looked at while the mouse button is down there.
    const cross = await beside.locator('#player .p-top [data-p="close"]').boundingBox();
    const aroundTheCross = { x: Math.round(cross.x) - 4, y: Math.round(cross.y + appTop) - 4, width: Math.round(cross.width) + 8, height: Math.round(cross.height) + 8 };
    const untouched = await drawnFine(page, aroundTheCross);
    await page.mouse.move(cross.x + cross.width / 2, cross.y + cross.height / 2 + appTop);
    await page.mouse.down();
    await go(60);
    const pressedThere = await drawnFine(page, aroundTheCross);
    await page.mouse.up();
    expect.soft(apart(pressedThere, untouched), 'a press beside the keypad, where the player\'s cross lies under it, does not reach that cross: it is drawn as before while the button is down').toBe(0);
    expect((await keypad(600) || {}).number, 'and the tap closes nothing and changes nothing').toBe('72.5 kg');
    await shot('2-keypad-typed');
    await press('OK');
    expect(await keypad(600), 'OK closes the keypad').toBe(null);
    await stands('and the player shows the weight that the classic app shows after the same answer to its question');
    expect(await appSays(words), `and says what the classic app said: "${words}"`).toBe(1);
    expect.soft(await playersOpen(), 'the player is still there, in both').toEqual([true, true]);
    // With the keypad gone, the same press does show on the cross, so this
    // test can see a button that is pressed. It lifts beside the cross, which
    // is no tap.
    const bare = await drawnFine(page, aroundTheCross);
    await page.mouse.move(cross.x + cross.width / 2, cross.y + cross.height / 2 + appTop);
    await page.mouse.down();
    await go(60);
    const pressedBare = await drawnFine(page, aroundTheCross);
    await page.mouse.move(cross.x + cross.width / 2, cross.y + cross.height / 2 + appTop + 120, { steps: 3 });
    await page.mouse.up();
    expect(apart(pressedBare, bare), 'with the keypad gone the same press shows on the cross: this test can see a button that is pressed').toBeGreaterThan(0.5);
    await go(100);
    expect.soft(await playersOpen(), 'and a press that lifts beside the cross is no tap: the player is still there').toEqual([true, true]);

    // ————— a keyboard —————
    await go(4000);
    answer = '8,25';
    await rest(520);
    words = await classicSays();
    expect(asked[1], 'asked again, the classic app starts from the weight as it is stored now').toEqual({ asks: asked[0].asks, from: '72.5' });
    board = await keypad();
    expect([board.asks, board.number], 'and so does the keypad').toEqual([asked[1].asks, asked[1].from + ' kg']);
    const key = async name => { await page.keyboard.press(name); return number(); };
    expect(await key('8'), 'a digit of a keyboard is the key with that digit').toBe('8 kg');
    expect(await key(','), 'a comma is the point, as it is to the classic app in an answer').toBe('8. kg');
    expect(await key('2')).toBe('8.2 kg');
    expect(await key('x'), 'a letter is no key of the keypad').toBe('8.2 kg');
    // The Diagnostics screen lies over the app: its clock runs meanwhile, as that screen asks the browser a few things.
    await context.clock.resume();
    await openPanel(page);
    for (const name of ['5', 'Backspace', 'Escape', 'Enter']) await page.keyboard.press(name);
    await closePanel(page);
    await stop();
    expect(await number(), 'while the Diagnostics screen lies over the app, no key of a keyboard reaches the keypad under it').toBe('8.2 kg');
    expect(await key('Control+5'), 'and a digit with ctrl held is a shortcut of the browser\'s, not a digit').toBe('8.2 kg');
    expect(await key('5')).toBe('8.25 kg');
    expect(await key('Backspace'), 'Backspace erases').toBe('8.2 kg');
    expect(await key('5')).toBe('8.25 kg');
    await page.keyboard.press('Enter');
    expect(await keypad(600), 'Enter is OK').toBe(null);
    await stands('and the player shows what the classic app makes of the answer "8,25"');
    expect(await appSays(words), `and says what the classic app said: "${words}"`).toBe(1);

    // ————— Cancel, and Escape —————
    await go(4000);
    answer = CANCEL;
    await rest(520);
    expect(asked).toHaveLength(3);
    expect(await key('9'), 'asked a third time, and a 9 typed').toBe('9 kg');
    await page.keyboard.press('Escape');
    expect(await keypad(600), 'Escape is Cancel: the keypad goes').toBe(null);
    await stands('and nothing has changed, as in the classic app when its question is cancelled');
    expect.soft([await classicSays(), await appSays(/^Weight · /)], 'neither app says anything then').toEqual([null, 0]);
    await rest(520);
    expect(asked).toHaveLength(4);
    await keypad();
    await press('4');
    expect(await number()).toBe('4 kg');
    await press('Cancel');
    expect(await keypad(600), 'Cancel closes the keypad').toBe(null);
    await stands('and nothing has changed');
    expect.soft([await classicSays(), await appSays(/^Weight · /)], 'and nothing is said').toEqual([null, 0]);
    // Escape is the classic app's one key: it closes the figure on a screen of its own, and never the player.
    for (const of of [beside, page]) await of.keyboard.press('Escape');
    await go(300);
    expect.soft(await playersOpen(), 'with no question open, Escape does not close the player, in neither app').toEqual([true, true]);
    const figure = await button(page, 'View image full screen').boundingBox();
    await beside.locator('#player .p-img').click();
    await page.mouse.click(figure.x + figure.width / 2, figure.y + figure.height / 2);
    await go(300);
    let viewers = [await classicViewer(beside), await appViewer(page, appTop)];
    expect(viewers[0], 'a tap on the figure: the classic app shows it on a screen of its own').not.toBe(null);
    expect(viewersDiffer(...viewers).join(' · '), 'and so does the app').toBe('');
    for (const of of [beside, page]) await of.keyboard.press('Escape');
    await go(300);
    expect([await classicViewer(beside), await appViewer(page, appTop)], 'Escape closes the figure\'s screen, in both').toEqual([null, null]);
    expect.soft(await playersOpen(), 'and the player under it stays, in both').toEqual([true, true]);
    await stands('which stands as before');

    // ————— a finger, and two thumbs —————
    // The classic app is asked by a mouse as before: for a finger that rests
    // on a page this test browser has a long press of its own. The app's
    // fingers are a touch screen's, through the browser's own input, each
    // touch with a time of its own (tests/chromium-touch.cjs).
    const devtools = await context.newCDPSession(page);
    await hearsTouches(page);
    let stamp = Date.now() / 1000;
    const touch = (type, points) => { stamp += 1; return heard(page, () => devtools.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([id, [x, y]]) => ({ id, x, y })), timestamp: stamp })); };
    const fingerTap = async name => { const at = await middleOf(name); await touch('touchStart', [[1, at]]); await touch('touchEnd', [[1, at]]); };
    answer = '125';
    const at = await weightAt();
    await beside.mouse.move(...at.classic);
    await beside.mouse.down();
    await go(520);
    await beside.mouse.up();
    words = await classicSays();
    expect(asked[4], 'the classic app is asked a fifth time, and starts from 8.5: it keeps a weight to the half kilogram, and that is what it made of 8,25').toEqual({ asks: asked[0].asks, from: '8.5' });
    const resting = at.app.map(Math.round);
    await touch('touchStart', [[1, resting]]);
    await go(520);
    board = await keypad();
    expect((board || {}).number, 'a finger that rests on the weight for half a second opens the keypad as well, on the weight as it is stored').toBe(asked[4].from + ' kg');
    await touch('touchEnd', [[1, resting]]);
    expect(await number(), 'and its lift types nothing and closes nothing').toBe(asked[4].from + ' kg');
    const [one, two] = [await middleOf('1'), await middleOf('2')];
    await touch('touchStart', [[1, one]]);
    expect(await number(), 'a key is taken as the finger comes down on it').toBe('1 kg');
    await touch('touchStart', [[1, one], [2, two]]);
    expect(await number(), 'a second thumb types while the first is still down: two fingers on two keys are two keys, where two fingers anywhere else are nobody\'s').toBe('12 kg');
    await touch('touchEnd', [[1, one]]);
    await touch('touchEnd', [[2, two]]);
    expect(await number(), 'and their lifts type nothing').toBe('12 kg');
    await fingerTap('5');
    expect(await number()).toBe('125 kg');
    await fingerTap('OK');
    expect(await keypad(600), 'a finger\'s tap on OK closes the keypad').toBe(null);
    await stands('and the player shows the weight that the classic app shows after the answer "125"');
    expect(await appSays(words), `and says what the classic app said: "${words}"`).toBe(1);

    // ————— everything erased, and nothing typed —————
    await go(4000);
    answer = '';
    await rest(520);
    await keypad();
    await press('Delete');
    board = await keypad();
    expect(board.number, 'while no key was taken, the key that erases takes all of the stored weight').toBe('kg');
    expect.soft(dimmed(board), 'and then there is nothing left to erase').toEqual(['Delete']);
    await press('OK');
    expect(await keypad(600)).toBe(null);
    await stands('OK over nothing changes nothing, as an empty answer changes nothing in the classic app');
    expect.soft([await classicSays(), await appSays(/^Weight · /)], 'and neither app says anything').toEqual([null, 0]);
    answer = SAME;
    await rest(520);
    words = await classicSays();
    await keypad();
    await press('OK');
    expect(await keypad(600)).toBe(null);
    await stands('OK at once answers with the stored weight, as the browser\'s question does with the text it starts from');
    expect(await appSays(words), `which both apps then say: "${words}"`).toBe(1);

    // ————— where it stands —————
    // On a phone it stands above what the phone keeps of its bottom edge. On
    // a phone that lies on its side the keys stand beside the number, and in
    // a wide window the keypad stands in the middle. The app asks about the
    // edges again when the window changes, as it does when a phone is turned.
    await go(4000);
    answer = CANCEL;
    await rest(520);
    const sized = async (width, height) => {
      await page.setViewportSize({ width, height: height + appTop });
      await canvasSized(page, width, height);
      return keypad(400);
    };
    const edges = insets => devtools.send('Emulation.setSafeAreaInsetsOverride', { insets });
    await edges({ bottom: 34, bottomMax: 34 });
    board = await sized(size.width, size.height - 1);
    expect.soft(keysDiffer(board, { width: size.width, height: size.height - 1 }, 34), 'on a phone with a home bar of 34 the keypad stands 34 above the bottom edge').toEqual([]);
    board = await sized(760, 390 - appTop);
    expect.soft(keysDiffer(board, { width: 760, height: 390 - appTop }, 34, 'beside'), 'on a phone that lies on its side the keys stand beside the number, and all of it is on the screen, with keys of a finger\'s size').toEqual([]);
    await shot('3-keypad-on-a-phone-on-its-side');
    // The player's page is longer than this window, and lies under the keypad:
    // a turn of the wheel beside the keypad pushes nothing there.
    const lowWindow = { x: 0, y: appTop, width: 760, height: 390 - appTop };
    const underTheKeypad = await drawnFine(page, lowWindow);
    await page.mouse.move(30, appTop + 60);
    await page.mouse.wheel(0, 200);
    await go(500);
    expect.soft(apart(await drawnFine(page, lowWindow), underTheKeypad), 'a turn of the wheel beside the keypad pushes nothing that lies under it').toBe(0);
    board = await sized(568, 320 - appTop);
    expect.soft(keysDiffer(board, { width: 568, height: 320 - appTop }, 34, 'beside'), 'and so on a small phone on its side, where the keys are lower and still a finger\'s').toEqual([]);
    await edges({ bottom: 0, bottomMax: 0 });
    board = await sized(400, 430);
    expect.soft(keysDiffer(board, { width: 400, height: 430 }, 12, 'low'), 'in a window that is low and too narrow for the keys to stand beside the number, the keys are lower and all of the keypad is still on the screen').toEqual([]);
    board = await sized(600, 800);
    expect.soft(keysDiffer(board, { width: 600, height: 800 }, 12), 'in a window that is wider than a phone and no tablet\'s, the keypad is 400 wide and stands in the middle, at the foot').toEqual([]);
    board = await sized(820, 1100);
    expect.soft(keysDiffer(board, { width: 820, height: 1100 }, null, 'middle'), 'in a wide window the keypad stands in the middle').toEqual([]);
    await shot('4-keypad-in-a-wide-window');
    await press('Cancel');
    expect(await keypad(600)).toBe(null);

    // ————— a finger that has asked, and then moves —————
    // In a window that is lower than the player's page, a finger that moves
    // up the page pushes the page. One that has rested on the weight until
    // the keypad came does not: whatever that finger still does belongs to
    // the long press, and the page under the keypad stays where it is.
    await sized(390, 600);
    const lowPhone = { x: 0, y: appTop, width: 390, height: 600 };
    const restsAt = (await weightAt()).app.map(Math.round);
    expect(restsAt[1], 'the weight is on the screen of a low phone').toBeLessThan(appTop + 560);
    await touch('touchStart', [[1, restsAt]]);
    await go(520);
    expect((await keypad() || {}).number, 'in the low window a finger that rests on the weight opens the keypad').toBeTruthy();
    const underTheFinger = await drawnFine(page, lowPhone);
    await touch('touchMove', [[1, [restsAt[0], restsAt[1] - 30]]]);
    await touch('touchMove', [[1, [restsAt[0], restsAt[1] - 90]]]);
    await go(200);
    expect.soft(apart(await drawnFine(page, lowPhone), underTheFinger), 'the finger that asked moves up the screen: the player\'s page under the keypad is not pushed by it').toBe(0);
    await touch('touchEnd', [[1, [restsAt[0], restsAt[1] - 90]]]);
    await go(200);
    expect.soft(apart(await drawnFine(page, lowPhone), underTheFinger), 'nor does anything happen at its lift').toBe(0);
    await press('Cancel');
    expect(await keypad(600)).toBe(null);

    // ————— the cross of the figure's screen, clear of a right edge that a phone keeps —————
    // A phone on its side keeps a part of the right edge. The classic app's
    // cross stands 8 clear of that part, and the app's does the same.
    for (const of of [page, beside]) await (await context.newCDPSession(of)).send('Emulation.setSafeAreaInsetsOverride', { insets: { right: 47, rightMax: 47 } });
    await beside.setViewportSize({ width: 760, height: 390 - appTop });
    await sized(760, 390 - appTop);
    // With the keypad gone, the turn of the wheel that pushed nothing under it
    // does push the player's page: this test can see a page move. A turn back
    // puts it where it was.
    const atRest = await drawnFine(page, lowWindow);
    await page.mouse.move(30, appTop + 60);
    await page.mouse.wheel(0, 200);
    await go(500);
    expect(apart(await drawnFine(page, lowWindow), atRest), 'with the keypad gone the same turn of the wheel pushes the player\'s page: this test can see a page move').toBeGreaterThan(1);
    await page.mouse.wheel(0, -200);
    await go(500);
    expect.soft(apart(await drawnFine(page, lowWindow), atRest), 'and a turn back puts it where it was').toBe(0);
    const lying = await button(page, 'View image full screen').boundingBox();
    await beside.locator('#player .p-img').click();
    await page.mouse.click(lying.x + lying.width / 2, lying.y + lying.height / 2);
    await go(300);
    viewers = [await classicViewer(beside), await appViewer(page, appTop)];
    expect(viewers.map(viewer => viewer && viewer.cross.map(Math.round)), 'with 47 kept of the right edge, the classic app\'s cross stands 55 from it, and the app\'s where the classic app\'s stands').toEqual([[760 - 55 - 38, 14, 38, 38], [760 - 55 - 38, 14, 38, 38]]);
    // And it is drawn there, not only told to be: the corner as each app draws it.
    const crossThere = { x: 760 - 55 - 38 - 4, y: 14 - 4, width: 46, height: 46 };
    expect.soft(apart(await drawnFine(page, { ...crossThere, y: crossThere.y + appTop }), await drawnFine(beside, crossThere)), 'and the app draws its cross there, as the classic app draws its own').toBeLessThan(3);
    for (const [of, top] of [[beside, 0], [page, appTop]]) await of.mouse.click(760 - 55 - 19, 14 + 19 + top);
    await go(200);
    expect([await classicViewer(beside), await appViewer(page, appTop)], 'and a tap on it there closes the figure\'s screen at once, in both').toEqual([null, null]);
    for (const of of [page, beside]) await (await context.newCDPSession(of)).send('Emulation.setSafeAreaInsetsOverride', { insets: { right: 0, rightMax: 0 } });
    await beside.setViewportSize(size);
    await sized(size.width, size.height);
    await stands('back in a phone\'s window, the two players stand alike as before');
    expect.soft(appAsked, 'the app has never had the browser ask anything').toEqual([]);
    expect.soft((await shellOf(page)).errors, 'no errors in the shell').toEqual([]);
    expect.soft(seen.errors, 'no page errors').toEqual([]);
  });

  // A tablet in the evening: a window that is wider than a figure's file, and the dark theme.
  test.describe('on a tablet, in the dark theme', () => {
    test.use({ colorScheme: 'dark', viewport: { width: 820, height: 1180 } });

    test('a figure is shown no larger than its file, goes with a window that changes under it, fits a window that is lower than itself, and wears the dark theme', async ({ context, page, server, seen, tmp }, info) => {
      test.setTimeout(300_000);
      const real = realBuild(tmp);
      await server.serve(real);
      await countKindsOfDrawing(page);
      page.setDefaultTimeout(20000);
      await context.clock.install();
      await page.goto(server.v2);
      await started(page);
      const { beside, appTop, sized, stop, go, same, resize, click, drag, figuresApart, aPointAside, crossesApart } = await twoViewers(context, page, server);
      expect(sized(), 'the app\'s box is a tablet\'s, held upright').toEqual({ width: 820, height: 1136 });
      expect(rgb(await beside.evaluate(() => getComputedStyle(document.body).backgroundColor)), 'the classic app wears its dark theme on a device that is dark: this test is in the dark').toEqual(isNear(DARK));
      const first = (await settledTiles(page))[0][0];
      await beside.locator('.gcard .g-name').first().click();
      await open(page, first);
      await expect.poll(async () => ((await shellOf(page)).values.playerFigures || {}).held, { message: 'the player holds its figure at its full size' }).toBeGreaterThanOrEqual(1);
      await stop();
      await go(600);
      const kinds = (await kindsOfDrawing(page)).length;
      const figure = await button(page, 'View image full screen').boundingBox();

      // ————— no larger than its file —————
      await click(Math.round(figure.x + figure.width / 2), Math.round(figure.y + figure.height / 2 - appTop));
      let model = await same('in a window that is wider than the figure\'s file the figure is as large as its file and no larger, in the middle, with the cross in the window\'s corner');
      expect(isOpen(model) && model.figure.map(Math.round), 'the classic app shows a figure no larger than its file: 768 points each way in a window of 820 by 1136').toEqual([26, 184, 768, 768]);
      // As it is drawn, in the dark. The shadow of the round button is all but
      // lost on a dark page, in both apps, so it is not held here.
      const looks = { fit: await figuresApart(), aside: await aPointAside(), ...await crossesApart(model.cross) };
      expect(looks.aside, 'this test can tell a figure that stands a point aside, in the dark as well: ' + JSON.stringify(looks)).toBeGreaterThan(0.8);
      expect.soft(looks.fit, 'the figure is drawn on the dark page as the classic app draws it: ' + JSON.stringify(looks)).toBeLessThan(looks.aside / 2.5);
      expect.soft(looks.wrong, 'and the cross in its round button wears the dark theme as the classic app\'s does').toEqual([]);
      await info.attach('1-dark', { body: await page.screenshot(), contentType: 'image/png' });

      // ————— the window changes under a zoomed figure —————
      await click(500, 400);
      await go(100);
      await click(500, 400);
      model = await same('two taps zoom it to two and a half times its size');
      expect(wide(model), 'the classic app zooms a figure of 768 points to 1920').toBe(1920);
      // A tablet is turned, a window is drawn narrower. The classic app's page
      // lays the figure out anew and leaves it shifted as it was until the
      // next thing is done to it.
      await resize(600, 900);
      model = await same('in a window that has become narrower than the file the figure is as wide as the window lets it be, times what it was zoomed to, and shifted as it was', 400);
      expect(wide(model), 'the classic app fits its figure to the new window at once: 600 points, times two and a half').toBe(1500);
      await drag(300, 400, 340, 430);
      await same('and the next drag moves it from there, within its edges');
      await click(300, 500);
      await go(100);
      await click(300, 500);
      model = await same('two taps put it back as it fits the new window');
      expect(model.figure.map(Math.round), 'in the classic app that is as wide as the window, in the middle of its height').toEqual([0, 150, 600, 600]);

      // ————— a window that is lower than the figure —————
      // The one thing that the app does otherwise on purpose (CLAUDE.md, "One
      // thing of the viewer is done differently"): the figure fits the window
      // both ways, where the classic app's hangs out below. So this is the
      // app alone.
      await resize(800, 500, false);
      await go(400);
      const low = await appViewer(page, appTop);
      expect(low && low.figure.map(Math.round), 'in a window of 800 by 500 the figure is 500 points each way, in the middle').toEqual([150, 0, 500, 500]);
      expect(low.cross.map(Math.round), 'and the cross is in the corner of that window').toEqual([800 - 14 - 38, 14, 38, 38]);
      await page.mouse.click(low.cross[0] + 19, low.cross[1] + 19 + appTop);
      await go(250);
      await expect(page.locator('#app').getByRole('img'), 'a tap on the cross closes it').toHaveCount(0);
      await expect(button(page, 'Done'), 'and the player is there again').toHaveCount(1);
      expect.soft((await kindsOfDrawing(page)).length - kinds, 'in the dark and in these windows the figure\'s screen asks the browser for no new kind of drawing either').toBe(0);
      await context.clock.resume();
      expect.soft((await shellOf(page)).errors, 'no errors in the shell').toEqual([]);
      expect.soft(seen.errors, 'no page errors').toEqual([]);
    });
  });
});

// The classic app rounds the corners of the figure in its player. The app
// draws the figure as its file holds it, in a box of the same size: a clip
// along a round edge would be a kind of drawing of its own (Kept.kt of
// app/). That is the same picture as long as no figure has paint in the
// corners that the classic app cuts away, which is asked of every file here.
// The browser's trail as the page sees it: how deep the entry says it is that
// the page stands on, which entry of the trail that is (Chromium lists them),
// and each entry the page has made so far, with the event that the browser
// was handing to the page at that moment.
const trailOf = page => page.evaluate(() => {
  const says = history.state, ours = says && typeof says === 'object' ? says.exv2 : null;
  return { depth: ours ? ours.depth : 0, at: navigation.currentEntry.index, made: globalThis.__trail.made.slice() };
});
// The page's own code never sees the browser's trail without this: it is on
// the page before any of it. An event is the one in hand from the moment the
// window first hears of it until it has passed through the page, or until
// the page's next turn where something on the way stops it.
const watchTheTrail = page => page.addInitScript(() => {
  const trail = globalThis.__trail = { made: [], during: null };
  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'touchstart', 'touchend', 'keydown', 'keyup']) {
    addEventListener(type, event => { trail.during = event.type; setTimeout(() => { if (trail.during === event.type) trail.during = null; }, 0); }, true);
    addEventListener(type, event => { if (trail.during === event.type) trail.during = null; });
  }
  const push = History.prototype.pushState;
  History.prototype.pushState = function (...given) {
    const depth = given[0] && given[0].exv2 ? given[0].exv2.depth : null;
    trail.made.push(`${depth} at a ${trail.during || 'moment of no event'}${navigator.userActivation.isActive ? '' : ', untouched'}`);
    return push.apply(this, given);
  };
});

test('the browser\'s Back takes away what lies on top, one thing at a time: the figure\'s screen and the player as their crosses do and the keypad as Cancel does, and what the app closes by itself leaves no entry behind', async ({ page, server, seen, tmp }) => {
  test.setTimeout(180_000);
  const real = realBuild(tmp);
  await server.serve(real);
  page.setDefaultTimeout(20000);
  await watchTheTrail(page);
  await page.goto(server.v2);
  await started(page);
  const first = (await settledTiles(page))[0][0];
  const app = page.locator('#app');
  const player = page.getByRole('heading', { name: first, exact: true }), figure = app.getByRole('img'), keypad = app.getByRole('dialog');
  const weight = button(page, 'Weight — long-press to type');
  // Where the trail stands, counted from the entry that the app started on.
  const start = await trailOf(page);
  const trail = async () => { const { depth, at } = await trailOf(page); return { depth, entry: at - start.at }; };
  const stands = (depth, entry, message) => expect.poll(trail, { message }).toEqual({ depth, entry });
  const lastMade = async () => (await trailOf(page)).made.at(-1);
  // The page is the same page all the while: nothing here may load it again.
  await page.evaluate(() => { globalThis.__sinceTheStart = true; });
  const samePage = () => page.evaluate(() => globalThis.__sinceTheStart === true);
  // The player with the weight between its round buttons, and a press on the
  // weight that rests until the keypad is there.
  const editing = async () => {
    await open(page, first);
    await tap(page, button(page, 'Edit weight, reps and timer'));
    await expect(button(page, 'Finish editing')).toHaveCount(1);
  };
  const ask = async () => {
    const box = await weight.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await expect(keypad, 'a press that rests on the weight asks for it on the keypad').toHaveCount(1);
    await page.mouse.up();
  };
  const key = name => tap(page, keypad.getByRole('button', { name, exact: true }));

  // ————— the player —————
  expect(start.depth, 'at its start nothing lies on top, and the entry that the app stands on says so').toBe(0);
  expect(start.made, 'the app makes no entry at its start').toEqual([]);
  await open(page, first);
  await stands(1, 1, 'a tap on a tile opens the player, and the trail has an entry for it');
  // Safari's and Chrome's own Back jump over an entry that a page went on from
  // with no touch of the user's. So the entry is made in the page's turn at the
  // lift of the tap itself, and not a frame after it.
  expect(await lastMade(), 'that entry is made while the browser hands the lift of the tap to the page').toBe('1 at a pointerup');
  await page.goBack();
  await expect(player, 'Back closes the player').toHaveCount(0);
  await stands(0, 0, 'and the trail stands where the app started');
  await expect(tileOf(page, first), 'the grid is there').toHaveCount(1);
  expect(await quiet(page), 'nothing is open any more: a waiting build may start').toBe(true);
  expect(await samePage(), 'and the page was not loaded again').toBe(true);

  // ————— the figure on a screen of its own —————
  await open(page, first);
  await tap(page, button(page, 'View image full screen'));
  await expect(figure, 'a tap on the player\'s figure shows it on a screen of its own').toHaveCount(1);
  await stands(2, 2, 'which is one entry more');
  expect(await lastMade(), 'made at the lift of that tap').toBe('2 at a pointerup');
  await page.goBack();
  await expect(figure, 'Back closes the figure\'s screen').toHaveCount(0);
  await expect(player, 'and the player under it stays').toHaveCount(1);
  await stands(1, 1, 'on the player\'s entry');
  // What the app closes by itself is walked back over. Left where it was, the
  // trail would stand on the entry of something that is gone, and the next
  // Back would close nothing.
  await tap(page, button(page, 'View image full screen'));
  await expect(figure).toHaveCount(1);
  await stands(2, 2, 'the figure\'s screen again');
  await tap(page, button(page, 'Close'));
  await expect(figure, 'its cross closes it').toHaveCount(0);
  await stands(1, 1, 'and the app walks the trail back over the entry of what it closed');
  await page.goBack();
  await expect(player, 'so that the next Back closes the player').toHaveCount(0);
  await stands(0, 0, 'down to where the app started');
  await open(page, first);
  await stands(1, 1, 'the player again');
  await tap(page, button(page, 'Close'));
  await expect(player, 'the player\'s cross closes it').toHaveCount(0);
  await stands(0, 0, 'and the trail is walked back over the player\'s entry as well');

  // ————— the keypad —————
  // It comes on at a long press, with the finger still down, which to a
  // browser is no touch yet. So it has no entry until its first key.
  await editing();
  const stored = await weight.textContent();
  const before = (await trailOf(page)).made.length;
  await ask();
  await stands(1, 1, 'the keypad has come on, and the trail still stands on the player\'s entry');
  expect((await trailOf(page)).made.length - before, 'no entry was made for it').toBe(0);
  await page.goBack();
  await expect(keypad, 'before a key is typed, Back closes the keypad').toHaveCount(0);
  await expect(player, 'and the player with it').toHaveCount(0);
  await stands(0, 0, 'which is where that Back went');
  await editing();
  await ask();
  // A key is taken as the finger comes down, so that two thumbs type. To a
  // browser a finger has touched the page when it lifts, and the entry waits
  // for that.
  const devtools = await page.context().newCDPSession(page);
  await hearsTouches(page);
  let stamp = Date.now() / 1000;
  const touch = (type, ...at) => { stamp += 1; return heard(page, () => devtools.send('Input.dispatchTouchEvent', { type, touchPoints: at.map(([x, y]) => ({ id: 1, x, y })), timestamp: stamp })); };
  const middle = async of => { const box = await of.boundingBox(); return [box.x + box.width / 2, box.y + box.height / 2]; };
  const on = name => middle(keypad.getByRole('button', { name, exact: true }));
  const [seven, point, beside] = [await on('7'), await on('Decimal point'), await middle(keypad.getByRole('heading'))];
  const shows = (number, message) => expect(keypad.getByText(number, { exact: true }), message).toHaveCount(1);
  await touch('touchStart', point);
  await shows('0. kg', 'a key is typed as the finger comes down on it');
  await stands(1, 1, 'and makes no entry while the finger is down');
  // A finger that the device takes for a gesture of its own has not touched the page, as a browser sees it.
  await touch('touchCancel');
  await stands(1, 1, 'nor when the device takes the finger away');
  expect((await trailOf(page)).made.length - before, 'nothing was made since the player\'s').toBe(1);
  await touch('touchStart', point);
  await touch('touchEnd');
  await stands(2, 2, 'as a finger lifts from a key the keypad gets its entry, also from a key that is not taken, as a second point is not');
  expect(await lastMade(), 'made in the page\'s turn at that lift').toBe('2 at a pointerup');
  await shows('0. kg', 'which typed nothing');
  await page.goBack();
  await expect(keypad, 'Back is the keypad\'s Cancel').toHaveCount(0);
  await expect(weight, 'which leaves the weight as it was stored').toHaveText(stored);
  await expect(button(page, 'Finish editing'), 'and the player as it stood').toHaveCount(1);
  await stands(1, 1, 'on the player\'s entry');
  await ask();
  await page.mouse.move(...seven);
  await page.mouse.down();
  await shows('7 kg', 'the keypad again, and a mouse held down on a key');
  await stands(1, 1, 'which makes no entry either until it is let go');
  await page.mouse.move(...beside);
  await page.mouse.up();
  await stands(2, 2, 'and then makes it, also where it is let go beside the key');
  await page.goBack();
  await expect(keypad).toHaveCount(0);
  await stands(1, 1, 'closed again');
  await ask();
  // What a screen reader sends for a press: a click on the thing it was told of, and no pointer.
  await keypad.getByRole('button', { name: '7', exact: true }).evaluate(element => element.click());
  await shows('7 kg', 'a screen reader\'s press on a key types it');
  await stands(2, 2, 'and gives the keypad its entry');
  expect(await lastMade(), 'at that press').toBe('2 at a click');
  await key('OK');
  await expect(keypad, 'OK closes the keypad').toHaveCount(0);
  await expect(weight, 'and stores what was typed').not.toHaveText(stored);
  await stands(1, 1, 'and its entry is walked back over');

  // ————— Forward, onto the entry of something that is gone —————
  await page.goBack();
  await expect(player, 'Back closes the player').toHaveCount(0);
  await stands(0, 0, 'where the app started');
  await page.goForward();
  await stands(0, 0, 'Forward lands on the entry of a player that is gone, and the app walks back at once');
  await expect(player, 'nothing has opened').toHaveCount(0);
  expect(await samePage(), 'the page was not loaded again through any of it').toBe(true);

  // ————— a page that is loaded again —————
  await open(page, first);
  await stands(1, 1, 'the player, before the page is loaded again');
  await page.reload();
  await started(page);
  await expect(tileOf(page, first), 'loaded again, the app starts on its grid').toHaveCount(1);
  await expect(player, 'with nothing on top').toHaveCount(0);
  await stands(0, 1, 'and the entry it stands on, which said a player, is written over: nothing walks at a start');
  expect((await trailOf(page)).made, 'no entry is made at a start').toEqual([]);
  await open(page, first);
  await stands(1, 2, 'a tap opens the player on an entry of its own');
  await page.goBack();
  await expect(player, 'and Back closes it').toHaveCount(0);
  await stands(0, 1, 'back on the entry that the page was loaded on');
  expect.soft((await shellOf(page)).errors, 'no errors in the shell').toEqual([]);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
  expect.soft(seen.foreign, 'no request left the origin').toEqual([]);
});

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
