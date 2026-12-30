package exercises.core

import exercises.core.fakes.FakeClock
import exercises.core.fakes.FakeDevice
import exercises.core.fakes.MemoryStorage
import exercises.core.fakes.RecordingEffects
import exercises.core.json.Js
import exercises.core.json.Json
import exercises.core.json.JsonArray
import exercises.core.json.JsonObject
import exercises.core.json.JsonValue
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlin.time.TimeSource

/**
 * Measures, and judges nothing about time: how long the data functions take
 * on a log of 20,000 sets, which is about two years of heavy use. The numbers
 * are printed. docs/rewrite/M1.md quotes them beside the classic app's, which
 * tools/diff-speed.mjs measures on the same data in the same way.
 *
 * It runs with the other tests so that it runs where the code will run: as
 * WebAssembly. What it checks is only that the functions did their work.
 */
class SpeedTest {
    private val sets = 20_000
    private val start = 1_735_689_600_000L       // 1 January 2025
    private val apart = 3_000_000L               // 50 minutes between sets

    private fun entry(i: Int): JsonObject {
        val ex = Catalog.exercises[i % Catalog.exercises.size]
        val t = start + i * apart + i % 7
        return JsonObject.build {
            put("t", t)
            put("d", Calendar.dayString((t - 180 * 60_000L).floorDiv(Calendar.DAY_MS)))
            put("ex", ex.id)
            put("mode", if (i % 3 == 0) "time" else "reps")
            put("v", if (i % 3 == 0) 45 else 12)
            if (i % 2 == 0) put("w", 42.5)
            if (i % 5 == 0) put("side", if (i % 10 == 0) "L" else "R")
            if (i % 4 == 0) put("routine", true)
        }
    }

    /** The middle one of several runs, in milliseconds, after two runs that do not count. */
    private inline fun measure(runs: Int = 7, block: () -> Unit): Double = measure(runs, {}) { block() }

    /** The same, with something made ready before each run that is not part of the time. */
    private inline fun <T> measure(runs: Int = 7, ready: () -> T, block: (T) -> Unit): Double {
        repeat(2) { block(ready()) }
        val took = DoubleArray(runs) {
            val with = ready()
            val mark = TimeSource.Monotonic.markNow()
            block(with)
            mark.elapsedNow().inWholeMicroseconds / 1000.0
        }
        took.sort()
        return took[runs / 2]
    }

    private fun ms(n: Double): String = (Js.round(n * 10) / 10).toString()

    @Test fun howLongTheDataFunctionsTakeOnALargeLog() {
        val storage = MemoryStorage()
        val clock = FakeClock(start + sets * apart + 60_000, offsetMinutes = -180)
        val device = FakeDevice("Mac")
        val logText = Json.stringify(JsonArray(List(sets) { entry(it) }))
        storage.map["exercises.log"] = logText
        storage.map["exercises.v"] = "1"

        val store = Store(storage, clock, device)
        store.init()
        val sync = Sync(store, clock)
        val ex = Catalog.exercises[3]
        val today = store.today()

        val threeSets = JsonObject.build { put("ex", ex.id); put("mode", "reps"); put("v", 12); put("w", 42.5) }

        var read: List<JsonValue> = emptyList()
        val firstRead = measure { read = Store(storage, clock, device).log() }
        assertEquals(sets, read.size)
        val readAgain = measure { read = store.log() }

        // The first change after a start: on a store that has read the log and written nothing yet.
        val elsewhere = MemoryStorage().also { it.map.putAll(storage.map) }
        val firstChange = measure(ready = { elsewhere.map["exercises.log"] = logText; Store(elsewhere, clock, device).also { it.log() } }) {
            it.logSets(threeSets, 3.0)
        }
        assertEquals(sets + 3, (Json.parse(elsewhere.map.getValue("exercises.log")) as JsonArray).size)

        val logged = measure {
            clock.advance(60_000)
            store.logSets(threeSets, 3.0)
        }
        val before = store.log().size
        assertEquals(sets + 9 * 3, before)

        var todays = 0
        val todayFor = measure { todays = store.todayFor(ex.id).size }
        assertTrue(todays > 0, "nothing was logged today")

        var removed: List<JsonValue> = emptyList()
        val deleted = measure {
            store.restoreEntries(removed)
            removed = store.deleteEntries { Js.strictEquals(Js.prop(it, "d"), today) && Js.strictEquals(Js.prop(it, "ex"), ex.id) }
        }
        assertEquals(todays, removed.size)
        store.restoreEntries(removed)

        // The shared file as another device left it: everything here, and fifty sets more.
        val theirs = store.log() + List(50) { entry(sets + 100 + it) }
        val remote = Json.stringify(JsonObject.build {
            Js.spread(this, sync.payload())
            put("log", JsonArray(Js.sortedByNumber(theirs, Store::time)))
        })
        val first = sync.merge(remote)
        assertEquals(50, first.pulled)
        // The file after that sync is what this device sent. Every later sync finds nothing new in it.
        val file = first.push ?: error("the first sync had nothing to send")
        var sent = true
        val synced = measure { sent = sync.merge(file).push != null }
        assertTrue(!sent, "a second sync against the same file had something to send")

        var exported = ""
        val export = measure { exported = store.exportData() }
        assertTrue(exported.length > logText.length)

        println(
            "speed on $sets sets (${logText.length / 1000} kB of log): first read ${ms(firstRead)} ms, read again ${ms(readAgain)} ms, " +
                "first change after a read ${ms(firstChange)} ms, log 3 sets ${ms(logged)} ms, today's sets of one exercise ${ms(todayFor)} ms, " +
                "delete them and put them back ${ms(deleted)} ms, sync with nothing new ${ms(synced)} ms, export ${ms(export)} ms",
        )
    }

