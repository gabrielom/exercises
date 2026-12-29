// Runs the classic app's own JavaScript in Node, under a fake browser.
//
// The classic app is the specification for stored data, so the differential
// tests need its real code to run: js/store.js, js/sync.js, js/routine.js and
// js/app.js, exactly as they are served. This file loads those files from their
// text and gives them the page they expect, with everything a test must
// control replaced:
//
//   time            a clock that only moves when the test says so
//   timers          setTimeout and setInterval that fire as that clock advances
//   localStorage    a map, with an optional quota
//   the page        elements that accept anything and remember what was assigned,
//                   a scroll position that only the app and the test move, and for
//                   the player what the app changed on its page without drawing it again
//   the viewer      the one part that is laid out: the figure's size in the window and
//                   where its box stands under the transform the app gave it
//   History's rows  which of them lies aside, and how far, after what a finger did to it
//   sound, haptics  recorded instead of played
//   the gist        one text in memory instead of GitHub, or, where a case is on sync
//                   itself, every request held until the test answers it
//   the language    English, whatever this machine speaks
//
// Nothing in the classic files is edited. Two things are done to their text so
// that they can run as functions: an `import` line becomes a constant that
// asks this loader for the other file, and `export` is dropped. Line numbers
// stay the same, so an error still points at the right line of the real file.
//
// The files run inside a separate global (node:vm), so a name they use and
// this file forgot to provide is an error, never Node's real timer or network.

import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const ROOT = new URL('../../', import.meta.url);
const FILE_ORDER = ['data', 'store', 'sync', 'routine', 'app'];
/** How long the viewer waits to know that a tap was a single one, in ms. */
const VIEWER_WAIT = 300;

/** What the browser says of a request that no answer came to, and of an answer that is not what the app reads it for. Each browser has words of its own for them. */
export const NO_ANSWER = "(the browser's own words: no answer)";
export const NOT_READ = "(the browser's own words: it cannot read the answer)";

/** In place of an answer to the app's question: OK with nothing typed. */
export const AS_IT_STANDS = Symbol('the text the question started from');

// Names inside each file that the tests look at or call, although the file
// does not export them. They are read through getters, so `let` variables
// show their current value. tests/classic-harness.test.cjs reads the same
// names from the app in a real browser.
export const INSIDE = {
  data: [],
  store: ['guessDeviceName'],
  sync: ['mergeLogs', 'mergeWeights', 'mergePrefs', 'mergeDevices'],
  routine: ['st', 'active', 'progress', 'doneMap', 'endAt', 'wakeLock', 'container', 'SERIES', 'fmtLong', 'fmtLeft', 'agoShort'],
  app: [
    'player', 'state', 'modeFor', 'doneToday', 'setsFor', 'hasWeight', 'weightFor', 'setWeight',
    'timeFor', 'setTime', 'quickLog', 'openPlayer', 'closePlayer', 'deleteTarget',
    // The Exercises screen: what it shows and what it remembers.
    'filteredList', 'gridCells', 'subchipsInner', 'groupMem', 'scrollMem', 'curScrollKey', 'restoringScroll', 'setTheme',
    // The image viewer: what it keeps between two events.
    'vw',
    // The History screen: how it reads a stored day, how it writes one, and how the whole is drawn.
    'dateOf', 'monthIdx', 'monthName', 'agoDay', 'dayLabel', 'deltaChip', 'renderHistory',
    // The sheet of an exercise: which one it is about.
    'sheetFor',
    // The rows that are swiped aside: whether the next click is taken for the one that ends a pull.
    'swipeJustDragged',
  ],
};

// What each file gets as its own, so that the loader knows which file set a
// timer or asked to hear about an event.
const OWN = ['document', 'addEventListener', 'removeEventListener', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'];

function asFunction(name, source, earlier) {
  const exported = [];
  let text = source;
  text = text.replace(/^import \* as (\w+) from '\.\/(\w+)\.js';[ \t]*$/gm,
    (line, ns, from) => `const ${ns} = __import('${from}');`);
  text = text.replace(/^import \{ ([^}]+) \} from '\.\/(\w+)\.js';[ \t]*$/gm, (line, names, from) => {
    const list = names.split(',').map(s => s.trim());
    if (earlier.includes(from)) return `const { ${list.join(', ')} } = __import('${from}');`;
    // The two files import each other, and this one runs first. Each name
    // forwards to the other file at the moment it is called.
    return list.map(n => `const ${n} = (...a) => __import('${from}').${n}(...a);`).join(' ');
  });
  text = text.replace(/^export (async function|function|const) (\w+)/gm, (line, kind, id) => {
    exported.push(id);
    return `${kind} ${id}`;
  });
  // Statements in these files start in the first column, so an `import` or
  // `export` left there is one the lines above did not recognise.
  const left = text.match(/^(import|export)\b.*$/m);
  if (left) throw new Error(`js/${name}.js has a line this loader does not understand: ${left[0]}`);
  const getters = list => list.map(id => `get ${id}() { return ${id}; }`).join(', ');
  return `(function (__import, ${OWN.join(', ')}) { 'use strict'; ${text}\n` +
    `return { exports: { ${getters(exported)} }, inside: { ${getters(INSIDE[name])} } };\n})`;
}

// ————— the page —————

/**
 * True if the HTML that was assigned to an element holds nothing the selector
 * could find: a class or an id that the selector asks for is not in the text.
 * Anything less certain counts as possibly there.
 */
