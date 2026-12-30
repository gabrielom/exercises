// What the app lays over its canvas (platform/, BrowserField.kt), in Chromium
// and WebKit: a field that is typed into and a text to be taken along. They
// are the browser's own elements, at places that the app keeps free for them.
//
// The page under test is the probe's (probe.cjs). A test puts into it what
// Compose puts into the app's page: an element with a tree of its own, which
// holds the canvas. The app's own field is a test of the built app
// (sync.spec.cjs), and what a finger does there is done with real fingers.
// Here a finger is what a browser says of one, because WebKit's test browser
// has no fingers to send.

const fs = require('node:fs');
const path = require('node:path');
const { test, expect, REPO } = require('./support.cjs');
const { SKIP, open, run, atOnce } = require('./probe.cjs');

test.skip(...SKIP);

// Where the app's element stands in the window, and the canvas with it.
const APP = { x: 20, y: 90, width: 360, height: 420 };

// Puts the app's element on the page. `__heard` holds what its canvas hears,
// and `__passed` what the window is told after the canvas: whether an event is
// the browser's own, and whether anybody has taken it. `__fingers` holds what
// the window is told of fingers. While `__takes` is true the canvas takes each
// turn of the wheel for itself.
async function overACanvas(page, server) {
  await open(page, server);
  await page.evaluate(({ x, y, width, height }) => {
    // Longer than the window, so that a turn of the wheel that nobody takes moves it. And nothing on it can be selected, as on the app's page.
    Object.assign(document.body.style, { margin: '0', height: '3000px', userSelect: 'none', webkitUserSelect: 'none', fontFamily: 'monospace', color: 'rgb(10, 120, 30)' });
    const app = Object.assign(document.createElement('div'), { id: 'app' }), host = document.createElement('div'), canvas = document.createElement('canvas');
    Object.assign(app.style, { position: 'absolute', left: x + 'px', top: y + 'px', width: width + 'px', height: height + 'px' });
    for (const element of [host, canvas]) Object.assign(element.style, { display: 'block', width: '100%', height: '100%' });
    host.attachShadow({ mode: 'open' }).append(canvas);
    app.append(host);
    document.body.append(app);
    globalThis.__heard = [];
    globalThis.__passed = [];
    globalThis.__fingers = [];
    globalThis.__takes = true;
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
      canvas.addEventListener(type, e => { __heard.push([type, e.pointerId, e.pointerType, e.isPrimary, e.clientX, e.clientY]); });
      addEventListener(type, e => { __fingers.push([type, e.pointerId]); }, true);
    }
    canvas.addEventListener('wheel', e => { __heard.push(['wheel', e.deltaX + 0, e.deltaY + 0, e.clientX, e.clientY]); if (__takes) e.preventDefault(); }, { passive: false });
    addEventListener('wheel', e => { __passed.push([e.isTrusted ? 'the browser\'s' : 'said again', e.defaultPrevented ? 'taken' : 'left']); }, { passive: true });
  }, APP);
}
const heard = page => page.evaluate(() => __heard.splice(0));
const passed = page => page.evaluate(() => __passed.splice(0));
const said = async page => (await run(page, 'over.said')).split('\n').filter(Boolean);
const field = page => page.locator('#app > input');
// What a browser says of a finger, a pen or a mouse on the field, and of nothing else: [type, x, y, more].
const says = (page, ...events) => page.evaluate(events => {
  const field = document.querySelector('#app > input');
  for (const [type, x, y, more = {}] of events) field.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true, composed: true, cancelable: true, ...more }));
}, events);

