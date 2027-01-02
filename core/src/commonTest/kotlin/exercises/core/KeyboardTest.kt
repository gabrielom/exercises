package exercises.core

import exercises.core.fakes.FakeGitHub
import exercises.core.json.Js
import exercises.core.json.JsonObject
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertSame
import kotlin.test.assertTrue

/**
 * The keys of a keyboard, for someone who trains with the app open on a
 * computer. The classic app knows Escape and no other, so what the rest do is
 * said here. Most of it is held to the taps that do the same: two devices
 * with the same data, a key on one and the tap on the other, and afterwards
 * both hold the same.
 *
 * The keys of the keypad are in [KeypadTest], those of the palette in
 * [PaletteTest].
 */
class KeyboardTest {
    private companion object {
        val gym = Catalog.byId("pec-deck")!!            // 40 kg, 3 sets of 30 reps
        val timed = Catalog.byId("thoracic-rotation")!! // a minute on each side, no weight

        const val SPACE = " "
        const val LEFT = "ArrowLeft"
        const val RIGHT = "ArrowRight"

        fun held(key: String) = KeyPress(key, held = true)

        /** Every key that does something somewhere, and some that do nothing anywhere. */
        val KEYS = listOf(SPACE, "Enter", LEFT, RIGHT, "ArrowUp", "ArrowDown", "Backspace", "Delete", "0", "5", ".", ",", "k", "x", "Shift", "Tab", "F5", "Home", "")
    }

    /** One device, with an app on it that was started on a clock of its own. */
    private class Bench {
        val rig = AppRig()
        val app = rig.live().also { it.viewer.window(390.0, 844.0) }

        /** The player on some exercises, as a tap on the first of them leaves it. */
        fun on(vararg ids: String) = apply { app.player.open(ids.toList(), 0) }

        val page: ExercisePage get() = app.player.state.value!!.page as ExercisePage
        val shows: String? get() = app.player.state.value?.let { if (it.finished) "the end" else it.exercise.id }

        /** What was logged, and what else the device keeps of it. */
        fun stored(): Map<String, String> = rig.theirs() - "exercises.device"
        val logged: Int get() = app.store.log().size

        /** Everything that can be seen of the app. */
        fun seen(): List<Any?> = listOf(
            app.player.state.value?.let { listOf(it.list, it.index, it.editing, Js.str(it.reps), it.timer?.running, it.timer?.remaining, it.finished, it.page) },
            app.keypad.state.value, app.viewer.state.value, app.palette.state.value,
            app.routine.state.value?.let { listOf(it.running, it.slotIndex, it.phase, it.remaining) },
            app.screens.state.value.view, app.toast.state.value?.text, stored(),
        )
    }

    /** The key does what the tap does: on two devices that were brought to the same point, the same is seen and stored afterwards. */
    private fun same(why: String, key: KeyPress, tap: (App) -> Unit, before: (Bench) -> Unit) {
        val (one, other) = List(2) { Bench().also(before) }
        assertEquals(other.seen(), one.seen(), "$why: before")
        val untouched = one.seen()
        assertTrue(one.app.keyboard(key), "$why: the key is the app's")
        tap(other.app)
        assertEquals(other.seen(), one.seen(), why)
        assertFalse(untouched == one.seen(), "$why: nothing has happened")
        assertEquals(other.rig.playerFx.take(), one.rig.playerFx.take(), "$why: what sounds and what is felt")
        assertEquals(other.rig.routineFx.take(), one.rig.routineFx.take(), why)
    }

    // ————— the player —————

    @Test fun spaceAndEnterAreDoneForAnExerciseInReps() {
        for (key in listOf(SPACE, "Enter")) {
            same("\"$key\" on an exercise in reps", KeyPress(key), { it.player.done() }) { it.on(gym.id, timed.id) }
            same("\"$key\" with the steppers showing", KeyPress(key), { it.player.done() }) { it.on(gym.id, timed.id).app.player.toggleEditing() }
            same("\"$key\" on the last of a list", KeyPress(key), { it.player.done() }) { it.on(gym.id) }
        }
        // Said once in full.
        val bench = Bench().on(gym.id, timed.id)
        assertTrue(bench.app.keyboard(SPACE))
        assertEquals(listOf("30", "30", "30"), bench.app.store.log().map { Js.str(Js.prop(it, "v")) })
        assertEquals("Logged · Pec Deck Fly · 3 sets", bench.app.toast.state.value?.text)
        assertEquals(timed.id, bench.shows)
    }

