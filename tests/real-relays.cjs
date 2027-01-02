// What do relays do with what v2 leaves there? For milestone 10. Not a test: it
// prints what happened and judges nothing. What follows from it is in
// docs/rewrite/M10.md, "What the three relays did".
//
//   node tests/real-relays.cjs                      three relays of the tests' own, on this machine
//   node tests/real-relays.cjs --really             the three that v2 proposes
//   node tests/real-relays.cjs --really --after exsync2:…          what is left of an earlier run
//   node tests/real-relays.cjs --really --after exsync2:… --clear  the same, and asks them to delete it
//
// With it: --months 8 for a shorter log than one of two years, --single
// nos.lol,… for which of them single messages go to as well ("none": to none),
// and --calls nos.lol,… for which of them are called twelve times in a minute,
// to see whether they open every line and what they say where they open none.
//
// WITH --really IT PUBLISHES. All of it is made up here: a log of two years
// that a generator writes, under a secret that is drawn for the run. Nobody's
// data goes into it, and nothing that says who asks. The report ends with the
// setup code of that log, which is how a later run finds it again. So what is
// left there can be read and changed by whoever reads the report, which is
// fine for this log and for no other.
//
// First the app itself: its rules and the browser's side of them, in the probe
// of the platform module (./gradlew -Pexercises.withoutCompose
// :platform:probe:wasmJsBrowserDistribution), on a device in Chromium and one
// in WebKit, or in Chromium too where that is not installed. Then single
// messages from Node (22 or newer, for its WebSocket), to see what each relay
// takes and hands out.

const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { chromium, webkit } = require('playwright');

const REPO = path.join(__dirname, '..');
// The files of the two apps are modules, and Node remarks that nothing beside them says so.
process.removeAllListeners('warning');
const args = process.argv.slice(2);
const TAKE = ['--after', '--months', '--single', '--calls'], given = name => args.includes(name) ? args[args.indexOf(name) + 1] || '' : null;
const really = args.includes('--really'), clear = args.includes('--clear');
const after = given('--after'), months = Number(given('--months') ?? 24), single = given('--single')?.split(',') ?? null, called = given('--calls')?.split(',') ?? [];
if (args.some((arg, i) => !['--really', '--clear', ...TAKE].includes(arg) && !TAKE.includes(args[i - 1])) || after === '' || clear && !after || !(months >= 1)) {
  console.error('usage: node tests/real-relays.cjs [--really] [--months <number>] [--single <relay>,…] [--calls <relay>,…] [--after <setup code> [--clear]]');
  process.exit(2);
}
// One that was met here takes six messages from an address in the network, asks for a pause, and turns away for a long time whoever goes on. Single messages go there slowly.
const SLOW = ['wss://relay.damus.io'];

