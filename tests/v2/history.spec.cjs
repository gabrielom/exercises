// The History screen of the real app (v2/, see real.spec.cjs), with the
// classic app's own page open beside it at the same size, in the same font and
// on one clock that the test stops and moves (beside.cjs).

const fs = require('node:fs');
const path = require('node:path');
const { test, expect, REPO } = require('./support.cjs');
const { quiet, tap, tab, button, said, agree, drawnFine, fingersOn, wordsAt } = require('./app.cjs');
const { bothApps, nothingWentWrong } = require('./beside.cjs');

test.use({ deviceScaleFactor: 2, viewport: { width: 390, height: 844 }, timezoneId: 'America/Sao_Paulo' });
test.skip(({ browserName }) => browserName !== 'chromium', 'the real app is run in Chromium only');
test.skip(() => !fs.existsSync(path.join(REPO, 'v2', 'release.json')), 'there is no built app in v2/: build it, or pull the commit the "v2 build" workflow made');

// ————— the classic app's page, read —————
// Its History screen, the sheet of an exercise where one is open, and the bar
// at the foot (beside.cjs says how, and what for).
const historyPage = () => {
  const { told, things, words, boxOf, inTheirLine, write, tell, field, figure, one, all, withTheBar } = globalThis.__reader();
  const sign = (name, element, beside = []) => things.push({ name, box: boxOf(element), sign: true, beside });
  const shown = elements => [...elements].filter(element => element.getClientRects().length);
  // A button or a row that is told as one thing: all that is written in it, as it is read.
  const whole = (element, role, written, more = {}) => {
    const thing = { role, says: words(written.map(part => part.textContent).join(' ')), held: 'middle', whole: true, box: boxOf(element), ...more };
    told.push(thing);
    return thing;
  };

  // The player, where it lies over all of that. It has its own tests (real.spec.cjs), and here is what its card throws on the page under it.
  const player = document.querySelector('.player-overlay:not([hidden]) .p-card');
  if (player) {
    const [left, top, width, height] = boxOf(player);
    things.push({ name: 'the shadow of the player\'s card', box: [left - 30, top + height + 2, width + 60, 50], over: true, soft: true });
    return { told, things };
  }

  // The sheet of an exercise, which lies over all of that: while it is open nothing else is told.
  const sheet = document.getElementById('sheet');
  if (!sheet.hidden) {
    const of = selector => sheet.querySelector(selector), every = selector => [...sheet.querySelectorAll(selector)], card = of('.sh-card');
    told.push({ role: 'dialog', says: card.getAttribute('aria-label'), held: 'middle', whole: true, box: boxOf(card) });
    // It is as high as its lines together, each of which the app makes a whole number of pixels high.
    field('the sheet', card, { uneven: true, rows: 1.3 });
    field('the lines around the totals', of('.sh-stats'), { soft: true });
    field('the chip of the sheet', of('.sh-chip'), { faint: true });
    tell(of('.sh-chip'), 'text', 'left', { inside: true });
    field('the cross\'s field', of('.sh-close'));
    told.push({ role: 'button', says: of('.sh-close').getAttribute('aria-label'), held: null, box: boxOf(of('.sh-close')) });
    sign('the cross', of('.sh-close svg'), ['the cross\'s field']);
    figure('the figure', of('.sh-fig img'), 'small', { rounded: true });
    tell(of('.sh-name'), 'heading', 'left');
    if (words(of('.sh-subname').textContent)) tell(of('.sh-subname'), 'text', 'left');
    every('.sh-stats > span').forEach((total, at) => {
      const [value, label] = total.children, name = `total ${at + 1}`;
      told.push({ role: 'text', says: words(value.textContent + ' ' + label.textContent), held: 'middle', inside: true, box: boxOf(total) });
      write(name, value);
      write('the words of ' + name, label, { beside: [name] });
    });
    if (of('.sh-sets')) tell(of('.sh-sets'), 'text', 'left', { roomy: true, parts: true });
    every('.sh-col').forEach((column, at) => {
      const [value, track, month] = column.children, name = `bar ${at + 1}`;
      told.push({ role: 'text', says: words(value.textContent + ' ' + month.textContent), held: 'middle', inside: true, box: boxOf(column) });
      field(name, track.firstElementChild);
      write('the weight over ' + name, value, { beside: [name] });
      write('the month under ' + name, month, { beside: [name] });
    });
    const [open, bin] = [of('.sh-open'), of('.sh-bin')];
    tell(open, 'button', 'middle');
    things.at(-1).corners = true;
    things.at(-1).round = 12;
    write('the words on Open exercise', open.firstChild, { beside: [things.at(-1).name] });
    sign('the sign of Open exercise', open.querySelector('svg'), ['the words on Open exercise']);
    told.push({ role: 'button', says: bin.getAttribute('aria-label'), held: 'middle', whole: true, box: boxOf(bin) });
    field('the bin\'s field', bin);
    sign('the bin', bin.querySelector('svg'), ['the bin\'s field']);
    for (const thing of things) thing.over = true;
    return { told, things };
  }

  tell(one('.h-title'), 'heading', 'left');
  // The two signs are small, and in the app a finger has the room around them as well: only the signs are compared.
  for (const [act, name] of [[one('.h-actions .themebtn'), 'the sun'], [one('.h-actions .iconbtn'), 'the gear']]) {
    told.push({ role: 'button', says: act.getAttribute('aria-label'), held: null, box: boxOf(act) });
    // While a finger rests on it, the gear stands on a round field, and the sun does not.
    if (act.matches('.iconbtn:active')) field(`the field of ${name}`, act, { filled: true });
    sign(name, act.querySelector('svg'), name === 'the gear' ? ['the sun'] : []);
  }

  all('.h-tile').forEach((tile, at) => {
    const name = `tile ${at + 1}`, [number, says] = [tile.querySelector('b'), tile.querySelector('span')], pressed = tile.getAttribute('aria-pressed');
    field(name, tile);
    whole(tile, pressed === null ? 'text' : 'switch', [number, says], pressed === null ? {} : { chosen: pressed });
    write(`the number of ${name}`, number, { beside: [name] });
    write(`the words of ${name}`, says, { beside: [`the number of ${name}`] });
    if (tile.querySelector('svg')) sign(`the sign of ${name}`, tile.querySelector('svg'), [name]);
  });

  if (one('.heat')) {
    const window = one('.heat-scroll').getBoundingClientRect(), legend = one('.heat-legend');
    field('the calendar', one('.heat'));
    // In a narrow window it goes over two lines, and the app's box of them has all the room.
    tell(one('.heat-top > span'), 'text', 'left', { parts: true, roomy: true });
    // Two words with the four shades between them. A word that is nobody's element is given one, which changes nothing.
    for (const word of [...legend.childNodes].filter(node => node.nodeType === Node.TEXT_NODE)) {
      const range = document.createRange();
      range.selectNodeContents(word);
      const { left, top, width, height } = range.getBoundingClientRect(), box = [left, top, width, height];
      told.push({ role: 'text', says: words(word.data), held: 'left', inside: true, box: inTheirLine(box, legend) });
      things.push({ name: `"${word.data}"`, box });
    }
    legend.querySelectorAll('i').forEach((shade, at) => field(`shade ${at + 1}`, shade));
    all('.heat-heads span').slice(1).forEach((day, at) => {
      tell(day, 'text', 'middle', { inside: true });
      Object.assign(things.at(-1), { name: `the ${at + 1}. day of the week`, close: true });
    });
    // What the calendar's own window cuts is left to the card.
    const inside = element => { const box = element.getBoundingClientRect(); return box.top >= window.top - 0.5 && box.bottom <= window.bottom + 0.5; };
    for (const month of all('.heat-mon')) if (month.textContent && inside(month)) write(`the month ${month.textContent}`, month);
    for (const square of all('.heat-grid i')) if (inside(square)) field('the square of ' + square.title.split(' ')[0], square, { square: true });
  }

  // Down a long list what each line is higher or lower in the app adds up. So
  // the name of a list, a row and all that lies in it are compared where the
  // app has them, and a card where the first of its rows is.
  const its = (thing, from) => { for (const one of things.slice(from)) one.within ??= { says: thing.says, box: thing.box }; };
  for (const block of all('.h-lab, .h-card.list, .empty')) {
    const start = things.length;
    if (block.matches('.h-lab, .empty')) {
      its(tell(block, 'text', block.matches('.empty') ? 'middle' : 'left', block.matches('.empty') ? { roomy: true, parts: true, says: words(block.innerText) } : {}), start);
      continue;
    }
    field(`card ${all('.h-card.list').indexOf(block) + 1}`, block, { rows: 3.2 });
    for (const row of block.querySelectorAll('.d-row, .x-head, .x-row, .w-row')) {
      const main = row.querySelector('.d-main, .x-main'), from = things.length === start + 1 ? start : things.length;
      // Its ground and the lines above it.
      things.push({ name: 'the row of ' + words((main ? main.firstElementChild : row).textContent), box: boxOf(row.closest('.swipe') || row), corners: true, soft: true, layers: true });
      if (!main) { its(tell(row, 'text', 'left'), from); continue; }
      const aside = row.closest('.swipe.open, .swipe.dragging'), before = things.length;
      if (aside) {
        const bin = aside.querySelector('.swipe-del');
        told.push({ role: 'button', says: bin.getAttribute('aria-label'), held: 'middle', whole: true, inside: true, box: boxOf(bin) });
        sign('the bin', bin.querySelector('svg'));
      }
      const [name, about] = main.children, of = name.textContent, right = row.querySelector('.x-w');
      const chips = shown(row.querySelectorAll('.d-chip')), weights = right ? shown(right.querySelectorAll('b, .wchip')) : [];
      const itself = whole(row, row.matches('.w-row') ? 'text' : 'button', [name, about, ...chips, ...weights], aside ? { held: 'left', roomy: true } : {});
      write(of, name);
      write('what stands under ' + of, about, { beside: [of] });
      chips.forEach((chip, at) => {
        field(`chip ${at + 1} of ${of}`, chip, at ? { beside: [`chip ${at} of ${of}`] } : {});
        write(`the words of chip ${at + 1} of ${of}`, chip, { beside: [`chip ${at + 1} of ${of}`] });
      });
      if (row.querySelector('.d-chev')) sign('the sign of ' + of, row.querySelector('.d-chev svg'), [of]);
      row.querySelectorAll('.x-bars i').forEach((bar, at) => field(`bar ${at + 1} of ${of}`, bar, { square: true }));
      weights.forEach(weight => {
        const chip = weight.matches('.wchip'), called = chip ? 'the change of ' : 'the weight of ';
        if (chip) field(called + of, weight);
        write((chip ? 'the words of ' : '') + called + of, weight, { beside: chip ? [called + of] : [of] });
      });
      // What the card cuts off of a row that lies aside is left to the row's own place.
      if (aside) things.push(...things.splice(before).filter(({ box: [left, , width] }) => left + width < block.getBoundingClientRect().right - 2));
      its(itself, from);
    }
  }
  // The bar's shadow falls on whatever part of a long list lies under it, 20 points around the bar and 6 further down. What lies in it is not compared.
  return withTheBar({ shade: 26 });
};

