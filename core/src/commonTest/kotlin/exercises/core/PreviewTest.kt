package exercises.core

import exercises.core.AppRig.Companion.exercises
import exercises.core.AppRig.Companion.of
import exercises.core.AppRig.Companion.reps
import exercises.core.AppRig.Companion.set
import exercises.core.json.Js
import exercises.core.json.JsonArray
import exercises.core.json.JsonNumber
import exercises.core.json.JsonObject
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The preview's own copy of the data beside the classic app's: what a start
 * takes in, what stays the preview's, and that nothing ever goes the other
 * way. The classic app has no such thing, so no case of the differential
 * tests can say this. The merge itself is [Merge], which those cases hold
 * to the classic app's sync.
 *
 * Every test runs on storage that fails it at the first write under
 * "exercises." ([Guarded]).
 */
class PreviewTest {
    private val merged = listOf("log", "deleted", "prefs", "wlog")
    private val copied = listOf("settings", "routine", "routineDone")

    private fun weighted(n: Int = 0): Exercise = Catalog.exercises.filter { it.weight != null }[n]

    // ————— the first start —————

    @Test fun aPreviewThatHoldsNothingTakesInAllTheClassicAppHolds() {
        val rig = AppRig()
        val gym = weighted()
        rig.classic.logSets(set("pull-up"), 3.0)
        rig.clock.advance(60_000)
        rig.classic.logSet(set("dip"))
        Rules(rig.classic, rig.playerFx, Toast()).setWeight(gym, JsonNumber(gym.weight!! + 2.5))
        rig.classic.deleteEntries(of("dip"))
        rig.theirTheme("dark")
        rig.classicHas("routine", "{\"feet\":{\"i\":3,\"phase\":\"rest\",\"remaining\":12}}")
        rig.classicHas("routineDone", "{\"psoas\":1799999000000}")
        rig.classicHas("sync", "{\"token\":\"not for the preview\",\"gist\":\"g\"}")
        rig.classic.device()
        rig.classicHas("devices", "{\"dev-1\":{\"id\":\"dev-1\",\"name\":\"Mac\",\"seen\":5}}")
        val before = rig.theirs()
        rig.clock.advance(60_000)

        val app = rig.start()

        for (key in merged + copied) {
            assertNotNull(rig.theirs(key), "the test gave the classic app no \"$key\"")
            assertEquals(rig.theirs(key), rig.mine(key), "\"$key\" in the preview")
        }
        assertEquals("1", rig.mine("v"))
        for (key in listOf("sync", "device", "devices")) assertNull(rig.mine(key), "\"$key\" was taken over")
        assertEquals(before, rig.theirs(), "the classic app's data changed")
        assertEquals(rig.clock.now, app.preview!!.followedAt())
        assertNull(app.trouble())
        // It is the app's data from its first moment on.
        assertEquals("dark", Js.str(app.theme.current()))
        assertEquals(listOf("pull-up", "pull-up", "pull-up"), exercises(app.store))
        assertEquals(3.0, app.routine.holdsDone(Catalog.routine.seriesById("feet")!!))
        assertNotNull(app.routine.finishedAt(Catalog.routine.seriesById("psoas")!!))
        assertEquals(gym.weight + 2.5, Js.num(app.rules.weightFor(gym)))
    }

    @Test fun aDeviceWithoutTheClassicAppKeepsNoNoteAndStartsEmpty() {
        val rig = AppRig()
        rig.under.map.clear()
        val app = rig.start()
        assertEquals(mapOf(Preview.DATA_PREFIX + "v" to "1"), rig.under.map.toMap())
        assertNull(app.preview!!.followedAt())
        assertNull(app.trouble())
        assertTrue(app.store.log().isEmpty())
        // What it logs is its own, and stays through every later start.
        app.store.logSet(set("pull-up"))
        assertEquals(listOf("pull-up"), exercises(rig.start().store))
        assertNull(rig.under.map[AppRig.NOTE_KEY])
    }

    // ————— every start after it —————