const DAY = 86_400_000;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const middle = list => list.length ? list.slice().sort((a, b) => a - b)[Math.floor(list.length / 2)] : null;
const most = list => list.length ? Math.max(...list) : null;
const times = list => { const all = new Map(); for (const one of list) all.set(one, (all.get(one) || 0) + 1); return [...all].map(([one, n]) => n > 1 ? `${one} (${n} times)` : one).join(', '); };
// What a relay says is a stranger's text: one line of it, short, and nothing but plain letters.
const quoted = (said, most = 160) => JSON.stringify(String(said ?? '').replace(/[^ -~]/g, '?').slice(0, most));
const say = (text = '') => console.log(text);
const count = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`;
const nameOf = address => address.replace(/^wss?:\/\//, '');

// ————— signatures —————
// With the library that the app signs with. The relays check them, and so do the tests' own with arithmetic of their own.
let schnorr;
const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest();
const hex = bytes => Buffer.from(bytes).toString('hex');
async function signed(secret, { at, kind, tags, content }) {
  const pubkey = hex(schnorr.getPublicKey(secret));
  const id = sha256(JSON.stringify([0, pubkey, at, kind, tags, content]));
  return { id: hex(id), pubkey, created_at: at, kind, tags, content, sig: hex(await schnorr.signAsync(id, secret)) };
}
/** The key that the app signs with, worked out from a setup code as the core does it (RelayKeys). */
function signingKey(code) {
  const letters = code.replace(/^.*#/, '').slice('exsync2:'.length + 5).split('.')[0];
  return new Uint8Array(crypto.hkdfSync('sha256', Buffer.from(letters, 'base64url'), Buffer.alloc(0), 'exercises relays 1: sign', 32));
}

// ————— a line of Node's own —————
/** Opens a line and gives back what was said on it, one thing at a time. Whoever asks over it is the one with that secret, if the relay wants to know. */
function open(address, secret, ms = 15_000) {
  const line = { address, secret, riddle: null, heard: [], ended: null, from: Date.now() };
  const socket = new WebSocket(address);
  let told = () => {};
  const changed = () => { const wake = told; told = () => {}; wake(); };
  socket.addEventListener('message', ({ data }) => {
    let said; try { said = JSON.parse(String(data)); } catch { said = ['(no JSON)', String(data)]; }
    if (said[0] === 'AUTH') line.riddle = String(said[1]);
    line.heard.push(Array.isArray(said) ? said : ['(no list)']);
    changed();
  });
  socket.addEventListener('close', ({ code, reason }) => { line.ended = `${code} ${reason}`.trim(); changed(); });
  socket.addEventListener('error', () => {});
  line.say = (...words) => socket.send(JSON.stringify(words));
  line.close = () => socket.close();
  /** The first thing that fits, now or later, or null once the time is up or the line has ended. */
  line.hear = async (fits, ms = 10_000) => {
    const until = Date.now() + ms;
    for (;;) {
      const i = line.heard.findIndex(fits);
      if (i >= 0) return line.heard.splice(i, 1)[0];
      const left = until - Date.now();
      if (line.ended !== null || left <= 0) return null;
      await Promise.race([new Promise(r => { told = r; }), sleep(left)]);
    }
  };
  return new Promise((resolve, reject) => {
    const late = setTimeout(() => { socket.close(); reject(new Error('no line after ' + ms + ' ms')); }, ms);
    socket.addEventListener('open', () => { clearTimeout(late); line.opened = Date.now() - line.from; resolve(line); });
    socket.addEventListener('close', ({ code, reason }) => { clearTimeout(late); reject(new Error(`no line (${code} ${reason})`.replace(' )', ')'))); });
  });
}
/** The same for a relay that does not open every line: up to six times, ten seconds apart. */
async function openAtLast(address, secret) {
  for (let missed = 0; ; missed++) {
    try {
      const line = await open(address, secret);
      if (missed) say(`    (No line was opened ${missed === 1 ? 'the first time' : `the first ${missed} times`}.)`);
      return line;
    } catch (e) {
      if (missed === 5) throw e;
      await sleep(10_000);
    }
  }
}
/** Calls a relay as a browser does, and says what it answers when it opens no line, which no page is told. */
function byHand(address) {
  const from = Date.now(), url = new URL(address.replace(/^ws/, 'http'));
  return new Promise(resolve => {
    let who = '';
    const done = what => resolve(`${what} after ${Date.now() - from} ms${who && `, from ${who}`}`);
    const call = (url.protocol === 'https:' ? https : http).request(url, {
      headers: { connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': crypto.randomBytes(16).toString('base64') }, timeout: 10_000,
    });
    call.on('socket', socket => socket.on('connect', () => { who = socket.remoteAddress; }));
    call.on('upgrade', (answered, socket) => { socket.destroy(); done('open'); });
    call.on('response', answered => {
      let body = '';
      answered.setEncoding('utf8').on('data', some => { body += some; }).on('end', () => {
        const more = ['server', 'retry-after'].filter(name => answered.headers[name]).map(name => `${name} ${quoted(answered.headers[name])}`);
        done([`${answered.statusCode} ${quoted(answered.statusMessage)}`, quoted(body.trim()), ...more].join(', '));
      });
    });
    call.on('timeout', () => call.destroy(new Error('silence')));
    call.on('error', e => done('no line (' + quoted(e.code || e.message) + ')'));
    call.end();
  });
}
/** Twelve calls, one every five seconds, by turns from the browser and from here. */
async function calls(address, browser, origin) {
  say(`\n### ${nameOf(address)}, called every five seconds, by turns from the browser and by hand\n`);
  const context = await browser.newContext({ serviceWorkers: 'block' }), page = await context.newPage();
  let error = null;
  page.on('websocket', ws => ws.on('socketerror', e => { error = String(e); }));
  await page.goto(origin + '/exercises/tests/platform/');
  for (let i = 0; i < 12; i++) {
    if (i) await sleep(5000);
    error = null;
    if (i % 2) { say(`    by hand: ${await byHand(address)}`); continue; }
    const went = await page.evaluate(address => new Promise(resolve => {
      const from = performance.now(), ws = new WebSocket(address), done = what => resolve(`${what} after ${Math.round(performance.now() - from)} ms`);
      ws.onopen = () => { done('open'); ws.close(); };
      ws.onclose = e => done(`no line (${e.code})`);
      setTimeout(() => { done('silence'); ws.close(); }, 10_000);
    }), address);
    say(`    the browser: ${went}${error ? ': ' + quoted(error) : ''}`);
  }
  await context.close();
}
/** Says who asks, where the relay goes on only with those it knows (NIP-42). Whether there is any use in asking again. */
async function known(line, said) {
  if (!/^auth-required:/.test(said || '') || !line.riddle) return false;
  const event = await signed(line.secret, { at: Math.floor(Date.now() / 1000), kind: 22242, tags: [['relay', line.address], ['challenge', line.riddle]], content: '' });
  line.riddle = null;
  line.say('AUTH', event);
  const ok = await line.hear(words => words[0] === 'OK' && words[1] === event.id);
  say(`    (It wants to know who asks, and is told: ${!ok ? 'no answer' : (ok[2] === true ? 'taken ' : 'refused ') + quoted(ok[3])})`);
  return !!ok && ok[2] === true;
}
/** All that a relay hands out for a question, with how long it took, and how it ended. */
let questions = 0;
async function ask(line, filter) {
  const name = 'try-' + ++questions, from = Date.now(), events = [];
  line.say('REQ', name, filter);
  for (;;) {
    const said = await line.hear(words => words[1] === name);
    if (said && said[0] === 'EVENT') { events.push(said[2]); continue; }
    if (said && said[0] === 'CLOSED' && await known(line, said[2])) return ask(line, filter);
    if (said && said[0] === 'EOSE') line.say('CLOSE', name);
    return { events, ms: Date.now() - from, end: said ? said[0] === 'EOSE' ? 'EOSE' : `${said[0]} ${quoted(said[2])}` : 'silence' };
  }
}
/** Leaves something there. What the relay answers, or null for nothing. */
async function leave(line, event) {
  line.say('EVENT', event);
  const said = await line.hear(words => words[0] === 'OK' && words[1] === event.id);
  if (said && said[2] !== true && await known(line, said[3])) return leave(line, event);
  return said && { taken: said[2] === true, why: String(said[3] ?? '') };
}
const answer = said => !said ? 'no answer' : (said.taken ? 'taken' : 'refused') + (said.why ? ' ' + quoted(said.why) : '');

