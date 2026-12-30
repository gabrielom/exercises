// What moves by itself in the real app (v2/, see real.spec.cjs), looked at
// frame by frame on a clock that the test stops and moves. It is little: the
// mark of an exercise that a tap has logged, the bar of today's plan, the
// exercise that comes on in the player, and what the player says after a list.
//
// All of it goes along a curve that CSS has as well. So the browser itself
// says how far such a thing has got at a moment (`along`), and what the app
// draws at that moment is measured against it.
//
// The rest is said of every one of them: what was tapped has its answer in
// the first frame, nothing else on the screen moves, and nothing moves at all
// where the device asks for calm or a countdown runs (rule 6).

const fs = require('node:fs');
const path = require('node:path');
const { test, expect, REPO } = require('./support.cjs');
const { tap, tab, button, tileOf, pixelsOf, classicColour, LIGHT } = require('./app.cjs');
const { nothingWentWrong } = require('./beside.cjs');
const { NOW, allButOne, bothExercises } = require('./today.cjs');

test.use({ deviceScaleFactor: 3, viewport: { width: 390, height: 844 }, timezoneId: 'America/Sao_Paulo' });
test.skip(({ browserName }) => browserName !== 'chromium', 'the real app is run in Chromium only');
test.skip(() => !fs.existsSync(path.join(REPO, 'v2', 'release.json')), 'there is no built app in v2/: build it, or pull the commit the "v2 build" workflow made');

const FRAME = 16;
// How long each takes, in milliseconds, and along which curve.
const GROWS = [240, 'cubic-bezier(0.34, 1.56, 0.64, 1)'], BAR = [300, 'ease'], COMES_ON = [220, 'ease'], RISES = [320, 'ease'];

// The app on the test's clock, and the looks that are taken of it.
function looked({ page, go, scale }) {
  // The clock has a frame every 16 ms. A tap is made on one, so that the next is a whole one away.
  const onAFrame = async () => go(FRAME - Math.round(await page.evaluate(() => performance.now())) % FRAME);
  // The window as it is drawn, `after` so many frames more.
  const look = async (after = 1) => { if (after) await go(after * FRAME); return pixelsOf(await page.screenshot()); };
  // How far something has got so many milliseconds after it began.
  const along = ([ms, curve], after) => page.evaluate(([easing, share]) => {
    const played = new Animation(new KeyframeEffect(document.body, null, { duration: 1000, easing, fill: 'both' }));
    played.currentTime = Math.min(1, Math.max(0, share)) * 1000;
    return played.effect.getComputedTiming().progress;
  }, [curve, after / ms]);
  // A box of points in the pixels of a look.
  const inPixels = ({ x, y, width, height }) => [Math.round(x * scale), Math.round(y * scale), Math.round((x + width) * scale), Math.round((y + height) * scale)];
  // Where two looks differ, as the box around all of it, in points. What lies in `but` is left out.
  const differ = (one, other, ...but) => {
    const out = but.map(inPixels), found = [Infinity, Infinity, -Infinity, -Infinity];
    for (let y = 0; y < one.height; y++) {
      const from = y * one.width * one.channels, to = from + one.width * one.channels;
      if (one.data.compare(other.data, from, to, from, to) === 0) continue;
      for (let x = 0; x < one.width; x++) {
        const at = from + x * one.channels;
        if (one.data[at] === other.data[at] && one.data[at + 1] === other.data[at + 1] && one.data[at + 2] === other.data[at + 2]) continue;
        if (out.some(([left, top, right, bottom]) => x >= left && x < right && y >= top && y < bottom)) continue;
        found[0] = Math.min(found[0], x); found[1] = Math.min(found[1], y); found[2] = Math.max(found[2], x + 1); found[3] = Math.max(found[3], y + 1);
      }
    }
    return found[0] === Infinity ? 'nothing' : found.map(pixel => Math.round(pixel / scale * 10) / 10).join(' ');
  };
  // How far apart two looks are at the point of a box where they are furthest apart, of 255.
  const furthest = (one, other, box) => {
    const [left, top, right, bottom] = inPixels(box);
    let most = 0;
    for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) for (const [i, colour] of one.at(x, y).entries()) most = Math.max(most, Math.abs(colour - other.at(x, y)[i]));
    return most;
  };
  return { onAFrame, look, along, inPixels, differ, furthest };
}
const apartFrom = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
const middleOf = ({ x, y, width, height }) => [x + width / 2, y + height / 2];

