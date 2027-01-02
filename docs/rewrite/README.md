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
| M5 | History, settings, sync | The History screen is drawn in Compose: the three numbers, the calendar with its own scroll, the days with their chips, the day that is open with its exercises, the weight changes, the sheet of an exercise, and the row that is pulled aside to delete, with its Undo. In the built app it is compared with the classic app's own page thing by thing, in windows of many sizes, in light and in dark, in English, Portuguese and German, and under real fingers. It stands on rules in the core that agree with the classic app on 1,000 generated cases and on the real page in Chromium, and the days and numbers are written in the device's own language. Settings are drawn and compared in the same way: export and import, the two resets with a question of the app's own before each, the themes, and what the app says of itself, with the look for a newer build and the way to the classic app. Sync through the gist asks GitHub what the classic app asks, to the character, and has its card in Settings. The preview joins the classic app's gist at one tap there, and never by itself. It is live since 2 January 2027, and no device has reported on it yet. | [M5.md](M5.md) |
| M6 | Cutover | The rules for the data are written in the core: what was logged in the preview gets into the classic app's data and nothing that is there is lost by it, and the two apps live on one set of data from then on. No build does it yet: it waits for two weeks of daily use on the devices, and for the owner's word on how the switch is made. | [M6.md](M6.md) |
| M7 | Feel | What to train today stands on a card above the exercises, with a button that goes on with it and a view of the day's own. The player's last page says what was done and which weights went up, and the History screen how many weeks in a row it was. On a keyboard every screen has its keys, and "/" finds anything by typing. Links lead to an exercise, a série or a day. There is a note at Done, and a little motion that stands still over a countdown. A finger or the wheel on a bar scrolls the page, as in the classic app, and a page no longer scrolls by itself because something on it was touched. The rules are in the core, held by plain tests, and in the built app each of the parts is compared with one like it in the classic app's own page, and what moves is measured frame by frame. The haptics experiment on the Diagnostics screen waits for an iPhone, and so does a week of use. | [M7.md](M7.md) |
| M8 | Portable, content-addressed | Everything that needs no account and no wallet is written and tested: a release out of a tag, with the whole site as one zip that runs from any host for plain files or from Python's own server with no internet, the same folder as one IPFS file with its address, the source with its history, and their hashes. Nothing has been released yet. Pins, an extra mirror and a copy on Nostr wait for the owner's decisions. | [M8.md](M8.md) |
| M9 | Names, signed updates | Not started | |
| M10 | Sync without a vendor | Not started | |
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

## Where things are

| | |
| --- | --- |
| `shell/` | The start page, its script, the worker, the copy of the stored data and the Diagnostics screen. Hand-written. |
| `core/` | The rules of the app in pure Kotlin: data, merging, sync, the routine, the player, what the Exercises, the Routine and the History screen and Settings show and do, what to train today, the keyboard and links. No Compose and no browser. |
| `platform/` | The browser's side of the core's ports: storage, the clock, the device's language, sound, vibration, the screen staying on, the user's files, the clipboard, the network, the keyboard, links, and the shell that the app runs in. The one module that calls JavaScript. `platform/probe` is for its tests only. |
| `app/` | The screens, drawn with Compose. What a screen shows and what a tap does is the core's to say, and what is asked of the browser goes through `platform/`. |
| `spike/logic` | Milestone 0's module without Compose, which the Diagnostics screen still runs for comparison. The measuring app that stood beside it went when `app/` came. |
| `tools/assemble-v2.mjs` | Puts a build together as `v2/` and writes `release.json`. |
| `tools/budget.mjs` | Holds a build to the roadmap's size budget. |
| `tools/glyphs.mjs` | Holds every text the app can show to the font the app brings along. |
| `tools/release.mjs`, `tools/cid.mjs` | Make a release: the site as a folder that runs anywhere, and that folder's address on IPFS. |
| `THIRD-PARTY.txt` | Whose work is in v2, and their licences. |
| `tools/thumbnails.mjs`, `img/thumb/` | The small copy of each figure that the grid shows, and what makes it. |
| `tools/diff-gen.mjs`, `tools/diff/` | Run the classic app's own code on generated cases and write down what it does, for the core's tests. |
| `tools/gen-catalog.mjs` | Writes the core's catalog from the classic app's `js/data.js`. |
| `v2/` | What is served. Generated, never edited by hand. |
| `tests/` | Browser tests (`tests/v2/`, in Chromium and WebKit), the measuring scripts, and a server that behaves like GitHub Pages. |
| `CLAUDE.md` | The rules for every change, and how to build and test. |
