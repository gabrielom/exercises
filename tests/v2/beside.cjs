// Both apps open beside each other at the same size, on one clock that the
// test stops and moves, and compared thing by thing: what the tests of single
// screens of the real app share (routine.spec.cjs, history.spec.cjs).
//
// The classic app's page is made to write in the font that the app brings
// along. Then everything can be compared, line for line and pixel for pixel,
// on any machine: what each thing says and where it stands, as a screen
// reader is told it, and how it is drawn.

const fs = require('node:fs');
const { test, expect } = require('./support.cjs');
const {
  realBuild, started, shellOf, tap, tab, classicBeside, agree, countKindsOfDrawing, kindsOfDrawing, pixelsOf, canvasSized, windowSized, inTheAppsFont, everythingTold, stopTheClock,
} = require('./app.cjs');
const { drawnOtherwise, measuredOtherwise, cutOut, nearALimit } = require('./pictures.cjs');

// ————— the classic app's page, read —————
// A test reads the screen it is about with a function that runs in the
// classic app's page, in the order of the page, and hands over two lists:
//   told     what the app has to tell a screen reader: as what, in which
//            words, and where. That is where the words stand, or a button's
//            own box, compared from the edge that holds the thing: its left
//            one, its right one or its middle
//   things   what a picture of the page is taken apart into (pictures.cjs)
// This gives such a function its words.
const giveWords = () => {
  globalThis.__reader = () => {
    const told = [], things = [];
    const view = document.getElementById('view'), bar = document.querySelector('.tabbar');
    const words = text => (text || '').trim().replace(/\s+/g, ' ');
    const place = ({ left, top, width, height }) => [left, top, width, height];
    const boxOf = element => place(element.getBoundingClientRect());
    const rangeOf = element => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return range;
    };
    const wordsOf = element => place(rangeOf(element).getBoundingClientRect());
    // Where the words belong. Letters stand in the middle of their line, and
    // Chromium leaves out what that comes to beyond whole points: it puts them
    // up to a point too high. Of those that share a baseline the largest says
    // so for all.
    const sizeOf = element => parseFloat(getComputedStyle(element).fontSize);
    const inTheirLine = ([left, top, width, height], element) => {
      const row = element.parentElement, shared = getComputedStyle(row).alignItems === 'baseline';
      const by = shared ? [...row.children].reduce((a, b) => (sizeOf(b) > sizeOf(a) ? b : a)) : element, high = by === element ? height : wordsOf(by)[3];
      const line = parseFloat(getComputedStyle(by).lineHeight), lines = Math.max(1, Math.round(high / line)), over = (line - (high - (lines - 1) * line)) / 2;
      return [left, top + (line ? over - Math.floor(over) : 0), width, height];
    };
    // A sign that the font does not have is drawn by the app, and here it comes from another font, which has it as wide as it likes.
    // Words that have not all the room are cut, and three points say so. Those are a thing of their own: beside a line of letters they are too little to be missed.
    const write = (name, element, more = {}) => {
      const box = wordsOf(element);
      const cut = element.nodeType === Node.ELEMENT_NODE && element.scrollWidth > element.clientWidth && getComputedStyle(element).textOverflow === 'ellipsis';
      if (!cut) return things.push({ name, box, ...more });
      const end = element.getBoundingClientRect().right - parseFloat(getComputedStyle(element).paddingRight);
      return things.push({ name, box: [box[0], box[1], end - box[0], box[3]], ...more }, { name: `the end of ${name}, which is cut`, box: [end - 13, box[1], 13, box[3]], close: true });
    };
    const tell = (element, role, held, more = {}) => {
      const whole = role === 'button' || role === 'tab';
      const thing = { role, says: words(element.textContent), held, whole, box: whole ? boxOf(element) : inTheirLine(wordsOf(element), element), ...more };
      if (/[⏱⇄💪]/u.test(thing.says)) thing.roomy = true;
      told.push(thing);
      // What is written in more than one weight is compared part by part, on each line that it goes over: the middle of the whole says little there.
      if (more.parts) [...element.childNodes].forEach((part, at) => [...rangeOf(part).getClientRects()].forEach((box, line) => things.push({ name: `part ${at + 1} of "${thing.says}"${line ? `, line ${line + 1}` : ''}`, box: place(box), close: true })));
      else things.push({ name: `"${thing.says}"`, box: whole ? thing.box : wordsOf(element) });
      return thing;
    };
    const roundOf = element => parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0;
    // At which of its sides a field has a line, from the left one on clockwise,
    // and how wide. A line within the field is a shadow that goes inwards. Of a
    // line of a point and a half the test browser makes one of a point, unlike
    // a phone, and says so as well: that it is another one is in its style.
    const halves = [...document.styleSheets].flatMap(sheet => [...sheet.cssRules]).filter(rule => rule.selectorText && /^\d*\.\d/.test(rule.style.border || rule.style.borderTopWidth)).map(rule => rule.selectorText);
    const linesOf = element => {
      const style = getComputedStyle(element), within = /^\S+\([^)]*\) 0px 0px 0px ([\d.]+)px inset$/.exec(style.boxShadow), half = halves.some(selector => element.matches(selector));
      return ['Left', 'Top', 'Right', 'Bottom'].map(side => (within ? Number(within[1]) : parseFloat(style[`border${side}Width`]))).map(line => (line && half && !within ? true : line));
    };
    const field = (name, element, more = {}) => things.push({ name, box: boxOf(element), corners: true, round: roundOf(element), lines: linesOf(element), ...more });
    const figure = (name, element, picture, more = {}) => things.push({ name, box: boxOf(element), corners: true, picture, ...more });
    const one = selector => view.querySelector(selector), all = selector => [...view.querySelectorAll(selector)];

    // The bar at the foot, which floats over the page and comes last. A sign belongs to its button, and to the sign before it.
    const withTheBar = (more = {}) => {
      const page = things.length, signs = [];
      told.push({ role: 'group', says: bar.getAttribute('aria-label'), held: 'middle', alone: true, whole: true, box: boxOf(bar) });
      field('the bar at the foot', bar, { soft: true, ...more });
      for (const act of bar.querySelectorAll('button')) {
        const says = act.getAttribute('aria-label') || words(act.textContent), isTab = !!act.dataset.tab;
        tell(act, isTab ? 'tab' : 'button', 'middle', { says, ...(isTab ? { chosen: String(act.classList.contains('on')) } : {}) });
        const own = things.at(-1), sign = act.querySelector('svg'), written = act.querySelector('span') || (sign ? null : act);
        Object.assign(own, { corners: true, round: roundOf(act), full: true });
        if (sign) {
          things.push({ name: 'the sign of ' + says, box: boxOf(sign), sign: true, beside: [own.name, ...signs.slice(-1)] });
          signs.push(things.at(-1).name);
        }
        if (written) write('the word on ' + says, written, { beside: [own.name] });
      }
      for (const line of bar.querySelectorAll('.rt-div')) things.push({ name: 'the line before End', box: boxOf(line), sign: true });
      for (const thing of things.slice(page)) thing.over = thing.foot = true;
      return { told, things };
    };
    return { told, things, words, boxOf, wordsOf, linesOf, inTheirLine, write, tell, field, figure, one, all, withTheBar };
  };
};