// ————— the app on a device —————

/** What goes over one line of a page, for the report. */
function listen(ws) {
  const line = { address: ws.url().replace(/\/$/, ''), from: Date.now(), all: [], ended: false };
  const note = who => ({ payload }) => {
    let said; try { said = JSON.parse(String(payload)); } catch { said = ['(no JSON)']; }
    line.all.push({ who, at: Date.now() - line.from, said, size: String(payload).length });
  };
  ws.on('framesent', note('app'));
  ws.on('framereceived', note('relay'));
  ws.on('close', () => { line.ended = true; });
  ws.on('socketerror', error => { line.error = String(error); });
  return line;
}
/** What a visit to a relay was, in one line. */
function visit(line) {
  const sent = line.all.filter(m => m.who === 'app' && m.said[0] === 'EVENT'), took = [], said = [];
  for (const one of sent) {
    const ok = line.all.find(m => m.who === 'relay' && m.said[0] === 'OK' && m.said[1] === one.said[1].id);
    if (ok) took.push(ok.at - one.at);
    if (!ok) said.push('no answer to a part');
    else if (ok.said[2] !== true || ok.said[3]) said.push(`${ok.said[2] === true ? 'taken' : 'refused'} ${quoted(ok.said[3])}`);
  }
  for (const m of line.all) if (m.who === 'relay' && !['OK', 'EVENT', 'EOSE'].includes(m.said[0])) said.push(`${quoted(m.said[0]).slice(1, -1)} ${quoted(m.said.slice(1).filter(word => typeof word === 'string').join(' '))}`);
  const asked = line.all.filter(m => m.who === 'app' && m.said[0] === 'REQ').length, came = line.all.filter(m => m.who === 'relay' && m.said[0] === 'EVENT');
  const first = line.all.find(m => m.who === 'app');
  return [
    first ? `line open after ${first.at} ms` : 'no line' + (line.error ? ` (${quoted(line.error)})` : ''),
    `${count(asked, 'question')}, ${count(came.length, 'part')} came` + (came.length ? ` (largest ${most(came.map(m => m.size))} characters)` : ''),
    `${count(sent.length, 'part')} sent` + (sent.length ? ` (largest ${most(sent.map(m => m.size))} characters, each answered after ${middle(took)} ms, ${most(took)} at most)` : ''),
    ...said.length ? ['it said ' + times(said)] : [],
  ].join(' · ');
}

