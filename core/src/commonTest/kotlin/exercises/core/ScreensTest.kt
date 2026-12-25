package exercises.core

import exercises.core.fakes.FakeClock
import exercises.core.fakes.FakeDevice
import exercises.core.fakes.MemoryStorage
import exercises.core.fakes.RecordingEffects
import exercises.core.json.Js
import exercises.core.json.JsonArray
import exercises.core.json.JsonNull
import exercises.core.json.JsonNumber
import exercises.core.json.JsonObject
import exercises.core.json.JsonString
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The screens and the Exercises grid, said plainly. What they do step by
 * step is held to the classic app by the differential cases (family G of
 * tools/diff/cases.mjs). Here is what those cases cannot say: what a screen
 * is promised by the classes themselves, and the places the cases stay away
 * from because the classic app breaks there.
 */
class ScreensTest {
    private class Rig {
        val storage = MemoryStorage()
        val clock = FakeClock(1_800_000_000_000L, offsetMinutes = -180)
        val fx = RecordingEffects()
        val store = Store(storage, clock, FakeDevice("Mac", listOf("dev-1"))).also { it.init() }
        val toast = Toast()
        val rules = Rules(store, fx, toast)
        val player = PlayerEngine(store, rules, clock, fx.effects, toast)
        val screens = Screens()
        val grid = Grid(screens, store, rules, player)
        val theme = Theme(store, toast)

        /** What stands at the foot of the screen right now. */
        fun says(): String? = toast.state.value?.text

        fun where(): String = screens.state.value.let { "${it.tab} ${it.category} ${it.group}" }
        fun tiles(): List<Tile> = grid.cells().filterIsInstance<Tile>()
        fun tile(id: String): Tile = tiles().first { it.exercise.id == id }
    }

    /** An exercise of the catalog with these properties, whatever the programme is this month. */
    private fun some(what: String, test: (Exercise) -> Boolean): Exercise =
        Catalog.exercises.firstOrNull(test) ?: error("the catalog has no exercise $what")

    // ————— where the app is —————

    @Test fun aPageStartsOnExercisesWithEverythingShowing() {
        val rig = Rig()
        assertEquals("exercises all all", rig.where())
        assertEquals("ex:all:all", rig.screens.state.value.view)
        assertEquals(Catalog.exercises.map { it.id }, rig.grid.list().map { it.id })
        assertTrue(rig.grid.groups().isEmpty(), "sub-groups show without a category")
        assertTrue(rig.grid.cells().none { it is GroupHead }, "names of sub-groups show among all exercises")
    }

    @Test fun aCategoryComesBackOnTheSubGroupItWasLeftOn() {
        val rig = Rig()
        rig.screens.chooseCategory("gym")
        assertEquals("exercises gym all", rig.where())
        rig.screens.chooseGroup("c")
        assertEquals("ex:gym:c", rig.screens.state.value.view)
        rig.screens.chooseCategory("stretch")
        assertEquals("exercises stretch all", rig.where())
        rig.screens.chooseGroup("hams")
        rig.screens.chooseCategory("cal")
        assertEquals("exercises cal all", rig.where())
        rig.screens.chooseCategory("gym")
        assertEquals("exercises gym c", rig.where())
        rig.screens.chooseCategory("stretch")
        assertEquals("exercises stretch hams", rig.where())
        // "All groups" is a choice like any other, and is remembered like one.
        rig.screens.chooseGroup("all")
        rig.screens.chooseCategory("all")
        rig.screens.chooseCategory("stretch")
        assertEquals("exercises stretch all", rig.where())
    }

    @Test fun theTabsKeepTheFilterAndEachScreenIsAViewOfItsOwn() {
        val rig = Rig()
        rig.screens.chooseCategory("gym")
        rig.screens.chooseGroup("b")
        rig.screens.show("history")
        assertEquals("history", rig.screens.state.value.view)
        rig.screens.show("routine")
        assertEquals("routine", rig.screens.state.value.view)
        rig.screens.show("exercises")
        assertEquals("ex:gym:b", rig.screens.state.value.view)
    }