function surelyAbsent(html, selector) {
  if (typeof html !== 'string') return false;                 // nothing is known about what is inside
  const asked = String(selector).replace(/:not\([^)]*\)/g, '').replace(/\[[^\]]*\]/g, '');
  if (asked.includes(',')) return false;
  for (const [, name] of asked.matchAll(/#([\w-]+)/g)) if (!html.includes(`id="${name}"`)) return true;
  // Classes that are asked for in one breath (".swipe.open") have to stand on one element.
  for (const [together] of asked.matchAll(/(?:\.[\w-]+)+/g)) {
    const each = together.slice(1).split('.').map(name => `(?=[^"]*(?<![\\w-])${name}(?![\\w-]))`).join('');
    if (!new RegExp(`class="${each}`).test(html)) return true;
  }
  return false;
}

/**
 * An element that accepts anything. Reading a property gives another such
 * element, calling it gives one too, and an assigned property reads back as
 * assigned. That is enough for code that builds its screen as HTML text and
 * assigns it, which is how the classic app draws.
 *
 * One thing it does know: after HTML was assigned to it, querySelector finds
 * nothing for a class or id that the HTML does not have. The classic app
 * decides by that whether a screen is already drawn and can be updated in
 * place, or has to be drawn afresh.
 *
 * And it tells the page what is assigned to it and what it is called with
 * (`Page.wrote`), which is how the changes that the app makes to a screen
 * without drawing it again are kept.
 */
function element(page, label) {
  const props = new Map();
  const el = new Proxy(function () {}, {
    get(_, key) {
      if (props.has(key)) return props.get(key);
      if (key === 'querySelector') {
        return selector => (surelyAbsent(props.get('innerHTML'), selector) ? null : element(page, `${label} ${selector}`));
      }
      if (key === 'then' || key === 'toJSON') return undefined;       // not a promise, nothing to serialise
      if (key === Symbol.toPrimitive) return hint => (hint === 'number' ? 0 : '');
      if (key === Symbol.iterator) return function* () {};
      if (typeof key === 'symbol') return undefined;
      if (key === 'length') return 0;
      if (key === 'addEventListener') return (type, fn, options) => page.listen(el, type, fn, options);
      if (key === 'removeEventListener') return () => {};
      const child = element(page, `${label}.${key}`);
      props.set(key, child);
      return child;
    },
    set(_, key, value) {
      props.set(key, value);
      page.wrote(label, key, value);
      // The toast's Undo button is made on the spot. Its action is kept so that a test can press it.
      if (key === 'onclick' && label === '<button>') page.lastUndo = value;
      // The classic app says something by writing it into the toast. Every such message is kept,
      // also one that the next takes the place of at once.
      if (key === 'textContent' && label === '#toast') page.said.push(String(value));
      return true;
    },
    has: () => true,
    deleteProperty(_, key) {
      props.delete(key);
      return true;
    },
    apply: (_, self, args) => {
      page.wrote(label, '()', args);
      return element(page, `${label}()`);
    },
    construct: () => element(page, `new ${label}`),
  });
  page.labels.set(el, label);
  return el;
}

// ————— the viewer —————

/**
 * A part of the page that is known here in full. Reading, calling or setting
 * anything else of it is an error, so that a change to the classic app which
 * asks more of its page cannot go by unnoticed.
 */
function strict(label, known) {
  return new Proxy(known, {
    get(target, key) {
      if (key in target) return target[key];
      if (typeof key === 'symbol' || key === 'then' || key === 'toJSON') return undefined;
      throw new Error(`${label} is asked for "${String(key)}", which the stand-in page does not know`);
    },
    set(target, key, value) {
      const own = Object.getOwnPropertyDescriptor(target, key);
      if (!own || !own.set) throw new Error(`${label} is given "${String(key)}", which the stand-in page does not know`);
      target[key] = value;
      return true;
    },
  });
}

/** How large a figure is by itself, as its file says: [width, height]. A WebP file says it in one of three ways. */
const figureSizes = new Map();
export function figureSize(src) {
  if (!figureSizes.has(src)) {
    if (!/^img\/gen\/[\w-]+\.webp$/.test(src)) throw new Error(`"${src}" is not the address of a figure`);
    const file = readFileSync(new URL(src, ROOT));
    const kind = file.toString('latin1', 12, 16);
    if (file.toString('latin1', 0, 4) !== 'RIFF' || file.toString('latin1', 8, 12) !== 'WEBP') throw new Error(`${src} is not a WebP file`);
    let size;
    if (kind === 'VP8X') size = [1 + file.readUIntLE(24, 3), 1 + file.readUIntLE(27, 3)];
    else if (kind === 'VP8 ') size = [file.readUInt16LE(26) & 0x3fff, file.readUInt16LE(28) & 0x3fff];
    else if (kind === 'VP8L') size = [1 + (file.readUInt32LE(21) & 0x3fff), 1 + ((file.readUInt32LE(21) >>> 14) & 0x3fff)];
    else throw new Error(`${src} is a WebP file of a kind this does not read: ${kind}`);
    figureSizes.set(src, size);
  }
  return figureSizes.get(src);
}

/**
 * The image viewer's element and the figure in it.
 *
 * The viewer is the one part of the classic app that measures its page: how
 * large the figure is laid out, where its box stands under the transform the
 * app gave it, how large the window is. So these two are not elements that
 * accept anything. They know what js/app.js asks of them and nothing more,
 * and they are laid out as Chromium lays them out. Every number of it is
 * held to a real page by tests/classic-harness.test.cjs:
 *
 *   - The figure is as wide as the window, and never wider than it is by
 *     itself. It keeps its shape and stands in the middle of the window. In
 *     a window that is lower than the figure is then high, it starts at the
 *     top and hangs out below: nothing in the page's styles holds its height
 *     to the window, whatever "max-height: 100%" was meant to do.
 *   - Its box is that box, scaled about its middle and then moved, as the
 *     last transform says that the page took. A transform that is no CSS,
 *     as one with NaN in it, is not taken, and the one before stays.
 *   - A figure is there as soon as the app asks for it. In a browser it is
 *     there a moment later, and that is before a finger can reach it: the
 *     same picture stands on the player's page, where the tap came from,
 *     and that button has no height until its picture has arrived.
 *   - A finger that went down in the viewer is the viewer's until it lifts
 *     (setPointerCapture). Which events reach the viewer is for whoever
 *     sends them: see viewerStep in cases.mjs.
 */
function viewerPart(page) {
  const TRANSFORM = /^translate\((\S+)px, (\S+)px\) scale\((\S+)\)$/;
  const v = { html: '', hidden: true, zoomed: false, figure: null };

  const figure = src => {
    const [naturalWidth, naturalHeight] = figureSize(src);
    // What the page shows the figure with: nothing yet, which leaves it where it was laid out.
    const drawn = { x: 0, y: 0, s: 1 };
    const box = () => {
      const { width, height } = page.world;
      const w = Math.min(naturalWidth, width);
      const h = w * naturalHeight / naturalWidth;
      if (!Number.isInteger(w) || !Number.isInteger(h)) throw new Error(`a figure of ${naturalWidth} by ${naturalHeight} in a window of ${width} by ${height} is laid out at parts of a pixel, which the stand-in page was never held to a real one for`);
      return { w, h, left: (width - w) / 2, top: h <= height ? (height - h) / 2 : 0 };
    };
    return strict('the viewer\'s figure', {
      src,
      natural: [naturalWidth, naturalHeight],
      drawn,
      get offsetWidth() { return box().w; },
      get offsetHeight() { return box().h; },
      getBoundingClientRect() {
        const b = box();
        return {
          left: b.left + b.w / 2 + drawn.x - b.w * drawn.s / 2,
          top: b.top + b.h / 2 + drawn.y - b.h * drawn.s / 2,
          width: b.w * drawn.s,
          height: b.h * drawn.s,
        };
      },
      style: strict('the style of the viewer\'s figure', {
        set transform(text) {
          const m = String(text).match(TRANSFORM);
          if (!m) throw new Error(`the viewer wrote a transform that the stand-in page does not read: ${text}`);
          const [x, y, s] = m.slice(1).map(Number);
          // A browser takes no number that is none. The transform before stays.
          if (![x, y, s].every(Number.isFinite)) return;
          drawn.x = x;
          drawn.y = y;
          drawn.s = s;
        },
      }),
    });
  };

  const el = strict('#viewer', {
    get hidden() { return v.hidden; },
    set hidden(on) {
      if (typeof on !== 'boolean') throw new Error('#viewer.hidden is given something that is neither true nor false');
      v.hidden = on;
    },
    get innerHTML() { return v.html; },
    set innerHTML(html) {
      v.html = String(html);
      const src = v.html.match(/<img src="([^"]*)"/)?.[1];
      v.figure = src === undefined ? null : figure(src);
    },
    querySelector(selector) {
      if (selector !== 'img') throw new Error(`#viewer is searched for "${selector}", which the stand-in page does not know`);
      return v.figure;
    },
    classList: strict('the classes of #viewer', {
      toggle(name, on) {
        if (name !== 'zoomed' || typeof on !== 'boolean') throw new Error(`#viewer's class "${name}" is switched in a way the stand-in page does not know`);
        v.zoomed = on;
      },
    }),
    setPointerCapture() {},
    addEventListener(type, fn, options) { page.listen(el, type, fn, options); },
  });
  return {
    el,
    get hidden() { return v.hidden; },
    get html() { return v.html; },
    get zoomed() { return v.zoomed; },
    get figure() { return v.figure; },
  };
}