// ————— the grid —————
// The mark on a tile: how wide its field is along the line through its middle, and how far that lies aside, in points.
const markOf = (picture, box, accent, scale) => {
  const [x, y] = middleOf(box).map(point => Math.round(point * scale)), half = apartFrom(accent, LIGHT) / 2, reach = 20 * scale;
  let first = null, last = null;
  for (let at = x - reach; at <= x + reach; at++) if (apartFrom(picture.at(at, y), accent) < half) { first ??= at; last = at; }
  return first === null ? [0, 0] : [(last - first + 1) / scale, ((first + last + 1) / 2 - x) / scale];
};
// The bar of the plan: how much of it is filled.
const filledOf = (picture, box, accent, scale) => {
  const y = Math.round((box.y + box.height / 2) * scale), from = Math.round(box.x * scale), to = Math.round((box.x + box.width) * scale), half = apartFrom(accent, LIGHT) / 2;
  let filled = 0;
  for (let x = from; x < to; x++) if (apartFrom(picture.at(x, y), accent) < half) filled++;
  return filled / (to - from);
};
async function theGrid(fixtures, look = {}) {
  const both = await bothExercises(fixtures, {}, look), { page } = fixtures, { beside, appTop, go } = both;
  await both.says({ plan: { title: 'Série A', status: '7 exercises', about: 'chest & triceps', filled: 0, action: 'Start' } });
  const bar = await beside.locator('.td-bar').boundingBox(), accent = await classicColour(beside, '--accent');
  const tick = async name => (await button(page, name).boundingBox()), rest = async () => { await go(3 * FRAME); };
  await rest();
  // What may change besides the marks and the bar: the words on the card and its button, and the message at the foot.
  const card = await beside.locator('.td').boundingBox(), inTheApp = box => ({ ...box, y: box.y + appTop });
  const words = { ...inTheApp(card), height: bar.y - card.y - 1 }, foot = { x: 0, y: page.viewportSize().height - 190, width: page.viewportSize().width, height: 190 };
  return { ...both, bar: inTheApp(bar), accent, tick, words, foot, ...looked({ page, ...both }) };
}
const around = (box, by = 0) => { const [x, y] = middleOf(box); return { x: x - 13 - by, y: y - 13 - by, width: 26 + 2 * by, height: 26 + 2 * by }; };