/** A page with the app's rules in it, and what the classic app has stored beside it. With `only` it reaches one relay and no other. */
async function device(browser, origin, { stored = {}, only = null } = {}) {
  const context = await browser.newContext({ serviceWorkers: 'block', timezoneId: 'UTC' }), page = await context.newPage(), lines = [], errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('websocket', ws => lines.push(listen(ws)));
  if (only) await context.routeWebSocket(url => !String(url).startsWith(only), ws => ws.close({ code: 1001, reason: 'left out here' }));
  await page.goto(origin + '/exercises/tests/platform/');
  await page.waitForFunction(() => document.getElementById('state').textContent !== 'loading');
  const run = (what, a = '', b = '') => page.evaluate(([what, a, b]) => globalThis.__probe.run(what, a, b), [what, a, b]);
  await page.evaluate(stored => {
    for (const [key, value] of Object.entries(stored)) localStorage.setItem(key, JSON.stringify(value));
    globalThis.__exv2 = { signing: () => import('/exercises/shell/sign.js') };
  }, stored);
  await run('app.relays');
  const card = async () => (await run('relays.card')).split('\n');
  return {
    context, page, run, card, errors,
    /** Does something, waits until it is through, and says how it went. */
    through: async (what, a = '') => {
      lines.length = 0;
      const from = Date.now();
      await run(what, a);
      while (!(await card()).includes('work none')) {
        if (Date.now() - from > 240_000) throw new Error(what + ' is not through after four minutes');
        await sleep(25);
      }
      const ms = Date.now() - from, rows = (await card()).slice(3);
      return { ms, says: await run('app.message'), rows, visits: lines.map(line => `${nameOf(line.address)}: ${visit(line)}`) };
    },
    /**
     * Waits until every relay has everything, which one that takes a few messages at a time has only after some minutes, and not for one that
     * wants to be left alone for longer. What was said on the way.
     */
    filled: async () => {
      lines.length = 0;
      const from = Date.now(), said = [];
      for (;;) {
        const rows = (await card()).slice(3);
        if (rows.every(row => !/ to go$|a pause$|^\S+ Asking/.test(row) || / a longer pause/.test(row)) || Date.now() - from > 20 * 60_000) break;
        for (const row of rows) if (/ to go$|pause$/.test(row) && said.at(-1) !== row) said.push(row);
        await sleep(200);
      }
      return { ms: Date.now() - from, said, rows: (await card()).slice(3), visits: lines.map(line => `${nameOf(line.address)}: ${visit(line)}`) };
    },
    /** What goes over the lines once something was done, with no tap on anything that syncs. */
    byItself: async (relays, what) => {
      lines.length = 0;
      await what();
      for (const until = Date.now() + 60_000; Date.now() < until && !(lines.length >= relays && lines.every(line => line.ended)); await sleep(50));
      return lines.map(line => `${nameOf(line.address)}: ${visit(line)}`);
    },
    stored: () => page.evaluate(() => Object.fromEntries(['log', 'deleted', 'prefs', 'wlog'].map(key => [key, localStorage.getItem('exv2.data.' + key)]))),
    sets: async () => Number(await run('app.logged')),
  };
}
function tell(what, went) {
  say(`${what}: "${went.says}" after ${went.ms} ms`);
  for (const row of went.rows) say('    ' + row);
  for (const visit of went.visits) say('      ' + visit);
}

