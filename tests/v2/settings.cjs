// Settings of the real app beside the classic app's: what the tests of the
// page (settings.spec.cjs) and of its first card, sync (sync.spec.cjs), share.
//
// Of itself v2 says other things than the classic app does, and what the
// classic app has the browser ask, v2 asks by itself. Those parts of the
// classic app's page are written anew before the two are compared: v2's
// words, in the classic app's own elements and styles (`dress`). So the whole
// page is compared, and what is v2's own is held to what the classic app would
// have made of it.

const { expect } = require('./support.cjs');
const { tap, tab, button, said } = require('./app.cjs');
const { bothApps } = require('./beside.cjs');
const { shellThatMayAsk } = require('./github.cjs');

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
//
// Three things of the sync card are v2's as well (docs/rewrite/M5.md). In an
// empty field its hint is written in the app's own grey, and not in the one
// that a browser picks. The card stays as wide as the page, where the classic
// app's grows with the field that the browser puts into it and is cut. And
// the dot stays round, where the classic app's gives way with the names of the
// devices. One thing is a phone's again: the words of a step stand on the line
// of its number, for which they begin 1.3 points below it. The test browser
// makes 2 of that, three times down the card.
const styles = line => `
  .ghostpill, .pill.ghost { border: 0; padding: ${7 + line}px ${15 + line}px; box-shadow: inset 0 0 0 ${line}px var(--line-strong); }
  .ghostpill.accent { box-shadow: inset 0 0 0 ${line}px var(--accent); }
  .set-card.sync { grid-template-columns: minmax(0, 1fr); }
  .sync-form input::placeholder { color: var(--muted); opacity: 1; }
  .sync-stat .dot { flex: 0 0 auto; }
  .sync-steps li { align-items: flex-start; }
  .sync-steps span { margin-top: 1.3px; }
  .turn { flex: 0 0 auto; position: relative; width: 38px; height: 22px; border-radius: 11px; background: var(--check-border); }
  .turn i { position: absolute; left: 3px; top: 3px; width: 16px; height: 16px; border-radius: 8px; background: var(--card); }
  .turn.on { background: var(--accent); }
  .turn.on i { left: 19px; }
  .asked { position: fixed; inset: 0; z-index: 100; background: rgba(24, 25, 20, 0.5); display: grid; place-items: center; padding: 8px 24px; overflow-y: auto; }
  .asked > div { width: 100%; max-width: 340px; background: var(--card); border: 1px solid var(--line); border-radius: 22px; padding: 19px 17px 17px; display: grid; gap: 8px; }
  .asked h3 { font-size: 15.5px; font-weight: 600; line-height: 21px; letter-spacing: 0; }
  .asked p { font-size: 13px; line-height: 19px; color: var(--muted2); }
  .asked .two, .asked .three { display: grid; gap: 8px; margin-top: 10px; }
  .asked .two { grid-template-columns: 1fr 1fr; }
  .asked button { font-size: 15.5px; font-weight: 600; text-align: center; border-radius: 14px; padding: 14px 0; box-shadow: inset 0 0 0 ${line}px var(--line-strong); }
  .asked .does { box-shadow: none; background: var(--accent); color: #f7f8f2; }
  .asked .takes { box-shadow: none; background: var(--danger); color: #f7f2f0; }
  .asked button:active { transform: scale(0.97); }
  @media (max-height: 439px) and (min-width: 528px) {
    .asked > div:has(.three) { max-width: 480px; }
    .asked .three { grid-template-columns: 1fr 1fr 1fr; }
  }
`;
// How an answer looks by what it does: it goes on, or it takes something away. Any other has a line around it.
const LOOKS = { 'Take along': 'does', Clear: 'takes', Delete: 'takes', Disconnect: 'takes' };
const dress = ({ noSync, rows, styles, looks }) => {
  document.head.append(Object.assign(document.createElement('style'), { textContent: styles }));
  // What v2 says of itself and what it asks at the moment, as the test finds it. The page is written anew with it when it says something else, and after each drawing of the classic app's.
  globalThis.__its = { version: '', says: '', pill: 'Check', idle: false, first: false, asked: null, devices: null, join: null };
  globalThis.__dressed = () => {
    const page = document.querySelector('.settings-wrap'), its = globalThis.__its, now = JSON.stringify(its);
    if (!page || page.dataset.dressed === now) return;
    page.dataset.dressed = now;
    const [sync, , about] = page.querySelectorAll('.set-card'), element = (name, more = {}, ...inside) => { const made = Object.assign(document.createElement(name), more); made.append(...inside); return made; };
    const note = text => element('p', { className: 'sync-note', textContent: text });
    if (noSync) {
      sync.className = 'set-card sync';
      sync.replaceChildren(note(noSync));
    } else {
      // The classic app's own card. Each of the two begins the list of devices with itself. And v2 alone can be offered what the other is connected to: above how to begin, as the classic app says that while it is not connected.
      if (sync.querySelector('.sync-steps')) globalThis.__toBegin ??= sync.innerHTML;
      if (its.join) {
        page.__own ??= sync.innerHTML;
        sync.innerHTML = globalThis.__toBegin;
        sync.prepend(note(its.join.says), element('div', { className: 'sync-btns' }, element('button', { className: 'pill accent', textContent: its.join.button, disabled: its.join.idle })));
      } else {
        if (page.__own) sync.innerHTML = page.__own;
        page.__own = null;
        if (its.devices !== null) sync.querySelector('.sync-devices').textContent = its.devices;
      }
    }
    const texts = (title, help) => element('span', { className: 'set-text' }, element('b', {}, ...title), element('small', { textContent: help }));
    // While v2 looks for a newer build its line says one word, and keeps the room that it had.
    const high = its.idle && about.querySelector('.tnum') ? about.querySelector('small').getBoundingClientRect().height : 0;
    about.replaceChildren(
      element('div', { className: 'set-row static' }, texts(['Version ', element('span', { className: 'tnum', textContent: its.version })], its.says), element('button', { className: 'ghostpill' + (its.pill === 'Update' ? ' accent' : ''), textContent: its.pill, disabled: its.idle })),
      ...rows.map(({ title, help, sign, turns }) => element('button', { className: 'set-row' }, element('span', { className: 'set-ico', innerHTML: sign }), texts([title], help), ...(turns ? [element('span', { className: 'turn' + (its.first ? ' on' : '') }, element('i'))] : []))),
    );
    about.querySelector('small').style.minHeight = high + 'px';
    document.querySelector('.asked')?.remove();
    if (!its.asked) return;
    const [first, ...more] = its.asked.says, answers = its.asked.answers.map(words => element('button', { className: looks[words] ?? '', textContent: words }));
    document.body.append(element('div', { className: 'asked' }, element('div', {}, element('h3', { textContent: first }), ...more.map(text => element('p', { textContent: text })), element('div', { className: answers.length > 2 ? 'three' : 'two' }, ...answers))));
  };
};

