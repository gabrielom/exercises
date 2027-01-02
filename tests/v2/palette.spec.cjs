// The list to find things in, in the real app (v2/, see real.spec.cjs): "/" or
// the command key with K brings it on over whatever screen shows, and a few
// letters of a name are enough to get to an exercise, a série or a screen
// (Palette in core/, where what is found is worked out and tested).
//
// The classic app has no such thing. So the card is written into the classic
// app's own page, in its colours and letters (`dress`), and has to be the same
// in both: what it says, where that stands and how it is drawn.
//
// Its field is the browser's own (OverTheCanvas in platform/). What any such
// field does with a key is tested in fields.spec.cjs, and here what the app
// makes of it.

const fs = require('node:fs');
const path = require('node:path');
const { test, expect, REPO } = require('./support.cjs');
const { realBuild, started, tab, tap, button, quiet, tileOf, fingersOn, countKindsOfDrawing, listenForSound, sounds } = require('./app.cjs');
const { bothApps, nothingWentWrong } = require('./beside.cjs');

test.use({ deviceScaleFactor: 2, viewport: { width: 1194, height: 834 }, timezoneId: 'America/Sao_Paulo' });
test.skip(({ browserName }) => browserName !== 'chromium', 'the real app is run in Chromium only');
test.skip(() => !fs.existsSync(path.join(REPO, 'v2', 'release.json')), 'there is no built app in v2/: build it, or pull the commit the "v2 build" workflow made');

const ASK = 'Find an exercise, a série or a screen', NOTHING = 'Nothing by that name';
// What the keys do, wherever one is.
const KEYS = [['/', 'Find anything'], ['Space', 'Done, or pause'], ['Enter', 'Done'], ['←  →', 'Previous, next'], ['0–9', 'Type the reps'], ['Esc', 'Close']];