/** A made-up log: 150 sets in most months, and where it is one of more than a year one month with 4,000, which is more than anybody logs. */
async function madeUp(now) {
  const { EXERCISES } = await import(pathToFileURL(path.join(REPO, 'js', 'data.js')));
  let seed = 20270101;
  const chance = n => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return (seed >>> 8) % n; };
  const one = () => EXERCISES[chance(EXERCISES.length)].id, day = t => new Date(t).toISOString().slice(0, 10);
  const log = [], wlog = new Map(), prefs = {};
  for (let month = months; month >= 1; month--) {
    const sets = month === 12 && months > 12 ? 4000 : 150;
    for (let i = 0; i < sets; i++) {
      const t = now - month * 30 * DAY + Math.floor(i * 29 * DAY / sets) + chance(1000);
      log.push({ t, d: day(t), ex: one(), mode: 'reps', v: 5 + chance(20), ...chance(2) ? { w: 2.5 * (1 + chance(40)) } : {} });
    }
    for (let i = 0; i < 5; i++) {
      const t = now - month * 30 * DAY + chance(29 * 24) * 3_600_000, ex = one(), from = 2.5 * (1 + chance(40));
      wlog.set(ex + day(t), { t, d: day(t), ex, from, to: from + 2.5 });
      prefs[ex] = { weight: from + 2.5, _ts: t };
    }
  }
  return { 'exercises.v': 1, 'exercises.log': log, 'exercises.wlog': [...wlog.values()].sort((a, b) => a.t - b.t), 'exercises.prefs': prefs };
}

async function theApp(browsers, origin, addresses) {
  const [chrome, other] = browsers, stored = await madeUp(Date.now());
  const phone = await device(chrome, origin, { stored }), proposed = (await phone.card()).slice(3).map(row => 'wss://' + row.split(' ')[0]);
  // The relays of the tests' own take the place of those that the app proposes.
  for (const address of addresses) if (!proposed.includes(address)) await phone.run('relays.add', address);
  for (const address of proposed) if (!addresses.includes(address)) await phone.run('relays.remove', address);
  say(`\n## The app on two devices, in ${browsers.map(b => b.browserType().name()).join(' and ')}\n`);
  say(`A made-up log of ${stored['exercises.log'].length} sets, ${stored['exercises.wlog'].length} weight changes and ${Object.keys(stored['exercises.prefs']).length} preferences.\n`);
  tell('The first device starts', await phone.through('relays.start'));
  if ((await phone.card())[0] === 'setup') { await phone.context.close(); return null; }
  await phone.run('relays.code');
  const [code] = (await phone.run('relays.invite')).split('\n');

  const fill = async () => {
    const { ms, said, rows, visits } = await phone.filled();
    if (!said.length) return;
    say(`\nThe rest goes out by itself, and that takes ${Math.round(ms / 1000)} seconds:`);
    for (const row of said) say('    ' + row);
    for (const visit of visits) say('      ' + visit);
    for (const row of rows) say('    ' + row);
  };
  await fill();

  const mac = await device(other, origin);
  tell('\nThe second one joins', await mac.through('relays.join', code));
  say(`    it holds ${await mac.sets()} sets, and ${JSON.stringify(await mac.stored()) === JSON.stringify(await phone.stored()) ? 'the same to the character' : 'NOT THE SAME'}`);
  await mac.run('app.log', 'squat', '2');
  tell('\nTwo sets logged on the second one, which syncs', await mac.through('relays.sync'));
  tell('\nThe first one syncs', await phone.through('relays.sync'));

  const relays = (await phone.card()).slice(3).map(row => row.split(' ')[0]);
  say('\nA set is logged, and goes out by itself a moment later:');
  for (let i = 0; i < 2; i++) for (const visit of await phone.byItself(relays.length, () => phone.run('app.log', 'plank', '1'))) say('      ' + visit);

  say('\nA set and "Sync now", eight times over with no pause:');
  const took = [], rows = [];
  for (let i = 0; i < 8; i++) {
    await phone.run('app.log', 'plank', '1');
    const went = await phone.through('relays.sync');
    took.push(went.ms);
    rows.push(...went.rows);
  }
  say(`    ${middle(took)} ms in the middle, ${most(took)} at most. ${times(rows)}`);

  const sets = await phone.sets();
  await fill();
  await alone(chrome, origin, relays, code, sets);
  for (const { name, errors } of [{ name: 'first', errors: phone.errors }, { name: 'second', errors: mac.errors }]) if (errors.length) say(`The ${name} page reported ${quoted(errors.join(' | '))}`);
  await phone.context.close();
  await mac.context.close();
  return code;
}