    @Test fun spacePausesACountdownAndLetsItRunAndEnterIsTheLargeButton() {
        fun halfway(bench: Bench) {
            bench.on(timed.id, gym.id)
            bench.rig.clock.advance(20_500)
            bench.app.tick()
        }
        same("Space over a countdown", KeyPress(SPACE), { it.player.pauseOrResume() }, ::halfway)
        same("Space over one that is paused", KeyPress(SPACE), { it.player.pauseOrResume() }) { halfway(it); it.app.player.pauseOrResume(); it.rig.clock.advance(9_000) }
        same("Enter over a countdown", KeyPress("Enter"), { it.player.done() }, ::halfway)
        same("Enter over one that is paused", KeyPress("Enter"), { it.player.done() }) { halfway(it); it.app.player.pauseOrResume() }

        val bench = Bench().also(::halfway)
        assertTrue(bench.app.keyboard(SPACE))
        assertEquals(false, bench.app.player.state.value!!.timer!!.running)
        assertEquals(0, bench.logged, "a pause logs nothing")
        assertTrue(bench.app.keyboard(SPACE))
        assertEquals(true, bench.app.player.state.value!!.timer!!.running)

        // While the length of the timer is being set there is no countdown. Space is the app's key all the same, and does nothing.
        bench.app.player.toggleEditing()
        assertIs<TimerLength>(bench.page.counter)
        val before = bench.seen()
        assertTrue(bench.app.keyboard(SPACE))
        assertEquals(before, bench.seen())
    }

    @Test fun theArrowsGoToTheNextExerciseAndToTheOneBeforeAndLogNothing() {
        val bench = Bench().on(gym.id, timed.id, "push-up")
        assertTrue(bench.app.keyboard(RIGHT))
        assertEquals(timed.id, bench.shows)
        assertTrue(bench.page.slide, "it comes in from the side, as after Done")
        assertEquals("2 / 3", bench.page.count)
        assertTrue(bench.app.running(), "its countdown begins")
        assertTrue(bench.app.keyboard(RIGHT))
        assertEquals("push-up", bench.shows)
        assertFalse(bench.app.running())
        // From the last there is nowhere to go. The page after it is for a list that was gone through.
        val last = bench.app.player.state.value
        assertTrue(bench.app.keyboard(RIGHT))
        assertSame(last, bench.app.player.state.value)
        assertEquals(0, bench.logged)

        same("back", KeyPress(LEFT), { it.player.previous() }) { it.on(gym.id, timed.id).app.player.done() }
        assertTrue(bench.app.keyboard(LEFT) && bench.app.keyboard(LEFT))
        assertEquals(gym.id, bench.shows)
        val first = bench.app.player.state.value
        assertTrue(bench.app.keyboard(LEFT))
        assertSame(first, bench.app.player.state.value, "before the first there is none")
        assertEquals(0, bench.logged)

        // The steppers are put away, as after Done and the arrow on the page.
        bench.app.player.toggleEditing()
        bench.app.keyboard(RIGHT)
        assertEquals(false, bench.app.player.state.value!!.editing)
    }

    @Test fun onThePageAfterTheLastSpaceAndEnterLeadBack() {
        for (key in listOf(SPACE, "Enter")) {
            same("\"$key\" at the end", KeyPress(key), { it.player.close() }) { it.on(gym.id).app.player.done() }
            val bench = Bench().on(gym.id)
            bench.app.player.done()
            assertEquals("the end", bench.shows)
            assertTrue(bench.app.keyboard(key))
            assertNull(bench.app.player.state.value)
        }
        // The arrows and the digits have nothing to go to there.
        val bench = Bench().on(gym.id)
        bench.app.player.done()
        val end = bench.seen()
        for (key in listOf(LEFT, RIGHT, "5")) bench.app.keyboard(key)
        assertEquals(end, bench.seen())
    }

