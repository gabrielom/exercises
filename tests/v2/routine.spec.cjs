// The Routine screen of the real app (v2/, see real.spec.cjs), with the
// classic app's own page open beside it at the same size, on one clock that
// the test stops and moves.
//
// The classic app's page is made to write in the font that the app brings
// along. Then everything can be compared, line for line and pixel for pixel,
// on any machine: what each thing says and where it stands, as a screen
// reader is told it, and how it is drawn.
//
// The page after a série is not compared as it is drawn: the classic app has
// lost the styles of that page (docs/rewrite/M4.md).

const fs = require('node:fs');
const path = require('node:path');
const { test, expect, REPO, until, openPanel, closePanel, panelText } = require('./support.cjs');
const {
  realBuild, started, shellOf, quiet, tap, tab, button, said, ticks, classicBeside, agree, lengthOf, countKindsOfDrawing, kindsOfDrawing, countPictures, picturesHandedOver,
  apart, drawnFine, canvasSized, inTheAppsFont, everythingTold, stopTheClock, tileOf,
} = require('./app.cjs');
const { drawnOtherwise, measuredOtherwise, cutOut, nearALimit } = require('./pictures.cjs');

test.use({ deviceScaleFactor: 2, viewport: { width: 390, height: 844 } });
test.skip(({ browserName }) => browserName !== 'chromium', 'the real app is run in Chromium only');
test.skip(() => !fs.existsSync(path.join(REPO, 'v2', 'release.json')), 'there is no built app in v2/: build it, or pull the commit the "v2 build" workflow made');

// ————— the classic app's page, read —————
// Its Routine screen and the bar at the foot, in the order of the page.
//   told     what the app has to tell a screen reader: as what, in which
//            words, and where. That is where the words stand, or a button's
//            own box, compared from the edge that holds the thing: its left
//            one, its right one or its middle
//   things   what a picture of the page is taken apart into (pictures.cjs)
const classicPage = beside => beside.evaluate(() => {
  const told = [], things = [];
  const view = document.getElementById('view'), bar = document.querySelector('.tabbar');
  const words = text => (text || '').trim().replace(/\s+/g, ' ');
  const place = ({ left, top, width, height }) => [left, top, width, height];
  const boxOf = element => place(element.getBoundingClientRect());
  const wordsOf = element => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return place(range.getBoundingClientRect());
  };
  const tell = (element, role, held, more = {}) => {
    const whole = role === 'button' || role === 'tab';
    const thing = { role, says: words(element.textContent), held, whole, box: whole ? boxOf(element) : wordsOf(element), ...more };
    // A sign that the font does not have is drawn by the app, and here it comes from another font, which has it as wide as it likes.
    if (/[⏱⇄💪]/u.test(thing.says)) thing.roomy = true;
    told.push(thing);
    things.push({ name: `"${thing.says}"`, box: thing.box });
    return thing;
  };
  const field = (name, element, more = {}) => things.push({ name, box: boxOf(element), corners: true, round: parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0, ...more });
  const figure = (name, element, picture) => things.push({ name, box: boxOf(element), corners: true, picture });
  const one = selector => view.querySelector(selector), all = selector => [...view.querySelectorAll(selector)];

  if (one('.sc-grid')) {
    tell(one('.r-head h2'), 'heading', 'left');
    tell(one('.r-total'), 'text', 'right');
    tell(one('.r-tagline'), 'text', 'left');
    field('the card of the cycle', one('.cycle'));
    tell(one('.cy-count'), 'text', 'left');
    tell(one('.cy-left'), 'text', 'right');
    all('.cy-seg').forEach((piece, at) => field(`piece ${at + 1} of the cycle's bar`, piece, { bar: true }));
    for (const card of all('.sc')) {
      const of = selector => card.querySelector(selector), title = words(of('.sc-name').textContent), act = of('.sc-act');
      field('the card of ' + title, card);
      tell(of('.sc-name'), 'text', 'left');
      tell(of('.sc-blocks'), 'text', 'left');
      tell(of('.sc-meta'), 'text', 'left');
      field('the bar of ' + title, of('.sc-bar'), { bar: true });
      tell(of('.sc-status'), 'text', 'left');
      // Four of these can say "Start". A screen reader is told which série each is for.
      tell(act, 'button', 'right', { says: `${words(act.textContent)} ${title}`, written: words(act.textContent) });
    }
    tell(one('.r-src'), 'text', 'left', { roomy: true });
  } else if (one('.rplayer')) {
    const name = one('.rp-name'), side = one('.rp-name .pl-side'), cue = one('.rp-cue');
    field('the panel of the figure', one('.rp-panel'));
    tell(one('.rp-slotline span:first-child'), 'text', 'left');
    tell(one('#pRem'), 'text', 'right');
    figure('the figure', one('.rp-fig img'), 'large');
    field('the bar of the série', one('.rp-sess'), { bar: true });
    tell(name, 'heading', 'middle', { says: words(name.firstChild.data) + (side ? ' ' + words(side.textContent) : '') });
    if (side) {
      field('the field of the side', side, { beside: [things.at(-1).name] });
      things.push({ name: 'the side', box: wordsOf(side), beside: ['the field of the side'] });
    }
    if (words(cue.textContent)) tell(cue, 'text', 'middle', { roomy: true });
    field('the ring', one('.rp-ring'), { ring: true });
    tell(one('#pClock'), 'text', 'middle', { is: 'clock', inside: true });
    tell(one('#pPhase'), 'text', 'middle', { is: 'phase', inside: true });
    // In a wide window what comes next stands at the foot of the screen.
    tell(one('.rail-lab span:first-child'), 'text', 'left', { alone: matchMedia('(min-width: 768px)').matches });
    tell(one('.rail-lab span:last-child'), 'text', 'right');
    all('.rail-item').forEach((item, at) => {
      field(`tile ${at + 1} of what comes next`, item.querySelector('.rail-tile'));
      figure(`the figure of tile ${at + 1}`, item.querySelector('img'), 'small');
      // Under a tile stand a name, which loses its end where it is too long, and the side, which never does.
      const parts = [...item.querySelectorAll('.rail-cap > *')], [first, last] = [parts[0], parts.at(-1)].map(part => part.getBoundingClientRect());
      const under = { role: 'text', says: parts.map(part => words(part.textContent)).join(' '), held: 'middle', roomy: true, box: [first.left, first.top, last.right - first.left, first.height] };
      told.push(under);
      things.push({ name: `the words under tile ${at + 1}`, box: under.box });
    });
  } else {
    // The page after a série: plain words in the corner of the screen. What they say counts, and not where they stand.
    tell(one('h2'), 'heading', null);
    tell(one('p'), 'text', null);
    for (const act of all('button')) tell(act, 'button', null);
  }

  // The bar at the foot, which floats over the page. A sign belongs to its button, and to the sign before it.
  const page = things.length, signs = [];
  told.push({ role: 'group', says: bar.getAttribute('aria-label'), held: 'middle', alone: true, whole: true, box: boxOf(bar) });
  field('the bar at the foot', bar, { soft: true });
  for (const act of bar.querySelectorAll('button')) {
    const says = act.getAttribute('aria-label') || words(act.textContent), isTab = !!act.dataset.tab;
    tell(act, isTab ? 'tab' : 'button', 'middle', { says, ...(isTab ? { chosen: String(act.classList.contains('on')) } : {}) });
    const own = things.at(-1), sign = act.querySelector('svg'), written = act.querySelector('span') || (sign ? null : act);
    own.corners = true;
    if (sign) {
      things.push({ name: 'the sign of ' + says, box: boxOf(sign), sign: true, beside: [own.name, ...signs.slice(-1)] });
      signs.push(things.at(-1).name);
    }
    if (written) things.push({ name: 'the word on ' + says, box: wordsOf(written), beside: [own.name] });
  }
  for (const line of bar.querySelectorAll('.rt-div')) things.push({ name: 'the line before End', box: boxOf(line), sign: true });
  for (const thing of things.slice(page)) thing.over = true;
  return { told, things };
});
// What the classic app's page of a série shows of the time: "0:41 Hold".
const clockOf = ({ told }) => ['clock', 'phase'].map(is => told.find(thing => thing.is === is)?.says).join(' ');
const secondsOf = shown => { const [, minutes, rest] = /^(\d+):(\d\d) /.exec(shown); return 60 * minutes + +rest; };

