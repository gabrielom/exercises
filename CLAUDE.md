# Exercises: notes for whoever changes this repository

Two apps live here, served from one GitHub Pages site.

- **Classic** is the repository root: `index.html`, `js/`, `css/`, `sw.js`. It
  is version 1.99 (build 101), has no build step, and is the app in daily use.
  It is also the specification for the rewrite.
- **v2** is the rewrite in Kotlin Multiplatform and WebAssembly. Its sources
  are `shell/` (hand-written HTML and JavaScript: the start page, its script,
  the worker, the copy of the stored data, Diagnostics), `core/` (the rules of
  the app in pure Kotlin, milestone 1, and from milestone 3 on what each
  screen shows and does), `platform/` (the browser's side of
  the core's ports and the one module that calls JavaScript, milestone 3),
  `app/` (the screens, drawn with Compose, milestone 3) and `spike/logic`
  (milestone 0's module without Compose, which the Diagnostics screen still
  runs for comparison). It is served from `v2/`, which is generated and never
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
- Until the cutover milestone v2 reads the classic's stored data for four
  things only: its size, the copy that `shell/snapshot.js` keeps on the
  device, what the app takes into its own data at a start (`Preview` in
  `core/`, from milestone 3), and what the classic app syncs with, for the
  offer to join its gist (`Preview.setupCode`, milestone 5). It writes nothing
  under `exercises.*`.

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
- "Remove v2" deletes v2's files and every key under `exv2.` except the app's
  own data (`exv2.data.`). That stays on the device, as the copies of the data
  and the classic app's data do: whoever removes the preview and comes back
  finds what was logged in it. Putting the classic app's data in its place is
  a button of its own, which asks first.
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
  it with Playwright's locators and waits for it. The two fields that the app
  has (the sync card's and the palette's) are not Compose's but the browser's
  own (`BrowserField`, milestone 5 below). One that Compose draws is tested in
  the built app, as the measuring app's was (`git show 5b540ea:tests/v2/real.spec.cjs`): typed in one breath,
  and typed and tapped with nothing in between.

Sixty more, learned in milestone 3:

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
- The app talks to the shell through `Shell` and `BrowserHost` in `platform/`
  and through nothing else, and that is tested against the shell itself: the
  probe is assembled as the app of a real release (`probeApp` in
  `tests/v2/probe.cjs`) and runs under `shell/boot.js`. A change to what the
  shell puts on the page for the app (`__exv2` in `shell/boot.js`) is a change
  to one of the two in the same pull request.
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
  press: it calls `askForWeight`, which opens the keypad (`App.keypad`), and
  until that is answered the core takes nothing else of the player, because
  the classic app's question stops the page until it is answered. So a
  build that has the keypad's rules draws the keypad.
- The keypad is v2's own, where the classic app has the browser ask. It is
  held to the classic app at its two ends: what it asks and starts from, and
  what the classic app makes of the answer. A case answers the classic
  app's question with a text, and the replay types that text on the keypad
  key by key wherever its keys can make it (`answer` in `DiffReplay.kt`). A
  new kind of answer is taught to the generator (`someTypedWeight` in
  `tools/diff/cases.mjs`). What the keys make in between is held by
  `KeypadTest`, which walks every text they can reach. Only OK and Cancel
  close it, and Back, which is Cancel.
- A replay can go around the very thing its cases are there to hold, and
  agree: an answer that is handed over whole is the same answer. So the
  replay counts how it answered, and a file is asked what share of its
  typed weights went through the keypad's keys (`keyedAtLeast`). A share
  and not a count, so that a quick run is asked as well.
- A key of a keyboard reaches the app at one place, `App.keyboard`, from
  `BrowserPage.onKey`: under the browser's name for it, and with whether
  it was pressed alone. Escape is the classic app's one key and is taken
  however it was pressed. Every other key is v2's own and is taken only when
  it was pressed alone: with Ctrl, Alt or the command key it is a shortcut,
  and on a button or in a field it is theirs. A screen hands keys on and
  decides nothing about them.
- Back is v2's own: the classic app does nothing with the browser's trail.
  `WayBack` in `core/` keeps the trail as deep as what lies over the
  screens, and asks the app what that is each time (`PlayerEngine.over()`).
  Whatever the app gains that lies over a screen is one more `Layer` there,
  with what closes it as its own button does, and it says when it has come
  on or gone (`comeOrGone`). An entry says how deep it is and nothing else
  (`{ exv2: { depth } }`, a format). Tabs make no entries, and the address
  is left as it is until something reads one. An app that is handed no
  trail (`NoPageHistory`) leaves Back to the browser.
- An entry of the trail is made at a tap and at nothing else. Safari's and
  Chrome's own Back jump over the entry that a page went on from with no
  touch of the user's (`docs/rewrite/M3.md`, "An entry is made at a tap"),
  and to a browser a finger has touched the page when it lifts and not as it
  comes down. So what comes on without a tap says so (`Layer.tapped`) and
  gets its entry at its first tap, as the keypad does when a finger lifts
  from its first key (`Keypad.touched`, which the screen calls at that lift).
  A test makes its entries inside a real click (`atATap` in
  `tests/v2/platform.spec.cjs`). A test browser's Back is not the button
  that jumps, so no test shows the jump: the stand-in trail of the core's
  tests does what the browsers' sources say (`FakeHistory.jumps`).
- A tap reaches the core in the page's turn at the browser's own event:
  Compose calls its scene inside its listener, and a screen calls the core
  from there. Nothing between a tap and the core waits for a frame, a
  timer or a coroutine that starts later, or the entry that the tap makes
  is made with no touch in hand. The test of Back in the built app reads
  the event in hand at each new entry (`watchTheTrail` in
  `tests/v2/real.spec.cjs`).
- A browser walks a moment after it is asked to, and tells the page of it
  as it tells of the user's own Back. The core waits for that word
  (`WayBack.WALK_MS`) and takes the first walk it hears of for its own.
  `platform/` asks only for walks back, because `history.go(0)` loads the
  page again, and for none that would leave the page where the browser can
  tell. A stand-in trail walks when its test says so (`FakeHistory.land`),
  and the replay of the cases lets it walk before the next thing happens
  and then asks that it stands as deep as the app (`trailAgrees`).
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
  has gone to what lies below, gives no click to a second finger while
  a first is down, and tells a page nothing of a finger that presses harder
  where it is (`node tests/chromium-touch.cjs`, `docs/rewrite/M3.md`,
  "What Chromium does with a finger"). A phone sends a move of no length
  for the last, so a test says that one event itself (`harder` in
  `tests/v2/real.spec.cjs`). A test that sends touches through
  the DevTools protocol gives each a time of its own, a second after the
  one before. A screen of v2 acts on pointers and never waits for a click.
- What a family of cases is bent towards is counted in cases that reach it
  and not in steps (`reached` in `DiffReplay.kt`): one case that reaches
  such a thing stays in it for many steps. `-Pexercises.diff.tally` prints
  what a file holds of every kind, which is where the usual counts of
  `assertTheViewerWasUsed` come from.
- `app/` draws, and nothing else. What a screen shows and what a tap does
  comes from `App` in `core/`, and what is asked of the browser goes through
  `platform/`: a composable collects the core's values and calls the core's
  functions. A rule of the app that is written in a composable is held to the
  classic app by no case.
- The same commit is the same build on every machine, when it is built from
  nothing: a release's id is made from its files. Kotlin writes the place of
  a source file into the code, as a whole path unless it is told where to
  count from, which the root `build.gradle.kts` does for every module
  (`-Xklib-relative-path-base`). `tools/assemble-v2.mjs` stops at a built
  file that holds the path of the checkout, and says so. A build that
  follows an edit can come out a few hundred bytes different from the same
  source built from nothing, so its id says nothing about GitHub's.
- The app writes with the font it brings along (`shell/fonts/`) and asks the
  device for no other. A character that font lacks is drawn as a box that
  says "no glyph", and the classic app, which writes with the device's font,
  has two such in its texts. Text that comes from the core or the catalog is
  written with `Words` (`app/`), which draws them, and
  `node tools/glyphs.mjs` fails over a text with a character that is neither
  in the font nor drawn. The build runs it.
- The tests of the real app find a thing by what the app tells a screen
  reader, its role and its name, and tap where the app says it is. So a name
  or a role in `app/` is held on to by a test: a chip and an entry of the tab
  bar are tabs that say whether they are chosen, a tick is a button named for
  its exercise, the head of a group is a heading. What the app tells follows
  what it draws by up to a second, and after a push of the wheel only once
  the grid has come to rest. So a test first waits for what it did to show
  (after a push, that the tile it watches has moved: `push`), and then reads
  until two readings agree (`settledTiles`). A grid also tells of a row or
  two that have left the screen: only what lies within the grid's own box is
  on it.
- Where a thing stands on a screen, and what a tile says, is held to the
  classic app's own page, open beside the app at the same size
  (`classicStands` in `tests/v2/real.spec.cjs`, `classicTiles` in
  `tests/v2/app.cjs`), and not to numbers written into a test. Only what no
  font decides is compared: the test machine writes the classic app in
  another font than a phone does. A page that was resized is laid out at its
  next frame, so the two are asked until they agree (`agree`).
- What the app offers the Diagnostics screen (`Shell.offer`) is a button
  there. The screen steps aside while the app does it, and comes back when
  the app reports that it is doing nothing (`doing`). What cannot be taken
  back is offered with its question (`ask`) and, where the page has to start
  again after it, with `restart`: the shell asks, does it only while the app
  is quiet, and starts the page again. The app never does that by itself
  (rule 6).
- While the app measures, it is not quiet and its grid takes no tap
  (`Session.measuring`). A measurement is one more thing that must not be
  interrupted.
- The app tells the shell which theme it wears (`Shell.look`). The shell
  wears it on the bar above the app and on the Diagnostics screen, and keeps
  the word (`exv2.look`: "light", "dark" or no key, a format) so that the
  next start's splash wears it before the app is there. The colours stand in
  `shell/index.html` and in `Look.kt` of `app/`, and both are the classic
  app's (`css/style.css`): change the three together.
- The Diagnostics report says which shape it has (`format`, 3 since the app
  took the measuring app's place: three checks, no marks, and what the app
  holds of its own). Whoever reads a report tells by that and by the build's
  id what it is a report of.
- Frames counted in the Chromium of a build machine say nothing: it draws
  without a graphics card. The scroll test is for a device.
- The app keeps to four kinds of drawing before its first frame, and a fifth
  after it: a plain rectangle, a field with round corners, text, a picture,
  and a soft shadow (`Kept.kt` in `app/`). For every further kind the
  browser builds a program while the screen stands still. What is none of
  these is drawn once and kept as a picture (`drawKept`), a line around a
  field is two fields (`lined`), and a picture is never cut to a shape,
  drawn half transparent or smoothed at its edge. The tests of the real app
  count the programs (`countKindsOfDrawing`). A new kind is a decision and
  not a fix.
- Nothing slides and nothing fades over a running countdown (rule 6): an
  exercise that comes on with its countdown running stands in its place at
  once, and the message is there and gone at once (`still` in `Bars.kt`).
  The classic app does both. That, whole badges on a second row where the
  classic app squeezes them, and a figure whose corners are not cut are the
  three things the player's screen does otherwise on purpose
  (`docs/rewrite/M3.md`, "The player's screen").
- Every finger and every turn of the wheel reaches `Fingers`
  (`ViewerScreen.kt`) before any screen. The viewer holds on to a finger
  until it lifts, also when it has closed under it, and the wait after a
  single tap is looked at before every event that is handed on. Two fingers
  outside the viewer are nobody's until all have lifted, except on the
  keypad, where each is a key. A screen that needs a second finger says so
  there.
- A key of the keypad is taken as its finger comes down, so that two thumbs
  type. Every other button of the app is pressed as the finger lifts.
- Compose's canvas holds a finger to be down until the browser says that
  its pointer lifted or was taken away, and names it with every finger
  after it. A lift that a browser leaves out would stay down for good, and
  every tap after it would be two fingers. So the shell asks the browser's
  own list of touches and, when it is empty, says the missing lift itself:
  a `pointercancel` to the element the finger came down on (`shell/boot.js`,
  "a finger that left without a word"). It is counted for the Diagnostics
  report (`lostFingers`). The last step of its test in the real app keeps
  the shell's word back and shows the app deaf: when that step fails,
  Compose sees to its fingers itself and the shell's part can go.
- The page of v2 is never zoomed. The shell refuses what the classic app
  refuses, each in the classic app's way (`shell/boot.js`, "no zooming the
  page", and the root's style in `shell/index.html`), and
  `tests/v2/install.spec.cjs` asks each of them beside the classic app's
  answer. Real fingers do not tell them apart: any one of them keeps
  Chromium from zooming.
- While the Diagnostics screen is open, the shell hands no key of a keyboard
  on to the app: one pressed on something of the screen stops at the screen,
  any other at the window (`shell/boot.js`). What the screen itself does with
  a key is listened for on an element of `#panel`.
- What is told to a screen reader as one thing is told whole and as large as
  it is drawn: a badge with its unit, the keypad's number, a tile with its
  tick inside it. A test compares that box with the classic app's element.
  The keypad is a dialog that is named by its question, and while it, the
  player or the figure's screen is open, nothing under it is told
  (`Root.kt`).
- A cell of the grid, or a line of the History screen's list, is told to a
  screen reader only while it is on the screen (`toldOnScreen` in
  `Told.kt`). Compose 1.13 tells of the
  cells that a grid keeps ready beside the screen as well, each where
  another last stood. 1.14 does not: take `toldOnScreen` out with it.
- From the player on, a test of the real app has the classic app's own page
  open beside the app at the same size, does each step to both (`onBoth`)
  and compares the two after it (`standsAs`, `twoViewers`). Where time
  decides, both run on the test browser's clock, which the test stops and
  moves (`stop`, `go`). What the app tells a screen reader follows a frame
  by a tenth of a second after the screen has come to rest, on that clock
  as well: read 120 to 200 ms later, and 600 ms after anything that brings
  a message on.
- A touch that a test sends through the DevTools protocol is answered
  before a page that has no say in the gesture has heard it, which the
  classic app's viewer is. A test sends a touch and waits until its page
  has heard it (`heard` in `tests/v2/app.cjs`), a finger counted as a
  pointer as well: the lift of a finger whose element has gone arrives with
  no touch event.
- What the app draws is compared at the screen's own pixels (`drawnFine`)
  and held to under half of what a mistake comes to on the classic app's
  own page. A window that a test has changed is the canvas's at the
  browser's next frame, which no clock of a test moves: wait for it
  (`canvasSized`).
- One run of the browser tests at a time on one machine. The tests of the
  real app read `v2/`, and some wait for the browser's own frames. One of
  them installs the build that is live first (`origin/main:v2/`, so
  `git fetch origin main` once) and lets it meet the commit's build: a
  merge that changes the build has passed it.
- What Compose does with an event is read in its sources and not guessed.
  They are published beside the library (`ui-wasm-js-<version>-sources.jar`
  under `org/jetbrains/compose/ui` on Maven Central). A line of `Fingers`
  that was written on a guess did nothing for as long as it stood, and
  only a planted mistake showed it.
- A test step that is written because a planted mistake went through is
  run on the unchanged app first, and the mistake is then planted again
  against it. A step can look where the mistake shows nothing, and a step
  that fails by itself "notices" every mistake. What a planted mistake
  fails by is read each time: one that fails at a neighbour's step, with
  that step's words, is not noticed yet.
- The readings of one comparison are not taken at one moment: the classic
  app's page is read before the app's, and the app's thing by thing. After
  anything that the pages take in their own time (a turn of the wheel, a
  window that changes), a step asks first for what changes last, reads the
  two pages only once that has changed, and waits for the very thing that
  it taps next (`pushedToItsEnd` in `tests/v2/real.spec.cjs`;
  `docs/rewrite/M3.md`, "Two pages read a moment apart"). A new step is
  run several times on the unchanged app before it is believed.
- Compose for the web can take a change for none and not draw it: it tells a
  record from another by a number that it only counts (`docs/rewrite/M3.md`,
  "A change that was taken for none"). The assembler spreads those numbers
  (`withScatteredNumbers`), and `tests/v2/numbers.spec.cjs` shows the fault
  with that kept back and none with it. A test of the built app that finds
  the old picture now and then is looked into and not run again: this one
  failed once in 229.

Nineteen more, learned in milestone 4:

- The Routine screen is one of three pages (`RoutinePage` in `core/`), and
  `RoutineEngine.page` is the one that stands there, or nothing while
  another screen shows. Like the player's page it is drawn at the moments at
  which the classic app draws (the Routine tab, a phase that begins, a
  pause, End, the last hold of a série) and changed in place while the clock
  ticks, so between them it is out of date on purpose: a card says "today"
  until the screen is drawn again. A screen draws that page with the words
  of `RoutineWords` and reads nothing fresh beside it.
- The bar at the foot is the core's (`Screens.bar()`): the three tabs, or
  the routine's buttons while a série is live. No tab is taken then
  (`Screens.show`), which is why the Routine screen never comes on with a
  série's page. `Screens` is handed the routine and tells it when its screen
  comes on and goes (`mount`, `leave`), and nothing else does.
- A number that the classic app writes into a style stands on the core's
  page as the browser took it, or as nothing where a browser takes none: a
  width below nothing, anything that is no number (`Drawn` in `core/`). What
  a browser then shows is `Drawn`'s to say as well: a filling with no width
  is as wide as its bar (`filled`), and the ring is one dash moved along
  (`arc`). Two tests hold that to a browser with the classic app's own
  markup, cut out of `js/routine.js` as text (`tests/v2/platform.spec.cjs`,
  "the routine:"). A change to how the classic app writes its ring or a bar
  stops them: bring `Drawn` and the tests in step.
- Stored values are added as JavaScript adds them (`Js.plus`): a text among
  them is joined on and not counted. The times the Routine screen writes are
  the classic app's own (`Format.long`, `Format.left`, `Format.ago`).
  `tools/diff/values.mjs` asks JavaScript and the classic app's functions
  for all four.
- The Routine screen and the bar are read from the classic app twice, like
  the player: from the HTML and the changes in place that the stand-in page
  kept (`readRoutine`, `readBar` in `tools/diff/cases.mjs`), and from the
  elements of the real page (`routineOnThePage`, `barOnThePage` in
  `tests/classic-harness.test.cjs`). The core makes the same lists
  (`routinePage`, `barOnThePage` in `DiffReplay.kt`). A change to one of the
  three is a change to all three, and the readers stay strict. A number is
  compared to its last digit in Node, and on the real page as a browser
  gives it back, which is with six digits.
- Every whole-app step of every family says what the bar holds (`tb`) and,
  under the Routine tab, what stands on the Routine screen (`rp`), or that
  another screen was drawn there (`ro`). So the cases of every family hold
  the routine's rules, and a field that is new in every step makes every
  case longer. The WebAssembly tests replay the first cases of each family
  that are under a number of characters (`keepSmall` in
  `tools/diff-gen.mjs`), and a family whose cases have grown past its number
  is no longer among them: the generator says what the fixture holds of
  each family, and stops where that is under half of what was asked for.
- Whether a thing is on the page is asked at the moment of the tap, after
  the step's wait, and not when the step is chosen. The last hold of a série
  can end in that wait, which takes the routine's buttons out of the bar and
  puts the tabs back. A tap on a tab that is not there is made in the replay
  all the same, and the core has to refuse it. A tap on a button of the
  routine that has gone is not made: the engine's functions take a call
  whatever the page shows, as the classic app's one function behind its
  buttons does, and the cases that call it with no button hold them to that.
- The classic app can draw another screen under the Routine tab (the Undo of
  a delete draws History wherever the app is). A step then says only that
  another screen stands there, and the core keeps the routine's page. So
  does v2: an Undo leaves the screen that shows alone.
- The moment a countdown ends is the core's to say: `RoutineState.endsAt`
  and `PlayerTimer.endsAt`, as `ViewerState.settlesAt` is for the viewer's
  wait. It is the first reading of the clock at which a tick ends the
  countdown. A screen asks for a tick at that moment, beside its ticks of
  every quarter of a second, and ends nothing by itself. The classic app
  has no such moment, so no case compares it: `MomentsTest` holds it, a
  millisecond before the moment and on it. A new countdown names its moment
  and gets its test there.
- The app's two font files are cut from Inter 4.0 by `node tools/fonts.mjs`,
  which holds the list of their characters and says with `--check` whether
  the files in `shell/fonts/` are what it cuts. A character that the
  typeface has is added to that list and cut in, as the minus sign of
  "−25:30" was. `Words` draws only what the typeface lacks.
- A second run of the browser tests on one machine is given another first
  port (`EXV2_TEST_PORT=8790 playwright test …`). Each worker starts its
  server on a port counted from 8770, and two runs that count from the same
  port take each other's.
- Time passes in the app in one place, `Countdowns` in `app/`: a look at the
  clock every quarter of a second while something runs, and one more at each
  moment that the core names (`endsAt`). It also counts how late every end
  was noticed, for the Diagnostics report (`countdowns`). Something new that
  counts down is looked at and counted there, and its screen keeps no timer.
- A figure is never drawn at less than half its size as it is: thin lines
  come out broken. A small one is decoded as large as its place (`Thumb` in
  `Thumbs.kt`, and whoever shows it says when it has gone). A large one is
  handed to `drawPicture` with a name, which makes it small once and keeps
  it. Compose's word for this, `FilterQuality.Medium`, does nothing
  (`docs/rewrite/M4.md`, "A figure made smaller"). And a picture that the app
  makes is marked as finished (`setImmutable`), or it goes to the graphics
  card again at every frame.
- The copies in `img/thumb/` are what `tools/thumbnails.mjs` writes and no
  other tool's: their colours go on under the part that is empty. Without
  that a copy that is read at a smaller size gets dark specks along its
  outline, and a test measures all of them for it.
- A plain rectangle or a soft shadow whose edge falls within a pixel is one
  more kind of drawing, and so are letters of 162 pixels and more, and a field
  that is narrower than a pixel. Such an edge goes through `whole` (`Kept.kt`),
  a number that can be so large is a `LargeNumber`, and a bar that is filled to
  next to nothing is two pixels wide (`drawBar`). The first two do not show at
  two pixels to a point, so a new screen is tested at three and on a page that
  is shown a tenth larger as well.
- The Routine screen's tests (`tests/v2/routine.spec.cjs`) have the classic
  app's page write in the app's own font (`inTheAppsFont`), and then compare
  every line whole. What the app has the browser write over its canvas is in
  that font by itself (`BrowserField`). A machine can have the typeface among
  its own, as the cloud sandbox has, and GitHub's has not. Chromium is started
  for that with letters as the font has
  them (`tests/playwright.config.cjs`): by itself it makes each as wide as a
  whole number of pixels, and on GitHub's machine draws it with coloured
  edges. The two pages are read just before half a second and just
  before a full one after a phase began, and a tap that holds or carries on
  is made at one of the classic app's looks (`toALook`): the clock is shown
  rounded up, what is left to the nearest, and the classic app notices an end
  at its next look.
- Pictures of two pages are compared thing by thing (`tests/v2/pictures.cjs`),
  by what is not found next to its place and by measuring. A new thing on a
  page is added to the list that is read from the classic app's page
  (`classicPage`), and the test asks that each was measured in one window at
  least. A limit lies between what the two renderers come to by themselves
  and what the smallest planted mistake does: it is not widened without
  measuring both again.
  A comparison that fails goes on to the next and writes down what differs as
  two pictures in base64 (`pictures.txt` in the test's folder), which the
  workflow puts into its log. Look at them before a limit is touched.
- What the tests of the real app share is in `tests/v2/app.cjs`, and what
  those share that hold a screen to the classic app's page on one clock and in
  one font is in `tests/v2/beside.cjs`.
- Mistakes in `app/` are planted all in one build, each as
  `m(<number>, <right>, <mistake>)` with the number handed over by the test
  (`docs/rewrite/M4.md`, "Would the screen's tests notice a mistake"). A
  build for each takes several times as long. One that nothing notices is
  looked into before a step is written for it: it can be what the app does
  already. Both values are worked out whichever is taken, so a call that is
  to be left out stands behind `if (m(<number>, true, false))`.

Forty-seven more, learned in milestone 5:

- The History screen is one of three pages (`HistoryPage` in `core/`):
  the log, nothing logged, Settings. `HistoryEngine.page` is the one that
  stands there, or nothing while another screen shows. Like the Routine
  screen's it is drawn at the moments at which the classic app draws and is
  out of date in between: a day says "Today" until the next drawing. Every
  drawing is a new object, also when nothing on it has changed, and a screen
  puts its heat map back to this week then, as the classic app does.
- Yesterday, a streak and the squares of the heat map are steps of 24 hours
  from this moment, as in the classic app, and not days of the calendar.
  Where the clocks were turned a day can stand there twice or be passed over.
  Do not put that right in one of the two apps alone. Only the first day of
  the heat map, and how long ago a weight changed, go by the calendar
  (`Clock.midnight`).
- Days and numbers are written by the browser in the device's own language
  (`Language`, `BrowserLanguage` in `platform/`), or in English where the
  app's font cannot write that language (`orEnglish`). A new thing that a
  browser writes, such as a time of day, is one more function there. It comes
  into the words that `orEnglish` looks at, into `English`, and beside the
  classic app's own call in `tests/v2/platform.spec.cjs`. A sign that
  browsers write and the font lacks is cut in (`tools/fonts.mjs`).
- The generated cases are written in American English, whatever the machine's
  language is: the stand-in page makes it so (`tools/diff/classic.mjs`), and
  `tests/classic-harness.test.cjs` opens its browser in it.
- The History screen is read from the classic app twice, like the player:
  from the HTML (`readHistory`, from the first tag to the last) and from the
  elements of the real page (`historyOnThePage`). The core makes the same
  list (`historyPage` in `DiffReplay.kt`). A change to one of the three is a
  change to all three, and the readers stay strict.
- A case taps what stands in the HTML at that moment (`historyButtons`). A
  tap that is sent whatever stands there passes in Node, where the classic
  app hears any tap. It was the real page that did not have the button.
- What a screen works out of the log is grouped once and not looked up for
  each row. A log can hold 20,000 sets and a day 29 exercises, and what is
  fast on ten days is not fast on two years (`SpeedTest`,
  `tools/diff-speed.mjs`).
- Like the engines, `App` takes what a screen needs of the device as a
  parameter with a default (`language`, `history`), so that a build that does
  not draw with it yet compiles and runs as it did.
- The sheet of an exercise (`HistoryEngine.sheet`) lies over whatever screen
  shows and is worked out once, as it opens. It is one more layer over the
  screens (`HistoryEngine.over`), which `WayBack` asks before the player's.
  It is read from the classic app twice as well, after every step of every
  family (`readSheet`, `sheetOnThePage`), and made by the core in
  `sheetPage`. A change to one of the three is a change to all three.
- When a finger has a row, how far the row follows it and what puts it back
  is the core's to say (`Swipe`), and a screen decides nothing of it. It says
  where a finger goes that came down on a row, takes that finger for itself
  once `move` says so, and tells of every scroll and of every tap that the
  core does not hear of by itself (`tap`).
- A row is known by what its button deletes and by which of the rows with
  that button it is (`RowId`). Two weight changes that are read off one day's
  sets have the same button, so what is kept or drawn for a row goes by its
  `RowId`.
- A pull in a case is the whole of what a browser sends, and the row's place
  is compared after every event of it. A mouse that lets go of a row sends a
  click and a finger none (`node tests/chromium-touch.cjs`). The classic app
  swallows the next click in either case, which after a finger is the next
  tap on the screen. Such a tap is a step of its own (`lost`), of which the
  replay tells the core nothing: v2 swallows none.
- The rows of the stand-in page (`tools/diff/classic.mjs`) know what
  `js/app.js` asks of a row and stop at anything else, like the viewer's
  elements.
- On the History screen the replay taps what a case calls absent as well
  (all but a delete button), and the core has to refuse it. It leaves such a
  tap out while the classic app shows the grid under the History tab and the
  core still its page (`covered` in `DiffReplay.kt`). A new kind of tap needs
  that condition too.
- The History screen in `app/` is a list of lines (`linesOf`), of which only
  those on the screen are made: two years of weight changes are several
  hundred. No card of it is ever drawn whole. Each row draws its part of the
  card (`partOfCard`), and a line is known from one drawing to the next by its
  `key`, which for a row is made of its `RowId`.
- Compose makes every line of text a whole number of pixels high, which adds
  up down a list. Two texts under each other go through `TwoTexts`
  (`Parts.kt`), which makes them together as high as a browser does, and a
  text of several lines through `eachLineOf`.
- The chips of a day are counted in whole points, as `offsetWidth` counts
  them, and none is handed over wider than the room of them all: that is how
  the first one always shows. `Chips.shown` is right about what it is told.
- Down a list the app may stand up to three points higher than the classic
  app, and nowhere else. So a test reads the picture of a row, and of all that
  lies in it, where the app says that the row stands (`within` of a thing,
  `inItsRow` in `tests/v2/beside.cjs`). A new thing in a row is handed over
  with the row it is in (`its` in `tests/v2/history.spec.cjs`), or it is
  looked for in the wrong place.
- The classic app measures its calendar when it draws the page and at no other
  moment. After a change of the window a test has its page drawn anew before
  it compares, by a tap on its own History tab (`drawnAnew`), and does not
  tap the app, which sees to that by itself.
- After a finger's pull the classic app takes nothing of the next tap, so a
  test with real fingers (`fingersOn`) taps the classic app once more than the
  app. Chromium keeps the first 15 points of a finger's scroll to itself and
  Compose the first 8: how far a page went is compared with that much room.
- What the classic app has the browser ask (`confirm`) is a question of the
  app's own (`Questions` in `core/`). It lies over everything, is a layer that
  Back and Escape close as a no, and no key is a yes. A new question goes
  there, with a button that is named for what it does. Whoever draws it sees
  to it that this button does not come on under the finger that has just
  tapped.
- The user's files and the clipboard are ports (`UserFiles`, `Clipboard`), and
  a browser answers them only within a touch. So the core asks them in the
  same call that the tap makes, and a screen makes that call in the tap's own
  event and not after a frame. A test asks for them at a real tap
  (`atATap` in `tests/v2/platform.spec.cjs`).
- Settings are read from the classic app twice, like the other pages
  (`readSettings`, `settingsOnThePage`), and made by the core in
  `settingsPage`. What stands under "About" is read and not compared, because
  each app speaks of itself there. What a tap in them needs is part of its
  step: the answer to a question, the file, whether the clipboard takes a
  text. It is handed on in three places (`tapSettings` in
  `tools/diff/cases.mjs` and in `DiffReplay.kt`, `settingsTap` in
  `tests/classic-harness.test.cjs`), and what left the app is compared to the
  character.
- An import adds, in both apps (`importData` in `js/store.js` and in `Store`),
  and never takes away anything that is here: that is the owner's decision. It
  is not the merge of a sync (`Merge`), where a deletion counts on every
  device, and neither is made from the other. The two imports are written step
  for step alike, and the replay counts which of the rules a file met (`imports`
  in `DiffCasesFileTest`). `docs/rewrite/M5.md`, "An import adds", has the
  rules, each of which `ImportTest` says in words.
- What a browser says in words of its own, such as what is wrong with a file
  that is no JSON, is no part of a case: the generator puts a fixed text in
  its place (`NO_JSON`), and v2 has its own words.
- In the page test one DevTools session answers for the list of files, from
  the start of a case to its end (`Page.setInterceptFileChooserDialog`, which
  needs `Page.enable`). Playwright's own way is turned on when a test first
  listens, which can be too late for a tap. A file is put on the disk under a
  name that no step before had: a browser that is handed the same one again
  reports no change.
- A replay that agrees says something only while it is able to disagree.
  `DiffReplayTest` alters whatever a step of a case says of itself, one thing
  at a time, and the replay has to stop at that step. A new thing that a step
  says gets its alteration there (`alterations`).
- Sync is `GistSync` in `core/`, around the merge of milestone 1. It asks
  GitHub through a port (`Network`), and what it asks is the classic app's to
  the character. Nothing in it waits by itself: a round goes on when its
  answer comes, and `dueAt` names the moment at which the next one begins. An
  answer can come when the connection it was asked with has gone. So a round
  asks whether that is still there (`still`) before it stores, writes or notes
  anything.
- Whether the app can sync is for the policy of its page to say. `Main.kt`
  hands it a network only where `connect-src` names GitHub's address
  (`BrowserNetwork.mayAsk`), as `shell/index.html` does. Under a page that
  does not name it, Settings say that this preview does not sync, and a test
  runs the built app that way (`shellThatMayAsk` in `tests/v2/github.cjs`).
- v2 joins the gist of the app in daily use at one tap in its Settings, once
  on each device, and never by itself: the owner chose so. A build asks GitHub
  nothing before that tap. No test talks to GitHub: those of the core have
  `FakeGitHub`, and those in a browser a server of their own, or GitHub's
  addresses answered by the test.
- What v2 does otherwise in a sync on purpose is in no case. The generator
  leaves out the steps that lead there and says why (`someReply`, `syncTime`
  and `syncStep` in `tools/diff/cases.mjs`), and a plain test holds v2's side
  (`GistSyncTest`). A new such thing goes into both, and into
  `docs/rewrite/M5.md`.
- In the cases on sync `js/sync.js` is left to itself (`network` in
  `tools/diff/classic.mjs`), and an answer from GitHub is a step of its own.
  After every step the replay compares what went out, how many requests wait,
  when the next sync begins and which button is at work (`networkAgrees`). On
  the real page the test browser holds the requests, and an answer has been
  taken once the page has read its text (`github.taken` in
  `tests/classic-harness.test.cjs`).
- `BrowserNetwork` tells the browser one thing that the classic app does not,
  `cache: 'no-cache'`. GitHub lets a browser keep an answer for a minute, and
  whoever syncs within it would be given the shared file without what another
  device has just sent.
- The token of the user's gists is in the stored connection, and so in the
  copies of the data that stay on the device, in the setup code and in the
  headers of a request. It gets into no address, no message and no report.
  What the classic app syncs with is read when Settings are drawn and at the
  tap, and v2 keeps nothing of it before that tap.
- Until its first sync what is done in the preview is the preview's alone, and
  it says so. What was deleted there comes back before anything goes out
  (`Preview.comeBack`, which the sync calls through `GistSync.first`), and what
  was logged or changed there is asked about before GitHub is
  (`Settings.first`). Every way into a sync goes through both. What a sync
  comes to carry beside sets, preferences and weight changes is looked at in
  `Preview.own` as well.
- An Undo puts back what is not there (`Store.undelete`). A deletion that has
  gone out counts for good, so a set whose deletion has gone out comes back as
  a new one, a few milliseconds later (`Store.restoreEntries`). Whatever comes
  to send the deletions somewhere says so before it does
  (`Store.deletionsGoOut`).
- Weeks of training are played through on three devices that share a gist:
  many in the core's tests (`Weeks.kt`), and some in a browser with the classic
  app itself (`tests/v2/weeks.spec.cjs`). Beside them a book is kept by rules of
  its own. A change to what is merged, to when a sync begins, to an Undo or to
  what the preview takes in, gives back or leaves out goes through a few
  hundred rounds (`-Pexercises.weeks=300`) and a dozen in a browser
  (`EXV2_WEEKS`) before it is pushed. Where a round stops, play it with every
  step in words (`-Pexercises.weeks.seed`, `EXV2_WEEKS_TELL`) and find out
  whether the app, the book or the step is wrong, before any of them is
  changed.
- The preview is a device of its own in the list that the gist keeps, named
  beside the classic app on the same phone (`PreviewDevice`, "iPhone v2"). At
  the cutover that name goes.
- What the tests of the platform module share about its probe is in
  `tests/v2/probe.cjs`. What needs an address other than the page's has a
  server of its own (`hub` in `tests/v2/network.spec.cjs`), and the page's
  policy names it for as long as the test runs (`/__connect` in
  `tests/server.mjs`). The test runner's `bypassCSP` does not put a policy
  aside in WebKit, where the network's process asks it again. That the policy
  decides has its own test. What one page stores reaches another page of the
  same browser a moment later, in WebKit: a test reads it in the page that has
  written it, or waits until the two say the same.
- What stands under "About" is asked of what the app runs in (`Host`, which
  `BrowserHost` asks of the shell), and is the one part of Settings that is
  never out of date (`Settings.about`). `BrowserHost` knows the shell's words
  for the end of a look for a newer build by name: a new word goes there and
  into `tests/v2/host.spec.cjs`. Which app opens first is written in one place
  (`opensFirst` in `shell/boot.js`), which tells everyone who shows it.
- Of sync and of itself v2 says other things than the classic app, and what
  the classic app has the browser ask, v2 asks by itself. That is no reason to
  leave it out of the comparison: the test writes v2's words into the classic
  app's page, in that page's own elements and styles (`dress` in
  `tests/v2/settings.cjs`), and compares the two whole.
- A soft shadow is said in the three numbers that CSS has for it
  (`throwsShadow` in `Kept.kt`) and never handed to Compose as it is: the two
  mean other things by them. Its radius is a whole number of pixels. Any other
  is one more kind of drawing, which shows only on a page that is made larger.
- On the web Compose gives the keyboard to whatever is pressed, and scrolls
  until that stands there whole: at a finger on a tile at the edge, at a tap on
  a word at the edge, and when the window becomes lower. A browser does none of
  this, and since milestone 7 the app does not either (`Sight` in
  `Scrolling.kt`). What the app has to bring into sight it asks for there
  (`session.sight.bring`): Compose's own word for it does nothing by itself.
- What a test finds too small to be missed is measured, and a limit is set
  between what the two renderers come to by themselves and what the smallest
  planted mistake does (`LIMIT` in `tests/v2/pictures.cjs`). A new limit is
  run on all the screens before it is believed: small figures and thin ones
  vary by more than large ones.
- What the browser has to know for what it is, a field that a token is pasted
  into or a code that is selected and taken along, is an element of the page
  that lies over the canvas (`OverTheCanvas` in `platform/`, laid by `Laid` in
  `SyncPart.kt`). It shows its letters and nothing else, and the app draws what
  they stand on. The element knows nothing of what the app draws over it and
  would lie on top. So the bar at the foot and the message say where they are
  (`barAt`, `messageAt` in `Session.kt`) and are cut out of it, and while a
  question is open it is not there. Whatever else comes to lie over such a page
  is one more thing to tell it.
- What such an element hears of a finger or of the wheel it says again to the
  canvas under it, or the page could not be scrolled from there. The finger has
  another number then, and is heard within the canvas's own tree (its shadow
  root) and not around it, where the shell counts fingers. Its tests need no
  app and run in both browsers (`tests/v2/fields.spec.cjs`).
- How wide the line around a field is, is measured (`widthsAround` in
  `tests/v2/pictures.cjs`): whoever reads a thing off the classic app's page
  says of each side how many points it has (`linesOf` in
  `tests/v2/beside.cjs`), or `true` where the test browser draws another width
  than a phone. A field whose edge falls between two pixels fails as well,
  unless its reader says why it may (`shadow`, `uneven`, `pressed`).
- A test takes its picture of the whole window and cuts out of it what it
  needs. Asked for a part (`clip`), Chromium draws that part anew, some
  hundredths of a pixel aside. And it changes the window with `resize`
  (`tests/v2/beside.cjs`), which waits until the canvas has the new size and
  the classic app's page has been told of its own (`windowSized`): both come
  with a frame of the browser's, which no clock of a test moves.

Five more, learned in milestone 6:

- `App` is started for one of two stages. The preview (`Stage.PREVIEW`) works
  on a copy of the data under `exv2.data.`. After the cutover (`Stage.LIVE`)
  the app works on the classic app's own keys, and `App.preview` is null.
  Nothing outside `App` asks which of the two it is. No build is started with
  `LIVE` before the owner has said so.
- The generated cases that work the whole app run `App(stage = Stage.LIVE)`
  itself. A part of the app that needs another is given it in `App` and
  nowhere else, and the replay (`DiffReplay.kt`) puts nothing together by its
  own hand.
- What the preview still holds is taken in piece by piece (`Takeover`). A
  piece is deleted from the preview's keys once storage has taken it in its
  new place, and not before, so that a start which is cut short goes on at
  the next one. The connection to the gist goes last, because it says whether
  what was deleted in the preview was deleted everywhere. A key that the
  preview comes to keep gets its piece there, and until then `Preview.COPIED`
  or `Preview.MERGED` names it, or it is deleted with the rest.
- After the cutover the classic app is another page that writes the same
  data. `Store` knows the text under every key it has read or written
  (`known`) and tells by that what somebody else wrote
  (`Store.changedOutside`). A new way of writing in `Store` notes its text
  there, and gets its line in the test that goes through all of them
  (`whatAnotherPageHasWrittenIsNewsOnceAndWhatIsWrittenHereIsNone`).
- What a part of the app reads at the start and keeps in mind is read again
  when another page has written (`RoutineEngine.reread`). Better is to keep
  nothing: the store hands out a parsed value for as long as its text is the
  same.

Twenty more, learned in milestone 7:

- What is v2's own and has nothing to be held to in the classic app (Today,
  the keyboard, the palette, links, the weeks in a row) is held by plain
  tests. Where a key or a link does what a tap does as well, the test does
  the key on one device and the tap on another and compares all that can be
  seen and all that is stored (`same` in `KeyboardTest`).