    @Test fun aDigitBeginsTheCountOfReps() {
        val bench = Bench().on(gym.id, timed.id)
        assertTrue(bench.app.keyboard("1"))
        assertEquals(KeypadState("Reps for Pec Deck Fly", "1", whole = false, Asked.REPS), bench.app.keypad.state.value)
        assertTrue(bench.app.keyboard("2"))
        assertEquals("12", bench.app.keypad.state.value!!.text)
        assertTrue(bench.app.keyboard("Enter"))
        assertNull(bench.app.keypad.state.value)
        assertEquals("12", bench.page.counter.text)
        assertEquals("12", Js.str(Js.prop(bench.app.store.pref(gym.id), "reps")), "kept as the buttons beside the count keep it")
        assertEquals(0, bench.logged, "typed is not done")
        // The next Enter is.
        assertTrue(bench.app.keyboard("Enter"))
        assertEquals(listOf("12", "12", "12"), bench.app.store.log().map { Js.str(Js.prop(it, "v")) })

        // A countdown has no reps, and a digit is nobody's there.
        assertEquals(timed.id, bench.shows)
        val before = bench.seen()
        assertFalse(bench.app.keyboard("7"))
        assertEquals(before, bench.seen())
        bench.app.player.toggleEditing()
        assertFalse(bench.app.keyboard("7"), "nor has the length of a timer")
        assertNull(bench.app.keypad.state.value)
    }

    @Test fun whatWasTypedIsTheSameAsWhatWasTappedTo() {
        val (typed, tapped) = List(2) { Bench().on(gym.id).also { it.app.player.toggleEditing() } }
        for (key in listOf("2", "7", "Enter")) assertTrue(typed.app.keyboard(key))
        repeat(3) { tapped.app.player.fewerReps() }
        assertEquals(tapped.page, typed.page)
        // The classic app writes a preference with the moment it was made, and three taps made it three times.
        assertEquals(tapped.stored(), typed.stored())
        assertEquals(Js.str(tapped.app.player.state.value!!.reps), Js.str(typed.app.player.state.value!!.reps))
        typed.app.player.moreReps()
        assertEquals("28", typed.page.counter.text, "the buttons go on from there")
    }

    // ————— the routine —————

    @Test fun whileASerieIsLiveSpaceAndTheArrowsAreItsButtons() {
        fun live(bench: Bench) {
            bench.app.screens.show(Screens.ROUTINE)
            bench.app.routine.start("feet")
            // Out of the time to get ready and into the first hold.
            bench.rig.clock.advance(30_000)
            bench.app.tick()
            bench.rig.clock.advance(4_000)
            bench.app.tick()
        }
        same("Space", KeyPress(SPACE), { it.routine.playPause() }, ::live)
        same("Space on a pause", KeyPress(SPACE), { it.routine.playPause() }) { live(it); it.app.routine.playPause() }
        same("the arrow on", KeyPress(RIGHT), { it.routine.skip() }, ::live)
        same("the arrow back", KeyPress(LEFT), { it.routine.back() }) { live(it); it.app.routine.skip() }

        val bench = Bench().also(::live)
        val before = bench.seen()
        for (key in KEYS - SPACE - LEFT - RIGHT) assertFalse(bench.app.keyboard(key), "the key \"$key\"")
        assertFalse(bench.app.keyboard("/"), "nothing is looked for while a série is live")
        assertFalse(bench.app.keyboard("Escape"), "and Escape does not end it, as in the classic app")
        assertEquals(before, bench.seen())
        // Once it has ended the keys are nobody's.
        bench.app.routine.exit()
        for (key in listOf(SPACE, LEFT, RIGHT)) assertFalse(bench.app.keyboard(key), "the key \"$key\"")
        assertNull(bench.app.routine.state.value)
    }

    @Test fun overARoutineThatRunsTheKeysAreThePlayers() {
        val bench = Bench()
        bench.app.routine.start("feet")
        val runs = bench.app.routine.state.value
        bench.on(gym.id, timed.id)
        assertTrue(bench.app.keyboard(SPACE))
        assertEquals(3, bench.logged)
        assertSame(runs, bench.app.routine.state.value)
    }

    // ————— a key that is held —————

