# The rewrite, milestone by milestone

Exercises is being rewritten in Kotlin Multiplatform and WebAssembly. The plan
is the roadmap, "Exercises Rewrite Roadmap": twelve milestones, M0 to M11, with
a gate on real devices after M2. This folder holds what each milestone found:
the numbers the roadmap asks for, what was decided on the way, and what the
next milestone inherits.

The app in daily use is the **classic** version, 1.99, at the repository root.
The rewrite is **v2**. Both are served from the same site and the same
installed app, and a switch leads from one to the other.

## Milestones

| | Milestone | State | Notes |
| --- | --- | --- | --- |
| M0 | Spike and measurements | Built and measured in Chromium. The iPad's report is in. The reports from the iPhone and the Mac app are still to come. | [M0.md](M0.md) |
| M1 | Core port | Done. It agrees with the classic app's own code on 10,042 generated cases and on the real backup file. | [M1.md](M1.md) |
| M2 | Shell, offline, the gate | Written and tested in Chromium and WebKit. The gate: on the iPad two checks pass and none fails, and the owner left two out of the round and settled its question on 19 December 2026: the screens stay Compose. The reports from the iPhone and the Mac app are still to come. | [M2.md](M2.md) |
| M3 | Grid and player | Two screens are drawn, in Compose (`app/`): the Exercises screen with its filters, ticks, themes and the memory of where each view was left, and the player with its steppers and its countdown, the keypad for a weight, and the figure on a screen of its own with pinch, double tap and drag. In the built app each is tested with the classic app's own page open beside it. They stand on the browser's side of the core's ports (`platform/`), on rules in the core that agree with the classic app on 1,000 generated cases each for the Exercises screen, the player and the image viewer, and on data of the app's own that keeps up with the classic app's and never changes it. On a device: the iPad's reports of the grid and of the build with the player are in. Scrolling passes, and the first start of the newer build took 0.44 s. Whether a chime sounds is not known yet. The browser's Back takes away what lies on top, the keypad, the figure's screen, the player, which is v2's own: the classic app leaves from wherever it stands. | [M3.md](M3.md) |
| M4 | Routine | The Routine screen is drawn in Compose: the overview of the cycle, a série in its player with the ring around its clock, the page after a série, and the bar at the foot, which holds the routine's buttons while a série is live. In the built app it is compared with the classic app's own page thing by thing, both written in one font, on phones, tablets and wide windows, in light and in dark. It stands on rules in the core that agree with the classic app on 1,000 generated cases. A hold ends at its very moment, and the Diagnostics screen says how late each end was noticed. No device has run it yet, and the milestone's own test, a session of two hours on the phone, is still to come. | [M4.md](M4.md) |
| M5 | History, settings, sync | The rules are written in the core: the History screen with the sheet of an exercise and the swipe that uncovers a row's delete button, Settings with export, import and the resets, and the sync through a gist, with the browser's side of its requests. They agree with the classic app on 1,000 generated cases each and on the real page in Chromium, and days and numbers are written in the device's own language. What stands under "About" is asked of the shell: which build runs, whether there is a newer one, and the way to the classic app. The screen itself is not in a build yet. Once it is, the preview joins the gist of the app in daily use with one tap in its own Settings, as the owner decided on 29 December 2026. | [M5.md](M5.md) |
| M6 | Cutover | The rules for the data are written in the core: what was logged in the preview gets into the classic app's data and nothing that is there is lost by it, and the two apps live on one set of data from then on. No build does it yet: it waits for the screens of M5, for two weeks of daily use, and for the owner's word on how the switch is made. | [M6.md](M6.md) |
| M7 | Feel | The rules are written, in the core and for the browser: what to train today, the summary at the end of a list, the weeks in a row, the keyboard, a palette to find anything by typing, links to an exercise or a day, and a note at Done. The Diagnostics screen has the haptics experiment, which waits for an iPhone. No screen draws the new things yet. The motion pass belongs to the screens and is open. | [M7.md](M7.md) |
| M8 | Portable, content-addressed | Everything that needs no account and no wallet is written and tested: a release out of a tag, with the whole site as one zip that runs from any host for plain files or from Python's own server with no internet, the same folder as one IPFS file with its address, the source with its history, and their hashes. Nothing has been released yet. Pins, an extra mirror and a copy on Nostr wait for the owner's decisions. | [M8.md](M8.md) |
| M9 | Names, signed updates | The part that needs no decision is written and tested in Chromium and WebKit: an installed app that finds its own address gone takes a newer build from another one, if the owner has signed it, and nothing else. The signature is made with a command that every Mac has. No key has been made and no other address is listed, so nothing changes on a device yet. The long-term address waits for the owner's decision, and with it DNSLink and a helper for moving. | [M9.md](M9.md) |
| M10 | Sync without a vendor | The rules and the browser's side are written, and tested in Chromium and WebKit with relays of the tests' own: devices that share a secret leave their data for each other at a few public relays, encrypted, with no account anywhere. The gist stays beside it. The page may not ask a relay yet and no screen shows the card: both wait for the owner's decision. No real relay has been asked anything. A direct connection between two devices was tried and is not taken. | [M10.md](M10.md) |
| M11 | Native targets | Optional | |

## Decisions

