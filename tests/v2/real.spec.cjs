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
  expect.soft(f, 'all figures decode, each with its transparent background').toMatchObject({ listed: figures, decoded: figures, failed: 0, transparentCorners: figures });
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

  // ————— the Diagnostics screen, with what the app measured —————
  await page.click('#openPanel');
  await until(page, () => /Files of v2/.test(document.getElementById('panel').textContent));
  const panel = await page.evaluate(() => document.getElementById('panel').innerText);
  expect.soft(panel, 'the gate reads the app\'s scroll test').toMatch(/% of \d+ frames · 95 in 100 took/);
  expect.soft(panel, 'the page counted the frames of the scroll test itself').toMatch(/Counted by the page: \d+ frames/);
  expect.soft(panel, 'and names the compiled code it keeps').toMatch(/Compiled code kept for the next start\s*app\.wasm, skiko\.wasm/);
  await shot('4-diagnostics');
  await page.click('#closePanel');

  // ————— start again, from the device, with no network —————
  await until(page, () => !!globalThis.__exv2.figuresStored);
  await server.ctl('/__dead?on=1');
  const again = await context.newPage();
  await again.goto(server.v2);
  await started(again);
  const o = await shellOf(again);
  expect.soft(o, 'with no network it starts from the device').toMatchObject({ failed: null, install: null, controlled: true });
  await server.ctl('/__dead?on=0');

  s = await shellOf(page);
  expect.soft(s.errors.concat(o.errors), 'no errors in the shell, and the content security policy stopped nothing').toEqual([]);
  expect.soft(seen.errors, 'no page errors').toEqual([]);
  expect.soft(seen.foreign, 'no request left the origin').toEqual([]);
});

// Chromium keeps compiled WebAssembly between starts only for a response that
// is the server's own and is served again from the address it came from
// (docs/rewrite/M0.md, "Compiled code"). The shell keeps such a response for
// each of the two modules. This reads V8's own account of whether it got its
// code back:
//   v8.wasm.cachedModule      V8 handed compiled code to the browser to keep
//   v8.wasm.moduleCacheHit    V8 got compiled code back instead of compiling
test('Chromium gets its compiled code back at the next start', async ({ playwright, server, tmp }) => {
  test.setTimeout(300_000);
  const real = realBuild(tmp);
  await server.serve(real);
  // A profile in memory never gets compiled code back, so this one is a folder.
  const profile = fs.mkdtempSync(path.join(tmp, 'profile-'));
  const context = await playwright.chromium.launchPersistentContext(profile, { viewport: { width: 390, height: 844 } });
  const launches = [];
  try {
    for (let i = 0; i < 4; i++) {
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      const events = [];
      cdp.on('Tracing.dataCollected', d => events.push(...d.value));
      const traced = new Promise(r => cdp.once('Tracing.tracingComplete', r));
      await cdp.send('Tracing.start', { categories: 'disabled-by-default-devtools.timeline,v8.wasm', transferMode: 'ReportEvents' });
      await page.goto(server.v2);
      await started(page);
      const state = await shellOf(page);
      expect(state.failed, 'launch ' + (i + 1) + ' starts').toBeNull();
      if (i === 0) {
        // The scroll test gives V8 a reason to optimise the code it will then offer to keep.
        await press(page, 'Scroll test');
        await until(page, () => !!globalThis.__exv2.values.scroll, null, 90000);
      }
      await sleep(5000);                                          // optimised code is offered to the cache a while after the start
      await cdp.send('Tracing.end');
      await traced;
      const hits = events.filter(e => e.name === 'v8.wasm.moduleCacheHit');
      launches.push({
        readyMs: state.marks.ready, importMs: state.marks.imported - state.marks.import,
        written: events.filter(e => e.name === 'v8.wasm.cachedModule').length, hits: hits.length,
      });
      await page.close();
    }
  } finally {
    await context.close();
  }
  test.info().annotations.push({ type: 'launches', description: JSON.stringify(launches) });
  console.log('compiled code, launch by launch: ' + JSON.stringify(launches));
  expect.soft(launches[0].hits, 'the first start has nothing to get back').toBe(0);
  expect.soft(launches.slice(0, 2).some(l => l.written > 0), 'V8 hands compiled code to the browser to keep').toBe(true);
  for (const [i, l] of launches.slice(2).entries()) {
    expect.soft(l.hits, `start ${i + 3} gets compiled code back for both modules`).toBe(2);
  }
});