    @Test fun aTapOnWhatIsNotThereChangesNothing() {
        val rig = Rig()
        rig.screens.show("settings")
        rig.screens.chooseCategory("nope")
        rig.screens.chooseCategory("a")
        rig.screens.chooseGroup("a")              // no category is chosen, so no sub-group shows
        rig.screens.chooseGroup("all")
        assertEquals("exercises all all", rig.where())
        rig.screens.chooseCategory("cal")
        rig.screens.chooseGroup("a")              // this category has no sub-groups
        assertEquals("exercises cal all", rig.where())
        rig.screens.chooseCategory("gym")
        rig.screens.chooseGroup("hams")           // a sub-group of another category
        rig.screens.chooseGroup("gym")
        assertEquals("exercises gym all", rig.where())
        // On another screen the chips are not there at all.
        rig.screens.show("routine")
        rig.screens.chooseCategory("stretch")
        rig.screens.chooseGroup("b")
        assertEquals("routine gym all", rig.where())
        rig.screens.show("exercises")
        assertEquals("exercises gym all", rig.where())
    }

    @Test fun everyChangeIsPublished() {
        val rig = Rig()
        val seen = ArrayList<ScreensState>()
        fun note() { if (seen.lastOrNull() !== rig.screens.state.value) seen.add(rig.screens.state.value) }
        note()
        rig.screens.chooseCategory("gym"); note()
        rig.screens.chooseGroup("d"); note()
        rig.screens.show("history"); note()
        assertEquals(listOf("ex:all:all", "ex:gym:all", "ex:gym:d", "history"), seen.map { it.view })
    }

    // ————— how far each view was scrolled —————

    /** A position as a lazy grid has it: an item, and how far into that item. */
    private data class Place(val item: Int, val offset: Int)

    @Test fun eachViewComesBackWhereItWasLeft() {
        val rig = Rig()
        val top = Place(0, 0)
        val scroll = ScrollMemory(rig.screens, top)
        assertEquals(top, scroll.position)
        scroll.scrolled(Place(40, 12))
        rig.screens.chooseCategory("gym")
        assertEquals(top, scroll.position, "a view that was never scrolled")
        scroll.scrolled(Place(8, 0))
        rig.screens.chooseGroup("c")
        assertEquals(top, scroll.position)
        scroll.scrolled(Place(2, 30))
        rig.screens.show("history")
        assertEquals(top, scroll.position)
        scroll.scrolled(Place(5, 5))
        rig.screens.show("exercises")
        assertEquals(Place(2, 30), scroll.position)
        rig.screens.chooseGroup("all")
        assertEquals(Place(8, 0), scroll.position)
        rig.screens.chooseCategory("all")
        assertEquals(Place(40, 12), scroll.position)
        rig.screens.show("history")
        assertEquals(Place(5, 5), scroll.position)
        // Back at its top is a place like any other.
        scroll.scrolled(top)
        rig.screens.show("routine")
        rig.screens.show("history")
        assertEquals(top, scroll.position)
    }

    // ————— the grid —————

    @Test fun theBarsSayWhichChipIsChosen() {
        val rig = Rig()
        assertEquals(listOf("all") + Catalog.categories.keys, rig.grid.categories().map { it.id })
        assertEquals(listOf("All") + Catalog.categories.values, rig.grid.categories().map { it.label })
        assertEquals(listOf("all"), rig.grid.categories().filter { it.on }.map { it.id })
        rig.screens.chooseCategory("stretch")
        assertEquals(listOf("stretch"), rig.grid.categories().filter { it.on }.map { it.id })
        assertEquals(listOf("all") + Catalog.stretchGroups.keys, rig.grid.groups().map { it.id })
        assertEquals(listOf("All groups") + Catalog.stretchGroups.values, rig.grid.groups().map { it.label })
        assertEquals(listOf("all"), rig.grid.groups().filter { it.on }.map { it.id })
        rig.screens.chooseGroup("split")
        assertEquals(listOf("split"), rig.grid.groups().filter { it.on }.map { it.id })
    }