// ————— the classic app's page, read —————
const settingsPage = () => {
  globalThis.__dressed();
  const { told, things, words, boxOf, wordsOf, linesOf, write, tell, field, one, all, withTheBar } = globalThis.__reader();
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
      Object.assign(things.at(-1), { corners: true, round: 14, lines: linesOf(answer), pressed: answer.matches(':active') });
      write('the word on ' + answer.textContent, answer, { beside: [things.at(-1).name] });
    }
    for (const thing of things) thing.over = true;
    return { told, things };
  }

  // The sync card, one thing of it after the other.
  const written = element => [...element.childNodes].find(node => node.nodeType === Node.TEXT_NODE && words(node.data));
  const pill = element => {
    const says = words(element.textContent), icon = element.querySelector('svg');
    tell(element, 'button', 'middle');
    const own = things.at(-1).name;
    Object.assign(things.at(-1), { corners: true, round: 999, lines: linesOf(element) });
    if (icon) sign(`the sign on "${says}"`, icon, [own]);
    if (says === 'Sync now') things.at(-1).bowed = true;
    write(`the word on "${says}"`, written(element), { beside: [icon ? `the sign on "${says}"` : own] });
  };
  const text = element => tell(element, 'text', 'left', { roomy: true, parts: true });
  const ofSync = {
    '.sync-stat': element => {
      const [dot, when, names] = element.children;
      sign('the dot', dot);
      tell(when, 'text', 'left');
      things.at(-1).beside = ['the dot'];
      // They stand at the right edge, and are cut where there is no room for them.
      told.push({ role: 'text', says: words(names.textContent), held: 'right', box: boxOf(names) });
      write('the devices', names);
    },
    '.sync-note, .sync-fine': element => {
      const gist = element.querySelector('code');
      if (gist) field('the field of the gist', gist, { filled: true });
      text(element);
      // The field, which is higher than the words are, is no part of where they stand.
      if (gist) told.at(-1).box = boxOf(element);
    },
    '.sync-btns': element => [...element.children].forEach(pill),
    '.sync-steps': element => {
      for (const { children: [number, step] } of element.children) {
        tell(number, 'text', 'left');
        text(step);
      }
    },
    // The browser tells a screen reader of the field and of the code by itself, in v2 as here.
    '.sync-form': element => {
      const [input, button] = element.children, [left, top, width, height] = boxOf(input), out = input.matches(':focus') ? 1 : 0;
      field('the field for a token', input, { box: [left - out, top - out, width + 2 * out, height + 2 * out], round: 10 + out, ...(out ? { lines: [2, 2, 2, 2] } : {}) });
      things.push({ name: 'what stands in the field', box: [left + 13, top + 10, width - 26, height - 20] });
      pill(button);
    },
    '.sync-code': element => ofSyncCard(element),
    '.code-out': element => {
      field('the field of the code', element);
      things.push({ name: 'the code', box: wordsOf(element), close: true });
    },
  };
  const ofSyncCard = card => { for (const part of card.children) Object.entries(ofSync).find(([selector]) => part.matches(selector))[1](part); };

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
        const within = { says: holds.getAttribute('aria-label'), box: boxOf(holds) };
        if (on) field('the chosen theme', theme, { shadow: true, within });
        write('the word ' + says, theme, { beside: on ? ['the chosen theme'] : [], within });
      }
      continue;
    }
    field(`the card of ${name}`, holds);
    if (holds.matches('.sync')) ofSyncCard(holds);
    for (const row of holds.querySelectorAll('.set-row')) {
      const [title, help] = row.querySelector('.set-text').children, of = words(title.textContent), value = row.querySelector('.set-val'), icon = row.querySelector('.set-ico'), turn = row.querySelector('.turn'), pill = row.querySelector('.ghostpill');
      things.push({ name: 'the row of ' + of, box: boxOf(row), corners: true, soft: true, layers: true });
      if (pill) {
        tell(title, 'text', 'left');
        tell(help, 'text', 'left', { roomy: true, parts: true });
        // Its line can have more room than its words need (`dress`).
        told.at(-1).box = boxOf(help);
        tell(pill, 'button', 'middle');
        Object.assign(things.at(-1), { corners: true, round: 999, lines: linesOf(pill) });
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

//   sync   whether the page may ask GitHub, as the one that is served may. Where it may not, the app says that it does not sync
async function bothSettings(fixtures, { sync = true, ...look } = {}) {
  const both = await bothApps(fixtures, { store: [holdsData, NOW], read: settingsPage, now: NOW, long: true, shell: sync ? null : shellThatMayAsk(fixtures.tmp), ...look }), { page } = fixtures, { beside, go, onBoth, show, told } = both;
  await beside.evaluate(dress, { noSync: sync ? null : NO_SYNC, rows: ROWS, styles: styles(Math.floor(1.5 * both.scale) / both.scale), looks: LOOKS });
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
    // Of sync: the names of the devices, behind when it was, and what is offered while the classic app syncs and v2 does not.
    const devices = all.findIndex(thing => thing.says.startsWith('Synced ')), join = all.findIndex(thing => thing.says.startsWith('The classic app on this device syncs already'));
    const its = asked
      ? { asked: { says: all.filter(thing => thing.role === 'heading' || thing.role === 'text').map(thing => thing.says), answers: all.filter(thing => thing.role === 'button').map(thing => thing.says) } }
      : { asked: null, devices: devices < 0 ? null : all[devices + 1].says, join: join < 0 ? null : { says: all[join].says, button: all[join + 1].says, idle: await button(page, all[join + 1].says).first().isDisabled() }, ...(at < 0 ? {} : { version: all[at].says.slice(8), says: all[at + 1].says, pill, idle: await button(page, pill).isDisabled() }), ...(first ? { first: first.chosen === 'true' } : {}) };
    await beside.evaluate(its => { Object.assign(globalThis.__its, its); globalThis.__dressed(); }, its);
    return its;
  };
  const same = async (what, loose = 1) => { await itself(); await both.same(what, loose > 1 ? 1.6 * DOWN : DOWN, loose); };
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
  const classicSays = words => expect(async () => { await go(100); expect(await beside.locator('#toast.show').evaluate(toast => toast.firstChild.data)).toBe(words); }, words).toPass({ timeout: 15000 });
  const message = async words => {
    await classicSays(words);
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
  return { ...both, row, itself, same, alike, open, theme, says, classicSays, message, holdRow, stored, storedAlike, classicAsks };
}

module.exports = { bothSettings, KEYS, NOW };
