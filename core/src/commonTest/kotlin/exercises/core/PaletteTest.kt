package exercises.core

import exercises.core.json.Json
import exercises.core.json.JsonArray
import exercises.core.json.JsonObject
import exercises.core.json.JsonValue
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertSame
import kotlin.test.assertTrue

/**
 * The palette: whatever the app has, found by typing. The classic app has
 * none, so it is all said here. Where its lines lead is held to the taps
 * that lead there.
 */
class PaletteTest {
    private val rig = AppRig()
    private val app by lazy { rig.live().also { it.viewer.window(390.0, 844.0) } }
    private val palette get() = app.palette
    private val now: PaletteState get() = palette.state.value!!

    private val command = KeyPress("k", alone = false, command = true)

    /** Opens it, and types. */
    private fun type(text: String): List<PaletteItem> {
        if (palette.state.value == null) assertTrue(app.keyboard("/"), "it did not open")
        for (c in text) assertTrue(app.keyboard(c.toString()), "the letter $c")
        return now.items
    }

    /** What is found, by name, and the palette is closed again. */
    private fun find(text: String): List<String> = type(text).map { it.name }.also { palette.close() }

    private fun trained(series: String, daysAgo: Int): List<JsonValue> {
        val at = rig.clock.nowMs() - daysAgo * Calendar.DAY_MS
        return Catalog.exercises.filter { it.cat == "gym" && it.group == series }.mapIndexed { i, ex ->
            JsonObject.build { put("t", at + i * 60_000L); put("d", rig.clock.localDay(at)); put("ex", ex.id); put("mode", "reps"); put("v", 30) }
        }
    }

    // ————— what is in it —————

    @Test fun withNothingTypedItHoldsAllThereIs() {
        rig.classicHas("log", Json.stringify(JsonArray(trained("a", 1))))
        assertNull(palette.state.value)
        assertTrue(app.keyboard("/"))
        assertEquals("", now.typed)
        assertEquals(0, now.chosen)
        val lines = now.items.map { it.name to it.about }
        assertEquals(
            listOf(
                "Today" to "Série B",
                "All exercises" to "Screen", "Routine" to "Screen", "History" to "Screen", "Settings" to "Screen",
                "Gym" to "Screen",
                "Série A" to "Gym · chest & triceps", "Série B" to "Gym · legs & core", "Série C" to "Gym · back & biceps", "Série D" to "Gym · legs & glutes",
                "Série E" to "Gym · chest & triceps", "Série F" to "Gym · legs & abs", "Série G" to "Gym · back & biceps", "Série H" to "Gym · legs & lower back",
                "Stretching" to "Screen",
                "Warm-up" to "Stretching", "Feet & Ankles" to "Stretching", "Psoas & Hip Flexors" to "Stretching", "Hamstrings" to "Stretching",
                "Front Split" to "Stretching", "Pancake & Middle Split" to "Stretching", "Back & Spine" to "Stretching", "Glutes" to "Stretching",
                "Calisthenics" to "Screen",
                "Corpo · Série 1" to "Feet & Ankles", "Corpo · Série 2" to "Psoas & Hamstrings", "Corpo · Série 3" to "Front Split", "Corpo · Série 4" to "Pancake & Glutes",
            ),
            lines.take(lines.size - Catalog.exercises.size),
        )
        // And every exercise, in the catalog's order, with its figure.
        val exercises = now.items.takeLast(Catalog.exercises.size)
        assertEquals(Catalog.exercises, exercises.map { it.exercise })
        assertEquals(Catalog.exercises.map { it.name }, exercises.map { it.name })
        assertTrue(now.items.dropLast(Catalog.exercises.size).all { it.exercise == null })
        fun about(id: String) = exercises.single { it.exercise!!.id == id }.about
        assertEquals("Gym · Série E", about("smith-bench-press"))
        assertEquals("Stretching · Front Split", about("pigeon"))
        assertEquals("Calisthenics", about("push-up"))
        // No two lines read the same.
        assertEquals(lines.size, lines.toSet().size)
    }