    @Test fun aCategoryShowsItsSubGroupsUnderTheirNamesAndASubGroupShowsItsTilesAlone() {
        val rig = Rig()
        rig.screens.chooseCategory("gym")
        val gym = Catalog.exercises.filter { it.cat == "gym" }
        assertEquals(gym.map { it.id }, rig.grid.list().map { it.id })
        assertEquals(Catalog.gymGroups.values.toList(), rig.grid.cells().filterIsInstance<GroupHead>().map { it.label })
        // Each name stands directly above the first tile of its sub-group.
        val cells = rig.grid.cells()
        for ((i, cell) in cells.withIndex()) {
            if (cell is GroupHead) assertEquals(cell.label, Catalog.gymGroups[(cells[i + 1] as Tile).exercise.group])
        }
        rig.screens.chooseGroup("e")
        assertEquals(gym.filter { it.group == "e" }.map { it.id }, rig.grid.cells().map { (it as Tile).exercise.id })
    }

    /** Without this the names above the sub-groups could come out empty, which the classic app would show as "undefined". */
    @Test fun everyExerciseOfACategoryWithSubGroupsIsInOneOfThem() {
        for (ex in Catalog.exercises) {
            val groups = Catalog.groupsOf(ex.cat) ?: continue
            assertTrue(ex.group in groups, "${ex.id} is in the sub-group ${ex.group}, which ${ex.cat} does not have")
        }
        for (category in Catalog.categories.keys + "all") {
            // Whatever the classic app's SUBGROUPS table names is a category.
            if (Catalog.groupsOf(category) != null) assertTrue(category in Catalog.categories)
        }
    }

    @Test fun aTileSaysWhatIsPrescribedRightNow() {
        val rig = Rig()
        val gym = some("with a weight, counted in reps and done on both sides at once") { it.weight != null && it.mode == "reps" && !it.side }
        rig.store.setPref(gym.id, JsonObject.build { put("weight", 42.5); put("sets", 4); put("reps", 12) })
        assertEquals("42.5 kg ·", rig.tile(gym.id).weight)
        assertEquals("4 × 12 reps", rig.tile(gym.id).prescription)
        // One set is not written as "1 ×", and a weight of nothing is not written at all.
        rig.store.setPref(gym.id, JsonObject.build { put("weight", 0); put("sets", 1) })
        assertNull(rig.tile(gym.id).weight)
        assertEquals("12 reps", rig.tile(gym.id).prescription)

        val sided = some("done per side") { it.side }
        rig.store.setPref(sided.id, JsonObject.build { put("mode", "time"); put("time", 90); put("sets", 2) })
        assertEquals("2 × ⏱ 1:30 · per side", rig.tile(sided.id).prescription)
        rig.store.setPref(sided.id, JsonObject.build { put("mode", "reps"); put("reps", 8); put("sets", JsonNull) })
        assertTrue(rig.tile(sided.id).prescription.endsWith("8 reps · per side"), rig.tile(sided.id).prescription)

        val plain = some("without a weight") { it.weight == null }
        assertNull(rig.tile(plain.id).weight)
    }