test('the mark of an exercise that is ticked grows into its place with its check on it from the first frame on, the bar of the plan goes on to where it is now, and nothing else moves', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(240_000);
  const { go, scale, bar, accent, tick, words, foot, onAFrame, look, along, differ, furthest } = await theGrid({ context, page, server, tmp });
  const [one, other] = ['Incline Bench Press', 'Pec Deck Fly'], box = await tick('Quick-log ' + one), before = await look(0);

  await onAFrame();
  await tap(page, button(page, 'Quick-log ' + one));
  const looks = [];
  for (let frame = 1; frame <= 22; frame++) looks.push(await look());
  await go(400);
  const rest = await look(0);
  // The check lies on the smallest field already: it is as it will be, and so are the words on the card.
  const [x, y] = middleOf(box), check = { x: x - 3.9, y: y - 2.9, width: 7.8, height: 6 };
  expect(furthest(looks[0], before, check), 'a check that is not there would be seen').toBeGreaterThan(100);
  expect(furthest(looks[0], rest, check), 'the check is there with the first frame, whole and in its place').toBeLessThan(5);
  expect(furthest(looks[0], rest, words), 'and the card says what is done').toBe(0);
  const [wide, filled] = [looks.map(picture => markOf(picture, box, accent, scale)), looks.map(picture => filledOf(picture, bar, accent, scale))];
  for (const [at, [width, aside]] of wide.entries()) {
    const should = 26 * (0.45 + 0.55 * await along(GROWS, at * FRAME));
    expect.soft(Math.abs(width - should), `frame ${at + 1}: the mark is ${width.toFixed(1)} wide, and should be ${should.toFixed(1)}`).toBeLessThan(0.7);
    expect.soft(Math.abs(aside), `frame ${at + 1}: in its place`).toBeLessThan(0.35);
  }
  for (const [at, share] of filled.entries()) {
    // The bar sets out with the frame after the one that says how much is done.
    const should = await along(BAR, (at - 1) * FRAME) / 7;
    expect.soft(Math.abs(share - should) * bar.width, `frame ${at + 1}: the bar is filled to ${(share * bar.width).toFixed(1)}, and should be to ${(should * bar.width).toFixed(1)}`).toBeLessThan(1.4);
  }
  for (const [at, picture] of looks.entries()) expect.soft(differ(before, picture, around(box, 1), bar, words, foot), `frame ${at + 1}: nothing else on the screen has changed`).toBe('nothing');

  // Taken back, at rest or while it still grows, the mark is as it was at once.
  await onAFrame();
  await tap(page, button(page, `Undo today’s set of ${one}`));
  expect(differ(before, await look(), bar, words, foot), 'taken back at rest').toBe('nothing');
  await go(6000);
  await onAFrame();
  await tap(page, button(page, 'Quick-log ' + one));
  expect(markOf(await look(3), box, accent, scale)[0], 'it is on its way').toBeLessThan(24);
  // A screen reader is told of what it is by now only a moment later.
  await page.mouse.click(...middleOf(box));
  expect(differ(before, await look(), bar, words, foot), 'taken back while it grows').toBe('nothing');
  await go(6000);

  // A second one is ticked while the first still grows. The first has arrived with that, and the second goes all of its own way.
  const second = await tick('Quick-log ' + other);
  await onAFrame();
  await tap(page, button(page, 'Quick-log ' + one));
  await look(10);
  await tap(page, button(page, 'Quick-log ' + other));
  for (let frame = 1; frame <= 16; frame++) {
    const picture = await look(), [first] = markOf(picture, box, accent, scale), [width] = markOf(picture, second, accent, scale), should = 26 * (0.45 + 0.55 * await along(GROWS, (frame - 1) * FRAME));
    expect.soft(Math.abs(first - 26), `frame ${frame} of the second: the first is ${first.toFixed(1)} wide, as wide as it stays`).toBeLessThan(0.7);
    expect.soft(Math.abs(width - should), `frame ${frame} of the second: it is ${width.toFixed(1)} wide, and should be ${should.toFixed(1)}`).toBeLessThan(0.7);
  }
  await nothingWentWrong(page, seen);
});

test('where the device asks for calm the mark and the bar are in their places with the first frame', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(240_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { go, scale, bar, accent, tick, foot, onAFrame, look, differ } = await theGrid({ context, page, server, tmp }), box = await tick('Quick-log Incline Bench Press');
  await onAFrame();
  await tap(page, button(page, 'Quick-log Incline Bench Press'));
  const first = await look(), then = await look();
  await go(600);
  const rest = await look(0);
  expect(markOf(rest, box, accent, scale)[0]).toBeCloseTo(26, 0);
  expect(filledOf(rest, bar, accent, scale)).toBeCloseTo(1 / 7, 2);
  expect(differ(first, rest, bar, foot), 'the first frame is as the screen stays').toBe('nothing');
  // An effect of the screen's puts the bar in its place, which comes with the frame after.
  expect(differ(then, rest, foot), 'and so is the bar, one frame later').toBe('nothing');
  await nothingWentWrong(page, seen);
});

test.describe('in a wide window', () => {
  test.use({ viewport: { width: 1194, height: 874 }, deviceScaleFactor: 2 });
  test('what is on its way when a countdown begins is in its place with the next frame, and nothing moves while the countdown runs', async ({ context, page, server, seen, tmp }) => {
    test.setTimeout(240_000);
    const both = await bothExercises({ context, page, server, tmp }, { prefs: { 'pec-deck': { mode: 'time', _ts: NOW } } }), { go, scale, beside } = both, { onAFrame, look, differ, inPixels } = looked({ page, ...both });
    await go(3 * FRAME);
    const accent = await classicColour(beside, '--accent'), box = await button(page, 'Quick-log Incline Bench Press').boundingBox();
    await onAFrame();
    await tap(page, button(page, 'Quick-log Incline Bench Press'));
    const growing = markOf(await look(3), box, accent, scale)[0];
    expect(growing, 'the mark is on its way').toBeGreaterThan(13);
    expect(growing).toBeLessThan(25);
    await tap(page, tileOf(page, 'Pec Deck Fly'));
    const next = await look(), later = [];
    for (const frames of [1, 1, 2, 4, 8]) later.push(await look(frames));
    await go(300);
    await expect(button(page, 'Pause or resume'), 'a countdown runs').toHaveCount(1);
    // Under the dimmed screen lies the grid, to the left of the player's card.
    const card = 1194 / 2 - 224, right = { x: card - 60, y: 0, width: 1194 - card + 60, height: 874 }, foot = { x: 0, y: 700, width: 1194, height: 174 };
    for (const [at, picture] of later.entries()) expect.soft(differ(next, picture, right, foot), `look ${at + 1}: the grid under the player is as it was in the first frame of the countdown`).toBe('nothing');
    expect(inPixels(box)[0], 'and the mark is a part of what was compared').toBeLessThan((card - 60) * scale);
    await nothingWentWrong(page, seen);
  });
});