- What to train today is read off the log (`Today`), and nothing of it is
  stored. Nothing counts from Série A to H: what usually came next comes
  next. The plan of a day stays the same until midnight, because it is worked
  out from the days before.
- What a screen works out of the whole log at every drawing is kept with the
  list it was read off and with the day, and is worked out again when either
  is another one (`Today.seen`). The store hands out the same list until
  something is written.
- A key that is pressed on the canvas is offered to the app before Compose
  hears of it (`BrowserPage.onKey`), and what the app takes is nobody else's
  until the key lifts. Without that Space and Enter press what the mouse
  clicked last. The app draws no ring around what has the keyboard. If it ever
  does, Space and Enter belong to what was walked to with Tab, and that rule
  comes with the ring.
- A key does its work once for each time it goes down (`KeyPress.held`). Only
  what erases and the arrows of the palette go on while it is held. A new key
  goes into `App.keyboard`, into `Keys.HELP`, into the list of keys in
  `KeyboardTest` and into the table in `docs/rewrite/M7.md`.
- A link into the app is a format (`Places`): people write links down. A new
  kind is a line more in
  `PlacesTest.aLinkOnceWrittenDownLeadsToTheSamePlaceForever`, and no line
  there is ever changed. A link starts nothing that runs for long, is followed
  only while nothing is open and nothing runs, and is taken out of the address
  once it was followed.
