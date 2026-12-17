# Exercises: notes for whoever changes this repository

Two apps live here, served from one GitHub Pages site.

- **Classic** is the repository root: `index.html`, `js/`, `css/`, `sw.js`. It
  is version 1.99 (build 100), has no build step, and is the app in daily use.
  It is also the specification for the rewrite.
- **v2** is the rewrite in Kotlin Multiplatform and WebAssembly. Its sources
  are `shell/` (hand-written HTML and JavaScript) and the Gradle modules under
  `spike/` (milestone 0; `core/` and `app/` follow). It is served from `v2/`,
  which is generated and never edited by hand.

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
  so an older page can meet a newer worker. Its two caches and its messages
  are a format. Change them only in ways an older page still understands.
- All `gabrielom.github.io` sites share one origin, and so one `localStorage`
  and one Cache Storage. Prefix every key and cache name (`exercises.`,
  `exercises-v<n>` for the classic; `exv2.`, `exv2-` for v2), and never delete
  what is not yours.
- v2 reads the classic's stored data for its size only until the cutover
  milestone. It writes nothing under `exercises.*`.

## Building v2

```
./gradlew :spike:logic:jvmTest
./gradlew :spike:logic:wasmJsBrowserDistribution :spike:compose:wasmJsBrowserDistribution
node tools/assemble-v2.mjs        # writes v2/ and v2/release.json
```

Compose needs Google's Maven repository (`dl.google.com`). Where that host is
not reachable, push the branch instead: the "v2 build" workflow builds with
read-only access, and a second job commits `v2/` to the pushed branch (never
to `main`). Pull that commit before working on.

Pages serves `main`, so `v2/` reaches the live site by pull request. Squash
when merging: the branch carries one copy of the built files per build.

Versions are pinned in `gradle/libs.versions.toml` and nowhere else. The
release label is `exercises.v2.version` in `gradle.properties`.

## Testing

```
node tests/server.mjs &                                   # this folder, served like GitHub Pages
node tests/v2-shell.test.cjs                              # the shell, with a stand-in for the app
node tests/v2-real.test.cjs                               # the shell around the built app in v2/
OLD_BUILD=<checkout of the previous classic build> node tests/classic-update.test.cjs
```

The browser tests need Playwright with Chromium, installed outside this
repository. They are plain Node scripts on purpose: the test runner arrives
with milestone 2.

Two more scripts measure and judge nothing. Their numbers are quoted in
`docs/rewrite/`, so run them again before changing a number there:

```
node tests/measure-chromium.cjs                           # starts, memory, compile times
node tests/experiments/code-cache.cjs                     # when Chromium reuses compiled WebAssembly
```

Numbers from a build machine say how the pieces behave. How fast a device is
comes from the Measure panel in v2, on the device.

To deploy a change to the classic app, bump `VERSION` in `sw.js` and `BUILD`
in `js/app.js` together.