// ————— the player —————
// Something written that comes on: how far it lies aside of where it stays and how far below it, in pixels, and how much of its darkness it has, from 0 to 1. It is looked for around the box that it comes to rest in.
const wayOf = (picture, rest, box, { ground, scale }) => {
  const [left, top, right, bottom] = [box.x - 28, box.y - 2, box.x + box.width + 28, box.y + box.height + 16].map(point => Math.round(point * scale));
  const read = picture => {
    const found = [Infinity, Infinity];
    let most = 0;
    for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) most = Math.max(most, apartFrom(picture.at(x, y), ground));
    for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) if (apartFrom(picture.at(x, y), ground) > most * 0.6) { found[0] = Math.min(found[0], x); found[1] = Math.min(found[1], y); }
    return { most, found };
  };
  const [now, then] = [read(picture), read(rest)];
  return { across: now.found[0] - then.found[0], down: now.found[1] - then.found[1], dark: now.most / then.most };
};
// Whether all that lies in a box at rest is there, so many pixels aside and that much paler: how far off its worst point is, of 255.
const goesAlong = (picture, rest, { x, y, width, height }, { across, down }, share, { ground, scale }) => {
  const [left, top, right, bottom] = [x, y, x + width, y + height].map(point => Math.round(point * scale));
  let most = 0;
  for (let y = top; y < bottom; y++) {
    // These are millions of points, so they are read where they lie.
    let should = (y * rest.width + left) * rest.channels, is = ((y + down) * picture.width + left + across) * picture.channels;
    for (let x = left; x < right; x++, should += rest.channels, is += picture.channels) {
      for (let i = 0; i < 3; i++) most = Math.max(most, Math.abs(ground[i] + (rest.data[should + i] - ground[i]) * share - picture.data[is + i]));
    }
  }
  return most;
};
// Every look at something that comes on, held to how far it should have got. It comes from so many points aside of its place, across or down, and everything in `all` comes with it.
async function comesOn({ looks, rest }, written, all, { along, how, from, what, ...of }) {
  let seen = 0;
  for (const [at, picture] of looks.entries()) {
    // It sets out with the frame after the one that it is first drawn in.
    const share = await along(how, (at - 1) * FRAME), way = wayOf(picture, rest, written, of), is = [way.across, way.down].map(pixels => pixels / of.scale), should = from.map(points => points * (1 - share)), frame = `${what}, frame ${at + 1}:`;
    expect.soft(Math.abs(way.dark - share), `${frame} it has ${way.dark.toFixed(2)} of its darkness, and should have ${share.toFixed(2)}`).toBeLessThan(0.05);
    // While it is as good as not there, nothing can be said of where.
    if (share < 0.15) continue;
    seen++;
    expect.soft(Math.max(...is.map((points, i) => Math.abs(points - should[i]))), `${frame} it lies ${is.map(points => points.toFixed(1)).join(' and ')} aside, and should lie ${should.map(points => points.toFixed(1)).join(' and ')}`).toBeLessThan(0.5);
    expect.soft(goesAlong(picture, rest, all, way, share, of), `${frame} everything on it goes along, and is as pale`).toBeLessThan(8);
  }
  expect.soft(seen, `${what}: it was seen on its way`).toBeGreaterThan(5);
}
// Both apps with all of série E done but its last exercise, and the app's player open on the last but one.
async function thePlayer(fixtures, look = {}) {
  const both = await bothExercises(fixtures, await allButOne(), look), { page } = fixtures, { go } = both, views = looked({ page, ...both });
  await tap(page, tab(page, 'Gym'));
  await go(300);
  await tap(page, tab(page, 'Série E'));
  await go(300);
  await tap(page, tileOf(page, ONE));
  await go(600);
  // A tap on a button, so many looks from the first frame after it on, and the look once all has come to rest.
  const after = async (name, frames) => {
    await views.onAFrame();
    await tap(page, button(page, name));
    const looks = [];
    for (let frame = 1; frame <= frames; frame++) looks.push(await views.look());
    await go(700);
    return { looks, rest: await views.look(0) };
  };
  const box = async name => page.getByRole('heading', { name, exact: true }).boundingBox();
  return { ...both, ...views, after, box };
}
// The last two of the list.
const [ONE, NEXT] = ['Cable French Press', 'Single-arm French Press'];

