package exercises.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * A row of the History screen that is pulled aside, in plain words. That it
 * goes where the classic app's goes is what the generated cases are for
 * (family L, DiffReplay): they pull at rows with fingers and mice, and
 * compare where the row stands after every one of their events. What is v2's
 * own is held here alone: a row that already lies aside is pulled on from
 * there, and the first tap after a pull counts.
 */
class SwipeTest {
    private val push = "push-up"
    private val lat = "lat-machine"
    private val today = "2027-01-15"
    private val yesterday = "2027-01-14"

    private fun rig() = HistoryRig().sets(yesterday, push, 20).sets(today, push, 10).sets(today, lat, 8, w = 40.0).shown()

    private val HistoryRig.swipe: Swipe get() = history.swipe
    private val HistoryRig.aside: RowAside? get() = history.swipe.state.value
    private fun HistoryRig.exercise(day: String, ex: String): ExerciseRow = day(day).open!!.flatMap { it.exercises }.single { it.exercise == ex }

    /** A finger comes down on a row in the middle of a screen and goes that far from there, step by step. What each step said is given back. */
    private fun HistoryRig.pull(id: RowId, vararg steps: Pair<Int, Int>): List<Boolean> {
        swipe.down(id, 200.0, 400.0)
        return steps.map { (dx, dy) -> swipe.move(200.0 + dx, 400.0 + dy) }
    }

    /** A row is pulled aside and let go, and lies there. */
    private fun HistoryRig.layAside(id: RowId) {
        pull(id, 50 to 0)
        swipe.up()
        assertEquals(RowAside(id, Swipe.OPEN, held = false), aside)
    }

    // ————— a pull —————

    @Test fun aRowFollowsTheFingerFromTheEighthPixelOn() {
        val rig = rig()
        val row = rig.day(today).id
        assertEquals(listOf(false, false), rig.pull(row, 3 to 0, 7 to 4))
        assertNull(rig.aside, "the row moved before the finger had it")
        assertTrue(rig.swipe.move(208.0, 400.0))
        assertEquals(RowAside(row, 8.0, held = true), rig.aside)
        assertTrue(rig.swipe.move(230.5, 402.0))
        assertEquals(RowAside(row, 30.5, held = true), rig.aside)
    }

    @Test fun letGoItStaysAsideOnlyWhereItWasPulledFurtherThanThirtyFour() {
        for ((way, stays) in listOf(20.0 to false, 34.0 to false, 34.5 to true, 60.0 to true, 90.0 to true)) {
            val rig = rig()
            val row = rig.day(yesterday).id
            rig.pull(row, 20 to 0)
            rig.swipe.move(200.0 + way, 400.0)
            rig.swipe.up()
            assertEquals(if (stays) RowAside(row, 76.0, held = false) else null, rig.aside, "pulled by $way")
        }
        // What counts is where the finger is when it lifts, and not how far it has been.
        val rig = rig()
        rig.pull(rig.day(today).id, 80 to 0, 12 to 0)
        rig.swipe.up()
        assertNull(rig.aside)
    }

    @Test fun noFingerPullsItFurtherThanNinetyOrToTheLeft() {
        val rig = rig()
        val row = rig.day(today).id
        rig.pull(row, 89 to 0)
        assertEquals(89.0, rig.aside?.by)
        rig.swipe.move(500.0, 400.0)
        assertEquals(90.0, rig.aside?.by)
        // To the left the finger has the row as well, so that lifting is no tap, and the row stays where it is.
        assertTrue(rig.swipe.move(100.0, 400.0))
        assertEquals(RowAside(row, 0.0, held = true), rig.aside)
        rig.swipe.up()
        assertNull(rig.aside)
        assertEquals(listOf(true), rig.pull(row, -8 to 0))
        assertEquals(RowAside(row, 0.0, held = true), rig.aside)
    }

    @Test fun aFingerThatScrollsNeverGetsTheRow() {
        for ((name, step) in listOf("down" to (0 to 11), "up" to (0 to -11), "aslant" to (10 to 11))) {
            val rig = rig()
            assertEquals(listOf(false, false, false), rig.pull(rig.day(today).id, step, 40 to 11, 80 to 0), name)
            rig.swipe.up()
            assertNull(rig.aside, name)
        }
        // As far to the side as down, or not yet past ten, the row is its.
        for (step in listOf(11 to 11, 8 to 10, 9 to -10)) assertEquals(listOf(true), rig().let { it.pull(it.day(today).id, step) }, "$step")
        // Once it has the row it goes where it likes.
        assertEquals(listOf(true, true, true), rig().let { it.pull(it.day(today).id, 9 to 0, 20 to 200, 40 to -300) })
    }