test('a field lies where the app keeps room for it, and brings no look of its own', async ({ page, server, seen }) => {
  await overACanvas(page, server);
  await run(page, 'over.field', 'key', 'app');
  await expect(field(page), 'before it has a place it is not to be seen').toBeHidden();
  await run(page, 'over.place', 'key', '30.5 40 200 42.4');
  await expect(field(page)).toBeVisible();
  expect(await field(page).evaluate(field => { const { left, top, width, height } = field.getBoundingClientRect(); return [left, top, width, height].map(v => Math.round(v * 10) / 10); }), 'counted from the element that it lies in').toEqual([APP.x + 30.5, APP.y + 40, 200, 42.4]);

  await expect(page.getByRole('textbox', { name: 'The name of key' }), 'a screen reader is told of it by its name').toHaveCount(1);
  await field(page).focus();
  const look = await field(page).evaluate(field => {
    const is = getComputedStyle(field);
    return {
      ground: is.backgroundColor, edge: is.borderTopWidth, outline: is.outlineStyle, look: is.appearance, corners: is.borderTopLeftRadius, margin: is.marginTop, away: is.paddingLeft,
      letters: [is.fontSize, is.fontFamily, is.color], fingers: is.touchAction, selected: is.userSelect || is.webkitUserSelect, corrected: field.spellcheck, kept: field.autocomplete, hint: field.placeholder,
      madeLarge: field.getAttribute('autocapitalize'), replaced: field.getAttribute('autocorrect'),
    };
  });
  expect(look, 'also while it is typed into').toEqual({
    ground: 'rgba(0, 0, 0, 0)', edge: '0px', outline: 'none', look: 'none', corners: '0px', margin: '0px', away: '12px',
    letters: ['16px', 'monospace', 'rgb(10, 120, 30)'], fingers: 'none', selected: 'text', corrected: false, kept: 'off', hint: '',
    madeLarge: 'off', replaced: 'off',
  });

  await run(page, 'over.place', 'key', '10 300 120 30');
  expect(await field(page).boundingBox(), 'and it goes where the app moves it').toEqual({ x: APP.x + 10, y: APP.y + 300, width: 120, height: 30 });
  await run(page, 'over.remove', 'key');
  await expect(field(page)).toHaveCount(0);
  expect(seen.errors).toEqual([]);
});

test('whatever changes the text is told, and so is where the keys go', async ({ page, server, seen }) => {
  await overACanvas(page, server);
  await run(page, 'over.secret', 'key', 'app');
  await run(page, 'over.place', 'key', '30 40 200 42');
  expect([await run(page, 'over.holds', 'key'), await said(page)]).toEqual(['', []]);
  expect(await field(page).evaluate(field => field.type), 'a secret is typed as a password').toBe('password');

  await field(page).click();
  await expect(field(page)).toBeFocused();
  expect(await said(page)).toEqual(['key: keyboard']);
  await page.keyboard.type('ab');
  expect([await run(page, 'over.holds', 'key'), await said(page)], 'typed').toEqual(['ab', ['key: text', 'key: text']]);
  await page.keyboard.insertText('_pasted');
  expect([await run(page, 'over.holds', 'key'), await said(page)], 'put in at once, with no key').toEqual(['ab_pasted', ['key: text']]);
  await page.keyboard.press('Backspace');
  expect([await run(page, 'over.holds', 'key'), await said(page)], 'and taken out').toEqual(['ab_paste', ['key: text']]);
  // A browser that fills in a password writes it into the field and says so.
  await field(page).evaluate(field => { field.value = 'kept by the device'; field.dispatchEvent(new InputEvent('input', { bubbles: true })); });
  expect([await run(page, 'over.holds', 'key'), await said(page)], 'filled in').toEqual(['kept by the device', ['key: text']]);

  await field(page).evaluate(field => { field.blur(); });
  expect(await said(page)).toEqual(['key: no keyboard']);
  expect(seen.errors).toEqual([]);
});