// ————— what is v2's own —————
const LINE = 52, SHOWN = 6 + 7.5 * LINE, TOP = 1 + 54 + 1 + 6;
const styles = `
  .find { position: fixed; inset: 0; z-index: 100; display: flex; flex-direction: column; align-items: center; padding: 12px; background: rgba(24, 25, 20, 0.5); }
  .find-card { display: flex; flex-direction: column; min-height: 0; width: 100%; max-width: 560px; background: var(--card); border: 1px solid var(--line); border-radius: 18px; box-shadow: 0 24px 70px rgba(0, 0, 0, 0.42); }
  .find svg { display: block; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .find-ask { flex: 0 0 54px; display: flex; align-items: center; gap: 13px; padding: 0 18px; color: var(--muted2); }
  .find-ask svg { flex: 0 0 auto; width: 19px; height: 19px; }
  .find-ask input { flex: 1; min-width: 0; height: 54px; padding: 0; border: 0; outline: 0; background: none; font-size: 16px; text-overflow: ellipsis; color: var(--ink); }
  .find-ask input::placeholder { color: var(--muted); opacity: 1; }
  .find-list { flex: 0 1 ${SHOWN + 1}px; min-height: 0; margin-bottom: 6px; padding: 6px 0; border-top: 1px solid var(--line); overflow: hidden; }
  .find-list p { padding-top: 18px; text-align: center; font-size: 14px; line-height: 20px; color: var(--muted2); }
  .find-line { display: flex; align-items: center; gap: 12px; width: calc(100% - 12px); height: ${LINE}px; margin: 0 6px; padding: 0 14px 0 8px; border-radius: 12px; }
  .find-line.on, .find-line.under { background: var(--accent-soft); }
  .find-line > :first-child { flex: 0 0 40px; width: 40px; height: 40px; object-fit: contain; border-radius: 0; color: var(--muted2); }
  .find-line > span:first-child { display: grid; place-items: center; }
  .find-line > span:first-child svg { width: 20px; height: 20px; }
  .find-line div { flex: 1; min-width: 0; text-align: left; }
  .find-line b, .find-line small { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .find-line b { font-size: 14.5px; font-weight: 600; line-height: 20px; }
  .find-line small { font-size: 12px; line-height: 16px; color: var(--muted2); }
  .find-line > svg { flex: 0 0 auto; width: 16px; height: 16px; color: var(--muted2); }
  .find-keys { display: none; flex-wrap: wrap; gap: 7px 16px; padding: 11px 18px; border-top: 1px solid var(--line); font-size: 11.5px; line-height: 17px; color: var(--muted2); }
  .find-keys span { display: flex; align-items: center; gap: 6px; }
  .find-keys i { font-style: normal; white-space: nowrap; }
  .find-keys kbd { padding: 1px 5px; border: 1px solid var(--line); border-radius: 5px; background: var(--bg); font: 600 11px/15px TheApps; white-space: pre; }
  @media (min-width: 768px) { .find { padding-top: max(12px, 12vh); } }
  @media (min-width: 768px) and (min-height: 480px) { .find-list { margin-bottom: 0; } .find-keys { display: flex; } }
  @media (max-width: 767.9px) { .find-line > svg { display: none; } }
`;
// The signs of the app that the classic app's page does not have, by their names in Icons.kt. The others are the tabs' own.
const ICONS = fs.readFileSync(path.join(REPO, 'app', 'src', 'wasmJsMain', 'kotlin', 'exercises', 'app', 'Icons.kt'), 'utf8');
// The classic app's own gear, which stands on its History screen only.
const GEAR = fs.readFileSync(path.join(REPO, 'js', 'app.js'), 'utf8').match(/const ICON_GEAR = `<svg[^>]*>(.*)<\/svg>`/)[1];
const dress = ([styles, ask, nothing, keys, enter, gear]) => {
  document.head.append(Object.assign(document.createElement('style'), { textContent: styles }));
  const made = (name, className, ...inside) => {
    const element = document.createElement(name);
    element.className = className;
    element.append(...inside.filter(Boolean));
    return element;
  };
  const drawing = inside => made('span', '', ...new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${inside}</svg>`, 'image/svg+xml').children).firstChild;
  // What is on it at the moment, as the test finds it right, or nothing while it is closed.
  //   typed   what stands in the field
  //   lines   [name, what it is, its figure or the sign of a screen]
  //   chosen  the line that Enter goes to
  //   under   the line that a finger rests on
  //   down    how many points the list is scrolled
  globalThis.__its = null;
  globalThis.__dressed = () => {
    const now = JSON.stringify(globalThis.__its), has = document.querySelector('.find');
    if ((has ? has.dataset.now : 'null') === now) return;
    has?.remove();
    const its = globalThis.__its;
    if (!its) return;
    const signOf = screen => drawing(screen === 'settings' ? gear : document.querySelector(`.tabbar [data-tab="${screen}"] svg`).innerHTML);
    const field = Object.assign(document.createElement('input'), { value: its.typed, placeholder: ask });
    const list = made('div', 'find-list', ...(its.lines.length ? its.lines.map(([name, about, shows], at) => made('button', 'find-line' + (at === its.chosen ? ' on' : '') + (at === its.under ? ' under' : ''),
      shows.endsWith('.webp') ? Object.assign(document.createElement('img'), { src: shows }) : made('span', '', signOf(shows)),
      made('div', '', made('b', '', name), made('small', '', about)), at === its.chosen && drawing(enter))) : [made('p', '', nothing)]));
    const card = made('div', 'find-card', made('div', 'find-ask', drawing('<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.3 15.3L20.5 20.5"/>'), field), list,
      made('div', 'find-keys', ...keys.map(([key, does]) => made('span', '', made('kbd', '', key), made('i', '', does)))));
    const layer = made('div', 'find', card);
    layer.dataset.now = now;
    document.body.append(layer);
    list.scrollTop = its.down;
    // The app makes each text as wide as whole pixels, which adds up along a row of them.
    for (const text of layer.querySelectorAll('.find-keys kbd, .find-keys i')) text.style.width = Math.ceil(text.getBoundingClientRect().width * devicePixelRatio - 0.01) / devicePixelRatio + 'px';
  };
};

// ————— the classic app's page, read —————
// Its History screen with nothing logged, which is the same in both apps, and
// the list over it. The other screens have something of v2's own on them.
const findPage = () => {
  globalThis.__dressed();
  const { told, things, words, boxOf, write, tell, field, figure, one, withTheBar } = globalThis.__reader(), layer = document.querySelector('.find');
  tell(one('.h-title'), 'heading', 'left');
  for (const act of [one('.h-actions .themebtn'), one('.h-actions .iconbtn')]) {
    told.push({ role: 'button', says: act.getAttribute('aria-label'), box: boxOf(act) });
    things.push({ name: 'the sign of ' + act.getAttribute('aria-label'), box: boxOf(act.querySelector('svg')), sign: true });
  }
  tell(one('.empty'), 'text', 'middle', { roomy: true, parts: true, says: words(one('.empty').innerText) });
  withTheBar({ shade: 26 });
  if (!layer) return { told, things };

  // While it is open a screen reader is told of it alone. What it covers is not to be seen.
  told.length = 0;
  const of = selector => layer.querySelector(selector), card = of('.find-card'), list = of('.find-list'), keys = of('.find-keys'), input = of('input');
  const [x, y, wide, high] = boxOf(card), shows = things.filter(({ box: [left, top, width, height] }) => left >= x + wide || left + width <= x || top >= y + high || top + height <= y);
  things.splice(0, things.length, ...shows);
  const under = things.length;
  told.push({ role: 'dialog', says: input.placeholder, held: 'middle', whole: true, box: boxOf(card) });
  // What lies in its shadow is compared with all else, and its corners are found in that shadow.
  field('the card', card, { shade: 0, shadow: true });
  things.push({ name: 'the magnifying glass', box: boxOf(of('.find-ask svg')), sign: true });
  const [left, top, width, height] = boxOf(input);
  things.push({ name: input.value ? 'what is typed' : 'what it asks for', box: [left, top + 14, width, height - 28] });
  // A line across the card ends in the line around it, which has its colour.
  const across = ([left, top, width]) => ({ box: [left - 1, top, width + 2, 1], lines: null, square: true });
  field('the line under the field', list, across(boxOf(list)));
  // The list ends where it ends, in the middle of a line.
  const from = list.getBoundingClientRect(), inside = [from.top + 1, from.bottom];
  const cut = ([left, top, width, height]) => { const [a, b] = [Math.max(top, inside[0]), Math.min(top + height, inside[1])]; return [left, a, width, b - a]; };
  const whole = ([, top, , height]) => top >= inside[0] && top + height <= inside[1];
  for (const line of list.querySelectorAll('.find-line')) {
    const [shows, texts, enter] = line.children, on = line.matches('.on'), [name, about] = texts.children, says = words(name.textContent);
    if (cut(boxOf(line))[3] <= 0) continue;
    // A screen reader is told of all of a line of which a part shows.
    told.push({ role: 'button', says: `${says} ${words(about.textContent)}`, held: 'left', whole: true, chosen: String(on), box: boxOf(line) });
    const at = things.length;
    if (on || line.matches('.under')) field('the field of ' + says, line);
    if (shows.localName === 'img') figure('the figure of ' + says, shows, 'small', { rounded: true }); else things.push({ name: 'the sign of ' + says, box: boxOf(shows.firstElementChild), sign: true });
    write(`"${says}"`, name);
    write(`what ${says} is`, about, { beside: [`"${says}"`] });
    if (enter && enter.getBoundingClientRect().width) things.push({ name: 'the sign for Enter', box: boxOf(enter), sign: true });
    // Of what is cut only a part shows, which is compared and not measured.
    for (const thing of things.splice(at)) {
      const part = cut(thing.box);
      if (part[3] > 0) things.push(whole(thing.box) ? thing : { ...thing, box: part, soft: true, corners: false });
    }
  }
  if (list.querySelector('p')) tell(list.querySelector('p'), 'text', 'middle');
  // The app makes each text as wide as whole pixels. On a page that is shown a tenth larger that comes to more along a row than `dress` can say.
  const held = Number.isInteger(devicePixelRatio) ? 'left' : null;
  if (keys.getBoundingClientRect().height) {
    field('the line over the keys', keys, across(boxOf(keys)));
    for (const key of keys.children) {
      const [cap, does] = key.children, says = words(cap.textContent);
      told.push({ role: 'text', says: `${says} ${words(does.textContent)}`, held, whole: true, box: boxOf(key) });
      field(`the key ${says}`, cap);
      write(`the word on the key ${says}`, cap, { beside: [`the key ${says}`] });
      write(`what ${says} does`, does, { beside: [`the key ${says}`] });
    }
  }
  for (const thing of things.slice(under)) thing.over = thing.find = true;
  for (const own of [...told, ...things.slice(under)]) if (!own.shadow) own.exact = true;
  return { told, things };
};

// ————— both apps —————
const holds = stored => {
  if (location.protocol === 'about:' || localStorage.getItem('exercises.log')) return;
  for (const [key, value] of Object.entries(stored)) localStorage.setItem('exercises.' + key, JSON.stringify(value));
};
const NOW = Date.UTC(2026, 9, 16, 13);
async function bothFind(fixtures, look = {}) {
  const both = await bothApps(fixtures, { store: [holds, {}], read: findPage, now: NOW, ...look }), { beside, go, same, drawnAlike, show } = both;
  const icon = name => { const [, inside] = ICONS.match(new RegExp(`val ${name} = Icon\\("([^"]*)"\\)`)); return `<path d="${inside}"/>`; };
  await beside.evaluate(dress, [styles, ASK, NOTHING, KEYS, icon('enter'), GEAR]);
  await show('History');
  await go(1100);
  const says = its => beside.evaluate(its => { globalThis.__its = its && { typed: '', chosen: 0, down: 0, ...its }; globalThis.__dressed(); }, its);
  const alike = async (message, only) => { await go(450); await same(message); await drawnAlike(message, { only }); };
  return { ...both, says, alike };
}

