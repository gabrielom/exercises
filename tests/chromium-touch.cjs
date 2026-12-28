// Six things Chromium does with fingers that the classic app meets, five in
// its image viewer and one on the rows of its History screen. They are shown
// on an empty page with no app: a layer over two buttons, a round button in
// its corner, and fingers sent through the browser's own input
// (Input.dispatchTouchEvent of the DevTools protocol).
// Not a test: it prints what happened and judges nothing. What follows from it
// for the check of the viewer is at the top of tests/classic-harness.test.cjs,
// and the story is in docs/rewrite/M3.md, "What Chromium does with a finger",
// and for the sixth in docs/rewrite/M5.md, "The row that is pulled aside".
//
//   node tests/chromium-touch.cjs
//
// 1. No click after a flick. A swipe that ends fast is a flick, and the tap
//    after it is taken for the one that stops what the flick set going, also
//    where nothing scrolls: the page hears the finger and gets no click.
// 2. A finger beside a button is on it. The press and the click of a finger
//    that comes down a few pixels beside a button are the button's.
// 3. A tap that falls through. A finger comes down on a layer, the layer goes
//    away under it, and the finger lifts: the click is for what lies below.
// 4. No click for a second finger. While one finger is down, the tap of
//    another is heard as a finger and gives no click. A mouse does click. So
//    with fingers alone nothing is tapped while a finger of the viewer is
//    still down, and the viewer is not opened again under one.
// 5. Nothing of a finger that presses harder. A finger that is sent again
//    where it is, with another force or another size, reaches the page as no
//    event. A phone tells a page of it as a move of no length, and the
//    viewer takes every move of two fingers for a move. So the test of v2's
//    screen says that one event in the browser's place (`harder` in
//    tests/v2/real.spec.cjs).
// 6. No click after a finger that pulls, and one after a mouse. A row that
//    may only be scrolled up and down (touch-action: pan-y) is pulled across
//    by a finger, and the page hears every step of it and no click at the
//    end. The same pull by a mouse ends in a click on the row. A finger that
//    goes up or down is taken over by the browser, which scrolls: the page
//    hears that its pointer was taken away (pointercancel). Once it went
//    across, it can go anywhere and stays the page's.
//
// It needs no server.

const { chromium } = require('playwright');

const PAGE = `<!doctype html>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<style>
  html { touch-action: pan-x pan-y; } body { margin: 0; }
  .below { position: absolute; width: 160px; height: 160px; }
  #a { left: 20px; top: 100px; } #b { left: 200px; top: 400px; }
  #layer { position: fixed; inset: 0; z-index: 9; background: #ccc; touch-action: none; }
  #layer[hidden] { display: none; }
  #round { position: absolute; top: 14px; right: 14px; width: 38px; height: 38px; border-radius: 50%; }
</style>
<button class="below" id="a">a</button><button class="below" id="b">b</button>
<div id="layer" hidden><button id="round"></button></div>
<script>
  window.heard = [];
  for (const type of ['pointerdown', 'pointerup', 'click']) {
    window.addEventListener(type, e => window.heard.push({ type, on: e.target.id }), true);
  }
  // As the classic app's viewer does: a finger that came down on the layer is followed wherever it goes.
  document.getElementById('layer').addEventListener('pointerdown', e => { if (e.target.id === 'layer') e.currentTarget.setPointerCapture(e.pointerId); });
</script>`;