// What the app tells otherwise than the classic app's page has it, in words.
// The two round the heights of lines in their own ways, and over a page that
// comes to less than two points (`off`). From one thing to the next it is less
// than one, and so are the middles of what stands in the middle. An edge that
// holds a thing is the same in both but for the pixel that it is rounded to.
//
// A page that is longer than the window goes on under its two edges, and the
// app tells of what shows. What an edge cuts, or nearly does, counts where
// both have it (`high`, the window's).
//
// All of that is for a screen with two pixels to a point or more. Where a
// pixel is as large as a point, letters and lines are rounded to it, and the
// limits are so many times as wide (`loose`).
//
// What is v2's own is laid out in whole points, and both have it at one place
// (`exact`).
const EXACT = 0.6, FROM_THE_ONE_BEFORE = 1, AT_ITS_EDGE = 0.5, AT_ITS_MIDDLE = 1, HIGH = 1, WIDE = 1.25, AT_AN_EDGE = 3;
function toldOtherwise(model, app, off = 2, high = null, loose = 1) {
  const line = thing => `${thing.role} "${thing.says}"${thing.chosen ? (thing.chosen === 'true' ? ', chosen' : ', not chosen') : ''}`;
  if (high !== null) {
    const cut = ({ box: [, top, , height], alone }) => !alone && (top < AT_AN_EDGE || top + height > high - AT_AN_EDGE), all = [model, app].map(list => new Set(list.map(line)));
    [model, app] = [[model, all[1]], [app, all[0]]].map(([list, others]) => list.filter(thing => !cut(thing) || others.has(line(thing))));
  }
  const [there, here] = [model.map(line), app.map(line)], r = v => Math.round(v * 10) / 10, out = [];
  if (JSON.stringify(there) !== JSON.stringify(here)) {
    const missing = there.filter(told => !here.includes(told)), besides = here.filter(told => !there.includes(told));
    return [missing.length || besides.length ? `not told: ${missing.join(', ') || 'nothing'}; told besides: ${besides.join(', ') || 'nothing'}` : 'told in another order: ' + here.join(', ')];
  }
  let before = null;
  model.forEach((thing, at) => {
    if (!thing.held) return;
    const [left, top, width, height] = thing.box, [x, y, wide, high] = app[at].box, wrong = [];
    const [is, should, where, most] = { left: [x, left, 'left edge', AT_ITS_EDGE], right: [x + wide, left + width, 'right edge', AT_ITS_EDGE], middle: [x + wide / 2, left + width / 2, 'middle', AT_ITS_MIDDLE] }[thing.held];
    const lower = y + high / 2 - top - height / 2;
    if (thing.written !== undefined && thing.written !== app[at].written) wrong.push(`is written "${app[at].written}", in the classic app "${thing.written}"`);
    if (Math.abs(is - should) > most * loose) wrong.push(`its ${where} is ${r(is)} across, in the classic app ${r(should)}`);
    if (Math.abs(lower) > (thing.exact && loose === 1 ? EXACT : off)) wrong.push(`it stands ${r(y + high / 2)} down, in the classic app ${r(top + height / 2)}`);
    // What floats, or stands at the foot of the screen, stands there by itself. What stands inside a thing is not what the next one follows.
    if (before !== null && !thing.alone && Math.abs(lower - before) > (thing.exact ? EXACT : FROM_THE_ONE_BEFORE) * loose) wrong.push(`it stands ${r(Math.abs(lower - before))} too ${lower > before ? 'far from' : 'near to'} what is before it`);
    if (!thing.inside) before = lower;
    // Some texts have room of their own around them: one that wraps, and the words under a tile.
    if (!thing.roomy && Math.abs(wide - width) > WIDE * loose) wrong.push(`it is ${r(wide)} wide, in the classic app ${r(width)}`);
    if (thing.whole && Math.abs(high - height) > HIGH * loose) wrong.push(`it is ${r(high)} high, in the classic app ${r(height)}`);
    if (wrong.length) out.push(`"${thing.says}": ${wrong.join(', ')}`);
  });
  return out;
}

