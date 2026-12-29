package exercises.core

import exercises.core.fakes.FakeClock
import exercises.core.fakes.FakeDevice
import exercises.core.fakes.MemoryStorage
import exercises.core.json.Js
import exercises.core.json.Json
import exercises.core.json.JsonArray
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * An import, in plain words: a backup is added to what is here, and nothing
 * that is here goes. The generated cases hold the same rules to the classic
 * app's own code, on files of every kind (families S, A and D, `someFile` in
 * tools/diff/cases.mjs).
 */
class ImportTest {
    private class Rig {
        val clock = FakeClock(1_800_000_000_000L, offsetMinutes = -180)
        val storage = MemoryStorage()
        val store = Store(storage, clock, FakeDevice("Mac", listOf("dev-1")))

        fun has(key: String, text: String) = apply { storage.map["exercises.$key"] = text }
        fun stored(key: String): String? = storage.map["exercises.$key"]
        fun times(key: String): List<String> = (Json.parse(stored(key)!!) as JsonArray).items.map { Js.str(Js.prop(it, "t")) }
    }

    private fun file(vararg parts: Pair<String, String>) = parts.joinToString(",", """{"app":"exercises","v":1,""", "}") { (key, text) -> "\"$key\":$text" }

    private fun set(t: Int, v: Int = 10, ex: String = "push-up", side: String? = null) =
        """{"t":$t,"d":"2026-12-29","ex":"$ex","mode":"reps","v":$v${if (side == null) "" else ",\"side\":\"$side\""}}"""

    private fun sets(vararg of: String) = of.joinToString(",", "[", "]")

    private fun change(t: Int, to: Int, ex: String = "db-press", d: String = "2026-12-29") = """{"t":$t,"d":"$d","ex":"$ex","from":10,"to":$to}"""

    private fun deletion(t: Int, ex: String = "db-press", d: String = "2026-12-29") = """{"t":$t,"d":"$d","ex":"$ex","deleted":true}"""

    // ————— sets —————

    @Test fun theSetsOfAFileAreAddedInTheirPlaceInTime() {
        val rig = Rig().has("log", sets(set(20), set(40)))
        assertEquals(3, rig.store.importData(file("log" to sets(set(10), set(30), set(50)))))
        assertEquals(listOf("10", "20", "30", "40", "50"), rig.times("log"))
        assertEquals(1, rig.store.revision.value, "it is a change like any other, and goes out with the next sync")
    }

    @Test fun aSetThatBothHaveIsThereOnceAndAsItIsHere() {
        // A set is known by its time, its exercise and its side.
        val rig = Rig().has("log", sets(set(20, v = 10), set(20, ex = "pigeon", side = "L")))
        assertEquals(2, rig.store.importData(file("log" to sets(set(20, v = 99), set(20, ex = "pigeon", side = "L"), set(20, ex = "pigeon", side = "R"), set(20, ex = "dips")))))
        assertEquals(sets(set(20, v = 10), set(20, ex = "pigeon", side = "L"), set(20, ex = "pigeon", side = "R"), set(20, ex = "dips")), rig.stored("log"))
    }

    @Test fun aSetThatTheFileHasTwiceIsAddedOnce() {
        val rig = Rig()
        assertEquals(1, rig.store.importData(file("log" to sets(set(20, v = 1), set(20, v = 2)))))
        assertEquals(sets(set(20, v = 1)), rig.stored("log"))
    }

    @Test fun whatWasDeletedHereStaysDeleted() {
        val rig = Rig().has("log", sets(set(20))).has("deleted", """["10|push-up|"]""")
        assertEquals(1, rig.store.importData(file("log" to sets(set(10), set(30)))))
        assertEquals(listOf("20", "30"), rig.times("log"))
        assertEquals("""["10|push-up|"]""", rig.stored("deleted"))
    }

    @Test fun whatIsHereStaysAlsoWhereTheFileSaysItWasDeleted() {
        val rig = Rig().has("log", sets(set(10), set(20)))
        assertEquals(1, rig.store.importData(file("log" to sets(set(30)), "deleted" to """["10|push-up|"]""")))
        assertEquals(listOf("10", "20", "30"), rig.times("log"))
        // Nor is its deletion noted: the next sync would carry it out.
        assertNull(rig.stored("deleted"))
        Sync(rig.store, rig.clock).merge(null)
        assertEquals(listOf("10", "20", "30"), rig.times("log"))
    }