// A year of somebody who trains, as the classic app stores it. Written in the
// page, whose days are the browser's.
//   sessions   how many days ago, and of each exercise how many sets, of what (one for all or one for each set), with which weight
//   changes    how many days ago a weight was set by hand, from what to what
const holdsLog = ({ sessions, changes, now }) => {
  if (location.protocol === 'about:' || localStorage.getItem('exercises.log')) return;
  const two = n => String(n).padStart(2, '0'), dayOf = t => { const d = new Date(t); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
  const at = (back, minutes) => { const d = new Date(now); d.setDate(d.getDate() - back); d.setHours(17, minutes, 0, 0); return d.getTime(); };
  const log = [], wlog = [];
  for (const [back, ...exercises] of sessions) {
    exercises.forEach(([ex, sets, each, w, mode = 'reps'], nth) => {
      for (let i = 0; i < sets; i++) {
        const t = at(back, nth * 7) + i * 60000;
        log.push({ t, d: dayOf(t), ex, mode, v: Array.isArray(each) ? each[i] : each, ...(w ? { w } : {}) });
      }
    });
  }
  for (const [back, ex, from, to] of changes) {
    const t = at(back, 1);
    wlog.push({ t, d: dayOf(t), ex, from, to });
  }
  localStorage.setItem('exercises.log', JSON.stringify(log.sort((a, b) => a.t - b.t)));
  localStorage.setItem('exercises.wlog', JSON.stringify(wlog.sort((a, b) => a.t - b.t)));
};
// A Wednesday in October, in the evening.
const NOW = new Date('2026-10-14T18:20:00-03:00').getTime();
const HOLD = [1, 60, 0, 'time'];
const SESSIONS = [
  [0, ['pec-deck', 3, 30, 45], ['chest-press', 3, [30, 30, 28], 52.5], ['bench-press-flat', 3, 30, 30], ['triceps-pushdown', 2, 30, 35]],
  [1, ['calf-stretch', 2, 60, 0, 'time'], ['arch-pointe-stretch', ...HOLD], ['elephant-walks', ...HOLD], ['jefferson-curl', 1, 90, 0, 'time'], ['frog-hold', ...HOLD]],
  [2, ['hip-abductor', 3, 30, 60], ['leg-press-90', 3, 30, 120], ['ab-iso-hold', 3, 60, 0, 'time'], ['push-up', 3, 10], ['figure-four', ...HOLD]],
  [3, ['lat-pulldown-underhand', 3, 30, 40], ['rope-pulldown', 3, 30, 25], ['chin-up', 4, 10]],
  // One of them with more weight for a set and then with less, which are two changes of one weight on one day.
  [5, ['hip-thrust', 3, 30, 80], ['leg-curl-lying-single', 1, 30, 10], ['leg-curl-lying-single', 1, 30, 12.5], ['leg-curl-lying-single', 1, 30, 10]],
  [6, ['pec-deck', 3, 30, 42.5], ['chest-press', 3, 30, 50]],
  [9, ['smith-bench-press', 3, 30, 30], ['thoracic-rotation', ...HOLD], ['split-pnf', ...HOLD]],
  [10, ['chin-up', 3, 10]],
  // Before that the same two every few days, with a weight that climbed over the year.
  ...[13, 16, 20, 23, 27, 30, 41, 48, 55, 62, 76, 90, 104, 120, 141, 160, 185, 210, 230, 251, 280, 300, 330]
    .map((back, i) => [back, ['pec-deck', 3, 30, 42.5 - Math.floor(i / 3) * 2.5], ['hip-abductor', i % 4 ? 3 : 12, 30, 60 - Math.floor(i / 5) * 5]]),
];
const CHANGES = [
  [0, 'pec-deck', 42.5, 45], [0, 'chest-press', 50, 52.5], [2, 'hip-abductor', 65, 60], [6, 'leg-press-90', 110, 120], [30, 'pec-deck', 40, 42.5],
  // One of them is stored as a text, which the classic app takes for another weight than the number and says came to nothing.
  [31, 'rope-pulldown', 22.5, 25], [33, 'leg-press-horizontal', 40, '40'], [62, 'hip-thrust', 70, 80], [90, 'pec-deck', 37.5, 40],
];
// Beside the squares stands in v2 how many weeks in a row something was
// logged, from Monday to Sunday and up to this one or up to the last. The
// classic app has no such line. It is written into its page, counted there.
const weeksInARow = () => {
  document.head.append(Object.assign(document.createElement('style'), { textContent: '.heat-top { gap: 10px; } .heat-top b { font-weight: 600; color: var(--accent-dark); }' }));
  const two = n => String(n).padStart(2, '0'), dayOf = at => `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
  const mondayOf = day => { const at = new Date(day + 'T12:00'); at.setDate(at.getDate() - (at.getDay() + 6) % 7); return at; };
  const write = () => {
    const since = document.querySelector('.heat-top > span');
    if (!since || since.querySelector('b')) return;
    const weeks = new Set(JSON.parse(localStorage.getItem('exercises.log') || '[]').map(({ d }) => dayOf(mondayOf(d)))), at = mondayOf(dayOf(new Date()));
    if (!weeks.has(dayOf(at))) at.setDate(at.getDate() - 7);
    let inARow = 0;
    for (; weeks.has(dayOf(at)); at.setDate(at.getDate() - 7)) inARow += 1;
    if (inARow < 2) return;
    since.firstChild.appendData('\u00a0· ');
    since.append(Object.assign(document.createElement('b'), { textContent: `${inARow} weeks in a row`.replaceAll(' ', '\u00a0') }));
  };
  new MutationObserver(write).observe(document.getElementById('view'), { childList: true, subtree: true });
  write();
};
// Each row of a list is a fifth of a point higher in the app, whose lines are
// whole pixels high: the fourteen of them on a screen come to three points.
const LIST = 3.2, listIn = high => Math.max(LIST, high / 59 * 0.23);
// The bar at the foot is compared where nothing lies under it. Over a list the
// letters under its shadow are off by what the list is, and the bar is not.
const OnThePage = thing => !thing.foot;
async function bothHistories(fixtures, { sessions = SESSIONS, changes = CHANGES, ...look } = {}) {
  const both = await bothApps(fixtures, { store: [holdsLog, { sessions, changes, now: NOW }], read: historyPage, now: NOW, long: true, ...look });
  const { page } = fixtures, { beside, onBoth, show } = both;
  await beside.evaluate(weeksInARow);
  // A tap on both, on something that is on the screen of both: a row by how it begins, and a button by its name.
  const starting = words => page.getByRole('button', { name: new RegExp('^' + words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' ') });
  const rowOn = words => beside.locator('.d-row, .x-row').filter({ has: beside.locator(`b:text-is("${words}")`) }).first();
  const row = async words => {
    await onBoth(rowOn(words), starting(words));
    await both.go(450);
  };
  const weights = async () => {
    await onBoth('.h-tile.link', page.getByRole('switch'));
    await both.go(450);
  };
  const history = async () => {
    await show('History');
    await both.go(450);
  };
  // The classic app measures how high five weeks are when it draws the page, and shows more or fewer of them once the window is another one. So after a
  // change of the window its page is drawn anew, by a tap on the tab that shows. The app sees to that by itself and is not tapped.
  const drawnAnew = async () => {
    await beside.click('.tabbar [data-tab="history"]');
    await both.go(450);
  };
  // The wheel over the list. Over the calendar it is the calendar that is scrolled, and nothing around it.
  const push = (by, at = [195, 600]) => both.push(by, at);
  // The page, or the sheet that lies over it, against the classic app's: what it says, and how it is drawn.
  const alike = async (what, { only = OnThePage, measure } = {}) => {
    await both.same(what + ' says what it says in the classic app, and where', listIn(beside.viewportSize().height));
    await both.drawnAlike(what + ' is drawn as in the classic app', { only, measure: measure ?? (only === OnThePage ? () => true : only) });
  };
  // The message at the foot, which stands on both. It is gone after five seconds, or once its Undo was tapped.
  const message = async words => {
    await both.go(450);
    expect(await beside.locator('#toast.show').evaluate(toast => toast.firstChild.data)).toBe(words);
    await expect(said(page, words)).toHaveCount(1);
  };
  const undo = async () => {
    await onBoth('.toast-undo', button(page, 'Undo'));
    await both.go(450);
  };
  // What each of the two has stored of the sets and of the weight changes.
  const stored = () => page.evaluate(() => {
    // A weight change that was deleted leaves a note behind, for the other devices.
    const read = key => JSON.parse(localStorage.getItem(key) || '[]').filter(entry => !entry.deleted).map(({ t, d, ex }) => `${d} ${ex} ${t}`).sort();
    return { app: [read('exv2.data.log'), read('exv2.data.wlog')], classic: [read('exercises.log'), read('exercises.wlog')] };
  });
  const storedAlike = async why => { const { app, classic } = await stored(); expect(app, why).toEqual(classic); return classic.map(of => of.length); };
  // Where a row stands on each of the two pages, by how it begins: left, top, width and height, from the top of the app's part.
  const placesOf = async words => {
    const there = await beside.evaluate(words => {
      const row = [...document.querySelectorAll('.d-row, .x-row, .w-row')].find(row => row.querySelector('b').textContent === words), { left, top, width, height } = row.getBoundingClientRect();
      return [left, top, width, height];
    }, words);
    const here = (await both.told()).find(thing => thing.says.startsWith(words + ' '));
    if (!here) throw new Error('the app does not tell of a row that begins with ' + words);
    return [there, here.box];
  };
  return { ...both, history, drawnAnew, starting, rowOn, row, weights, push, alike, message, undo, storedAlike, placesOf };
}

test('the History screen says and draws what the classic app\'s does: three numbers, five weeks of squares, the days, one of them with its exercises, and the weight changes in their place', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(300_000);
  const { beside, alike, same, go, onBoth, hold, letGo, neverMeasured, history, row, weights, push, place } = await bothHistories({ context, page, server, tmp });
  await history();
  await alike('the page');
  for (const sign of ['.themebtn', '.iconbtn']) {
    await hold(beside.locator('.h-actions ' + sign));
    await alike(`the page with a finger on its ${sign === '.iconbtn' ? 'gear' : 'sun'}`);
    await letGo();
  }
  await push(3000);
  expect(await place(), 'thirty days are more than one window shows').toBeGreaterThan(1200);
  await alike('its end');
  await push(-3000);
  await row('Mon, Oct 12');
  await alike('a day that is open');
  await push(380);
  await alike('what follows it');
  await row('Mon, Oct 12');
  await alike('the same day, closed again,');
  await push(-3000);
  await weights();
  await alike('the page of weight changes');
  for (const by of [400, 400]) {
    await push(by);
    await alike('the changes of older months');
  }
  await push(3000);
  await alike('the end of the weight changes');
  await push(-3000);
  await weights();
  await alike('the page with the days again');
  await push(30);
  await onBoth('[data-act="gear"]', button(page, 'Settings'));
  await go(450);
  await expect(page.getByRole('heading', { name: 'Settings', exact: true }), 'the gear opens Settings').toHaveCount(1);
  await onBoth('[data-act="h-back"]', button(page, 'Back'));
  await go(450);
  await same('and the way back from there leads to the days, at the top of the page', LIST);
  // The days that no window showed are like those that one did.
  expect(neverMeasured().filter(name => !/ \w{3}, \w{3} \d+$|^\w{3}, \w{3} \d+$/.test(name)), 'and everything on these pages was measured at least once').toEqual([]);
  await nothingWentWrong(page, seen);
});

test('a tap on an exercise of an open day lifts it out as a sheet that says and shows what the classic app\'s does. The cross, a tap beside it, Escape and Back close it, and its two buttons open the exercise and delete its sets', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(300_000);
  const both = await bothHistories({ context, page, server, tmp }), { beside, appTop, go, same, alike, neverMeasured, history, row, onBoth, message, undo, storedAlike } = both;
  const sheet = what => alike(what, { only: thing => thing.over });
  const cross = async () => { await onBoth('.sh-close', button(page, 'Close')); await go(450); };
  await history();
  await row('Mon, Oct 12');

  // ————— what is on it —————
  await row('Hip Abductor Machine');
  await sheet('the sheet of an exercise with a weight');
  expect(await quiet(page), 'while it is open no other build is started').toBe(false);
  await cross();
  await same('the cross closes it', LIST);
  expect(await quiet(page)).toBe(true);
  await both.push(300);
  await row('Plank Hold');
  await sheet('that of a hold, which has no weight and no year,');
  // Beside it: at the left of the window, and at its foot.
  for (const of of [[beside, 0], [page, appTop]]) await of[0].mouse.click(15, 300 + of[1]);
  await go(450);
  await same('a tap beside it closes it and does nothing else', LIST);
  await row('Push-up');
  await sheet('that of an exercise without a weight');
  // The card itself is not beside it.
  await onBoth('.sh-name', page.getByRole('heading', { name: 'Push-up' }));
  await go(450);
  await same('a tap on the card leaves it open');
  for (const of of [beside, page]) await of.keyboard.press('Escape');
  await go(450);
  await same('Escape closes it', LIST);
  await row('Push-up');
  await page.goBack();
  await beside.click('.sh-close');
  await go(450);
  await same('and so does Back', LIST);

  // ————— its two buttons —————
  await row('Leg Press 90°');
  await sheet('that of an exercise that was never done before that day');
  const before = await storedAlike('nothing was logged or deleted so far');
  await onBoth('.sh-bin', button(page, 'Delete these sets'));
  await message('Deleted · Leg Press 90°');
  expect(await storedAlike('the same sets are gone from both')).toEqual([before[0] - 3, before[1]]);
  await go(5000);
  await same('they are gone from the day as well', LIST);
  await row('Push-up');
  await onBoth('.sh-bin', button(page, 'Delete these sets'));
  await message('Deleted · Push-up');
  await undo();
  expect(await storedAlike('and Undo brings the last ones back')).toEqual([before[0] - 3, before[1]]);
  await go(450);
  await same('to the day as well', LIST);
  await row('Push-up');
  await onBoth('.sh-open', button(page, 'Open exercise'));
  await go(450);
  await expect(page.getByRole('heading', { name: 'Push-up', exact: true }), 'Open exercise opens the player on it').toHaveCount(1);
  expect(await beside.locator('#player .p-name').first().textContent()).toBe('Push-up');
  const count = await beside.locator('#player .p-count, #player [id="pCount"]').first().textContent();
  await expect(said(page, count.trim()), 'among the exercises of that day').toHaveCount(1);
  await onBoth('#player [data-p="done"]', button(page, 'Done'));
  await go(450);
  await onBoth('#player [data-p="close"]', button(page, 'Close'));
  await go(5450);
  await storedAlike('what is logged there is logged in both');
  await both.push(-3000);
  await alike('and stands on the list as soon as the player is closed: the page');
  expect(neverMeasured().filter(name => /sheet|cross|figure|total|bar \d$|bin|Open exercise|weight over|month under/.test(name)), 'and everything on the sheets was measured').toEqual([]);
  await nothingWentWrong(page, seen);
});

test('a row that is pulled aside with the mouse uncovers its bin as in the classic app: the bin deletes a day, an exercise of a day or a weight change, Undo brings it back, and anything else puts the row back', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(300_000);
  const both = await bothHistories({ context, page, server, tmp }), { beside, appTop, go, same, alike, history, row, weights, onBoth, message, undo, storedAlike, placesOf, push, now } = both;
  // The mouse takes a row by its left end on both pages and pulls it to the right, in steps, or to the left. It lets go when the test says so.
  const pull = async (words, ...ways) => {
    const places = await placesOf(words);
    for (const [of, [left, top, , height], down] of [[beside, places[0], 0], [page, places[1], appTop]]) {
      const [x, y] = [left + 60, top + height / 2 + down];
      await of.mouse.move(x, y);
      await of.mouse.down();
      for (const way of ways) await of.mouse.move(x + way, y, { steps: 5 });
    }
    await go(450);
  };
  const letGo = async () => {
    for (const of of [beside, page]) await of.mouse.up();
    await go(450);
  };
  const bin = async () => { await onBoth('.swipe.open .swipe-del', button(page, 'Delete')); };
  // A press on the bin that goes on for so many points before it lifts, and is still on it.
  const binAside = async by => {
    const [there, here] = [await beside.locator('.swipe.open .swipe-del').boundingBox(), await button(page, 'Delete').boundingBox()];
    for (const [of, { x, y, height }] of [[beside, there], [page, here]]) {
      await of.mouse.move(x + 12, y + height / 2);
      await of.mouse.down();
      await of.mouse.move(x + 12 + by, y + height / 2, { steps: 5 });
    }
    await go(450);
    await same('a press on the bin pulls nothing', LIST);
    for (const of of [beside, page]) await of.mouse.up();
  };
  await history();

  // ————— a day —————
  await pull('Yesterday', 50);
  await alike('a day under the mouse, 50 points aside,');
  await letGo();
  await alike('let go it rests where its bin is free: the page');
  await onBoth('.h-title', page.getByRole('heading', { name: 'History' }));
  await go(450);
  await same('a tap elsewhere puts it back', LIST);
  await pull('Yesterday', 200);
  await alike('no pull takes it further than 90 points: the page');
  await letGo();
  await onBoth(both.rowOn('Yesterday'), both.starting('Yesterday'));
  await go(450);
  await same('a tap on the row itself puts it back and does not open it', LIST);
  await pull('Yesterday', 30);
  await letGo();
  await same('after a short pull it goes back by itself', LIST);
  await pull('Yesterday', -60);
  await same('and to the left it goes nowhere', LIST);
  await letGo();
  await pull('Today', 80);
  await letGo();
  await pull('Yesterday', 80);
  await same('one row at a time lies aside', LIST);
  await letGo();
  await push(60);
  await same('a page that is scrolled puts it back', LIST);
  await push(-300);
  await pull('Yesterday', 80);
  await letGo();
  const sun = async theme => { await onBoth('.h-actions .themebtn', button(page, 'Toggle theme')); await message('Theme: ' + theme); };
  await sun('light');
  await same('and so does the sun', LIST);
  await sun('dark');
  await go(5000);
  await alike('in the dark that the sun has brought the page');
  await sun('auto');
  await go(5000);
  const before = await storedAlike('nothing was deleted so far');
  await pull('Yesterday', 80);
  await letGo();
  await bin();
  await message('Deleted · Yesterday');
  expect(await storedAlike('the bin deletes the day from both')).toEqual([before[0] - 6, before[1]]);
  await go(5000);
  await alike('and from the page, which');
  await pull('Today', 80);
  await letGo();
  await binAside(50);
  await message('Deleted · Today');
  await undo();
  expect(await storedAlike('Undo brings a day back')).toEqual([before[0] - 6, before[1]]);
  await same('to where it was', LIST);

  // ————— an exercise of a day —————
  await row('Mon, Oct 12');
  await pull('Hip Abductor Machine', 80);
  await alike('an exercise that lies aside');
  await letGo();
  await bin();
  await message('Deleted · Hip Abductor Machine');
  expect(await storedAlike('its sets of that day are gone')).toEqual([before[0] - 9, before[1]]);
  await go(5000);
  await same('and the day stays open', LIST);

  // ————— a weight change —————
  await weights();
  await pull('Chest Press Machine', 80);
  await letGo();
  await alike('a weight change that lies aside');
  await bin();
  await message('Deleted · Chest Press Machine');
  expect(await storedAlike('what was set by hand is no longer noted, and no set is gone')).toEqual([before[0] - 9, before[1] - 1]);
  await undo();
  expect(await storedAlike('until it is brought back')).toEqual([before[0] - 9, before[1]]);
  await same('to the list as well', LIST);

  // ————— on its way —————
  // The row glides to its rest within 180 milliseconds, and is on its way after 60.
  await weights();
  const at = async () => Math.round((await placesOf('Today'))[1][0]);
  const rests = await at();
  await pull('Today', 80);
  expect(await at()).toBe(rests + 80);
  for (const of of [beside, page]) await of.mouse.up();
  await go(450);
  expect(await at()).toBe(rests + 76);
  await nothingWentWrong(page, seen);
  expect(await now()).toBeGreaterThan(NOW);
});

test('the calendar has a scroll of its own, as in the classic app: the wheel over it walks back through the year and moves nothing else, and whatever draws the page anew opens it on this week', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(300_000);
  const both = await bothHistories({ context, page, server, tmp }), { beside, alike, same, history, row, weights, push, place } = both;
  const OVER_IT = [195, 300], calendar = () => beside.evaluate(() => Math.round(document.querySelector('.heat-scroll').scrollTop));
  await history();
  const end = await calendar();
  expect(end, 'a year is more than its window shows').toBeGreaterThan(1500);
  await push(-300, OVER_IT);
  expect(await calendar()).toBe(end - 300);
  await alike('five weeks of the summer: the page');
  await push(-5000, OVER_IT);
  expect(await calendar()).toBe(0);
  await alike('its first five weeks: the page');
  await push(100);
  expect(await place()).toBe(100);
  await push(-300, [195, 200]);
  expect(await place(), 'at its end the page around it does not go on').toBe(100);
  await same('in the app neither', LIST);
  await push(160, [195, 200]);
  await push(-300);
  await alike('a little further on: the page');
  await row('Yesterday');
  expect(await calendar(), 'a tap on a day draws the page anew').toBe(end);
  await alike('the page with that day open');
  await push(-700, OVER_IT);
  await weights();
  expect(await calendar()).toBe(end);
  await push(-700, OVER_IT);
  await alike('the weight changes of the spring: the page');
  await nothingWentWrong(page, seen);
});

test('a mouse that rests on a square of the calendar or on a weight\'s bar brings up the words that it brings up there in the classic app, and none beside them', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(240_000);
  const both = await bothHistories({ context, page, server, tmp }), { beside, history, row, weights, push, go, appTop, placesOf } = both;
  const OVER_IT = [195, 300], here = (x, y) => wordsAt(page, x, y + appTop), there = (x, y) => wordsAt(beside, x, y);
  // The mouse rests on one place of both pages. Down the list a row can stand a little higher in the app.
  const rest = async (x, y, lower = 0) => {
    await Promise.all([page.mouse.move(x, y + lower + appTop), beside.mouse.move(x, y)]);
    return Promise.all([here(x, y + lower), there(x, y)]);
  };
  // Everything of its kind that shows on the classic app's page has words. The mouse rests on each, to the right of it and above it, so far from its edge.
  const onEach = async (selector, least, { right, above, lower }) => {
    const all = await beside.locator(selector).evaluateAll(all => all.flatMap(one => {
      const { left, top, width, height } = one.getBoundingClientRect(), on = document.elementFromPoint(left + width / 2, top + height / 2);
      return on && one.contains(on) ? [[left, top, width, height]] : [];
    }));
    expect(all.length, `so many of ${selector} show`).toBeGreaterThanOrEqual(least);
    const said = [];
    for (const [left, top, width, height] of all) {
      for (const [x, y] of [[left + width / 2, top + height / 2], ...(right ? [[left + width + right, top + height / 2]] : []), ...(above ? [[left + width / 2, top - above]] : [])]) {
        const [app, classic] = await rest(x, y, lower);
        expect(app, `${selector}, ${x} across and ${y} down`).toBe(classic);
        said.push(app);
      }
    }
    return said;
  };
  await history();
  const days = await onEach('.heat-grid i', 35, { right: 2.5, above: 2.5 });
  for (const words of ['2026-10-14 · 11 sets', '2026-10-13 · 6 sets', '2026-10-17 · 0 sets', '']) expect(days, 'also of a day that is still to come, and none between two of them').toContain(words);
  // Another day comes to lie under a mouse that nobody has moved.
  const [before] = await rest(...OVER_IT);
  await push(-126, OVER_IT);
  const now = await there(...OVER_IT);
  expect(now).not.toBe(before);
  expect(await here(...OVER_IT)).toBe(now);
  // What comes to lie over it takes the words away.
  await page.keyboard.press('/');
  await go(300);
  await expect(page.getByRole('dialog')).toHaveCount(1);
  expect(await here(...OVER_IT)).toBe('');
  await page.keyboard.press('Escape');
  await go(300);
  expect(await rest(...OVER_IT)).toEqual([now, now]);
  await page.mouse.move(195, 10);
  expect(await wordsAt(page, 195, 10), 'and so does a mouse that leaves the app').toBe('');
  const finger = await fingersOn(context, [[page, appTop]]);
  await finger.down(1, ...OVER_IT);
  await go(300);
  expect(await here(...OVER_IT), 'a finger brings up none').toBe('');
  await finger.lift(1);
  // None stays when another screen comes on under a mouse that nobody has moved.
  expect(await rest(...OVER_IT)).toEqual([now, now]);
  await tab(page, 'Exercises').evaluate(told => told.click());
  await go(450);
  await expect(tab(page, 'Exercises')).toHaveAttribute('aria-selected', 'true');
  expect(await here(...OVER_IT)).toBe('');
  await history();
  await weights();
  const changes = await onEach('.heat-grid i', 35, {});
  for (const words of [/ 0 changes$/, / 1 change$/, / 2 changes$/]) expect(changes.filter(said => words.test(said)).length, String(words)).toBeGreaterThan(0);
  await weights();

  // The six small bars of each exercise of a day, and the six of its sheet.
  await row('Today');
  const [classics, ours] = await placesOf('Pec Deck Fly');
  const year = await onEach('.x-bars i', 18, { right: 1.5, above: 2, lower: ours[1] - classics[1] });
  for (const words of ['Sep–Oct · 45 kg', 'Nov–Dec · no sets', '']) expect(year).toContain(words);
  await row('Pec Deck Fly');
  // From one straight to the next, and by way of what is between them.
  for (const way of [{}, { right: 3 }]) expect(await onEach('.sh-col', 6, way)).toContain('Sep–Oct · 45 kg');
  await nothingWentWrong(page, seen);
});

for (const { what, ...holds } of [
  { what: 'where nothing was ever logged', sessions: [], changes: [] },
  { what: 'where only weights were set', sessions: [] },
  { what: 'where no weight was ever changed', sessions: SESSIONS.slice(0, 2).map(([back, ...of]) => [back, ...of.filter(([, , , w]) => !w)]).concat([[3, ['push-up', 3, 10]]]), changes: [] },
]) test(`${what} the History screen says so in the classic app\'s words`, async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(300_000);
  const both = await bothHistories({ context, page, server, tmp }, holds), { alike, same, history, weights, resize, drawnAnew, push, place } = both;
  const all = { only: () => true };
  await history();
  await alike('the page', holds.changes && !holds.sessions.length ? all : {});
  if (!holds.changes || holds.sessions.length) {
    await weights();
    await alike('the page of weight changes', holds.changes ? all : {});
  }
  // In a window that is lower than the page.
  await resize(700, 300);
  await drawnAnew();
  await push(5000, [8, 200]);
  expect(await place(), 'there the page is scrolled').toBeGreaterThan(0);
  await same('and ends where it does in the classic app', 2);
  await nothingWentWrong(page, seen);
});