    @Test fun whatIsToBeTrainedTodayIsWorkedOutAsItComesOn() {
        rig.classicHas("log", Json.stringify(JsonArray(trained("a", 1))))
        assertEquals("Série B", type("").first().about)
        palette.close()
        rig.clock.advance(Calendar.DAY_MS)
        app.store.logSets(AppRig.set("lat-machine"))
        assertEquals("Today" to "Série G", type("").first().let { it.name to it.about })
        palette.close()
        // Someone who trains with the routine and never with the gym programme has no such line.
        val other = AppRig()
        val holds = Catalog.routine.seriesById("feet")!!.slots.map { slot ->
            JsonObject.build { put("t", other.clock.nowMs() - 60_000L); put("d", other.clock.localDay(other.clock.nowMs())); put("ex", slot.ex); put("mode", "time"); put("v", 60); put("routine", true) }
        }
        other.classicHas("log", Json.stringify(JsonArray(holds)))
        val theirs = other.live()
        assertNull(theirs.today.plan())
        assertTrue(theirs.palette.open())
        assertEquals("All exercises", theirs.palette.state.value!!.items.first().name)
    }

    // ————— finding —————

    @Test fun itFindsAThingByTheBeginningOfItsNameFirst() {
        assertEquals("Pec Deck Fly", find("pec").first())
        assertEquals("Leg Press 45°", find("leg press 4").first())
        assertEquals("90/90 Hold", find("90/90").first())
        assertEquals(listOf("Hip Raise on Step", "Hip Thrust"), find("hip").filter { it in listOf("Hip Thrust", "Hip Raise on Step") }, "in the catalog's order")
        // The beginning of the name, the beginning of a word of it, the beginning of a word that is known of it, and anywhere within.
        val found = find("press")
        val rank = { name: String -> found.indexOf(name).also { assertTrue(it >= 0, name) } }
        assertTrue(rank("Chest Press Machine") < rank("Calf Press on Leg Press"))
        assertEquals("Série E", find("série e").first())
        assertEquals("Hamstrings", find("ham").first(), "the block before the série that has it for its second half")
        assertTrue(find("ham").indexOf("Corpo · Série 2") > 0)
        val calves = find("calf")
        assertEquals(listOf("Calf Press on Leg Press", "Calf Raise"), calves.take(2))
        assertTrue(calves.indexOf("Wall Calf Stretch") > 1 && calves.indexOf("Single-leg Calf Raise") > 1)
        assertEquals(listOf("Scapular Pull"), find("capu"), "from the middle of a word, when nothing begins like that")

        // The catalog has each of these pairs the other way round.
        fun first(typed: String, one: String, other: String) {
            val found = find(typed)
            assertTrue(found.indexOf(one) in 0 until found.indexOf(other), "\"$typed\" finds $one before $other: $found")
        }
        first("split", "Split PNF Press", "Front Split")                 // the beginning of the name, and a word of it
        first("split", "Bulgarian Split Squat", "Corpo · Série 3")       // a word of the name, and one of what is known of it
        first("cal", "Push-up", "Underhand Lat Pulldown")                // calisthenics, and vertical
        assertEquals("Push-up", find(" push").first(), "a space in front is of no matter")
    }

    @Test fun itFindsAnExerciseByItsNameInPortuguese() {
        assertEquals("Pec Deck Fly", find("peitoral").first())
        assertEquals("Flat Bench Press", find("supino reto").first())
        assertEquals(listOf("Incline Bench Press"), find("supino inclinado"))
        assertEquals(setOf("Calf Press on Leg Press", "Calf Raise", "Single-leg Calf Raise"), find("panturrilha").toSet())
        assertEquals(listOf("Hip Thrust"), find("elevação pélvica"))
        assertEquals(listOf("Hip Thrust"), find("elevacao pelvica"))
        assertEquals(listOf("Front Split · Espacate"), find("espacate"))
    }

    @Test fun accentsCapitalsAndSignsAreOfNoMatter() {
        val plain = find("triceps frances")
        assertEquals(setOf("Cable French Press", "Single-arm French Press"), plain.toSet())
        for (typed in listOf("tríceps francês", "TRICEPS FRANCES", "Tríceps  Francês", " triceps, frances")) assertEquals(plain, find(typed), typed)
        assertEquals("Relevé Holds", find("releve").first())
        assertEquals("Cat–Cow", find("cat cow").first())
        assertEquals("Push-up", find("push up").first())
        assertEquals(find("push-up").toSet(), find("push up").toSet())
        assertEquals(find("serie 2"), find("Série 2"))
    }

