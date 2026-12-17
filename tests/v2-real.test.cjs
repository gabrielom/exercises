// The real Compose build, run in Chromium against tests/server.mjs. It wraps
// the shell as it is now around the app files committed in v2/, so it also
// works where Compose cannot be compiled.
//
//   node tests/server.mjs &
//   node tests/v2-real.test.cjs [folder for screenshots]
//
// What it can say: the app starts under the page's content security policy,
// asks nothing of any other site, draws, decodes the figures with their
// transparency, scrolls, takes text, and runs the timer. What it cannot say is
// how fast any of that is on a phone: headless Chromium draws in software.

const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const REPO = path.resolve(__dirname, '..');
const BASE = process.env.BASE || 'http://localhost:8765';
const V2 = BASE + '/exercises/v2/';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'exv2-real-'));
const SHOTS = process.argv[2] ? path.resolve(process.argv[2]) : '';

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok });
  console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (detail !== '' ? '  [' + detail + ']' : ''));
}
const ctl = p => fetch(BASE + p).then(r => r.text());
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(page, fn, arg, timeout = 60000) {
  const end = Date.now() + timeout;
  for (;;) {
    let ok = false;
    try { ok = await page.evaluate(fn, arg); } catch { /* navigating */ }
    if (ok) return;
    if (Date.now() > end) throw new Error('timed out waiting for: ' + String(fn).slice(0, 160));
    await sleep(80);
  }
}
const started = page => until(page, () => document.getElementById('splash').hidden || !!globalThis.__exv2.failed);
const shellOf = page => page.evaluate(() => {
  const s = globalThis.__exv2;
  return { release: s.release && s.release.id, controlled: s.controlled, install: s.install, marks: s.marks, errors: s.errors, failed: s.failed || null, values: s.values };
});
const shot = async (page, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); } };