    @Test fun whatTheFileHasDeletedIsNotAddedAndDoesNotComeBackAnotherWay() {
        val rig = Rig().has("log", sets(set(20)))
        assertEquals(0, rig.store.importData(file("log" to sets(set(10)), "deleted" to """["10|push-up|","5|dips|","5|dips|"]""")))
        assertEquals(sets(set(20)), rig.stored("log"))
        assertEquals("""["10|push-up|","5|dips|"]""", rig.stored("deleted"))
        // An older file of the same device still has it.
        assertEquals(0, rig.store.importData(file("log" to sets(set(10)))))
        assertEquals(sets(set(20)), rig.stored("log"))
    }

    // ————— weight changes —————

    @Test fun ofTwoChangesOnOneDayTheNewerCounts() {
        val rig = Rig().has("wlog", sets(change(20, to = 12), change(21, to = 30, ex = "leg-press")))
        rig.store.importData(file("wlog" to sets(change(19, to = 99), change(22, to = 32, ex = "leg-press"), change(18, to = 7, d = "2026-12-28"))))
        assertEquals(sets(change(18, to = 7, d = "2026-12-28"), change(20, to = 12), change(22, to = 32, ex = "leg-press")), rig.stored("wlog"))
        // Of two that are equally old this device's stays.
        rig.store.importData(file("wlog" to sets(change(20, to = 99))))
        assertTrue(change(20, to = 12) in rig.stored("wlog")!!)
    }

    @Test fun aDeletionInTheFileLeavesAChangeThatIsHere() {
        val rig = Rig().has("wlog", sets(change(20, to = 12)))
        rig.store.importData(file("wlog" to sets(deletion(30), deletion(31, ex = "leg-press"))))
        // Where there is nothing it is taken along, so that a change that is older than it does not come back.
        assertEquals(sets(change(20, to = 12), deletion(31, ex = "leg-press")), rig.stored("wlog"))
        rig.store.importData(file("wlog" to sets(change(25, to = 40, ex = "leg-press"))))
        assertEquals(sets(change(20, to = 12), deletion(31, ex = "leg-press")), rig.stored("wlog"))
    }

    @Test fun aChangeThatWasDeletedHereComesBackOnlyIfItWasMadeAfterwards() {
        val rig = Rig().has("wlog", sets(deletion(20), deletion(20, ex = "leg-press")))
        rig.store.importData(file("wlog" to sets(change(10, to = 12), change(30, to = 14, ex = "leg-press"))))
        assertEquals(sets(deletion(20), change(30, to = 14, ex = "leg-press")), rig.stored("wlog"))
    }

    // ————— preferences —————

    @Test fun ofAnExercisesPreferencesTheNewerOnesCount() {
        val rig = Rig().has("prefs", """{"a":{"weight":10,"_ts":20},"b":{"weight":20,"_ts":20},"c":{"weight":30}}""")
        rig.store.importData(file("prefs" to """{"a":{"weight":11,"_ts":19},"b":{"weight":22,"_ts":21},"c":{"weight":33},"d":{"reps":5},"7":{"sets":2}}"""))
        // As a whole: what the older ones say of anything else goes with them. And a number comes first, as in any JavaScript object.
        assertEquals("""{"7":{"sets":2},"a":{"weight":10,"_ts":20},"b":{"weight":22,"_ts":21},"c":{"weight":30},"d":{"reps":5}}""", rig.stored("prefs"))
    }

    // ————— the theme and the routine —————

    @Test fun theThemeAndTheRoutinesPlaceOnlyFillAGap() {
        val mine = Rig().has("settings", """{"theme":"light"}""").has("routine", """{"feet":{"i":3}}""")
        mine.store.importData(file("log" to sets(set(1)), "settings" to """{"theme":"dark"}""", "routine" to """{"psoas":{"i":5}}"""))
        assertEquals(listOf("""{"theme":"light"}""", """{"feet":{"i":3}}"""), listOf(mine.stored("settings"), mine.stored("routine")))

        val empty = Rig()
        empty.store.importData(file("settings" to """{"theme":"dark"}""", "routine" to """{"psoas":{"i":5}}"""))
        assertEquals(listOf("""{"theme":"dark"}""", """{"psoas":{"i":5}}"""), listOf(empty.stored("settings"), empty.stored("routine")))
    }