    @Test fun theWordsMayComeInAnyOrderAndEachNarrowsWhatIsFound() {
        assertEquals("Leg Press 90°", find("90 leg press").first())
        assertEquals(find("single calf").toSet(), find("calf single").toSet())
        val one = find("gym single")
        assertTrue(one.isNotEmpty() && one.size < find("single").size)
        assertTrue(one.all { name -> Catalog.exercises.filter { it.name == name }.all { it.cat == "gym" } })
        // Everything of a série, by the série's name. The série itself stands first.
        val e = find("serie e")
        assertEquals("Série E", e.first())
        assertTrue(e.containsAll(Catalog.exercises.filter { it.cat == "gym" && it.group == "e" }.map { it.name }))
    }

    @Test fun withoutALetterEverythingShows() {
        val all = type("").map { it.name }
        assertEquals(all, type(" ").map { it.name })
        assertEquals(all, type("/ -").map { it.name })
        assertEquals(" / -", now.typed)
    }

    @Test fun whatIsNotThereIsNotFound() {
        assertEquals(emptyList(), type("deadlift").map { it.name })
        assertEquals(0, now.chosen)
        // Enter has nothing to go to, and the palette stays for another try.
        for (key in listOf("Enter", "ArrowDown", "ArrowUp")) assertTrue(app.keyboard(key), key)
        assertEquals("deadlift" to emptyList(), now.typed to now.items)
        repeat(4) { app.keyboard("Backspace") }
        assertEquals("dead", now.typed)
        assertEquals("Dead Hang", now.items.first().name)
    }

    // ————— typing and choosing —————

    @Test fun lettersGoInOneByOneAndComeOutAgain() {
        type("Lé")
        assertEquals("Lé", now.typed, "it stands as it was typed")
        assertTrue(app.keyboard("Delete"))
        assertEquals("L", now.typed)
        assertTrue(app.keyboard("Backspace") && app.keyboard("Backspace"))
        assertEquals("", now.typed)
        assertNotNull(palette.state.value, "there is nothing left to erase, and it stays open")
        // No name is longer than what can be typed.
        type("x".repeat(60))
        assertEquals(40, now.typed.length)
        assertTrue(Catalog.exercises.all { it.name.length <= 40 && it.pt.orEmpty().length <= 40 })
        // A key with a name is no letter. One that something is held with is a shortcut of the browser's.
        for (key in listOf("Tab", "Shift", "F5", "Home", "ArrowLeft", "ArrowRight", "Dead", "")) assertFalse(app.keyboard(key), key)
        for (key in listOf("a", "Backspace", "Enter", "ArrowDown")) assertFalse(app.keyboard(key, alone = false), key)
        assertEquals(40, now.typed.length)
    }

    @Test fun theKeyThatOpensItAndEveryOtherLetterStandThereOnce() {
        assertTrue(app.keyboard(KeyPress("/")))
        for (n in 1..3) assertTrue(app.keyboard(KeyPress("/", held = true)))
        assertEquals("", now.typed)
        assertTrue(app.keyboard("l") && app.keyboard(KeyPress("l", held = true)))
        assertEquals("l", now.typed)
        assertTrue(app.keyboard("l"))
        assertEquals("ll", now.typed)
        assertTrue(app.keyboard("Backspace") && app.keyboard(KeyPress("Backspace", held = true)))
        assertEquals("", now.typed, "what erases goes on")

        // The command key with K closes it as it opens it, and holding the two does not make it flicker.
        for (n in 1..3) assertTrue(app.keyboard(command.copy(held = true)))
        assertNotNull(palette.state.value)
        assertTrue(app.keyboard(command))
        assertNull(palette.state.value)
        assertTrue(app.keyboard(command.copy(key = "K")), "with Caps Lock")
        assertNotNull(palette.state.value)
    }

    @Test fun aFieldThatAScreenHasForItHandsOverItsWholeText() {
        palette.look("pec")
        assertNull(palette.state.value, "a palette that is closed looks for nothing")
        val byKeys = type("supino").map { it.name }
        palette.close()
        type("")
        palette.look("supino")
        assertEquals("supino" to byKeys, now.typed to now.items.map { it.name })
        // The keys that choose are the palette's still.
        assertTrue(byKeys.size > 1)
        app.keyboard("ArrowDown")
        palette.look("supino")
        assertEquals(1, now.chosen, "a field that says the same again changes nothing")
        palette.look("supin")
        assertEquals(0, now.chosen)
        palette.look("")
        assertEquals("" to "Today", now.typed to now.items.first().name)
        palette.look("x".repeat(60))
        assertEquals(40, now.typed.length)
        palette.look("chin")
        assertTrue(app.keyboard("Enter"))
        assertEquals("chin-up", app.player.state.value!!.exercise.id)
    }

