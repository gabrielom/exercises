// Settings of the real app (v2/, see real.spec.cjs), with the classic app's
// own page open beside it at the same size, in the same font and on one clock
// that the test stops and moves (beside.cjs).
//
// Of sync and of itself v2 says other things than the classic app does, and
// what the classic app has the browser ask, v2 asks by itself. Those parts of
// the classic app's page are written anew before the two are compared: v2's
// words, in the classic app's own elements and styles (`dress`). So the whole
// page is compared, and what is v2's own is held to what the classic app would
// have made of it.

const fs = require('node:fs');
const path = require('node:path');
const { test, expect, REPO } = require('./support.cjs');
const { quiet, tap, tab, button, said, agree } = require('./app.cjs');
const { bothApps, nothingWentWrong } = require('./beside.cjs');

test.use({ deviceScaleFactor: 2, viewport: { width: 390, height: 844 }, timezoneId: 'America/Sao_Paulo' });
test.skip(({ browserName }) => browserName !== 'chromium', 'the real app is run in Chromium only');
test.skip(() => !fs.existsSync(path.join(REPO, 'v2', 'release.json')), 'there is no built app in v2/: build it, or pull the commit the "v2 build" workflow made');

// ————— what is v2's own —————
const NO_SYNC = 'This preview does not sync yet. Each time it opens it takes in what the classic app has logged on this device, and what you log here stays here.';
const line = (d, width = 2) => `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ROWS = [
  { title: 'Open the classic version', help: 'Both versions stay on this device', sign: line('<path d="M3 8h17M15.5 3.5 20 8l-4.5 4.5M21 16H4M8.5 11.5 4 16l4.5 4.5"/>', 2.2) },
  { title: 'Open v2 when the app starts', help: 'The classic version opens otherwise', sign: line('<path d="M12 3l1.9 5.6L19.5 10.5 13.9 12.4 12 18l-1.9-5.6L4.5 10.5l5.6-1.9z"/>'), turns: true },
  { title: 'Diagnostics', help: 'What this build does on this device, and a report to copy', sign: line('<circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5V9.5M12 6V3M9.5 3h5M18.3 7.2l1.2-1.2"/>', 2.2) },
];
// The switch and the question have no like in the classic app. This is how
// they are to look. And a line of 1.5 is laid out and drawn by a phone as so
// many whole pixels, where the test browser makes one of a point of it: here
// it is the phone's.
const styles = line => `
  .ghostpill { border: 0; padding: ${7 + line}px ${15 + line}px; box-shadow: inset 0 0 0 ${line}px var(--line-strong); }
  .ghostpill.accent { box-shadow: inset 0 0 0 ${line}px var(--accent); }
  .turn { flex: 0 0 auto; position: relative; width: 38px; height: 22px; border-radius: 11px; background: var(--check-border); }
  .turn i { position: absolute; left: 3px; top: 3px; width: 16px; height: 16px; border-radius: 8px; background: var(--card); }
  .turn.on { background: var(--accent); }
  .turn.on i { left: 19px; }
  .asked { position: fixed; inset: 0; z-index: 100; background: rgba(24, 25, 20, 0.5); display: grid; place-items: center; padding: 24px; }
  .asked > div { width: 100%; max-width: 340px; background: var(--card); border: 1px solid var(--line); border-radius: 22px; padding: 19px 17px 17px; display: grid; gap: 8px; }
  .asked h3 { font-size: 15.5px; font-weight: 600; line-height: 1.35; letter-spacing: 0; }
  .asked p { font-size: 13px; color: var(--muted2); }
  .asked .two { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 10px; }
  .asked button { font-size: 15.5px; font-weight: 600; text-align: center; border-radius: 14px; padding: 14px 0; }
  .asked button:first-child { box-shadow: inset 0 0 0 ${line}px var(--line-strong); }
  .asked button:last-child { background: var(--danger); color: #f7f2f0; }
  .asked button:active { transform: scale(0.97); }
`;
const dress = ({ noSync, rows, styles }) => {
  document.head.append(Object.assign(document.createElement('style'), { textContent: styles }));
  // What v2 says of itself and what it asks at the moment, as the test finds it. The page is written anew with it when it says something else, and after each drawing of the classic app's.
  globalThis.__its = { version: '', says: '', pill: 'Check', idle: false, first: false, asked: null };
  globalThis.__dressed = () => {
    const page = document.querySelector('.settings-wrap'), its = globalThis.__its, now = JSON.stringify(its);
    if (!page || page.dataset.dressed === now) return;
    page.dataset.dressed = now;
    const [sync, , about] = page.querySelectorAll('.set-card'), element = (name, more = {}, ...inside) => { const made = Object.assign(document.createElement(name), more); made.append(...inside); return made; };
    sync.className = 'set-card sync';
    sync.replaceChildren(element('p', { className: 'sync-note', textContent: noSync }));
    const texts = (title, help) => element('span', { className: 'set-text' }, element('b', {}, ...title), element('small', { textContent: help }));
    about.replaceChildren(
      element('div', { className: 'set-row static' }, texts(['Version ', element('span', { className: 'tnum', textContent: its.version })], its.says), element('button', { className: 'ghostpill' + (its.pill === 'Update' ? ' accent' : ''), textContent: its.pill, disabled: its.idle })),
      ...rows.map(({ title, help, sign, turns }) => element('button', { className: 'set-row' }, element('span', { className: 'set-ico', innerHTML: sign }), texts([title], help), ...(turns ? [element('span', { className: 'turn' + (its.first ? ' on' : '') }, element('i'))] : []))),
    );
    document.querySelector('.asked')?.remove();
    if (!its.asked) return;
    const [first, ...more] = its.asked.says;
    document.body.append(element('div', { className: 'asked' }, element('div', {}, element('h3', { textContent: first }), ...more.map(text => element('p', { textContent: text })), element('div', { className: 'two' }, element('button', { textContent: 'Cancel' }), element('button', { textContent: its.asked.yes })))));
  };
};

// ————— the classic app's page, read —————
const settingsPage = () => {
  globalThis.__dressed();
  const { told, things, words, boxOf, write, tell, field, one, all, withTheBar } = globalThis.__reader();
  const sign = (name, element, beside = []) => things.push({ name, box: boxOf(element), sign: true, beside });

  const asked = document.querySelector('.asked > div');
  if (asked) {
    const [title, ...rest] = asked.children, buttons = rest.pop();
    told.push({ role: 'dialog', says: words(title.textContent), held: 'middle', whole: true, box: boxOf(asked) });
    field('the question', asked, { uneven: true });
    // A strip of the page beside it, where nothing else stands.
    things.push({ name: 'the dimmed page', box: [2, 120, 10, 100] });
    tell(title, 'heading', 'left', { roomy: true, parts: true });
    for (const text of rest) tell(text, 'text', 'left', { roomy: true, parts: true });
    for (const answer of buttons.children) {
      tell(answer, 'button', 'middle');
      Object.assign(things.at(-1), { corners: true, round: 14 });
      write('the word on ' + answer.textContent, answer, { beside: [things.at(-1).name] });
    }
    for (const thing of things) thing.over = true;
    return { told, things };
  }

  told.push({ role: 'button', says: 'Back', held: null, box: boxOf(one('.h-head .iconbtn')) });
  tell(one('.set-title'), 'heading', 'left');
  // While a finger rests on it the arrow stands on a round field.
  if (one('.h-head .iconbtn').matches(':active')) field('the field of the arrow', one('.h-head .iconbtn'));
  sign('the arrow', one('.h-head svg'), ['"Settings"']);
  for (const part of all('.set-lab')) {
    tell(part, 'heading', 'left');
    const holds = part.nextElementSibling, name = words(part.textContent);
    if (holds.matches('.setseg')) {
      told.push({ role: holds.getAttribute('role'), says: holds.getAttribute('aria-label'), held: 'middle', whole: true, box: boxOf(holds) });
      field('the field of the themes', holds);
      for (const theme of holds.children) {
        const says = theme.textContent, on = theme.matches('.on');
        told.push({ role: 'radio', says, held: 'middle', whole: true, inside: true, chosen: String(on), box: boxOf(theme) });
        if (on) field('the chosen theme', theme, { shadow: true });
        write('the word ' + says, theme, { beside: on ? ['the chosen theme'] : [] });
      }
      continue;
    }
    field(`the card of ${name}`, holds);
    if (holds.matches('.sync')) tell(holds.firstElementChild, 'text', 'left', { roomy: true, parts: true });
    for (const row of holds.querySelectorAll('.set-row')) {
      const [title, help] = row.querySelector('.set-text').children, of = words(title.textContent), value = row.querySelector('.set-val'), icon = row.querySelector('.set-ico'), turn = row.querySelector('.turn'), pill = row.querySelector('.ghostpill');
      things.push({ name: 'the row of ' + of, box: boxOf(row), corners: true, soft: true, layers: true });
      if (pill) {
        tell(title, 'text', 'left');
        tell(help, 'text', 'left', { roomy: true, parts: true });
        tell(pill, 'button', 'middle');
        Object.assign(things.at(-1), { corners: true, round: 999 });
        write('the word on ' + pill.textContent, pill, { beside: [things.at(-1).name] });
        continue;
      }
      told.push({ role: turn ? 'switch' : 'button', says: words([title, help, value].filter(Boolean).map(text => text.textContent).join(' ')), held: 'middle', whole: true, box: boxOf(row), ...(turn ? { chosen: String(turn.matches('.on')) } : {}) });
      field('the field of the sign of ' + of, icon);
      sign('the sign of ' + of, icon.firstElementChild, ['the field of the sign of ' + of]);
      write(of, title);
      write('the help of ' + of, help, { beside: [of] });
      if (value) write('the value of ' + of, value, { beside: [of] });
      if (turn) {
        field('the switch of ' + of, turn);
        field('the knob of the switch', turn.firstElementChild, { square: true });
      }
    }
  }
  return withTheBar({ shade: 26 });
};

// ————— both apps, with their Settings open —————
const NOW = new Date('2026-10-14T18:20:00-03:00').getTime();
const holdsData = now => {
  if (location.protocol === 'about:' || localStorage.getItem('exercises.log')) return;
  const two = n => String(n).padStart(2, '0'), dayOf = t => { const d = new Date(t); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; }, log = [], day = 24 * 3600 * 1000;
  for (let back = 430; back > 0; back--) for (let i = 0; i < 3; i++) { const t = now - back * day + i * 60000; log.push({ t, d: dayOf(t), ex: 'pec-deck', mode: 'reps', v: 30, w: 40 }); }
  const wlog = [[9, 'pec-deck', 40, 42.5], [3, 'chest-press', 50, 52.5]].map(([back, ex, from, to]) => ({ t: now - back * day, d: dayOf(now - back * day), ex, from, to }));
  localStorage.setItem('exercises.log', JSON.stringify(log));
  localStorage.setItem('exercises.wlog', JSON.stringify(wlog));
  localStorage.setItem('exercises.prefs', JSON.stringify({ 'pec-deck': { weight: 42.5, _ts: now - 9 * day } }));
  // One set was deleted at some time. Where none ever was, the classic app keeps no list and v2 an empty one.
  localStorage.setItem('exercises.deleted', JSON.stringify([`${now - 9 * day + 77}|pec-deck`]));
};
const KEYS = ['log', 'wlog', 'prefs', 'settings', 'deleted'];
// Down the page the heights of its lines, each a whole number of pixels in the app, add up to so many points.
const DOWN = 2.5;

async function bothSettings(fixtures, look = {}) {
  const both = await bothApps(fixtures, { store: [holdsData, NOW], read: settingsPage, now: NOW, long: true, ...look }), { page } = fixtures, { beside, go, onBoth, show, told } = both;
  await beside.evaluate(dress, { noSync: NO_SYNC, rows: ROWS, styles: styles(Math.floor(1.5 * both.scale) / both.scale) });
  // The classic app has the browser ask, and the browser takes the answer that the test has ready.
  const asks = [];
  let answer = false;
  beside.on('dialog', async dialog => { asks.push(dialog.message()); await (answer ? dialog.accept() : dialog.dismiss()); });
  const classicAsks = async (act, yes) => {
    answer = yes;
    // The card that was written over its page for v2's question is not its own.
    await beside.evaluate(() => { globalThis.__its.asked = null; globalThis.__dressed(); });
    await beside.click(`[data-act="${act}"]`);
    return asks.at(-1).split('\n\n');
  };
  const row = name => page.getByRole('button', { name: new RegExp('^' + name + ' ') });
  // What v2 says of itself and what it asks stands on the page as it is told. The classic app's page is given the same words to write.
  const itself = async () => {
    const all = await told(), at = all.findIndex(thing => thing.says.startsWith('Version ')), asked = all.some(thing => thing.role === 'dialog');
    const first = all.find(thing => thing.role === 'switch' && thing.says.startsWith('Open v2'));
    const pill = asked || at < 0 ? null : all[at + 2].says;
    const its = asked
      ? { asked: { says: all.filter(thing => thing.role === 'heading' || thing.role === 'text').map(thing => thing.says), yes: all.filter(thing => thing.role === 'button').at(-1).says } }
      : { asked: null, ...(at < 0 ? {} : { version: all[at].says.slice(8), says: all[at + 1].says, pill, idle: await button(page, pill).isDisabled() }), ...(first ? { first: first.chosen === 'true' } : {}) };
    await beside.evaluate(its => { Object.assign(globalThis.__its, its); globalThis.__dressed(); }, its);
    return its;
  };
  const same = async (what, loose) => { await itself(); await both.same(what, DOWN, loose); };
  //   only   which things are measured and compared
  //   all    of those the ones that are compared pixel by pixel as well
  const alike = async (what, only = thing => !thing.foot, all = () => true) => {
    await go(450);
    await same(what + ' says what it is to say, and where');
    await both.drawnAlike(what + ' is drawn as in the classic app', { only: thing => only(thing) && all(thing), measure: only });
  };
  // The gear leads there on both, from the History screen.
  const open = async () => {
    await show('History');
    await go(450);
    await onBoth('[data-act="gear"]', button(page, 'Settings'));
    await go(450);
    await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toHaveCount(1);
    // The shell looks for a newer build at its start, and the page says so when it has.
    await expect(async () => { await go(100); expect((await itself()).says).toMatch(/ · checked /); }, 'the shell has looked for a newer build').toPass({ timeout: 15000 });
  };
  const theme = async name => {
    await onBoth(`[data-theme="${name.toLowerCase()}"]`, page.getByRole('radio', { name }));
    await go(450);
  };
  // The message at the foot. What it waits for is the browser's to do, and time goes on a little until it has.
  const says = async words => expect(async () => { await go(100); await expect(said(page, words)).toHaveCount(1, { timeout: 500 }); }, words).toPass({ timeout: 15000 });
  const message = async words => {
    await expect(async () => { await go(100); expect(await beside.locator('#toast.show').evaluate(toast => toast.firstChild.data)).toBe(words); }).toPass({ timeout: 15000 });
    await says(words);
  };
  // The mouse held down on a row of both. One under the bar at the foot is brought up first.
  const holdRow = async name => {
    const row = beside.locator('.set-row', { hasText: name }), { y, height } = await row.boundingBox();
    if (y + height > beside.viewportSize().height - 100) await both.push(3000);
    await both.hold(row);
  };
  const stored = () => page.evaluate(keys => ['exercises.', 'exv2.data.'].map(prefix => Object.fromEntries(keys.map(key => [key, JSON.parse(localStorage.getItem(prefix + key) || 'null')]))), KEYS);
  const storedAlike = async why => { const [classic, app] = await stored(); expect(app, why).toEqual(classic); return classic; };
  return { ...both, row, itself, same, alike, open, theme, says, message, holdRow, stored, storedAlike, classicAsks };
}

test('Settings say and draw what the classic app\'s do, from the top of the page to its end, by day and in the dark, and the themes and the arrow do what they do there', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(300_000);
  const { build, beside, appTop, alike, same, open, show, onBoth, push, go, neverMeasured, itself, theme, place } = await bothSettings({ context, page, server, tmp });
  await open();
  await alike('the page', () => true);
  const { version, says } = await itself();
  expect([version, says.replace(/checked \d\d?:\d\d( [AP]M)?$/, 'checked')], 'which build it is, and what is known of a newer one').toEqual([build.release.version, `Preview · build ${build.release.id.slice(0, 7)} · up to date · checked`]);
  await push(3000);
  expect(await place(), 'it is longer than the window').toBeGreaterThan(20);
  await alike('its end');
  await push(-3000);
  const corner = await button(page, 'Back').boundingBox();
  expect([corner.x, corner.y - appTop, corner.x + corner.width, corner.y - appTop + corner.height].map(Math.round), 'a finger has the whole corner for the arrow, as far as to the title').toEqual([0, 4, 52, 54]);
  await theme('Dark');
  await alike('the page in the dark that was chosen');
  await theme('Light');
  await alike('the page in the light');
  await theme('Auto');
  await alike('the page as the device says');
  expect(await quiet(page), 'nothing on it keeps a newer build from starting').toBe(true);

  // ————— how it is left —————
  const left = async why => {
    await go(450);
    await expect(page.getByRole('heading', { name: 'Settings', exact: true }), why).toHaveCount(0);
    await expect(button(page, 'Settings'), why).toHaveCount(1);
    await expect(beside.locator('.set-title'), 'as in the classic app').toHaveCount(0);
  };
  await onBoth('[data-act="h-back"]', button(page, 'Back'));
  await left('the arrow leads to the days');
  await open();
  await push(3000);
  await onBoth('.tabbar [data-tab="history"]', tab(page, 'History'));
  await go(450);
  await same('the tab that shows leaves it as it is');
  await show('Routine');
  await show('History');
  await left('who comes back from another tab finds the days');
  await open();
  await same('and the gear leads to its top each time');
  expect(neverMeasured(), 'and everything on it was measured').toEqual([]);
  await nothingWentWrong(page, seen);
});

test('Export hands out the file that the classic app hands out, and Import takes one in as the classic app does', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(300_000);
  const { beside, same, open, go, row, told, message, says, storedAlike, theme } = await bothSettings({ context, page, server, tmp });
  await open();
  const handedOut = async () => {
    const taken = [];
    for (const [of, press] of [[beside, () => beside.click('[data-act="export"]')], [page, () => tap(page, row('Export'))]]) {
      const [download] = await Promise.all([of.waitForEvent('download'), press()]);
      taken.push({ name: download.suggestedFilename(), text: fs.readFileSync(await download.path(), 'utf8') });
    }
    await message('Backup downloaded');
    return taken;
  };
  const [classic, app] = await handedOut();
  expect(app, 'the same file, under the same name').toEqual(classic);
  expect(classic.name).toBe('exercises-backup-2026-10-14.json');
  const backup = JSON.parse(app.text);
  expect(backup.log.length).toBe(1290);

  const file = (name, holds) => { const at = path.join(tmp, name); fs.writeFileSync(at, holds); return at; };
  const takeIn = async files => {
    for (const [of, press] of [[beside, () => beside.click('[data-act="import"]')], [page, () => tap(page, row('Import'))]]) {
      const [chooser] = await Promise.all([of.waitForEvent('filechooser'), press()]);
      if (of === page) expect(await quiet(page), 'while a file is being chosen no other build is started').toBe(false);
      await chooser.setFiles(files);
    }
  };
  await takeIn(file('smaller.json', JSON.stringify({ ...backup, log: backup.log.slice(-1), wlog: [], prefs: {} })));
  await message('Backup imported');
  expect((await storedAlike('what the file holds takes the place of what was stored, in both')).log.length).toBe(1);
  await go(5000);
  await same('and one set is what an export would hold now');
  expect(await quiet(page)).toBe(true);
  await takeIn(file('no-backup.json', '{"app":"another"}'));
  await message('Import failed: Not an Exercises backup file');
  await storedAlike('of a file that is no backup nothing is taken');
  await go(5000);
  // What the browser finds wrong with a file that is no JSON is in its own words. The app has one for all of them.
  await takeIn(file('no-json.json', 'nothing'));
  await says('Import failed: Not an Exercises backup file');
  await storedAlike('nor of one that is no JSON');
  await go(5000);
  await takeIn(file('all.json', app.text));
  await message('Backup imported');
  expect((await storedAlike('and the first file brings all of it back')).log.length).toBe(1290);
  await go(5000);
  await same('which the page says');

  // The theme of a file is worn at once. The classic app wears it from its next start on.
  await takeIn(file('dark.json', JSON.stringify({ ...backup, settings: { theme: 'dark' } })));
  await message('Backup imported');
  await go(5000);
  expect((await told()).filter(thing => thing.role === 'radio' && thing.chosen === 'true').map(thing => thing.says)).toEqual(['Dark']);
  expect(await page.evaluate(() => localStorage.getItem('exv2.look'))).toBe('dark');
  await theme('Auto');
  await same('one of the three is always the chosen one');
  await nothingWentWrong(page, seen);
});

test('what takes data away asks first, in the classic app\'s words, on a card of the app\'s own, and is told no in four ways and yes in one', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(300_000);
  const both = await bothSettings({ context, page, server, tmp }), { beside, appTop, alike, same, itself, open, go, row, told, message, hold, letGo, stored, storedAlike, classicAsks, neverMeasured, push } = both;
  await open();
  const asked = async name => { await tap(page, row(name)); await go(600); return (await itself()).asked; };
  const gone = why => expect.poll(async () => (await told()).some(thing => thing.role === 'dialog'), { message: why }).toBe(false);
  const card = thing => !!thing.over;

  // ————— no —————
  const before = await storedAlike('nothing was taken away so far');
  const words = await classicAsks('reset-weights', false);
  expect((await asked('Reset weight changes')).says, 'the classic app\'s own question').toEqual(words);
  await alike('the question', card);
  expect(await quiet(page), 'while it is open no other build is started').toBe(false);
  for (const [at, answer] of [[0, 'Cancel'], [1, 'Clear']]) {
    await hold(beside.locator('.asked button').nth(at));
    // It is drawn a little smaller, and a screen reader is told of it as before.
    await both.drawnAlike(`the question with a finger on "${answer}" is drawn as it is to be`, { only: card });
    await letGo();
  }
  await tap(page, button(page, 'Cancel'));
  await go(450);
  await gone('Cancel takes the question away');
  await same('and leaves the page as it was');
  expect(await quiet(page)).toBe(true);
  for (const [how, no] of [
    ['a tap beside it', () => page.mouse.click(12, appTop + 60)],
    ['Escape', () => page.keyboard.press('Escape')],
    ['Back', () => page.goBack()],
  ]) {
    await asked('Reset weight changes');
    await no();
    await go(450);
    await gone(how + ' is a no');
    await same('after which the page is as it was');
  }
  // The card itself is not beside it, and no key is a yes.
  await asked('Reset weight changes');
  for (const act of [() => tap(page, page.getByRole('heading', { name: words[0] })), () => page.keyboard.press('Enter')]) {
    await act();
    await go(450);
    expect((await told()).filter(thing => thing.role === 'button').map(thing => thing.says), 'it is still asked').toEqual(['Cancel', 'Clear']);
  }
  await tap(page, button(page, 'Cancel'));
  await go(450);
  expect(await stored(), 'nothing was taken away').toEqual([before, before]);

  // ————— a second tap in the place of the first —————
  // The button that does it comes on under a finger that taps the row twice. That is no answer.
  await tap(page, row('Reset weight changes'));
  await go(200);
  const yes = await button(page, 'Clear').boundingBox(), press = () => page.mouse.click(yes.x + yes.width / 2, yes.y + yes.height / 2);
  await press();
  await go(150);
  expect((await told()).some(thing => thing.role === 'dialog'), 'a tap within a third of a second of the question is no answer').toBe(true);
  expect((await stored())[1]).toEqual(before);
  await go(250);

  // ————— yes —————
  await press();
  await classicAsks('reset-weights', true);
  await message('Cleared 2 recorded weight changes');
  const cleared = await storedAlike('the same records are gone from both');
  expect([cleared.log.length, cleared.wlog.filter(entry => !entry.deleted).length]).toEqual([1290, 0]);
  // The next question can come on while the message still shows. A screen reader is told of the question alone.
  await tap(page, row('Reset all data'));
  await go(450);
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(said(page, 'Cleared 2 recorded weight changes'), 'nothing under a question is told').toHaveCount(0);
  await tap(page, button(page, 'Cancel'));
  await go(300);
  await expect(said(page, 'Cleared 2 recorded weight changes'), 'and it shows still').toHaveCount(1);
  await go(5000);
  await same('and the page is drawn again');
  await asked('Reset weight changes');
  await tap(page, button(page, 'Clear'));
  await classicAsks('reset-weights', true);
  await message('Nothing to clear');
  const [held] = await stored();
  await go(5000);

  // ————— everything —————
  await push(-3000);
  const all = await classicAsks('reset', false), [question, note, ...more] = (await asked('Reset all data')).says;
  expect([question], 'the classic app\'s own question again').toEqual(all);
  expect([note, more], 'and what that means in the preview').toEqual(['This empties the preview only. The classic app keeps its data, and v2 takes that in again the next time it opens.', []]);
  // Under the upper edge of this card lie words of the page. The edges of the two cards are half a point apart, and so the one shows a row of their pixels that the other covers.
  await alike('the question about everything', card, thing => thing.name !== 'the question');
  await tap(page, button(page, 'Delete'));
  await both.says('Data reset');
  const [theirs, own] = await stored();
  expect(own, 'the app keeps nothing').toEqual(Object.fromEntries(KEYS.map(key => [key, null])));
  expect(theirs, 'and the classic app has all it had').toEqual(held);
  await classicAsks('reset', true);
  await go(5000);
  await same('the page says that an export would hold no set');
  expect(neverMeasured().filter(name => /question|dimmed|Cancel|Clear|Delete/.test(name)), 'and everything on the card was measured').toEqual([]);
  await nothingWentWrong(page, seen);
});

test('under About the app looks for a newer build, starts one that lies ready, turns the start page\'s switch, and leads to the Diagnostics screen and to the classic app', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(300_000);
  const { build, alike, open, go, row, says, itself, push } = await bothSettings({ context, page, server, tmp });
  await open();
  await tap(page, button(page, 'Check'));
  await says('Up to date · ' + build.release.version);
  await go(5000);
  // While it looks, for as long as the server takes to answer, the button is pale and takes no tap.
  await page.evaluate(() => {
    const shell = globalThis.__exv2, look = shell.newer;
    shell.newer = () => new Promise(done => { globalThis.__answers = () => { shell.newer = look; done(look.call(shell)); }; });
  });
  await tap(page, button(page, 'Check'));
  await go(5000);
  expect(await itself()).toMatchObject({ says: 'Checking…', pill: 'Check', idle: true });
  await alike('the page while the app looks for a newer build');
  await page.evaluate(() => globalThis.__answers());
  await says('Up to date · ' + build.release.version);
  await go(5000);
  expect((await itself()).idle, 'it can be asked again').toBe(false);

  // ————— the switch —————
  const launch = () => page.evaluate(() => localStorage.getItem('exv2.launch'));
  expect(await launch()).toBeNull();
  await tap(page, page.getByRole('switch', { name: /^Open v2/ }));
  await go(450);
  expect(await launch(), 'the start page opens v2 from now on').toBe('1');
  await push(3000);
  await alike('the page with the switch on');
  await tap(page, page.getByRole('switch', { name: /^Open v2/ }));
  await go(450);
  expect(await launch()).toBeNull();

  // ————— the Diagnostics screen —————
  await tap(page, row('Diagnostics'));
  await page.waitForSelector('#copyReport');
  await page.click('#closePanel');

  // ————— a newer build —————
  const newer = server.build('B', build.release.seq + 1000);
  await server.serve(newer);
  await page.evaluate(() => globalThis.__exv2.newer());
  await go(450);
  const { says: line, pill } = await itself();
  expect(line, 'one that lies ready is said to').toMatch(new RegExp(`^Build ${newer.release.id.slice(0, 7)} is ready · checked`));
  expect(pill).toBe('Update');
  await alike('the page with an update');
  await tap(page, button(page, 'Update'));
  await page.waitForFunction(id => globalThis.__exv2?.release?.id === id, newer.release.id, { timeout: 30000 });
  await nothingWentWrong(page, seen);
});

test('from Settings there is a way to the classic app', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(120_000);
  const { open, row } = await bothSettings({ context, page, server, tmp });
  await open();
  await tap(page, row('Open the classic version'));
  await page.waitForSelector('nav.tabbar');
  expect(page.url()).toBe(server.classic);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('a row and the arrow stand on their tint under the mouse until it is let go, as in the classic app', async ({ context, page, server, seen, tmp }) => {
  test.setTimeout(300_000);
  const { beside, alike, open, hold, holdRow, letGo, stored } = await bothSettings({ context, page, server, tmp });
  await open();
  const before = await stored();
  await hold(beside.locator('.h-head .iconbtn'));
  await alike('the page with a finger on the arrow');
  await letGo();
  for (const name of ['Export', 'Import', 'Reset all data', 'Open the classic version', 'Open v2 when the app starts', 'Diagnostics']) {
    await holdRow(name);
    await alike(`the page with a finger on "${name}"`);
    await letGo();
  }
  expect(await stored(), 'nothing was done').toEqual(before);
  expect(page.url()).toBe(server.v2);
  await nothingWentWrong(page, seen);
});

// ————— in other windows —————
test.describe('on other devices', () => {
  const HOME = [1194, 1240];
  test.use({ viewport: { width: HOME[0], height: HOME[1] } });

  const WINDOWS = [
    [1194, 834, 20, true, 'on a tablet that lies on its side'], [834, 1194, 20, false, 'on a tablet that stands'], [1400, 944, 0, false, 'in a wide window'], [700, 900, 0, false, 'in one that is not quite wide'],
    [844, 390, 21, false, 'on a phone that lies on its side'], [360, 640, 0, true, 'on a small phone'], [320, 560, 0, false, 'on a smaller one'],
  ];
  test('on a tablet, in a window that is wide or not quite, on a phone that lies on its side and on small ones Settings and their question stand as they are to', async ({ context, page, server, seen, tmp }) => {
    test.setTimeout(300_000);
    const { beside, go, alike, same, open, resize, push, row, itself } = await bothSettings({ context, page, server, tmp }, { dark: true });
    await open();
    let dark = true;
    for (const [width, height, strip, darkNow, where] of WINDOWS) {
      if (darkNow !== dark) {
        for (const of of [page, beside]) await of.emulateMedia({ colorScheme: darkNow ? 'dark' : 'light' });
        await go(450);
        dark = darkNow;
      }
      await resize(width, height, strip);
      // In a window that has become lower the app keeps the row in sight that a mouse pressed last.
      await push(-5000, [8, 200]);
      await alike(`${where} the page`);
      await push(5000, [8, 200]);
      await same(`${where} the page ends where it does in the classic app`);
      await push(-5000, [8, 200]);
      await push(150, [8, 200]);
      await tap(page, row('Reset weight changes'));
      await go(600);
      expect((await itself()).asked.yes).toBe('Clear');
      await alike(`${where} the question`, thing => !!thing.over);
      await page.keyboard.press('Escape');
      await go(450);
      await push(-5000, [8, 200]);
    }
    await nothingWentWrong(page, seen);
  });
});

for (const { pixels, where, width, height, fine } of [
  { pixels: 3, where: 'on a phone with three pixels to a point', width: 400, height: 884, fine: true },
  { pixels: 1, where: 'on a screen with one pixel to a point', width: 400, height: 884 },
  { pixels: 1.1, where: 'on a page that is shown a tenth larger there', width: 1280, height: 1100 },
]) test.describe(where, () => {
  test.use({ deviceScaleFactor: pixels, viewport: { width, height } });
  test(`${where} Settings and their question are drawn with the same five kinds of drawing`, async ({ context, page, server, seen, tmp }) => {
    test.setTimeout(300_000);
    const { alike, same, open, go, row, theme, holdRow, letGo } = await bothSettings({ context, page, server, tmp });
    await open();
    if (fine) await alike('the page'); else await same('the page says what it is to say, and nearly where', 3);
    // Whatever a row's height comes to in pixels, its tint asks for no kind of drawing of its own.
    for (const name of ['Export', 'Import', 'Reset all data']) {
      await holdRow(name);
      if (fine) await alike(`the page with a finger on "${name}"`);
      await letGo();
    }
    await theme('Light');
    await tap(page, row('Reset all data'));
    await go(600);
    if (fine) await alike('the question', thing => !!thing.over); else await same('and so does the question', 3);
    await nothingWentWrong(page, seen);
  });
});
