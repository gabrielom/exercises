// What the tests of the real app share (real.spec.cjs, routine.spec.cjs): the
// app that is committed in v2/ with the shell as it is now around it, how a
// test finds, taps and reads what the app tells and what it draws, and the
// classic app's own page open beside it. Why the app is asked in this way is
// said at the top of real.spec.cjs.

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { expect, REPO, sleep, until } = require('./support.cjs');

// The shell as it is now around the committed app, or another copy of the shell.
function realBuild(tmp, shell = null) {
  const out = path.join(tmp, shell ? 'v2-real-in-' + path.basename(shell) : 'v2-real');
  if (!fs.existsSync(out)) execFileSync(process.execPath, [path.join(REPO, 'tools', 'assemble-v2.mjs'), '--prebuilt', 'v2', '--quick', ...(shell ? ['--shell', shell] : []), '--out', out], { stdio: 'pipe' });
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
    // The card above the tiles has a button as well.
    const box = tick.getBoundingClientRect(), [, name] = /^(?:Quick-log|Undo today’s set of) (.*)$/.exec(tick.getAttribute('aria-label')) || [];
    return name && box.bottom > view.top && box.top < view.bottom ? [name, Math.round(box.left), Math.round(box.top)] : null;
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
  // Words that belong to nothing are read out as well.
  const told = [...grid.children].filter(cell => cell.matches('[role]') || cell.textContent.trim()).map(cell => [(cell.textContent || '').split('\n')[0], cell.getBoundingClientRect()]);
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
    // What is to be trained today stands above the tiles, and is none.
    if (/^Today\b/.test(tile.textContent)) continue;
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
  return { width, height, channels, data: out, at: (x, y) => [...out.subarray(y * stride + x * channels, y * stride + x * channels + 3)] };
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
// Where the steps after it do not build on them, a test can go on with two
// that do not agree (`soft`), and says all it finds at its end.
//
// A reading that is under way when the time is up is waited for. Chromium
// takes a picture of the window as it is at that moment and puts the window
// back to that size once it has the picture: a test that had gone on and made
// it another size would have the old one again.
const agree = async (read, message, { soft = false } = {}) => {
  let last;
  try {
    await expect.configure({ soft }).poll(async () => {
      const [ok, found] = await (last = read());
      return ok ? 'they agree' : found;
    }, { message, timeout: 15000 }).toBe('they agree');
  } finally {
    await Promise.resolve(last).catch(() => {});
  }
};
// Everything the classic app keeps, to the character.
const classicData = page => page.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([key]) => key.startsWith('exercises.')).sort()));
const lengthOf = (page, key) => page.evaluate(key => JSON.parse(localStorage.getItem(key) || '[]').length, key);