- What comes on with no touch of the user's, as the player of a link does,
  says so (`Layer.tapped`) and is counted by Back from the first touch on. A
  screen tells of every finger that lifts (`App.touched`).
- The palette and links ask `App.free()`: nothing lies over the screens and
  nothing runs. What the app gains that does goes in there, and `App.quiet()`
  has it by that. `quiet()` asks for more, because a new start would take it
  away: the Undo in the message at the foot, and what Settings have under way
  with GitHub or a file. No key, no link and no tap waits for those.
- The note at Done is the one sound that the classic app does not have. The
  replay puts it where it belongs in what the classic app did
  (`withTheNoteAtDone` in `DiffReplay.kt`), so that every step of every case
  still compares every sound. A sound or a vibration that is added is added
  there in the same way.
- The bodies of the `js("…")` functions stand in the built probe as they were
  written (`probe.import-object.mjs`). A mistake can be planted there without
  building anything, and the browser tests then take ten seconds.
- What is v2's own on a screen is written into the classic app's page by the
  test, in that page's own elements, colours and letters (`tests/v2/today.cjs`,
  and `dress` in `palette.spec.cjs`), and the two are compared whole. A change
  to such a part is a change to both.
- Such a part is laid out in whole points, every line of its text as well (its
  `lineHeight` is a whole number of `sp`). Then both renderers put it at one
  place on every screen, and the test holds it to six tenths of a point
  (`exact` in `pictures.cjs` and `beside.cjs`). By the limits that the classic
  app's own parts need, one that stands a point too high goes through.