    @Test fun whatIsLoggedInThePreviewStaysAndWhatTheClassicAppLogsLaterArrives() {
        val rig = AppRig()
        rig.classic.logSet(set("pull-up"))
        rig.clock.advance(60_000)
        var app = rig.start()
        assertEquals(listOf("pull-up"), exercises(app.store))
        val first = app.preview!!.followedAt()

        app.store.logSet(set("dip"))
        rig.clock.advance(60_000)
        rig.classic.logSet(set("squat"))
        val theirs = rig.theirs()
        rig.clock.advance(60_000)

        app = rig.start()
        assertEquals(listOf("pull-up", "dip", "squat"), exercises(app.store), "in the order of their times")
        assertEquals(theirs, rig.theirs(), "the classic app's data changed")
        assertEquals(listOf("pull-up", "squat"), exercises(rig.classic), "the preview's set reached the classic app")
        assertEquals(rig.clock.now, app.preview!!.followedAt())
        assertNotEquals(first, app.preview!!.followedAt())
        assertNull(app.trouble())
    }

    @Test fun aStartAtWhichTheClassicAppsDataStandsAsBeforeWritesNothing() {
        val rig = AppRig()
        val gym = weighted()
        rig.classic.logSets(set("pull-up"), 3.0)
        Rules(rig.classic, rig.playerFx, Toast()).setWeight(gym, JsonNumber(gym.weight!! + 1))
        rig.classic.deleteEntries { Js.num(Js.prop(it, "t")) == rig.clock.now.toDouble() }
        rig.theirTheme("light")
        rig.theirRoutine(2, "{\"psoas\":1799999000000}")
        rig.clock.advance(60_000)
        val took = rig.start().let { it.store.logSet(set("dip")); it.preview!!.followedAt() }
        rig.clock.advance(60_000)

        val before = rig.storage.changes.size
        val app = rig.start()
        // The store's own start removes one key of an older build, as the classic app's does. Nothing else.
        assertEquals(listOf("-" + Preview.DATA_PREFIX + "wdeleted"), rig.storage.changes.drop(before))
        assertEquals(took, app.preview!!.followedAt(), "the time of the last taking in moved without one")
        assertEquals(listOf("pull-up", "pull-up", "dip"), exercises(app.store))
    }

    @Test fun aSetDeletedInEitherIsGoneInThePreview() {
        val rig = AppRig()
        rig.classic.logSet(set("pull-up"))
        rig.clock.advance(1_000)
        rig.classic.logSet(set("dip"))
        rig.clock.advance(1_000)
        var app = rig.start()
        assertEquals(listOf("pull-up", "dip"), exercises(app.store))

        // Deleted in the classic app after the preview had it.
        rig.classic.deleteEntries(of("pull-up"))
        app = rig.start()
        assertEquals(listOf("dip"), exercises(app.store))

        // Deleted in the preview. The classic app still holds it, and it does not come back.
        app.store.deleteEntries(of("dip"))
        rig.clock.advance(1_000)
        rig.classic.logSet(set("squat"))
        app = rig.start()
        assertEquals(listOf("squat"), exercises(app.store))
        assertEquals(listOf("dip", "squat"), exercises(rig.classic))
        // Both deletions are on record here.
        assertEquals(2, (app.store.get("deleted") as JsonArray).size)

        // The classic app deletes all it has left. Its log is empty, and what it deleted goes here all the same.
        rig.classic.deleteEntries { true }
        assertEquals("[]", rig.theirs("log"))
        app = rig.start()
        assertEquals(emptyList(), exercises(app.store))
    }

    @Test fun aClassicAppThatWasEmptiedLeavesThePreviewItsSetsUntilTheButton() {
        val rig = AppRig()
        rig.classic.logSet(set("pull-up"))
        rig.theirTheme("dark")
        rig.clock.advance(1_000)
        rig.start().store.logSet(set("dip"))
        // "Reset all data" in the classic app. It leaves no deletion on record, and takes no set from a second device either.
        rig.classic.resetAll()
        assertNull(rig.theirs("log"))
        var app = rig.start()
        assertEquals(listOf("pull-up", "dip"), exercises(app.store))
        assertNull(rig.mine("settings"), "the theme is still what the classic app no longer holds")
        assertNull(app.trouble())

        assertTrue(app.preview!!.replace())
        app = rig.start()
        assertEquals(emptyList(), exercises(app.store))
    }

