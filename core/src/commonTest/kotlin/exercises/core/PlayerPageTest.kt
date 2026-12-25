package exercises.core

import exercises.core.fakes.FakeClock
import exercises.core.fakes.FakeDevice
import exercises.core.fakes.MemoryStorage
import exercises.core.fakes.RecordingEffects
import exercises.core.json.Js
import exercises.core.json.JsonArray
import exercises.core.json.JsonBool
import exercises.core.json.JsonNumber
import exercises.core.json.JsonObject
import exercises.core.json.JsonString
import exercises.core.json.JsonValue
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotSame
import kotlin.test.assertNull
import kotlin.test.assertSame
import kotlin.test.assertTrue

/**
 * The player's page in plain words. That it is the classic app's page is
 * what the generated cases are for (family P, DiffReplay): they compare
 * every word of it after every step. These tests say what the page is, so
 * that a change to it is read here first: drawn from what is stored at that
 * moment, changed in place by the steppers and the countdown, and otherwise
 * left alone until it is drawn again.
 */
class PlayerPageTest {
    private class Rig {
        val storage = MemoryStorage()
        val clock = FakeClock(1_800_000_000_000L, offsetMinutes = -180)
        val fx = RecordingEffects()
        val store = Store(storage, clock, FakeDevice("Mac", listOf("dev-1")))
        val toast = Toast()
        val rules = Rules(store, fx, toast)
        val player = PlayerEngine(store, rules, clock, fx.effects, toast)

        fun page(): ExercisePage = player.state.value!!.page as ExercisePage
        fun pref(exercise: String, name: String) = Js.prop(store.pref(exercise), name)
        fun set(exercise: String, build: JsonObject.Builder.() -> Unit) = store.setPref(exercise, JsonObject.build(build))

        /** The device keeps nothing more: every write from here on is refused. */
        fun fill() { storage.quota = 0 }
    }

    // The exercises these tests stand on, as the catalog has them. If the programme changes, this says so first.
    private val gym = Catalog.byId("pec-deck")!!            // 40 kg, 3 sets of 30 reps
    private val timed = Catalog.byId("thoracic-rotation")!! // a minute on each side, no weight, one set
    private val noLoad = Catalog.byId("hip-raise-ball")!!   // a gym exercise at 0 kg, on each side

    @Test fun theCatalogStillHoldsWhatTheseTestsStandOn() {
        assertEquals(listOf(40.0, 3.0, 30.0), listOf(gym.weight, gym.sets, gym.target))
        assertTrue(gym.mode == "reps" && !gym.side && gym.name == "Pec Deck Fly")
        assertTrue(timed.mode == "time" && timed.target == 60.0 && timed.side && timed.weight == null && timed.sets == null && timed.name == "Thoracic Rotation")
        assertTrue(noLoad.weight == 0.0 && noLoad.side && noLoad.mode == "reps")
    }

    @Test fun anExerciseIsDrawnFromWhatIsStoredForIt() {
        val rig = Rig()
        rig.player.open(listOf(gym.id, timed.id), 0)
        assertEquals(
            ExercisePage(
                count = "1 / 2", previous = false, marks = 2, marksLit = 1, marksClose = false, slide = false, exercise = gym,
                weight = PlayerWeight("40", steppers = false), sets = PlayerSets("3", "sets", steppers = false),
                editing = false, counting = "reps", counter = RepsCounter("30", "reps", steppers = false),
                done = "Done", next = "Thoracic Rotation",
            ),
            rig.page(),
        )

        // "Done" brings the next one in from the side. It is timed, has no weight and one set, and is the last.
        rig.player.done()
        assertEquals(
            ExercisePage(
                count = "2 / 2", previous = true, marks = 2, marksLit = 2, marksClose = false, slide = true, exercise = timed,
                weight = null, sets = null,
                editing = false, counting = "time", counter = Countdown("1:00", "tap to pause · per side", paused = false),
                done = "Done early", next = null,
            ),
            rig.page(),
        )

        // The button for the steppers draws the page again where it stands. The arrow back brings the one before in from the
        // side, with the steppers put away.
        rig.player.toggleEditing()
        assertFalse(rig.page().slide)
        assertTrue(rig.page().editing)
        rig.player.previous()
        assertEquals(listOf("1 / 2", true, false), listOf(rig.page().count, rig.page().slide, rig.page().editing))
    }