// ————— real fingers —————
test.describe('on a touch screen', () => {
  test.use({ hasTouch: true });

  test('a finger pulls a row aside, scrolls the page or the calendar and taps as in the classic app, and what it does first decides which of them it is', async ({ context, page, server, seen, tmp }) => {
    test.setTimeout(300_000);
    const both = await bothHistories({ context, page, server, tmp }), { beside, appTop, scale, go, same, alike, history, message, storedAlike, placesOf, place, told } = both;
    // On both, on the classic app alone, and on the app alone. One finger, but for one step.
    const [all, its, apps] = [await fingersOn(context, [[page, appTop], [beside, 0]]), await fingersOn(context, [[beside, 0]]), await fingersOn(context, [[page, appTop]])];
    const over = async words => { const [[left, top, , high]] = await placesOf(words); return [left + 100, top + high / 2]; };
    // It comes down and goes on from there, step by step, and stays down.
    const draw = async ([x, y], ...ways) => {
      await all.down(1, x, y);
      for (const [across, down] of ways) await all.move(1, x + across, y + down);
      await go(450);
    };
    const letGo = async () => { await all.lift(1); await go(450); };
    const tapAt = async ([x, y], fingers = all) => { await fingers.down(1, x, y); await fingers.lift(1); await go(450); };
    const noMessage = () => expect(beside.locator('#toast.show')).toHaveCount(0);
    await history();

    // ————— aside —————
    await draw(await over('Yesterday'), [4, 0], [7, 1]);
    await same('seven points to the side are nothing yet', LIST);
    await letGo();
    await same('and a finger that has gone so far still taps the day it is on', LIST);
    await tapAt(await over('Yesterday'));
    await same('which another tap closes', LIST);
    await draw(await over('Yesterday'), [7, 0], [20, 2], [50, 3]);
    await alike('a day under a finger, 50 points aside,');
    await letGo();
    await alike('let go it rests where its bin is free: the page');
    // The app takes the first tap on the bin. The classic app takes that for the click that a mouse sends as it lets go, and a finger sends none.
    const [, y] = await over('Yesterday'), bin = [19 + 38, y];
    await tapAt(bin);
    await noMessage();
    await expect(said(page, 'Deleted · Yesterday')).toHaveCount(1);
    await tapAt(bin, its);
    await message('Deleted · Yesterday');
    await storedAlike('the day is gone from both');
    await go(5000);
    await same('and from the page', LIST);
    await draw(await over('Today'), [30, 0]);
    await letGo();
    await same('after a short pull a row goes back by itself', LIST);
    await draw(await over('Today'), [30, 0], [80, 0]);
    await letGo();
    await draw([200, (await over('Today'))[1]], [-20, 0], [-60, 0]);
    await letGo();
    await same('and one that lies aside is pulled back', LIST);

    // ————— up and down —————
    const day = 'Mon, Oct 12', before = await placesOf(day);
    await draw(await over(day), [0, -10], [2, -30], [4, -60], [30, -100], [60, -160]);
    const after = await placesOf(day), [there, here] = [0, 1].map(i => before[i][1] - after[i][1]);
    expect(there, 'a finger that goes up first scrolls the page, whatever it does then').toBeGreaterThan(130);
    // Chromium leaves out the first 15 points that a finger goes, and Compose the first 8.
    expect(Math.abs(here - there), `the app's page has gone ${here} up, the classic app's ${there}`).toBeLessThan(9);
    expect((await told()).filter(thing => thing.says === 'Delete'), 'no row lies aside').toEqual([]);
    await letGo();
    await draw([200, 400], [0, 10], [0, 40], [0, 120], [0, 300]);
    await letGo();
    expect(await place()).toBe(0);
    await same('back at the top every day is closed: the finger tapped nothing', LIST);
    await draw(await over('Today'), [0, 14], [10, 16], [60, 18]);
    await same('nor does it pull a row once it has gone down', LIST);
    await letGo();
    await draw(await over('Today'), [12, 0], [40, 4], [60, 60], [60, -120]);
    await alike('a finger that has a row keeps it, and the page stands still: the page');
    await letGo();
    // Here as well the classic app needs a second tap.
    await tapAt([200, (await over('Today'))[1]]);
    await tapAt([200, (await over('Today'))[1]], its);
    await same('a tap on the row itself puts it back and opens nothing', LIST);

    // ————— the calendar —————
    // How far down its squares have gone, by the picture of its middle: the app does not tell of them.
    const calendar = async () => { const { data, width, height, channels } = await drawnFine(page, { x: 60, y: appTop + 215, width: 300, height: 180 }); return { rows: Array.from({ length: height }, (_, y) => data.subarray(y * width * channels, (y + 1) * width * channels)) }; };
    const gone = (was, is) => {
      const unlike = by => { let sum = 0, of = 0; for (let y = by; y < is.rows.length; y += 3) { of++; for (let i = 0; i < is.rows[y].length; i += 7) sum += Math.abs(is.rows[y][i] - was.rows[y - by][i]); } return sum / of; };
      return Array.from({ length: is.rows.length - 60 }, (_, by) => [unlike(by), by]).sort((a, b) => a[0] - b[0])[0][1] / scale;
    };
    const scrolled = () => beside.evaluate(() => document.querySelector('.heat-scroll').scrollTop), [start, picture] = [await scrolled(), await calendar()];
    await draw([200, 300], [0, 10], [2, 30], [3, 60], [3, 100]);
    const far = start - await scrolled(), farHere = gone(picture, await calendar());
    expect(far, 'a finger on the calendar scrolls the calendar').toBeGreaterThan(70);
    expect(Math.abs(farHere - far), `the app's has gone ${farHere} points, the classic app's ${far}`).toBeLessThan(9);
    expect(await place(), 'and not the page').toBe(0);
    await same('in the app neither', LIST);
    await letGo();

    // ————— taps —————
    await tapAt(await over(day));
    await same('a tap opens a day', LIST);
    await tapAt(await over('Hip Abductor Machine'));
    await same('one on an exercise of it lifts that out as a sheet', LIST);
    await tapAt([195, 780]);
    await same('and one beside the sheet closes it', LIST);

    // ————— two of them —————
    // The classic app's row follows the second finger then and stays where that leaves it. In the app two fingers are nobody's.
    const [x, top] = await over('Today');
    await apps.down(1, x, top);
    for (const by of [20, 50]) await apps.move(1, x + by, top);
    await apps.down(2, 250, top + 200);
    await apps.move(2, 250, top + 100);
    await go(450);
    expect((await placesOf('Today'))[1][0], 'the first one has let go of its row').toBe(19 + 76);
    await apps.lift(1);
    await apps.lift(2);
    await go(450);
    expect((await told()).filter(thing => thing.says === 'Delete').length, 'and the row still lies aside').toBe(1);
    expect(await quiet(page)).toBe(true);
    await nothingWentWrong(page, seen);
  });
});