    @Test fun aFingerThatNeverCameDownOnARowMovesNone() {
        val rig = rig()
        assertFalse(rig.swipe.move(300.0, 400.0))
        rig.swipe.up()
        assertNull(rig.aside)
        // After a lift the finger that comes next starts anew.
        rig.pull(rig.day(today).id, 50 to 0)
        rig.swipe.up()
        assertFalse(rig.swipe.move(300.0, 400.0))
    }

    @Test fun aFingerWhoseLiftNobodyToldOfHasLetGoByTheNext() {
        val rig = rig()
        rig.pull(rig.day(today).id, 50 to 0)
        rig.swipe.down(rig.day(yesterday).id, 200.0, 500.0)
        assertEquals(RowAside(rig.day(today).id, 76.0, held = false), rig.aside, "a row is held by nobody")
        assertFalse(rig.swipe.move(201.0, 500.0), "a new finger is taken for the old one")
    }

    // ————— a row that lies aside —————

    @Test fun aRowThatLiesAsideIsPulledOnFromThere() {
        val rig = rig()
        val row = rig.day(today).id
        rig.layAside(row)
        rig.pull(row, 5 to 0)
        assertEquals(RowAside(row, 76.0, held = false), rig.aside, "a finger that has not moved it yet holds it")
        rig.swipe.move(208.0, 400.0)
        assertEquals(RowAside(row, 84.0, held = true), rig.aside)
        rig.swipe.move(260.0, 400.0)
        assertEquals(90.0, rig.aside?.by)
        // However short the pull to the right, it stays.
        rig.swipe.move(201.0, 400.0)
        rig.swipe.up()
        assertEquals(RowAside(row, 76.0, held = false), rig.aside)
        // To the left it goes back.
        rig.pull(row, -20 to 0)
        assertEquals(RowAside(row, 56.0, held = true), rig.aside)
        rig.swipe.move(100.0, 400.0)
        assertEquals(0.0, rig.aside?.by)
        rig.swipe.up()
        assertNull(rig.aside)
        // Once back it starts from where it belongs again.
        rig.pull(row, 20 to 0)
        assertEquals(20.0, rig.aside?.by)
    }

    @Test fun oneRowAtATimeLiesAside() {
        val rig = rig()
        rig.layAside(rig.day(today).id)
        val other = rig.day(yesterday).id
        rig.pull(other, 7 to 0)
        assertEquals(rig.day(today).id, rig.aside?.id, "a finger that has no row yet put another back")
        rig.swipe.move(208.0, 400.0)
        assertEquals(RowAside(other, 8.0, held = true), rig.aside)
        rig.swipe.up()
        assertNull(rig.aside, "the first row came back aside")
    }

    @Test fun aTapOnTheRowThatLiesAsidePutsItBackAndDoesNoMore() {
        val rig = rig()
        rig.layAside(rig.day(today).id)
        rig.history.toggleDay(today)
        assertNull(rig.aside)
        assertNull(rig.day(today).open, "the day opened at the tap that put it back")
        rig.history.toggleDay(today)
        rig.layAside(rig.exercise(today, lat).id)
        rig.history.openSheet(today, lat)
        assertNull(rig.aside)
        assertNull(rig.history.sheet.value, "the sheet opened at the tap that put the row back")
        rig.history.openSheet(today, lat)
        assertEquals(lat, rig.history.sheet.value?.exercise)
    }

    @Test fun aTapElsewherePutsItBackAndDoesWhatItDoes() {
        val rig = rig()
        rig.layAside(rig.day(today).id)
        rig.history.toggleDay(yesterday)
        assertNull(rig.aside)
        assertEquals(1, rig.day(yesterday).open?.size, "the tap was lost")

        // An exercise of the open day beside another that lies aside.
        rig.history.toggleDay(today)
        rig.layAside(rig.exercise(today, push).id)
        rig.history.openSheet(today, lat)
        assertNull(rig.aside)
        assertEquals(lat, rig.history.sheet.value?.exercise)
        rig.history.closeSheet()

        // Where the tap does nothing of its own, whoever draws the screen says so.
        rig.layAside(rig.exercise(today, push).id)
        assertFalse(rig.swipe.tap(null))
        assertNull(rig.aside)
        assertFalse(rig.swipe.tap(null), "there is no row to put back")
        rig.layAside(rig.exercise(today, push).id)
        assertTrue(rig.swipe.tap(rig.exercise(today, push).id.target))
        assertNull(rig.aside)
    }