// ————— what there is to find —————
// Out of the classic app's catalog: [its name, what it is, its figure or the sign of the screen that it is on].
// A figure is the small copy that v2 has of it: a browser makes its picture of 80 pixels much softer out of the large one than out of that.
async function toFind() {
  const { CATS, GYM_GROUPS, STRETCH_GROUPS, GROUP_FOCUS, EXERCISES } = await import(path.join(REPO, 'js', 'data.js')), groups = { gym: GYM_GROUPS, stretch: STRETCH_GROUPS };
  const exercise = ex => [ex.name, [CATS[ex.cat], groups[ex.cat]?.[ex.group]].filter(Boolean).join(' · '), `img/thumb/${ex.id}.webp`];
  return {
    // With nothing typed, for someone who has logged nothing yet: what is next, the screens, every série and block.
    first: [
      ['Today', 'Série A', 'exercises'], ['All exercises', 'Screen', 'exercises'], ['Routine', 'Screen', 'routine'], ['History', 'Screen', 'history'], ['Settings', 'Screen', 'settings'],
      ...Object.entries(CATS).flatMap(([cat, name]) => [[name, 'Screen', 'exercises'], ...Object.entries(groups[cat] || {}).map(([group, label]) => [label, cat === 'gym' ? `${name} · ${GROUP_FOCUS[group]}` : name, 'exercises'])]),
    ],
    // The exercises with a word in their name that begins like this.
    named: typed => EXERCISES.filter(ex => new RegExp('\\b' + typed, 'i').test(ex.name)).map(exercise),
    last: EXERCISES.slice(-12).map(exercise),
    // More than there are lines.
    more: EXERCISES.length + 50,
  };
}