// ————— what the app does in its own way —————
test('the app has some ways of its own: a tapped day stays under the finger when one above it closes, a card that is higher than the window is scrolled, a row glides to its rest unless the device asks for less motion, and a day shows all chips that have the room', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(300_000);
  const three = [12, ['smith-bench-press', 3, 30, 30], ['leg-curl-standing', 2, 30, 15], ['thoracic-rotation', ...HOLD], ['split-pnf', ...HOLD]];
  const both = await bothHistories({ context, page, server, tmp }, { sessions: [...SESSIONS, three] }), { beside, appTop, scale, go, history, resize, drawnAnew, told, starting } = both;
  const thatBeginsWith = async words => (await told()).find(thing => thing.says.startsWith(words + ' ')), placeOf = async words => (await thatBeginsWith(words)).box, inTheApp = async locator => { await tap(page, locator); await go(450); };
  await history();

  // ————— the day under the finger —————
  await inTheApp(starting('Yesterday'));
  await page.mouse.move(195, 600 + appTop);
  await page.mouse.wheel(0, 450 * scale);
  await go(1450);
  const [, before] = await placeOf('Mon, Oct 12');
  await inTheApp(starting('Mon, Oct 12'));
  expect(Math.abs((await placeOf('Mon, Oct 12'))[1] - before), 'the exercises of the day above it are gone, and it has not moved').toBeLessThanOrEqual(0.5);
  expect((await told()).some(thing => thing.says.startsWith('Hip Abductor Machine ')), 'its own have come under it').toBe(true);

  // ————— a low window —————
  await inTheApp(page.getByRole('button', { name: /^Hip Abductor Machine / }));
  await resize(844, 390);
  const names = async () => (await told()).filter(({ box: [, top, , high] }) => top >= 0 && top + high <= 390 - appTop).map(thing => thing.says);
  expect(await names(), 'the card begins at its top, where its cross is').toContain('Close');
  expect(await names()).not.toContain('Delete these sets');
  await page.mouse.move(422, 200);
  await page.mouse.wheel(0, 1000 * scale);
  await go(1450);
  expect(await names(), 'and goes on down to its buttons').toContain('Delete these sets');
  await inTheApp(button(page, 'Delete these sets'));
  await expect(said(page, 'Deleted · Hip Abductor Machine')).toHaveCount(1);
  await inTheApp(button(page, 'Undo'));
  await resize(390, 844);

  // ————— on its way —————
  // Where the letters of the row begin, by its picture: what a screen reader is told follows by a tenth of a second.
  await page.mouse.move(195, 600 + appTop);
  await page.mouse.wheel(0, -3000 * scale);
  await go(1450);
  const line = async () => {
    const [, top, , high] = await placeOf('Yesterday'), { data, width, height, channels } = await drawnFine(page, { x: 24, y: Math.round(appTop + top + 8), width: 200, height: Math.round(high - 34) });
    for (let x = 0; x < width; x++) for (let y = 0; y < height; y++) if (data[(y * width + x) * channels] < 90 && data[(y * width + x) * channels + 1] < 90) return x / scale;
    return null;
  };
  const rests = await line(), [left, top, , high] = await placeOf('Yesterday'), y = appTop + top + high / 2;
  const pull = async by => { await page.mouse.move(left + 100, y); await page.mouse.down(); await page.mouse.move(left + 100 + by, y, { steps: 5 }); await go(100); };
  // The classic app's row glides by its style sheet, which is asked here where the row is at a moment. In a test that page moves nothing by itself.
  const inTheClassicApp = (from, to, ms) => beside.evaluate(([from, to, ms]) => {
    const { transitionDuration, transitionTimingFunction } = [...document.styleSheets].flatMap(sheet => [...sheet.cssRules]).find(rule => rule.selectorText === '.swipe-body' && rule.style.transitionDuration).style;
    const row = document.querySelector('.swipe-body'), way = row.animate([from, to].map(by => ({ transform: `translateX(${by}px)` })), { duration: parseFloat(transitionDuration) * 1000, easing: transitionTimingFunction, fill: 'both' });
    way.pause();
    way.currentTime = Math.max(0, ms);
    const { m41 } = new DOMMatrix(getComputedStyle(row).transform);
    way.cancel();
    return m41;
  }, [from, to, ms]);
  // The app sets out at a frame after the lift and is seen at one before the look, up to three frames later in all.
  const glides = async (from, to, what) => {
    for (const [ms, more] of [[50, 50], [100, 50], [150, 50], [350, 200]]) {
      await go(more);
      const is = await line() - rests, [least, most] = [await inTheClassicApp(from, to, ms - 50), await inTheClassicApp(from, to, ms)].sort((a, b) => a - b);
      expect(is >= least - 1 && is <= most + 1, `${what}, ${ms} ms later: ${is} aside, in the classic app from ${least} to ${most}`).toBe(true);
    }
  };
  await pull(62);
  expect(await line() - rests, 'a row is where the mouse has it').toBe(62);
  await page.mouse.move(left + 100 + 50, y);
  await go(17);
  expect(await line() - rests, 'and that at the next frame').toBe(50);
  await page.mouse.up();
  await glides(50, 76, 'let go it glides to its rest');
  await page.mouse.click(195, 100 + appTop);
  await glides(76, 0, 'after a tap elsewhere it glides back');
  await pull(80);
  await page.mouse.up();
  await go(450);
  expect(await line() - rests).toBe(76);
  await tap(page, tab(page, 'History'));
  await go(34);
  expect(await line() - rests, 'where the page is drawn anew every row is in its place at once').toBe(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await inTheApp(tab(page, 'Routine'));
  await inTheApp(tab(page, 'History'));
  await pull(50);
  await page.mouse.up();
  await go(34);
  expect(await line() - rests, 'where the device asks for less motion it is there at once').toBe(76);

  // ————— all the chips of a day —————
  // The classic app counts each of them in whole points and holds the sum against the whole points of the three together. Where that is one more it leaves the last one out, in a row that is half empty.
  await page.mouse.click(195, 100 + appTop);
  await resize(480, 1100);
  await drawnAnew();
  const chips = await beside.evaluate(() => { const row = [...document.querySelectorAll('.d-row')].find(row => row.querySelector('b').textContent === 'Fri, Oct 2'); return [...row.querySelectorAll('.d-chip')].filter(chip => !chip.hidden).map(chip => chip.textContent); });
  expect(chips, 'if this fails, the classic app has been put right, and the three may be compared like all others').toEqual(['Séries B · E', 'Warm-up', '…']);
  expect((await thatBeginsWith('Fri, Oct 2')).says).toMatch(/ Séries B · E Warm-up Front Split$/);
  await nothingWentWrong(page, seen);
});