/** Another device, once for each relay, which reaches that one and no other. */
async function alone(browser, origin, relays, code, sets) {
  say('\nAnother device that reaches only one of them:');
  for (const relay of relays) {
    const one = await device(browser, origin, { only: (relay.includes('://') ? '' : 'wss://') + relay });
    const went = await one.through('relays.join', code);
    say(`    ${nameOf(relay)} alone: "${went.says}" after ${went.ms} ms, ${await one.sets()} sets` + (sets === null ? '' : ` of ${sets}`));
    for (const visit of went.visits) say('      ' + visit);
    await one.context.close();
  }
}

// ————— single messages —————

/** What a relay says of itself (NIP-11). */
async function itself(address) {
  say(`\n### ${nameOf(address)} of itself\n`);
  try {
    const answered = await fetch(address.replace(/^ws/, 'http'), { headers: { accept: 'application/nostr+json' }, signal: AbortSignal.timeout(10_000) });
    const of = await answered.json();
    for (const key of ['name', 'software', 'version', 'supported_nips', 'limitation', 'retention', 'fees', 'payments_url', 'posting_policy', 'terms_of_service']) {
      if (of[key] !== undefined && of[key] !== '') say(`    ${key}: ${quoted(JSON.stringify(of[key]), 900).slice(1, -1).replace(/\\"/g, '"')}`);
    }
  } catch (e) {
    say(`    nothing (${quoted(e.cause?.code || e.message)})`);
  }
}

