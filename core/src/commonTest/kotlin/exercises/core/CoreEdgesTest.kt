package exercises.core

import exercises.core.fakes.FakeClock
import exercises.core.fakes.FakeDevice
import exercises.core.fakes.MemoryStorage
import exercises.core.fakes.RecordingEffects
import exercises.core.json.Json
import exercises.core.json.JsonNumber
import exercises.core.json.JsonObject
import exercises.core.json.JsonParseException
import exercises.core.json.JsonString
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * What the core does where the differential tests cannot follow, because the
 * classic app itself breaks there or has no answer: damaged storage, a
 * position the routine cannot be in, a write that fails. docs/rewrite/M1.md
 * lists these places. The rule in all of them: refuse before anything is
 * written, or carry on without losing what is stored.
 */
class CoreEdgesTest {
    private class Rig(prefix: String = Store.CLASSIC_PREFIX) {
        val storage = MemoryStorage()
        val clock = FakeClock(1_800_000_000_000L, offsetMinutes = -180)
        val fx = RecordingEffects()
        val store = Store(storage, clock, FakeDevice("Mac", listOf("dev-1")), prefix)

        fun put(key: String, text: String) { storage.map[key] = text }
        val toast = Toast()
        fun routine() = RoutineEngine(store, clock, fx.effects, toast)
        fun player() = PlayerEngine(store, Rules(store, fx, toast), clock, fx.effects, toast)
    }

    private val set = JsonObject.build { put("ex", "pull-up"); put("mode", "reps"); put("v", 8) }
    private val stored = JsonObject.build { put("t", 5); put("d", "2027-01-15"); put("ex", "pull-up"); put("mode", "reps"); put("v", 8) }
    private val weight = JsonObject.build { put("t", 5); put("d", "2027-01-15"); put("ex", "pull-up"); put("from", 10); put("to", 12) }

    // ————— a key that holds the wrong kind of thing —————

    private fun refused(key: String, text: String, what: String, act: (Store) -> Unit) {
        val rig = Rig()
        rig.put("exercises.log", "[" + Json.stringify(stored) + "]")
        rig.put("exercises.wlog", "[" + Json.stringify(weight) + "]")
        rig.put("exercises.$key", text)
        val before = rig.storage.map.toMap()
        val events = rig.store.revision.value
        val failure = assertFailsWith<StoreFormatException>("$what with \"$key\" holding $text") { act(rig.store) }
        assertEquals(key, failure.key, what)
        assertEquals(before, rig.storage.map.toMap(), "$what wrote something")
        assertEquals(events, rig.store.revision.value, "$what announced a change")
    }

    @Test fun aLogThatIsNotAListIsRefusedAndNothingIsWritten() {
        for (text in listOf("{\"a\":1}", "null", "5", "\"text\"")) {
            refused("log", text, "logSets") { it.logSets(set, 2.0) }
            refused("log", text, "deleteEntries") { it.deleteEntries { true } }
            refused("log", text, "restoreEntries") { it.restoreEntries(listOf(stored)) }
            refused("log", text, "log") { it.log() }
            refused("log", text, "todayFor") { it.todayFor("pull-up") }
            refused("log", text, "sync") { store -> Sync(store, FakeClock(1_800_000_000_000L)).merge(null) }
        }
    }

    @Test fun deletionsThatAreNotAListAreRefusedAndNothingIsWritten() {
        for (text in listOf("{}", "null", "true")) {
            refused("deleted", text, "deleteEntries") { it.deleteEntries { true } }
            refused("deleted", text, "restoreEntries") { it.restoreEntries(listOf(stored)) }
        }
    }

    @Test fun aWeightLogThatIsNotAListIsRefusedAndNothingIsWritten() {
        for (text in listOf("{}", "null", "7")) {
            refused("wlog", text, "logWeightChange") { it.logWeightChange("pull-up", JsonNumber(10), JsonNumber(12)) }
            refused("wlog", text, "deleteWeightChanges") { it.deleteWeightChanges { true } }
            refused("wlog", text, "clearWeightChanges") { it.clearWeightChanges() }
            refused("wlog", text, "restoreWeightChanges") { it.restoreWeightChanges(listOf(weight)) }
        }
    }

    @Test fun preferencesThatAreNotAnObjectAreRefusedAndNothingIsWritten() {
        for (text in listOf("[1,2]", "null", "\"text\"")) {
            refused("prefs", text, "setPref") { it.setPref("pull-up", JsonObject.build { put("reps", 9) }) }
        }
    }

    @Test fun aKeyThatIsNotJsonReadsAsEmptyAndTheNextWriteReplacesIt() {
        val rig = Rig()
        rig.put("exercises.log", "{{ not json")
        assertEquals(emptyList(), rig.store.log())
        rig.store.logSets(set)
        assertEquals(1, rig.store.log().size)
    }