// ————— the chips —————
// Days with one to six chips, short names and long ones, in many mixtures. At
// each width other chips have the room. Every third day came to so much that
// there is no room for all of it either.
const MIXED = [
  ['pec-deck'], ['pec-deck', 'leg-extension-cable'], ['pec-deck', 'leg-extension-cable', 'lat-pulldown-underhand'], ['leg-press-90', 'smith-bench-press', 'hip-thrust', 'lat-machine', 'leg-extension-iso'],
  ['calf-stretch'], ['calf-stretch', 'elephant-walks'], ['low-lunge'], ['low-lunge', 'puppy-pose'], ['pigeon', 'butterfly', 'glute-bridge'], ['cat-cow', 'calf-stretch', 'low-lunge', 'forward-fold', 'pigeon', 'butterfly'],
  ['pancake-fold'], ['push-up', 'pec-deck'], ['push-up', 'pec-deck', 'low-lunge'], ['hip-thrust', 'chest-opener', 'figure-four'], ['wide-push-up', 'hip-cars', 'smith-lunge', 'lizard'],
];
test('of the chips of a day as many show as have the room, in windows of every width the ones that the classic app shows', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(300_000);
  const sessions = MIXED.map((ids, at) => [at, ...ids.map(id => (at % 3 ? [id, 1, 30] : [id, 12, 30, 55]))]);
  const { same, alike, history, push, resize, drawnAnew, told, beside } = await bothHistories({ context, page, server, tmp }, { sessions, changes: [] });
  await history();
  const seenAs = new Set();
  for (const width of [320, 334, 345, 360, 375, 390, 402, 414, 430, 440, 480]) {
    await resize(width, 1240);
    await drawnAnew();
    await push(400, [width / 2, 600]);
    // The page is at its end. Fifteen days are 3.3 points higher in the app, and the classic app's page ends at a whole point.
    await same(`in a window ${width} wide each day shows the same chips`, 4.7);
    // What the room cuts is cut in the same place, and says so. So much further up as the page is, what lies in the days is looked at.
    if (width < 340) await alike(`in a window ${width} wide the days`, { only: thing => !!thing.within && !thing.name.startsWith('card ') });
    for (const day of await told()) if (/ sets? /.test(day.says)) seenAs.add(day.says.replace(/ · [\d,]+ (reps|kg)/g, ''));
    expect(await beside.evaluate(() => [...document.querySelectorAll('.d-row')].filter(row => row.getBoundingClientRect().bottom < innerHeight - 90).length), 'and all fifteen days are on the screen').toBeGreaterThan(13);
  }
  expect(seenAs.size, 'on the way the same days showed other chips').toBeGreaterThan(30);
  await nothingWentWrong(page, seen);
});

