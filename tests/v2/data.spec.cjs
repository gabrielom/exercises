// The copy of the stored data that is made before a build runs for the first
// time on a device, and v2's promise not to change the classic app's data.

const { test, expect, until, started, settled, shellOf, storeOf, copiesOf, copiesIn, checkForUpdate, closePanel } = require('./support.cjs');

// Some of the classic app's data, something of v2's own, and things that are
// neither. One text has a character outside the basic plane, and one has half
// of such a pair, which only a careful copy keeps.
const DATA = {
  'exercises.log': JSON.stringify([{ t: 1797000000000, d: '2026-12-01', ex: 'secret-exercise', mode: 'reps', v: 12 }]),
  'exercises.weights': JSON.stringify({ 'secret-exercise': 42.5 }),
  'exercises.note': 'José 💪 and half a pair: <half>.',
  'exv2.data.prefs': '{"theme":"sage"}',
};
const NOT_OURS = { 'another-app.key': 'left alone', 'exv2.launch': '0' };

// The half pair is made in the page: on the way there it would be replaced.
const fill = (page, entries) => page.evaluate(entries => {
  for (const [k, v] of Object.entries(entries)) localStorage.setItem(k, v.replace('<half>', String.fromCharCode(0xd83d)));
}, entries);
// Whether the newest copy holds, for every key of the two apps, exactly the text that is stored now.
const exact = page => page.evaluate(copiesIn, true);
const owned = page => page.evaluate(() => Object.fromEntries(Object.keys(localStorage)
  .filter(k => k.startsWith('exercises.') || k.startsWith('exv2.data.')).sort().map(k => [k, localStorage.getItem(k)])));
// The copies on the device, newest first, with everything in them.
const copies = copiesOf;
const marker = page => page.evaluate(() => JSON.parse(localStorage.getItem('exv2.snapshot') || 'null'));

// From a running build to the next one: download it, then open the app again.
async function updateTo(page, server, build) {
  await server.serve(build);
  await checkForUpdate(page);
  await until(page, () => !!globalThis.__exv2.waiting);
  await page.reload();
  await started(page);
  await settled(page);
}

test('before a build first runs, the stored data is copied, exactly, and the last three copies are kept', async ({ page, server, seen }) => {
  const A = server.build('A', 1000), B = server.build('B', 2000), C = server.build('C', 3000), D = server.build('D', 4000), E = server.build('E', 5000);
  await server.serve(A);
  await page.goto(server.classic + '?classic=1');
  await page.waitForSelector('nav.tabbar');
  await fill(page, { ...DATA, ...NOT_OURS });
  const before = await owned(page);

  // The first start of the first build.
  await page.goto(server.v2);
  await started(page);
  let s = await shellOf(page), all = await copies(page);
  expect(all.length, 'one copy').toBe(1);
  expect.soft(Object.keys(all[0].keys), 'it holds every key of the two apps').toEqual(Object.keys(before));
  expect.soft(await exact(page), 'each to the character, half a pair included').toEqual({ same: true, half: true });
  expect.soft(Object.keys(all[0].keys).some(k => k in NOT_OURS), 'and nothing that belongs to neither').toBe(false);
  expect.soft(all[0], 'it says which build it was made for').toMatchObject({ format: 1, release: { id: A.release.id, version: A.release.version, seq: 1000 } });
  expect.soft(s.snapshot, 'the shell says that it made one').toMatchObject({ kept: true, release: A.release.id, keys: Object.keys(before).length });
  expect.soft(s.marks.snapshot <= s.marks.import, 'before the app\'s code was loaded').toBe(true);
  expect.soft(await marker(page), 'and notes that this build has its copy').toMatchObject({ release: A.release.id });
  await settled(page);

  // The same build again: no second copy.
  await page.reload();
  await started(page);
  await settled(page);
  expect.soft((await shellOf(page)).snapshot, 'a build makes its copy once').toBeNull();
  expect.soft((await copies(page)).length).toBe(1);

  // A new build, and the data has not changed: the copy that exists is exactly this.
  await updateTo(page, server, B);
  s = await shellOf(page);
  expect.soft(s.snapshot, 'unchanged data is not copied again').toMatchObject({ kept: false, release: B.release.id });
  expect.soft(s.snapshot.why).toMatch(/nothing has changed/);
  expect.soft((await copies(page)).length).toBe(1);
  expect.soft(await marker(page)).toMatchObject({ release: B.release.id });

  // The data changes between builds: each new build gets a copy of its own.
  const logs = [];
  for (const [i, build] of [C, D, E].entries()) {
    const log = JSON.stringify([{ t: 1797000000000 + i, d: '2026-12-0' + (i + 2), ex: 'secret-exercise', mode: 'reps', v: 13 + i }]);
    logs.push(log);
    await fill(page, { 'exercises.log': log });
    await updateTo(page, server, build);
  }
  all = await copies(page);
  expect.soft(all.length, 'three copies are kept').toBe(3);
  expect.soft(all.map(c => c.release.id), 'the newest three').toEqual([E.release.id, D.release.id, C.release.id]);
  expect.soft(all.map(c => c.keys['exercises.log']), 'each with the data as it was before its build ran').toEqual([logs[2], logs[1], logs[0]]);
  expect.soft((await storeOf(page)).copies).toBe(3);

  // The Diagnostics screen lists them, and says nothing of what is in them.
  await page.click('#openPanel');
  await until(page, () => /first ran/.test(document.getElementById('panel').textContent));
  const text = await page.textContent('#panel');
  expect.soft(text, 'the screen lists the copies').toContain(`before ${E.release.version} first ran · ${Object.keys(before).length} keys`);
  expect.soft(text.includes('secret-exercise') || text.includes('José'), 'without showing the data').toBe(false);
  await closePanel(page);

  // And through all of it, v2 changed nothing that belongs to the classic app.
  expect.soft(await owned(page), 'the data is what the test wrote, and nothing else').toEqual({ ...before, 'exercises.log': logs[2] });
  expect.soft(await page.evaluate(() => localStorage.getItem('another-app.key'))).toBe('left alone');
  expect.soft(seen.errors, 'no page errors').toEqual([]);
});