test('the app is asked about each key that is pressed alone in it, before the browser does anything with that key', async ({ page, server, seen }) => {
  await overACanvas(page, server);
  // Two keys that this app takes.
  await run(page, 'over.field', 'key', 'app ArrowLeft Enter');
  await run(page, 'over.place', 'key', '30 40 200 42');
  const caret = () => field(page).evaluate(field => [field.selectionStart, field.selectionEnd]);
  await field(page).click();
  await page.keyboard.type('ab');
  expect(await said(page), 'the app hears of the key before the letter is there').toEqual(['key: keyboard', 'key: a', 'key: text', 'key: b', 'key: text']);
  await page.keyboard.press('ArrowLeft');
  expect([await said(page), await caret()], 'with a key that the app takes, the browser does nothing').toEqual([['key: ArrowLeft, taken'], [2, 2]]);
  await page.keyboard.press('Home');
  expect([await said(page), await caret()], 'one that it leaves is the browser\'s').toEqual([['key: Home'], [0, 0]]);
  await page.keyboard.press('End');
  await said(page);
  await page.keyboard.press('Shift+ArrowLeft');
  expect([await said(page), await caret()], 'with Shift it selects, and the app is not asked').toEqual([[], [1, 2]]);
  for (let times = 0; times < 3; times++) await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  expect(await said(page), 'a key that stays down says so').toEqual(['key: Enter, taken', 'key: Enter, held, taken', 'key: Enter, held, taken']);

  // What a browser says of a key that is not pressed alone, or that belongs to a word which is still being put together.
  const taken = (init, keyCode = 13) => field(page).evaluate((field, [init, keyCode]) => {
    const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init });
    Object.defineProperty(event, 'keyCode', { value: keyCode });
    field.dispatchEvent(event);
    return event.defaultPrevented;
  }, [init, keyCode]);
  expect([await taken({}), await said(page)]).toEqual([true, ['key: Enter, taken']]);
  for (const [with_, init, keyCode] of [
    ['Ctrl', { ctrlKey: true }], ['Alt', { altKey: true }], ['the command key', { metaKey: true }], ['Shift', { shiftKey: true }],
    ['a word in the making', { isComposing: true }], ['a word in the making, as Safari says it', {}, 229],
  ]) expect([await taken(init, keyCode), await said(page)], `Enter with ${with_} is the field's`).toEqual([false, []]);
  // An event that a device's list of passwords sends can be one without a key.
  expect(await field(page).evaluate(field => field.dispatchEvent(new Event('keydown', { bubbles: true, cancelable: true })))).toBe(true);
  expect(await said(page)).toEqual([]);
  expect(seen.errors).toEqual([]);
});

test('the app writes into it and hands it the keyboard, and the page does not move for that', async ({ page, server, seen }) => {
  await overACanvas(page, server);
  // Far below the window.
  await page.evaluate(() => { document.getElementById('app').style.height = '2600px'; });
  await run(page, 'over.field', 'key', 'app');
  await run(page, 'over.place', 'key', '30 2400 200 42');
  const down = () => page.evaluate(() => scrollY);
  await run(page, 'over.write', 'key', 'was there');
  expect([await run(page, 'over.holds', 'key'), await said(page)], 'the app is not told of what it has written itself, and the keys go where they went').toEqual(['was there', []]);
  await run(page, 'over.focus', 'key');
  await expect(field(page)).toBeFocused();
  expect([await said(page), await down()], 'the keys go into it, and the page stays').toEqual([['key: keyboard'], 0]);
  await page.keyboard.type(' before');
  expect(await run(page, 'over.holds', 'key'), 'whoever types goes on behind it').toBe('was there before');
  await run(page, 'over.write', 'key', '');
  await page.keyboard.type('x');
  expect(await run(page, 'over.holds', 'key'), 'it can be emptied').toBe('x');

  // By itself a browser brings a field that gets the keyboard into sight.
  await field(page).evaluate(field => { field.blur(); scrollTo(0, 0); });
  expect(await down()).toBe(0);
  await field(page).evaluate(field => { field.focus(); });
  await expect.poll(down, 'this page can be seen to move').toBeGreaterThan(1000);
  expect(seen.errors).toEqual([]);
});