// ————— the rows of History —————

/**
 * The rows of the History screen, as far as a swipe asks of them: whether
 * they wear the classes "open" and "dragging", and where the style that the
 * app gives a row's body puts it. A row is known by the address that it says
 * it is about and by how many rows with the same one stand above it.
 *
 * Like the viewer, a row knows what js/app.js asks of it and nothing more.
 * How far aside a row rests that is open is the page's own style (css/style.css),
 * which nothing here reads. tests/classic-harness.test.cjs measures it.
 */
const RESTS_ASIDE = 76;

function historyRows() {
  const TRANSFORM = /^translateX\((\S+)px\)$/;
  let rows = new Map();

  const make = (address, nth) => {
    const classes = new Set();
    const known = name => {
      if (name !== 'open' && name !== 'dragging') throw new Error(`a row of History is given or asked for the class "${name}", which the stand-in page does not know`);
      return name;
    };
    // Where the style puts the row's body. Null: it says nothing, and the body lies where its class has it.
    let styled = null;
    const row = strict('a row of History', {
      wears: name => classes.has(known(name)),
      stands: () => [address, nth, styled ?? (classes.has('open') ? RESTS_ASIDE : 0), classes.has('dragging')],
      contains: target => target.row === row,
      classList: strict('the classes of a row of History', {
        add: name => { classes.add(known(name)); },
        remove: (...names) => { for (const name of names) classes.delete(known(name)); },
        toggle(name, on) {
          if (typeof on !== 'boolean') throw new Error(`the class "${name}" of a row of History is switched in a way the stand-in page does not know`);
          if (on) classes.add(known(name)); else classes.delete(known(name));
        },
      }),
    });
    const body = strict('the body of a row of History', {
      parentElement: row,
      style: strict('the style of a row of History', {
        set transition(text) {
          if (text !== '' && text !== 'none') throw new Error(`a row of History is to glide in a way the stand-in page does not know: ${text}`);
        },
        set transform(text) {
          const by = text === '' ? null : Number(String(text).match(TRANSFORM)?.[1] ?? NaN);
          if (Number.isNaN(by)) throw new Error(`a row of History is given a transform that the stand-in page does not read: ${text}`);
          styled = by;
        },
      }),
    });
    return { row, body };
  };

  const wearing = (...names) => [...rows.values()].map(r => r.row).filter(row => names.some(name => row.wears(name)));
  return {
    /** The row that stands under this address, with its body. */
    at(address, nth = 0) {
      const key = `${nth} ${address}`;
      if (!rows.has(key)) rows.set(key, make(address, nth));
      return rows.get(key);
    },
    /** Every row that lies aside or is being pulled: [its address, which of that address, how far to the right it stands, whether it is being pulled]. */
    aside: () => wearing('open', 'dragging').map(row => row.stands()),
    wearing,
    /** The screen is drawn again, and all of its rows are new ones. */
    clear() { rows = new Map(); },
  };
}