- What moves by itself is in `Motion.kt`, and is little. What a tap has done
  is there in the tap's own frame, and what moves only rounds it off. How far
  it has got is read while it is placed or drawn and at no other time. It asks
  at every frame whether it may (`still`: a countdown runs, or the device asks
  for calm), and it brings no new kind of drawing. A new one has its frames
  measured in `tests/v2/motion.spec.cjs`, against the curve as the browser has
  it.
- Compose calls the function that is handed to `onSizeChanged` whenever it is
  another one than before, as if the size had changed, and one that reads
  something that changes is another one at every drawing. So it is remembered
  (`Found` in `PaletteScreen.kt`): without that the palette's list moved under
  the mouse.
- Compose writes new words over old ones in the page that a screen reader is
  told from, and leaves the old ones there where nothing is said any more.
  What stops saying something says an empty text (`Told.kt`), or somebody who
  looks for the old words finds them.
- A screen reader presses the thing that it is told of, and the app hears of a
  click on that and of no finger on its canvas (`Fingers` hears nothing). So
  what has to come with a tap, such as waking the sound that ends a countdown,
  is done where the tap is taken (`Session`), also where the finger that lifts
  sees to it already. A test presses it the same way
  (`told => told.click()` in `tests/v2/today.spec.cjs`).