// What the app tells otherwise than the classic app's page has it, in words.
// The two round the heights of lines in their own ways, and over a page that
// comes to less than two points (`off`). From one thing to the next it is less
// than one, and so are the edges that hold a thing: what stands two points
// from where it should is noticed.
const FROM_THE_ONE_BEFORE = 1, ACROSS = 1, WIDE = 1.25;
function toldOtherwise(model, app, off = 2) {
  const line = thing => `${thing.role} "${thing.says}"${thing.chosen ? (thing.chosen === 'true' ? ', chosen' : ', not chosen') : ''}`;
  const [there, here] = [model.map(line), app.map(line)], r = v => Math.round(v * 10) / 10, out = [];
  if (JSON.stringify(there) !== JSON.stringify(here)) {
    const missing = there.filter(told => !here.includes(told)), besides = here.filter(told => !there.includes(told));
    return [missing.length || besides.length ? `not told: ${missing.join(', ') || 'nothing'}; told besides: ${besides.join(', ') || 'nothing'}` : 'told in another order: ' + here.join(', ')];
  }
  let before = null;
  model.forEach((thing, at) => {
    if (!thing.held) return;
    const [left, top, width, height] = thing.box, [x, y, wide, high] = app[at].box, wrong = [];
    const [is, should, where] = { left: [x, left, 'left edge'], right: [x + wide, left + width, 'right edge'], middle: [x + wide / 2, left + width / 2, 'middle'] }[thing.held];
    const lower = y + high / 2 - top - height / 2;
    if (thing.written !== undefined && thing.written !== app[at].written) wrong.push(`is written "${app[at].written}", in the classic app "${thing.written}"`);
    if (Math.abs(is - should) > ACROSS) wrong.push(`its ${where} is ${r(is)} across, in the classic app ${r(should)}`);
    if (Math.abs(lower) > off) wrong.push(`it stands ${r(y + high / 2)} down, in the classic app ${r(top + height / 2)}`);
    // What floats, or stands at the foot of the screen, stands there by itself. What stands inside a thing is not what the next one follows.
    if (before !== null && !thing.alone && Math.abs(lower - before) > FROM_THE_ONE_BEFORE) wrong.push(`it stands ${r(Math.abs(lower - before))} too ${lower > before ? 'far from' : 'near to'} what is before it`);
    if (!thing.inside) before = lower;
    // Some texts have room of their own around them: one that wraps, and the words under a tile.
    if (!thing.roomy && Math.abs(wide - width) > WIDE) wrong.push(`it is ${r(wide)} wide, in the classic app ${r(width)}`);
    if (thing.whole && Math.abs(high - height) > ACROSS) wrong.push(`it is ${r(high)} high, in the classic app ${r(height)}`);
    if (wrong.length) out.push(`"${thing.says}": ${wrong.join(', ')}`);
  });
  return out;
}