The roadmap lists ten open decisions (section 18). They are answered one at a
time, as they come up.

| | Decision | Answer | When |
| --- | --- | --- | --- |
| 1 | What draws the screen | Option C: Compose screens inside a hand-written HTML shell. One interface on iPhone, iPad, Android phones and tablets, Mac, Windows and Linux. Confirmed at the gate: HTML screens were offered after the iPad's numbers, and the owner stayed with Compose ([M2.md](M2.md#what-the-gates-question-came-to)). | 17 Dec 2026, confirmed 19 Dec 2026 |
| 2 | Where the preview lives | Inside the app: `v2/` of this repository and this site, with its own worker and its own key prefix. Not a second repository. | 17 Dec 2026 |
| 3 | The test bench | Open. The Diagnostics report records each device and its system. | |
| 4 | One set of screens for every platform | Yes | 17 Dec 2026 |
| 5 | A long-term address | Open (M9) | |
| 6 | Pins | Open (M8) | |
| 7 | Sync direction | Open (M10) | |
| 8 | Moving figures | Open (M7) | |
| 9 | Android | In scope | 17 Dec 2026 |
| 10 | Mirrors beyond HTTPS | Open (M8) | |

Also decided on 17 December 2026:

- The app that was "v99" is the classic version and is labelled 1.99. The
  rewrite is v2.
- A switch leads from each version to the other, and v2 can be made the one
  that opens.
- The size of the first download (about 4 MB, against 67 kB) is accepted for
  now. A later release should lean on what each platform already has built in.
- The first install shows a progress bar.

And on 29 December 2026:

- v2 joins the gist that the classic app syncs with by one tap in its own
  Settings, and never by itself ([M5.md](M5.md#how-the-preview-joins)).
- An import adds a backup to what is stored, in both apps, where it took the
  place of it before ([M5.md](M5.md#an-import-adds)). The classic app has it
  from build 101 on.

## Where the build departs from the roadmap

| | The roadmap | What was done | Why |
| --- | --- | --- | --- |
| Results | Each milestone writes what it found into the roadmap document | They are written into this folder | The roadmap document is left as it is for now |
| The Today entry (05) | "The next série in your A to H rotation" | What usually came next, read off the log | The eight séries are halves of longer sessions, and nobody has to train all of them. [M7.md](M7.md#what-to-train-today) |
| JSON (07) | kotlinx.serialization | The core has a JSON layer of its own | The stored text has to be, to the character, what the classic app's `JSON.stringify` writes. [M1.md](M1.md#decisions-taken-on-the-way) |
| What signs for the relays (13) | "A small audited library" | The small library by the author of the audited one. Its first version was audited, today's was not | What a relay holds is protected by the browser's own encryption. The signature only makes the relay take it. [M10.md](M10.md#what-signs) |
| Signed updates (12) | "The worker refuses anything that is not signed and newer" | The page does it, and only for what comes from an address that is not the app's own | The app's own address hands out the worker, and the browser takes that without asking. [M9.md](M9.md#where-this-is-not-what-the-roadmap-says) |

## Where things are

| | |
| --- | --- |
| `shell/` | The start page, its script, the worker, the copy of the stored data and the Diagnostics screen. Hand-written. |
| `core/` | The rules of the app in pure Kotlin: data, merging, the routine, the player, what the Exercises, the Routine and the History screen show and do, what to train today, the keyboard and links. No Compose and no browser. |
| `platform/` | The browser's side of the core's ports: storage, the clock, the device's language, sound, vibration, the screen staying on. The one module that calls JavaScript. `platform/probe` is for its tests only. |
| `app/` | The screens, drawn with Compose. What a screen shows and what a tap does is the core's to say, and what is asked of the browser goes through `platform/`. |
| `spike/logic` | Milestone 0's module without Compose, which the Diagnostics screen still runs for comparison. The measuring app that stood beside it went when `app/` came. |
| `tools/assemble-v2.mjs` | Puts a build together as `v2/` and writes `release.json`. |
| `tools/budget.mjs` | Holds a build to the roadmap's size budget. |
| `tools/glyphs.mjs` | Holds every text the app can show to the font the app brings along. |
| `tools/release.mjs`, `tools/cid.mjs` | Make a release: the site as a folder that runs anywhere, and that folder's address on IPFS. |
| `shell/elsewhere.js` | The other addresses that a newer build may come from, the keys it has to be signed with, and how that is checked. |
| `shell/sign.js`, `shell/vendor/` | What signs the messages to the relays: a library that others wrote, as they publish it, and what asks it. |
| `THIRD-PARTY.txt` | Whose work is in v2, and their licences. |
| `tools/thumbnails.mjs`, `img/thumb/` | The small copy of each figure that the grid shows, and what makes it. |
| `tools/diff-gen.mjs`, `tools/diff/` | Run the classic app's own code on generated cases and write down what it does, for the core's tests. |
| `tools/gen-catalog.mjs` | Writes the core's catalog from the classic app's `js/data.js`. |
| `v2/` | What is served. Generated, never edited by hand. |
| `tests/` | Browser tests (`tests/v2/`, in Chromium and WebKit), the measuring scripts, and a server that behaves like GitHub Pages. |
| `CLAUDE.md` | The rules for every change, and how to build and test. |