    @Test fun aKeyThatIsHeldDoesItsWorkOnce() {
        val bench = Bench().on(gym.id, "push-up", "chin-up", "pull-up")
        // Enter goes down on the first exercise and stays down over the second. It is the app's key all along.
        assertTrue(bench.app.keyboard("Enter"))
        assertEquals("push-up", bench.shows)
        val second = bench.seen()
        for (key in listOf("Enter", SPACE, LEFT, RIGHT)) repeat(3) { assertTrue(bench.app.keyboard(held(key)), "the key \"$key\"") }
        assertEquals(second, bench.seen())

        // The digit that opens the keypad stands in it once, and the Enter that is its OK is not Done as well.
        assertTrue(bench.app.keyboard("5"))
        repeat(3) { assertTrue(bench.app.keyboard(held("5"))) }
        assertEquals("5", bench.app.keypad.state.value!!.text)
        assertTrue(bench.app.keyboard("5"), "pressed again it stands there twice")
        assertEquals("55", bench.app.keypad.state.value!!.text)
        // What erases goes on for as long as it is held.
        assertTrue(bench.app.keyboard("Backspace") && bench.app.keyboard(held("Backspace")))
        assertEquals("", bench.app.keypad.state.value!!.text)
        assertTrue(bench.app.keyboard("8"))
        // An Enter that has been down since before the keypad is no OK, and a key that types nothing is nobody's however long it is held.
        assertTrue(bench.app.keyboard(held("Enter")))
        assertNotNull(bench.app.keypad.state.value)
        for (key in listOf("x", SPACE, "Tab", "")) assertFalse(bench.app.keyboard(held(key)), "the key \"$key\"")
        val logged = bench.logged
        assertTrue(bench.app.keyboard("Enter") && bench.app.keyboard(held("Enter")))
        assertNull(bench.app.keypad.state.value)
        assertEquals("8", bench.page.counter.text)
        assertEquals(logged, bench.logged)
        assertEquals("push-up", bench.shows)

        // The closing page does not go by under the Enter that brought it.
        val short = Bench().on(gym.id)
        assertTrue(short.app.keyboard("Enter") && short.app.keyboard(held("Enter")) && short.app.keyboard(held(SPACE)))
        assertEquals("the end", short.shows)

        // A routine is paused once, not paused and let run and paused.
        val routine = Bench()
        routine.app.screens.show(Screens.ROUTINE)
        routine.app.routine.start("feet")
        assertTrue(routine.app.keyboard(SPACE))
        val paused = routine.app.routine.state.value
        assertEquals(false, paused!!.running)
        for (key in listOf(SPACE, RIGHT, LEFT)) {
            assertTrue(routine.app.keyboard(held(key)), "the key \"$key\"")
            assertSame(paused, routine.app.routine.state.value, "the key \"$key\" that is held")
        }
    }

    // ————— whose key it is —————

    @Test fun aKeyThatIsSomebodyElsesDoesNothing() {
        val player = Bench().on(gym.id, timed.id)
        val routine = Bench().also { it.app.screens.show(Screens.ROUTINE); it.app.routine.start("feet") }
        val nothing = Bench()
        for (bench in listOf(player, routine, nothing)) {
            val before = bench.seen()
            for (key in KEYS + "/") for (command in listOf(false, true)) {
                if (command && key == "k" && bench === nothing) continue
                assertFalse(bench.app.keyboard(KeyPress(key, alone = false, command = command)), "the key \"$key\" with something held")
            }
            assertEquals(before, bench.seen())
        }
    }

    @Test fun withNothingOpenTheKeysAreTheBrowsers() {
        val bench = Bench()
        for (tab in Screens.TABS) {
            bench.app.screens.show(tab)
            val before = bench.seen()
            for (key in KEYS + "Escape") assertFalse(bench.app.keyboard(key), "the key \"$key\" on $tab")
            assertEquals(before, bench.seen())
        }
    }