// Both apps, with what the test wants the classic app to hold, on one clock
// that stands still. It goes on only as far as the test says (`go`). So both
// hear a tap at one moment, and what they show at a given moment does not
// depend on how busy this machine is.
async function bothApps({ context, page, server, tmp }, holds, look = {}) {
  const build = realBuild(tmp);
  await server.serve(build);
  await countKindsOfDrawing(page);
  // A button that the app does not show is said at once, not at the end of the test's time.
  page.setDefaultTimeout(20000);
  if (look.dark) await page.emulateMedia({ colorScheme: 'dark' });
  await context.clock.install();
  // What the classic app holds is written once, before any page has run: `routine` is how far each série is, `done` how many days ago one was finished.
  await context.addInitScript(({ routine, done }) => {
    if (location.protocol === 'about:' || localStorage.getItem('exercises.routine')) return;
    localStorage.setItem('exercises.routine', JSON.stringify(routine));
    localStorage.setItem('exercises.routineDone', JSON.stringify(Object.fromEntries(Object.entries(done).map(([id, days]) => [id, Date.now() - days * 86400000]))));
  }, holds);
  await page.goto(server.v2);
  await started(page);
  await tab(page, 'Routine').waitFor();
  const { beside, appTop } = await classicBeside(context, page, server);
  if (look.dark) await beside.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await inTheAppsFont(beside, build);
  await stopTheClock(context, page);
  const go = ms => context.clock.runFor(ms);

  // The message at the foot is told as well while it is there. It has steps of its own.
  const told = async () => (await everythingTold(page, appTop)).filter(thing => !thing.live);
  // What a screen reader is told follows what is drawn by a tenth of a second
  // of the clock, so a step that asks has let some time pass before.
  //
  // Each of the two looks at the clock four times a second and not at the
  // same moments, what is left of a hold is shown rounded up and what is left
  // of the série to the nearest. Just before half a second and just before a
  // full one, counted from where a hold began, all of that comes to the same.
  const same = (message, off) => agree(async () => {
    const found = toldOtherwise((await classicPage(beside)).told, await told(), off);
    return [found.length === 0, found.join(' · ')];
  }, message);
  // How the two are drawn, thing by thing. A picture arrives when it likes,
  // and is drawn at the frame after, so time goes on a little between the
  // looks: the whole page is asked for where nothing counts down, and only a
  // part of it (`only`) where something does.
  //   off      how many points further down the end of a long page may stand
  //   measure  which things are measured: the same ones, where it does not say
  const scale = await page.evaluate(() => devicePixelRatio), toMeasure = new Set(), measured = new Set();
  const drawnAlike = async (message, { only = () => true, off, measure = only } = {}) => {
    let last;
    await agree(async () => {
      await go(50);
      const { width, height } = beside.viewportSize(), clip = { x: 0, y: 0, width, height }, counted = [];
      const [there, here] = [await drawnFine(beside, clip), await drawnFine(page, { ...clip, y: appTop })], { things } = await classicPage(beside);
      const found = drawnOtherwise(there, here, things, { scale, only, reach: off, counted });
      for (const thing of things) if (!thing.soft) toMeasure.add(thing.name);
      found.push(...measuredOtherwise(there, here, things, { scale, only: measure, down: off, measured }));
      last = { there, here, counted };
      return [found.length === 0, found.join(' · ')];
    }, message, { soft: true });
    const near = nearALimit(last.counted), pictures = cutOut(last.there, last.here, last.counted, scale);
    if (near.length) console.log(`near a limit, ${message}: ${near.join(' · ')}`);
    // What the workflow shows of a failed test (.github/workflows/v2-build.yml).
    if (pictures) fs.appendFileSync(test.info().outputPath('pictures.txt'), `${message}\n${pictures}\n`);
  };
  const neverMeasured = () => [...toMeasure].filter(name => !measured.has(name));
  // Parts of another screen, by the classic app's elements for them: figures, and what is written. What floats over the page hides what is under it.
  const measuredAlike = (message, { small = null, large = null, written = null, atLeast = 1 }) => agree(async () => {
    await go(50);
    const { width, height } = beside.viewportSize(), clip = { x: 0, y: 0, width, height }, seen = new Set();
    const [there, here] = [await drawnFine(beside, clip), await drawnFine(page, { ...clip, y: appTop })];
    const things = await beside.evaluate(([small, large, written]) => {
      const boxOf = of => { const { left, top, width, height } = of.getBoundingClientRect(); return [left, top, width, height]; };
      const textOf = element => { const range = document.createRange(); range.selectNodeContents(element); return range; };
      return [
        ...Object.entries({ small, large }).flatMap(([picture, which]) => which ? [...document.querySelectorAll(which)].map((figure, at) => ({ name: `figure ${at + 1}`, box: boxOf(figure), corners: true, picture })) : []),
        ...(written ? [...document.querySelectorAll(written)].map(element => ({ name: `"${element.textContent}"`, box: boxOf(textOf(element)) })) : []),
        ...[...document.querySelectorAll('.tabbar')].filter(() => !document.querySelector('#player.open')).map(bar => ({ name: 'the bar at the foot', box: boxOf(bar), corners: true, over: true, soft: true })),
      ];
    }, [small, large, written]);
    const found = measuredOtherwise(there, here, things, { scale, measured: seen });
    if (seen.size < atLeast) found.push(`only ${seen.size} measured`);
    return [found.length === 0, found.join(' · ')];
  }, message);
  // One tap on both, at one moment of the clock that stands still. From there
  // `to` goes on to so many milliseconds after it.
  let tapped = 0;
  const now = () => page.evaluate(() => Date.now());
  const onBoth = async (selector, locator) => {
    tapped = await now();
    await beside.click(selector);
    await tap(page, locator);
  };
  const to = async ms => go(tapped + ms - await now());
  // The classic app looks at the clock every quarter of a second from its
  // first série on, and what ends between two looks ends late there. Where
  // every tap that holds or lets go falls on a look, every end does as well,
  // and the two stay together. This goes on to the next one.
  const toALook = async () => to(Math.ceil((await now() - tapped) / 250) * 250);
  const routine = () => onBoth('.tabbar [data-tab="routine"]', tab(page, 'Routine'));
  const control = (name, says) => onBoth(`.tabbar [data-r="${name}"]`, button(page, says));
  const card = (id, says) => onBoth(`.sc-act[data-s="${id}"]`, button(page, says));
  const time = async () => clockOf(await classicPage(beside));
  // The two windows made another size: the app's page has the shell's bar above it.
  const devtools = await Promise.all([page, beside].map(of => context.newCDPSession(of)));
  let kept = 0;
  const resize = async (width, height, strip = 0) => {
    // The strip that a device keeps for itself at its foot. A device that has another one has another window as well, and that is when the app asks.
    if (strip !== kept) {
      for (const of of devtools) await of.send('Emulation.setSafeAreaInsetsOverride', { insets: { bottom: strip, bottomMax: strip } });
      kept = strip;
      await resize(width, height - 40, strip);
    }
    await beside.setViewportSize({ width, height: height - appTop });
    await page.setViewportSize({ width, height });
    await canvasSized(page, width, height - appTop);
    await go(450);
  };
  // What each of the two has stored: what is written under the routine's keys, and every set it has logged since the start, without the moment.
  const stored = async () => page.evaluate(() => {
    const read = (prefix, key) => JSON.parse(localStorage.getItem(prefix + key) ?? 'null');
    const of = prefix => ({
      routine: read(prefix, 'routine'), done: Object.keys(read(prefix, 'routineDone') || {}).sort(),
      log: (read(prefix, 'log') || []).map(set => Object.fromEntries(Object.entries(set).filter(([key]) => !['t', 'id', 'ts', 'at'].includes(key)))),
    });
    return { classic: of('exercises.'), app: of('exv2.data.') };
  });
  return { beside, appTop, go, to, toALook, told, same, drawnAlike, neverMeasured, measuredAlike, onBoth, routine, control, card, time, resize, stored };
}
const nothingWentWrong = async (page, seen, shellSays = []) => {
  expect.soft((await kindsOfDrawing(page)).length, 'the app asked the browser for five kinds of drawing in all, as many as without this screen').toBeLessThanOrEqual(5);
  expect.soft((await shellOf(page)).errors, shellSays.length ? 'the shell notes what it could not have, and nothing else' : 'no errors in the shell').toEqual(shellSays);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
  expect.soft(seen.foreign, 'no request left the origin').toEqual([]);
};