    // ————— the routine —————

    @Test fun aRoutineKeyOfTheWrongKindReadsAsNothingSaved() {
        for (text in listOf("[1,2,3]", "\"x\"", "7", "null", "true")) {
            val rig = Rig()
            rig.put("exercises.routine", text)
            rig.put("exercises.routineDone", text)
            val routine = rig.routine()
            for (series in Catalog.routine.series) {
                assertNull(routine.saved(series), text)
                assertNull(routine.finishedAt(series), text)
                assertEquals(0.0, routine.holdsDone(series), text)
            }
            routine.resume("feet")
            val state = assertNotNull(routine.state.value, text)
            assertEquals(0, state.slotIndex)
            assertEquals("hold", state.phase)
            assertEquals("{\"feet\":{\"i\":0,\"phase\":\"hold\",\"remaining\":60}}", rig.storage.map["exercises.routine"])
        }
    }

    private fun endsTheSerie(savedRoutine: String, seriesId: String) {
        val rig = Rig()
        rig.put("exercises.routine", savedRoutine)
        val routine = rig.routine()
        val series = Catalog.routine.seriesById(seriesId)!!
        routine.resume(seriesId)
        val state = assertNotNull(routine.state.value)
        assertEquals(series.slots.size - 1, state.slotIndex)
        assertEquals("rest", state.phase)
        rig.fx.take()

        rig.clock.advance(5_000)
        routine.tick()
        assertNull(routine.state.value, "the série is over")
        assertNotNull(routine.finishedAt(series))
        assertNull(routine.saved(series))
        assertEquals(emptyList(), rig.store.log(), "a rest logs nothing")
        assertEquals(listOf("sleep", "vibrate 80,80,80,80,200", "chime 660/0.15 880/0.15 1100/0.3"), rig.fx.take())
        // What the app says of it: the série by its own name, without the blocks that follow it.
        assertEquals(series.name.substringBefore(" · ") + " complete", rig.toast.state.value?.text)
        assertTrue(series.name.contains(" · ") && series.name.startsWith("Série "), series.name)
    }

    /** The classic app cannot leave such a rest: it looks for a slot after the last one and breaks. */
    @Test fun aSavedRestOnTheLastSlotEndsTheSerie() {
        val last = Catalog.routine.seriesById("psoas")!!.slots.size - 1
        endsTheSerie("{\"psoas\":{\"i\":$last,\"phase\":\"rest\",\"remaining\":5}}", "psoas")
    }

    /** The same from the format before séries, where slot 20 of the flat order was the last of the feet. */
    @Test fun aSavedRestOnTheLastSlotInTheOldFormatEndsTheSerie() {
        endsTheSerie("{\"i\":20,\"phase\":\"rest\",\"remaining\":5,\"started\":1700000000000}", "feet")
    }

    @Test fun aPositionThatIsNotASlotIsRefusedBeforeAnythingChanges() {
        for (position in listOf("2.5", "\"abc\"", "{}")) {
            val rig = Rig()
            rig.put("exercises.routine", "{\"feet\":{\"i\":$position,\"phase\":\"hold\",\"remaining\":30}}")
            // Every série is marked done, so that a start would also begin a new cycle.
            val done = JsonObject.build { for (s in Catalog.routine.series) put(s.id, 1_700_000_000_000L) }
            rig.put("exercises.routineDone", Json.stringify(done))
            val before = rig.storage.map.toMap()
            val routine = rig.routine()
            assertFailsWith<StoreFormatException>(position) { routine.resume("feet") }
            assertNull(routine.state.value, position)
            assertEquals(before, rig.storage.map.toMap(), position)
            assertEquals(emptyList(), rig.fx.take(), position)
            // The engine is not left half started: the série can be begun from the top.
            routine.start("feet")
            assertEquals(0, routine.state.value?.slotIndex, position)
        }
    }

    // ————— limits —————

    @Test fun textNestedDeeperThanTheLimitIsNotRead() {
        fun nested(levels: Int) = "[".repeat(levels) + "]".repeat(levels)
        Json.parse(nested(Json.MAX_DEPTH))
        assertFailsWith<JsonParseException> { Json.parse(nested(Json.MAX_DEPTH + 1)) }
        val rig = Rig()
        rig.put("exercises.custom", nested(Json.MAX_DEPTH + 1))
        assertNull(rig.store.get("custom"), "reads as empty, like any text that is not JSON")
    }

