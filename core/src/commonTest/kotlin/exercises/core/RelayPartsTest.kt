package exercises.core

import exercises.core.fakes.FakeClock
import exercises.core.fakes.FakeDevice
import exercises.core.fakes.MemoryStorage
import exercises.core.json.Js
import exercises.core.json.Json
import exercises.core.json.JsonArray
import exercises.core.json.JsonBool
import exercises.core.json.JsonNull
import exercises.core.json.JsonNumber
import exercises.core.json.JsonObject
import exercises.core.json.JsonString
import exercises.core.json.JsonValue
import kotlin.random.Random
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertSame
import kotlin.test.assertTrue

/** How the data is cut into parts, and that nothing is lost or made up by it. */
class RelayPartsTest {
    private val clock = FakeClock(1_800_000_000_000L)
    private val relays = Json.parse("""{"t":5,"list":["wss://a.example"]}""") as JsonObject

    private fun store(vararg texts: Pair<String, String>, id: String = "dev-1") =
        Store(MemoryStorage().also { for ((k, v) in texts) it.write("exercises.$k", v) }, clock, FakeDevice("Mac", listOf(id)))

    private fun RelayPart.text() = Json.stringify(holds.content)

    @Test fun theLogIsCutByTheMonthInUtcAndTheWeightsByYear() {
        val store = store(
            "log" to """[
                {"t":1796083199999,"d":"2026-11-30","ex":"dip"},
                {"t":1796083200000,"d":"2026-11-30","ex":"push-up"},
                {"t":1798761599999,"d":"2026-12-31","ex":"plank"},
                {"t":-1,"ex":"old"}, {"t":"1796083200001","ex":"text"}, {"ex":"no-time"}, {"t":1e300,"ex":"never"}, {"t":null,"ex":"null"}, null
            ]""",
            "deleted" to """["1796083200000|dip|L","1700000000000|row|","what|is|this",null]""",
            "wlog" to """[{"t":1,"d":"2026-12-31","ex":"squat","to":5},{"t":2,"d":"2027-01-01","ex":"squat","deleted":true},{"t":3,"ex":"squat"},{"t":4,"d":"day","ex":"squat"}]""",
            "prefs" to """{"dip":{"reps":5,"_ts":7}}""",
            "devices" to """{"dev-1":{"id":"dev-1","name":"Mac","seen":1799999999000}}""",
        )
        assertEquals(
            listOf(
                """log/0 {"app":"exercises","v":1,"log":[{"ex":"no-time"},{"t":1e+300,"ex":"never"},{"t":null,"ex":"null"}],"deleted":["what|is|this"]}""",
                """log/1969-12 {"app":"exercises","v":1,"log":[{"t":-1,"ex":"old"}]}""",
                """log/2023-11 {"app":"exercises","v":1,"deleted":["1700000000000|row|"]}""",
                """log/2026-11 {"app":"exercises","v":1,"log":[{"t":1796083199999,"d":"2026-11-30","ex":"dip"}]}""",
                """log/2026-12 {"app":"exercises","v":1,"log":[{"t":1796083200000,"d":"2026-11-30","ex":"push-up"},{"t":1798761599999,"d":"2026-12-31","ex":"plank"},{"t":"1796083200001","ex":"text"}],"deleted":["1796083200000|dip|L"]}""",
                """weights/0 {"app":"exercises","v":1,"wlog":[{"t":3,"ex":"squat"},{"t":4,"d":"day","ex":"squat"}]}""",
                """weights/2026 {"app":"exercises","v":1,"wlog":[{"t":1,"d":"2026-12-31","ex":"squat","to":5}]}""",
                """weights/2027 {"app":"exercises","v":1,"wlog":[{"t":2,"d":"2027-01-01","ex":"squat","deleted":true}]}""",
                """prefs {"app":"exercises","v":1,"prefs":{"dip":{"reps":5,"_ts":7}}}""",
                """devices {"app":"exercises","v":1,"devices":{"dev-1":{"id":"dev-1","name":"Mac","seen":1799999999000}},"relays":{"t":5,"list":["wss://a.example"]}}""",
            ),
            RelayParts(store, clock).now(relays).map { it.name + " " + it.text() },
        )
        assertEquals(listOf("devices"), RelayParts(store(), clock).now(relays).map { it.name }, "where nothing is stored there are only the relays to tell of")
    }

    @Test fun whatHasNotChangedIsTheSameObject() {
        val store = store("log" to """[{"t":1796083199999,"ex":"dip"},{"t":1796083200000,"ex":"push-up"}]""", "prefs" to """{"dip":{"reps":5,"_ts":7}}""")
        val cut = RelayParts(store, clock)
        val before = cut.now(relays)
        assertSame(before, cut.now(relays))
        store.logSet(AppRig.set("plank"))
        val after = cut.now(relays)
        assertEquals(listOf("log/2026-11", "log/2026-12", "log/2027-01", "prefs", "devices"), after.map { it.name })
        for (part in before) assertSame(part, after.first { it.name == part.name })
        // Another page has written the log, with the same sets and one more: everything was read anew, and what is the same stays.
        store.putText("log", """[{"t":1796083199999,"ex":"dip"},{"t":1796083200000,"ex":"push-up"},{"t":1796083200001,"ex":"row"}]""")
        val again = cut.now(relays)
        assertSame(after[0], again[0])
        assertNotEquals(after[1].holds.mark, again[1].holds.mark)
        val told = cut.now(Json.parse("""{"t":6,"list":["wss://b.example"]}""") as JsonObject)
        assertNotEquals(again.last().holds.mark, told.last().holds.mark)
    }

