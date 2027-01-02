// A release on a computer of one's own: the zip that tools/release.mjs makes,
// unpacked by Python, served by the little server that Python has, as the
// README in the zip says, and opened by a browser that finds no other host.
//
// Both versions of the app have to run from it with nothing missing, share
// what is logged as they do on the app's own site, have what a browser asks
// of an app before it installs it, and start again once that server is gone.
//
// That the zip holds the right files, and that it comes out the same each
// time, is asked without a browser in tests/release.test.mjs.
//
// Only Chromium: the test browsers for WebKit have no graphics to draw v2 with.

const { test, expect } = require('playwright/test');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test.skip(({ browserName }) => browserName !== 'chromium', 'the real app is run in Chromium only');
test.use({ launchOptions: { args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost'] } });

// Python's server on a port that is free, with a line in its log for each answer.
async function servedByPython(folder) {
  const python = spawn('python3', ['-u', '-m', 'http.server', '0'], { cwd: folder, stdio: ['ignore', 'pipe', 'pipe'] });
  const log = [];
  python.stderr.on('data', text => log.push(...String(text).split('\n').filter(Boolean)));
  const port = await new Promise((resolve, reject) => {
    python.stdout.on('data', text => { const found = /port (\d+)/.exec(text); if (found) resolve(found[1]); });
    python.once('error', reject);
    python.once('exit', code => reject(new Error(`python3 -m http.server ended (${code}): ${log.join(' ')}`)));
  });
  const stop = () => new Promise(resolve => { if (python.exitCode !== null || python.signalCode) resolve(); else { python.once('exit', resolve); python.kill(); } });
  return { address: `http://localhost:${port}/`, log, stop };
}

test('the zip of a release runs from Python\'s own server with no internet: both versions of the app, and again without that server', async ({ context, page }) => {
  const { site, zip } = await import('../../tools/release.mjs');
  const files = site(), release = JSON.parse(new Map(files).get('v2/release.json'));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'exercises-release-'));
  fs.writeFileSync(path.join(tmp, 'release.zip'), zip(files, 'exercises', release.seq));
  execFileSync('python3', ['-I', '-m', 'zipfile', '-e', 'release.zip', '.'], { cwd: tmp });
  const python = await servedByPython(path.join(tmp, 'exercises'));
  const { address } = python;
  const errors = [], elsewhere = [];
  page.on('pageerror', e => errors.push(String(e)));
  context.on('request', request => { if (!request.url().startsWith(address)) elsewhere.push(request.url()); });

  // What each of the two shows, and whether the set that is logged below is ticked.
  const tile = page.locator('.gcard').first();
  const classicShows = async when => expect(tile.locator('.qlog.logged'), `${when}, the classic app shows its grid, with the set`).toHaveCount(1);
  const v2Shows = async (name, when) => {
    await expect(page.getByRole('button', { name: `Undo today’s set of ${name}`, exact: true }), `${when}, v2 draws its grid, with the set`).toHaveCount(1, { timeout: 60000 });
    expect(await page.evaluate(() => [globalThis.__exv2.release.id, globalThis.__exv2.failed || null, globalThis.__exv2.errors]), 'the build of the release, and nothing wrong').toEqual([release.id, null, []]);
  };
  try {
    // ————— the classic app —————
    await page.goto(address);
    const name = await tile.locator('.g-name').textContent();
    await tile.locator('.qlog').click();
    await classicShows('from the zip');
    // Its worker takes the page over once it has a copy of every file on its list.
    await expect.poll(() => page.evaluate(() => (navigator.serviceWorker.controller || {}).scriptURL), { message: 'the classic app keeps itself on the device' }).toBe(address + 'sw.js');

    // What a browser asks of an app before it installs it: a manifest without a fault, and its icons in the sizes it names.
    const { manifest, errors: faults } = await (await context.newCDPSession(page)).send('Page.getAppManifest');
    expect([faults, manifest.name, manifest.display, manifest.startUrl, manifest.scope]).toEqual([[], 'Exercises', 'kStandalone', address, address]);
    const icons = await page.evaluate(icons => Promise.all(icons.map(async ({ url, sizes }) => {
      const { width, height } = await createImageBitmap(await (await fetch(url)).blob());
      return [sizes, `${width}x${height}`];
    })), manifest.icons);
    expect(icons.length).toBeGreaterThanOrEqual(3);
    for (const [named, drawn] of icons) expect(drawn, 'an icon is as large as the manifest says').toBe(named);

    // ————— v2 —————
    await page.goto(address + 'v2/');
    await v2Shows(name, 'from the zip');
    await expect.poll(() => page.evaluate(() => !!globalThis.__exv2.controlled && !!globalThis.__exv2.figuresStored), { message: 'v2 keeps itself and every picture on the device', timeout: 60000 }).toBe(true);

    // ————— and without the server —————
    await python.stop();
    await page.goto(address);
    await classicShows('with the server gone');
    await page.goto(address + 'v2/');
    await v2Shows(name, 'with the server gone');
    await page.click('#toClassic');
    await classicShows('and back from v2');

    expect(python.log.filter(line => !/" (200|304) /.test(line)), 'there is nothing that the app asks for and the zip has not').toEqual([]);
    expect(elsewhere, 'nothing is asked of any other host').toEqual([]);
    expect(errors, 'no page errors').toEqual([]);
  } finally {
    await python.stop();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