test('over the dimmed screen stands a card with a field, what there is to find and what the keys do. It changes with every letter, and with the arrows', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(240_000);
  const both = await bothFind({ context, page, server, tmp }), { says, alike } = both, { first, named, last, more } = await toFind();
  const press = async (key, times = 1) => { for (let i = 0; i < times; i++) await page.keyboard.press(key); };
  await press('/');
  await says({ lines: first });
  await alike('with nothing typed');
  // The ninth line is below the end of the list, which goes on as little as it takes to show all of it.
  await press('ArrowDown', 8);
  await says({ lines: first, chosen: 8, down: 9 * LINE - 7.5 * LINE + 6 });
  await alike('the ninth line is chosen');
  await page.keyboard.type('press');
  await says({ typed: 'press', lines: named('press') });
  await alike('exercises with that word in their names, each with its figure');
  await page.keyboard.type('qq');
  await says({ typed: 'pressqq', lines: [] });
  await alike('nothing fits, and the card is as high as it was');
  // Held down, the arrow goes to the last line and no further.
  await press('Backspace', 7);
  for (let i = 0; i < more; i++) await page.keyboard.down('ArrowDown');
  await page.keyboard.up('ArrowDown');
  await says({ lines: last, chosen: last.length - 1, down: 1e6 });
  await alike('the last line of all');
  await press('Escape');
  await says(null);
  await alike('closed, the screen is as it was');
  await nothingWentWrong(page, seen);
});

