// The real Compose build, in Chromium. It wraps the shell as it is now around
// the app files committed in v2/, so it also runs where Compose cannot be
// compiled.
//
// What it can say: the app starts under the page's content security policy,
// asks nothing of any other site, draws, decodes the figures with their
// transparency, scrolls, takes text, runs the timer, and gets its compiled code
// back from Chromium at the next start. What it cannot say is how fast any of
// that is on a phone: headless Chromium draws in software.
//
// Only Chromium: the test browsers for WebKit have no graphics to draw the app with.

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { test, expect, REPO, sleep, until } = require('./support.cjs');

test.use({ deviceScaleFactor: 2 });
test.skip(({ browserName }) => browserName !== 'chromium', 'the real app is run in Chromium only');
test.skip(() => !fs.existsSync(path.join(REPO, 'v2', 'release.json')), 'there is no built app in v2/: build it, or pull the commit the "v2 build" workflow made');

// The shell as it is now around the committed app.
function realBuild(tmp) {
  const out = path.join(tmp, 'v2-real');
  if (!fs.existsSync(out)) execFileSync(process.execPath, [path.join(REPO, 'tools', 'assemble-v2.mjs'), '--prebuilt', 'v2', '--quick', '--out', out], { stdio: 'pipe' });
  return { dir: out, release: JSON.parse(fs.readFileSync(path.join(out, 'release.json'), 'utf8')) };
}

const started = page => until(page, () => document.getElementById('splash').hidden || !!globalThis.__exv2.failed, null, 60000);
const shellOf = page => page.evaluate(() => {
  const s = globalThis.__exv2;
  return { release: s.release && s.release.id, controlled: s.controlled, install: s.install, marks: s.marks, errors: s.errors, failed: s.failed || null, values: s.values };
});