    @Test fun theSteppersShowEveryNumberAlsoTheOnesThatAreOtherwiseLeftOut() {
        val rig = Rig()
        rig.player.open(listOf(noLoad.id), 0)
        // No weight to speak of: no badge for it.
        assertNull(rig.page().weight)
        assertEquals(RepsCounter("30", "reps · per side", steppers = false), rig.page().counter)

        rig.player.toggleEditing()
        assertTrue(rig.page().editing)
        assertEquals(PlayerWeight("0", steppers = true), rig.page().weight)
        assertEquals(RepsCounter("30", "reps · per side", steppers = true), rig.page().counter)

        // One set is not worth a badge, and between its two buttons it reads "1 set".
        rig.set(noLoad.id) { put("sets", 1) }
        rig.player.toggleEditing()
        assertNull(rig.page().sets)
        rig.player.toggleEditing()
        assertEquals(PlayerSets("1", "set", steppers = true), rig.page().sets)

        // An exercise without a weight has none while the steppers show either, and its timer's length stands between two buttons.
        rig.player.open(listOf(timed.id), 0)
        rig.player.toggleEditing()
        assertNull(rig.page().weight)
        assertEquals(TimerLength("1:00", "timer"), rig.page().counter)
    }

    @Test fun whatIsStoredIsWrittenAsItIsStoredAndJudgedAsJavaScriptJudgesIt() {
        // The page of the gym exercise with one odd value stored for it, drawn with the steppers or without.
        fun drawn(name: String, value: JsonValue, steppers: Boolean): ExercisePage {
            val rig = Rig()
            rig.store.setPref(gym.id, JsonObject.build { put(name, value) })
            rig.player.open(listOf(gym.id), 0)
            if (steppers) rig.player.toggleEditing()
            return rig.page()
        }
        fun text(value: String) = JsonString(value)
        fun number(value: Double) = JsonNumber(value)
        fun listOfOne(value: JsonValue) = JsonArray(listOf(value))

        // "1 set" is for the number one alone. A text that reads 1, a yes and a list of one are "sets", and none of them is worth a badge.
        assertEquals(PlayerSets("1", "set", steppers = true), drawn("sets", number(1.0), steppers = true).sets)
        for ((one, written) in listOf(text("1") to "1", JsonBool.of(true) to "true", listOfOne(number(1.0)) to "1", text("1.0") to "1.0")) {
            assertEquals(PlayerSets(written, "sets", steppers = true), drawn("sets", one, steppers = true).sets, "$written between its buttons")
            assertNull(drawn("sets", one, steppers = false).sets, "$written without the steppers")
        }
        // More than one is judged as JavaScript judges it, and written as it is stored.
        assertEquals(PlayerSets("3.0", "sets", steppers = false), drawn("sets", text("3.0"), steppers = false).sets)
        assertEquals(PlayerSets("2.5", "sets", steppers = false), drawn("sets", number(2.5), steppers = false).sets)
        assertEquals(PlayerSets("3", "sets", steppers = false), drawn("sets", listOfOne(number(3.0)), steppers = false).sets)
        assertNull(drawn("sets", text("two"), steppers = false).sets)
        assertEquals(PlayerSets("two", "sets", steppers = true), drawn("sets", text("two"), steppers = true).sets)
        assertNull(drawn("sets", number(0.0), steppers = false).sets)
        assertEquals(PlayerSets("0", "sets", steppers = true), drawn("sets", number(0.0), steppers = true).sets)

        // A weight has its badge when it is something: the text "0" is, the number 0, a no and an empty text are not.
        assertEquals(PlayerWeight("0", steppers = false), drawn("weight", text("0"), steppers = false).weight)
        assertEquals(PlayerWeight("07.5", steppers = false), drawn("weight", text("07.5"), steppers = false).weight)
        assertNull(drawn("weight", number(0.0), steppers = false).weight)
        assertNull(drawn("weight", JsonBool.of(false), steppers = false).weight)
        assertNull(drawn("weight", text(""), steppers = false).weight)
        assertEquals(PlayerWeight("", steppers = true), drawn("weight", text(""), steppers = true).weight)
        assertEquals(PlayerWeight("false", steppers = true), drawn("weight", JsonBool.of(false), steppers = true).weight)

        // The reps are the stored ones when they are something, and the programme's thirty otherwise.
        assertEquals("0", drawn("reps", text("0"), steppers = false).counter.text)
        assertEquals("012", drawn("reps", text("012"), steppers = false).counter.text)
        assertEquals("30", drawn("reps", number(0.0), steppers = false).counter.text)
        assertEquals("30", drawn("reps", text(""), steppers = false).counter.text)

        // The mode is "reps" or "time" to the letter. Anything else lights neither button and shows a countdown, a minute long for
        // an exercise that counts reps by its programme, under "Done early".
        assertEquals("time", drawn("mode", text("time"), steppers = false).counting)
        assertEquals("reps", drawn("mode", text(""), steppers = false).counting)
        for (odd in listOf(text("Time"), listOfOne(text("reps")), listOfOne(text("time")), JsonBool.of(true))) {
            val page = drawn("mode", odd, steppers = false)
            assertNull(page.counting, "a button is lit for ${Js.str(odd)}")
            assertEquals(Countdown("1:00", "tap to pause", paused = false), page.counter)
            assertEquals("Done early", page.done)
        }
    }

