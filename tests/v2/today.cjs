// The Exercises screen of the real app beside the classic app's, with what v2
// has above the tiles: what is to be trained today (today.spec.cjs). And the
// page that the player ends a list with, where v2 says what was done.
//
// The classic app has nothing like either. So the card and its chip are
// written into the classic app's page, in its own colours and letters
// (`dress`), and after that the two pages have to be alike: the card says and
// shows what the test says it should, and every tile stands as far below it
// as it does there.

const fs = require('node:fs');
const path = require('node:path');
const { REPO } = require('./support.cjs');
const { bothApps } = require('./beside.cjs');

const DAY = 24 * 3600 * 1000;
// A Friday, at ten in the morning where the tests are (America/Sao_Paulo).
const NOW = Date.UTC(2026, 9, 16, 13);

// The flexed arm, which a device draws in colours of its own and the app as a sign, as large as a letter and in the colour of the text.
const ARM = [...fs.readFileSync(path.join(REPO, 'app', 'src', 'wasmJsMain', 'kotlin', 'exercises', 'app', 'Icons.kt'), 'utf8').match(/val flexedArm = Icon\(([^)]*)\)/)[1].matchAll(/"([^"]*)"/g)].map(([, part]) => part).join('');

// ————— what is v2's own —————
// The sun stays where it is while the words beside it are pushed, and a word
// that ends under it fades. In the classic app it goes along with them. And a
// line of 1.5 is laid out and drawn by a phone as so many whole pixels (`line`),
// where the test browser makes one of a point of it: here it is the phone's.
const styles = line => `
  .qlog i { border: 0; box-shadow: inset 0 0 0 ${line}px var(--check-border); }
  .qlog.logged i { box-shadow: none; }
  .td { grid-column: 1 / -1; background: var(--card); border: 1px solid var(--line); border-radius: 14px; }
  .td-part { padding-bottom: 13px; user-select: none; }
  .td-part + .td-part { border-top: 1px solid var(--line); }
  .td-top { display: flex; align-items: center; }
  .td-words { flex: 1; min-width: 0; padding: 12px 0 10px 14px; }
  .td-label { font-size: 10.5px; line-height: 15px; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; color: var(--muted); }
  .td-label.lit { color: var(--accent-dark); }
  .td-line { display: flex; flex-wrap: wrap; align-items: baseline; column-gap: 8px; margin-top: 2px; }
  .td-name { font-size: 16px; font-weight: 650; letter-spacing: -0.01em; line-height: 21px; }
  .td-status, .td-about { font-size: 12px; line-height: 17px; color: var(--muted2); font-variant-numeric: tabular-nums; }
  .td-status.done { color: var(--accent-dark); }
  .td-about { margin-top: 1px; }
  .td-go { flex: 0 0 auto; padding: 12px 14px 10px 10px; }
  .td-go span { display: block; font-size: 13px; line-height: 19px; font-weight: 650; padding: 8px 17px; border-radius: 99px; background: var(--accent); color: #f7f8f2; }
  .td-go.soft span { background: var(--accent-soft); color: var(--accent-dark); }
  .td .qlog { position: static; flex: 0 0 auto; width: 26px; height: 26px; padding: 0; margin: 2px 14px 0 10px; }
  .td-bar { height: 3px; margin: 0 14px; border-radius: 2px; background: var(--track); overflow: hidden; }
  .td-bar i { display: block; height: 100%; background: var(--accent); border-radius: 2px; }
  .td-up { margin: 12px 14px 0; }
  .td-up p { display: flex; justify-content: space-between; gap: 12px; font-size: 13px; line-height: 21px; }
  .td-up p:nth-child(2) { margin-top: 3px; }
  .td-up b { font-weight: 600; color: var(--accent-dark); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .p-done-screen p svg { width: 1em; height: 1em; vertical-align: -0.136em; }
  .td-sum { font-size: 13px; line-height: 19px; margin-top: 1px; color: var(--muted2); font-variant-numeric: tabular-nums; }
  .p-done-screen > .td-up { width: 100%; margin: 17px 0 0; padding: 12px 14px; background: var(--card); border: 1px solid var(--line); border-radius: 14px; text-align: left; }
  .p-done-screen .td-up p { margin-top: 0; color: inherit; }
  .p-done-screen .td-up p:nth-child(2) { margin-top: 3px; }
  .td-part.opens:active:not(:has(.td-go:active)) { transform: scale(0.985); }
  .td-go:active span { transform: scale(0.97); }
  .topbar > .chips:not(.sub) { height: 50px; margin-right: calc(var(--edge) + 34px); padding-right: 0; }
  .topbar > .themebtn { position: absolute; top: 6px; right: var(--edge); }
  .topbar > .fades { position: absolute; top: 0; height: 50px; width: 20px; right: calc(var(--edge) + 34px); background: linear-gradient(to right, transparent, var(--bg)); }
  @media (max-width: 767.9px) { .topbar > .chips.more:not(.sub) { gap: 14px; } }
  @media (min-width: 768px) {
    .td { display: flex; }
    .td-part { flex: 1 1 0; }
    .td-part + .td-part { border-top: 0; border-left: 1px solid var(--line); }
  }
`;
const dress = ([styles, arm]) => {
  document.head.append(Object.assign(document.createElement('style'), { textContent: styles }));
  const made = (name, className, ...inside) => {
    const element = document.createElement(name);
    element.className = className;
    element.append(...inside.filter(Boolean));
    return element;
  };
  // A line goes over to the next one behind one of its dots.
  const atItsDots = text => text.split(' · ').map(part => part.replaceAll(' ', '\u00a0')).join('\u00a0· ');
  const bar = filled => {
    const all = made('div', 'td-bar', made('i', ''));
    all.firstChild.style.width = filled * 100 + '%';
    return all;
  };
  const button = (words, className = '') => made('button', className, made('span', '', words));
  // The mark that a tile has once its exercise is logged.
  const tick = () => {
    const mark = made('span', 'qlog logged', made('i', ''));
    mark.firstChild.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l5 5L19 7"/></svg>';
    return mark;
  };
  const part = ({ label, title, status, done, about, filled, action, up = [] }, { first, opens }) => made('div', 'td-part' + (opens ? ' opens' : ''),
    made('div', 'td-top',
      made('div', 'td-words',
        made('div', 'td-label' + (first ? ' lit' : ''), label),
        made('div', 'td-line', made('span', 'td-name', title), made('span', 'td-status' + (done ? ' done' : ''), status)),
        made('div', 'td-about', atItsDots(about))),
      action ? button(action, 'td-go' + (first ? '' : ' soft')) : tick()),
    bar(filled), wentUp(up));
  const wentUp = up => (up.length ? made('div', 'td-up', made('div', 'td-label', 'Went up'), ...up.map(([name, change]) => made('p', '', made('span', '', name), made('b', '', change)))) : null);
  // What the card says at the moment, as the test finds it right, and in `view` the séries whose exercises the view of its own has, while that one shows.
  // The card stands there and under "All". Everything is written anew when what it says changes, and after each drawing of the classic app's.
  // In `last` is what the player's page after a list says besides what the classic app has there: what was done of it, and what went up.
  globalThis.__its = { plan: null, corpo: null, view: null, last: null };
  globalThis.__dressed = () => {
    const last = document.querySelector('.p-done-screen'), { last: sums } = globalThis.__its;
    if (last && sums && !last.querySelector('.td-sum')) {
      const line = last.querySelector('p');
      line.innerHTML = line.textContent.replace('💪', `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${arm}"/></svg>`);
      last.lastElementChild.before(...[made('div', 'td-sum', atItsDots(sums.line)), wentUp(sums.up)].filter(Boolean));
    }
    const topbar = document.querySelector('.topbar'), grid = document.querySelector('.grid'), its = globalThis.__its, now = JSON.stringify(its);
    if (!topbar || !grid) return;
    const chips = topbar.querySelector('.chips:not(.sub)');
    const sun = chips.querySelector('.themebtn');
    if (sun) topbar.append(sun, made('i', 'fades'));
    if (grid.dataset.dressed !== now || !grid.querySelector('.td, .none')) {
      grid.dataset.dressed = now;
      for (const old of [...grid.querySelectorAll('.td, .none'), ...chips.querySelectorAll('.today')]) old.remove();
      const parts = [its.plan && part({ label: 'Today', ...its.plan }, { first: true, opens: !its.view }), its.corpo && part({ label: 'Routine', ...its.corpo }, { first: false, opens: true })].filter(Boolean);
      const shows = parts.length > 0 && (its.view || chips.querySelector('.chip[data-cat="all"]').classList.contains('on'));
      const card = shows ? made('section', 'td', ...parts) : made('i', 'none');
      card.hidden = !shows;
      if (its.plan) chips.prepend(made('button', 'chip today' + (its.view ? ' on' : ''), 'Today'));
      chips.classList.toggle('more', !!its.plan);
      // The view of its own is the classic app's of all gym exercises, without those of the other séries.
      if (its.view) {
        topbar.querySelector('.chips.sub')?.remove();
        for (const chip of chips.querySelectorAll('.chip:not(.today)')) chip.classList.remove('on');
        let mine = false;
        for (const cell of [...grid.children]) {
          const head = cell.classList.contains('group-head');
          if (head) mine = its.view.includes(cell.textContent.replace('Série ', '').toLowerCase());
          if (!mine || (head && its.view.length < 2)) cell.remove();
        }
      }
      grid.prepend(card);
    }
    topbar.querySelector('.fades').hidden = chips.scrollWidth - chips.clientWidth - chips.scrollLeft < 1;
  };
  for (const id of ['view', 'player']) new MutationObserver(globalThis.__dressed).observe(document.getElementById(id), { childList: true, subtree: true });
  globalThis.__dressed();
};