    // ————— the whole of it —————

    @Test fun onAnEmptyDeviceAnImportGivesBackExactlyWhatWasExported() {
        val rig = Rig().has("v", "1").has("log", sets(set(10), set(20, ex = "pigeon", side = "L"))).has("deleted", """["5|dips|"]""")
            .has("wlog", sets(change(18, to = 7), deletion(19, ex = "leg-press"))).has("prefs", """{"db-press":{"weight":12.5,"_ts":19}}""")
            .has("settings", """{"theme":"dark"}""").has("routine", """{"psoas":{"i":5,"phase":"hold","remaining":12}}""")
        val backup = rig.store.exportData()

        val other = Rig()
        other.store.init()
        assertEquals(2, other.store.importData(backup))
        assertEquals(backup, other.store.exportData())

        // And after a reset the device that has gone on since is back where it was.
        rig.store.logSets(AppRig.set("push-up"), 3.0)
        rig.store.deleteEntries { true }
        rig.store.resetAll()
        assertEquals(2, rig.store.importData(backup))
        assertEquals(backup, rig.store.exportData())
    }

    @Test fun theSameFileASecondTimeWritesNothing() {
        val rig = Rig().has("log", sets(set(20))).has("deleted", """["1|dips|"]""").has("wlog", sets(change(20, to = 12))).has("prefs", """{"a":{"weight":10,"_ts":20}}""")
        val text = file(
            "log" to sets(set(10), set(20)), "deleted" to """["2|dips|","20|push-up|"]""", "wlog" to sets(change(30, to = 13), deletion(31, ex = "leg-press")),
            "prefs" to """{"a":{"weight":11,"_ts":21},"b":{"reps":3}}""", "settings" to """{"theme":"dark"}""", "routine" to "{}",
        )
        assertEquals(1, rig.store.importData(text))
        val (writes, revision) = rig.store.writes.value to rig.store.revision.value
        val own = rig.store.exportData()
        assertEquals(0, rig.store.importData(text))
        assertEquals(0, rig.store.importData(own))
        assertEquals(writes to revision, rig.store.writes.value to rig.store.revision.value, "nothing is new, so nothing is written and no sync is asked for")
    }

    @Test fun theOrderOfTwoFilesDecidesNothing() {
        val files = listOf(
            file("log" to sets(set(10), set(30)), "deleted" to """["40|push-up|"]""", "wlog" to sets(change(5, to = 6), change(9, to = 8, ex = "leg-press")), "prefs" to """{"a":{"weight":1,"_ts":1},"b":{"weight":2,"_ts":9}}"""),
            file("log" to sets(set(40), set(20)), "wlog" to sets(change(7, to = 9), change(3, to = 4, ex = "leg-press")), "prefs" to """{"b":{"weight":3,"_ts":4},"a":{"weight":4,"_ts":5}}"""),
        )
        val ends = listOf(files, files.reversed()).map { order ->
            val rig = Rig().has("log", sets(set(20), set(25)))
            for (f in order) rig.store.importData(f)
            rig
        }
        // The one thing it can decide is a set that one of the two has deleted: it stays if it was here first.
        assertEquals(listOf(listOf("10", "20", "25", "30"), listOf("10", "20", "25", "30", "40")), ends.map { it.times("log") })
        assertEquals(ends[0].stored("wlog"), ends[1].stored("wlog"))
        assertEquals("""{"a":{"weight":4,"_ts":5},"b":{"weight":2,"_ts":9}}""", ends[0].stored("prefs"))
    }

    // ————— files that are refused —————

