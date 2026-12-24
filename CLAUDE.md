# Exercises: notes for whoever changes this repository

Two apps live here, served from one GitHub Pages site.

- **Classic** is the repository root: `index.html`, `js/`, `css/`, `sw.js`. It
  is version 1.99 (build 100), has no build step, and is the app in daily use.
  It is also the specification for the rewrite.
- **v2** is the rewrite in Kotlin Multiplatform and WebAssembly. Its sources
  are `shell/` (hand-written HTML and JavaScript: the start page, its script,
  the worker, the copy of the stored data, Diagnostics), `core/` (the rules of
  the app in pure Kotlin, milestone 1, and from milestone 3 on what each
  screen shows and does), `platform/` (the browser's side of
  the core's ports and the one module that calls JavaScript, milestone 3) and
  the Gradle modules under `spike/` (the small app that the gate is measured
  with; `app/` follows). It is served from `v2/`, which is generated and never
  edited by hand.

The plan is the roadmap, "Exercises Rewrite Roadmap" (milestones M0 to M11).
What each milestone found is in `docs/rewrite/`.

## Rules for every change

From section 20 of the roadmap. They apply to v2 unless a rule names the classic.

1. `core/` is pure Kotlin. No Compose, no browser APIs, no `js()` calls.
2. Wire formats are frozen: the `exercises.*` keys, export v1, sync payload v1.
   New fields are optional and additive.
3. Time comes from the Clock port. Never read a system clock in `core/` or `app/`.
4. Relative addresses only. No request to an origin outside the shell's
   content security policy (`shell/index.html`).
5. A page runs exactly one build. Nothing outside `release.json` is served or cached.
6. Never reload, navigate or animate over a running timer.
7. A new dependency needs three lines in the pull request: bytes added,
   license, how to remove it.
8. JavaScript interop lives in `platform/` only.
9. The classic app is the specification. If the rewrite and the classic
   disagree about data, the rewrite is wrong until a test says otherwise.
10. Nothing is bumped by hand. Build ids and `release.json` are generated.
11. The release signing key never enters the repository or CI. CI checks
    signatures and never makes them.

Three more, learned in milestone 0:

- `shell/sw.js` is not part of any release: the browser fetches it by itself,
  so an older page can meet a newer worker. Its caches and its messages are a
  format. Change them only in ways an older page still understands.
- All `gabrielom.github.io` sites share one origin, and so one `localStorage`
  and one Cache Storage. Prefix every key and cache name (`exercises.`,
  `exercises-v<n>` for the classic; `exv2.`, `exv2-` for v2), and never delete
  what is not yours.
- Until the cutover milestone v2 reads the classic's stored data for three
  things only: its size, the copy that `shell/snapshot.js` keeps on the
  device, and what the app takes into its own data at a start (`Preview` in
  `core/`, from milestone 3). It writes nothing under `exercises.*`.

Four more, learned in milestone 1:

- The stored text is, to the character, what the classic's `JSON.stringify`
  writes. The core's own JSON layer (`core/.../json/`) guarantees that. Before
  changing how a value is read or written, add the values in question to
  `tools/diff/values.mjs`, so that JavaScript says what the answer is.
- A change to the classic's `js/` files or to `index.html` is a change to the
  specification. Follow it in `core/` in the same pull request: the "core
  tests" workflow runs on both. After a change to `js/data.js`, run
  `node tools/gen-catalog.mjs`.
- A real backup file is private. It is never committed and never sent
  anywhere. Hand it to the tests by its path, and leave what is generated
  from it in `core/build/`.
- What is fast on the JVM is not always fast as WebAssembly. A change to the
  core's reading or writing is measured on both (`SpeedTest`).

Sixteen more, learned in milestone 2:

- Every file except `index.html` and `sw.js` is served under a name that
  carries the start of its hash. In `shell/` a file is called by its source
  name, and `tools/assemble-v2.mjs` writes the served names in. Anything else
  asks `release.json` (`names`). A file keeps a plain name only when the
  browser asks for it by itself.
- What v2 keeps on a device is a format, like the worker's messages: the
  caches `exv2-store`, `exv2-meta` and `exv2-code`, the database
  `exv2-snapshots`, and the keys under `exv2.`. A device may hold what any
  earlier build left there. `exv2.data.` is set aside for the app's own data:
  the copy of the data takes those keys and the classic's, and nothing else.
  The app's note of what it has taken in from the classic app
  (`exv2.data.preview`) is one of those keys and a format as well.
- On a start from the device, the first frame waits for the browser check,
  the worker's word on which build the page runs, the copy of the data (three
  seconds at most) and the app. Downloads, repairs and the look for a newer
  build come after it.