    @Test fun ofASetThatBothHoldThePreviewsCopyStays() {
        val rig = AppRig()
        rig.classic.logSet(set("pull-up", reps = 8))
        rig.clock.advance(1_000)
        rig.start()
        // The same set by its time and its exercise, with another count in the preview.
        rig.under.map[Preview.DATA_PREFIX + "log"] = rig.mine("log")!!.replace("\"v\":8", "\"v\":9")
        rig.classic.logSet(set("dip"))
        val app = rig.start()
        assertEquals(listOf(9.0, 8.0), app.store.log().map { Js.num(Js.prop(it, "v")) })
    }

    @Test fun theNewerPreferenceWinsWhicheverSideSetIt() {
        val rig = AppRig()
        fun to(reps: Int) = JsonObject.build { put("reps", reps) }
        rig.classic.setPref("pull-up", to(8))
        rig.clock.advance(1_000)
        var app = rig.start()
        assertEquals(8.0, reps(app.store, "pull-up"))

        // Set in the preview after the classic app set it: the preview's stays.
        app.store.setPref("pull-up", to(10))
        rig.clock.advance(1_000)
        rig.classic.setPref("dip", to(5))
        app = rig.start()
        assertEquals(10.0, reps(app.store, "pull-up"))
        assertEquals(5.0, reps(app.store, "dip"))

        // Set in the classic app later still: the classic app's wins.
        rig.clock.advance(1_000)
        rig.classic.setPref("pull-up", to(12))
        app = rig.start()
        assertEquals(12.0, reps(app.store, "pull-up"))
        assertEquals(5.0, reps(app.store, "dip"))
        assertEquals(12.0, reps(rig.classic, "pull-up"))

        // Set in both within the same millisecond: each keeps its own, as two devices do.
        rig.clock.advance(1_000)
        rig.classic.setPref("pull-up", to(14))
        app.store.setPref("pull-up", to(15))
        rig.classic.setPref("dip", to(6))
        app = rig.start()
        assertEquals(15.0, reps(app.store, "pull-up"))
        assertEquals(6.0, reps(app.store, "dip"))
    }

    @Test fun ofTwoWeightChangesOnOneDayTheNewerStays() {
        val rig = AppRig()
        val gym = weighted(0)
        val other = weighted(1)
        val theirRules = Rules(rig.classic, rig.playerFx, Toast())
        theirRules.setWeight(gym, JsonNumber(gym.weight!! + 5))
        rig.clock.advance(1_000)
        var app = rig.start()
        assertEquals(1, app.store.liveWeightLog().size)

        // Changed again in the preview, later on the same day.
        app.rules.setWeight(gym, JsonNumber(gym.weight + 10))
        rig.clock.advance(1_000)
        theirRules.setWeight(other, JsonNumber(other.weight!! + 1))
        app = rig.start()
        val changes = app.store.liveWeightLog().associate { Js.str(Js.prop(it, "ex")) to Js.num(Js.prop(it, "to")) }
        assertEquals(mapOf(gym.id to gym.weight + 10, other.id to other.weight + 1), changes)
        assertEquals(gym.weight + 10, Js.num(app.rules.weightFor(gym)))
        assertEquals(gym.weight + 5, Js.num(theirRules.weightFor(gym)), "the preview's weight reached the classic app")
    }

    // ————— what sync leaves to each device —————

    @Test fun theThemeFollowsTheClassicAppUntilItIsSetInThePreview() {
        val rig = AppRig()
        fun theme(app: App): String = Js.str(app.theme.current())
        rig.theirTheme("dark")
        assertEquals("dark", theme(rig.start()))
        rig.theirTheme("light")
        var app = rig.start()
        assertEquals("light", theme(app))

        // Set in the preview: its own from here on.
        assertEquals("dark", app.theme.next())
        rig.theirTheme("auto")
        app = rig.start()
        assertEquals("dark", theme(app))
        assertEquals("{\"theme\":\"auto\"}", rig.theirs("settings"))

        // The same in both again, by whichever hand: it follows once more.
        rig.theirTheme("dark")
        rig.start()
        rig.theirTheme("light")
        assertEquals("light", theme(rig.start()))
    }