    @Test fun ofADamagedFileNothingIsTaken() {
        val good = set(30)
        val damaged = listOf(
            "log" to "{}", "log" to "5", "log" to "false", "log" to "\"\"", "log" to sets(good, "null"), "log" to sets("[]"), "log" to sets("\"x\""),
            "log" to sets("""{"d":"2026-12-29","ex":"push-up"}"""), "log" to sets("""{"t":"30","d":"2026-12-29","ex":"push-up"}"""), "log" to sets("""{"t":1e999,"d":"2026-12-29","ex":"push-up"}"""),
            "log" to sets("""{"t":30,"ex":"push-up"}"""), "log" to sets("""{"t":30,"d":"2026-12-2","ex":"push-up"}"""), "log" to sets("""{"t":30,"d":"2026/12/29","ex":"push-up"}"""),
            "log" to sets("""{"t":30,"d":"2026-12-29 ","ex":"push-up"}"""), "log" to sets("""{"t":30,"d":["2026-12-29"],"ex":"push-up"}"""), "log" to sets("""{"t":30,"d":"2026-12-2x","ex":"push-up"}"""),
            "log" to sets("""{"t":30,"d":"2026-12-29"}"""), "log" to sets("""{"t":30,"d":"2026-12-29","ex":5}"""),
            "wlog" to "{}", "wlog" to sets("null"), "wlog" to sets("""{"t":30,"d":"2026-12-29"}"""),
            "deleted" to "{}", "deleted" to "[5]", "deleted" to "[null]", "deleted" to """[["30|push-up|"]]""",
            "prefs" to "[]", "prefs" to "\"none\"", "prefs" to """{"a":null}""", "prefs" to """{"a":[]}""", "prefs" to """{"a":5}""",
            "routine" to "[]", "routine" to "5", "settings" to "\"dark\"", "settings" to "0",
        )
        val rig = Rig().has("log", sets(set(20)))
        val before = LinkedHashMap(rig.storage.map)
        for ((key, text) in damaged) {
            // Whatever else is in it is sound.
            val rest = listOf("log" to sets(good), "wlog" to sets(change(1, to = 2)), "deleted" to """["9|dips|"]""", "prefs" to "{\"b\":{}}", "routine" to "{}", "settings" to "{}").filter { it.first != key }
            val refused = assertFailsWith<ImportException>("$key: $text") { rig.store.importData(file(*(rest + (key to text)).toTypedArray())) }
            assertEquals("This backup file is damaged", refused.message)
            assertEquals<Map<String, String>>(before, rig.storage.map, "$key: $text")
        }
        assertEquals(0, rig.store.revision.value)
        // What is not in a file, or is empty there, is no damage.
        assertEquals(0, rig.store.importData("""{"app":"exercises"}"""))
        assertEquals(0, rig.store.importData("""{"app":"exercises","v":7,"log":null,"wlog":null,"deleted":null,"prefs":null,"routine":null,"settings":null,"device":{"id":"x"}}"""))
        assertEquals<Map<String, String>>(before, rig.storage.map)
    }

    @Test fun aRecordKeepsWhatThisAppDoesNotKnowOfIt() {
        val rig = Rig()
        val later = """{"t":30,"d":"2026-12-29","ex":"a-move-of-a-later-build","mode":"watts","v":"12","felt":{"hard":true}}"""
        assertEquals(1, rig.store.importData(file("log" to sets(later))))
        assertEquals(sets(later), rig.stored("log"))
    }

    // ————— a device with no room —————

    @Test fun aDeviceWithNoRoomSaysSoKeepsWhatFitsAndLosesNothing() {
        val rig = Rig().has("log", sets(set(20)))
        val text = file("log" to sets(*(1..50).map { set(100 + it) }.toTypedArray()), "prefs" to """{"a":{"weight":10,"_ts":20}}""")
        rig.storage.quota = rig.storage.map.entries.sumOf { it.key.length + it.value.length } + 100
        val refused = assertFailsWith<ImportException> { rig.store.importData(text) }
        assertEquals("No room left on this device", refused.message)
        assertEquals(sets(set(20)), rig.stored("log"))
        assertEquals("""{"a":{"weight":10,"_ts":20}}""", rig.stored("prefs"))
        assertEquals(1, rig.store.revision.value, "what did fit is a change")

        // With room again, another try adds the rest.
        rig.storage.quota = null
        assertEquals(50, rig.store.importData(text))
        assertEquals(51, rig.times("log").size)
    }
}