    @Test fun moreSetsAtOnceThanAnyPrescriptionAreRefused() {
        for (n in listOf(Store.MOST_SETS_AT_ONCE + 1.0, 1e9, Double.POSITIVE_INFINITY)) {
            val rig = Rig()
            assertFailsWith<IllegalArgumentException> { rig.store.logSets(set, n) }
            assertTrue(rig.storage.map.isEmpty(), "$n sets wrote something")
            assertEquals(0, rig.store.revision.value)
        }
    }

    // ————— a write that fails —————

    @Test fun aWriteThatFailsIsThereToBeShown() {
        val rig = Rig()
        rig.store.init()
        rig.storage.quota = rig.storage.map.entries.sumOf { it.key.length + it.value.length } + 20
        rig.store.setPref("pull-up", JsonObject.build { put("reps", 9) })
        assertEquals(listOf("prefs"), rig.store.failedWrites.value)
        assertNull(rig.store.get("prefs"), "nothing was kept")
        rig.store.logSets(set)
        assertEquals(listOf("prefs", "log"), rig.store.failedWrites.value)

        // Room again: the next write of a key goes through, and the key is off the list.
        rig.storage.quota = null
        rig.store.logSets(set)
        assertEquals(listOf("prefs"), rig.store.failedWrites.value)
        rig.store.setPref("pull-up", JsonObject.build { put("reps", 9) })
        assertEquals(emptyList(), rig.store.failedWrites.value)
    }

    // ————— another page on the same data —————

    /** After the cutover the classic app can be open beside v2, on the same keys. */
    @Test fun whatAnotherPageHasWrittenIsNewsOnceAndWhatIsWrittenHereIsNone() {
        val rig = Rig()
        val store = rig.store
        fun news(after: String, expected: Boolean) {
            val writes = store.writes.value
            assertEquals(expected, store.changedOutside(), after)
            assertEquals(writes + if (expected) 1 else 0, store.writes.value, "what a screen hears after $after")
        }
        store.init()
        news("a start", false)

        // Whatever is written here, and however.
        val here = listOf<Pair<String, () -> Unit>>(
            "a set" to { store.logSets(set, 2.0) },
            "a delete" to { store.deleteEntries { true } },
            "a key that is removed" to { store.set("sync", JsonObject.EMPTY); store.remove("sync") },
            "a text that is put in a key's place" to { store.get("settings"); store.putText("settings", "{\"theme\":\"dark\"}") },
            "a text that is put in that one's place" to { store.putText("settings", "{ \"theme\": 1.0 }") },
            "a key that is emptied" to { store.putText("settings", null) },
            "a value that JSON writes as another" to { store.set("prefs", JsonObject.build { put("a", JsonNumber(-0.0)) }) },
            "a backup" to { store.importData("{\"app\":\"exercises\",\"log\":[],\"settings\":{\"theme\":\"light\"}}") },
            "a sync" to { Sync(store, rig.clock).merge(null); Sync(store, rig.clock).finished() },
        )
        for ((what, act) in here) {
            act()
            news(what, false)
        }
        rig.storage.quota = 0
        store.logSets(set)
        assertFalse(store.putText("settings", "{\"theme\":\"dark\"}"))
        news("a write that storage refused", false)
        rig.storage.quota = null

        // And whatever is written elsewhere.
        rig.put("exercises.log", "[" + Json.stringify(stored) + "]")
        news("a set in the other page", true)
        assertEquals(listOf(stored).map(Json::stringify), store.log().map(Json::stringify))
        news("the same once more", false)
        rig.put("exercises.settings", "{\"theme\":\"dark\"}")
        rig.put("exercises.prefs", "{}")
        rig.storage.map.remove("exercises.log")
        news("three keys at once, one of them removed", true)
        news("the same three once more", false)
        rig.put("exercises.log", "[]")
        news("a key where there was none", true)
        // Nobody has asked for it here, so nothing that shows can be out of date.
        rig.put("exercises.wlog", "[]")
        news("a key that was never read", false)
        // A sync that begins while the page is away reads the log, and tells no screen that it is another one.
        rig.put("exercises.log", "[" + Json.stringify(stored) + "]")
        assertEquals(1, store.log().size)
        assertEquals(1, store.log().size)
        news("a set in the other page that was read here in between", true)
        news("that set once more", false)
        rig.put("exercises.log", "[]")
        assertEquals(0, store.log().size)
        store.logSets(set)
        news("one that was written over here in between", true)

        rig.put("exercises.log", "[]")
        assertEquals(0, store.log().size)
        store.resetAll()
        news("a reset", false)
        rig.put("exercises.v", "2")
        news("what comes after a reset", true)
    }

    // ————— the preview's own keys —————