const KIND = 30078;
async function singles(address) {
  const slowly = SLOW.includes(address);
  say(`\n### ${nameOf(address)}, one message at a time${slowly ? ', each fifteen seconds after the one before' : ''}\n`);
  const secret = new Uint8Array(crypto.randomBytes(32)), author = hex(schnorr.getPublicKey(secret));
  // A relay that heeds it (NIP-40) drops what is left of this by itself after a week.
  const now = Math.floor(Date.now() / 1000), gone = ['expiration', String(now + 7 * 86_400)];
  const made = (name, at, letters, kind = KIND) => signed(secret, { at, kind, tags: [['d', name], gone], content: crypto.randomBytes(Math.ceil(letters * 3 / 4)).toString('base64').slice(0, letters) });
  const word = () => hex(crypto.randomBytes(16));
  // What the app has left there a moment ago counts as well.
  if (slowly) await sleep(70_000);
  let line = await openAtLast(address, secret);
  const put = async event => { if (slowly) await sleep(15_000); return leave(line, event); };
  say(`    The line is open after ${line.opened} ms.`);
  const unasked = [];
  for (let said; (said = await line.hear(() => true, 1500));) unasked.push(`${quoted(said[0]).slice(1, -1)} ${quoted(said[1])}`);
  say(`    Unasked it says ${unasked.length ? unasked.join(', ') : 'nothing'}.`);

  // Larger and larger, always under the same name, so that it keeps one of them.
  const large = word();
  for (const [i, letters] of [16_000, 60_000, 68_000, 131_000, 262_000].entries()) {
    const said = await put(await made(large, now - 100 + i, letters));
    say(`    ${letters} characters: ${answer(said)}`);
    if (said?.taken) continue;
    const notices = line.heard.splice(0).map(words => quoted(words.join(' ')));
    say(`      ${notices.length ? 'it said ' + times(notices) + ', and ' : ''}${line.ended === null ? 'the line is still open' : 'the line has ended: ' + quoted(line.ended)}`);
    if (line.ended !== null) line = await openAtLast(address, secret);
    break;
  }

  // Two under one name.
  const name = word(), [first, second] = [await made(name, now - 50, 100), await made(name, now - 40, 100)];
  say(`    The newer of two: ${answer(await put(second))}, and then the older: ${answer(await put(first))}`);
  say(`    The same once more: ${answer(await put(second))}`);
  const held = async what => { const { events, end } = await ask(line, { kinds: [KIND], authors: [author], ...what }); return { events, end }; };
  say(`    It hands out ${(await held({ '#d': [name] })).events.map(e => e.id === second.id ? 'the newer' : e.id === first.id ? 'the older' : 'something else').join(' and ') || 'neither'}.`);
  const twins = (await Promise.all([1, 2].map(() => made(word(), now - 30, 100)))).slice(0, 1);
  const twin = await signed(secret, { at: now - 30, kind: KIND, tags: twins[0].tags, content: 'another' });
  const both = [answer(await put(twins[0])), answer(await put(twin))], [kept] = (await held({ '#d': [twin.tags[0][1]] })).events;
  say(`    Two of one second: ${both.join(', then ')}. It keeps the one with the ${!kept ? '(neither)' : kept.id === [twins[0].id, twin.id].sort()[0] ? 'smaller' : 'larger'} id, which came ${kept?.id === twin.id ? 'second' : 'first'}.`);

  // Thirty at once.
  if (!slowly) {
    const many = await Promise.all(Array.from({ length: 30 }, (_, i) => made(word(), now - 29 + i, 200)));
    const from = Date.now();
    for (const event of many) line.say('EVENT', event);
    const said = [];
    for (const event of many) {
      const ok = await line.hear(words => words[0] === 'OK' && words[1] === event.id, Math.max(100, from + 15_000 - Date.now()));
      said.push(answer(ok && { taken: ok[2] === true, why: String(ok[3] ?? '') }));
    }
    say(`    30 at once: ${times(said)}, after ${Date.now() - from} ms`);
  }

  // What it hands out, and how much at a time.
  await sleep(500);
  for (const [what, filter] of [['all', {}], ['500 at most', { limit: 500 }], ['5,000 at most', { limit: 5000 }], ['10 at most', { limit: 10 }], ['five seconds of them', { since: now - 20, until: now - 16 }]]) {
    const { events, ms, end } = await ask(line, { kinds: [KIND], authors: [author], ...filter });
    const at = events.map(e => e.created_at), falls = at.every((t, i) => !i || at[i - 1] >= t);
    say(`    Asked for ${what}: ${events.length}, ${falls ? 'the newest first' : 'in no order of time'}, from ${at.length ? now - Math.max(...at) : '-'} to ${at.length ? now - Math.min(...at) : '-'} seconds old, ${end} after ${ms} ms`);
  }
  await forget(line, secret, '    ');
  line.close();
}

/** Asks a relay to delete all that one key has left there (NIP-09), and looks whether it has. */
async function forget(line, secret, indent) {
  const author = hex(schnorr.getPublicKey(secret)), before = (await ask(line, { kinds: [KIND], authors: [author], limit: 500 })).events;
  const places = before.map(e => ['a', `${KIND}:${author}:${e.tags.find(tag => tag[0] === 'd')[1]}`]);
  const said = await leave(line, await signed(secret, { at: Math.floor(Date.now() / 1000) + 2, kind: 5, tags: [...places, ['k', String(KIND)]], content: '' }));
  await sleep(1000);
  const left = (await ask(line, { kinds: [KIND], authors: [author], limit: 500 })).events.length;
  say(`${indent}Asked to delete the ${before.length} that it holds: ${answer(said)}. ${left} are left.`);
}