    @Test fun theArrowsChooseALineAndStopAtTheEnds() {
        type("press")
        val lines = now.items
        assertTrue(lines.size > 5)
        assertTrue(app.keyboard("ArrowUp"))
        assertEquals(0, now.chosen)
        assertTrue(app.keyboard("ArrowDown") && app.keyboard("ArrowDown") && app.keyboard("ArrowUp"))
        assertEquals(1, now.chosen)
        assertEquals(lines.map { it.name }, now.items.map { it.name })
        // Held, they go on.
        repeat(100) { app.keyboard(KeyPress("ArrowDown", held = true)) }
        assertEquals(lines.size - 1, now.chosen)
        // Other lines are others to choose from.
        app.keyboard(" ")
        assertEquals(0, now.chosen)
        app.keyboard("ArrowDown")
        app.keyboard("Backspace")
        assertEquals(0, now.chosen)
    }

    // ————— going there —————

    /** Chooses the line of this name, as a tap on it does. It leads to the screen whose sign it has. */
    private fun go(name: String, about: String? = null) {
        assertTrue(app.palette.open(), "it does not come on for \"$name\"")
        val at = now.items.indexOfFirst { it.name == name && (about == null || it.about == about) }.also { assertTrue(it >= 0, name) }
        val line = now.items[at]
        palette.choose(at)
        assertNull(palette.state.value, "it goes")
        val shows = if (app.history.page.value is SettingsPage) Places.SETTINGS else app.screens.state.value.tab
        assertEquals(line.screen, if (line.exercise == null) shows else Screens.EXERCISES, name)
    }

    @Test fun everyLineLeadsWhereItSays() {
        val s = Screens
        go("Routine")
        assertEquals("routine", app.screens.state.value.view)
        go("History")
        assertEquals("history", app.screens.state.value.view)
        go("Settings")
        assertTrue(app.history.page.value is SettingsPage)
        // From Settings to the days: the tab leads to Settings again while they are open, in the classic app as well.
        go("All exercises")
        assertEquals("ex:all:all", app.screens.state.value.view)
        for ((category, name) in Catalog.categories) {
            app.screens.show(s.HISTORY)
            go(name, "Screen")
            assertEquals("ex:$category:all", app.screens.state.value.view)
            for ((group, label) in Catalog.groupsOf(category).orEmpty()) {
                app.screens.show(s.ROUTINE)
                go(label)
                assertEquals("ex:$category:$group", app.screens.state.value.view)
                // The way to all of it leads to all of it, whatever was left there.
                go(name, "Screen")
                assertEquals("ex:$category:all", app.screens.state.value.view)
            }
            go("All exercises")
            assertEquals("ex:all:all", app.screens.state.value.view)
        }
        go("Today")
        assertEquals("ex:today:all", app.screens.state.value.view)
        for (series in Catalog.routine.series) {
            go("Corpo · ${series.name.substringBefore(" · ")}")
            assertEquals("routine", app.screens.state.value.view)
            assertEquals(series, app.routine.state.value!!.series)
            assertTrue(app.routine.state.value!!.running)
            app.routine.exit()
        }
        app.screens.show(s.HISTORY)
        for (ex in Catalog.exercises) {
            go(ex.name, now(ex))
            assertEquals(listOf(ex.id), app.player.state.value!!.list, ex.name)
            assertEquals(ex, app.player.state.value!!.exercise)
            assertEquals("history", app.screens.state.value.view, "the screen under it stays")
            app.player.close()
        }
        assertEquals(emptyList(), app.store.log())
    }

    private fun now(ex: Exercise): String = listOfNotNull(Catalog.categories[ex.cat], Catalog.groupsOf(ex.cat)?.get(ex.group)).joinToString(" · ")

    @Test fun aSerieOfTheRoutineGoesOnWhereItWasLeft() {
        app.screens.show(Screens.ROUTINE)
        app.routine.start("psoas")
        app.routine.skip(); app.routine.skip(); app.routine.skip()
        val left = app.routine.state.value!!
        app.routine.exit()
        go("Corpo · Série 2")
        assertEquals(left.slotIndex to left.phase, app.routine.state.value!!.let { it.slotIndex to it.phase })
    }