    @Test fun aThemeChosenInThePreviewStaysWhereTheClassicAppNeverChoseOne() {
        val rig = AppRig()
        rig.classic.logSet(set("pull-up"))
        var app = rig.start()
        assertEquals("light", app.theme.next())
        rig.clock.advance(1_000)
        rig.classic.logSet(set("dip"))
        app = rig.start()
        assertEquals("light", Js.str(app.theme.current()))
        assertNull(rig.theirs("settings"))
    }

    @Test fun whereTheRoutineStandsFollowsAsOneUntilThePreviewMovesIt() {
        val rig = AppRig()
        rig.theirRoutine(2, "{\"psoas\":1799999000000}")
        rig.start()
        assertEquals(rig.theirs("routine"), rig.mine("routine"))
        assertEquals(rig.theirs("routineDone"), rig.mine("routineDone"))

        rig.theirRoutine(5, null)
        var app = rig.start()
        assertEquals(rig.theirs("routine"), rig.mine("routine"))
        assertNull(rig.mine("routineDone"), "a key that the classic app no longer holds stayed in the preview")

        // A série begun in the preview: where the routine stands is the preview's own, both keys of it.
        app.routine.start("psoas")
        app.routine.exit()
        val own = rig.mine("routine")
        assertNotEquals(rig.theirs("routine"), own)
        rig.theirRoutine(7, "{\"split\":1799999500000}")
        app = rig.start()
        assertEquals(own, rig.mine("routine"))
        assertNull(rig.mine("routineDone"), "one key of the two was taken over without the other")
        assertNotNull(app.routine.saved(Catalog.routine.seriesById("psoas")!!))
    }

    @Test fun theSecondKeyOfTheTwoMakesTheRoutineThePreviewsOwnAsWell() {
        val rig = AppRig()
        rig.theirRoutine(2, "{\"psoas\":1799999000000}")
        rig.start()
        // A série finished in the preview, and the first key as it was given.
        val own = "{\"psoas\":1799999000000,\"feet\":1799999900000}"
        rig.under.map[Preview.DATA_PREFIX + "routineDone"] = own
        val given = rig.mine("routine")
        rig.theirRoutine(5, "{\"split\":1799999500000}")
        rig.start()
        assertEquals(own, rig.mine("routineDone"))
        assertEquals(given, rig.mine("routine"), "one key of the two was taken over without the other")
    }

    @Test fun aKeyThatStorageHadNoRoomForIsTakenOverAtTheNextStart() {
        val rig = AppRig()
        rig.theirTheme("dark")
        rig.theirRoutine(2, "{\"psoas\":1799999000000}")
        rig.storage.full = { it == Preview.DATA_PREFIX + "settings" || it == Preview.DATA_PREFIX + "routineDone" }
        var app = rig.start()
        assertNull(rig.mine("settings"))
        assertEquals(rig.theirs("routine"), rig.mine("routine"), "the key there was room for was left out too")
        assertEquals(listOf("settings", "routineDone"), app.store.failedWrites.value)
        val trouble = app.trouble().orEmpty()
        assertTrue(trouble.contains("the preview's \"settings\" could not be stored") && trouble.contains("\"routineDone\""), trouble)

        rig.storage.full = { false }
        app = rig.start()
        assertEquals("dark", Js.str(app.theme.current()))
        assertEquals(rig.theirs("routineDone"), rig.mine("routineDone"))
        assertNull(app.trouble())
    }

    @Test fun aCopyThatWasCutShortIsFinishedAtTheNextStart() {
        val rig = AppRig()
        rig.theirRoutine(2, "{\"psoas\":1799999000000}")
        rig.start()
        // The classic app moves on, and of the two keys only the first reaches the preview before the page is gone.
        rig.theirRoutine(5, "{\"split\":1799999500000}")
        rig.under.map[Preview.DATA_PREFIX + "routine"] = rig.theirs("routine")!!
        rig.start()
        assertEquals(rig.theirs("routineDone"), rig.mine("routineDone"))
        assertEquals(rig.theirs("routine"), rig.mine("routine"))
    }

    // ————— the button —————