    /** Until cutover v2 keeps its data under its own prefix and writes nothing under "exercises.". */
    @Test fun aStoreWithItsOwnPrefixLeavesEveryOtherKeyAlone() {
        val rig = Rig(prefix = "exv2.preview.")
        rig.put("exercises.v", "1")
        rig.put("exercises.log", "[" + Json.stringify(stored) + "]")
        rig.put("exercises.prefs", "{\"pull-up\":{\"reps\":5,\"_ts\":1}}")
        rig.put("exercises.routine", "{\"feet\":{\"i\":3,\"phase\":\"hold\",\"remaining\":12}}")
        rig.put("exercises.device", "{\"id\":\"classic-device\",\"name\":\"iPhone\"}")
        rig.put("espanol.progress", "{\"unit\":3}")
        rig.put("exv2.launch", "1")
        val others = rig.storage.map.toMap()
        fun othersUntouched(after: String) {
            for ((key, text) in others) assertEquals(text, rig.storage.map[key], "$key after $after")
            val added = rig.storage.map.keys - others.keys
            assertTrue(added.all { it.startsWith("exv2.preview.") }, "after $after there is ${added.filterNot { it.startsWith("exv2.preview.") }}")
        }

        val store = rig.store
        store.init()
        assertEquals(emptyList(), store.log(), "the preview starts empty, whatever the classic app holds")
        store.logSets(set, 3.0)
        store.setPref("pull-up", JsonObject.build { put("reps", 9) })
        store.logWeightChange("pull-up", JsonNumber(10), JsonNumber(12))
        store.deleteEntries { true }
        assertEquals("dev-1", (store.device() as JsonObject)["id"].let { (it as JsonString).value })
        Sync(store, rig.clock).merge(null)
        Sync(store, rig.clock).finished()
        othersUntouched("the data functions")

        val routine = rig.routine()
        assertNull(routine.saved(Catalog.routine.seriesById("feet")!!), "the classic app's place in the routine is not the preview's")
        routine.start("psoas")
        rig.clock.advance(61_000)
        routine.tick()
        routine.exit()
        val player = rig.player()
        player.open(listOf("pull-up"), 0)
        player.done()
        player.close()
        othersUntouched("the routine and the player")
        assertTrue(rig.storage.map.keys.any { it == "exv2.preview.routine" })

        val backup = store.exportData()
        store.importData(backup)
        othersUntouched("export and import")

        store.resetAll()
        othersUntouched("a reset")
        assertEquals(setOf("exv2.preview.v"), rig.storage.map.keys - others.keys, "a reset leaves only the version of the preview's own data")
    }

    // ————— the player's edges —————

    @Test fun thePlayerDoesNotOpenOnSomethingThatIsNotAnExercise() {
        val rig = Rig()
        val player = rig.player()
        assertFailsWith<IllegalArgumentException> { player.open(listOf("pull-up", "no-such-exercise"), 0) }
        assertFailsWith<IllegalArgumentException> { player.open(listOf("pull-up"), 1) }
        assertFailsWith<IllegalArgumentException> { player.open(emptyList(), 0) }
        assertNull(player.state.value)
        assertTrue(rig.storage.map.isEmpty())
        // And every button is harmless while it is closed.
        player.done(); player.previous(); player.moreReps(); player.pauseOrResume(); player.toggleEditing()
        player.moreWeight(); player.moreSets(); player.longerTimer(); player.setMode("time"); player.tick(); player.close()
        player.weightHint()
        player.askForWeight()
        assertNull(player.keypad.state.value)
        assertFalse(player.keypad.key('5') || player.keypad.erase() || player.keypad.cancel() || player.keypad.answer("50"))
        player.keypad.enter()
        assertNull(player.state.value)
        assertTrue(rig.storage.map.isEmpty())
        assertEquals(emptyList(), rig.fx.take())
    }

    // ————— the catalog —————

    @Test fun theCatalogHangsTogether() {
        val ids = Catalog.exercises.map { it.id }
        assertEquals(ids.size, ids.toSet().size, "an exercise id is used twice")
        val routine = Catalog.routine
        assertEquals(routine.slotCount, routine.series.sumOf { it.slots.size })
        assertEquals(routine.series.size, routine.series.map { it.id }.toSet().size, "a série id is used twice")
        for (series in routine.series) {
            assertTrue(series.slots.isNotEmpty(), series.id)
            for (slot in series.slots) {
                assertNotNull(Catalog.byId(slot.ex), "${series.id} uses ${slot.ex}, which is not an exercise")
                assertTrue(slot.side == null || slot.side == "L" || slot.side == "R", "${series.id}: side ${slot.side}")
            }
        }
        for (ex in Catalog.exercises) {
            assertTrue(ex.mode == "reps" || ex.mode == "time", "${ex.id} is counted by ${ex.mode}")
            assertTrue(ex.target > 0, ex.id)
        }
    }
}