    @Test fun enterGoesToTheLineThatIsChosen() {
        type("calf")
        val second = now.items[1]
        assertTrue(app.keyboard("ArrowDown") && app.keyboard("Enter"))
        assertNull(palette.state.value)
        assertEquals(second.exercise!!.id, app.player.state.value!!.exercise.id)
        // The Enter that chose it is still down, and is not Done.
        assertTrue(app.keyboard(KeyPress("Enter", held = true)))
        assertEquals(emptyList(), app.store.log())
        app.player.close()
        // An Enter that has been down since before chooses nothing.
        type("calf")
        assertTrue(app.keyboard(KeyPress("Enter", held = true)))
        assertNotNull(palette.state.value)
        // Nor does a tap beside the lines.
        palette.choose(now.items.size); palette.choose(-1)
        assertNotNull(palette.state.value)
        palette.close()
        palette.choose(0)
        assertNull(app.player.state.value, "a palette that has gone leads nowhere")
    }

    // ————— when it comes on, and what it is to the rest —————

    @Test fun itComesOnOverTheScreensAndOverNothingElse() {
        val ways = listOf(KeyPress("/"), command)
        for (tab in Screens.TABS) for (way in ways) {
            app.screens.show(tab)
            assertTrue(app.keyboard(way), "$way on $tab")
            assertNotNull(palette.state.value)
            assertTrue(app.keyboard("Escape"))
            assertNull(palette.state.value)
            assertEquals(tab, app.screens.state.value.tab)
            assertFalse(app.keyboard("Escape"), "that was all there was to close")
        }
        fun refused(where: String) {
            for (way in ways) assertFalse(app.keyboard(way), "$way over $where")
            assertFalse(palette.open(), where)
            assertNull(palette.state.value, where)
        }
        app.screens.show(Screens.EXERCISES)
        app.grid.open("pec-deck")
        refused("the player")
        app.player.zoom()
        refused("the figure")
        app.viewer.close()
        app.player.done(); app.player.close()
        app.screens.show(Screens.HISTORY)
        app.history.toggleDay(app.store.today())
        app.history.openSheet(app.store.today(), "pec-deck")
        refused("the sheet")
        app.history.closeSheet()
        app.history.openSettings()
        app.settings.reset()
        refused("a question")
        app.settings.questions.no()
        app.screens.show(Screens.ROUTINE)
        app.routine.start("feet")
        refused("the routine")
        app.routine.exit()
        assertTrue(palette.open())
        val open = palette.state.value
        assertFalse(palette.open(), "it is open")
        assertSame(open, palette.state.value)
    }

    @Test fun nothingUnderItHearsAKeyAndNoBuildStartsOverIt() {
        assertTrue(app.quiet())
        type("")
        assertFalse(app.quiet())
        val before = app.screens.state.value
        for (key in listOf("5", " ", "ArrowLeft", "ArrowRight", ".")) app.keyboard(key)
        assertEquals("5 .", now.typed)
        assertSame(before, app.screens.state.value)
        palette.close()
        assertTrue(app.quiet())
        assertFalse(palette.close(), "it is closed")
        // A key for a palette that is closed is none.
        palette.type('a'); palette.erase(); palette.move(1); palette.choose()
        assertNull(palette.state.value)
    }

    @Test fun backClosesItAndWhatItLeadsToTakesItsPlace() {
        val trail = rig.history
        fun asked(): List<String> = trail.log.toList().also { trail.log.clear() }
        asked()
        val from = trail.at
        app.keyboard("/")
        assertEquals(listOf("push 1"), asked())
        trail.back()
        assertNull(palette.state.value)
        assertEquals(from, trail.at)
        assertEquals(emptyList(), asked())

        // An exercise lies where the palette lay: one entry, and the browser is asked nothing.
        go("Pec Deck Fly")
        assertEquals(listOf("push 1"), asked())
        trail.back()
        assertNull(app.player.state.value)
        assertFalse(trail.left)
        // To a screen the way is walked back.
        go("History")
        assertEquals(listOf("push 1", "go -1"), asked())
        trail.land()
        assertEquals(from, trail.at)
        assertEquals("history", app.screens.state.value.view)
        // And so it is after Escape.
        app.keyboard("/"); app.keyboard("Escape")
        assertEquals(listOf("push 1", "go -1"), asked())
        trail.land()
        assertEquals(from, trail.at)
    }
}
