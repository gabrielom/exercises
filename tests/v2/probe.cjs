// The probe of the platform module (platform/probe), as the tests of that
// module use it: the page that loads it, a call into it, and a release whose
// app it is.

const fs = require('node:fs');
const path = require('node:path');
const { expect, REPO, until } = require('./support.cjs');

const PROBE = path.join(REPO, 'platform', 'probe', 'build', 'dist', 'wasmJs', 'productionExecutable', 'probe.mjs');
// On a machine of one's own the probe may not be built yet. On GitHub it has
// to be there: a build that leaves it out must not pass for lack of it.
const SKIP = [() => !fs.existsSync(PROBE) && !process.env.CI,
  'the probe is not built: ./gradlew -Pexercises.withoutCompose :platform:probe:wasmJsBrowserDistribution'];

const address = server => server.origin + '/exercises/tests/platform/';

async function open(page, server) {
  await page.goto(address(server));
  await until(page, () => document.getElementById('state').textContent !== 'loading');
  expect(await page.textContent('#state'), 'the probe loads under the page\'s policy').toBe('ready');
}

// One call into the probe. An answer that starts with "!" is a refusal.
const run = (page, what, a = '', b = '') => page.evaluate(([what, a, b]) => globalThis.__probe.run(what, a, b), [what, a, b]);

// Several calls in one step of the page, so that nothing the browser answers comes in between.
const atOnce = (page, ...calls) => page.evaluate(calls => calls.map(([what, a = '', b = '']) => globalThis.__probe.run(what, a, b)), calls);

// What the module has said since the last asking of what is answered later, once it has said something.
async function toldSoon(page) {
  let told = '';
  await expect.poll(async () => told = await run(page, 'told'), { message: 'the module says what became of it' }).not.toBe('');
  return told;
}

// The probe as the app of a real release: its files as Gradle built them,
// behind a start module of the name the shell loads. The label is written
// into that module, so that one such build is not the other.
function probeApp(tmp, label) {
  const app = path.join(tmp, 'probe-app-' + label);
  if (!fs.existsSync(app)) {
    fs.cpSync(path.dirname(PROBE), app, { recursive: true });
    fs.writeFileSync(path.join(app, 'app.mjs'), `import "./probe.mjs";\nglobalThis.__probe.label = ${JSON.stringify(label)};\n`);
  }
  return app;
}
// A window in which the shell has loaded that app, and the app has not yet said that it has drawn.
async function loaded(page, label) {
  await until(page, label => !!globalThis.__probe && globalThis.__probe.label === label, label);
}

// What the probe's page may ask beside its own address, until the next test begins.
const mayAsk = (server, ...addresses) => server.ctl('/__connect?to=' + encodeURIComponent(addresses.join(' ')));
// A copy of shell/ whose page may ask this address as well. The page of a release is one of its files, so it is made that way and not changed by the server.
function shellThatMayAsk(tmp, address) {
  const dir = path.join(tmp, 'shell-' + address.replace(/\W+/g, '-')), page = path.join(dir, 'index.html');
  fs.cpSync(path.join(REPO, 'shell'), dir, { recursive: true });
  fs.writeFileSync(page, fs.readFileSync(page, 'utf8').replace("connect-src 'self'", "connect-src 'self' " + address));
  return dir;
}

module.exports = { SKIP, address, open, run, atOnce, toldSoon, probeApp, loaded, mayAsk, shellThatMayAsk };