// Compose mirrors its buttons into the page for assistive technology. Their
// boxes say where on the canvas each one is drawn; the click itself goes to the
// canvas, as a finger's would.
async function press(page, name) {
  const box = await page.getByRole('button', { name, exact: true }).boundingBox();
  if (!box) throw new Error('no button named ' + name);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

test('the real app installs, draws, decodes, scrolls, takes text, runs the timer, and starts again with no network', async ({ context, page, server, seen, tmp }, info) => {
  test.setTimeout(300_000);
  const real = realBuild(tmp);
  await server.serve(real);
  const shot = async name => info.attach(name, { body: await page.screenshot(), contentType: 'image/png' });

  // ————— first install —————
  await page.goto(server.v2);
  await started(page);
  let s = await shellOf(page);
  expect(s.failed, 'the app starts').toBeNull();
  expect.soft(s.install, 'the first install stored every start file').toMatchObject({ first: true, files: Object.keys(real.release.files).length, whole: 2 });
  expect.soft(s.controlled, 'and v2\'s worker answers').toBe(true);
  await until(page, () => !!globalThis.__exv2.values['app.density']);
  s = await shellOf(page);
  expect.soft(s.values['app.fontMs'] >= 0 && !s.values['app.fontError'], 'the bundled font loaded').toBe(true);
  expect.soft(s.values['app.density'], 'Compose draws at the screen\'s pixel density').toEqual({ compose: 2, devicePixelRatio: 2 });
  // Compose fills in its accessibility tree a moment after the first frame.
  await page.getByRole('button', { name: 'Scroll test', exact: true }).waitFor({ state: 'attached', timeout: 10000 }).catch(() => {});
  const buttons = await page.getByRole('button').allTextContents();
  expect.soft(['Timer 10 s', 'Load all', 'Scroll test'].every(b => buttons.includes(b)), 'its buttons are exposed to assistive technology: ' + buttons.join(' | ')).toBe(true);
  await sleep(500);
  await shot('1-started');

  // ————— figures —————
  await press(page, 'Load all');
  await until(page, () => { const f = globalThis.__exv2.values.figures; return f && f.loadAllMs > 0; }, null, 120000);
  const f = (await shellOf(page)).values.figures;
  const figures = Object.keys(real.release.figures.files).length;
  expect.soft(Object.keys((real.release.thumbs || {}).files || {}).length, 'the build lists a thumbnail for every figure').toBe(figures);
  // The grid shows the thumbnails, 320 pixels square: a sixth of the memory the figures took (docs/rewrite/M0.md).
  expect.soft(f, 'every exercise gets its picture in the grid, a thumbnail, with its transparent background')
    .toMatchObject({ listed: figures, decoded: figures, thumbnails: figures, failed: 0, transparentCorners: figures, decodedBytes: figures * 320 * 320 * 4 });
  await shot('2-figures');

  // ————— scrolling —————
  await press(page, 'Scroll test');
  await until(page, () => !!globalThis.__exv2.values.scroll, null, 90000);
  const sc = (await shellOf(page)).values.scroll;
  expect.soft(sc.frames > 50 && sc.p50 > 0, 'the scroll test runs to the end of the grid and back: ' + JSON.stringify(sc)).toBe(true);

  // ————— text —————
  // The text field has no name of its own; it is left of the timer button.
  const timer = await page.getByRole('button', { name: 'Timer 10 s', exact: true }).boundingBox();
  await page.mouse.click(timer.x / 2, timer.y + timer.height / 2);
  await page.keyboard.type('hello');
  await until(page, () => (globalThis.__exv2.values.text || {}).typed === 5, null, 10000).catch(() => {});
  expect.soft((await shellOf(page)).values.text, 'typing reaches the text field').toEqual({ typed: 5 });
  await shot('3-typed');

  // ————— timer —————
  await press(page, 'Timer 10 s');
  await until(page, () => !!globalThis.__exv2.values.timer, null, 20000);
  const t = (await shellOf(page)).values.timer;
  expect.soft(Math.abs(t.lateMs), 'the 10 second timer ends on time').toBeLessThanOrEqual(150);
  expect.soft(t.audioStarted, 'sound was allowed to start from the tap').toBe(true);

  // ————— one exercise —————
  // The way the gate's fourth check goes with VoiceOver: every tile is a button
  // named after its exercise, and the open exercise has a heading, a named
  // figure, a field named "Reps", a button "Log set", and a line that says how
  // many sets there are, in a place a screen reader announces.
  const first = Object.keys(real.release.figures.files)[0].replace(/\.webp$/, '');
  const title = first.replace(/-/g, ' ');
  const quiet = () => page.evaluate(() => globalThis.__exv2.quiet());
  const tile = page.getByRole('button', { name: title, exact: true });
  expect.soft(await quiet(), 'with the grid on the screen and nothing running, a waiting build may start').toBe(true);
  await press(page, title);
  await until(page, () => !!globalThis.__exv2.values.figure, null, 20000);
  expect.soft((await shellOf(page)).values.figure, 'the open exercise gets its figure at full size').toMatchObject({ width: 768, height: 768 });
  expect.soft(await quiet(), 'an open exercise is not to be interrupted').toBe(false);
  // Compose brings its accessibility tree up to date a moment after the frame.
  const field = page.getByRole('textbox', { name: 'Reps', exact: true });
  await field.waitFor({ state: 'attached', timeout: 10000 }).catch(() => {});
  expect.soft(await page.getByRole('heading', { name: title, exact: true }).count(), 'its name is a heading').toBe(1);
  expect.soft(await page.getByRole('img', { name: 'Figure: ' + title, exact: true }).count(), 'its figure has a name').toBe(1);
  expect.soft(await tile.count(), 'and the grid is not there meanwhile').toBe(0);
  expect.soft(await page.getByText('No set yet', { exact: true }).getAttribute('aria-live', { timeout: 2000 }).catch(() => null), 'the count of sets is where a screen reader announces changes').toBe('polite');
  await shot('4-exercise');

  // Which keyboard a phone brings up is decided by the "inputmode" of the
  // element that takes the typing. HTML knows "numeric" and "decimal" for a
  // number pad, and a browser that reads anything else shows its letters.
  const reps = await field.boundingBox();
  const typing = () => page.evaluate(() => {
    let e = document.activeElement;
    while (e && e.shadowRoot && e.shadowRoot.activeElement) e = e.shadowRoot.activeElement;
    return e && e.isContentEditable ? e.getAttribute('inputmode') || '' : null;
  });
  const intoTheField = async () => {
    await page.mouse.click(reps.x + reps.width / 2, reps.y + reps.height / 2);
    for (let i = 0; i < 80 && (await typing()) === null; i++) await sleep(60);
  };
  await intoTheField();
  expect.soft(['numeric', 'decimal'], 'the field asks the phone for its number pad').toContain(await typing());
  // A count of repetitions is digits and nothing else. The keys come in one
  // breath, as they do from a number pad: a wrong one must not take the
  // digits beside it along.
  await page.keyboard.type('1x2.');
  await expect.soft(field, 'the field holds the digits that were typed, where a screen reader reads them back').toHaveText('12', { timeout: 10000 });
  await press(page, 'Log set');
  const logged = () => page.evaluate(() => globalThis.__exv2.values.logged || null);
  await until(page, () => !!globalThis.__exv2.values.logged, null, 10000).catch(() => {});
  expect.soft(await logged(), 'a set is logged with the digits that were typed').toEqual({ sets: 1, ex: first, v: 12 });
  const said = page.getByText('1 set logged', { exact: true });
  await said.waitFor({ state: 'attached', timeout: 10000 }).catch(() => {});
  expect.soft(await said.getAttribute('aria-live', { timeout: 2000 }).catch(() => null), 'and the app says so where a screen reader hears it').toBe('polite');
  expect.soft(await page.evaluate(() => typeof globalThis.__exv2.persisted), 'the first set asks the browser to keep this site\'s storage').toBe('boolean');

  // Compose puts typed keys into a field at the next frame, and handles a tap
  // the moment it arrives. So a tap that followed the keys within one frame
  // found the field as it was before them: nothing was logged, or the first
  // digit alone. No finger is that quick, but a phone that stalls for a moment
  // hands over keys and tap together. Here they are sent with nothing between
  // them, and each time the whole number has to be logged.
  const cdp = await context.newCDPSession(page);
  const logSet = await page.getByRole('button', { name: 'Log set', exact: true }).boundingBox();
  const at = { x: logSet.x + logSet.width / 2, y: logSet.y + logSet.height / 2 };
  const ROUNDS = 6;
  for (let n = 2; n <= 1 + ROUNDS; n++) {
    await intoTheField();
    const sent = [];
    for (const digit of '34') {
      const key = { key: digit, code: 'Digit' + digit, windowsVirtualKeyCode: digit.charCodeAt(0) };
      sent.push(cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', ...key, text: digit }), cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key }));
    }
    sent.push(cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...at, button: 'left', buttons: 1, clickCount: 1 }));
    sent.push(cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at, button: 'left', clickCount: 1 }));
    await Promise.all(sent);
    await until(page, n => (globalThis.__exv2.values.logged || {}).sets >= n, n, 3000).catch(() => {});
    await sleep(150);                                             // a digit that came too late would be in the field by now
    expect.soft(await logged(), `typed and tapped in one breath, time ${n - 1}: the whole number is logged`).toEqual({ sets: n, ex: first, v: 34 });
    await expect.soft(field, 'and nothing of it is left in the field').toHaveText('', { timeout: 3000 });
    if ((await logged() || {}).sets !== n) break;                 // the rounds after a failed one would say nothing new
  }
  await press(page, 'Back');
  await tile.waitFor({ state: 'attached', timeout: 10000 }).catch(() => {});
  expect.soft(await tile.count(), 'Back leads to the grid again').toBe(1);
  expect.soft(await quiet(), 'where nothing is running').toBe(true);

  // ————— the Diagnostics screen, with what the app measured —————
  await page.click('#openPanel');
  await until(page, () => /Files of v2/.test(document.getElementById('panel').textContent));
  const panel = await page.evaluate(() => document.getElementById('panel').innerText);
  expect.soft(panel, 'the gate reads the app\'s scroll test').toMatch(/% of \d+ frames · 95 in 100 took/);
  expect.soft(panel, 'the page counted the frames of the scroll test itself').toMatch(/Counted by the page: \d+ frames/);
  expect.soft(panel, 'and names the compiled code it keeps').toMatch(/Compiled code kept for the next start\s*app\.wasm, skiko\.wasm/);
  expect.soft(panel, 'the thumbnails and the set that was logged are in what the app measured').toMatch(/Thumbnails decoded\s*\d+ of \d+[\s\S]*Sets logged\s*7 · the last one 34 of ab iso hold/);
  await shot('5-diagnostics');
  await page.click('#closePanel');

  // ————— start again, from the device, with no network —————
  await until(page, () => !!globalThis.__exv2.figuresStored);
  await server.ctl('/__dead?on=1');
  const again = await context.newPage();
  await again.goto(server.v2);
  await started(again);
  const o = await shellOf(again);
  expect.soft(o, 'with no network it starts from the device').toMatchObject({ failed: null, install: null, controlled: true });
  // A report is copied at the end of a round on a device: after the app was
  // closed and opened again, in airplane mode. This visit has measured nothing
  // and cannot reach the host, and still shows what the first one found.
  await again.click('#openPanel');
  await until(again, () => /No network now/.test(document.getElementById('panel').textContent), null, 20000).catch(() => {});
  const later = await again.evaluate(() => document.getElementById('panel').innerText);
  expect.soft(later, 'a later visit still shows the pictures, the scroll test, the timer and the sets')
    .toMatch(/Thumbnails decoded\s*\d+ of \d+ · \d+ ms · all in [\d.]+ s[\s\S]*Scrolling\s*[\d.]+% of \d+ frames[\s\S]*Timer\s*-?[\d.]+ ms late[\s\S]*Sets logged\s*7 · the last one 34 of ab iso hold/);
  expect.soft(later, 'and what the host answered while there was a network').toMatch(/No network now\s*asked [^\n]+\n[\s\S]*app\.wasm/);
  await server.ctl('/__dead?on=0');

  s = await shellOf(page);
  expect.soft(s.errors.concat(o.errors), 'no errors in the shell, and the content security policy stopped nothing').toEqual([]);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
  expect.soft(seen.foreign, 'no request left the origin').toEqual([]);
});