    @Test fun underWhatLiesOnTopNothingIsPressed() {
        fun quietUnder(what: String, bench: Bench) {
            val before = bench.seen()
            for (key in KEYS + "/") assertFalse(bench.app.keyboard(key), "$what: the key \"$key\"")
            assertFalse(bench.app.keyboard(KeyPress("k", alone = false, command = true)), what)
            assertEquals(before, bench.seen(), what)
        }
        // The figure over the player.
        val figure = Bench().on(gym.id, timed.id)
        figure.app.player.zoom()
        quietUnder("the figure", figure)
        assertTrue(figure.app.keyboard("Escape"))
        assertEquals(gym.id, figure.shows)

        // The sheet of an exercise, and a question of Settings, over the History screen.
        val sheet = Bench().on(gym.id)
        sheet.app.player.done()
        sheet.app.player.close()
        sheet.app.screens.show(Screens.HISTORY)
        sheet.app.history.toggleDay(sheet.app.store.today())
        sheet.app.history.openSheet(sheet.app.store.today(), gym.id)
        assertNotNull(sheet.app.history.sheet.value)
        quietUnder("the sheet", sheet)
        assertTrue(sheet.app.keyboard("Escape"))
        sheet.app.history.openSettings()
        sheet.app.settings.reset()
        assertNotNull(sheet.app.settings.questions.state.value)
        quietUnder("a question", sheet)
        assertEquals(3, sheet.logged, "no key was a yes")
        assertTrue(sheet.app.keyboard("Escape"))
        assertNull(sheet.app.settings.questions.state.value)

        // The player stays at Escape, as in the classic app.
        val player = Bench().on(gym.id)
        assertFalse(player.app.keyboard("Escape"))
        assertEquals(gym.id, player.shows)
    }

    @Test fun whileGitHubIsAskedTheKeysAreWhatTheyAlwaysAre() {
        // Settings can wait for GitHub for a minute, and nobody has to wait with them: the tabs work, and so does the grid.
        val gitHub = FakeGitHub()
        val app = AppRig().also { it.network = gitHub }.live()
        app.screens.show(Screens.HISTORY)
        app.history.openSettings()
        app.settings.connect("ghp_notARealToken")
        assertTrue(app.settings.busy)
        assertFalse(app.quiet(), "a new build would throw the answer away")

        assertTrue(app.keyboard("/"))
        for (key in "pec".map(Char::toString) + "Enter") assertTrue(app.keyboard(key), key)
        assertEquals("pec-deck", app.player.state.value!!.exercise.id)
        assertTrue(app.keyboard(SPACE))
        assertEquals(3, app.store.log().size)
        assertTrue(app.keyboard(SPACE))
        assertTrue(app.places.follow("gym-e"))
        assertEquals("ex:gym:e", app.screens.state.value.view)
        assertTrue(app.settings.busy, "all of that while it was asked")
        gitHub.answerAll()
        assertFalse(app.settings.busy)
        assertEquals(3, app.store.log().size)
    }

    @Test fun aTimedExerciseThatASyncHasMadeOneOfRepsKeepsTheKeysOfItsPage() {
        // The page stands as it was drawn until the next drawing, and its buttons with it.
        val bench = Bench().on(timed.id, gym.id)
        bench.app.store.setPref(timed.id, JsonObject.build { put("mode", "reps") })
        assertTrue(bench.app.keyboard(SPACE))
        assertEquals(false, bench.app.player.state.value!!.timer!!.running, "a pause, as the page still shows a countdown")
        assertEquals(0, bench.logged)
        assertFalse(bench.app.keyboard("5"))
    }

    @Test fun whatIsToldOfTheKeysIsWhatTheyDo() {
        // Each of them once, in the words a screen writes down.
        assertEquals(listOf("/", "Space", "Enter", "←  →", "0–9", "Esc"), Keys.HELP.map { it.first })
        assertTrue(Keys.HELP.all { it.second.isNotBlank() })
    }

    @Test fun theLogOfAWholeListIsTheSameWithKeysAndWithTaps() {
        val (keys, taps) = List(2) { Bench().on(gym.id, timed.id, "push-up", "ab-iso-hold") }
        for (bench in listOf(keys, taps)) bench.rig.clock.advance(12_000)
        keys.app.keyboard("9"); keys.app.keyboard("Enter"); keys.app.keyboard("Enter")
        taps.app.keypad.let { taps.app.player.typeReps('9'); it.enter() }; taps.app.player.done()
        for (bench in listOf(keys, taps)) { bench.rig.clock.advance(33_250); bench.app.tick() }
        keys.app.keyboard("Enter"); taps.app.player.done()
        keys.app.keyboard(SPACE); taps.app.player.done()
        for (bench in listOf(keys, taps)) { bench.rig.clock.advance(61_000); bench.app.tick() }
        assertEquals("the end", keys.shows)
        assertEquals(taps.seen(), keys.seen())
        assertEquals(listOf(gym.id, timed.id, "push-up", "ab-iso-hold"), AppRig.exercises(keys.app.store).distinct())
        assertEquals("9", Js.str(Js.prop(keys.app.store.log().first(), "v")))
    }
}