- A key that is pressed in a field of the browser's own is heard twice: by the
  field, which asks the app about it (`onKey` of `BrowserField`), and then by
  the window, where it counts as one that something else has taken. What the
  app does with a key it does at the first of the two.
- The words that a browser brings up beside a mouse that rests, where the
  classic app has a `title`, are handed to it by the app (`saysToAMouse` in
  `app/`): the body of the page wears those of what lies under the mouse. What
  they say is the core's. A test rests the mouse on both pages and compares
  the title that a browser would find there (`wordsAt` in `tests/v2/app.cjs`).
- In the classic app the bars are part of the page, so a finger or the wheel
  that begins on one scrolls it. On a canvas a bar keeps what lands on it. So
  each bar of v2 hands it on (`scrollsThePage` in `Scrolling.kt`), and each
  screen says what it is scrolled by (`Scrolls`). A new bar and a new screen do
  the same, and get their line in `tests/v2/scrolling.spec.cjs`.
- A page that is loaded again while the test's clock stands still never
  starts. `context.clock.resume()` comes before the reload.

Eight more, learned in milestone 8:

- A tag that begins with `v` publishes a release, and a release is public. No
  tag is pushed before the owner has said so.
- A release holds what the two apps ask their host for (`site` in
  `tools/release.mjs`): the list in the classic app's worker (`SHELL`) and what
  `v2/release.json` lists. A file that an app starts to ask for goes on one of
  the two lists. The browser test of the release fails at a request that finds
  nothing (`tests/v2/release.spec.cjs`).