test('the Routine screen says and draws what the classic app\'s does, and its buttons do what they do there: a série is carried on, held, moved through and ended', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(300_000);
  const { go, to, toALook, same, drawnAlike, routine, control, card, time, stored } = await bothApps({ context, page, server, tmp }, {
    routine: { psoas: { i: 7, phase: 'hold', remaining: 41 }, split: { i: 3, phase: 'rest', remaining: 12 } }, done: { feet: 2 },
  });

  // ————— the overview —————
  await routine();
  await go(450);
  await same('the overview says what the classic app\'s says, and where');
  await drawnAlike('and is drawn as it is there: four cards, one of them done, one begun in a hold, one in a rest and one not begun');
  expect.soft(await quiet(page), 'with no série live a waiting build may start').toBe(true);

  // ————— a série, carried on from where it was left —————
  await card('psoas', 'Resume Série 2');
  await to(450);
  await same('a série stands as in the classic app: the panel with its figure, the name, the ring and what comes next, and the routine\'s buttons in the bar in place of the tabs');
  expect(await time(), 'in the hold and with the time that it was left with').toBe('0:41 Hold');
  expect(await quiet(page), 'a série is not to be interrupted by a build that waits').toBe(false);
  await drawnAlike('the bar at the foot is drawn as it is there while a hold runs: Previous, Pause, Skip and End', { only: thing => thing.over });
  await to(1450);
  await same('a second later both have gone on by one');
  expect(await time()).toBe('0:40 Hold');

  // ————— held —————
  await to(1500);
  await control('playpause', 'Pause');
  await to(450);
  await same('held by a tap both stand, and the button offers to go on');
  const stands = await time();
  await to(3450);
  await same('and still stand three seconds later');
  expect(await time()).toBe(stands);
  await drawnAlike('and are drawn alike: the ring with what is left of it, the bar of the série, the figures');
  expect.soft(await quiet(page), 'a série that is held is still not to be interrupted').toBe(false);
  // A figure at its full size is 2.4 MB of memory. This hold is the left side of two: the figure after it is the one of the hold after next.
  const held = async () => {
    await go(50);
    return page.evaluate(() => globalThis.__exv2.values.playerFigures?.held ?? 0);
  };
  await expect.poll(held, { message: 'three figures are held at their full size: this one, the next that is another and the one before' }).toBe(3);
  await toALook();
  await control('playpause', 'Resume');
  await to(1450);
  await same('tapped again both go on from there');

  // ————— the end of a hold, and of the rest after it —————
  await to(39500 + 450);
  await same('a hold that has run out is followed by its rest');
  expect(await time()).toBe('0:30 Rest');
  let kept = await stored();
  expect(kept.app.log, 'and is logged: one set, as the classic app logs it').toEqual(kept.classic.log);
  expect(kept.app.log).toHaveLength(1);
  await to(39500 + 1500);
  await control('playpause', 'Pause');
  await to(450);
  await same('a rest that is held');
  await drawnAlike('is drawn as in the classic app');
  await toALook();
  await control('playpause', 'Resume');
  await to(28500 + 450);
  await same('a rest that has run out is followed by the next hold');
  expect(await time()).toBe('1:00 Hold');

  // ————— Skip and Previous —————
  await control('skip', 'Skip');
  await go(450);
  await same('Skip goes on to the hold after');
  for (let i = 0; i < 3; i++) await control('skip', 'Skip');
  await go(450);
  await same('three taps at once go three holds on');
  await control('back', 'Previous');
  await go(450);
  await same('Previous goes back by one');
  kept = await stored();
  expect(kept.app, 'both have stored the same: how far the série is, and nothing logged for what was skipped').toEqual(kept.classic);
  expect(kept.app.log).toHaveLength(1);

  // ————— End —————
  await go(5000);
  await control('exit', 'End');
  await go(450);
  await same('End goes back to the overview, which says how far the série is now, and the three tabs are back');
  await drawnAlike('and is drawn as in the classic app');
  kept = await stored();
  expect(kept.app, 'the place in the série is kept as the classic app keeps it').toEqual(kept.classic);
  expect.soft(await quiet(page), 'and nothing is running any more').toBe(true);
  await expect.poll(held, { message: 'and no figure is held at its full size' }).toBe(0);
  // A série that was left in a rest is carried on in it.
  await card('split', 'Resume Série 3');
  await go(450);
  await same('a série that was left in its rest is carried on in it');
  expect(await time()).toBe('0:12 Rest');
  await control('exit', 'End');
  // The fourth has not been begun.
  await go(450);
  await card('pancake', 'Start Série 4');
  await go(450);
  await same('a série that was not begun starts at its first hold');
  expect(await time()).toBe('1:00 Hold');
  await control('exit', 'End');
  await go(450);
  await same('and all of it is on the overview');
  await nothingWentWrong(page, seen);
});