test('the chips of a day that is open go on to a further line where the classic app\'s do', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(300_000);
  const six = ['cat-cow', 'calf-stretch', 'low-lunge', 'forward-fold', 'pigeon', 'pancake-fold'].map(id => [id, ...HOLD]);
  const { same, drawnAlike, history, row, resize, drawnAnew, beside } = await bothHistories({ context, page, server, tmp }, { sessions: [[0, ['push-up', 1, 30]], [1, ...six]], changes: [] });
  await history();
  await row('Yesterday');
  // The widths at which the classic app's come to stand on fewer lines than in a window that is a point narrower.
  const turns = await beside.evaluate(() => {
    const chips = [...document.querySelectorAll('.d-row.head .d-chip')], turns = [];
    let before = null;
    for (let width = 320; width <= 600; width++) {
      document.body.style.width = width + 'px';
      const lines = new Set(chips.map(chip => chip.getBoundingClientRect().top)).size;
      if (before !== null && lines !== before) turns.push(width);
      before = lines;
    }
    document.body.style.width = '';
    return turns;
  });
  expect(turns.length, 'on the way from 320 to 600 points they go from six lines to two').toBe(4);
  expect(turns.at(-1), 'the last time where the page is nearly as wide as it gets').toBeGreaterThan(520);
  for (const turn of turns) {
    for (const width of [turn - 2, turn + 1]) {
      await resize(width, 900);
      await drawnAnew();
      // Six lines of them are a point and a half higher in the app than in the classic app. One line is twenty.
      await same(`in a window ${width} wide they stand on as many lines`, LIST, 2);
    }
  }
  // In the narrowest one there is less room than the words of some of them need.
  await resize(320, 900);
  await drawnAnew();
  expect(await beside.evaluate(() => [...document.querySelectorAll('.d-row.head .d-chip')].filter(chip => chip.scrollWidth > chip.clientWidth).length)).toBeGreaterThan(1);
  const ofTheChips = thing => /chip \d/.test(thing.name);
  await drawnAlike('those that are cut are drawn as in the classic app', { only: ofTheChips, measure: ofTheChips });
  await nothingWentWrong(page, seen);
});