    private fun content(text: String) = RelayContent(Json.parse(text) as JsonObject, clock.nowMs())

    @Test fun oneCopyCoversAnotherWhenEveryThingInItHasComeAsFar() {
        val seen = clock.nowMs()
        val base = """{"log":[{"t":1,"ex":"a"},{"t":2,"ex":"b","side":"L"}],"deleted":["3|c|"],"wlog":[{"ex":"a","d":"x","t":5}],"prefs":{"a":{"_ts":5},"b":{}},"devices":{"m":{"seen":$seen}},"relays":{"t":5}}"""
        val one = content(base)
        // Each of these has something more, and none has anything less.
        for ((from, to) in listOf(
            """{"t":1,"ex":"a"},""" to """{"t":1,"ex":"a"},{"t":9,"ex":"a"},""",
            """"3|c|"""" to """"3|c|","1|a|"""", // deleted
            """"d":"x","t":5""" to """"d":"x","t":6""",
            """{"_ts":5}""" to """{"_ts":6}""",
            """"b":{}""" to """"b":{"_ts":1}""",
            """"b":{}""" to """"b":{},"c":{}""",
            """{"seen":$seen}""" to """{"seen":${seen + 1}}""",
            """{"t":5}}""" to """{"t":6}}""",
            // What says no time, or none that is one, is there all the same.
            """"d":"x","t":5}""" to """"d":"x","t":5},{"ex":"b","d":"y","t":"soon"}""",
            // The last moment at which a silent device is on the list ([Merge.devices]).
            """{"seen":$seen}""" to """{"seen":$seen},"n":{"seen":${seen - 90 * Calendar.DAY_MS}}""",
        )) {
            val more = content(base.replace(from, to).also { assertNotEquals(base, it) })
            assertTrue(more.covers(one), to)
            assertFalse(one.covers(more), to)
            assertNotEquals(one.mark, more.mark, to)
        }
        // The same in another order, twice, or with what does not count.
        for (same in listOf(
            base.replace("""{"t":1,"ex":"a"},{"t":2,"ex":"b","side":"L"}""", """{"t":2,"ex":"b","side":"L"},{"t":1,"ex":"a"},{"t":1,"ex":"a"}"""),
            base.replace(""""3|c|"""", """"3|c|","3|c|",null"""),
            base.replace(""""d":"x","t":5}""", """"d":"x","t":5},{"ex":"a","d":"x","t":4}"""),
            base.replace("""{"seen":$seen}""", """{"seen":$seen},"gone":{"seen":${seen - 91 * Calendar.DAY_MS}},"none":null"""),
        )) {
            assertNotEquals(base, same)
            assertEquals(one.mark, content(same).mark, same)
            assertTrue(content(same).covers(one) && one.covers(content(same)), same)
        }
        assertTrue(content("{}").empty)
        assertFalse(one.empty)
        // What is no list and no object holds nothing.
        assertTrue(content("""{"log":{"a":1},"deleted":"text","wlog":7,"prefs":[1],"devices":null,"relays":[]}""").empty)
    }

    // ————— nothing is lost and nothing made up —————

    private fun someStore(random: Random, id: String): Store {
        fun time(): JsonValue = when (random.nextInt(12)) {
            0 -> JsonNumber(1_796_083_200_000L + random.nextInt(-2, 2))
            1 -> JsonString("179608320000" + random.nextInt(3))
            else -> JsonNumber(1_790_000_000_000L + random.nextInt(12) * 900_000_000L)
        }
        fun ex() = "ex-" + random.nextInt(5)
        val log = List(random.nextInt(14)) {
            JsonObject.build {
                if (random.nextInt(20) > 0) put("t", time())
                put("ex", ex())
                if (random.nextInt(4) == 0) put("side", if (random.nextBoolean()) "L" else "R")
                put("v", random.nextInt(9))
            }
        }
        val deleted = List(random.nextInt(4)) { JsonString(if (log.isNotEmpty() && random.nextBoolean()) Store.logKey(log.random(random)) else Store.logKey(JsonObject.build { put("t", time()); put("ex", ex()) })) }
        val wlog = List(random.nextInt(5)) {
            JsonObject.build { put("t", random.nextInt(6)); put("d", "202${random.nextInt(6, 8)}-01-0${random.nextInt(1, 3)}"); put("ex", ex()); if (random.nextBoolean()) put("deleted", true) else put("to", random.nextInt(9)) }
        }
        val prefs = JsonObject.build { repeat(random.nextInt(4)) { put(ex(), JsonObject.build { put("reps", random.nextInt(9)); if (random.nextInt(5) > 0) put("_ts", random.nextInt(5)) }) } }
        val devices = JsonObject.build { repeat(random.nextInt(4)) { n -> put("d$n", JsonObject.build { put("id", "d$n"); put("name", "D"); put("seen", clock.nowMs() - random.nextInt(100) * Calendar.DAY_MS) }) } }
        return store(
            "log" to Json.stringify(JsonArray(log)), "deleted" to Json.stringify(JsonArray(deleted)), "wlog" to Json.stringify(JsonArray(wlog)),
            "prefs" to Json.stringify(prefs), "devices" to Json.stringify(devices), id = id,
        ).also { it.init() }
    }