    @Test fun aStepperChangesItsNumberOnThePageAndNothingElse() {
        val rig = Rig()
        rig.player.open(listOf(gym.id), 0)
        rig.player.toggleEditing()
        val drawn = rig.page()

        rig.player.moreWeight()
        assertEquals(drawn.copy(weight = PlayerWeight("41", steppers = true)), rig.page())
        rig.player.fewerSets()
        rig.player.fewerSets()
        assertEquals(drawn.copy(weight = PlayerWeight("41", steppers = true), sets = PlayerSets("1", "set", steppers = true)), rig.page())
        rig.player.moreSets()
        rig.player.moreReps()
        assertEquals(
            drawn.copy(weight = PlayerWeight("41", steppers = true), sets = PlayerSets("2", "sets", steppers = true), counter = RepsCounter("31", "reps", steppers = true)),
            rig.page(),
        )

        rig.player.setMode("time")
        rig.player.longerTimer()
        assertEquals(TimerLength("1:15", "timer"), rig.page().counter)
        rig.player.shorterTimer()
        rig.player.shorterTimer()
        assertEquals(TimerLength("0:45", "timer"), rig.page().counter)
    }

    @Test fun whatIsStoredFromOutsideShowsWhenThePageIsNextDrawnAndNotBefore() {
        val rig = Rig()
        rig.player.open(listOf(gym.id), 0)
        val drawn = rig.page()

        // Another device's choices arrive by sync, or another tab makes them.
        rig.set(gym.id) { put("weight", 55); put("sets", 5); put("reps", 12); put("mode", "time"); put("time", 90) }
        rig.player.tick()
        assertSame(drawn, rig.page(), "the page changed with nothing drawn")
        assertEquals("reps", rig.page().counting)

        // The page is drawn again by the button for the steppers, and now holds all of it.
        rig.player.toggleEditing()
        assertEquals(PlayerWeight("55", steppers = true), rig.page().weight)
        assertEquals(PlayerSets("5", "sets", steppers = true), rig.page().sets)
        assertEquals("time", rig.page().counting)
        assertEquals(TimerLength("1:30", "timer"), rig.page().counter)
        // With the steppers put away again, the countdown starts from the stored length too.
        rig.player.toggleEditing()
        assertEquals(Countdown("1:30", "tap to pause", paused = false), rig.page().counter)
    }

    @Test fun onAFullDeviceTheSetsAndTheRepsShowWhatWasTappedAndTheWeightWhatIsStored() {
        val rig = Rig()
        rig.set(gym.id) { put("reps", 12) }
        rig.player.open(listOf(gym.id), 0)
        rig.player.toggleEditing()
        val stored = rig.storage.map.toMap()
        rig.fill()

        // The classic app writes the tapped number of sets into the page, kept or not.
        rig.player.moreSets()
        assertEquals(PlayerSets("4", "sets", steppers = true), rig.page().sets)
        assertNull(rig.pref(gym.id, "sets"))
        // The weight it reads back from what is stored.
        rig.player.moreWeight()
        assertEquals(PlayerWeight("40", steppers = true), rig.page().weight)
        // And the reps it counts by itself: thirteen on the page, twelve still stored.
        rig.player.moreReps()
        assertEquals("13", rig.page().counter.text)
        assertEquals(12.0, Js.num(rig.pref(gym.id, "reps")))
        assertEquals(stored, rig.storage.map.toMap(), "a full device kept something")
        assertTrue(rig.store.failedWrites.value.isNotEmpty(), "a write that failed is there to be shown")

        // Drawn again, the page holds what is stored, and the reps that were counted are gone with it.
        rig.player.toggleEditing()
        assertEquals(PlayerSets("3", "sets", steppers = false), rig.page().sets)
        assertEquals(RepsCounter("12", "reps", steppers = false), rig.page().counter)
    }