// Both apps, with what the test wants the classic app to hold, on one clock
// that stands still. It goes on only as far as the test says (`go`). So both
// hear a tap at one moment, and what they show at a given moment does not
// depend on how busy this machine is.
//   store   writes what the classic app holds, once, before any page has run: a function for the page and what it is handed
//   read    the function that reads the classic app's page, with the words above
//   dark    whether the device is dark
//   now     what the clock says when the two start, in milliseconds. The moment it is, where nothing is said
//   long    the page can be longer than the window
//   shell   another copy of the shell than shell/, for the app to run in
async function bothApps({ context, page, server, tmp }, { store: [store, holds], read, dark = false, now: starts, long = false, shell = null }) {
  const build = realBuild(tmp, shell);
  await server.serve(build);
  await countKindsOfDrawing(page);
  // A button that the app does not show is said at once, not at the end of the test's time.
  page.setDefaultTimeout(20000);
  if (dark) await page.emulateMedia({ colorScheme: 'dark' });
  await context.clock.install(starts === undefined ? {} : { time: starts });
  await context.addInitScript(store, holds);
  await page.goto(server.v2);
  await started(page);
  await tab(page, 'Routine').waitFor();
  const { beside, appTop } = await classicBeside(context, page, server);
  if (dark) await beside.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await inTheAppsFont(beside, build);
  await beside.evaluate(giveWords);
  await stopTheClock(context, page);
  const go = ms => context.clock.runFor(ms), classicPage = () => beside.evaluate(read);

  // The message at the foot is told as well while it is there. It has steps of its own.
  const told = async () => (await everythingTold(page, appTop)).filter(thing => !thing.live);
  // What a screen reader is told follows what is drawn by a tenth of a second
  // of the clock, so a step that asks has let some time pass before.
  //
  // Each of the two looks at the clock four times a second and not at the
  // same moments, what is left of a hold is shown rounded up and what is left
  // of the série to the nearest. Just before half a second and just before a
  // full one, counted from where a hold began, all of that comes to the same.
  const same = (message, off, loose) => agree(async () => {
    const found = toldOtherwise((await classicPage()).told, await told(), off, long ? beside.viewportSize().height : null, loose);
    return [found.length === 0, found.join(' · ')];
  }, message);
  // What lies in a row of a long list is looked for where the app says that
  // the row stands: what each of the rows above it is higher or lower adds
  // up. A row that the window cuts is told as far as it shows, so its other
  // edge says where it is.
  const inItsRow = async things => {
    const rows = things.some(thing => thing.within) ? await told() : [], high = beside.viewportSize().height;
    for (const thing of things) {
      if (!thing.within) continue;
      const { says, box: [, top, , height] } = thing.within, edge = ([, y, , tall]) => (top < 0 ? y + tall - top - height : top + height > high ? y - top : y + tall / 2 - top - height / 2);
      const aside = rows.filter(row => row.says === says).map(row => edge(row.box)).sort((a, b) => Math.abs(a) - Math.abs(b));
      thing.lower = aside[0] ?? 0;
    }
    return things;
  };
  // How the two are drawn, thing by thing. A picture arrives when it likes,
  // and is drawn at the frame after, so time goes on a little between the
  // looks: the whole page is asked for where nothing counts down, and only a
  // part of it (`only`) where something does.
  //   off      how many points further down the end of a long page may stand
  //   measure  which things are measured: the same ones, where it does not say
  // The page of the app is taken whole, and what the shell has above the app
  // is cut off here: of a page that is asked for from there on, Chromium's test
  // browser draws the lower part some hundredths of a pixel off.
  const scale = await page.evaluate(() => devicePixelRatio), toMeasure = new Set(), measured = new Set();
  const under = ({ width, height, channels, data }, rows) => ({ width, height: height - rows, channels, data: data.subarray(rows * width * channels) });
  const drawnAlike = async (message, { only = () => true, off, measure = only } = {}) => {
    let last;
    await agree(async () => {
      await go(50);
      const counted = [];
      const [there, here] = [pixelsOf(await beside.screenshot()), under(pixelsOf(await page.screenshot()), Math.round(appTop * scale))], things = await inItsRow((await classicPage()).things);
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
  // One tap on both, at one moment of the clock that stands still: on what a
  // selector or a locator finds in the classic app's page, and on what a
  // locator finds in the app. From there
  // `to` goes on to so many milliseconds after it.
  let tapped = 0;
  const now = () => page.evaluate(() => Date.now());
  const onBoth = async (selector, locator) => {
    tapped = await now();
    await (typeof selector === 'string' ? beside.locator(selector).first() : selector).click();
    await tap(page, locator);
  };
  const to = async ms => go(tapped + ms - await now());
  // The mouse held down on both, in the middle of what a locator finds in the
  // classic app's page. It lifts elsewhere, which is no tap.
  const eachMouse = [[beside, 0], [page, appTop]];
  const hold = async locator => {
    const { x, y, width, height } = await locator.boundingBox();
    for (const [of, down] of eachMouse) {
      await of.mouse.move(x + width / 2, y + height / 2 + down);
      await of.mouse.down();
    }
    await go(200);
  };
  const letGo = async () => {
    for (const [of, down] of eachMouse) {
      await of.mouse.move(5, 300 + down);
      await of.mouse.up();
    }
    await go(200);
  };
  // The classic app looks at the clock every quarter of a second from its
  // first série on, and what ends between two looks ends late there. Where
  // every tap that holds or lets go falls on a look, every end does as well,
  // and the two stay together. This goes on to the next one.
  const toALook = async () => to(Math.ceil((await now() - tapped) / 250) * 250);
  // One of the three tabs, by its name.
  const show = name => onBoth(`.tabbar [data-tab="${name.toLowerCase()}"]`, tab(page, name));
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
    await windowSized(beside, width, height - appTop);
    await page.setViewportSize({ width, height });
    await canvasSized(page, width, height - appTop);
    await go(450);
  };
  // One turn of the wheel on both, at the same place. Where the test browser
  // only plays a screen with two pixels to a point, it scrolls a page by what
  // the test says and tells the page of half as much (`deltaY`: 120 on one
  // pixel to a point, 60 on two, 40 on three). The app goes by what it is
  // told, so it is told twice as much.
  const push = async (by, [x, y] = [195, 240]) => {
    await beside.mouse.move(x, y);
    await beside.mouse.wheel(0, by);
    await page.mouse.move(x, y + appTop);
    await page.mouse.wheel(0, by * scale);
    await go(1450);
  };
  // How far down the classic app's page is.
  const place = () => beside.evaluate(() => scrollY);
  return { build, beside, appTop, scale, go, to, toALook, now, classicPage, told, same, drawnAlike, neverMeasured, onBoth, hold, letGo, show, resize, push, place };
}
const nothingWentWrong = async (page, seen, shellSays = []) => {
  expect.soft((await kindsOfDrawing(page)).length, 'the app asked the browser for five kinds of drawing in all, as many as without this screen').toBeLessThanOrEqual(5);
  expect.soft((await shellOf(page)).errors, shellSays.length ? 'the shell notes what it could not have, and nothing else' : 'no errors in the shell').toEqual(shellSays);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
  expect.soft(seen.foreign, 'no request left the origin').toEqual([]);
};

module.exports = { bothApps, toldOtherwise, nothingWentWrong };