    private fun copy(of: Store, id: String): Store = store(*KEYS.mapNotNull { k -> of.text(k)?.let { k to it } }.toTypedArray(), id = id)

    /** What a store holds, whatever the order: a merge that takes things in another order can leave two sets of one millisecond, or two deletions, the other way round. */
    private fun things(store: Store) = listOf(
        store.log().map(Json::stringify).sorted(), Js.iterate(store.get("deleted") ?: JsonArray.EMPTY).map(Js::str).sorted(),
        store.weightLog().map(Json::stringify).sorted(), Js.entries(store.get("prefs") ?: JsonObject.EMPTY).map { it.first + Json.stringify(it.second) }.sorted(),
        Js.entries(store.get("devices") ?: JsonObject.EMPTY).map { it.first + Json.stringify(it.second) }.sorted(),
    )

    @Test fun whatComesInPartsIsMergedLikeTheFileInTheGist() {
        val random = Random(20261229)
        var sets = 0
        var spreads = 0
        repeat(1500) { round ->
            val theirs = someStore(random, "theirs")
            val ours = someStore(random, "ours")
            val file = Json.stringify(Sync(theirs, clock).payload())
            val parts = RelayParts(theirs, clock).now(relays)

            val byFile = copy(ours, "ours")
            val pulled = Sync(byFile, clock).merge(file).pulled
            val byParts = copy(ours, "ours")
            val had = byParts.log().size
            Sync(byParts, clock).take(RelayContent.together(parts.map { it.holds }, clock.nowMs()))
            assertEquals(pulled, maxOf(0, byParts.log().size - had), "round $round")
            assertEquals(things(byFile), things(byParts), "round $round")
            sets += pulled

            // One after another, in any order, some of them twice.
            val oneByOne = copy(ours, "ours")
            for (part in (parts + parts.filter { random.nextInt(3) == 0 }).shuffled(random)) Sync(oneByOne, clock).take(part.holds.content)
            assertEquals(things(byFile), things(oneByOne), "round $round")

            // Nor does it matter how things are spread over the parts, which another build may do otherwise.
            val spread = List(3) { RelayContent.build {} }.toMutableList()
            for (field in listOf("prefs", "devices")) for ((id, what) in Js.entries(theirs.get(field) ?: JsonObject.EMPTY)) {
                fun put(part: Int, v: JsonValue) { spread[part] = spread[part].with(field, (spread[part][field] as? JsonObject ?: JsonObject.EMPTY).with(id, v)) }
                val at = random.nextInt(3)
                put(at, what)
                // Now and then an older one of the same thing lies in another part.
                if (random.nextInt(3) == 0) put((at + 1) % 3, (what as JsonObject).with(if (field == "prefs") "_ts" else "seen", JsonNumber(0)).with("old", JsonBool.TRUE))
            }
            val spreadOut = copy(ours, "ours")
            val rest = parts.filter { it.name != "prefs" && it.name != "devices" }.map { it.holds }
            // Of two of one moment either can count, so theirs has to be the newer one for this.
            if (Js.entries(theirs.get("prefs") ?: JsonObject.EMPTY).all { Js.truthy(Js.prop(it.second, "_ts")) }) {
                Sync(spreadOut, clock).take(RelayContent.together(rest + spread.map { RelayContent(it, clock.nowMs()) }, clock.nowMs()))
                assertEquals(things(byFile), things(spreadOut), "round $round")
                spreads++
            }

            // And then ours holds all that theirs did, part by part, as a visit to a relay would find.
            val now = RelayParts(byParts, clock).now(relays).associateBy { it.name }
            for (part in parts) assertTrue(now.getValue(part.name).holds.covers(part.holds), "round $round: ${part.name}")
            // Where theirs covers every part of it nothing new had come from ours.
            val nothingNew = now.values.filter { it.name != RelayParts.DEVICES }.all { mine -> parts.firstOrNull { it.name == mine.name }?.holds?.covers(mine.holds) == true }
            val back = copy(theirs, "theirs")
            Sync(back, clock).take(RelayContent.together(now.values.map { it.holds }, clock.nowMs()))
            val before = copy(theirs, "theirs").also { Sync(it, clock).take(RelayContent.build {}) }
            assertEquals(things(before).dropLast(1) == things(back).dropLast(1), nothingNew, "round $round")
        }
        assertTrue(sets > 1500, "$sets sets came")
        assertTrue(spreads > 700, "$spreads times")
    }

    private companion object {
        val KEYS = listOf("log", "deleted", "wlog", "prefs", "devices")
    }
}