// Compose mirrors its buttons into the page for assistive technology. Their
// boxes say where on the canvas each one is drawn; the click itself goes to the
// canvas, as a finger's would.
async function press(page, name) {
  const box = await page.getByRole('button', { name, exact: true }).boundingBox();
  if (!box) throw new Error('no button named ' + name);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

(async () => {
  if (!fs.existsSync(path.join(REPO, 'v2', 'app', 'app.wasm'))) {
    console.error('There is no built app in v2/. Build it, or pull the commit the "v2 build" workflow made.');
    process.exit(2);
  }
  const out = path.join(TMP, 'v2');
  execFileSync('node', [path.join(REPO, 'tools', 'assemble-v2.mjs'), '--prebuilt', 'v2', '--quick', '--out', out], { stdio: 'pipe' });
  const release = JSON.parse(fs.readFileSync(path.join(out, 'release.json'), 'utf8'));
  await ctl('/__root?to=' + encodeURIComponent(REPO));
  await ctl('/__v2?to=' + encodeURIComponent(out));
  for (const p of ['/__dead?on=0', '/__slow?ms=0', '/__tamper?path=']) await ctl(p);

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errors = [], foreign = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('request', r => { if (!r.url().startsWith(BASE) && !/^(data|blob|about):/.test(r.url())) foreign.push(r.url()); });

  // ————— first install —————
  await page.goto(V2);
  await started(page);
  let s = await shellOf(page);
  check('the app starts', !s.failed && s.marks.ready > 0, s.failed ? s.failed.title + ' · ' + s.failed.detail : 'ready at ' + s.marks.ready + ' ms');
  if (s.failed) { await browser.close(); process.exit(1); }
  check('first install stored every start file and v2\'s worker answers', s.install && s.install.files === Object.keys(release.files).length && s.controlled);
  await until(page, () => !!globalThis.__exv2.values['app.density']);
  s = await shellOf(page);
  check('the bundled font loaded', s.values['app.fontMs'] >= 0 && !s.values['app.fontError'], s.values['app.fontMs'] + ' ms');
  check('Compose draws at the screen\'s pixel density', s.values['app.density'].compose === 2 && s.values['app.density'].devicePixelRatio === 2);
  // Compose fills in its accessibility tree a moment after the first frame.
  await page.getByRole('button', { name: 'Scroll test', exact: true }).waitFor({ state: 'attached', timeout: 10000 }).catch(() => {});
  const buttons = await page.getByRole('button').allTextContents();
  check('its buttons are exposed to assistive technology', ['Timer 10 s', 'Load all', 'Scroll test'].every(b => buttons.includes(b)), buttons.join(' | '));
  await sleep(500);
  await shot(page, '1-started');

  // ————— figures —————
  await press(page, 'Load all');
  await until(page, () => { const f = globalThis.__exv2.values.figures; return f && f.loadAllMs > 0; }, null, 120000);
  let f = (await shellOf(page)).values.figures;
  check('all 122 figures decode', f.decoded === 122 && f.failed === 0, JSON.stringify(f));
  check('every figure keeps its transparent background', f.transparentCorners === 122);
  await shot(page, '2-figures');

  // ————— scrolling —————
  await press(page, 'Scroll test');
  await until(page, () => !!globalThis.__exv2.values.scroll, null, 90000);
  const sc = (await shellOf(page)).values.scroll;
  check('the scroll test runs to the end of the grid and back', sc.frames > 50 && sc.p50 > 0, JSON.stringify(sc));

  // ————— text —————
  // The text field has no name of its own; it is left of the timer button.
  const timer = await page.getByRole('button', { name: 'Timer 10 s', exact: true }).boundingBox();
  await page.mouse.click(timer.x / 2, timer.y + timer.height / 2);
  await page.keyboard.type('hello');
  await until(page, () => (globalThis.__exv2.values.text || {}).typed === 5, null, 10000).catch(() => {});
  check('typing reaches the text field', ((await shellOf(page)).values.text || {}).typed === 5, JSON.stringify((await shellOf(page)).values.text));
  await shot(page, '3-typed');

  // ————— timer —————
  await press(page, 'Timer 10 s');
  await until(page, () => !!globalThis.__exv2.values.timer, null, 20000);
  const t = (await shellOf(page)).values.timer;
  check('the 10 second timer ends on time', Math.abs(t.lateMs) <= 150, JSON.stringify(t));
  check('sound was allowed to start from the tap', t.audioStarted === true, 'chime played: ' + t.chimePlayed + ', wake lock: ' + t.wakeLock);

  // ————— start again, from the device, with no network —————
  await ctl('/__dead?on=1');
  const again = await ctx.newPage();
  again.on('pageerror', e => errors.push(String(e)));
  await again.goto(V2);
  await started(again);
  const o = await shellOf(again);
  check('with no network it starts from the device', !o.failed && !o.install && o.controlled, 'ready at ' + o.marks.ready + ' ms');
  await ctl('/__dead?on=0');

  s = await shellOf(page);
  check('the content security policy stopped nothing', !s.errors.some(e => /content security policy/.test(e)) && !o.errors.some(e => /content security policy/.test(e)), s.errors.concat(o.errors).join(' | '));
  check('no errors in the page or the shell', errors.length === 0 && s.errors.length === 0 && o.errors.length === 0, errors.concat(s.errors, o.errors).join(' | '));
  check('no request left the origin', foreign.length === 0, foreign.join(' '));

  await browser.close();
  await ctl('/__v2?to=');
  fs.rmSync(TMP, { recursive: true, force: true });
  const bad = results.filter(r => !r.ok);
  console.log(`\n${results.length - bad.length} of ${results.length} checks pass` + (bad.length ? '\nFAILED:\n  ' + bad.map(r => r.name).join('\n  ') : ''));
  process.exit(bad.length ? 1 : 0);
})().catch(async e => { console.error('CRASH', e); await ctl('/__dead?on=0'); await ctl('/__v2?to='); process.exit(2); });