// The classic app is the model, open beside the app. The shell's bar stands
// above the app and the classic app has none, so the classic app's page is made
// as large as the app's own box.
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
// The pictures that the app hands to the graphics card, each as wide and as
// high as it is in pixels. A picture is handed over once, when it first shows.
// One that may still change goes there again with every frame, for all that
// Skia knows: nobody sees that, and a phone feels it. Letters are handed over
// as well, many in one piece.
const countPictures = page => page.addInitScript(() => {
  const handed = globalThis.__handed = [];
  for (const kind of [globalThis.WebGL2RenderingContext, globalThis.WebGLRenderingContext]) {
    if (!kind) continue;
    // Where its size stands among what the function is given. With nothing to put there, as the last of it, only the room for a picture is asked for.
    for (const [name, size] of [['texImage2D', 3], ['texSubImage2D', 4]]) {
      const hand = kind.prototype[name];
      kind.prototype[name] = function (...given) {
        if (given.length >= 9 && given.at(-1) !== null) handed.push([given[size], given[size + 1]]);
        return hand.apply(this, given);
      };
    }
  }
});
const picturesHandedOver = page => page.evaluate(() => globalThis.__handed.splice(0));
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
// Stops the clock of every page of the context a moment from now. A machine
// that is busy can be past that moment before the browser has heard of it,
// and is then asked for a later one.
async function stopTheClock(context, page) {
  for (let ahead = 100; ; ahead *= 2) {
    try { return await context.clock.pauseAt(await page.evaluate(by => Date.now() + by, ahead)); }
    catch (e) { if (ahead > 3000 || !/fast-forward to the past/.test(e.message)) throw e; }
  }
}
// A part of the page as it is drawn, every pixel of the screen.
const drawnFine = async (page, clip) => pixelsOf(await page.screenshot({ clip }));
// The app's canvas has taken the size of a window that was changed: so many
// points across and down. It does so at the browser's next frame, which is
// none of a clock's that a test moves.
const canvasSized = (page, width, height) => until(page, ([across, down]) => {
  const canvas = [...document.querySelectorAll('#app *')].find(element => element.shadowRoot).shadowRoot.querySelector('canvas');
  return canvas.width === across * devicePixelRatio && canvas.height === down * devicePixelRatio;
}, [width, height]);
// The window of a page made another size, and the page told of it (`resize`).
// The browser tells it at its next frame as well. The classic app then puts
// its bar in its place at the frame after, and that one is of the clock that a
// test moves: a test that lets this clock go on before the page was told finds
// the bar where it was, for as long as the clock stands still again.
const windowSized = async (of, width, height) => {
  const had = of.viewportSize();
  if (had.width === width && had.height === height) return;
  await of.evaluate(() => { globalThis.__toldOfItsSize = new Promise(told => addEventListener('resize', told, { once: true })); });
  await of.setViewportSize({ width, height });
  await of.evaluate(() => globalThis.__toldOfItsSize);
};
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
// Fingers on several pages at once, as a touch screen sends them, through the
// browser's own input. The pages are given with how far down each begins.
//
// Every touch tells the browser a time of its own, a second after the one
// before: a swipe that ended fast would be a flick to Chromium, and it gives
// no click to the tap after one (tests/chromium-touch.cjs), which the classic
// app waits for.
//
// And every touch is heard by its page before the next thing happens. The
// browser does not wait for a page to take a move of a finger where the page
// has no say in what the browser does with it, and the classic app's viewer
// asks the browser to do nothing with a finger: such a move is handed to the
// page at the browser's next frame. On a slow machine the viewer was read
// before that frame, and was as the move before had left it
// (docs/rewrite/M3.md, "A finger's move that the page had not heard").
async function fingersOn(context, pages) {
  const devtools = await Promise.all(pages.map(async ([of, top]) => [await context.newCDPSession(of), top, of]));
  for (const [of] of pages) await hearsTouches(of);
  const fingers = new Map();
  let stamp = Date.now() / 1000;
  const touch = async (type, points) => {
    stamp += 1;
    for (const [session, top, of] of devtools) await heard(of, () => session.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([id, [x, y]]) => ({ id, x, y: y + top })), timestamp: stamp }));
  };
  const down = async (finger, x, y) => { fingers.set(finger, [x, y]); await touch('touchStart', [...fingers]); };
  const move = async (finger, x, y) => { fingers.set(finger, [x, y]); await touch('touchMove', [...fingers]); };
  const lift = async finger => { const at = fingers.get(finger); fingers.delete(finger); await touch('touchEnd', [[finger, at]]); };
  // All of them, as a device does that needs them for something else.
  const takenAway = async () => { fingers.clear(); await touch('touchCancel', []); };
  return { fingers, devtools, down, move, lift, takenAway };
}
// The classic app's page, written in the font that the app brings along (its
// two files, and which of them stands for which weight, as the app has it).
// The classic app writes with the device's own font, which is another one on
// every machine. In one font every line of the two is as wide and as high,
// so a test can compare all of a line and not only what no font decides. The
// app's text has the font's contextual forms (the colon between two figures
// stands higher), which Chromium leaves out where letters are set apart.
//
// What the app has its own browser write over the canvas is in that font by
// itself (BrowserField in platform/).
async function inTheAppsFont(beside, build) {
  const file = weight => `v2/${build.release.names[`fonts/Inter-${weight}.otf`]}`;
  await beside.addStyleTag({ content: `
    @font-face { font-family: TheApps; font-weight: 100 500; src: url(${file('Regular')}); }
    @font-face { font-family: TheApps; font-weight: 501 900; src: url(${file('SemiBold')}); }
    :root, body, button, input { font-family: TheApps !important; font-feature-settings: "calt"; }
    * { transition: none !important; }` });
  const loaded = await beside.evaluate(async () => (await Promise.all(['400 12px TheApps', '600 12px TheApps'].map(font => document.fonts.load(font)))).map(faces => faces.length));
  if (loaded.some(faces => faces !== 1)) throw new Error('the classic app\'s page has not taken the app\'s font: ' + loaded);
}
// Everything the app tells a screen reader, in its order: as what, in which
// words, what is written there, whether it is chosen or on, and where it
// stands, from the top of the app's own part of the page.
const everythingTold = (page, appTop) => page.evaluate(top => {
  const told = [], root = [...document.querySelectorAll('#app *')].find(element => element.shadowRoot).shadowRoot;
  const read = parent => {
    for (const element of parent.children) {
      if (element.matches('style, canvas, [aria-hidden="true"]')) continue;
      const written = [...element.childNodes].filter(node => node.nodeType === Node.TEXT_NODE).map(node => node.data).join('').trim(), named = element.getAttribute('aria-label');
      if (written || named) {
        const box = element.getBoundingClientRect();
        told.push({
          role: element.getAttribute('role') || (element.children.length ? 'group' : 'text'), says: (named || written).replace(/\s+/g, ' '), written,
          chosen: element.getAttribute('aria-selected') ?? element.getAttribute('aria-checked'), live: element.getAttribute('aria-live'), box: [box.left, box.top - top, box.width, box.height],
        });
      }
      read(element);
    }
  };
  read(root);
  return told;
}, appTop);
// A colour that the classic app's page names, as its browser works it out.
const classicColour = async (beside, name) => rgb(await beside.evaluate(name => {
  const probe = document.body.appendChild(document.createElement('i'));
  probe.style.color = `var(${name})`;
  const colour = getComputedStyle(probe).color;
  probe.remove();
  return colour;
}, name));

