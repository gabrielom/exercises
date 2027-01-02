package exercises.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * When the player sounds, and like what. The generated cases compare every
 * sound of every step with the classic app's and put in the one that is v2's
 * own, the note at Done ([PlayerEngine.DONE]). Here it stands by itself.
 */
class SoundTest {
    private val gym = "pec-deck"              // 3 sets of 30 reps
    private val other = "leg-press-90"
    private val timed = "thoracic-rotation"   // a minute on each side

    private val rig = AppRig()
    private val app = rig.live()

    private fun chime(notes: List<Note>) = "chime " + notes.joinToString(" ")

    /** What sounded since the last look, of the player and of the routine. */
    private fun sounds(): List<String> = (rig.playerFx.take() + rig.routineFx.take()).filter { it.startsWith("chime") }

    @Test fun doneSoundsOnceForEveryExerciseAndTheLastOneGetsTheChimeOfTheList() {
        app.player.open(listOf(gym, timed, other), 0)
        assertEquals(emptyList(), sounds(), "opening the player")
        app.player.done()
        assertEquals(listOf(chime(PlayerEngine.DONE)), sounds(), "an exercise in reps")
        assertEquals(timed, app.player.state.value!!.exercise.id)
        rig.clock.advance(20_000)
        app.tick()
        app.player.done()
        assertEquals(listOf(chime(PlayerEngine.DONE)), sounds(), "a countdown that is ended early")
        app.player.done()
        assertEquals(listOf(chime(PlayerEngine.LIST_DONE)), sounds(), "the last of the list")
        app.player.done()
        assertEquals(emptyList(), sounds(), "on the page after it there is no Done")
    }

    @Test fun theNoteComesInTheSameStepAsTheTapOfTheDeviceAndAsTheNextExercise() {
        app.player.open(listOf(gym, other), 0)
        rig.playerFx.take()
        app.player.done()
        assertEquals(listOf("vibrate 30", chime(PlayerEngine.DONE)), rig.playerFx.take())
        assertEquals(other, app.player.state.value!!.exercise.id)
        assertEquals("Logged · Pec Deck Fly · 3 sets", app.toast.state.value?.text)
    }

    @Test fun aCountdownThatEndsByItselfHasItsOwnChimeAndNoNote() {
        app.player.open(listOf(timed, timed), 0)
        repeat(2) { rig.playerFx.take(); rig.clock.advance(60_000); app.tick() }
        assertEquals(true, app.player.state.value!!.finished)
        assertEquals(listOf(chime(PlayerEngine.TIMER_END), chime(PlayerEngine.LIST_DONE)), sounds(), "the last of the list: both, as in the classic app")

        app.player.open(listOf(timed, gym), 0)
        sounds()
        rig.clock.advance(60_000)
        app.tick()
        assertEquals(listOf(chime(PlayerEngine.TIMER_END)), sounds(), "in the middle of one")
        assertEquals(gym, app.player.state.value!!.exercise.id)
    }

    @Test fun nothingElseInThePlayerSoundsNorDoesATickOnATile() {
        app.player.open(listOf(gym, timed, other), 0)
        val player = app.player
        for ((what, tap) in listOf<Pair<String, () -> Unit>>(
            "next" to { player.next() }, "a pause" to { player.pauseOrResume() }, "on again" to { player.pauseOrResume() }, "previous" to { player.previous() },
            "the steppers" to { player.toggleEditing() }, "more weight" to { player.moreWeight() }, "more sets" to { player.moreSets() }, "more reps" to { player.moreReps() },
            "a timer" to { player.setMode("time") }, "a longer one" to { player.longerTimer() }, "reps" to { player.setMode("reps") }, "the keypad" to { player.askForWeight() },
            "one of its keys" to { player.keypad.key('5') }, "its OK" to { player.keypad.enter() }, "the figure" to { player.zoom() }, "its cross" to { player.viewer.close() },
            "the cross" to { player.close() }, "a tick on a tile" to { app.grid.tick(gym) }, "and off again" to { app.grid.tick(gym) },
        )) {
            val before = rig.playerFx.log.size
            tap()
            assertEquals(emptyList(), rig.playerFx.log.drop(before).filter { it.startsWith("chime") }, what)
        }
        assertTrue(rig.playerFx.log.count { it.startsWith("vibrate") } > 5, "the taps did nothing, so that this shows nothing")
    }

    /** With closed eyes, or with the phone on a bench: what has happened is heard by the notes alone. */
    @Test fun everyChimeIsToldApartFromTheOthersAndTheOneAtDoneIsTheSoftest() {
        val chimes = mapOf(
            "Done" to PlayerEngine.DONE, "a countdown at its end" to PlayerEngine.TIMER_END, "the end of a list" to PlayerEngine.LIST_DONE,
            "rest" to RoutineEngine.CHIME_REST, "go" to RoutineEngine.CHIME_GO,
        )
        assertEquals(chimes.size, chimes.values.map { notes -> notes.map { it.hertz } }.toSet().size, "two of them have the same notes")
        fun much(notes: List<Note>) = notes.sumOf { it.seconds * it.loudness }
        assertEquals("Done", chimes.minBy { (_, notes) -> much(notes) }.key)
        assertEquals(PlayerEngine.LIST_DONE.map { it.hertz }, RoutineEngine.CHIME_COMPLETE.map { it.hertz }, "the end of a série sounds like the end of a list, as in the classic app")
        for ((what, notes) in chimes) for (note in notes) assertEquals(if (what == "Done") 0.5 else 1.0, note.loudness, what)
    }

    @Test fun aNoteSaysItsLoudnessOnlyWhereItIsNotTheClassicAppsOwn() {
        assertEquals("660/0.15", Note(660.0, 0.15).toString())
        assertEquals("660/0.1x0.5", Note(660.0, 0.1, loudness = 0.5).toString())
    }
}