test.describe('in the dark', () => {
  test('on a desk, in a window that is just wide or not quite, on phones and lying on their side it has as much of the list as there is room for, and says what the keys do where there is any', async ({ context, page, server, seen, tmp }) => {
    test.setTimeout(300_000);
    const both = await bothFind({ context, page, server, tmp }, { dark: true }), { beside, says, alike, resize } = both, { first, named } = await toFind(), itself = thing => !!thing.find;
    await page.keyboard.press('/');
    await page.keyboard.type('press');
    await page.keyboard.press('ArrowDown');
    // On a window as low as a phone that lies on its side the card covers a part of the bar, which is looked at elsewhere.
    for (const [width, height, where, only] of [
      [1194, 834, 'on a tablet'], [1440, 900, 'on a desk'], [768, 1024, 'in a window that is just wide'], [767, 1024, 'in one that is not quite'], [390, 844, 'on a phone'], [320, 568, 'on the smallest one', true], [844, 390, 'on one that lies on its side', true],
    ]) {
      await resize(width, height);
      // The classic app puts its page anew when the window changes.
      await says({ typed: 'press', lines: named('press'), chosen: 1 });
      await alike(`${where}, ${width} by ${height}`, only && itself);
    }
    // In a window that has become lower the chosen line is on the screen still, at the foot of the list.
    await resize(1194, 834);
    for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowDown');
    await resize(932, 494);
    await says({ typed: 'press', lines: named('press'), chosen: 6 });
    const room = await beside.evaluate(() => document.querySelector('.find-list').getBoundingClientRect().height - 1 - 12);
    await says({ typed: 'press', lines: named('press'), chosen: 6, down: 7 * LINE - room });
    await alike('the seventh line is chosen, and the window has become lower', itself);
    // What the field asks for is longer than it is on the smallest phone.
    await resize(320, 568);
    for (let i = 0; i < 5; i++) await page.keyboard.press('Backspace');
    await says({ lines: first });
    await alike('with nothing typed on the smallest phone', itself);
    await nothingWentWrong(page, seen);
  });
});
for (const { where, pixels, width, height } of [
  { where: 'at three pixels to a point', pixels: 3, width: 390, height: 844 },
  { where: 'on a page that is shown a tenth larger', pixels: 1.1, width: 1194, height: 834 },
]) test.describe(where, () => {
  test.use({ deviceScaleFactor: pixels, viewport: { width, height } });
  test(`${where} it is drawn with the same five kinds of drawing, and a line that a finger rests on as well`, async ({ context, page, server, seen, tmp }) => {
    test.setTimeout(240_000);
    const both = await bothFind({ context, page, server, tmp }), { beside, says, alike, same, go, appTop } = both, { named } = await toFind(), finger = await fingersOn(context, [[page, appTop]]);
    await page.keyboard.press('/');
    await page.keyboard.type('press');
    await says({ typed: 'press', lines: named('press') });
    await go(450);
    if (pixels === 3) await alike('on a phone with a fine screen');
    else await same('all of it stands nearly where it is to', 8, 3);
    const { x, y, width, height } = await beside.locator('.find-line').nth(2).boundingBox();
    // One that is not quite still. It is the mouse that chooses by being moved.
    await finger.down(1, x + width / 2, y + height / 2);
    await finger.move(1, x + width / 2 + 2, y + height / 2 + 2);
    await says({ typed: 'press', lines: named('press'), under: 2 });
    if (pixels === 3) await alike('the third line under a finger');
    else await go(450);
    await finger.lift(1);
    await go(450);
    await expect(page.getByRole('heading', { name: named('press')[2][0], exact: true }), 'and it leads there once the finger lifts').toBeVisible();
    await nothingWentWrong(page, seen);
  });
});

// ————— what the keys and the mouse do with it —————
const list = page => page.getByRole('dialog', { name: ASK, exact: true }), field = page => page.getByRole('textbox', { name: ASK, exact: true });
// The lines on it, as a screen reader is told them, and the one that is chosen.
const lines = page => list(page).getByRole('button').allInnerTexts().then(all => all.map(text => text.replaceAll('\n', ' · ')));
const chosen = page => list(page).locator('[aria-selected="true"]').allInnerTexts().then(all => all.map(text => text.split('\n')[0]).join(', '));
const title = page => page.getByRole('heading');
async function theApp(page, server, tmp) {
  await server.serve(realBuild(tmp));
  await countKindsOfDrawing(page);
  await page.goto(server.v2);
  await started(page);
  await tab(page, 'Routine').waitFor();
}
const comes = async (page, why) => {
  await expect(list(page), `${why}: it is there`).toHaveCount(1);
  await expect(field(page), `${why}: its field has the keyboard`).toBeFocused();
  await expect(field(page), `${why}: and nothing in it`).toHaveValue('');
};
const goes = async (page, why) => {
  await expect(list(page), `${why}: it is gone`).toHaveCount(0);
  await expect(field(page), `${why}: and its field with it`).toHaveCount(0);
};