// ————— the classic app's page, read —————
const exercisesPage = () => {
  globalThis.__dressed();
  const { told, things, words, boxOf, write, tell, field, figure, one, all, withTheBar } = globalThis.__reader();
  const inWords = elements => elements.map(element => words(element.textContent)).filter(Boolean);

  // The player's page after a list, which lies over all of that. In a wide window it is a card in the middle, and the screen under it is dimmed.
  const player = document.getElementById('player'), last = player.querySelector('.p-done-screen');
  if (!player.hidden) {
    const card = player.querySelector('.p-card'), cross = player.querySelector('.iconbtn'), up = last.querySelector('.td-up'), back = last.querySelector('.donebtn');
    if (parseFloat(getComputedStyle(card).borderTopWidth)) field('the player\'s card', card);
    told.push({ role: 'button', says: cross.getAttribute('aria-label'), held: 'left', whole: true, box: boxOf(cross) });
    things.push({ name: 'the cross', box: boxOf(cross.firstElementChild), sign: true });
    tell(last.querySelector('h2'), 'heading', 'middle');
    tell(last.querySelector('p'), 'text', 'middle', { says: words(last.querySelector('p').textContent) + ' 💪' });
    if (last.querySelector('.td-sum')) tell(last.querySelector('.td-sum'), 'text', 'middle', { roomy: true });
    if (up) {
      field('the card of what went up', up);
      tell(up.firstElementChild, 'text', 'left');
      for (const row of up.querySelectorAll('p')) {
        told.push({ role: 'text', says: inWords([...row.children]).join(' '), held: 'left', whole: true, box: boxOf(row) });
        for (const part of row.children) write(`"${words(part.textContent)}"`, part);
      }
    }
    told.push({ role: 'button', says: words(back.textContent), held: 'middle', whole: true, box: boxOf(back) });
    field('the field of the way back', back);
    write('the word on the way back', back, { beside: ['the field of the way back'] });
    // Where the page is in the middle of the window a half of a point goes to the letters of one line or of another.
    for (const thing of [...told, ...things]) if (thing.corners || thing.role) thing.exact = true;
    return { told, things };
  }

  // The two bars. A word is told with all the room that takes the tap for it, so only what it says is compared here. Where it stands is seen in the picture.
  // One that goes in under the fade at the end of the bar is not measured.
  const chips = (bar, fades) => {
    const fadesFrom = fades && !fades.hidden ? boxOf(fades)[0] : Infinity;
    for (const [after, chip] of bar.querySelectorAll('.chip').entries()) {
      const says = words(chip.textContent), on = chip.classList.contains('on'), box = boxOf(chip);
      told.push({ role: 'tab', says, chosen: String(on), box, alone: true });
      write(`"${says}" in the bar`, chip.firstChild, { over: true, after, ...(box[0] + box[2] > fadesFrom ? { soft: true } : {}) });
      if (!on) continue;
      // From where the first letter begins to where the last one ends.
      const line = getComputedStyle(chip, '::after'), [from, to] = [parseFloat(line.left), parseFloat(line.right)];
      field(`the line under "${says}"`, chip, { box: [box[0] + from, box[1] + box[3] - 2, box[2] - from - to, 2], lines: null, over: true, after });
    }
  };
  chips(one('.topbar > .chips:not(.sub)'), one('.fades'));
  const sun = one('.themebtn svg');
  told.push({ role: 'button', says: 'Toggle theme', box: boxOf(sun), alone: true });
  things.push({ name: 'the sun', box: boxOf(sun), sign: true, over: true });
  if (one('.chips.sub')) chips(one('.chips.sub'));

  const card = one('.td'), before = [told.length, things.length];
  if (card) {
    // With two in it a line goes across its middle, from one edge to the other.
    const [, second] = card.querySelectorAll('.td-part');
    field('the card', card, second ? { along: 0.3 } : {});
    if (second) {
      // It ends in the line around the card, which has its colour.
      const [left, top, width, height] = boxOf(second);
      field('the line between the two', second, { box: getComputedStyle(second).borderLeftStyle === 'solid' ? [left, top - 1, 1, height + 2] : [left - 1, top, width + 2, 1], lines: null, square: true });
    }
    for (const part of card.querySelectorAll('.td-part')) {
      const of = selector => part.querySelector(selector), title = words(of('.td-name').textContent), go = of('.td-go'), up = [...part.querySelectorAll('.td-up p')];
      const texts = [of('.td-label'), of('.td-name'), of('.td-status'), of('.td-about')], opens = part.classList.contains('opens');
      const wentUp = up.map(row => ({ row, says: inWords([...row.children]).join(' ') }));
      // A part that leads somewhere is one button with all of its words, and its own button is one inside it.
      if (opens) {
        // The line in front of it is the page's border of it.
        const [left, top, width, height] = boxOf(part), { borderLeftWidth, borderTopWidth } = getComputedStyle(part), [x, y] = [borderLeftWidth, borderTopWidth].map(parseFloat);
        told.push({ role: 'button', says: [...inWords(texts), ...(up.length ? ['Went up'] : []), ...wentUp.map(({ says }) => says)].join(' '), held: 'left', whole: true, box: [left + x, top + y, width - x, height - y], alone: true });
      }
      for (const text of texts) opens ? write(`"${words(text.textContent)}"`, text) : tell(text, 'text', 'left', { roomy: text === of('.td-about') });
      if (go) {
        const word = words(go.textContent), says = `${word} ${title}`;
        told.push({ role: 'button', says, written: word, held: 'right', whole: true, inside: true, box: boxOf(go) });
        // Under a finger it is a little smaller, or the whole part is that it lies in.
        field(`the field of "${says}"`, go.firstChild, { pressed: go.matches(':active') || part.matches('.opens:active') });
        write(`the word on "${says}"`, go.firstChild, { beside: [things.at(-1).name] });
      } else {
        const tick = of('.qlog i');
        field('the tick of ' + title, tick);
        things.push({ name: 'the sign on the tick of ' + title, box: boxOf(tick.firstElementChild), sign: true, beside: ['the tick of ' + title] });
      }
      field('the bar of ' + title, of('.td-bar'), { bar: true });
      if (!up.length) continue;
      const head = of('.td-up .td-label');
      opens ? write('"Went up"', head) : tell(head, 'text', 'left');
      for (const { row, says } of wentUp) {
        const [name, change] = row.children;
        if (!opens) told.push({ role: 'text', says, held: 'left', whole: true, box: boxOf(row) });
        write(`"${words(name.textContent)}", which went up`, name);
        write(`"${words(change.textContent)}"`, change);
      }
    }
  }

  for (const own of [...told.slice(before[0]), ...things.slice(before[1])]) own.exact = true;

  for (const cell of one('.grid').children) {
    if (cell.classList.contains('group-head')) {
      told.push({ role: 'heading', says: words(cell.textContent), held: 'left', whole: true, box: boxOf(cell) });
      write(`"${words(cell.textContent)}"`, cell);
    }
    if (!cell.classList.contains('gcard')) continue;
    const of = selector => cell.querySelector(selector), name = words(of('.g-name').textContent), tick = of('.qlog'), lines = [...of('.g-meta').children];
    // Beside one whose name goes over two lines the classic app's tile is as high as that one, with nothing at its foot. The app's ends with its last line.
    const [left, top, width] = boxOf(cell), box = [left, top, width, of('.g-meta').getBoundingClientRect().bottom - top];
    const itself = { role: 'button', says: [name, ...inWords(lines)].join(' '), held: 'left', whole: true, box };
    told.push(itself, { role: 'button', says: (tick.classList.contains('logged') ? 'Undo today’s set of ' : 'Quick-log ') + name, held: 'right', whole: true, inside: true, box: boxOf(tick) });
    if (box[1] > innerHeight || box[1] + box[3] < 0) continue;
    const inIt = { within: itself };
    figure('the figure of ' + name, of('img'), 'small', { rounded: true, ...inIt });
    // On the smallest phone it lies on the figure, whose colours are in it then: there it is compared and not measured.
    things.push({ name: 'the tick on ' + name, box: boxOf(tick.firstElementChild), sign: true, beside: ['the figure of ' + name], ...(innerWidth < 340 ? { soft: true } : {}), ...inIt });
    write(`"${name}"`, of('.g-name'), inIt);
    for (const line of lines) write(`"${words(line.textContent)}" under ${name}`, line, inIt);
  }
  // The bars stand still, and what is pushed goes under them.
  const [left, top, width, height] = boxOf(one('.topbar'));
  things.push({ name: 'the bars', box: [left, top, width, height], over: true, soft: true });
  return withTheBar({ shade: 26 });
};