    @Test fun theButtonPutsTheClassicAppsDataInPlaceOfThePreviews() {
        val rig = AppRig()
        rig.classic.logSet(set("pull-up"))
        rig.classic.setPref("pull-up", JsonObject.build { put("reps", 8) })
        rig.theirTheme("light")
        rig.theirRoutine(2, null)
        rig.clock.advance(1_000)
        var app = rig.start()
        // Everything the preview can make its own.
        app.store.logSet(set("dip"))
        app.store.deleteEntries(of("pull-up"))
        rig.clock.advance(1_000)
        app.store.setPref("pull-up", JsonObject.build { put("reps", 20) })
        app.theme.next()
        app.routine.start("psoas")
        app.routine.exit()
        val theirs = rig.theirs()
        rig.clock.advance(1_000)

        assertTrue(app.preview!!.replace())

        assertEquals(theirs, rig.theirs(), "the classic app's data changed")
        assertEquals(rig.clock.now, app.preview!!.followedAt())
        app = rig.start()
        assertEquals(listOf("pull-up"), exercises(app.store))
        assertEquals(8.0, reps(app.store, "pull-up"))
        assertEquals("light", Js.str(app.theme.current()))
        for (key in copied) assertEquals(rig.theirs(key), rig.mine(key), "\"$key\" after the button")
        assertEquals(rig.theirs("log"), rig.mine("log"))
        assertEquals(rig.theirs("prefs"), rig.mine("prefs"))
        assertEquals("[]", rig.mine("deleted"), "what the preview had deleted is still on record")
    }

    @Test fun theButtonLeavesTheDataWhereTheNoteCannotBeRemoved() {
        val rig = AppRig()
        rig.classic.logSet(set("pull-up"))
        rig.clock.advance(1_000)
        val app = rig.start()
        app.store.logSet(set("dip"))
        // With the data gone and the note still saying that all was taken in, the preview would stay empty.
        rig.storage.stuck = { it == AppRig.NOTE_KEY }
        assertFalse(app.preview!!.replace())
        assertTrue(app.trouble().orEmpty().contains("could not be removed"), app.trouble())
        assertEquals(listOf("pull-up", "dip"), exercises(rig.start().store))
    }

    // ————— where something is not as it should be —————

    @Test fun aKeyOfTheClassicAppThatHoldsTheWrongThingIsLeftOutAndSaidSo() {
        for ((text, says) in listOf("{\"a\":1}" to "\"log\" is not a list", "5" to "\"log\" is not a list", "null" to "\"log\" is not a list", "[null]" to "could not be read")) {
            val rig = AppRig()
            rig.classic.logSet(set("pull-up"))
            rig.classic.setPref("pull-up", JsonObject.build { put("reps", 8) })
            rig.clock.advance(1_000)
            rig.start().store.logSet(set("dip"))
            val good = rig.theirs("log")!!
            val mine = rig.mine("log")
            rig.clock.advance(1_000)
            rig.classic.setPref("dip", JsonObject.build { put("reps", 5) })
            rig.classicHas("log", text)

            var app = rig.start()
            assertTrue(app.trouble().orEmpty().contains(says), "with the classic app's log holding $text the app says: ${app.trouble()}")
            assertEquals(mine, rig.mine("log"), "with $text")
            assertEquals(5.0, reps(app.store, "dip"), "the rest was left out too, with $text")

            // Once the classic app's log is a log again, it is taken in, by the same app when it comes back into view.
            rig.classicHas("log", good)
            rig.classic.logSet(set("squat"))
            assertTrue(app.back())
            assertNull(app.trouble(), "the trouble that is over is still said, with $text")
            assertEquals(listOf("pull-up", "dip", "squat"), exercises(app.store))
            app = rig.start()
            assertNull(app.trouble())
            assertEquals(listOf("pull-up", "dip", "squat"), exercises(app.store))
        }
    }