    @Test fun theCountdownIsWrittenOncePerSecondAndAPauseOnlyMarksIt() {
        val rig = Rig()
        rig.player.open(listOf(timed.id), 0)
        val drawn = rig.page()
        assertEquals(Countdown("1:00", "tap to pause · per side", paused = false), drawn.counter)

        // Within the first second the page is the same object, so nothing is drawn for a tick.
        rig.clock.advance(250); rig.player.tick()
        rig.clock.advance(500); rig.player.tick()
        assertSame(drawn, rig.page())
        // A second counts from its first moment to its last: 59 whole seconds are left when one has passed.
        rig.clock.advance(250); rig.player.tick()
        assertEquals(Countdown("0:59", "tap to pause · per side", paused = false), rig.page().counter)
        rig.clock.advance(250); rig.player.tick()
        assertEquals("0:59", rig.page().counter.text)

        // A pause leaves the time that the last tick wrote and marks it. Nothing moves while it stands.
        rig.clock.advance(100)
        rig.player.pauseOrResume()
        val paused = rig.page()
        assertEquals(Countdown("0:59", "tap to pause · per side", paused = true), paused.counter)
        rig.clock.advance(30_000); rig.player.tick()
        assertSame(paused, rig.page())
        rig.player.pauseOrResume()
        assertEquals(Countdown("0:59", "tap to pause · per side", paused = false), rig.page().counter)
        assertNotSame(paused, rig.page())

        // It runs out: the set is logged, and after the last exercise the page says how the list went.
        rig.clock.advance(60_000); rig.player.tick()
        assertEquals(ClosingPage("1/1 exercises logged today. 💪"), rig.player.state.value!!.page)
        assertTrue(rig.player.state.value!!.finished)
        // Nothing changes that page: no stepper, no tick, no countdown.
        val closing = rig.player.state.value!!.page
        rig.player.moreSets(); rig.player.moreWeight(); rig.player.pauseOrResume(); rig.player.toggleEditing(); rig.player.setMode("reps")
        rig.clock.advance(5_000); rig.player.tick()
        assertSame(closing, rig.player.state.value!!.page)
    }

    @Test fun theClosingLineCountsTheExercisesOfTheListThatHaveASetToday() {
        val rig = Rig()
        // Opened on the second of three: the first is never shown, and so never logged here.
        rig.player.open(listOf(gym.id, noLoad.id, timed.id), 1)
        rig.player.done()
        rig.clock.advance(60_000); rig.player.tick()
        assertEquals(ClosingPage("2/3 exercises logged today. 💪"), rig.player.state.value!!.page)

        // The classic app counts the places of the list and not the exercises: one that stands in it twice counts twice.
        rig.player.open(listOf(gym.id, gym.id), 0)
        rig.player.done()
        rig.player.done()
        assertEquals(ClosingPage("2/2 exercises logged today. 💪"), rig.player.state.value!!.page)
    }

    @Test fun fromTwentyFiveExercisesOnTheMarksStandClose() {
        val rig = Rig()
        rig.player.open(List(24) { gym.id }, 23)
        assertEquals(listOf(24, 24), listOf(rig.page().marks, rig.page().marksLit))
        assertFalse(rig.page().marksClose)
        assertNull(rig.page().next)
        rig.player.open(List(25) { gym.id }, 0)
        assertTrue(rig.page().marksClose)
        assertEquals("Pec Deck Fly", rig.page().next)
    }

    @Test fun aLongPressOnTheWeightAsksForANumberUnderItsNameAndStartsFromWhatIsStored() {
        val rig = Rig()
        rig.player.open(listOf(gym.id, timed.id), 0)
        // The weight stands between its two buttons only while the steppers show. Before that there is nothing to press.
        rig.player.askForWeight()
        assertNull(rig.player.keypad.state.value)
        rig.player.weightHint()
        assertNull(rig.toast.state.value)
        rig.player.toggleEditing()
        rig.fx.take()

        rig.player.askForWeight()
        assertEquals(KeypadState("Weight for Pec Deck Fly (kg)", "40", whole = true), rig.player.keypad.state.value)
        assertEquals(listOf("vibrate 20"), rig.fx.take())
        assertTrue(rig.player.keypad.cancel())

        // It starts from what is stored at that moment, also while the page still shows what it was drawn with.
        rig.set(gym.id) { put("weight", 55) }
        assertEquals(PlayerWeight("40", steppers = true), rig.page().weight)
        rig.player.askForWeight()
        assertEquals("55", rig.player.keypad.state.value!!.text)

        // The answer is taken as the classic app takes it from the browser's question: with a comma or a point.
        assertTrue(rig.player.keypad.answer("72,5"))
        assertEquals(PlayerWeight("72.5", steppers = true), rig.page().weight)
        assertEquals("Weight · 72.5 kg", rig.toast.state.value?.text)
        rig.player.askForWeight()
        assertEquals("72.5", rig.player.keypad.state.value!!.text)
        // What is no number changes nothing, on the page or in the message.
        val before = rig.page()
        assertFalse(rig.player.keypad.answer("abc"))
        assertSame(before, rig.page())
        assertEquals("Weight · 72.5 kg", rig.toast.state.value?.text)

        // A short tap says how it is done.
        rig.player.weightHint()
        assertEquals("Long-press to type a weight", rig.toast.state.value?.text)

        // An exercise without a weight has nothing to press, with the steppers showing or not.
        rig.player.open(listOf(timed.id), 0)
        rig.player.toggleEditing()
        rig.fx.take()
        rig.player.askForWeight()
        assertNull(rig.player.keypad.state.value)
        assertFalse(rig.player.keypad.answer("50"))
        assertEquals(emptyList(), rig.fx.take())
    }
}