test('since when something is logged and how many weeks in a row go over to a second line in the windows in which a browser breaks them', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(300_000);
  const { same, alike, told, history, resize, drawnAnew, beside } = await bothHistories({ context, page, server, tmp }, { sessions: SESSIONS.slice(0, 12), changes: [] });
  await history();
  // The first width, from the narrowest phone on, at which the classic app's page has room for all of it in one line.
  const turn = await beside.evaluate(() => {
    const top = document.querySelector('.heat-top'), high = width => { document.body.style.width = width + 'px'; return top.getBoundingClientRect().height; };
    let width = 320;
    for (const two = high(width); high(width) === two; width++);
    document.body.style.width = '';
    return width;
  });
  expect(turn).toBeGreaterThan(330);
  expect(turn).toBeLessThan(390);
  for (const [width, lines] of [[turn - 2, 2], [turn + 1, 1]]) {
    await resize(width, 900);
    await drawnAnew();
    await same(`in a window ${width} wide they stand on as many lines`, LIST, 2);
    await alike(`in a window ${width} wide the calendar`, { only: thing => /calendar|Since|weeks/.test(thing.name) });
    // A browser's lines are no whole number of points high, and what stands under them stands there in the app as well.
    const [since, monday] = (await told()).filter(({ says }) => /^(Since .*|M)$/.test(says)).map(({ box: [, top] }) => top);
    const should = await beside.evaluate(() => { const [since, monday] = ['.heat-top > span', '.heat-heads span:nth-child(2)'].map(which => document.querySelector(which).getBoundingClientRect().top); return monday - since; });
    expect(Math.abs(monday - since - should), `under ${lines} of them the days of the week stand ${monday - since} further down, and should stand ${should}`).toBeLessThan(0.6);
  }
  await nothingWentWrong(page, seen);
});