    @Test fun preferencesAndWeightChangesOfTheWrongKindAreLeftOutTheSameWay() {
        val rig = AppRig()
        rig.classic.logSet(set("pull-up"))
        rig.classicHas("prefs", "[1]")
        rig.classicHas("wlog", "{\"a\":1}")
        rig.under.map[Preview.DATA_PREFIX + "prefs"] = "{\"dip\":{\"reps\":5,\"_ts\":1}}"
        val app = rig.start()
        val trouble = app.trouble().orEmpty()
        assertTrue(trouble.contains("the classic app's \"prefs\" is not an object") && trouble.contains("the classic app's \"wlog\" is not a list"), trouble)
        assertEquals("{\"dip\":{\"reps\":5,\"_ts\":1}}", rig.mine("prefs"))
        assertNull(rig.mine("wlog"))
        assertEquals(listOf("pull-up"), exercises(app.store), "the log was left out with them")
    }

    @Test fun aTextOfTheClassicAppThatIsNotJsonCountsAsNoneAsItDoesThere() {
        val rig = AppRig()
        rig.classic.logSet(set("pull-up"))
        rig.clock.advance(1_000)
        rig.start().store.logSet(set("dip"))
        rig.classicHas("log", "[{\"t\":17")
        rig.classicHas("prefs", "{oops")
        rig.classicHas("wlog", "")
        val app = rig.start()
        assertNull(app.trouble())
        assertEquals(listOf("pull-up", "dip"), exercises(app.store))
        assertTrue(rig.classic.log().isEmpty(), "the classic app's own store reads sets out of that text")
    }

    @Test fun aKeyOfThePreviewThatHoldsTheWrongThingIsNotWrittenOver() {
        val rig = AppRig()
        rig.classic.logSet(set("pull-up"))
        rig.classic.setPref("pull-up", JsonObject.build { put("reps", 8) })
        rig.under.map[Preview.DATA_PREFIX + "log"] = "{\"not\":\"a list\"}"
        rig.under.map[Preview.DATA_PREFIX + "prefs"] = "[1]"
        val app = rig.start()
        assertEquals("{\"not\":\"a list\"}", rig.mine("log"))
        assertEquals("[1]", rig.mine("prefs"))
        val trouble = app.trouble().orEmpty()
        assertTrue(trouble.contains("the preview's \"log\" is not a list") && trouble.contains("the preview's \"prefs\" is not an object"), trouble)
    }

    @Test fun whatStorageHasNoRoomForIsTriedAgainAtTheNextStart() {
        val rig = AppRig()
        rig.classic.logSets(set("pull-up"), 2.0)
        rig.classic.deleteEntries { Js.num(Js.prop(it, "t")) == rig.clock.now.toDouble() }
        rig.classic.setPref("pull-up", JsonObject.build { put("reps", 8) })
        assertNotNull(rig.theirs("deleted"), "the test gave the classic app no deletion")
        rig.storage.full = { it == Preview.DATA_PREFIX + "log" }
        var app = rig.start()
        assertNull(rig.mine("log"))
        assertNull(rig.mine("deleted"), "the deletions were written without the log they belong to")
        assertEquals(listOf("log"), app.store.failedWrites.value)
        assertTrue(app.trouble().orEmpty().contains("the preview's \"log\" could not be stored"), app.trouble())
        assertEquals(8.0, reps(app.store, "pull-up"), "what there was room for was left out too")

        rig.storage.full = { false }
        app = rig.start()
        assertEquals(listOf("pull-up"), exercises(app.store))
        assertNull(app.trouble())
    }

    @Test fun aNoteThatCouldNotBeWrittenCostsOneMoreMerge() {
        val rig = AppRig()
        rig.classic.logSet(set("pull-up"))
        rig.storage.full = { it == AppRig.NOTE_KEY }
        var app = rig.start()
        assertEquals(listOf("pull-up"), exercises(app.store))
        assertTrue(app.trouble().orEmpty().contains("could not be noted"), app.trouble())
        assertEquals(listOf(Preview.NOTE), app.store.failedWrites.value)
        assertNull(app.preview!!.followedAt())

        rig.storage.full = { false }
        rig.clock.advance(1_000)
        app = rig.start()
        assertEquals(listOf("pull-up"), exercises(app.store))
        assertEquals(rig.clock.now, app.preview!!.followedAt())
        assertNull(app.trouble())
        assertEquals(emptyList(), app.store.failedWrites.value)
    }