// ————— a file that is handed out, and a text for the clipboard —————

/** The link that the app makes for a file, gives an address and a name, and clicks: the browser then keeps the file. */
function link(world) {
  const a = { href: null, download: null };
  return strict('a link that is made on the spot', {
    get href() { return a.href; },
    set href(address) { a.href = String(address); },
    set download(name) { a.download = String(name); },
    click() {
      const blob = world.blobs.get(a.href);
      if (!blob || !a.download || world.handedOut) throw new Error(`the app clicks a link that leads to ${blob ? 'a file' : 'nothing'} called "${a.download}"${world.handedOut ? ', and has handed out another' : ''}`);
      world.handedOut = { name: a.download, text: blob.text, type: blob.type };
    },
  });
}

/** The field that holds a text for as long as it takes to copy it. */
function textarea(page) {
  let text = '';
  return strict('a field that is made on the spot', {
    get value() { return text; },
    set value(t) { text = String(t); },
    setAttribute(name) { if (name !== 'readonly') throw new Error(`a field that is made on the spot is given the attribute "${name}"`); },
    style: strict('the style of a field that is made on the spot', { set cssText(_) {} }),
    select() { page.selected = text; },
    remove() { page.selected = null; },
  });
}

/** The field in Settings for a token or a setup code, with what the step has typed into it. */
function field(page) {
  if (page.typed === null) throw new Error('the app reads the field for a token, and the step has typed nothing');
  return strict('the field for a token', { value: page.typed });
}

/**
 * A button that a step taps and that the app does something to: it can be
 * switched off, and say what is going on in place of its own words. `drawn`
 * is the drawing of the screen that it belongs to.
 */
export function button(page, dataset) {
  const its = { disabled: false, says: null };
  return strict(`the button "${dataset.act}"`, {
    dataset,
    drawn: page.drawings,
    get disabled() { return its.disabled; },
    set disabled(off) { its.disabled = off; },
    get textContent() { return its.says; },
    set textContent(says) { its.says = says; },
    // What stood in it is put back when the work is done.
    get innerHTML() { return its.says === null ? 'as it was' : its.says; },
    set innerHTML(html) {
      if (html !== 'as it was') throw new Error(`the button "${dataset.act}" is given other words: ${html}`);
      its.says = null;
    },
  });
}

class Page {
  constructor(world, tabBarHtml, tabBarSays, emptyIds) {
    this.world = world;
    this.labels = new WeakMap();
    this.listeners = [];
    this.loading = null;
    this.lastUndo = null;
    this.said = [];
    // What the app has written into parts of the player's page since it last drew that page:
    // [which part, what of it, the value], in the order it was written. See `wrote`.
    this.inPlace = [];
    // The same for the screen under the tabs, where the routine's clock ticks.
    this.viewInPlace = [];
    // The bar at the foot: what a screen reader is told it is, and whether it is marked as holding the routine's buttons.
    this.bar = { says: tabBarSays, transport: false };
    this.visibility = 'visible';
    // The text that is selected for the clipboard.
    this.selected = null;
    // Whether the app has asked for a file: the hidden field in Settings was clicked.
    this.choosing = false;
    // What was typed into the field for a token, or null where a step has typed nothing: the app reads it at a tap on Connect.
    this.typed = null;
    // How often the screen under the tabs was drawn. A button that was tapped before is gone from the page since.
    this.drawings = 0;
    this.ids = new Map();
    this.rows = historyRows();
    this.viewer = viewerPart(this);
    this.ids.set('viewer', this.viewer.el);
    this.tabBar = element(this, '.tabbar');
    this.tabBar.innerHTML = tabBarHtml;
    const page = this;
    this.document = {
      get visibilityState() { return page.visibility; },
      documentElement: element(this, 'html'),
      body: element(this, 'body'),
      activeElement: null,
      getElementById: id => {
        if (!page.ids.has(id)) page.ids.set(id, element(page, `#${id}`));
        return page.ids.get(id);
      },
      querySelector: selector => (selector === '.tabbar' ? page.tabBar : element(page, selector)),
      querySelectorAll: selector => element(page, selector),
      createElement: tag => (tag === 'a' ? link(page.world) : tag === 'textarea' ? textarea(page) : element(page, `<${tag}>`)),
      dispatchEvent: event => page.fire(page.document, event.type, event),
      // The old way to the clipboard: what is selected on the page is copied, if the browser lets it be.
      execCommand(what) {
        if (what !== 'copy' || page.selected === null) throw new Error(`the app asks the page to "${what}" with ${page.selected === null ? 'nothing' : 'a text'} selected`);
        if (page.world.copiesSelection) page.world.copied = page.selected;
        return page.world.copiesSelection;
      },
    };
    // What index.html has as an empty element starts empty here too, and not as something nothing is known
    // about: the classic app draws the Exercises screen afresh when it finds no screen in the page.
    for (const id of emptyIds) this.document.getElementById(id).innerHTML = '';
    // The rows of History that lie aside are found by what they wear, which the HTML they came as does not say.
    const view = this.document.getElementById('view');
    const { querySelector, querySelectorAll } = view;
    view.querySelector = selector => (selector === '.swipe.open' ? this.rows.wearing('open')[0] ?? null : selector === '#syncToken' ? field(this) : querySelector(selector));
    view.querySelectorAll = selector => (selector === '.swipe.open, .swipe.dragging' ? this.rows.wearing('open', 'dragging') : querySelectorAll(selector));
  }