// What the page makes sound with, and whether it runs. A browser lets a page
// start that inside a touch and at no other time, so the app gets it ready at
// every touch that can lead to a chime.
const listenForSound = page => page.addInitScript(() => {
  const Sound = globalThis.AudioContext;
  globalThis.__sounds = [];
  globalThis.AudioContext = class extends Sound { constructor(...how) { super(...how); globalThis.__sounds.push(this); } };
});
const sounds = page => page.evaluate(() => globalThis.__sounds.map(sound => sound.state));

// What a browser brings up beside a mouse that rests on that place of the page:
// the `title` of what lies there, or of the nearest thing around it that has one.
const wordsAt = (page, x, y) => page.evaluate(([x, y]) => {
  let at = document.elementFromPoint(x, y);
  for (let next; at && at.shadowRoot && (next = at.shadowRoot.elementFromPoint(x, y)) && next !== at;) at = next;
  // The page itself has a title of another kind.
  for (; at; at = at.parentNode || at.host) if (at.getAttribute?.('title')) return at.title;
  return '';
}, [x, y]);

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
  const over = event => { if (trail.during === event.type) trail.during = null; };
  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'touchstart', 'touchend', 'keydown', 'keyup']) {
    addEventListener(type, event => {
      trail.during = event.type;
      // Put behind whatever else has come to listen for it on the page.
      removeEventListener(type, over);
      addEventListener(type, over);
      setTimeout(over, 0, event);
    }, true);
  }
  const push = History.prototype.pushState;
  History.prototype.pushState = function (...given) {
    const depth = given[0] && given[0].exv2 ? given[0].exv2.depth : null;
    trail.made.push(`${depth} at a ${trail.during || 'moment of no event'}${navigator.userActivation.isActive ? '' : ', untouched'}`);
    return push.apply(this, given);
  };
});

module.exports = {
  realBuild, started, shellOf, quiet, tap, tab, button, said, ticks, tiles, settledTiles, columns, topOf, push,
  toldBesideTheScreen, onlyWhatShowsIsTold, linesOf, tileOf, classicTiles, leftOf, restingLeftOf, pixelsOf, drawn,
  LIGHT, DARK, near, rgb, pointsOf, isNear, classicWithTwoTicks, figureIn, awayAndBack, agree, classicData, lengthOf,
  classicBeside, inkOf, countKindsOfDrawing, kindsOfDrawing, countPictures, picturesHandedOver, apart, drawnFine, canvasSized, windowSized, hearsTouches, heard, fingersOn,
  classicColour, inTheAppsFont, everythingTold, stopTheClock, listenForSound, sounds, wordsAt, trailOf, watchTheTrail,
};