test('a build that damages the data cannot damage the copy', async ({ page, server }) => {
  const careless = server.build('careless', 1000);
  await server.serve(careless);
  await page.goto(server.classic + '?classic=1');
  await page.waitForSelector('nav.tabbar');
  await fill(page, DATA);
  await page.goto(server.v2);
  await started(page);
  expect(await page.evaluate(() => localStorage.getItem('exercises.log')), 'the build emptied the log').toBe('[]');
  const all = await copies(page);
  expect.soft(all.length).toBe(1);
  expect.soft(all[0].keys['exercises.log'], 'the copy holds the log as it was before').toBe(DATA['exercises.log']);
});

test('nothing stored yet: nothing is copied, and that is noted once', async ({ page, server }) => {
  const A = server.build('A', 1000);
  await server.serve(A);
  await page.goto(server.v2);
  await started(page);
  expect.soft((await shellOf(page)).snapshot).toMatchObject({ kept: false, keys: 0, why: 'nothing is stored yet' });
  expect.soft((await storeOf(page)).copies).toBe(0);
  expect.soft(await marker(page)).toMatchObject({ release: A.release.id });
});

test('if the copy cannot be made, the app still starts, says so, and tries again next time', async ({ page, server, context }) => {
  const A = server.build('A', 1000);
  await server.serve(A);
  await page.goto(server.classic + '?classic=1');
  await page.waitForSelector('nav.tabbar');
  await fill(page, DATA);
  // The place the copies are kept in cannot be opened.
  await context.addInitScript(() => {
    if (sessionStorage.getItem('test.copies-work')) return;
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (name, ...rest) {
      if (name === 'exv2-snapshots') throw new Error('no room');
      return open.call(this, name, ...rest);
    };
  });
  await page.goto(server.v2);
  await started(page);
  const s = await shellOf(page);
  expect.soft(s.text, 'the app starts').toBe('stand-in A · release ' + A.release.id);
  expect.soft(s.snapshot, 'the shell says that the copy failed').toMatchObject({ error: 'no room' });
  expect.soft(s.errors.join(' | '), 'and lists it among its errors').toMatch(/snapshot: no room/);
  expect.soft(await marker(page), 'the build is not marked as having its copy').toBeNull();
  await page.click('#openPanel');
  await until(page, () => /could not be made/.test(document.getElementById('panel').textContent));
  await closePanel(page);

  await page.evaluate(() => sessionStorage.setItem('test.copies-work', '1'));
  await page.reload();
  await started(page);
  expect.soft((await shellOf(page)).snapshot, 'the next start makes it').toMatchObject({ kept: true });
  expect.soft((await copies(page)).length).toBe(1);
});

test('a database of that name without its stores gets them, and the copy is made', async ({ page, server }) => {
  const A = server.build('A', 1000);
  await server.serve(A);
  await page.goto(server.classic + '?classic=1');
  await page.waitForSelector('nav.tabbar');
  await fill(page, DATA);
  // Something else made the database, and left it empty.
  const version = await page.evaluate(() => new Promise((resolve, reject) => {
    const r = indexedDB.open('exv2-snapshots', 3);
    r.onsuccess = () => { const v = r.result.version; r.result.close(); resolve(v); };
    r.onerror = () => reject(r.error);
  }));
  expect(version).toBe(3);
  await page.goto(server.v2);
  await started(page);
  expect.soft((await shellOf(page)).snapshot, 'the copy is made').toMatchObject({ kept: true });
  const all = await copies(page);
  expect.soft(all.length).toBe(1);
  expect.soft(all[0].keys['exercises.log']).toBe(DATA['exercises.log']);
});

// A database that never answers. Safari has had that fault, and the start of
// the app waits for the copy.
test('a database that does not answer holds the start up for three seconds and no longer', async ({ page, server, context }) => {
  const A = server.build('A', 1000);
  await server.serve(A);
  await page.goto(server.classic + '?classic=1');
  await page.waitForSelector('nav.tabbar');
  await fill(page, DATA);
  await context.addInitScript(() => {
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (name, ...rest) {
      return name === 'exv2-snapshots' ? {} : open.call(this, name, ...rest);      // a request on which nothing ever happens
    };
  });
  await page.goto(server.v2);
  await started(page);
  const s = await shellOf(page);
  expect.soft(s.text, 'the app starts').toBe('stand-in A · release ' + A.release.id);
  expect.soft(s.snapshot, 'and the shell says why there is no copy').toMatchObject({ error: 'the browser\'s database did not answer' });
  const waited = s.marks.import - s.marks.snapshot;
  expect.soft(waited >= 2900 && waited < 4500, `it waited three seconds for it (${waited} ms)`).toBe(true);
  // The screen that lists the copies must not wait for ever either.
  await page.click('#openPanel');
  await until(page, () => /Files of v2/.test(document.getElementById('panel').textContent));
  const text = await page.textContent('#panel');
  expect.soft(text, 'it says that the copies could not be listed').toContain('None yetthe browser\'s database did not answer');
  expect.soft(text, 'and that this start made none').toContain('the copy could not be made: the browser\'s database did not answer');
  await closePanel(page);
});