    /**
     * The Exercises screen on the same log: every tile of the grid, made from
     * one look at the log. The classic app makes its tiles as HTML and reads
     * the log once for each of them (tools/diff-speed.mjs, the last two
     * numbers). What a browser adds to put either on the screen is in neither.
     */
    @Test fun howLongTheGridTakesOnALargeLog() {
        val storage = MemoryStorage()
        val clock = FakeClock(start + sets * apart + 60_000, offsetMinutes = -180)
        val device = FakeDevice("Mac")
        storage.map["exercises.log"] = Json.stringify(JsonArray(List(sets) { entry(it) }))
        storage.map["exercises.v"] = "1"

        fun gridOn(store: Store, screens: Screens): Grid {
            val fx = RecordingEffects()
            val toast = Toast()
            val rules = Rules(store, fx, toast)
            return Grid(screens, store, rules, PlayerEngine(store, rules, clock, fx.effects, toast))
        }
        fun tiles(grid: Grid): Int = grid.cells().count { it is Tile }

        // The first drawing after a start: nothing of the log has been read yet.
        var all = 0
        val first = measure(ready = { gridOn(Store(storage, clock, device).also { it.init() }, Screens()) }) { all = tiles(it) }
        assertEquals(Catalog.exercises.size, all)

        val screens = Screens()
        val grid = gridOn(Store(storage, clock, device).also { it.init() }, screens)
        val again = measure { all = tiles(grid) }
        assertTrue(grid.cells().any { it is Tile && it.logged }, "no tile is ticked: the log has nothing of today")

        // One sub-group of Gym, as after a tap on its chip.
        screens.chooseCategory("gym")
        screens.chooseGroup(Catalog.gymGroups.keys.first())
        var few = 0
        val group = measure { few = tiles(grid) }
        assertTrue(few in 1 until all, "a sub-group shows $few tiles of $all")

        println(
            "speed of the grid on $sets sets: all $all tiles at the first drawing after a start ${ms(first)} ms, " +
                "at every drawing after it ${ms(again)} ms, the $few tiles of one sub-group ${ms(group)} ms",
        )
    }