test('the last hold of a série that runs out leads to the page after it, and from there to the next série or back to the overview, until all four are done and a new cycle begins', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(300_000);
  const { beside, appTop, go, told, same, drawnAlike, onBoth, routine, control, card, time, stored } = await bothApps({ context, page, server, tmp }, {
    routine: { psoas: { i: 18, phase: 'hold', remaining: 3 }, pancake: { i: 18, phase: 'hold', remaining: 2 } }, done: { feet: 2, split: 1 },
  });
  await routine();
  await go(450);
  await same('the overview of a cycle in which one série was finished two days ago and one yesterday');
  await card('psoas', 'Resume Série 2');
  await go(450);
  await same('the last hold of a série has nothing after it: one tile, and no holds left');
  // Skip has nowhere to go from the last hold: it begins it again. So do the taps that come after it.
  await go(1000);
  await control('skip', 'Skip');
  await go(450);
  await same('Skip in the last hold begins that hold again, as in the classic app');
  expect(await time()).toBe('1:00 Hold');

  // ————— the page after a série —————
  // Where nothing was tapped the classic app finds the place of its bar at the next look, which it takes once a second.
  await go(61000);
  await same('the last hold run out leads to the page after the série, with the words of the classic app\'s, and the tabs are back');
  await expect(said(page, 'Série 2 complete'), 'the message at the foot says it as well').toHaveCount(1);
  expect(await beside.locator('#toast.show').textContent(), 'in the classic app\'s words').toBe('Série 2 complete');
  let kept = await stored();
  expect(kept.app, 'the série is kept as done, its last hold is logged and its place is forgotten, as in the classic app').toEqual(kept.classic);
  expect(kept.app.done).toEqual(['feet', 'psoas', 'split']);
  expect.soft(await quiet(page), 'nothing is running any more').toBe(true);
  // The classic app writes this page without a style. The app makes it after
  // the classic app's own page for the end of a list in the player: all of it
  // in the middle of the room above the bar, and its buttons as wide as Done.
  const stands = async (names, when) => {
    const things = (await told()).filter(thing => names.includes(thing.says)), { width, height } = beside.viewportSize();
    expect(things.map(thing => thing.says), when).toEqual(names);
    const pad = parseFloat(await beside.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--content-pad')));
    for (const { says, box } of things) expect.soft(Math.abs(box[0] + box[2] / 2 - width / 2), `"${says}" stands in the middle, across`).toBeLessThanOrEqual(1);
    const [first, last] = [things[0].box, things.at(-1).box];
    expect.soft(Math.abs(first[1] - (height - pad - last[1] - last[3])), 'and as far under the top as the last button is above the room for the bar').toBeLessThanOrEqual(2);
    const buttons = things.filter(thing => thing.role === 'button');
    for (const { says, box } of buttons) expect.soft([Math.round(box[2]), Math.round(box[3])], `"${says}" is as wide as Done in the player, and as high`).toEqual([Math.min(520, width - 40), 53]);
    for (let i = 1; i < things.length; i++) expect.soft(things[i].box[1] - things[i - 1].box[1] - things[i - 1].box[3], 'and none of them lies on another').toBeGreaterThanOrEqual(8);
  };
  await stands(['Done.', 'Série 2 complete — 19 holds · 28:30 of work.', 'Continue · Série 3', 'Back to overview'], 'the page after a série that has another after it');
  await go(3000);
  await expect(said(page, 'Série 2 complete'), 'the message goes by itself').toHaveCount(0);

  // ————— on to the next —————
  await onBoth('[data-r="start"][data-s="split"]', button(page, 'Continue · Série 3'));
  await go(450);
  await same('its first button starts the next série at its first hold, also one that was done before in this cycle');
  expect(await time()).toBe('1:00 Hold');
  await control('exit', 'End');
  await go(450);
  await same('End leads to the overview: that série is still done, and the one before it says "today"');
  await drawnAlike('drawn as in the classic app, with three cards that are done');

  // ————— the last of the four —————
  await card('pancake', 'Resume Série 4');
  // Two seconds are left of it, and then up to one until the classic app has found the place of its bar.
  await go(3450);
  await same('the page after the last série of the four offers the overview and nothing else');
  await stands(['Done.', 'Série 4 complete — 19 holds · 28:30 of work.', 'Back to overview'], 'the page after the last série');
  await onBoth('[data-r="overview"]', button(page, 'Back to overview'));
  await go(450);
  await same('its button leads to the overview: all four are done, and nothing is left of the cycle');
  await go(3000);
  await drawnAlike('all four drawn as done, and the bar of the cycle full, as in the classic app');
  kept = await stored();
  expect(kept.app, 'stored as in the classic app').toEqual(kept.classic);
  expect(kept.app.done).toHaveLength(4);

  // ————— a new cycle —————
  await card('feet', 'Redo Série 1');
  await go(450);
  await same('"Redo" begins a série again');
  await control('exit', 'End');
  await go(450);
  await same('and with it a new cycle: the other three are not begun, as in the classic app');
  await drawnAlike('and are drawn so');
  kept = await stored();
  expect(kept.app).toEqual(kept.classic);
  expect(kept.app.done).toEqual([]);
  await nothingWentWrong(page, seen);
});