test('"/" brings it on over every screen, and the command key with K does too. It goes by the same keys, by Escape, Back and a click beside it, which does nothing else', async ({ page, server, seen, tmp }) => {
  test.setTimeout(120_000);
  await theApp(page, server, tmp);
  for (const name of ['Routine', 'History', 'Exercises']) {
    await tap(page, tab(page, name));
    await page.keyboard.press('/');
    await comes(page, `"/" over ${name}`);
    await expect(page.getByRole('tab'), 'a screen reader is told of nothing under it').toHaveCount(0);
    expect(await quiet(page), 'a waiting build does not start now').toBe(false);
    await page.keyboard.press('Escape');
    await goes(page, 'Escape');
    await expect(tab(page, name), 'the screen under it is the one that was there').toHaveAttribute('aria-selected', 'true');
    await expect.poll(() => quiet(page)).toBe(true);
  }
  for (const keys of ['Meta+k', 'Control+k']) {
    await page.keyboard.press(keys);
    await comes(page, keys);
    await page.keyboard.press(keys);
    await goes(page, keys);
  }
  await page.keyboard.press('/');
  await comes(page, 'before Back');
  await page.goBack();
  await goes(page, 'Back');
  await expect(tab(page, 'Exercises'), 'Back has closed it and led nowhere').toHaveCount(1);

  // Beside it lie the tiles of the grid.
  const { x, y, width, height } = await tileOf(page, 'Pec Deck Fly').boundingBox();
  await page.keyboard.press('/');
  await comes(page, 'before a click beside it');
  // On the card itself a click that hits no line does nothing. The keyboard is the canvas's after it, and what is typed gets into the field all the same.
  const card = await list(page).boundingBox();
  for (const [right, down, on] of [[27, 27, 'on the magnifying glass'], [card.width - 30, card.height - 12, 'beside the keys']]) {
    await page.mouse.click(card.x + right, card.y + down);
    await expect(field(page), `after a click ${on} the canvas has the keyboard`).not.toBeFocused();
    await page.keyboard.type('ca');
    await expect(field(page), `typed after a click ${on}`).toHaveValue(/ca$/);
    await expect(field(page), 'the field takes the keyboard once, as it comes on, and never from what has it').not.toBeFocused();
  }
  await expect(field(page)).toHaveValue('caca');
  await page.mouse.click(x + width / 4, y + height / 2);
  await goes(page, 'a click beside it');
  await expect(button(page, 'Close'), 'the tile under that click was not opened').toHaveCount(0);

  // An exercise that is open has the keys for itself.
  await tap(page, tileOf(page, 'Pec Deck Fly'));
  await expect(title(page)).toHaveText('Pec Deck Fly');
  await page.keyboard.press('/');
  await page.keyboard.press('Meta+k');
  await page.keyboard.press('Escape');
  await expect(title(page).filter({ hasText: 'Pec Deck Fly' }), 'Escape does nothing in the player, as in the classic app').toHaveCount(1);
  await expect(list(page)).toHaveCount(0);
  await nothingWentWrong(page, seen);
});

test('what is typed in one breath with the key that opened it is all there. Enter goes to the line that is chosen, and Back leads from there to the screen before', async ({ page, server, seen, tmp }) => {
  test.setTimeout(120_000);
  await listenForSound(page);
  await theApp(page, server, tmp);
  // Five keys in one turn of the page, before anything of it is drawn. The field gets what the app has taken, and what is typed next goes on behind it.
  await page.evaluate(() => { for (const key of '/calf') document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); });
  await expect(field(page)).toHaveValue('calf');
  await expect(field(page)).toBeFocused();
  await page.keyboard.type(' ra');
  await expect(field(page)).toHaveValue('calf ra');
  await expect.poll(() => lines(page), 'first the name that begins like that').toEqual(['Calf Raise · Gym · Série F', 'Single-leg Calf Raise · Gym · Série F']);
  // Its field is the browser's own, with all that this one does by itself.
  await page.keyboard.press('Control+a');
  await page.keyboard.type('serie b');
  await expect.poll(() => lines(page).then(([one]) => one), 'typed without the accent').toBe('Série B · Gym · legs & core');
  for (let i = 0; i < 7; i++) await page.keyboard.press('Backspace');
  await expect.poll(() => lines(page).then(([one]) => one), 'with nothing typed the list begins at its top, though what was its first line is still in it').toBe('Today · Série A');
  // So it does after every letter, also where the line that was the first is further down now.
  const first = async () => { const [box, at] = await Promise.all([list(page).boundingBox(), list(page).getByRole('button').first().boundingBox()]); return [(await lines(page))[0], at && Math.round(at.y - box.y)]; };
  for (const [typed, begins] of [['l', 'Lying Leg Curl · Gym · Série B'], ['le', 'Leg Press 90° · Gym · Série D'], ['leg', 'Leg Press 90° · Gym · Série D']]) {
    await page.keyboard.press(typed.at(-1));
    await expect(field(page)).toHaveValue(typed);
    await expect.poll(first, `"${typed}": the first line stands at the top`).toEqual([begins, TOP]);
  }
  for (const typed of ['le', 'l', '']) {
    await page.keyboard.press('Backspace');
    await expect(field(page)).toHaveValue(typed);
    await expect.poll(first, `back to "${typed}"`).toEqual([{ le: 'Leg Press 90° · Gym · Série D', l: 'Lying Leg Curl · Gym · Série B', '': 'Today · Série A' }[typed], TOP]);
  }
  await page.keyboard.type('serie b');
  await expect.poll(() => lines(page).then(([one]) => one)).toBe('Série B · Gym · legs & core');
  // After a click on the card the canvas has the keyboard, and Enter leads on from there as well.
  const card = await list(page).boundingBox();
  await page.mouse.click(card.x + 27, card.y + 27);
  await expect(field(page)).not.toBeFocused();
  expect(await sounds(page)).toEqual([]);
  await page.keyboard.press('Enter');
  await goes(page, 'Enter');
  await expect(tab(page, 'Série B'), 'it has led to that série').toHaveAttribute('aria-selected', 'true');
  await expect.poll(() => sounds(page), 'a touch that can lead to a countdown wakes the sound that ends it').toEqual(['running']);

  // As fast as the test's keyboard types, and an exercise at its end.
  await page.keyboard.type('/panturrilha uni');
  await expect(field(page)).toHaveValue('panturrilha uni');
  await expect.poll(() => lines(page), 'found by its name in Portuguese').toEqual(['Single-leg Calf Raise · Gym · Série F']);
  await page.keyboard.press('Enter');
  await expect(title(page)).toHaveText('Single-leg Calf Raise');
  await expect(list(page)).toHaveCount(0);
  await page.goBack();
  await expect(title(page).filter({ hasText: 'Single-leg Calf Raise' }), 'Back closes the exercise').toHaveCount(0);
  await expect(tab(page, 'Série B'), 'and what was there before is there').toHaveAttribute('aria-selected', 'true');
  await expect(list(page)).toHaveCount(0);

  // An Enter that is held since before the list came on is none for it.
  await page.keyboard.down('Enter');
  await page.keyboard.press('/');
  await comes(page, 'while Enter is held');
  await page.keyboard.down('Enter');
  await page.keyboard.type('calf ra');
  await expect(field(page), 'the list is still there').toHaveValue('calf ra');
  await page.keyboard.up('Enter');
  // Below its two lines the mouse chooses none.
  await expect.poll(() => lines(page).then(found => found.length)).toBe(2);
  const { x, y } = await list(page).getByRole('button').first().boundingBox();
  for (const right of [200, 203]) await page.mouse.move(x + right, y + 3.5 * LINE);
  await page.keyboard.press('Enter');
  await expect(title(page), 'Enter leads to the first').toHaveText('Calf Raise');
  await nothingWentWrong(page, seen);
});