// ————— what is stored —————
// The exercises of each série of the gym programme, and the holds of each of the routine's, in the catalog's order.
const catalog = () => import(path.join(REPO, 'js', 'data.js')).then(({ EXERCISES, ROUTINE, seriesSlots }) => ({
  ofSeries: series => EXERCISES.filter(ex => ex.cat === 'gym' && ex.group === series),
  holdsOf: id => seriesSlots(ROUTINE.series.find(series => series.id === id)).map(slot => slot.ex),
}));
// The log of someone who trained these séries on these days: { 3: 'ab', 2: 'cd' } for A and B three days ago, C and D the day before yesterday. A set of each exercise is enough.
async function trained(days, holds = {}) {
  const { ofSeries, holdsOf } = await catalog(), dayOf = back => new Date(NOW - back * DAY - 3 * 3600 * 1000).toISOString().slice(0, 10), log = [];
  for (const [back, series] of Object.entries(days)) {
    [...series].flatMap(ofSeries).forEach((ex, at) => log.push({ t: NOW - back * DAY - 3 * 3600 * 1000 + at * 60000, d: dayOf(back), ex: ex.id, mode: 'reps', v: 30, w: ex.weight || 0 }));
  }
  for (const [back, id] of Object.entries(holds)) holdsOf(id).forEach((ex, at) => log.push({ t: NOW - back * DAY - 5 * 3600 * 1000 + at * 60000, d: dayOf(back), ex, mode: 'time', v: 60, routine: true }));
  return log.sort((a, b) => a.t - b.t);
}
// All of série E but its last exercise, done from five past eight this morning on, three sets of ten each. Two weights went up on the way, and one went down.
async function allButOne() {
  const { ofSeries } = await catalog(), done = ofSeries('e').slice(0, -1), at = i => NOW - 115 * 60000 + i * 6 * 60000, change = (ex, from, to, i) => ({ t: at(i), d: '2026-10-16', ex, from, to });
  return {
    log: done.flatMap(ex => [0, 1, 2].map(() => ex)).map((ex, i) => ({ t: at(i), d: '2026-10-16', ex: ex.id, mode: 'reps', v: 10, w: ex.weight })),
    wlog: [change('smith-bench-press', 27.5, 30, 1), change('crossover-single', 6, 5, 9), change('french-press-cable', 35, 40, 12)],
  };
}
// Three sets of thirty with 20 kg come to that at ten o'clock.
const LAST = { line: '18 sets · 240 reps · 5,490 kg · 1h 55', up: [['Smith Machine Bench Press', '27.5 → 30 kg'], ['Cable French Press', '35 → 40 kg']] };
const holds = stored => {
  if (location.protocol === 'about:' || localStorage.getItem('exercises.log')) return;
  for (const [key, value] of Object.entries(stored)) localStorage.setItem('exercises.' + key, JSON.stringify(value));
};
// Writes the card into a page of the classic app. What it gives back tells that page what the card is to say from here on.
async function dressed(beside, scale = 1) {
  await beside.evaluate(dress, [styles(Math.floor(1.5 * scale) / scale), ARM]);
  return its => beside.evaluate(its => { Object.assign(globalThis.__its, its); globalThis.__dressed(); }, its);
}
// Both apps, with what the classic app holds, on their Exercises screens, with `says` for what the card is to say.
async function bothExercises(fixtures, stored, look = {}) {
  const both = await bothApps(fixtures, { store: [holds, stored], read: exercisesPage, now: NOW, long: true, ...look });
  const says = await dressed(both.beside, both.scale);
  // It writes in another font since it was drawn. It measures the word that is chosen for the line under it whenever it draws, and puts its bar in its place once a second.
  await both.beside.locator('.chip[data-cat="all"]').click();
  await both.go(1100);
  return { ...both, says };
}

// What the card says to someone who has logged nothing yet.
const FIRST = { title: 'Série A', status: '7 exercises', about: 'chest & triceps', filled: 0, action: 'Start' };

module.exports = { NOW, DAY, FIRST, LAST, catalog, trained, allButOne, dressed, bothExercises };