for (const [where, { viewport, deviceScaleFactor, dark, card }] of Object.entries({
  'on a phone': { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, dark: false, card: null },
  // There the player is a card with a colour of its own, which is what thins out over an exercise that comes on.
  'in a wide window, in the dark': { viewport: { width: 1194, height: 874 }, deviceScaleFactor: 2, dark: true, card: [373, 448] },
})) {
  test.describe(where, () => {
    test.use({ viewport, deviceScaleFactor });
    test('the next exercise comes on from the right, the one before it from the left, and what the player says after a list rises into its place. The rest of the page stands from the first frame on', async ({ context, page, server, seen, tmp }) => {
      test.setTimeout(240_000);
      const { go, scale, along, furthest, after, box } = await thePlayer({ context, page, server, tmp }, { dark });
      // The player's page from one side to the other, and its head, which ends with the marks.
      const [x, width] = card ? [card[0] + 1, card[1] - 2] : [0, viewport.width], cross = await button(page, 'Close').boundingBox();
      const head = { x, y: cross.y, width, height: cross.height + 12 };
      // The large button. The message of what was logged comes and goes over its upper edge.
      const foot = async name => { const { y, height } = await button(page, name).boundingBox(); return { x, y: y + 26, width, height: height - 26 }; };
      // What lies between the two and comes on, up to where the message is. What comes from the one side is not looked for at the other, where it would be beside the page.
      const from = head.y + head.height + 2, high = (await foot('Done')).y - 60 - from, itsPage = { x, y: from, width: width - 27, height: high };
      const of = { along, scale, ground: (await after('Previous', 0)).rest.at(Math.round((x + 8) * scale), Math.round((from + 8) * scale)) };
      await after('Done', 0);

      const on = await after('Done', 17);
      await comesOn(on, await box(NEXT), itsPage, { ...of, how: COMES_ON, from: [26, 0], what: 'the next one' });
      expect(furthest(on.looks[0], on.rest, head), 'the count and the marks say with the first frame which one it is').toBe(0);
      expect(furthest(on.looks[0], on.rest, await foot('Done')), 'and the button for it is there').toBe(0);

      const back = await after('Previous', 17);
      await comesOn(back, await box(ONE), { ...itsPage, x: x + 27 }, { ...of, how: COMES_ON, from: [-26, 0], what: 'the one before' });
      expect(furthest(back.looks[0], back.rest, head)).toBe(0);
      expect(furthest(back.looks[0], back.rest, await foot('Done'))).toBe(0);

      await after('Done', 0);
      const last = await after('Done', 24);
      const title = await box('Done.'), way = await button(page, 'Back to the list').boundingBox();
      await comesOn(last, title, { x, y: title.y, width, height: way.y - 20 - title.y }, { ...of, how: RISES, from: [0, 14], what: 'the page after the list' });
      expect(furthest(last.looks[0], last.rest, await foot('Back to the list')), 'the way back stands where it stays from the first frame on').toBe(0);
      expect(furthest(last.looks[0], last.rest, await button(page, 'Close').boundingBox()), 'and so does the cross').toBe(0);
      await go(300);
      await nothingWentWrong(page, seen);
    });
  });
}

test('where the device asks for calm every page of the player is whole with the first frame', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(240_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { go, after, differ } = await thePlayer({ context, page, server, tmp }), message = { x: 0, y: 700, width: 390, height: 80 };
  for (const [name, what] of [['Done', 'the next exercise'], ['Previous', 'the one before it'], ['Done', 'the next exercise again'], ['Done', 'the page after the list']]) {
    const { looks: [first, then], rest } = await after(name, 2);
    expect(differ(first, rest, message), `${what} is there with the first frame`).toBe('nothing');
    expect(differ(then, rest), 'and so is what the app says of it, one frame later').toBe('nothing');
  }
  await go(300);
  await nothingWentWrong(page, seen);
});