    @Test fun aTileWritesWhatIsStoredAsItIsStored() {
        // Text where the app itself writes a number: only an edited backup file holds that. The classic
        // app's tile writes it as it stands and counts with it as JavaScript does, and so does this one.
        val rig = Rig()
        val gym = some("with a weight, counted in reps and done on both sides at once") { it.weight != null && it.mode == "reps" && !it.side }
        rig.store.setPref(gym.id, JsonObject.build { put("weight", "07.5"); put("sets", "3.0"); put("reps", "012") })
        assertEquals("07.5 kg ·", rig.tile(gym.id).weight)
        assertEquals("3.0 × 012 reps", rig.tile(gym.id).prescription)
        // Sets that count as one or less are not written, whatever they are written as.
        rig.store.setPref(gym.id, JsonObject.build { put("weight", "0"); put("sets", "1.0"); put("reps", 0) })
        assertEquals("0 kg ·", rig.tile(gym.id).weight, "text is something, also the text of nothing")
        assertEquals("${Js.str(gym.target)} reps", rig.tile(gym.id).prescription, "reps of nothing are the programme's")
        // A way of counting that the app does not know is not the timer's: the tile shows reps.
        rig.store.setPref(gym.id, JsonObject.build { put("mode", "weird"); put("time", 90); put("reps", 5) })
        assertEquals("5 reps", rig.tile(gym.id).prescription)
        rig.store.setPref(gym.id, JsonObject.build { put("mode", "time"); put("time", "090") })
        assertEquals("⏱ 1:30", rig.tile(gym.id).prescription)
        rig.store.setPref(gym.id, JsonObject.build { put("time", "long") })
        assertEquals("⏱ NaN:NaN", rig.tile(gym.id).prescription)
        // And "time" inside a list is not the word itself.
        rig.store.setPref(gym.id, JsonObject.build { put("mode", JsonArray(listOf(JsonString("time")))) })
        assertEquals("5 reps", rig.tile(gym.id).prescription)
    }

    @Test fun theTickLogsThePrescriptionAndTakesItBackOff() {
        val rig = Rig()
        val ex = Catalog.exercises.first()
        assertTrue(rig.tiles().none { it.logged })
        assertEquals(true, rig.grid.tick(ex.id))
        assertEquals(listOf(ex.id), rig.tiles().filter { it.logged }.map { it.exercise.id })
        assertEquals(rig.rules.doneToday(ex.id), rig.tile(ex.id).logged)
        // The next day the tick is off again, and the sets are still in the log.
        rig.clock.advance(Calendar.DAY_MS)
        assertTrue(rig.tiles().none { it.logged })
        assertEquals(true, rig.grid.tick(ex.id))
        assertEquals(false, rig.grid.tick(ex.id))
        assertTrue(rig.tiles().none { it.logged })
        assertTrue(rig.store.log().isNotEmpty(), "yesterday's sets went with today's")
    }

    @Test fun aTickShowsInEveryCategoryAndUnderEveryFilter() {
        val rig = Rig()
        val firsts = Catalog.categories.keys.map { cat -> some("in $cat") { it.cat == cat }.id }
        for (id in firsts) assertEquals(true, rig.grid.tick(id))
        assertEquals(firsts.toSet(), rig.tiles().filter { it.logged }.map { it.exercise.id }.toSet())
        for ((at, cat) in Catalog.categories.keys.withIndex()) {
            rig.screens.chooseCategory(cat)
            assertEquals(listOf(firsts[at]), rig.tiles().filter { it.logged }.map { it.exercise.id }, cat)
        }
    }