const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch();
  console.log(`Chromium ${browser.version()}\n`);

  /**
   * A fresh page, and what a finger can do on it. A touch tells the browser
   * when it happened. `apart`: seconds that each touch is said to come after
   * the one before, or 0 for touches that say the time it is, and a swipe
   * whose touches say they are 8 ms apart, as a screen sends them.
   */
  const fresh = async (apart = 0) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const page = await context.newPage();
    await page.setContent(PAGE);
    const devtools = await context.newCDPSession(page);
    let stamp = Date.now() / 1000 - 3600;
    const touch = (type, points, radius, at, force) => devtools.send('Input.dispatchTouchEvent', {
      type,
      // A finger is told apart from another by the number it is given, or by its place in the list.
      touchPoints: points.map(([x, y, id]) => ({ x, y, ...(id === undefined ? {} : { id }), ...(radius ? { radiusX: radius, radiusY: radius } : {}), ...(force ? { force } : {}) })),
      timestamp: apart ? (stamp += apart) : at ?? Date.now() / 1000,
    });
    const layer = shown => page.evaluate(shown => { document.getElementById('layer').hidden = !shown; }, shown);
    /** What the page heard since this was last asked, once two frames have passed after the last touch. */
    const heard = async () => {
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
      return page.evaluate(() => window.heard.splice(0));
    };
    const tap = async (x, y, radius) => { await touch('touchStart', [[x, y]], radius); await touch('touchEnd', []); };
    const swipe = async (rest, far = false) => {
      await layer(true);
      const t0 = Date.now() / 1000;
      await touch('touchStart', [[330, 344]], 0, t0);
      await touch('touchMove', [[340, 380]], 0, t0 + 0.008);
      await touch('touchMove', far ? [[1500, 1900]] : [[350, 420]], 0, t0 + 0.016);
      if (rest) await sleep(rest);
      await touch('touchEnd', [], 0, t0 + 0.024 + rest / 1000);
      await layer(false);
      await heard();
    };
    return { page, context, touch, layer, heard, tap, swipe };
  };
  const clicked = (events, id) => (events.some(e => e.type === 'click' && e.on === id) ? 'a click' : events.some(e => e.type === 'pointerup') ? 'the finger and no click' : 'nothing');

  console.log('1. A tap on a button after a swipe on the layer that lay over it');
  for (const far of [false, true]) {
    for (const wait of [0, 250, 500, 1000, 1500, 2000, 3000]) {
      const t = await fresh();
      await t.swipe(0, far);
      await sleep(wait);
      await t.tap(100, 180);
      console.log(`   a swipe of ${far ? '1,900' : '   80'} px ends at once, the tap comes ${String(wait).padStart(4)} ms later: ${clicked(await t.heard(), 'a')}`);
      await t.context.close();
    }
  }
  {
    const t = await fresh();
    await t.swipe(0);
    await t.tap(100, 180);
    const first = clicked(await t.heard(), 'a');
    await t.tap(100, 180);
    console.log(`   two taps at once after a swipe of 80 px: ${first}, then ${clicked(await t.heard(), 'a')}`);
    await t.context.close();
  }
  for (const rest of [50, 100, 200]) {
    const t = await fresh();
    await t.swipe(rest, true);
    await t.tap(100, 180);
    console.log(`   a swipe of 1,900 px whose finger rests ${String(rest).padStart(3)} ms before it lifts, the tap comes at once: ${clicked(await t.heard(), 'a')}`);
    await t.context.close();
  }
  {
    let none = 0;
    const t = await fresh(1);
    for (let n = 0; n < 50; n++) {
      await t.swipe(0, n % 2 === 1);
      await t.tap(100, 180);
      if (clicked(await t.heard(), 'a') !== 'a click') none++;
    }
    console.log(`   every touch said to come a second after the one before, 50 swipes with a tap at once: ${none} taps without a click`);
    await t.context.close();
  }

  console.log('\n2. A finger that comes down beside the round button (38 px, a circle), and whose press and click it is');
  for (const radius of [0, 12, 25]) {
    const t = await fresh(1);
    await t.layer(true);
    const reach = async place => {
      let far = null;
      for (let d = 0; d <= 30; d += 0.5) {
        const [x, y] = place(d);
        await t.tap(x, y, radius);
        const events = await t.heard();
        const press = events.find(e => e.type === 'pointerdown');
        const click = events.find(e => e.type === 'click');
        if (press && press.on === 'round') far = d;
        if (press && click && (press.on === 'round') !== (click.on === 'round')) console.log(`   at ${x}, ${y} the press is the ${press.on}'s and the click the ${click.on}'s`);
      }
      return far === null ? 'not at all' : `up to ${far} px away`;
    };
    // The button's box is x 338 to 376 and y 14 to 52.
    console.log(`   a finger ${radius ? `${2 * radius} px wide` : 'of no width said'}: beside it ${await reach(d => [338 - d, 33])}, below it ${await reach(d => [357, 52 + d])}, below its corner ${await reach(d => [338 - d, 52 + d])}`);
    await t.context.close();
  }

  console.log('\n3. A finger comes down on the layer over button a, the layer goes away, the finger lifts');
  for (const [name, move] of [['where it came down', null], ['3 px from there', [103, 180]], ['40 px from there', [140, 180]]]) {
    const t = await fresh(1);
    await t.layer(true);
    await t.touch('touchStart', [[100, 180]]);
    await t.layer(false);
    if (move) await t.touch('touchMove', [move]);
    await t.touch('touchEnd', []);
    const click = (await t.heard()).find(e => e.type === 'click');
    console.log(`   it lifts ${name}: ${click ? `a click on ${click.on === 'a' ? 'button a, below' : click.on}` : 'no click'}`);
    await t.context.close();
  }

  console.log('\n4. A finger rests on the layer, the layer goes away under it, and button b is tapped while the finger is still down');
  {
    const t = await fresh(1);
    await t.layer(true);
    await t.touch('touchStart', [[100, 700, 0]]);
    await t.layer(false);
    await t.heard();
    await t.touch('touchStart', [[100, 700, 0], [280, 480, 1]]);
    await t.touch('touchEnd', [[280, 480, 1]]);
    console.log(`   by a second finger: ${clicked(await t.heard(), 'b')}`);
    await t.page.mouse.click(280, 480);
    console.log(`   by a mouse: ${clicked(await t.heard(), 'b')}`);
    await t.touch('touchEnd', []);
    await t.heard();
    await t.tap(280, 480);
    console.log(`   by a finger once the first has lifted: ${clicked(await t.heard(), 'b')}`);
    await t.context.close();
  }

  console.log('\n5. Two fingers rest on the layer and are sent again');
  {
    const t = await fresh(1);
    await t.layer(true);
    await t.page.evaluate(() => { for (const type of ['pointermove', 'touchmove']) window.addEventListener(type, e => window.heard.push({ type, on: e.target.id }), true); });
    await t.touch('touchStart', [[150, 400, 0]]);
    await t.touch('touchStart', [[150, 400, 0], [250, 400, 1]]);
    await t.heard();
    const moves = events => events.filter(e => /move$/.test(e.type)).map(e => e.type).join(', ') || 'nothing';
    await t.touch('touchMove', [[150, 400, 0], [250, 400, 1]]);
    console.log(`   where they are, as they were: the page hears ${moves(await t.heard())}`);
    await t.touch('touchMove', [[150, 400, 0], [250, 400, 1]], 0, undefined, 0.4);
    console.log(`   where they are, pressing harder: ${moves(await t.heard())}`);
    await t.touch('touchMove', [[150, 400, 0], [250, 400, 1]], 9, undefined, 0.4);
    console.log(`   where they are, lying wider: ${moves(await t.heard())}`);
    await t.touch('touchMove', [[151, 400, 0], [250, 400, 1]]);
    console.log(`   one of them a pixel aside: ${moves(await t.heard())}`);
    await t.touch('touchEnd', []);
    await t.context.close();
  }

  console.log('\n6. A row that the browser may only scroll up and down is pulled');
  {
    const ROWS = `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>body { margin: 0; } .row { height: 80px; touch-action: pan-y; }</style>
      ${Array.from({ length: 40 }, (_, i) => `<div class="row" id="r${i}">row ${i}</div>`).join('')}`;
    const ways = [
      ['across', [[4, 0], [9, 0], [20, 1], [60, 2]]],
      ['across and then down', [[4, 0], [9, 0], [30, 0], [30, 40], [30, 120]]],
      ['up', [[0, -4], [0, -9], [1, -20], [2, -60], [2, -90]]],
      ['aslant, further across', [[4, 3], [9, 7], [20, 16], [60, 48]]],
      ['aslant, further down', [[3, 4], [7, 9], [16, 20], [48, 60], [60, 75]]],
    ];
    for (const by of ['finger', 'mouse']) {
      for (const [name, path] of ways) {
        const t = await fresh(1);
        await t.page.setContent(ROWS);
        await t.page.evaluate(() => {
          window.heard = [];
          for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'click']) window.addEventListener(type, e => window.heard.push({ type, on: e.target.id }), true);
        });
        const [x, y] = [100, 440];
        if (by === 'finger') {
          await t.touch('touchStart', [[x, y]]);
          for (const [dx, dy] of path) await t.touch('touchMove', [[x + dx, y + dy]]);
          await t.touch('touchEnd', []);
        } else {
          await t.page.mouse.move(x, y);
          await t.heard();
          await t.page.mouse.down();
          for (const [dx, dy] of path) await t.page.mouse.move(x + dx, y + dy);
          await t.page.mouse.up();
        }
        await sleep(400);
        const events = (await t.heard()).filter((e, i, all) => i === 0 || e.type !== all[i - 1].type).map(e => (e.type === 'click' ? `a click on ${e.on === 'r5' ? 'the row' : e.on || 'the page'}` : e.type.replace('pointer', '')));
        const scrolled = await t.page.evaluate(() => scrollY);
        console.log(`   a ${by} goes ${name}: ${events.join(', ')}${scrolled ? `, and the page has scrolled` : ''}`);
        await t.context.close();
      }
    }
  }

  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