test('a hold ends at its very moment, and how late each one ended is on the Diagnostics screen; until then the ring goes on by steps and nothing else on the screen moves', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(300_000);
  await countPictures(page);
  const { beside, appTop, go, same, routine, card, time } = await bothApps({ context, page, server, tmp }, {
    routine: { psoas: { i: 7, phase: 'hold', remaining: 20 } }, done: {},
  });
  const moment = () => page.evaluate(() => Date.now());
  const sets = () => lengthOf(page, 'exv2.data.log');
  const counted = () => page.evaluate(() => globalThis.__exv2.values.countdowns || null);
  const effects = () => page.evaluate(() => globalThis.__exv2.values.effects || {});
  // In how many ways a place of the app's page is drawn, looked at twenty times a second.
  const ways = async ([left, top, width, height], looks) => {
    const drawn = new Set();
    for (let i = 0; i < looks; i++) {
      await go(50);
      drawn.add((await page.screenshot({ clip: { x: left, y: top + appTop, width, height } })).toString('base64'));
    }
    return drawn.size;
  };

  // ————— nothing moves over a countdown but the countdown —————
  // The app looks at its clock four times a second, and between two looks
  // nothing on the screen is drawn otherwise (rule 6). The classic app lets
  // its ring glide from one look to the next, and its message fade.
  await tap(page, ticks(page).first());
  await go(450);
  const logged = (await everythingTold(page, appTop)).find(thing => thing.live);
  expect(logged && logged.says, 'a message is on the screen: a set was logged on the grid').toMatch(/^Logged · /);
  const before = await sets();
  await routine();
  await go(450);
  const began = await moment();
  await card('psoas', 'Resume Série 2');
  await go(450);
  await expect(said(page, logged.says), 'it is still there when the série has begun').toHaveCount(1);
  expect(await ways(logged.box, 50), 'and then gone at once: its place is drawn in two ways, with it and without it').toBe(2);
  await expect(said(page, logged.says)).toHaveCount(0);
  const { x, y, width, height } = await beside.locator('.rp-ring').boundingBox();
  // The row's figures are the smallest pictures here. The clock's digits are wider and not as high.
  const small = Math.floor(2 * (await beside.locator('.rail-tile img').first().boundingBox()).height), pictures = async () => (await picturesHandedOver(page)).filter(([wide, high]) => Math.min(wide, high) >= small);
  expect((await pictures()).length, 'every picture of the screen has been handed to the graphics card').toBeGreaterThanOrEqual(8);
  const steps = await ways([x, y, width, height], 40);
  expect(await pictures(), 'and none is handed over again while the hold runs').toEqual([]);
  expect(steps, 'over two seconds the ring and its clock are drawn in eight ways, or in nine').toBeGreaterThanOrEqual(8);
  expect(steps, 'and in no more').toBeLessThanOrEqual(9);
  let { sound, chimes, screenWhileCounting } = await effects();
  expect.soft([sound, chimes], 'the tap that began the série has woken the sound, before anything chimed').toEqual(['running', 0]);
  expect.soft(screenWhileCounting.length, 'and while the hold runs the app notes what the browser answers to the wish that the screen stay on').toBeGreaterThan(0);

  // ————— the end of a hold —————
  // The looks of every quarter of a second could notice it up to a quarter
  // of a second late, and it would chime late. The app looks once more at
  // the moment itself.
  await go(began + 20000 - 5 - await moment());
  expect(await sets(), 'five milliseconds before its end the hold is still on').toBe(before);
  await go(6);
  expect(await sets(), 'at the end the hold is logged, and not at the next look at the clock').toBe(before + 1);
  const first = await counted();
  expect(first, 'and is counted as one that ended in time').toEqual({ ended: 1, within50: 1, latestMs: expect.any(Number), away: 0 });
  expect(first.latestMs, 'at the moment itself').toBeLessThanOrEqual(1);
  await go(1444);
  await same('its rest is on, as in the classic app');
  await until(page, () => (globalThis.__exv2.values.effects || {}).chimes === 1);

  // ————— out of view —————
  // The page goes out of view in the rest, and time jumps to well after its
  // end: what a phone does with a page that it stops and wakes again.
  const inView = seen => Promise.all([page, beside].map(of => of.evaluate(seen => {
    if (seen) delete document.visibilityState;
    else Object.defineProperty(document, 'visibilityState', { get: () => 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, seen)));
  await inView(false);
  await context.clock.fastForward(75000);
  await inView(true);
  let next = await moment();                                       // the phase that is on now began here
  await go(450);
  await same('back in view the next hold is on, begun when the page woke, as in the classic app');
  expect(await time()).toMatch(/^(1:00|0:59) Hold$/);
  expect(await counted(), 'and the rest that ended meanwhile is counted apart: nobody was there to hear its chime').toEqual({ ...first, away: 1 });

  // ————— what is counted, and how —————
  // From here on the two are no longer at one moment: the classic app notices
  // each end up to a quarter of a second late.
  await go(next + 60000 - 30 - await moment());
  await context.clock.fastForward(100);                            // the page was busy for a tenth of a second
  next = await moment();
  expect(await counted(), 'a hold whose end is noticed 70 ms late is not counted among those within 50').toEqual({ ended: 2, within50: 1, latestMs: 70, away: 1 });
  await go(30000);
  next = await moment();
  expect(await counted(), 'and stays the latest of all when the rest after it ends in time').toEqual({ ended: 3, within50: 2, latestMs: 70, away: 1 });
  await inView(false);
  await go(60000);
  await inView(true);
  next = await moment();
  expect(await counted(), 'a page behind another still looks at its clock, and nobody sees it').toEqual({ ended: 3, within50: 2, latestMs: 70, away: 2 });
  await context.clock.fastForward(45000);
  next = await moment();
  expect(await counted(), 'a page that was stopped for seconds without a word was not in view either').toEqual({ ended: 3, within50: 2, latestMs: 70, away: 3 });
  await go(59000);
  await inView(false);
  await context.clock.setSystemTime(next + 60000 + 500);           // a second and a half go by in which nothing on the page runs
  await inView(true);
  expect(await counted(), 'nor one that was out of view for a second and a half').toEqual({ ended: 3, within50: 2, latestMs: 70, away: 4 });

  // ————— the Diagnostics screen, over a série —————
  await context.clock.resume();
  await openPanel(page);
  const panel = await panelText(page);
  expect.soft(panel, 'the Diagnostics screen says how late the ends came').toMatch(/Countdowns that ended\s*3 · 2 within 50 ms · the latest after 70 ms · 4 more while the app was not in view/);
  expect.soft(panel, 'and how often it chimed').toMatch(/Chimes\s*\d+ chimes? · /);
  // Its scroll test runs on the Exercises screen, which a série that is live does not give way to.
  await page.locator('#panel').getByRole('button', { name: 'Scroll test', exact: true }).click();
  await expect(page.locator('#note'), 'the scroll test says why it does not run now').toHaveText('End the série first. The scroll test runs on the Exercises screen.');
  await expect(page.locator('#panel'), 'and the Diagnostics screen is there again').toBeVisible();
  await closePanel(page);
  await expect(button(page, 'Pause'), 'the série goes on under it').toHaveCount(1);
  expect.soft(await quiet(page), 'and is not to be interrupted').toBe(false);
  await nothingWentWrong(page, seen);
});

test('the three pages of the Routine screen have one place between them: a page that is scrolled gives its place on to the next, and is found where it was after another screen', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(300_000);
  const { beside, appTop, go, same, routine, control, card, resize } = await bothApps({ context, page, server, tmp }, {
    routine: { psoas: { i: 7, phase: 'hold', remaining: 20 } }, done: { feet: 3 },
  });
  await resize(390, 640);
  // One turn of the wheel on both. Where the test browser only plays a screen
  // with two pixels to a point, it scrolls a page by what the test says and
  // tells the page of half as much (`deltaY`: 120 on one pixel to a point, 60
  // on two, 40 on three). The app goes by what it is told, so it is told twice as much.
  const push = async by => {
    const [x, y] = [195, 240];
    await beside.mouse.move(x, y);
    await beside.mouse.wheel(0, by);
    await page.mouse.move(x, y + appTop);
    await page.mouse.wheel(0, by * 2);
    await go(1450);
  };
  const place = () => beside.evaluate(() => scrollY);
  await routine();
  await go(450);
  await same('in a low window the overview begins at its top');
  await push(120);
  await same('pushed with the wheel it goes on as far as the classic app\'s');
  expect(await place()).toBe(120);
  await push(3000);
  // At its end a page is as far aside as all of its lines together are higher or lower than the classic app's.
  await same('and ends where the classic app\'s ends, with its last line above the bar', 3);
  const end = await place();
  expect(end, 'this window shows less than the whole overview').toBeGreaterThan(200);
  // The série is lower than the overview, and so its end is where the place is now.
  await card('pancake', 'Start Série 4');
  await go(450);
  await same('a série that is begun at the end of the overview stands at its own end, as in the classic app', 3);
  expect(await place(), 'which is further up').toBeLessThan(end);
  await push(-3000);
  await same('pushed back it shows its top');
  await push(60);
  await control('exit', 'End');
  await go(450);
  await same('End leads to the overview at the place where the série was left');
  expect(await place()).toBe(60);
  await push(3000);
  await beside.click('.tabbar [data-tab="exercises"]');
  await tap(page, tab(page, 'Exercises'));
  await go(1450);
  await routine();
  await go(1450);
  await same('after a look at the exercises the overview is where it was left', 3);
  expect(await place()).toBe(end);
  // A phone keeps a strip at its foot for itself, and the page ends above the bar there as well.
  await resize(390, 660, 34);
  await push(3000);
  await same('on a phone with a strip at its foot the page ends as much higher', 3);
  expect(await place()).toBe(end - 20 + 34);
  await nothingWentWrong(page, seen);
});

test.describe('in other windows', () => {
  test.use({ viewport: { width: 1194, height: 834 } });

  test('on a tablet, in a window that is wide or not quite, on a phone that lies on its side and on a small one the Routine screen stands as the classic app\'s does, in light and in dark, also when the window changes under a série that is live', async ({ context, page, server, seen, tmp }) => {
    test.setTimeout(300_000);
    const { beside, go, same, drawnAlike, neverMeasured, routine, control, card, time, resize } = await bothApps({ context, page, server, tmp }, {
      routine: { split: { i: 8, phase: 'hold', remaining: 23 }, pancake: { i: 9, phase: 'rest', remaining: 21 } }, done: { feet: 9, psoas: 1 },
    }, { dark: true });
    const wear = async dark => {
      for (const of of [page, beside]) await of.emulateMedia({ colorScheme: dark ? 'dark' : 'light' });
      await go(450);
    };
    // Where a série fits the window, the classic app's page of it is still higher than the window by the strip that a
    // tablet keeps at its foot, and can be pushed by that much. The app's fits the window. Here the classic app's does too.
    await beside.addStyleTag({ content: '@media (min-width: 768px) { .routine-wrap.rplayer { min-height: calc(100vh - var(--content-pad) - env(safe-area-inset-bottom, 0px)); } }' });
    // Each window, that strip, and whether the device is dark there.
    const WINDOWS = [
      [1194, 834, 20, true, 'on a tablet that lies on its side'], [834, 1194, 20, true, 'on a tablet that stands'], [834, 1194, 20, false, 'on that tablet by day'],
      [1400, 944, 0, false, 'in a wide window'], [700, 900, 0, false, 'in one that is not quite wide'],
      [844, 390, 21, false, 'on a phone that lies on its side'], [360, 640, 0, true, 'on a small phone'],
    ];
    const throughTheWindows = async (what, windows) => {
      let dark = null;
      for (const [width, height, strip, darkNow, where] of windows) {
        if (darkNow !== dark) await wear(dark = darkNow);
        await resize(width, height, strip);
        await same(`${where} ${what} stands as in the classic app`);
        await drawnAlike(`${where} ${what} is drawn as in the classic app`);
      }
    };
    await routine();
    await go(450);
    await throughTheWindows('the overview', WINDOWS);
    // Back to where it began: the small phone's overview is scrolled by nobody, so the first card is on the screen.
    await resize(1194, 834);
    await wear(true);
    await card('split', 'Resume Série 3');
    await go(450);
    await control('playpause', 'Pause');
    await go(450);
    await throughTheWindows('a série', WINDOWS);
    expect(await time(), 'the série is where it was').toBe('0:23 Hold');
    await resize(1194, 834);
    await control('exit', 'End');
    await go(450);
    await wear(true);
    await card('pancake', 'Resume Série 4');
    await go(450);
    await control('playpause', 'Pause');
    await go(450);
    await throughTheWindows('a rest', WINDOWS.slice(0, 1));
    expect(await time()).toMatch(/ Rest$/);
    expect(neverMeasured(), 'and everything on these pages was measured in at least one of the windows').toEqual([]);
    await nothingWentWrong(page, seen);
  });
});

test('where the figure of a hold cannot be had, the small picture of the grid stands in for it', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(300_000);
  // The two pictures of an exercise are two files, and the larger one is refused from the start.
  await server.ctl('/__refuse?path=gen/standing-hip-ext.webp');
  const { beside, go, drawnAlike, routine, control, card } = await bothApps({ context, page, server, tmp }, { routine: { psoas: { i: 7, phase: 'hold', remaining: 41 } }, done: {} });
  await routine();
  await go(450);
  await card('psoas', 'Resume Série 2');
  await go(450);
  await control('playpause', 'Pause');
  await expect.poll(async () => { await go(50); return page.evaluate(() => globalThis.__exv2.values.playerFigures?.failed ?? 0); }, { message: 'the app has asked for the figure of the hold and not got it' }).toBe(1);
  // The classic app shows nothing then. It is given the small picture as well, to compare the two.
  await beside.evaluate(async () => { const figure = document.querySelector('.rp-fig img'); figure.src = figure.src.replace('/gen/', '/thumb/'); await figure.decode(); });
  await drawnAlike('the small picture is as large as the figure would be, and where it would be', { only: thing => thing.name === 'the figure' });
  await nothingWentWrong(page, seen, ['pictures: ../img/gen/standing-hip-ext.webp: HTTP 503']);
});