    @Test fun theTicksAreTheOnesTheRulesGiveOneExerciseAtATime() {
        val rig = Rig()
        val today = rig.store.today()
        val ids = Catalog.exercises.map { it.id }
        // Sets of today and of other days, and entries that only look like one of today's.
        val log = listOf(
            "{\"t\":1,\"d\":\"$today\",\"ex\":\"${ids[0]}\",\"mode\":\"reps\",\"v\":1}",
            "{\"t\":2,\"d\":\"2020-01-01\",\"ex\":\"${ids[1]}\",\"mode\":\"reps\",\"v\":1}",
            "{\"t\":3,\"d\":\"$today\",\"ex\":\"not-in-the-catalog\",\"mode\":\"reps\",\"v\":1}",
            "{\"t\":4,\"d\":\"$today\",\"ex\":7,\"mode\":\"reps\",\"v\":1}",
            "{\"t\":5,\"ex\":\"${ids[2]}\",\"mode\":\"reps\",\"v\":1}",
            "{\"t\":6,\"d\":\"$today\",\"ex\":\"${ids[3]}\",\"mode\":\"time\",\"v\":30,\"routine\":true}",
            "5", "\"${ids[4]}\"", "[\"$today\"]",
        )
        rig.storage.map["exercises.log"] = "[" + log.joinToString(",") + "]"
        assertEquals(listOf(ids[0], ids[3]), rig.tiles().filter { it.logged }.map { it.exercise.id })
        for (tile in rig.tiles()) assertEquals(rig.rules.doneToday(tile.exercise.id), tile.logged, tile.exercise.id)
    }

    @Test fun aTileOpensThePlayerOnTheTilesThatShow() {
        val rig = Rig()
        rig.screens.chooseCategory("gym")
        rig.screens.chooseGroup("b")
        val showing = Catalog.exercises.filter { it.cat == "gym" && it.group == "b" }.map { it.id }
        rig.grid.open(showing[2])
        val player = rig.player.state.value ?: error("the player did not open")
        assertEquals(showing, player.list)
        assertEquals(2, player.index)
        rig.player.close()
    }

    @Test fun aTileThatIsNotShowingCannotBeTapped() {
        val rig = Rig()
        rig.screens.chooseCategory("gym")
        val hidden = Catalog.exercises.first { it.cat != "gym" }.id
        rig.grid.open(hidden)
        assertNull(rig.player.state.value)
        assertNull(rig.grid.tick(hidden))
        rig.grid.open("not-in-the-catalog")
        assertNull(rig.grid.tick("not-in-the-catalog"))
        // On another screen there are no tiles.
        val shown = Catalog.exercises.first { it.cat == "gym" }.id
        rig.screens.show("history")
        rig.grid.open(shown)
        assertNull(rig.grid.tick(shown))
        assertNull(rig.player.state.value)
        assertTrue(rig.store.log().isEmpty(), "something was logged")
        assertEquals(0, rig.store.revision.value)
    }

    // ————— the theme —————

    @Test fun theButtonGoesRoundTheThree() {
        val rig = Rig()
        assertEquals("auto", (rig.theme.current() as JsonString).value)
        assertEquals("light", rig.theme.next())
        assertEquals("{\"theme\":\"light\"}", rig.storage.map["exercises.settings"])
        assertEquals("dark", rig.theme.next())
        assertEquals("auto", rig.theme.next())
        assertEquals("{\"theme\":\"auto\"}", rig.storage.map["exercises.settings"])
        assertEquals(0, rig.store.revision.value, "a theme is not something to sync")
    }

    @Test fun whateverElseTheSettingsHoldStays() {
        val rig = Rig()
        rig.storage.map["exercises.settings"] = "{\"first\":1,\"theme\":\"light\",\"last\":{\"a\":[1,2]}}"
        assertEquals("dark", rig.theme.next())
        assertEquals("{\"first\":1,\"theme\":\"dark\",\"last\":{\"a\":[1,2]}}", rig.storage.map["exercises.settings"])
        rig.theme.set("auto")
        assertEquals("{\"first\":1,\"theme\":\"auto\",\"last\":{\"a\":[1,2]}}", rig.storage.map["exercises.settings"])
    }

    @Test fun aThemeThisAppNeverWroteIsTakenOutByTheButton() {
        val rig = Rig()
        rig.storage.map["exercises.settings"] = "{\"theme\":\"sepia\",\"other\":true}"
        assertEquals("sepia", (rig.theme.current() as JsonString).value)
        assertNull(rig.theme.next())
        assertEquals("{\"other\":true}", rig.storage.map["exercises.settings"])
        assertEquals("auto", (rig.theme.current() as JsonString).value)
        assertEquals("light", rig.theme.next())
    }