test('its letters are the app\'s own wherever the build names a file for them', async ({ page, server, seen }) => {
  await overACanvas(page, server);
  // Sixty narrow letters, in a field that is far too narrow for them.
  const lay = async name => {
    await run(page, 'over.field', name, 'app');
    await run(page, 'over.place', name, '30 40 60 42');
    await run(page, 'over.write', name, 'i'.repeat(60));
  };
  const written = name => page.getByRole('textbox', { name: 'The name of ' + name }).evaluate(field => [getComputedStyle(field).fontFamily.replace(/["']/g, ''), field.scrollWidth]);
  const faces = () => page.evaluate(() => [...document.fonts].map(font => [font.family.replace(/["']/g, ''), font.status]));
  const named = file => page.evaluate(file => { globalThis.__exv2 = { fonts: { 400: new URL(file, location.href).href } }; }, file);
  await lay('one');
  const [family, across] = await written('one');
  expect([family, await faces()], 'with no file named it is written as the page is, in letters that are all as wide').toEqual(['monospace', []]);

  await named('../../shell/fonts/Inter-Regular.otf');
  await lay('two');
  await expect.poll(faces).toEqual([['exv2', 'loaded']]);
  const own = await written('two');
  expect(own[0], 'what the app\'s font lacks comes from the page\'s').toBe('exv2, monospace');
  expect(own[1], 'and there the narrow letters are narrow').toBeLessThan(across / 2);
  await lay('three');
  expect([await written('three'), await faces()], 'the page gets the file once').toEqual([own, [['exv2', 'loaded']]]);

  // A file that is no font: the letters are the page's, and the page reports nothing.
  await overACanvas(page, server);
  await named('start.mjs');
  await lay('four');
  await expect.poll(faces).toEqual([['exv2', 'error']]);
  expect((await written('four'))[1]).toBe(across);
  expect(seen.errors).toEqual([]);
});

test('a field that is hidden is there for nobody, and comes back with its text', async ({ page, server, seen }) => {
  await overACanvas(page, server);
  await run(page, 'over.field', 'key', 'app');
  await run(page, 'over.place', 'key', '30 40 200 42');
  await field(page).click();
  await page.keyboard.type('half');
  await said(page);
  // In one step of the page: the word that the keys go elsewhere comes with the hiding, and not when the browser gets round to it.
  expect(await atOnce(page, ['over.hide', 'key'], ['over.said'])).toEqual(['', 'key: no keyboard']);
  await expect(field(page)).toBeHidden();
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await page.keyboard.type('x');
  await page.mouse.click(APP.x + 60, APP.y + 60);
  expect((await heard(page)).map(([type]) => type), 'what is pressed there now is pressed on the canvas').toEqual(expect.arrayContaining(['pointerdown', 'pointerup']));
  expect([await run(page, 'over.holds', 'key'), await said(page)]).toEqual(['half', []]);

  await run(page, 'over.place', 'key', '30 40 200 42');
  await expect(field(page)).toBeVisible();
  await expect(field(page)).toHaveValue('half');
  expect(seen.errors).toEqual([]);
});

test('what the app draws over it is cut out of it: neither its letters nor a finger are on it there', async ({ page, server, seen }) => {
  await overACanvas(page, server);
  const shot = () => page.screenshot({ clip: { x: APP.x + 20, y: APP.y + 30, width: 260, height: 90 } });
  // Along the middle of the field and above and below it, each place by what a finger would meet.
  const meets = () => page.evaluate(({ x, y }) => [[25, 65], [35, 65], [75, 65], [85, 65], [125, 65], [135, 65], [200, 65], [225, 65], [235, 65], [100, 35], [100, 45], [100, 78], [100, 85], [215, 45], [215, 70]].map(([dx, dy]) => (document.elementFromPoint(x + dx, y + dy).tagName === 'INPUT' ? 'the field' : 'the app')), APP);
  const nothing = (await shot()).toString('base64');
  await run(page, 'over.field', 'key', 'app');
  // Two things over a field from 30, 40 to 230, 82: one across it from top to bottom, and one over its lower right corner that reaches beyond it.
  await run(page, 'over.place', 'key', '30 40 200 42 80 20 130 200 205 62 300 100');
  await field(page).evaluate(field => { field.value = 'M'.repeat(30); });
  expect(await meets()).toEqual(['the app', 'the field', 'the field', 'the app', 'the app', 'the field', 'the field', 'the app', 'the app', 'the app', 'the app', 'the app', 'the app', 'the field', 'the app']);
  // The letters go across all of it. Of a picture of each part, only those beside what lies over it have changed.
  const parts = { 'beside the first': [32, 42, 46, 38], 'under the first': [81, 42, 48, 38], 'between the two': [132, 42, 71, 38], 'above the second': [207, 42, 10, 18], 'under the second': [207, 63, 10, 17] };
  const empty = async ([x, y, width, height]) => new Set(await page.evaluate(async png => {
    const picture = new Image();
    picture.src = 'data:image/png;base64,' + png;
    await picture.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: picture.width, height: picture.height }), pen = canvas.getContext('2d');
    pen.drawImage(picture, 0, 0);
    return Array.from(new Uint32Array(pen.getImageData(0, 0, picture.width, picture.height).data.buffer));
  }, (await page.screenshot({ clip: { x: APP.x + x, y: APP.y + y, width, height } })).toString('base64'))).size === 1;
  const drawn = async () => { const of = {}; for (const [where, part] of Object.entries(parts)) of[where] = await empty(part) ? 'nothing' : 'letters'; return of; };
  expect(await drawn()).toEqual({ 'beside the first': 'letters', 'under the first': 'nothing', 'between the two': 'letters', 'above the second': 'letters', 'under the second': 'nothing' });

  // With nothing over it, it is whole again.
  await run(page, 'over.place', 'key', '30 40 200 42');
  expect(await meets()).toEqual(['the app', ...Array(7).fill('the field'), 'the app', 'the app', 'the field', 'the field', 'the app', 'the field', 'the field']);
  expect(await drawn()).toEqual(Object.fromEntries(Object.keys(parts).map(where => [where, 'letters'])));
  await run(page, 'over.remove', 'key');
  expect((await shot()).toString('base64') === nothing, 'and once it is gone nothing of it is left').toBe(true);
  expect(seen.errors).toEqual([]);
});

test('a finger or a pen on it is heard under it as well, once and under a number of its own. A mouse is not', async ({ page, server, seen }) => {
  await overACanvas(page, server);
  await run(page, 'over.field', 'key', 'app');
  await run(page, 'over.place', 'key', '30 40 200 42');
  // A second finger while the first one is down, and one that goes far beyond the field.
  await says(page, ['pointerdown', 80, 150], ['pointermove', 81, 120], ['pointerdown', 100, 155, { pointerId: 8, isPrimary: false }], ['pointermove', 300, 700], ['pointerup', 300, 700],
    ['pointermove', 101, 156, { pointerId: 8, isPrimary: false }], ['pointercancel', 101, 156, { pointerId: 8, isPrimary: false }]);
  expect(await heard(page)).toEqual([
    ['pointerdown', -9, 'touch', true, 80, 150], ['pointermove', -9, 'touch', true, 81, 120], ['pointerdown', -10, 'touch', false, 100, 155], ['pointermove', -9, 'touch', true, 300, 700], ['pointerup', -9, 'touch', true, 300, 700],
    ['pointermove', -10, 'touch', false, 101, 156], ['pointercancel', -10, 'touch', false, 101, 156],
  ]);
  expect(await page.evaluate(() => __fingers.map(([type, id]) => `${type} ${id}`)), 'the page around the canvas hears of each finger once').toEqual(
    ['pointerdown 7', 'pointermove 7', 'pointerdown 8', 'pointermove 7', 'pointerup 7', 'pointermove 8', 'pointercancel 8']);
  await says(page, ['pointermove', 90, 150], ['pointerup', 90, 150]);
  expect(await heard(page), 'one that did not come down on it is not said again').toEqual([]);
  await says(page, ['pointerdown', 80, 150, { pointerType: 'pen' }], ['pointerup', 80, 150, { pointerType: 'pen' }]);
  expect((await heard(page)).map(([type, , kind]) => [type, kind])).toEqual([['pointerdown', 'pen'], ['pointerup', 'pen']]);
  await says(page, ['pointerdown', 80, 150, { pointerType: 'mouse' }], ['pointermove', 90, 150, { pointerType: 'mouse' }], ['pointerup', 90, 150, { pointerType: 'mouse' }]);
  expect(await heard(page)).toEqual([]);

  // Where the canvas does not reach there is the element that it stands in.
  await page.evaluate(() => {
    const host = document.querySelector('#app > div');
    host.shadowRoot.firstChild.style.height = '50%';
    host.addEventListener('pointerdown', e => { __heard.push(['beside the canvas', e.pointerId]); });
  });
  await run(page, 'over.place', 'key', '30 340 200 42');
  await says(page, ['pointerdown', 80, 450], ['pointerup', 80, 450]);
  expect(await heard(page)).toEqual([['beside the canvas', -9]]);
  await run(page, 'over.place', 'key', '30 40 200 42');

  // The finger is still down when the field goes: for what lies under it, it is over then.
  await says(page, ['pointerdown', 80, 150], ['pointermove', 82, 140]);
  await heard(page);
  await run(page, 'over.remove', 'key');
  expect(await heard(page)).toEqual([['pointercancel', -9, 'touch', true, 82, 140]]);
  expect(seen.errors).toEqual([]);
});

test('a turn of the wheel over it is heard under it, once. What nobody takes there is the browser\'s', async ({ page, server, seen }) => {
  await overACanvas(page, server);
  await run(page, 'over.field', 'key', 'app');
  await run(page, 'over.place', 'key', '30 40 200 42');
  await page.mouse.move(APP.x + 100, APP.y + 60);
  await page.mouse.wheel(0, 120);
  await expect.poll(async () => (await page.evaluate(() => __passed.length)), 'the browser has said it, and the field has said it again').toBe(2);
  expect(await heard(page)).toEqual([['wheel', 0, 120, APP.x + 100, APP.y + 60]]);
  expect(await passed(page), 'the canvas has taken it, and so the field takes the browser\'s').toEqual([['said again', 'taken'], ['the browser\'s', 'taken']]);

  await page.evaluate(() => { __takes = false; });
  await page.mouse.wheel(0, 100);
  await expect.poll(() => page.evaluate(() => scrollY), 'left by the canvas, it moves the page').toBeGreaterThan(50);
  expect((await heard(page)).length).toBe(1);
  expect(await passed(page)).toEqual([['said again', 'left'], ['the browser\'s', 'left']]);
  expect(seen.errors).toEqual([]);
});

test('a text says how high it is, and is taken whole at a click, as the classic app\'s setup code is', async ({ page, server, seen, browserName }) => {
  await overACanvas(page, server);
  const CODE = 'eyJ0b2tlbiI6ImdocF9ub3RBUmVhbFRva2VuMDEyMzQ1Njc4OWFiY2RlZmdoaWprbCIsImdpc3QiOiJhYTVhMzE1ZDYxYWU5NDM4YjE4ZCJ9';
  await run(page, 'over.text', 'code', 'app ' + CODE);
  const text = page.locator('#app > div').last();
  await expect(text).toBeHidden();
  // The same text in an element that a page would write it into.
  const highIn = width => page.evaluate(([code, width]) => {
    const plain = Object.assign(document.createElement('div'), { textContent: code });
    plain.style.cssText = `padding:9px 12px;font-size:16px;line-height:1.5;box-sizing:border-box;width:${width}px`;
    document.body.append(plain);
    const { height } = plain.getBoundingClientRect();
    plain.remove();
    return height;
  }, [CODE, width]);
  for (const width of [300, 157.5]) expect(Number(await run(page, 'over.height', 'code', String(width))), `at ${width}`).toBeCloseTo(await highIn(width), 1);
  await expect(text, 'to be asked shows nothing').toBeHidden();

  await run(page, 'over.place', 'code', '30 40 300 120');
  expect(Number(await run(page, 'over.height', 'code', '100')), 'the place that it has makes no difference').toBeCloseTo(await highIn(100), 1);
  expect(await text.boundingBox(), 'nor does it move anything').toEqual({ x: APP.x + 30, y: APP.y + 40, width: 300, height: 120 });
  await expect(text).toHaveText(CODE);

  // The classic app's own, with its own style.
  const rule = /\n\.code-out \{[^}]*\}/.exec(fs.readFileSync(path.join(REPO, 'css', 'style.css'), 'utf8'))[0];
  await page.evaluate(([rule, code]) => {
    const style = Object.assign(document.createElement('style'), { textContent: rule }), its = Object.assign(document.createElement('div'), { className: 'code-out', textContent: code });
    Object.assign(its.style, { position: 'absolute', left: '20px', top: '560px', width: '300px' });
    document.head.append(style);
    document.body.append(its);
  }, [rule, CODE]);
  const selected = () => page.evaluate(() => String(getSelection()));
  await page.locator('.code-out').click({ position: { x: 60, y: 20 } });
  const classic = await selected();
  await page.evaluate(() => { getSelection().removeAllRanges(); });
  await text.click({ position: { x: 60, y: 20 } });
  expect(await selected(), 'as the classic app\'s').toBe(classic);
  // WebKit takes the whole of it on Apple's devices. Whether its test browser does is for it to say.
  if (browserName === 'chromium') expect(classic).toBe(CODE);
  else console.log(`[${browserName}] a click on the classic app's setup code selects ${classic === CODE ? 'all of it' : JSON.stringify(classic)}`);
  expect(seen.errors).toEqual([]);
});