- "Remove v2" deletes every key under `exv2.`, the app's own data included.
  No build that is served stores any yet. The app does from its first start
  (`App` in `core/`), so the pull request that first serves it makes
  "Remove v2" leave `exv2.data.` alone or ask.
- A waiting build starts by itself only while the app says nothing is running
  (`__exv2.quiet`). Whatever the app gains that must not be interrupted (a
  timer, a routine, a set half typed) has to make that false. This is rule 6.
- What the Diagnostics report is to carry is kept for the build (`keep` in
  `shell/diagnostics.js`). The report is copied visits after the measuring,
  often with no network, by someone following steps on a phone.
- After a change to a figure in `img/gen/`, run `node tools/thumbnails.mjs`
  and commit `img/thumb/` with it. The build stops when the two disagree.
- A build over its size budget fails (`tools/budget.mjs`). A limit is the
  roadmap's, so raising one is a decision and not a fix.
- The shell's tests fail on anything a page reports as an error. The lines
  that WebKit writes to the console by itself are listed in
  `tests/v2/support.cjs`, by their exact words. Add to that list only what
  WebKit's source shows to be the browser's own remark. The test browser for
  WebKit keeps its profile in memory, and a cache that no page and no worker
  has open loses what is in it: a test that sets a cache up and comes back to
  it keeps a second tab that holds it open. And what a test replaces in the
  browser, it replaces on the prototype: a function hung on an object such as
  `caches` is gone in WebKit once memory is tidied.
- A test that needs a request to fail asks the test server (`/__dead`,
  `/__refuse`, `/__drop` in `tests/server.mjs`), not Playwright: once a
  worker answers for a page, the test browser for WebKit fetches past
  `route`. And the server cuts a connection in place of an answer only when
  it cuts them all. One request cut off on a connection that the browser had
  kept is asked again by that browser's network library, which now and then
  ends in "WebKit encountered an internal error" for every test after it
  (`docs/rewrite/M2.md`, "WebKit, as its test browser showed it").
- No question to one of the browser's caches waits without limit. In Chromium
  a cache can stop answering until the browser is closed
  (`docs/rewrite/M2.md`, "A cache that stops answering";
  `node tests/silent-cache.cjs` shows it). In `shell/` every such question
  goes through `within` or `asked`, which give it four seconds.
- Never `caches.match`, with or without a cache's name. Open the cache and
  ask its handle. Put to the browser as a whole, that question waits for a
  silent cache too, and while it waits the browser opens and deletes no
  cache of the address any more, for any site that lives there.
- A silent cache is cured by deleting it or by closing the browser, and only
  the second keeps what it held. So the store and the note of the build are
  deleted in one place (`sound` in `shell/boot.js`), when the server has just
  said which build it has and the files can be fetched again. Never without
  that: a start with no network needs them. The worker deletes none but
  Chrome's copy of the WebAssembly files, and nothing of v2 deletes a cache
  that is not v2's.
- The classic app's worker has all of v2 in its scope. v2's own worker is
  told apart by its script (`ours` in `shell/boot.js`) and its registration by
  its scope. `navigator.serviceWorker.ready` is answered by either, so the
  shell does not ask it.
- On GitHub each workflow that runs Gradle keeps its own cache of downloads:
  `cache-dependency-path` names the workflow's own file. A cache that two
  jobs share is saved by the one that ends first, and the other then fetches
  its libraries at every run. The build's summary says how many files Gradle
  fetched, and with a cache of its own that is none.
- Compose for the web writes `KeyboardType.Number` into the page as
  `inputmode="number"`, which is not an input mode: ask for
  `KeyboardType.Decimal` to get a number pad. Keys typed within one frame
  reach an input filter as one change, so a filter takes out what it does not
  want and keeps the rest. Typed keys reach their field at the next frame and
  a tap is handled at once: whatever a tap makes the app read from a field is
  read through `afterPendingInput` (`platform/`). What a screen reader is
  told lives in a shadow root and follows the frame by a moment: a test finds
  it with Playwright's locators and waits for it. A new field is tested in
  the built app (`tests/v2/real.spec.cjs`), as the field of milestone 2 is:
  typed in one breath, and typed and tapped with nothing in between.