test('a screen reader presses a line that it is told of, with no finger on the canvas: that leads where the line leads, and wakes the sound that ends a countdown', async ({ page, server, seen, tmp }) => {
  await listenForSound(page);
  await theApp(page, server, tmp);
  await page.keyboard.type('/pigeon');
  await expect.poll(() => lines(page).then(found => found.length)).toBe(1);
  const line = list(page).getByRole('button', { name: /^Pigeon/ });
  expect(await sounds(page), 'the letters need no sound').toEqual([]);
  await line.evaluate(told => told.click());
  await goes(page, 'the press');
  await expect(title(page)).toHaveText(/^Pigeon/);
  expect(await sounds(page)).toHaveLength(1);
  await nothingWentWrong(page, seen);
});

test('the mouse chooses the line that it is moved over, and one that rests chooses none. The wheel goes through the list, and a click leads where the line leads', async ({ page, server, seen, tmp }) => {
  test.setTimeout(120_000);
  await listenForSound(page);
  await theApp(page, server, tmp);
  const { named } = await toFind(), names = typed => named(typed).map(([name]) => name), found = names('press');
  // The mouse rests where the third line will come on.
  await page.mouse.move(700, 44 + 95 + 55 + 6 + 2.5 * LINE);
  await page.keyboard.press('/');
  await comes(page, 'under a mouse that rests');
  await expect.poll(() => chosen(page)).toBe('Today');
  await page.keyboard.type('press');
  await expect.poll(() => chosen(page), 'the lines are others, and the mouse has not moved').toBe(found[0]);
  await page.mouse.move(702, 44 + 95 + 55 + 6 + 2.5 * LINE);
  await expect.poll(() => chosen(page)).toBe(found[2]);
  // Each line goes to its last point. Of the eighth a half shows, and the mouse chooses it there without the list moving under it: the next one that it is moved to is where it was.
  const { y } = await list(page).getByRole('button').first().boundingBox();
  for (const [at, is] of [[4 - 3 / LINE, 3], [7.25, 7], [6.5, 6], [2.5, 2]]) {
    await page.mouse.move(702, y + at * LINE);
    await expect.poll(() => chosen(page), `the mouse is ${at} lines down`).toBe(found[is]);
  }
  // By two lines and a half: on a screen with two pixels to a point the test browser tells a page of half of what a test turns (`push` in beside.cjs).
  await page.mouse.wheel(0, 2 * 2.5 * LINE);
  await expect.poll(() => lines(page).then(([one]) => one), 'the wheel has moved the list by two lines').toContain(found[2]);
  expect(await chosen(page), 'and the line that was chosen still is, though another lies under the mouse').toBe(found[2]);
  // The arrows go on from there. The first line that is out of sight comes on whole, and so does the one that the mouse had chosen, on the way back.
  const top = async () => { const [box, at] = await Promise.all([list(page).boundingBox(), list(page).locator('[aria-selected="true"]').boundingBox()]); return at && at.y - box.y; };
  for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowDown');
  await expect.poll(() => chosen(page)).toBe(found[11]);
  for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowUp');
  await expect.poll(() => chosen(page)).toBe(found[2]);
  await expect.poll(top, 'all of it shows, under the line below the field').toBeCloseTo(TOP, 0);
  // What is found anew begins at its top, wherever the wheel has taken the list. So it does where the mouse had chosen the first line, which is chosen now as well.
  await page.mouse.wheel(0, -20 * LINE);
  const begins = async () => { const [box, at] = await Promise.all([list(page).boundingBox(), list(page).getByRole('button', { name: new RegExp('^' + found[0]) }).boundingBox()]); return at && Math.round(at.y - box.y); };
  await expect.poll(begins, 'the wheel has taken the list to its top').toBe(TOP);
  await page.mouse.move(700, y + 0.5 * LINE);
  await expect.poll(() => chosen(page)).toBe(found[0]);
  await page.mouse.wheel(0, 2 * 2.5 * LINE);
  await expect.poll(() => lines(page).then(([one]) => one)).toContain(found[2]);
  await page.keyboard.press('Backspace');
  await expect.poll(begins, 'a letter less, and the list begins anew').toBe(TOP);
  await page.keyboard.type('s');
  expect(await sounds(page)).toEqual([]);
  await tap(page, list(page).getByRole('button', { name: new RegExp('^' + found[3]) }));
  await expect(title(page)).toHaveText(found[3]);
  await expect.poll(() => sounds(page), 'a tap that can lead to a countdown wakes the sound that ends it').toEqual(['running']);
  await tap(page, button(page, 'Close'));

  // To a screen, to a view, and into a série of the routine, which begins. What is told follows what is drawn by a moment, so the test waits until the line is told where it stands now.
  const to = async (typed, name, line = 0) => {
    await page.keyboard.type('/' + typed);
    await expect(field(page)).toHaveValue(typed);
    const it = list(page).getByRole('button', { name });
    await expect.poll(async () => { const [box, at] = await Promise.all([list(page).boundingBox(), it.boundingBox()]); return at && Math.round((at.y - box.y - 62) / LINE); }, `${name} is line ${line}`).toBe(line);
    await tap(page, it);
    await goes(page, name);
  };
  await to('hist', /^History/);
  await expect(tab(page, 'History')).toHaveAttribute('aria-selected', 'true');
  await to('sett', /^Settings/);
  await expect(page.getByText('Export', { exact: false }).first()).toBeVisible();
  await to('hams', /^Hamstrings/);
  await expect(tab(page, 'Hamstrings')).toHaveAttribute('aria-selected', 'true');
  await to('corpo', /^Corpo · Série 2/, 1);
  await expect(button(page, 'Pause')).toBeVisible();
  await page.keyboard.press('/');
  await page.keyboard.press('Meta+k');
  await tap(page, button(page, 'Pause'));
  await expect(button(page, 'Resume')).toBeVisible();
  await expect(list(page), 'over a série that is live it does not come on').toHaveCount(0);
  await nothingWentWrong(page, seen);
});