// A screen has one pixel to a point, as a Mac's outer one, or two, or three,
// as an iPhone's. On a page that is made larger in a browser they come to
// fractions. Every edge and every line falls elsewhere between the pixels
// there.
for (const { pixels, where, width, height, fine, wide } of [
  { pixels: 3, where: 'on a phone with three pixels to a point', width: 400, height: 884, fine: true },
  // Where pixels are as large as this, letters, edges and small pictures fall between them in a way of their own in each of the two apps. The figure and the ring do not. How hard the lines of a picture are can be told of the small ones as well.
  { pixels: 1, where: 'on a screen with one pixel to a point', width: 400, height: 884 },
  { pixels: 1.1, where: 'on a page that is shown a tenth larger there', width: 1280, height: 880, wide: true },
]) test.describe(where, () => {
  test.use({ deviceScaleFactor: pixels, viewport: { width, height } });

  test(`${where} the Routine screen is drawn as the classic app\'s is there, and with the same five kinds of drawing`, async ({ context, page, server, seen, tmp }) => {
    test.setTimeout(300_000);
    // The place in the third série was stored with more time left than a hold has. Then the lit part of the ring does not begin at its top but ends there.
    const { beside, go, to, same, drawnAlike, measuredAlike, onBoth, routine, control, card, time } = await bothApps({ context, page, server, tmp }, {
      routine: { psoas: { i: 7, phase: 'hold', remaining: 41 }, split: { i: 9, phase: 'hold', remaining: 85 }, pancake: { i: 9, phase: 'rest', remaining: 21 } }, done: { feet: 2 },
    });
    const how = fine ? {} : { off: 3, only: thing => thing.name === 'the figure' || thing.ring, measure: thing => thing.picture };
    // The grid's pictures are decoded exactly as large as its tiles show them.
    const pictures = () => page.evaluate(() => globalThis.__exv2.values.figures), side = pixels * await beside.locator('.gcard .g-img img').first().evaluate(figure => figure.getBoundingClientRect().height);
    await agree(async () => {
      await go(50);
      const { held, decodedBytes } = await pictures() ?? { held: 0, decodedBytes: 0 }, is = Math.sqrt(decodedBytes / 4 / held);
      return [held >= 6 && Math.abs(is - side) <= 1, `${held} pictures ${is} pixels wide, and a tile shows ${side}`];
    }, 'each figure of the grid is decoded as large as its tile shows it');
    await routine();
    await go(450);
    // The app makes every line of text a whole number of pixels high, where a browser keeps the fraction. Down the overview that adds up to two points and a half.
    if (fine) {
      await same('the overview stands as in the classic app', 3);
      await drawnAlike('the overview is drawn as in the classic app', { off: 3 });
    }
    for (const [id, says, shows] of [['psoas', 'Resume Série 2', '0:41 Hold'], ['split', 'Resume Série 3', '1:25 Hold'], ['pancake', 'Resume Série 4', '0:21 Rest']]) {
      await card(id, says);
      await go(450);
      await control('playpause', 'Pause');
      await go(450);
      if (fine) await same(`a série at ${shows} stands as in the classic app`);
      expect(await time()).toBe(shows);
      await drawnAlike(`a série at ${shows} is drawn as in the classic app`, how);
      await control('exit', 'End');
      await go(450);
    }
    // The grid and the player make their figures smaller as well, and the player writes the largest digits of the app.
    await onBoth('.tabbar [data-tab="exercises"]', tab(page, 'Exercises'));
    await go(450);
    await measuredAlike('the figures of the grid are no rougher than in the classic app', { small: '.gcard .g-img img', atLeast: 6 });
    // The row of a série showed some of these a third as wide. In a wide window the group that has them is a tap away.
    if (wide) {
      await onBoth('.chips [data-cat="stretch"]', tab(page, 'Stretching'));
      await go(450);
      await onBoth('.chips [data-group="hams"]', tab(page, 'Hamstrings'));
      await go(450);
      await measuredAlike('nor softer where they were shown smaller before', { small: '.gcard .g-img img', atLeast: 6 });
      await onBoth('.chips [data-cat="all"]', tab(page, 'All'));
      await go(450);
    }
    await onBoth('.gcard', tileOf(page, await beside.locator('.gcard .g-name').first().textContent()));
    await go(450);
    const player = (message, number) => measuredAlike(message, { large: '#player .p-img img', written: '#player ' + number, atLeast: 2 });
    await player('nor is the figure of the player, and its number is written as there', '#pReps');
    await onBoth('#player [data-mode="time"]', tab(page, 'Timer'));
    await to(1450);
    await player('as is its clock while it runs', '#pTime');
    await onBoth('#player [data-p="pausetime"]', button(page, 'Pause or resume'));
    await go(450);
    await player('and while it stands', '#pTime');
    await nothingWentWrong(page, seen);
  });
});