    /**
     * The History screen on the same log, and on a weight that was changed
     * every other day: the days, a day that is opened, and the list of the
     * weight changes, each drawn from nothing but what is stored. The
     * classic app draws the same as HTML (tools/diff-speed.mjs, the last
     * three numbers).
     */
    @Test fun howLongTheHistoryScreenTakesOnALargeLog() {
        val storage = MemoryStorage()
        val clock = FakeClock(start + sets * apart + 60_000, offsetMinutes = -180)
        val store = Store(storage, clock, FakeDevice("Mac"))
        storage.map["exercises.log"] = Json.stringify(JsonArray(List(sets) { entry(it) }))
        storage.map["exercises.wlog"] = Json.stringify(JsonArray(List(300) { i ->
            val t = start + i * 2 * Calendar.DAY_MS + 5
            JsonObject.build {
                put("t", t)
                put("d", Calendar.dayString((t - 180 * 60_000L).floorDiv(Calendar.DAY_MS)))
                put("ex", Catalog.exercises[i % 40].id)
                put("from", 40 + i % 7)
                put("to", 41 + i % 7)
            }
        }))
        val toast = Toast()
        val history = HistoryEngine(store, clock, English, RecordingEffects(), toast)
        fun page() = history.page.value as LogPage
        store.log()

        val first = measure { history.leave(); history.mount() }
        val days = (page().list as RecentDays).days
        assertEquals(HistoryEngine.MOST_DAYS, days.size)
        assertTrue(page().weeks.size in 95..105, "${page().weeks.size} weeks")

        val day = days[3].day
        val opened = measure(ready = { history.leave(); history.mount() }) { history.toggleDay(day) }
        val rows = (page().list as RecentDays).days[3].open!!.sumOf { it.exercises.size }
        assertTrue(rows > 20, "the open day has $rows exercises")

        val weights = measure(ready = { history.leave(); history.mount() }) { history.toggleWeights() }
        val changes = (page().list as WeightChanges).months.sumOf { it.changes.size }
        assertTrue(changes > 300, "$changes weight changes")

        println(
            "speed of the History screen on $sets sets: the days ${ms(first)} ms, a day of $rows exercises opened ${ms(opened)} ms, " +
                "$changes weight changes ${ms(weights)} ms",
        )
    }

    /**
     * What milestone 7 added to the first frame and to every tick, on a log
     * of the same size in which two séries were trained every other day: the
     * plan for today, which goes through the whole log once, and what of it
     * is worked out anew each time it is drawn. And the palette, which is
     * asked at every letter.
     */
    @Test fun howLongTodayAndThePaletteTakeOnALargeLog() {
        val storage = MemoryStorage()
        val gym = Catalog.gymGroups.keys.toList()
        val log = ArrayList<JsonObject>()
        var day = 0
        while (log.size < sets) {
            var t = start + day * Calendar.DAY_MS + 10 * 60 * 60_000L
            val both = List(2) { gym[(day + it) % gym.size] }
            for (ex in Catalog.exercises) if (ex.cat == "gym" && ex.group in both) repeat(3) {
                log += JsonObject.build {
                    put("t", t)
                    put("d", Calendar.dayString((t - 180 * 60_000L).floorDiv(Calendar.DAY_MS)))
                    put("ex", ex.id)
                    put("mode", "reps")
                    put("v", 30)
                    put("w", 42.5)
                }
                t += 120_000
            }
            day += 2
        }
        storage.map["exercises.log"] = Json.stringify(JsonArray(log))
        storage.map["exercises.v"] = "1"
        // The last day of the log is today, so that there is something to sum up.
        val clock = FakeClock(start + (day - 2) * Calendar.DAY_MS + 20 * 60 * 60_000L, offsetMinutes = -180)
        val store = Store(storage, clock, FakeDevice("Mac")).also { it.init(); it.log() }
        fun appOn(): App {
            val fx = RecordingEffects()
            return App(storage, clock, FakeDevice("Mac"), fx.effects, fx.effects, stage = Stage.LIVE)
        }
        fun todayOn(): Today {
            val fx = RecordingEffects()
            val toast = Toast()
            val screens = Screens()
            val rules = Rules(store, fx, toast)
            return Today(store, clock, English, screens, RoutineEngine(store, clock, fx.effects, toast), PlayerEngine(store, rules, clock, fx.effects, toast))
        }

        var plan: TodayPlan? = null
        val first = measure(ready = ::todayOn) { plan = it.plan() }
        assertEquals(2, plan!!.series.size)
        assertTrue(plan!!.summary != null && plan!!.done == plan!!.of, "today has nothing to sum up: ${plan!!.status}")
        val today = todayOn()
        val again = measure { plan = today.plan() }

        val app = appOn()
        val opened = measure(ready = { app.palette.close() }) { app.palette.open() }
        val everything = app.palette.state.value!!.items.size
        assertTrue(everything > Catalog.exercises.size)
        val letter = measure(ready = { while (app.palette.state.value!!.typed.isNotEmpty()) app.palette.erase() }) { app.palette.type('p') }
        val found = app.palette.state.value!!.items.size
        assertTrue(found in 1 until everything, "a letter finds $found of $everything")

        println(
            "speed of Today on ${log.size} sets: the plan at the first drawing after a start ${ms(first)} ms, at every drawing after it ${ms(again)} ms, " +
                "the palette comes on in ${ms(opened)} ms, and a letter finds $found of $everything in ${ms(letter)} ms",
        )
    }