    @Test fun aThemeIsReadAsJavaScriptReadsIt() {
        // A theme of nothing is the automatic one, and the button goes on from there.
        for (nothing in listOf("\"\"", "0", "null", "false")) {
            val rig = Rig()
            rig.storage.map["exercises.settings"] = "{\"theme\":$nothing}"
            assertEquals("auto", Js.str(rig.theme.current()), nothing)
            assertEquals("light", rig.theme.next(), nothing)
        }
        // The classic app looks the theme up by its text, so a list of one theme is that theme.
        val rig = Rig()
        rig.storage.map["exercises.settings"] = "{\"theme\":[\"dark\"]}"
        assertEquals("auto", rig.theme.next())
        assertEquals("{\"theme\":\"auto\"}", rig.storage.map["exercises.settings"])
    }

    /** The classic app does not start with settings like these. Here they count as none, and the button works. */
    @Test fun settingsThatAreNotAnObjectCountAsNone() {
        for (text in listOf("null", "5", "\"dark\"", "[\"dark\"]", "true", "not json")) {
            val rig = Rig()
            rig.storage.map["exercises.settings"] = text
            assertEquals("auto", (rig.theme.current() as JsonString).value, text)
            assertEquals("light", rig.theme.next(), text)
            assertEquals("{\"theme\":\"light\"}", rig.storage.map["exercises.settings"], text)
        }
    }

    // ————— what the app says —————

    @Test fun theTickAndTheThemeButtonSayWhatTheyDid() {
        val rig = Rig()
        val ex = Catalog.exercises.first()
        assertNull(rig.says())
        rig.grid.tick(ex.id)
        assertEquals("Logged · ${ex.name} ✓", rig.says())
        rig.grid.tick(ex.id)
        assertEquals("Removed · ${ex.name}", rig.says())
        rig.theme.next()
        assertEquals("Theme: light", rig.says())
        // The three buttons in Settings choose a theme and say nothing.
        rig.theme.set("dark")
        assertEquals("Theme: light", rig.says())
        // A tap on what is not there says nothing either.
        rig.screens.show("history")
        rig.grid.tick(ex.id)
        assertEquals("Theme: light", rig.says())
    }

    @Test fun theThemeButtonSaysWhereItWentAlsoFromAThemeItDoesNotKnow() {
        val rig = Rig()
        assertEquals("light", rig.theme.next())
        assertEquals("dark", rig.theme.next())
        assertEquals("Theme: dark", rig.says())
        assertEquals("auto", rig.theme.next())
        assertEquals("Theme: auto", rig.says())
        // A theme that only a backup file could bring: the button takes it out, and the classic
        // app's message for that is the name of nothing.
        rig.store.set("settings", JsonObject.build { put("theme", "sepia") })
        assertNull(rig.theme.next())
        assertEquals("Theme: undefined", rig.says())
        assertEquals("auto", Js.str(rig.theme.current()))
    }

    @Test fun aCountdownThatRunsOutLogsWithoutAWord() {
        val rig = Rig()
        val ex = Catalog.exercises.first()
        rig.store.setPref(ex.id, JsonObject.build { put("mode", "time"); put("time", 5); put("sets", 2) })
        rig.player.open(listOf(ex.id), 0)
        assertEquals(true, rig.player.state.value?.timer?.running)
        rig.clock.advance(5_000)
        rig.player.tick()
        assertEquals(2, rig.store.log().size, "the countdown logged its sets")
        assertNull(rig.says())
        // Done on the same exercise says it, with its sets.
        rig.player.open(listOf(ex.id), 0)
        rig.player.done()
        assertEquals("Logged · ${ex.name} · 2 sets", rig.says())
    }