  /**
   * The classic app draws its player as one piece of HTML and then changes a
   * few spots of that page without drawing it again: the count of reps, the
   * weight, the sets, the timer's length, the countdown and whether it is
   * paused. Each such change is kept here until the page is drawn again, so
   * that what stands on the page can be read (readPlayer in cases.mjs).
   */
  wrote(label, key, value) {
    if (label === '#player' && key === 'innerHTML') this.inPlace = [];
    else if (label.startsWith('#player ')) this.inPlace.push([label.slice('#player '.length), key, value]);
    // The routine does the same to its screen while a série runs: the clock, the ring around it,
    // the bar under the figure and what is left of the série (readRoutine in cases.mjs).
    else if (label === '#view' && key === 'innerHTML') {
      this.drawings += 1;
      this.viewInPlace = [];
      this.rows.clear();
    }
    else if (label === '#view #importFile.click' && key === '()') this.choosing = true;
    else if (label.startsWith('#view ')) this.viewInPlace.push([label.slice('#view '.length), key, value]);
    // And the bar at the foot is told what it is whenever the routine's buttons take the tabs' place or give it back.
    else if (label === '.tabbar.setAttribute' && key === '()') {
      if (value.length !== 2 || value[0] !== 'aria-label') throw new Error(`the tab bar is given an attribute the stand-in page does not know: ${JSON.stringify(value)}`);
      this.bar.says = String(value[1]);
    } else if (label === '.tabbar.classList.toggle' && key === '()') {
      if (value.length !== 2 || value[0] !== 'transport' || typeof value[1] !== 'boolean') throw new Error(`the tab bar's class is switched in a way the stand-in page does not know: ${JSON.stringify(value)}`);
      this.bar.transport = value[1];
    }
  }

  listen(target, type, fn, options, file = this.loading) {
    const capture = options === true || !!options?.capture;
    this.listeners.push({ target, type, fn, capture, file });
  }

  /**
   * Calls what is listening, in the order it was added. A listener that asked
   * to hear an event on its way down hears it first, and what it stops goes
   * no further. `only` names the files to tell.
   */
  fire(target, type, event, only = null) {
    const told = l => l.target === target && l.type === type && (!only || only.includes(l.file));
    for (const l of [...this.listeners]) if (l.capture && told(l)) l.fn(event);
    if (event.stopped) return;
    for (const l of [...this.listeners]) if (!l.capture && told(l)) l.fn(event);
  }

  /** What one file sees as `document`: the same page, with its name on what it listens for. */
  documentFor(file) {
    const page = this;
    return new Proxy(this.document, {
      get(target, key) {
        if (key === 'addEventListener') return (type, fn, options) => page.listen(page.document, type, fn, options, file);
        if (key === 'removeEventListener') return () => {};
        return target[key];
      },
    });
  }
}

/**
 * A click as a listener sees it. `hits` maps a selector to what `closest`
 * finds for it. Without `hits` the click lands on the element itself, which
 * the classic app's player takes for a tap beside its card. Such a click is
 * for a listener that asks nothing else of it: a stand-in element answers
 * `closest` like any other question, with another stand-in. `row` is the row
 * of the History screen that the click lands on, if it lands on one.
 */
export function click(currentTarget, hits, row = null) {
  const event = {
    type: 'click',
    target: hits ? { closest: selector => hits[selector] ?? null, row } : currentTarget,
    currentTarget,
    stopped: false,
    stopPropagation() { event.stopped = true; },
    preventDefault() {},
  };
  return event;
}

// ————— storage —————

class FakeStorage {
  constructor(initial, quota) {
    this.map = new Map(Object.entries(initial));
    this.quota = quota;
  }

  getItem(key) {
    const k = String(key);
    return this.map.has(k) ? this.map.get(k) : null;
  }

  /** Fails like a full localStorage: the characters of all keys and values may not pass the quota. */
  setItem(key, value) {
    const k = String(key);
    const v = String(value);
    if (this.quota != null) {
      let size = k.length + v.length;
      for (const [kk, vv] of this.map) if (kk !== k) size += kk.length + vv.length;
      if (size > this.quota) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    }
    this.map.set(k, v);
  }

  removeItem(key) {
    this.map.delete(String(key));
  }
}

function storageObject(storage) {
  return new Proxy(storage, {
    get: (t, key) => (typeof t[key] === 'function' ? t[key].bind(t) : t.map.get(key)),
    ownKeys: t => [...t.map.keys()],
    getOwnPropertyDescriptor: (t, key) =>
      (t.map.has(key) ? { value: t.map.get(key), enumerable: true, configurable: true, writable: true } : undefined),
  });
}

// ————— the classic app, loaded —————

const flush = () => new Promise(resolve => setImmediate(resolve));