    @Test fun aNoteThatCannotBeReadCostsOneMoreMergeAndNothingOfThePreviewsOwn() {
        // The third to last is in a format this code does not know, and says of the preview's own theme that it was given.
        val another = "{\"format\":2,\"at\":5,\"seen\":{},\"given\":{\"settings\":\"{\\\"theme\\\":\\\"dark\\\"}\"}}"
        for (note in listOf("{oops", "5", "null", another, "{\"given\":{\"settings\":\"{\\\"theme\\\":\\\"dark\\\"}\"}}", "{\"format\":1,\"seen\":5,\"given\":[]}", null)) {
            val rig = AppRig()
            rig.classic.logSet(set("pull-up"))
            rig.theirTheme("light")
            rig.theirRoutine(2, null)
            rig.clock.advance(1_000)
            var app = rig.start()
            app.store.logSet(set("dip"))
            assertEquals("dark", app.theme.next())
            if (note == null) rig.under.map.remove(AppRig.NOTE_KEY) else rig.under.map[AppRig.NOTE_KEY] = note
            rig.clock.advance(1_000)
            rig.classic.logSet(set("squat"))
            rig.theirTheme("auto")

            app = rig.start()
            assertEquals(listOf("pull-up", "dip", "squat"), exercises(app.store), "with the note $note")
            assertEquals("dark", Js.str(app.theme.current()), "the preview's own theme went, with the note $note")
            assertNull(app.trouble())
            assertEquals(1.0, Js.num(rig.note()["format"]))
            // The routine's place is what the classic app holds, so it is followed again.
            rig.theirRoutine(4, null)
            rig.start()
            assertEquals(rig.theirs("routine"), rig.mine("routine"), "with the note $note")
        }
    }

    @Test fun storageThatAnswersNothingStillGivesAnApp() {
        val rig = AppRig()
        rig.classic.logSet(set("pull-up"))
        rig.storage.refusing = true
        val app = rig.start()
        assertTrue(app.trouble().orEmpty().startsWith("storage refused: no access"), app.trouble())
        assertEquals(Catalog.exercises.size, app.grid.cells().count { it is Tile })
        assertTrue(app.quiet())
        // A tick is a write that fails, and the app goes on.
        assertEquals(true, app.grid.tick(Catalog.exercises.first().id))
        assertEquals(listOf("v", "log"), app.store.failedWrites.value)
        assertFalse(app.back())
        assertFalse(app.preview!!.replace())
        assertNull(app.preview!!.followedAt())
    }

    // ————— never the other way —————

    @Test fun nothingTheAppDoesReachesTheClassicAppsKeys() {
        val rig = AppRig()
        val gym = weighted()
        rig.classic.logSets(set("pull-up"), 2.0)
        Rules(rig.classic, rig.playerFx, Toast()).setWeight(gym, JsonNumber(gym.weight!! + 1))
        rig.classic.deleteEntries { Js.num(Js.prop(it, "t")) == rig.clock.now.toDouble() }
        rig.theirTheme("dark")
        rig.theirRoutine(2, "{\"psoas\":1799999000000}")
        rig.classicHas("sync", "{\"token\":\"t\",\"gist\":\"g\",\"auto\":true}")
        rig.classic.device()
        rig.classicHas("devices", "{\"dev-1\":{\"id\":\"dev-1\",\"name\":\"Mac\",\"seen\":5}}")
        rig.classicHas("reloadedFor", "\"100\"")
        val before = rig.theirs()
        val backup = rig.classic.exportData()
        rig.clock.advance(60_000)

        // Whatever a guarded write would be, it fails the test where it happens.
        var app = rig.start()
        app.grid.tick(gym.id)
        app.grid.tick(gym.id)
        app.theme.next()
        app.grid.open(gym.id)
        app.player.toggleEditing()
        app.player.moreWeight()
        app.player.askForWeight()
        "12,5".forEach { app.keypad.key(it) }
        app.keypad.enter()
        app.player.moreSets()
        app.player.done()
        app.player.close()
        app.routine.start("feet")
        rig.clock.advance(61_000)
        app.tick()
        app.routine.skip()
        app.away()
        rig.clock.advance(120_000)
        app.back()
        app.routine.exit()
        app.store.device()
        Sync(app.store, rig.clock).also { it.merge(null) }.finished()
        app.store.importData(backup)
        app.store.clearWeightChanges()
        assertTrue(app.preview!!.replace())
        app.store.resetAll()
        app = rig.start()
        app.grid.tick(gym.id)

        assertEquals(before, rig.theirs())
        // And every key it wrote is one of its own data, the note among them.
        val others = rig.storage.changes.map { it.drop(1) }.distinct().filterNot { it.startsWith(Preview.DATA_PREFIX) }
        assertEquals(emptyList(), others, "a key that is not the preview's own was written")
        assertTrue("+" + AppRig.NOTE_KEY in rig.storage.changes)
    }