// ————— all of it —————

(async () => {
  ({ schnorr } = await import(pathToFileURL(path.join(REPO, 'shell', 'vendor', 'noble-secp256k1.js'))));
  if (!fs.existsSync(path.join(REPO, 'platform', 'probe', 'build', 'dist', 'wasmJs', 'productionExecutable', 'probe.mjs'))) throw new Error('the probe is not built: ./gradlew -Pexercises.withoutCompose :platform:probe:wasmJsBrowserDistribution');
  const child = spawn(process.execPath, [path.join(REPO, 'tests', 'server.mjs'), REPO, '0'], { stdio: ['ignore', 'pipe', 'inherit'] });
  const origin = await new Promise((resolve, reject) => {
    child.stdout.once('data', told => resolve(String(told).match(/http:\/\/localhost:\d+/)[0]));
    child.once('exit', code => reject(new Error('tests/server.mjs stopped with code ' + code)));
  });
  const browsers = [], own = [];
  try {
    browsers.push(await chromium.launch());
    browsers.push(fs.existsSync(webkit.executablePath()) ? await webkit.launch() : await chromium.launch());
    let addresses;
    if (really) {
      // Those that the app proposes, as it says itself.
      await fetch(origin + '/__connect?to=' + encodeURIComponent('wss:'));
      const asks = await device(browsers[0], origin);
      addresses = (await asks.card()).slice(3).map(row => 'wss://' + row.split(' ')[0]);
      await asks.context.close();
    } else {
      const { startRelay } = require('./relay.cjs');
      own.push(await startRelay({ aMinute: 6, callsAMinute: 9 }), await startRelay({ largest: 300_000 }), await startRelay({ signIn: true, largest: 100_000 }));
      SLOW.push(own[0].address);
      addresses = own.map(relay => relay.address);
      await fetch(origin + '/__connect?to=' + encodeURIComponent(addresses.join(' ')));
    }
    say(`# ${really ? 'Real relays' : 'Relays of the tests\' own'}, ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`);
    say(`\n${addresses.map(nameOf).join(', ')}`);
    // Of the tests' own the first one stands in for that one, and is called whatever name is given.
    const callThem = async () => { for (const address of addresses) if (called.length && (called.includes(nameOf(address)) || address === own[0]?.address)) await calls(address, browsers[0], origin); };

    if (after) {
      const code = after.replace(/^.*#/, ''), key = signingKey(code), author = hex(schnorr.getPublicKey(key));
      await alone(browsers[0], origin, addresses.map(a => really ? nameOf(a) : a), code, null);
      for (const address of addresses) {
        say();
        try {
          const line = await openAtLast(address, key), { events, end } = await ask(line, { kinds: [KIND], authors: [author], limit: 500 }), at = events.map(e => e.created_at);
          say(`${nameOf(address)} holds ${events.length} parts (${end}), made between ${at.length ? [Math.min(...at), Math.max(...at)].map(t => new Date(t * 1000).toISOString().slice(0, 16)).join(' and ') : '-'}.`);
          if (clear) await forget(line, key, '');
          line.close();
        } catch (e) { say(`${nameOf(address)}: ${quoted(e.message)}`); }
      }
      await callThem();
      return;
    }
    for (const address of addresses) await itself(address);
    const code = await theApp(browsers, origin, addresses);
    if (single?.[0] !== 'none') say('\n## One message at a time');
    for (const address of addresses) {
      if (single && !single.includes(nameOf(address))) continue;
      try { await singles(address); } catch (e) { say(`    It ends here: ${quoted(e.message)}`); }
    }
    await callThem();
    if (code) say(`\nThis log is left there. To look at it again: --after ${code}`);
  } finally {
    for (const browser of browsers) await browser.close();
    for (const relay of own) await relay.gone();
    child.kill();
  }
})().catch(e => { console.error(e); process.exit(1); });
