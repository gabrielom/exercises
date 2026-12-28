package exercises.core

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlin.math.abs

/** A row of the History screen that does not lie where it belongs: its delete button shows beside it. */
data class RowAside(
    val id: RowId,
    /** How far to the right it stands, in the app's pixels. */
    val by: Double,
    /** A finger has it, and it is where the finger puts it. Let go, it moves by itself to [Swipe.OPEN] or back. */
    val held: Boolean,
)

/**
 * A row of the History screen is pulled to the right, and its delete button
 * comes out from under it. This is the gesture, told where a finger comes
 * down, goes and lifts. One row at a time lies aside.
 *
 * It is the classic app's (js/app.js, "history swipe-to-delete"), step for
 * step, but for two things:
 *
 * - A row that already lies aside is pulled on from there. The classic app's
 *   jumps back under the finger first. Pulled to the left it goes back in
 *   both. Pulled on to the right it stays here, however short the pull.
 * - The first tap after a pull counts. The classic app swallows it, because
 *   a browser sends a click when a mouse lets go of a row. When a finger
 *   does, no click comes, and what it swallows is the tap on the button.
 *
 * It is told of one finger. A second one on the screen is nobody's.
 */
class Swipe internal constructor() {
    companion object {
        /** Let go, a row rests this far aside, which is how wide the delete button is. */
        const val OPEN = 76.0

        /** It does so where it was pulled further than this, and goes back otherwise. */
        const val TRIGGER = 34.0

        /** No finger pulls it further than this. */
        const val MOST = OPEN + 14

        /** A finger that has gone this far to a side has the row. */
        const val CLAIM = 8.0

        /** One that has gone further than this up or down, and further than to a side, never gets it: it scrolls. */
        const val SCROLLS = 10.0
    }

    /** A finger that came down on a row and has not turned out to be scrolling. */
    private class Pull(val id: RowId, val x: Double, val y: Double) {
        /** The row follows the finger. */
        var claimed = false

        /** Where the row stood when the finger got it. */
        var from = 0.0

        /** How far to the right of where it came down the finger is. */
        var way = 0.0
    }

    private var pull: Pull? = null

    /** The finger that is down has had a row. It is nobody else's until it lifts. */
    private var taken = false

    private val aside = MutableStateFlow<RowAside?>(null)

    /** The row that lies aside or is held there, or null where every row lies as it belongs. */
    val state: StateFlow<RowAside?> get() = aside

    /** A finger comes down on a row, but not on its delete button. */
    fun down(id: RowId, x: Double, y: Double) {
        // One finger at a time: the last one has let go, also where nobody said so.
        up()
        pull = Pull(id, x, y)
    }

    /**
     * The finger is here now. True as soon as it has the row, and from then
     * on until it lifts: it scrolls nothing, and it is no tap. That stays so
     * when the screen is drawn again under it and the row goes back.
     */
    fun move(x: Double, y: Double): Boolean {
        val p = pull ?: return taken
        val dx = x - p.x
        val dy = y - p.y
        if (!p.claimed) {
            if (abs(dy) > SCROLLS && abs(dy) > abs(dx)) {
                pull = null
                return false
            }
            if (abs(dx) < CLAIM) return false
            p.claimed = true
            taken = true
            if (aside.value?.id == p.id) p.from = OPEN
        }
        p.way = dx
        // Another row that lay aside goes back.
        aside.value = RowAside(p.id, (p.from + dx).coerceIn(0.0, MOST), held = true)
        return true
    }

    /** The finger lifts, or the browser has taken it away: the row stays aside or goes back. */
    fun up() {
        taken = false
        val p = pull ?: return
        pull = null
        if (!p.claimed) return
        val stays = if (p.from == 0.0) p.way > TRIGGER else p.way >= 0
        aside.value = if (stays) RowAside(p.id, OPEN, held = false) else null
    }

    /**
     * A tap on the screen, on a row or beside them all (null): a row that
     * lies aside goes back at it. True where the tap was on that very row.
     * It has done its work then, and the row does not open as well.
     *
     * The functions of the History screen that take a tap ask this
     * themselves. A screen asks it at every other tap but one on a delete
     * button.
     */
    fun tap(on: HistoryTarget?): Boolean {
        val row = aside.value ?: return false
        aside.value = null
        return row.id.target == on
    }

    /** The screen is scrolled: a row that lies aside goes back, unless a finger is down on one. */
    fun scrolled() {
        if (pull == null) aside.value = null
    }

    /** The screen is drawn again, with every row where it belongs. */
    internal fun reset() {
        pull = null
        aside.value = null
    }
}