    @Test fun aMessageStaysUntilItsTimeIsUpOrTheNextIsSaid() {
        val toast = Toast()
        assertNull(toast.state.value)
        toast.say("one")
        val one = toast.state.value!!
        assertEquals("one", one.text)
        assertNull(one.undo)
        assertEquals(1800, one.staysMs)
        // The same words again are a message of their own, with a time of its own.
        toast.say("one")
        val again = toast.state.value!!
        assertTrue(again !== one, "the same words said twice are one message")
        // The first one's time runs out: the one that took its place stays.
        toast.over(one)
        assertTrue(toast.state.value === again)
        toast.over(again)
        assertNull(toast.state.value)
        toast.over(again)
        assertNull(toast.state.value)
        // Nothing to take back: a tap where an Undo would be does nothing.
        toast.say("two")
        toast.undo()
        assertEquals("two", toast.state.value?.text)
    }

    @Test fun anUndoTakesBackOnceAndTheMessageGoes() {
        val toast = Toast()
        var undone = 0
        toast.say("Deleted · Today") { undone++ }
        assertEquals(5000, toast.state.value!!.staysMs)
        toast.undo()
        assertEquals(1, undone)
        assertNull(toast.state.value)
        toast.undo()
        assertEquals(1, undone, "an Undo that is gone took something back")
        // A message that is said over one with an Undo takes the Undo away with it.
        toast.say("Deleted · Today") { undone++ }
        toast.say("Theme: dark")
        toast.undo()
        assertEquals(1, undone)
        assertEquals("Theme: dark", toast.state.value?.text)
        // What an Undo says itself stays up.
        toast.say("Deleted · Today") { toast.say("Back again") }
        toast.undo()
        assertEquals("Back again", toast.state.value?.text)
    }

    @Test fun thePlayerSaysWhatWasLoggedAndHowAWeightIsTyped() {
        val rig = Rig()
        val gym = some("with a weight") { it.weight != null }
        val one = some("without a weight") { it.weight == null }
        // Whatever the programme prescribes this month: three sets of the first, kept as text, and one of the second.
        rig.store.setPref(gym.id, JsonObject.build { put("mode", "reps"); put("sets", "3.0") })
        rig.store.setPref(one.id, JsonObject.build { put("mode", "reps"); put("sets", 1) })
        rig.player.open(listOf(gym.id, one.id), 0)
        // The weight can only be typed while the steppers show.
        rig.player.weightHint()
        assertNull(rig.says())
        rig.player.toggleEditing()
        rig.player.weightHint()
        assertEquals("Long-press to type a weight", rig.says())
        rig.player.askForWeight()
        assertTrue(rig.player.keypad.answer("72,26"))
        assertEquals("Weight · 72.5 kg", rig.says())
        rig.player.askForWeight()
        assertTrue(!rig.player.keypad.answer("heavy"))
        assertEquals("Weight · 72.5 kg", rig.says())
        rig.player.toggleEditing()
        rig.player.done()
        // What is stored is said as it is stored.
        assertEquals("Logged · ${gym.name} · 3.0 sets", rig.says())
        // An exercise without a weight has no weight to type, also while its steppers show.
        rig.player.toggleEditing()
        rig.player.weightHint()
        assertEquals("Logged · ${gym.name} · 3.0 sets", rig.says())
        rig.player.done()
        assertEquals("Logged · ${one.name}", rig.says())
        rig.player.close()
    }

    // ————— a time —————

    @Test fun aTimeIsMinutesAndTwoDigitsOfSeconds() {
        assertEquals("0:00", Format.time(0.0))
        assertEquals("0:07", Format.time(7.0))
        assertEquals("1:00", Format.time(59.5))
        assertEquals("0:59", Format.time(59.4))
        assertEquals("1:30", Format.time(JsonString("90")))
        assertEquals("10:01", Format.time(JsonNumber(601.0)))
        assertEquals("120:00", Format.time(7200.0))
        assertEquals("0:00", Format.time(-12.0))
    }
}