// ————— in another language —————
for (const { locale, says, own } of [
  { locale: 'pt-BR', says: 'as days, months and numbers are written there' },
  { locale: 'de-DE', says: 'as days, months and numbers are written there' },
  // The app's font has no letters for these, and the device has no part in what the app writes with.
  { locale: 'ja-JP', says: 'in English, because the app\'s font cannot write the device\'s language', own: ['Since Nov 2025', 'Mon, Oct 12 13 sets · 210 reps · 16,200 kg'] },
]) test.describe('on a device that speaks ' + locale, () => {
  test.use({ locale });
  test(`on a device that speaks ${locale} the History screen is written ${says}`, async ({ context, page, server, seen, tmp }) => {
    test.setTimeout(300_000);
    const { same, alike, history, weights, onBoth, go, told, now, beside } = await bothHistories({ context, page, server, tmp });
    await history();
    if (own) {
      const all = (await told()).map(thing => thing.says);
      for (const words of own) expect(all.some(says => says.startsWith(words)), `${words}, among ${all.join(' | ')}`).toBe(true);
    } else {
      expect(await beside.locator('.d-row b').nth(2).textContent(), 'the classic app does so').not.toBe('Mon, Oct 12');
      await alike('the page');
      await onBoth('.d-row >> nth=2', page.getByRole('button', { name: new RegExp(await beside.locator('.d-row b').nth(2).textContent()) }));
      await go(450);
      await onBoth('.x-row >> nth=0', page.getByRole('button', { name: /^Hip Abductor Machine / }));
      await go(450);
      await same('and so is the sheet of an exercise');
      await onBoth('.sh-close', button(page, 'Close'));
      await go(450);
      await weights();
      await alike('the page of weight changes');
    }
    expect(await now()).toBeGreaterThan(NOW);
    await nothingWentWrong(page, seen);
  });
});

// ————— in other windows —————
test.describe('on other devices', () => {
  // Where the taps are made. It is high enough that nothing of what is tapped lies under the bar at the foot.
  const HOME = [1194, 1240];
  test.use({ viewport: { width: HOME[0], height: HOME[1] } });

  const WINDOWS = [
    [1194, 834, 20, true, 'on a tablet that lies on its side'], [834, 1194, 20, true, 'on a tablet that stands'], [834, 1194, 20, false, 'on that tablet by day'],
    [1400, 944, 0, false, 'in a wide window'], [700, 900, 0, false, 'in one that is not quite wide'],
    [844, 390, 21, false, 'on a phone that lies on its side'], [360, 640, 0, true, 'on a small phone'],
  ];
  // The page in each of the windows, from its top and further down. What the
  // app shows after the window has changed is what the classic app shows once
  // it has drawn its page anew.
  for (const { what, opens } of [
    { what: 'a day that is open', opens: ({ row }) => row('Mon, Oct 12') },
    { what: 'the weight changes', opens: ({ weights }) => weights() },
    { what: 'the sheet of an exercise', opens: async ({ row }) => { await row('Mon, Oct 12'); await row('Leg Press 90°'); } },
  ]) test(`on a tablet, in a window that is wide or not quite, on a phone that lies on its side and on a small one the History screen with ${what} stands as the classic app's does, in light and in dark`, async ({ context, page, server, seen, tmp }) => {
    test.setTimeout(300_000);
    const both = await bothHistories({ context, page, server, tmp }, { dark: true }), { beside, go, alike, history, drawnAnew, resize } = both;
    const sheet = what.startsWith('the sheet');
    await history();
    await opens(both);
    let dark = true;
    for (const [width, height, strip, darkNow, where] of WINDOWS) {
      // The sheet is higher than a phone that lies on its side. There the classic app cuts its top off.
      if (sheet && height < 600) continue;
      if (darkNow !== dark) {
        for (const of of [page, beside]) await of.emulateMedia({ colorScheme: darkNow ? 'dark' : 'light' });
        await go(450);
        dark = darkNow;
      }
      await resize(width, height, strip);
      if (sheet) {
        // The page under it is another in each of the two: the classic app's has not been drawn anew. The card's own edges, where that shows, are compared in the sheet's own test.
        await alike(`${where} ${what}`, { only: thing => thing.over && thing.name !== 'the sheet' });
        continue;
      }
      await drawnAnew();
      await alike(`${where} the page with ${what}`);
      // Beside the page's column, where nothing has a scroll of its own.
      await both.push(450, [8, 200]);
      await alike(`${where} ${what}`);
      await both.push(5000, [8, 200]);
      await both.same(`${where} the page with ${what} ends where it does in the classic app`, listIn(height));
      await both.push(-5000, [8, 200]);
    }
    await nothingWentWrong(page, seen);
  });
});

test.describe('on a wide screen', () => {
  // Under the player's card the page has ended, so that nothing but its shadow lies there.
  test.use({ viewport: { width: 1194, height: 1240 } });
  test('the player, opened from the sheet of an exercise, is a card that throws the classic app\'s shadow, by day and in the dark', async ({ context, page, server, seen, tmp }) => {
    const { beside, go, history, row, onBoth, drawnAlike } = await bothHistories({ context, page, server, tmp }, { sessions: [[0, ['push-up', 1, 30]]], changes: [] });
    await history();
    await row('Today');
    await row('Push-up');
    await onBoth('.sh-open', button(page, 'Open exercise'));
    await go(600);
    for (const colorScheme of ['light', 'dark']) {
      for (const of of [page, beside]) await of.emulateMedia({ colorScheme });
      await go(450);
      await drawnAlike(`${colorScheme}, the shadow under the player`, { only: thing => /shadow/.test(thing.name) });
    }
    await nothingWentWrong(page, seen);
  });
});

for (const { pixels, where, width, height, fine } of [
  { pixels: 3, where: 'on a phone with three pixels to a point', width: 400, height: 884, fine: true },
  // Where pixels are as large as this, letters, lines and edges fall between them in a way of their own in each of the two apps. The figure does not.
  { pixels: 1, where: 'on a screen with one pixel to a point', width: 400, height: 884 },
  { pixels: 1.1, where: 'on a page that is shown a tenth larger there', width: 1280, height: 1100 },
]) test.describe(where, () => {
  test.use({ deviceScaleFactor: pixels, viewport: { width, height } });

  test(`${where} the History screen is drawn as the classic app's is there, and with the same five kinds of drawing`, async ({ context, page, server, seen, tmp }) => {
    test.setTimeout(300_000);
    const { go, same, alike, drawnAlike, history, row, weights, onBoth } = await bothHistories({ context, page, server, tmp });
    const compare = (what, more) => (fine ? alike(what, more) : same(`${what} says what it says in the classic app, and nearly where`, 8, 3));
    const figure = thing => thing.name === 'the figure';
    await history();
    await compare('the page');
    await row('Mon, Oct 12');
    await compare('a day that is open');
    await row('Hip Abductor Machine');
    await compare('the sheet of an exercise', { only: thing => thing.over });
    if (!fine) await drawnAlike('the figure on it is drawn as in the classic app', { off: 3, only: figure });
    await onBoth('.sh-close', button(page, 'Close'));
    await go(450);
    await weights();
    await compare('the page of weight changes');
    await nothingWentWrong(page, seen);
  });
});