    @Test fun thePreviewCannotBeMadeOnTheClassicAppsOwnStore() {
        val rig = AppRig()
        for (prefix in listOf(Store.CLASSIC_PREFIX, Store.CLASSIC_PREFIX + "next.")) {
            val refused = runCatching { Preview(rig.storage, Store(rig.under, rig.clock, rig.device, prefix), rig.clock) }
            assertTrue(refused.exceptionOrNull() is IllegalArgumentException, "a preview on \"$prefix\" was made")
        }
    }

    // ————— the note —————

    @Test fun theNoteGoesWithTheDataItSpeaksOf() {
        val rig = AppRig()
        rig.classic.logSet(set("pull-up"))
        rig.theirTheme("dark")
        rig.clock.advance(1_000)
        var app = rig.start()
        app.store.logSet(set("dip"))
        // A copy of the preview's data, as the shell keeps one: every key under the data's prefix.
        val copy = rig.mine()
        assertTrue(AppRig.NOTE_KEY in copy, "the note is not among the preview's own keys")

        // Emptied: the note is gone with the rest, and the next start takes the classic app's data in again.
        app.store.resetAll()
        assertNull(rig.under.map[AppRig.NOTE_KEY])
        app = rig.start()
        assertEquals(listOf("pull-up"), exercises(app.store))
        assertEquals("dark", Js.str(app.theme.current()))

        // The classic app goes on, the preview takes that in, and then the copy is put back.
        rig.clock.advance(1_000)
        rig.classic.logSet(set("squat"))
        assertEquals(listOf("pull-up", "squat"), exercises(rig.start().store))
        rig.under.map.keys.removeAll { it.startsWith(Preview.DATA_PREFIX) }
        rig.under.map.putAll(copy)
        app = rig.start()
        assertEquals(listOf("pull-up", "dip", "squat"), exercises(app.store), "what the classic app logged after the copy was made")
        assertNull(app.trouble())
    }

    @Test fun theNoteSaysWhatWasTakenInAndNoMore() {
        val rig = AppRig()
        rig.classic.logSet(set("pull-up"))
        rig.theirTheme("dark")
        rig.clock.advance(1_000)
        rig.start()
        val note = rig.note()
        assertEquals(listOf("format", "at", "seen", "given"), note.keys.toList())
        assertEquals(rig.clock.now.toDouble(), Js.num(note["at"]))
        val log = rig.theirs("log")!!
        assertEquals("{\"log\":[${log.length},\"${Preview.fingerprint(log)}\"]}", note["seen"].toString())
        assertEquals("{\"settings\":\"{\\\"theme\\\":\\\"dark\\\"}\"}", note["given"].toString())
    }

    @Test fun aFingerprintIsWhatAnotherProgramMakesOfTheSameText() {
        // From Node: FNV-1a in BigInt over the same code units, and for "a" over Buffer.from("a", "utf16le").
        val known = mapOf(
            "" to "cbf29ce484222325",
            "a" to "089be207b544f1e4",
            "[]" to "ec35c3659743dc6b",
            "{\"theme\":\"dark\"}" to "8554d24968eeb314",
            "série · 30 s" to "598800f9b91c008e",
            "\uD83C\uDFCB\uFE0F 40 kg" to "6e47bfc4e50cac76",
            "a".repeat(1000) to "8b56cc00b4058545",
        )
        for ((text, mark) in known) assertEquals(mark, Preview.fingerprint(text), "of \"${text.take(20)}\"")
    }
}