Twenty-six more, learned in milestone 3:

- The body of a `js("…")` function is JavaScript that no compiler reads. Each
  one in `platform/` is called by a test in a browser
  (`tests/v2/platform.spec.cjs`, through the probe in `platform/probe`), and
  where the classic app does the same thing, the test runs the classic app's
  own code beside it.
- A change to nothing but such a body leaves the `.wasm` file as it was. The
  Kotlin plugin's optimise step counts that file as its only input, and kept
  the old JavaScript in the distribution until the root `build.gradle.kts`
  made it count the files beside it. Leave that block in until the plugin
  does so by itself (`docs/rewrite/M3.md`, "A build that kept old
  JavaScript").
- Nothing in `platform/` throws at the core but `StorageException`. A device
  without sound, vibration or a wake lock keeps silent, and what the browser
  refused is there to be asked for (`refusal()`, `state()`, the counts).
- The app talks to the shell through `Shell` in `platform/` and through
  nothing else, and that is tested against the shell itself: the probe is
  assembled as the app of a real release (`probeApp` in
  `tests/v2/platform.spec.cjs`) and runs under `shell/boot.js`. A change to
  what the shell puts on the page for the app (`__exv2` in `shell/boot.js`) is
  a change to `Shell` in the same pull request.
- Each engine of the core is handed its own `BrowserEffects.forOneEngine()`.
  The sound and the vibration in it are the page's. The say over the screen
  staying on is the engine's own, because the routine keeps running while the
  player is opened and closed.
- A chime marks a moment. What cannot sound within a second is taken back,
  and nothing is ever left with the browser to be played when it wakes.
- A browser's own word is not taken for the state of things where the thing
  itself can be asked: sound that says "running" is asked whether its clock
  moves, and a wake lock is asked whether it has been released.
- A test waits for an outcome in the page and not for a time. Where something
  has to happen within a time, the page's own timer does it in the same step
  that starts the clock, so that a busy machine changes nothing.
- What a screen shows and what a tap on it does is written in `core/`, as
  values that a screen collects (`Screens`, `Grid`, `Theme`), and is held to
  the classic app by cases that tap what the classic app draws and read what
  it shows (families G and H in `tools/diff/cases.mjs`). A screen gets its
  family of cases before it gets its Compose. What the app says in the
  message at the foot of the screen is the core's as well (`Toast`): the
  words are said where the thing is done, every step of a whole-app case
  compares them with the classic app's, and a screen only shows them.
- What is stored is written on a screen as it is stored. The classic app's
  tile writes sets of `"3.0"` as "3.0 ×" and counts with them as JavaScript
  does. Write a stored value with `Js.str` and compare it with the `Js`
  helpers. Do not make a number of it first.
- What is stored is text and is drawn as text. Nothing in v2 gives stored
  text to `innerHTML`: the screens draw it, and `shell/diagnostics.js` passes
  it through `esc`.
- Cases that agree can agree about less than they are for. The test of a
  family of screen cases says how many steps of each kind a case usually
  holds (`assertTheScreenWasUsed`, and `assertThePlayerWasUsed` for the
  player's), and the generator refuses a case whose page shows no screen
  after a start. Change those numbers together with the generator, and never
  to get a run through. A kind of step that is rare is held to five standard
  deviations under its usual count and not to a share of it, and the rare
  kinds are counted together as well (`assertItsShare`): a run with another
  seed must not fail by chance.
- A change to the stand-in page (`tools/diff/classic.mjs`) or to how a case
  taps is held to a real page before it is believed:
  `node tests/classic-harness.test.cjs`, in Chromium. What a case calls
  absent must not be on the page, and after every tap that draws, the page
  is compared with what the classic app's own functions would draw.
- A page that the classic app changes in place is changed in place in
  `core/` as well. The classic app draws its player when an exercise comes
  on and after two of its buttons, and between two drawings it changes
  single texts where they stand. So the core's page (`PlayerState.page`, a
  `PlayerPage`) is what was stored at the last drawing and what was changed
  since, and what is stored from outside shows at the next drawing. A screen
  draws that page with the words of `PlayerWords` and reads nothing fresh
  beside it. The page is the same object while nothing on it changes.
- The player's page is read from the classic app twice: from the HTML and
  the changes in place that the stand-in page kept (`readPlayer` in
  `tools/diff/cases.mjs`), and from the elements of the real page
  (`playerOnThePage` in `tests/classic-harness.test.cjs`). The core makes
  the same list from its own page (`playerPage` in `DiffReplay.kt`). A
  change to one of the three is a change to all three. The two readers stop
  on anything they do not know: leave them strict.
- A long press in a case is the whole of what a browser sends: the press,
  half a second, the lift, and the click that the classic app swallows. The
  core swallows nothing. A screen of v2 sends no tap after its own long
  press: it asks `askForWeight` and hands what the keypad gave to
  `typeWeight`, and nothing else of the player can be tapped in between,
  because the classic app's question stops the page until it is answered.
- What only a rare situation shows has a plain test of its own
  (`PlayerPageTest`): a device that keeps nothing more, a stored value that
  only reads like a number, a choice that arrives while the page stands. A
  quick run holds 60 cases of the player and reaches such a thing a few
  times or not at all, and three planted mistakes went through one that way.
- The app without its screens is one object, `App` in `core/`: the store,
  the message, the rules, the two engines and what the screens show, each
  made once and in the order in which they need each other. A screen makes
  none of them. Whether a waiting build may start (`Shell.quiet`) is
  `App.quiet()`, and whatever the app gains that must not be interrupted
  goes in there.
- Until the cutover the app's data is its own, under `exv2.data.`, and is
  brought up to the classic app's at every start and whenever the page comes
  back into view (`Preview`): merged by the rules of sync, so what was logged
  in v2 stays. Nothing goes the other way. `Preview` reads the classic app's
  keys and writes through the app's own store only, and every test of it
  runs on storage that fails the test at the first write under `exercises.`
  (`AppRig`): start a new test of the app from there.
- What is noted to save work lies with the data it speaks of. The preview's
  note of what it has taken in is one of the data's own keys, so that
  emptying the data, keeping a copy of it or putting a copy back does the
  same with the note. Kept beside the data, a note that outlived it would
  have left the app without the classic app's sets and without a word.
- The image viewer keeps what the classic app keeps between two events
  (`vw` in `js/app.js`), under the same names and changed in the same order,
  because that is what decides the next event. What the classic app does
  with a timer, the core does at the next thing that reaches it (`settle`),
  and it says when that moment is (`ViewerState.settlesAt`), so that a
  screen asks for a tick then and keeps no timer. A case ticks at the
  timer's own moment, so no case shows a tick that is late: that each way
  into the viewer looks at the wait first is held by plain tests
  (`ViewerTest`), and a new way in gets one.
- One thing of the viewer is done differently on purpose: the core fits the
  figure into the window both ways (behaviour 9), where the classic app
  lets it hang out below a window that is lower than the figure. The
  viewer's cases stay in windows where the two agree.
- The viewer is read from the classic app twice, like the player: what it
  keeps and what stands in it, from the stand-in page (`viewerState`,
  `readViewer` in `tools/diff/cases.mjs`) and from the real page
  (`viewerOnThePage` in `tests/classic-harness.test.cjs`). The core answers
  the same two (`viewerAgrees` in `DiffReplay.kt`). A change to one of the
  three is a change to all three. The stand-in page's viewer and its figure
  are the two elements that are known in full and laid out as Chromium lays
  them out: they stop on anything `js/app.js` asks that they do not know.
- A finger in a case is what a browser sends, and in Chromium it is sent
  through the browser's own input. So a place is given as a screen says it:
  single precision for a finger, whole pixels and a turn in single
  precision for the wheel. A finger comes down in the window and 20 px or
  more from the cross, and nothing is sent to a closed viewer that a
  browser would not send there.
- Chromium gives no click to a tap that follows a flick, takes a finger
  beside a button for one on it, sends the click of a finger whose layer
  has gone to what lies below, and gives no click to a second finger while
  a first is down (`node tests/chromium-touch.cjs`, `docs/rewrite/M3.md`,
  "What Chromium does with a finger"). A test that sends touches through
  the DevTools protocol gives each a time of its own, a second after the
  one before. A screen of v2 acts on pointers and never waits for a click.
- What a family of cases is bent towards is counted in cases that reach it
  and not in steps (`reached` in `DiffReplay.kt`): one case that reaches
  such a thing stays in it for many steps. `-Pexercises.diff.tally` prints
  what a file holds of every kind, which is where the usual counts of
  `assertTheViewerWasUsed` come from.

## Building v2

```
./gradlew :spike:logic:jvmTest
./gradlew :spike:logic:wasmJsBrowserDistribution :spike:compose:wasmJsBrowserDistribution
node tools/assemble-v2.mjs        # writes v2/ and v2/release.json
node tools/budget.mjs             # fails if the build is over its size budget
```

Compose needs Google's Maven repository (`dl.google.com`). Where that host is
not reachable, push the branch instead: the "v2 build" workflow builds with
read-only access, and a second job commits `v2/` to the pushed branch (never
to `main`). Wait for that commit and pull it before pushing again. A third
job runs the shell's tests in Chromium and WebKit against the fresh build.
The core and the platform module need no Compose: add
`-Pexercises.withoutCompose` to leave that module out, and `core/` and
`platform/` build and test anywhere.

A new Gradle module is a new entry in the npm lock file
(`kotlin-js-store/wasm/package-lock.json`), which names every module and its
tests. Where Compose cannot be built, the file is not compared: add the
entries by hand, in the order of `build/wasm/package-lock.json`, and let the
build on GitHub say whether they are right.

Pages serves `main`, so `v2/` reaches the live site by pull request. Squash
when merging: the branch carries one copy of the built files per build.

Versions are pinned in `gradle/libs.versions.toml` and nowhere else. The
release label is `exercises.v2.version` in `gradle.properties`.

## Testing

The core, against the classic's own code (`docs/rewrite/M1.md` says how):

```
./gradlew :core:check                                     # JVM and WebAssembly, purity, catalog
./gradlew :core:jvmTest                                   # all 13,042 generated cases
./gradlew :core:jvmTest -Pexercises.diff.cases=600        # a quick run; -Pexercises.diff.seed=2 for other cases
./gradlew :core:jvmTest -Pexercises.diff.export=<backup file>   # the same from a real backup
node tools/diff-gen.mjs --explain A00042                  # one case that disagrees, every text in full (G00042: one on the Exercises screen, P00042: one on the player, V00042: one on the image viewer)
node tests/classic-harness.test.cjs                       # is Node's stand-in true to Chromium (needs the server below)
```

The cases are generated before the tests by Node 20 or newer, and nothing
generated is checked in except `CatalogData.kt`. `core/` holds no code outside
`commonMain`, and `checkCorePurity` says which rule a change broke.

The shell, in Chromium and WebKit (`tests/v2/`, Playwright's test runner):

```
cd tests
npm ci && npx playwright install chromium webkit          # once
npx playwright test                                       # every test in both browsers
npx playwright test --project chromium update             # one browser, one file
```

Where Playwright is installed for the whole machine instead (the cloud
sandbox, which has Chromium only), `playwright test -c tests --project chromium`
from the repository's root does the same.

Each worker starts a server of its own (`tests/server.mjs`), and each test
builds real releases of a stand-in app (`tests/standin`) with
`tools/assemble-v2.mjs`, so a test of the shell needs no Kotlin build.
The platform module's tests are the exception. They need its probe, are
skipped on a machine of one's own that has not built it, and fail without it
on GitHub:

```
./gradlew -Pexercises.withoutCompose :platform:probe:wasmJsBrowserDistribution
playwright test -c tests --project chromium platform
```

`tests/v2/real.spec.cjs` runs the built app committed in `v2/`, in Chromium
only. `tests/fixtures/m0/` is the shell as milestone 0 shipped it: the tests
install it and then update to today's. Do not change it.

The classic app, as plain scripts against a server started by hand:

```
node tests/server.mjs &                                   # this folder, served like GitHub Pages
OLD_BUILD=<checkout of the previous classic build> node tests/classic-update.test.cjs
```

These measure and judge nothing. Their numbers are quoted in
`docs/rewrite/`, so run them again before changing a number there:

```
node tests/measure-chromium.cjs                           # starts, memory, compile times (needs the server above)
node tests/silent-cache.cjs                               # Chromium's silent cache, with an empty page and a server of its own
node tests/chromium-touch.cjs                             # what Chromium does with a finger, with an empty page and no server
node tools/diff-speed.mjs                                 # the classic's data functions and its grid on a two-year log
./gradlew :core:jvmTest :core:wasmJsNodeTest --tests 'exercises.core.SpeedTest'   # the core's, on both targets
```

Numbers from a build machine say how the pieces behave. How fast a device is
comes from the Diagnostics screen in v2, on the device.

To deploy a change to the classic app, bump `VERSION` in `sw.js` and `BUILD`
in `js/app.js` together.