// Chromium keeps compiled WebAssembly between starts only for a response that
// is the server's own and is served again from the address it came from
// (docs/rewrite/M0.md, "Compiled code"). The shell keeps such a response for
// each of the two modules, in the cache exv2-code. Two things are read here.
//
// What the shell does, which is the same on every machine: at every start both
// files reach the page out of exv2-code.
//
// What V8 then does with that, from its own account:
//   v8.wasm.compiledModule    V8 handed a module's compiled code to the browser to keep
//   v8.wasm.moduleCacheHit    V8 got a module's compiled code back instead of compiling
// V8 hands a module's code over when it has optimised a megabyte of it, or two
// seconds after it last finished optimising one of its functions. When that
// is depends on the machine: on GitHub's, V8 has not once handed over the
// app's own module in a launch of up to forty seconds, and here it does so
// within seconds. So what is asked of V8 is what does not depend on that:
// whatever it handed over comes back at the next start, and at least one
// module does. Which modules came back, and how busy V8 was, is printed.
test('Chromium gets its compiled code back at the next start', async ({ playwright, server, tmp }) => {
  test.setTimeout(300_000);
  const MODULES = ['app', 'skiko'];
  const moduleOf = url => (/\/app\/([a-z]+)\.[0-9a-f]{16}\.wasm$/.exec(url || '') || [])[1];
  const real = realBuild(tmp);
  await server.serve(real);
  // A profile in memory never gets compiled code back, so this one is a folder.
  const profile = fs.mkdtempSync(path.join(tmp, 'profile-'));
  const context = await playwright.chromium.launchPersistentContext(profile, { viewport: { width: 390, height: 844 } });
  const launches = [];
  let whole = 0;
  try {
    // Until two starts in a row got both modules back, and four at most.
    for (let i = 0; i < 4 && whole < 2; i++) {
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      const from = {}, back = {}, kept = {}, handed = [];
      let zero = 0;                                               // the first moment the trace knows of
      await cdp.send('Network.enable');
      cdp.on('Network.responseReceived', e => {
        const name = moduleOf(e.response.url);
        if (name) from[name] = (e.response.serviceWorkerResponseSource || 'no worker') + (e.response.cacheStorageCacheName ? ' ' + e.response.cacheStorageCacheName : '');
      });
      // A trace gives its events up only when it ends. It is read twice: once
      // the app is up, for what came back, and before the page closes, for
      // what was handed over. Nothing is handed over in a launch's first two
      // seconds, so nothing falls between the two.
      const begin = () => cdp.send('Tracing.start', { categories: 'devtools.timeline,disabled-by-default-devtools.timeline,v8.wasm', transferMode: 'ReportEvents' });
      const read = async () => {
        const events = [];
        const collect = d => events.push(...d.value);
        cdp.on('Tracing.dataCollected', collect);
        const ended = new Promise(r => cdp.once('Tracing.tracingComplete', r));
        await cdp.send('Tracing.end');
        await ended;
        cdp.off('Tracing.dataCollected', collect);
        events.sort((a, b) => (a.ts || 0) - (b.ts || 0));
        if (!zero) zero = (events.find(e => e.ts) || {}).ts || 0;
        for (const e of events) {
          const name = moduleOf(e.args && e.args.url);
          if (name && e.name === 'v8.wasm.moduleCacheHit') back[name] = true;
          if (name && e.name === 'v8.wasm.compiledModule') {
            kept[name] = true;
            handed.push({ module: name, atS: Math.round((e.ts - zero) / 1e5) / 10 });
          }
          // What the browser made of the last module handed over, in kB.
          if (e.name === 'v8.wasm.cachedModule' && handed.length) handed[handed.length - 1].kB = Math.round(e.args.producedCacheSize / 1000);
        }
        return events;
      };
      await begin();
      await page.goto(server.v2);
      await started(page);
      const state = await shellOf(page);
      expect(state.failed, 'launch ' + (i + 1) + ' starts').toBeNull();
      await read();
      await begin();
      const all = MODULES.every(m => back[m]);
      whole = all ? whole + 1 : 0;
      if (i === 0) {
        // The scroll test gives V8 a reason to optimise the code it will then offer to keep.
        await press(page, 'Scroll test');
        await until(page, () => !!globalThis.__exv2.values.scroll, null, 90000);
      }
      const stay = all ? 1000 : i === 0 ? 8000 : 12000;
      await sleep(stay);
      // How busy V8 and the page were while the launch stayed open: functions
      // optimised, how long before the end the last one was, when each module
      // was handed over, and animation frames the page ran.
      const events = await read();
      const end = events.reduce((latest, e) => Math.max(latest, e.ts || 0), 0);
      const tiered = events.filter(e => e.name === 'wasm.TopTierCompilation');
      await sleep(1500);                                          // what was handed over is on its way to the disk
      launches.push({
        readyMs: state.marks.ready, importMs: state.marks.imported - state.marks.import,
        from, back: Object.keys(back).sort(), stayMs: stay, kept: Object.keys(kept).sort(), handed,
        optimised: tiered.length, quietMs: tiered.length ? Math.round((end - tiered[tiered.length - 1].ts) / 1000) : null,
        frames: events.filter(e => e.name === 'FireAnimationFrame').length,
      });
      await page.close();
    }
  } finally {
    await context.close();
  }
  const said = JSON.stringify(launches);
  test.info().annotations.push({ type: 'launches', description: said });
  console.log('compiled code, launch by launch: ' + said);
  for (const [i, l] of launches.entries()) {
    expect.soft(l.from, `at start ${i + 1} both modules reach the page out of exv2-code, as the server sent them`)
      .toEqual({ app: 'cache-storage exv2-code', skiko: 'cache-storage exv2-code' });
  }
  expect.soft(launches[0].back, 'the first start has nothing to get back').toEqual([]);
  const handed = new Set();
  for (const [i, l] of launches.entries()) {
    if (i) expect.soft(l.back, `start ${i + 1} gets back what V8 handed over before it (${said})`).toEqual(expect.arrayContaining([...handed]));
    for (const m of l.kept) handed.add(m);
  }
  expect.soft(launches[0].kept.length, `V8 hands compiled code over in the first launch (${said})`).toBeGreaterThan(0);
  expect.soft(launches[launches.length - 1].back.length, `and the last start gets some of it back (${said})`).toBeGreaterThan(0);
  if (whole < 2) console.log('compiled code: V8 did not hand over every module on this machine, so not every module came back');
});