    @Test fun aTapOnWhatIsNotThereLeavesTheRowAside() {
        val rig = rig()
        rig.layAside(rig.day(today).id)
        rig.history.toggleDay("2027-01-01")
        rig.history.openSheet(today, push)
        assertEquals(76.0, rig.aside?.by)
    }

    @Test fun aScrollPutsTheRowBackUnlessAFingerIsDownOnOne() {
        val rig = rig()
        val row = rig.day(today).id
        rig.layAside(row)
        rig.swipe.down(rig.day(yesterday).id, 200.0, 400.0)
        rig.swipe.scrolled()
        assertEquals(76.0, rig.aside?.by, "a finger has come down, and what it does is not known yet")
        // It goes up: that is a scroll, and the next the screen hears of one puts the row back.
        rig.swipe.move(200.0, 380.0)
        rig.swipe.scrolled()
        assertNull(rig.aside)

        rig.pull(row, 40 to 0)
        rig.swipe.scrolled()
        assertEquals(RowAside(row, 40.0, held = true), rig.aside)
        rig.swipe.up()
        rig.swipe.scrolled()
        assertNull(rig.aside)
    }

    // ————— the delete button —————

    @Test fun theFirstTapOnTheButtonDeletes() {
        val rig = rig()
        val row = rig.day(today).id
        rig.layAside(row)
        rig.history.delete(row.target)
        assertEquals(listOf(yesterday), rig.days.map { it.day })
        assertNull(rig.aside, "a row that has gone lies aside")
        // Brought back, it lies where it belongs.
        rig.toast.state.value!!.undo!!()
        assertEquals(listOf(today, yesterday), rig.days.map { it.day })
        assertNull(rig.aside)
    }

    @Test fun drawnAgainEveryRowLiesWhereItBelongs() {
        val rig = rig()
        val redraws = mapOf<String, () -> Unit>(
            "its own tab" to { rig.shown() },
            "another tab" to { rig.screens.show(Screens.ROUTINE) },
            "the first tile" to { rig.history.toggleWeights() },
            "Settings" to { rig.history.openSettings() },
            "a player that closes" to { rig.history.redraw() },
        )
        for ((name, redraw) in redraws) {
            rig.screens.show(Screens.EXERCISES)
            rig.shown()
            rig.layAside(rig.day(today).id)
            redraw()
            assertNull(rig.aside, name)
        }
    }

    @Test fun drawnAgainUnderAFingerTheRowGoesBackAndTheFingerScrollsNothing() {
        val rig = rig()
        rig.pull(rig.day(today).id, 40 to 0)
        rig.history.redraw()
        assertNull(rig.aside)
        // The finger has had a row. It is no tap and no scroll until it lifts, and it moves nothing any more.
        assertTrue(rig.swipe.move(250.0, 400.0))
        assertNull(rig.aside)
        rig.swipe.up()
        assertNull(rig.aside)
        assertFalse(rig.swipe.move(260.0, 400.0))
        // One that had none yet is let go of altogether.
        rig.pull(rig.day(today).id, 5 to 0)
        rig.history.redraw()
        assertFalse(rig.swipe.move(250.0, 400.0))
        assertNull(rig.aside)
    }

    // ————— which row —————

    @Test fun twoChangesOfOneDayAreTwoRows() {
        // The weight went up twice within a day, which the sets tell. Both changes are about that exercise on that day.
        val rig = HistoryRig().sets(yesterday, lat, 8, w = 40.0).sets(today, lat, 8, w = 42.5).sets(today, lat, 8, w = 45.0).shown()
        rig.history.toggleWeights()
        val (second, first) = rig.changes
        assertEquals(listOf("42.5 → 45 kg", "40 → 42.5 kg"), listOf(second.change, first.change))
        assertEquals(second.id.target, first.id.target)
        assertEquals(listOf(0, 1), listOf(second.id.nth, first.id.nth))
        rig.layAside(first.id)
        assertEquals(first.id, rig.aside?.id)
        rig.pull(second.id, 8 to 0)
        assertEquals(RowAside(second.id, 8.0, held = true), rig.aside, "the other row is taken for this one")
    }

    @Test fun noTwoRowsOfAPageAreTheSame() {
        val rig = rig()
        rig.history.toggleDay(today)
        val ids = rig.days.map { it.id } + rig.day(today).open!!.flatMap { it.exercises }.map { it.id }
        assertEquals(4, ids.toSet().size)
        assertEquals(ids.map { RowId(it.target) }, ids, "a row that stands alone at its address is the first")
        // The same rows have the same names in the next drawing.
        rig.shown()
        assertEquals(ids, rig.days.map { it.id } + rig.day(today).open!!.flatMap { it.exercises }.map { it.id })
    }
}