    /**
     * What sync through relays asks of the same log before a word is sent:
     * to cut it into its months, and to say of each whether a relay that was
     * told of it before still has all of it. Then a whole month to be made
     * into the text that is sealed.
     */
    @Test fun howLongTheRelaysPartsTakeOnALargeLog() {
        val storage = MemoryStorage()
        val clock = FakeClock(start + sets * apart + 60_000, offsetMinutes = -180)
        storage.map["exercises.log"] = Json.stringify(JsonArray(List(sets) { entry(it) }))
        storage.map["exercises.v"] = "1"
        val store = Store(storage, clock, FakeDevice("Mac")).also { it.init(); it.log() }
        val relays = JsonObject.build { put("t", 1); put("list", JsonArray(emptyList())) }
        var marks: List<String> = emptyList()
        fun marksOf(parts: RelayParts) = parts.now(relays).map { it.holds.mark }

        val first = measure(ready = { RelayParts(store, clock) }) { marks = marksOf(it) }
        assertTrue(marks.size in 23..26, "${marks.size} parts")
        val kept = RelayParts(store, clock).also { marksOf(it) }
        val again = measure { marks = marksOf(kept) }
        val before = marks
        val oneMore = measure(ready = { store.logSet(JsonObject.build { put("ex", Catalog.exercises[5].id); put("mode", "reps"); put("v", 12) }) }) { marks = marksOf(kept) }
        assertEquals(1, marks.zip(before).count { (a, b) -> a != b }, "one set more is in one month")
        val month = kept.now(relays).first { it.name.startsWith("log/") }
        var text = ""
        val written = measure { text = Json.stringify(month.holds.content) }
        assertTrue(text.length > 10_000)

        println(
            "speed of the relays' parts on $sets sets: cut and marked at the first time ${ms(first)} ms, with nothing new ${ms(again)} ms, " +
                "with one set more ${ms(oneMore)} ms, a month of ${text.length / 1000} kB written out ${ms(written)} ms",
        )
    }

    /**
     * The preview's start on the same log: what it costs to take in the
     * classic app's data ([Preview.follow]) before the first frame. A first
     * start brings all of it. A start at which the classic app's data stands
     * as before only looks at it. A start after the classic app logged one
     * more set merges its log with the preview's, which here holds a set of
     * its own.
     */
    @Test fun howLongThePreviewTakesToFollowALargeLog() {
        val clock = FakeClock(start + sets * apart + 60_000, offsetMinutes = -180)
        val device = FakeDevice("Mac")
        val entries = List(sets) { entry(it) }
        val logText = Json.stringify(JsonArray(entries))
        val classic = MemoryStorage()
        classic.map["exercises.log"] = logText
        classic.map["exercises.v"] = "1"
        fun copyOf(storage: MemoryStorage) = MemoryStorage().also { it.map.putAll(storage.map) }
        fun store(on: MemoryStorage) = Store(on, clock, device, Preview.DATA_PREFIX)
        fun follow(on: MemoryStorage): Boolean = store(on).let { Preview(on, it, clock).follow() }

        var brought = false
        val first = measure(ready = { copyOf(classic) }) { brought = follow(it) }
        assertTrue(brought, "a first start took nothing in")

        val settled = copyOf(classic)
        follow(settled)
        assertEquals(logText, settled.map["exv2.data.log"])
        val nothingNew = measure { brought = follow(settled) }
        assertTrue(!brought, "a start with nothing new took something in")

        // The preview's own set, and then one more in the classic app.
        store(settled).logSet(JsonObject.build { put("ex", Catalog.exercises[5].id); put("mode", "reps"); put("v", 12) })
        val oneMore = copyOf(settled)
        oneMore.map["exercises.log"] = Json.stringify(JsonArray(entries + entry(sets + 40)))
        var merged: MemoryStorage = oneMore
        val merge = measure(ready = { copyOf(oneMore) }) { merged = it; brought = follow(it) }
        assertTrue(brought, "one more set in the classic app was not taken in")
        assertEquals(sets + 2, (Json.parse(merged.map.getValue("exv2.data.log")) as JsonArray).size)

        var mark = ""
        val marked = measure { mark = Preview.fingerprint(logText) }
        assertEquals(16, mark.length)

        println(
            "speed of the preview on $sets sets: a first start takes the classic app's data in within ${ms(first)} ms, " +
                "a start with nothing new looks at it in ${ms(nothingNew)} ms (the mark of the log alone ${ms(marked)} ms), " +
                "a start after one more set in the classic app merges in ${ms(merge)} ms",
        )
    }
}