test('over Settings the field for a token steps aside for it, and is as it was afterwards', async ({ page, server, seen, tmp }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1194, height: 1400 });
  await theApp(page, server, tmp);
  await tap(page, tab(page, 'History'));
  await tap(page, button(page, 'Settings'));
  const token = page.getByRole('textbox', { name: 'Setup code or ghp_… token', exact: true, includeHidden: true });
  await token.click();
  await page.keyboard.type('half/a token');
  await expect(token, '"/" is a letter like any other in there').toHaveValue('half/a token');
  await expect(list(page)).toHaveCount(0);
  await page.keyboard.press('Meta+k');
  await comes(page, 'out of a field that has the keyboard');
  await expect(token, 'it lies over the canvas, and would lie over the card').toBeHidden();
  await page.keyboard.type('calf');
  await expect(field(page)).toHaveValue('calf');
  await page.keyboard.press('Escape');
  await goes(page, 'Escape');
  await expect(token).toBeVisible();
  await expect(token).toHaveValue('half/a token');
  await nothingWentWrong(page, seen);
});

test('closed again, every tile of the grid is drawn as it was', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(120_000);
  const { go } = await bothFind({ context, page, server, tmp });
  await tap(page, tab(page, 'Exercises'));
  await go(1500);
  const before = await page.screenshot();
  await page.keyboard.press('/');
  await page.keyboard.type('press');
  await go(1500);
  expect((await page.screenshot()).equals(before), 'the list is over them').toBe(false);
  await page.keyboard.press('ArrowDown');
  await go(300);
  await page.keyboard.press('Escape');
  await go(1500);
  expect((await page.screenshot()).equals(before)).toBe(true);
  await nothingWentWrong(page, seen);
});