- The folder of a release has one address, whoever makes it and whenever. So
  nothing goes into it that is not the site's: no date, no commit, not the
  address itself. `README.txt` in it is the same in every release.
- How a folder gets its address is a format of others (`unixfs-v1-2025`), and
  `tools/cid.mjs` keeps to it. The addresses in `tests/release.test.mjs` were
  said by another program: a change that moves one of them is wrong.
- New drawing code (`v2/app/skiko.*.wasm`, with a new Compose) can bring other
  people's work along. `THIRD-PARTY.txt` names the one it was written for, and
  there is no release with another until somebody has looked
  (`docs/rewrite/M8.md`, "Whose work is in v2").
- v2 gets its modules from its own worker, which says what kind of file each
  is. That is why it starts from a host that knows no `.mjs` and no `.wasm`.
  Nothing of the app is loaded before the worker answers for the page.
- Two lists of files with their bytes are not compared with `deepEqual`: when
  they differ, the test runner writes out megabytes and runs out of memory.
  Compare a line for each file, with its length and its hash (`listed`).
- Headless Chromium calls every page fit to be installed
  (`Page.getInstallabilityErrors`), also one without a manifest. A test asks for
  the manifest and for the real sizes of the icons.

## Building v2

```
node tools/glyphs.mjs             # fails if a text holds a character the app cannot write
./gradlew :spike:logic:jvmTest
./gradlew :spike:logic:wasmJsBrowserDistribution :app:wasmJsBrowserDistribution
node tools/assemble-v2.mjs        # writes v2/ and v2/release.json
node tools/budget.mjs             # fails if the build is over its size budget
```