export function loadClassic() {
  const sources = {};
  for (const name of FILE_ORDER) sources[name] = readFileSync(new URL(`js/${name}.js`, ROOT), 'utf8');
  const html = readFileSync(new URL('index.html', ROOT), 'utf8');
  const [, tabBarSays, tabBarHtml] = html.match(/<nav class="tabbar" aria-label="([^"]*)">([\s\S]*?)<\/nav>/) ?? [];
  if (!tabBarHtml) throw new Error('index.html has no tab bar that says what it is');
  const emptyIds = [...html.matchAll(/<(\w+) id="([\w-]+)"[^>]*><\/\1>/g)].map(m => m[2]);
  if (!emptyIds.includes('view')) throw new Error('index.html has no empty element called "view"');

  // The viewer waits 300 ms to know that a tap was a single one, and that wait is told apart from
  // the app's other timers by its length (World.fireTimer). So it has to be the only one that long.
  const waits = sources.app.split('\n').filter(line => new RegExp(`,\\s*${VIEWER_WAIT}\\)`).test(line));
  if (waits.length !== 1 || !waits[0].includes('closeViewer()')) {
    throw new Error(`js/app.js should have one timer of ${VIEWER_WAIT} ms, the viewer's, and has: ${JSON.stringify(waits)}`);
  }

  let world = null;   // the world of the case that is running

  const g = {};
  g.window = g;
  g.self = g;
  vm.createContext(g);

  // Time. `new Date()` and `Date.now()` read the world's clock; everything
  // else about dates is the engine's own, in the time zone of the case.
  g.__now = () => world.now;
  g.Date = vm.runInContext(`(() => {
    const Real = Date;
    return class Date extends Real {
      constructor(...args) { if (args.length === 0) super(__now()); else super(...args); }
      static now() { return __now(); }
    };
  })()`, g);
  // A day and a number are written in the words of the device. Here that is English, on whatever machine the
  // cases are made: the app names no language, and one that is not named is this one. The engine makes a formatter
  // anew at every such call, which was half the time that the History screen's cases took. Here one is made for
  // each way of writing and each time zone, and it writes the same.
  g.__zone = () => world?.zone ?? '';
  vm.runInContext(`(() => {
    const made = new Map();
    const formatter = (kind, language, how) => {
      if (language !== undefined && !(Array.isArray(language) && !language.length)) throw new Error('js/app.js names a language');
      const key = kind + ' ' + __zone() + ' ' + JSON.stringify(how);
      if (!made.has(key)) made.set(key, new Intl[kind]('en-US', how));
      return made.get(key);
    };
    const date = (d, language, how) => {
      const f = formatter('DateTimeFormat', language, how);
      return Number.isNaN(d.getTime()) ? 'Invalid Date' : f.format(d);
    };
    Date.prototype.toLocaleDateString = function (language, how) { return date(this, language, how); };
    // With nothing said of how, a formatter writes a day and no time. The app always says how it wants a time.
    Date.prototype.toLocaleTimeString = function (language, how) {
      if (!how) throw new Error('js/app.js writes a time and does not say how');
      return date(this, language, how);
    };
    Date.prototype.toLocaleString = () => { throw new Error('js/app.js writes a moment in a way the stand-in page does not know'); };
    Number.prototype.toLocaleString = function (language, how) { return formatter('NumberFormat', language, how).format(this); };
  })()`, g);
  // Every Math.random() is written down: the classic app builds a new device's id from one.
  g.__random = () => { const x = world.random(); world.randoms.push(x); return x; };
  vm.runInContext('Math.random = () => __random()', g);
  const parseInside = vm.runInContext('text => JSON.parse(text)', g);

  g.console = { log() {}, info() {}, debug() {}, error() {}, warn: (...a) => world.warnings.push(a.map(String).join(' ')) };
  g.CustomEvent = class CustomEvent {
    constructor(type, init) { this.type = type; this.detail = init?.detail ?? null; }
  };
  g.dispatchEvent = event => {
    world.events.push(event.type);
    // js/sync.js hears of a change, where it is left to sync by itself.
    if (world.network) world.page.fire(g, event.type, event, ['sync']);
    return true;
  };
  g.requestAnimationFrame = () => 0;        // nothing is ever painted
  g.cancelAnimationFrame = () => {};
  g.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  g.getComputedStyle = () => element(world.page, 'style');
  g.performance = { now: () => 0 };
  // The window's size is the world's: see World.enter and World.resize.
  g.innerWidth = 390;
  g.innerHeight = 844;
  // Nothing is laid out, so the page is as long as anyone needs: it stands where it was last put.
  g.scrollY = 0;
  g.scrollTo = (x, y) => { world.scrollY = g.scrollY = y; };
  g.location = { protocol: 'https:', href: 'https://example.invalid/exercises/', reload() { world.reloads += 1; } };
  // A question that has two answers. The step says beforehand which one is given, and a question that no step
  // reckons with is an error.
  g.confirm = question => {
    if (world.confirmAnswer === null) throw new Error(`the app asks "${question}", and the step has no answer to it`);
    world.confirmed.push(String(question));
    return world.confirmAnswer;
  };
  // A file that the app hands out: text, behind an address that is good until it is taken back.
  g.Blob = class Blob {
    constructor(parts, options) {
      if (parts.length !== 1 || typeof parts[0] !== 'string') throw new Error('the app makes a file of something else than one text');
      this.text = parts[0];
      this.type = options?.type ?? '';
    }
  };
  g.URL = {
    createObjectURL(blob) {
      const address = `blob:${++world.blobIds}`;
      world.blobs.set(address, blob);
      return address;
    },
    revokeObjectURL(address) {
      if (!world.blobs.delete(address)) throw new Error(`the app takes back an address that leads nowhere: ${address}`);
    },
  };
  // What the app asks for, and what it offers to start from, are kept: [the question, the text]. The answer is a
  // text, null where the question is waved away, or OK with nothing typed, which a browser answers with the text
  // that the question started from.
  g.prompt = (question, text) => {
    world.prompted = true;
    world.asked = [String(question), String(text)];
    return world.promptAnswer === AS_IT_STANDS ? String(text) : world.promptAnswer;
  };
  g.btoa = btoa;
  g.atob = atob;
  g.fetch = async (url, options = {}) => world.request(String(url), options);
  g.AudioContext = class AudioContext {
    constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; }
    resume() {}
    createOscillator() {
      const osc = {
        frequency: { value: 0 },
        type: '',
        connect: node => node,
        start(t) { osc.from = t; },
        stop(t) { world.note(osc.frequency.value, osc.from, t); },
      };
      return osc;
    }
    createGain() {
      return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: node => node };
    }
  };

  const factories = {};
  for (const [i, name] of FILE_ORDER.entries()) {
    const script = new vm.Script(asFunction(name, sources[name], FILE_ORDER.slice(0, i)), { filename: `js/${name}.js` });
    factories[name] = script.runInContext(g);
  }
  // The catalog is constants only, so one copy serves every page.
  const data = factories.data(() => { throw new Error('js/data.js imports nothing'); });

  class World {
    /**
     * @param o.storage  what localStorage holds at the start: { key: text }
     * @param o.now      the clock, in ms since 1970
     * @param o.zone     an IANA time zone for local days, for example Etc/GMT+3
     * @param o.random   a function giving the next Math.random()
     * @param o.network  js/sync.js is left to itself: it hears of changes and of the page that comes and
     *                   goes, its timers run, and what it asks of GitHub waits in `held` for an answer
     */
    constructor(o) {
      this.storage = new FakeStorage(o.storage ?? {}, o.quota ?? null);
      this.now = o.now;
      this.zone = o.zone ?? 'Etc/GMT';
      this.random = o.random ?? (() => 0.5);
      // The window, in CSS pixels: a phone held upright until a step turns it or a case says otherwise.
      this.width = o.width ?? 390;
      this.height = o.height ?? 844;
      this.navigator = {
        userAgent: o.userAgent ?? 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
        maxTouchPoints: o.maxTouchPoints ?? 5,
        onLine: true,
        vibrate: pattern => { this.effects.push(`vibrate ${[].concat(pattern).join(',')}`); return true; },
        wakeLock: {
          request: () => {
            this.effects.push('wake');
            return Promise.resolve({ release: () => { this.effects.push('sleep'); return Promise.resolve(); } });
          },
        },
        clipboard: {
          writeText: async text => {
            if (this.clipboard !== 'takes it') throw new DOMException('Write permission denied.', 'NotAllowedError');
            this.copied = String(text);
          },
        },
      };
      this.network = o.network ?? false;
      this.sent = [];                   // every request of the step
      this.held = [];                   // the requests that wait for an answer, the first one first
      this.gist = o.gist ?? null;       // the text of the shared file, or null if there is none
      this.pushFails = false;
      this.pushed = [];
      this.promptAnswer = null;
      this.prompted = false;
      this.asked = null;
      // What Settings ask, and the answer that the step has ready: true, false, or null where it reckons with no question.
      this.confirmAnswer = null;
      this.confirmed = [];
      // Files: those that lie ready under an address, and the one that was handed out, { name, text, type }.
      this.blobIds = 0;
      this.blobs = new Map();
      this.handedOut = null;
      // The clipboard: "takes it", or "refuses", and then whether the old way of copying a selection works.
      this.clipboard = 'takes it';
      this.copiesSelection = false;
      this.copied = null;
      this.reloads = 0;
      this.timers = new Map();
      this.timerIds = 0;
      this.events = [];
      this.effects = [];
      this.ticks = [];
      this.randoms = [];
      this.warnings = [];
      this.errors = [];
      this.chime = null;
      this.scrollY = 0;
      this.page = null;
      this.files = null;
    }

    /** Makes this the world the classic code sees. One world at a time. */
    enter() {
      world = this;
      process.env.TZ = this.zone;
      g.localStorage = storageObject(this.storage);
      g.navigator = this.navigator;
      g.scrollY = this.scrollY;
      g.innerWidth = this.width;
      g.innerHeight = this.height;
    }

    setZone(zone) {
      this.zone = zone;
      process.env.TZ = zone;
    }

    // — sound —

    // The classic app plays a chime as one oscillator per note. The first note
    // of a chime starts 0.02 s from "now", which this audio context keeps at 0.
    note(hertz, from, to) {
      const seconds = Math.round((to - from - 0.02) * 1e6) / 1e6;
      if (from === 0.02 || !this.chime) {
        this.chime = [];
        this.effects.push(this.chime);
      }
      this.chime.push(`${hertz}/${seconds}`);
    }

    // — the gist —

    /**
     * What the app asks of GitHub. Where js/sync.js is left to itself it
     * waits: the step after it may be its answer (`answer`), or something
     * else that happens meanwhile.
     */
    request(url, options) {
      if (this.network) return this.hold(url, options);
      const method = options.method || 'GET';
      const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });
      if (!/^https:\/\/api\.github\.com\/gists\/[\w-]+$/.test(url)) return reply(404, {});
      if (method === 'GET') {
        return reply(200, { files: this.gist === null ? {} : { 'exercises-sync.json': { content: this.gist } } });
      }
      if (method === 'PATCH') {
        // What the app tried to write is kept even when the write is refused.
        const content = JSON.parse(options.body).files['exercises-sync.json'].content;
        this.pushed.push(content);
        if (this.pushFails) return reply(500, {});
        this.gist = content;
        return reply(200, {});
      }
      return reply(405, {});
    }

    hold(url, options) {
      const known = ['method', 'headers', 'body'];
      const odd = Object.keys(options).find(key => !known.includes(key) || (key === 'body' && typeof options.body !== 'string'));
      // js/sync.js keeps an error of a sync by itself to itself, so this one is put where the step finds it.
      if (odd !== undefined) this.errors.push(new Error(`a request says something of "${odd}" that the stand-in network does not know`));
      const request = [options.method ?? 'GET', url, Object.entries(options.headers ?? {}), options.body ?? null];
      this.sent.push(request);
      return new Promise((yes, no) => this.held.push({ request, yes, no }));
    }

    /**
     * The answer to one of the requests that wait: a status and a text, or
     * null where none came. What the app does with it goes on by itself.
     */
    async answer(n, reply) {
      const [{ yes, no }] = this.held.splice(n, 1);
      if (reply === null) no(new TypeError(NO_ANSWER));
      else {
        yes({
          ok: reply.status >= 200 && reply.status <= 299,
          status: reply.status,
          text: async () => reply.text,
          json: async () => {
            try {
              return parseInside(reply.text);
            } catch {
              throw new SyntaxError(NOT_READ);
            }
          },
        });
      }
      await flush();
    }

    /** When js/sync.js is to sync by itself next, or null: there is no such moment. */
    get syncsAt() {
      const its = [...this.timers.values()].filter(t => t.file === 'sync');
      if (its.length > 1) throw new Error(`js/sync.js has ${its.length} timers`);
      return its[0]?.at ?? null;
    }

    // — timers —

    timersFor(file) {
      // js/sync.js only uses timers to sync by itself a little after a change.
      // The tests call a sync when they want one, so its timers never fire,
      // but for the cases that are about just that.
      const inert = file === 'sync' && !this.network;
      const add = (fn, ms, period, args) => {
        const id = ++this.timerIds;
        this.timers.set(id, { id, file, fn, args, ms: Number(ms) || 0, at: this.now + (Number(ms) || 0), period, inert });
        return id;
      };
      return {
        setTimeout: (fn, ms, ...args) => add(fn, ms, null, args),
        setInterval: (fn, ms, ...args) => add(fn, ms, Number(ms) || 0, args),
        clearTimeout: id => { this.timers.delete(id); },
        clearInterval: id => { this.timers.delete(id); },
      };
    }

    async fireTimer(t, late) {
      if (t.period === null) this.timers.delete(t.id);
      else t.at = late ? this.now + t.period : t.at + t.period;
      this.prompted = false;
      try {
        t.fn(...t.args);
      } catch (e) {
        this.errors.push(e);
      }
      // 'r': the routine's tick. 'p': the player's tick. 't': the long press
      // on the weight ran out and asked for a number. 'v': the viewer has
      // waited long enough to know that a tap was a single one. 's': a sync
      // was due by itself.
      const kind = t.period !== null ? (t.file === 'routine' ? 'r' : 'p') : this.prompted ? 't'
        : t.file === 'app' && t.ms === VIEWER_WAIT ? 'v' : t.file === 'sync' ? 's' : null;
      if (kind) this.ticks.push([this.now, kind]);
      await flush();
    }

    /**
     * Lets `ms` of time pass with the page awake: every timer fires when it
     * is due. With `stops`, time stands still in the millisecond before the
     * first timer that it is true of. Returns how much time has passed.
     */
    async advance(ms, stops = null) {
      const from = this.now;
      const until = from + ms;
      for (;;) {
        let next = null;
        for (const t of this.timers.values()) {
          if (!t.inert && t.at <= until && (!next || t.at < next.at || (t.at === next.at && t.id < next.id))) next = t;
        }
        if (!next) break;
        if (stops && [...this.timers.values()].some(t => !t.inert && t.at <= next.at && stops(t))) {
          this.now = Math.max(this.now, next.at - 1);
          return this.now - from;
        }
        if (next.at > this.now) this.now = next.at;
        await this.fireTimer(next, false);
      }
      this.now = until;
      return ms;
    }

    /**
     * Lets `ms` pass with the page asleep, as when the phone is locked: no
     * timer fires in between, and each one that became due fires once after.
     */
    async sleep(ms) {
      this.now += ms;
      const due = [...this.timers.values()].filter(t => !t.inert && t.at <= this.now).sort((a, b) => a.at - b.at || a.id - b.id);
      for (const t of due) if (this.timers.has(t.id)) await this.fireTimer(t, true);
    }

    // — the page —

    /**
     * Opens the app as a fresh page: new copies of every file, nothing left
     * of the page before. With `app: false` only the storage and sync files
     * load, which is all that the data functions need.
     */
    async load({ app = true } = {}) {
      this.scrollY = 0;      // a page that is opened again starts at its top
      this.enter();
      this.timers.clear();
      this.held = [];        // no answer finds the page that asked
      this.page = new Page(this, tabBarHtml, tabBarSays, emptyIds);
      const files = { data };
      const run = name => {
        this.page.loading = name;
        const own = { ...this.timersFor(name) };
        own.document = this.page.documentFor(name);
        own.addEventListener = (type, fn, options) => this.page.listen(g, type, fn, options, name);
        own.removeEventListener = () => {};
        files[name] = factories[name](from => {
          if (!files[from]) throw new Error(`js/${name}.js asked for js/${from}.js before it was loaded`);
          return files[from].exports;
        }, ...OWN.map(key => own[key]));
        this.page.loading = null;
      };
      this.files = files;
      run('store');
      run('sync');
      if (app) {
        run('routine');
        run('app');
      } else {
        files.store.exports.init();     // js/app.js does this as its first line
      }
      await flush();
      return files;
    }

    /** A value made inside the classic code's own world, from JSON text. */
    value(jsonText) {
      return parseInside(jsonText);
    }

    /** Tells the page it went to the background or came back, as the browser would. */
    async visibility(state) {
      this.page.visibility = state;
      // js/sync.js would start a sync of its own, and hears of it only where that is what the case is about.
      this.page.fire(this.page.document, 'visibilitychange', { type: 'visibilitychange' }, [...(this.network ? ['sync'] : []), 'routine', 'app']);
      await flush();
    }

    async pagehide() {
      this.page.fire(g, 'pagehide', { type: 'pagehide' }, ['routine', 'app']);
      await flush();
    }

    /** The window takes another size, as when a phone is turned, and the page hears of it. */
    resize(width, height) {
      this.width = g.innerWidth = width;
      this.height = g.innerHeight = height;
      this.page.fire(g, 'resize', { type: 'resize' }, ['routine', 'app']);
    }

    /** A key goes down with nothing on the page that would take it, so the window hears it. */
    key(name) {
      this.page.fire(g, 'keydown', { type: 'keydown', key: name }, ['routine', 'app']);
    }

    /** A finger moves the page to `y`, and the page hears of it as it does in a browser. */
    scroll(y) {
      this.scrollY = g.scrollY = y;
      this.page.fire(g, 'scroll', { type: 'scroll' }, ['app']);
    }

    /** What happened since the last call. */
    take() {
      const taken = {
        events: this.events.filter(type => type === 'exercises:changed').length,
        effects: this.effects.map(e => (Array.isArray(e) ? `chime ${e.join(' ')}` : e)),
        ticks: this.ticks,
        randoms: this.randoms,
        errors: this.errors,
        // Everything the app said in its toast, in the order it said it.
        said: this.page ? this.page.said : [],
        sent: this.sent,
      };
      if (this.page) this.page.said = [];
      this.events = [];
      this.effects = [];
      this.ticks = [];
      this.randoms = [];
      this.errors = [];
      this.sent = [];
      this.chime = null;
      return taken;
    }
  }

  return { World, data: data.exports, flush };
}