Compose needs Google's Maven repository (`dl.google.com`). Where that host is
not reachable, push the branch instead: the "v2 build" workflow builds with
read-only access, and a second job commits `v2/` to the pushed branch (never
to `main`). Wait for that commit and pull it before pushing again. A third
job runs the shell's tests in Chromium and WebKit against the fresh build.
The core and the platform module need no Compose: add
`-Pexercises.withoutCompose` to leave `app/` out, and `core/` and
`platform/` build and test anywhere.

Where Compose can be built, the app is looked at before it is pushed:
`node tools/assemble-v2.mjs --out <a folder> --quick`, then
`node tests/server.mjs` and one request to `/__v2?to=<that folder>` serve it
at `/exercises/v2/` beside the classic app. `v2/` itself is committed by the
workflow and by nothing else. To run the tests of the screens
(`real`, `routine`, `history`, `settings`, `sync`, `today`, `palette`, `links`,
`motion`, `keys` and `scrolling.spec.cjs` in `tests/v2/`) on a change before it
is pushed, assemble into `v2/`, run the tests, and put the folder back before
committing (`git checkout -- v2 && git clean -fdq v2`).

A release, from a checkout with nothing changed in it and with its whole
history (`docs/rewrite/M8.md`):

```
node tools/release.mjs            # writes release/: the zip, the IPFS file, the source, their hashes and the notes
node tools/cid.mjs <a folder>     # the address of a folder, a file, or what is in a .car file
```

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
./gradlew :core:jvmTest                                   # all 17,042 generated cases
./gradlew :core:jvmTest -Pexercises.diff.cases=600        # a quick run; -Pexercises.diff.seed=2 for other cases
./gradlew :core:jvmTest -Pexercises.diff.export=<backup file>   # the same from a real backup
./gradlew :core:jvmTest -Pexercises.weeks=300 --tests 'exercises.core.ManyWeeksTest'   # weeks of training on three devices that sync, played 300 times
node tools/diff-gen.mjs --explain A00042                  # one case that disagrees, every text in full (G00042: one on the Exercises screen, P00042: one on the player, V00042: one on the image viewer, R00042: one on the Routine screen, L00042: one on the History screen, D00042: one in Settings, N00042: one on sync)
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
npx playwright test --project=chromium update             # one browser, one file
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
playwright test -c tests --project=chromium platform network host fields weeks
```

The tests of the screens (`real`, `routine`, `history`, `settings`, `sync`,
`today`, `palette`, `links`, `motion`, `keys` and `scrolling.spec.cjs` in
`tests/v2/`), `numbers.spec.cjs` and `release.spec.cjs` run the built app
committed in `v2/`, in Chromium only. `tests/fixtures/m0/` is the shell as
milestone 0 shipped it: the tests install it and then update to today's. Do not
change it.

What a release is made with, without a browser (Node, git and Python 3):

```
node --test tests/release.test.mjs
```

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
