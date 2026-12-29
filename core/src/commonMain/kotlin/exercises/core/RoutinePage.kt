package exercises.core

import kotlin.math.floor

/**
 * The routine's fixed words, the classic app's: what stands on its screen
 * whatever the série, and what a screen reader is told for the buttons that
 * take the tabs' place while a série is live.
 */
object RoutineWords {
    /** The whole routine, in front of its count of holds. The classic app writes it as a word and does not work it out. */
    const val TOTAL_TIME = "2h00"
    const val HOLDS = "holds"
    const val HOLD = "hold"
    const val THIS_CYCLE = "holds this cycle"
    const val LEFT = "left"
    const val MINUTES = "min"

    // On a série's card.
    const val COMPLETE = "Complete"
    const val NOT_STARTED = "Not started"
    const val START = "Start"
    const val RESUME = "Resume"
    const val REDO = "Redo"
    const val SOURCE = "Built from the “Corpo” playlist — @gabriel_om. Every hold is logged to History automatically."

    // While a série is in its player.
    const val PHASE_HOLD = "Hold"
    const val PHASE_REST = "Rest"
    const val UP_NEXT = "Up next"
    const val NOW = "Now"

    // After the last hold of a série.
    const val DONE = "Done."
    /** In front of the name of the série that comes next. */
    const val CONTINUE = "Continue · "
    const val BACK_TO_OVERVIEW = "Back to overview"

    // The bar at the foot of the screen, and what a screen reader is told for it.
    const val SAY_SECTIONS = "Sections"
    const val SAY_CONTROLS = "Routine controls"
    const val SAY_PREVIOUS = "Previous"
    const val SAY_PAUSE = "Pause"
    const val SAY_RESUME = "Resume"
    const val SAY_SKIP = "Skip"
    const val END = "End"
}

/**
 * How a browser draws what the classic app's page asks for, where the page
 * asks for it as a number in a style: the width of a bar's filling and how
 * far the ring has run down. A browser takes such a number only if it can be
 * one, and what it does not take leaves the page as it was. The values on a
 * [RoutinePage] are what the page took, and these say what that looks like.
 */
object Drawn {
    /**
     * A width in hundredths of the bar, as the page takes it, or null if it
     * does not: a width is a number and not below zero.
     */
    fun width(percent: Double): Double? = percent.takeIf { it.isFinite() && it >= 0 }

    /** How far a ring has run down, as the page takes it, or null if it does not: any number will do. */
    fun ring(gone: Double): Double? = gone.takeIf { it.isFinite() }

    /**
     * How much of a bar is filled, from 0 to 1. The filling is as wide as
     * the page took, and the bar cuts off what hangs over. A filling that
     * was given no width is as wide as its bar: so a bar whose width the
     * page did not take is full, and not empty.
     */
    fun filled(width: Double?): Double = if (width == null) 1.0 else minOf(width, 100.0) / 100

    /**
     * The part of the ring that is lit, as two shares of the circle from its
     * top and clockwise: from 0 to 0.4 is the first two fifths.
     *
     * The classic app draws the ring as one dash as long as the circle,
     * followed by a gap as long, and moves that pattern along by what has
     * run down. While a phase runs as it should, the lit part begins at the
     * top and shrinks to nothing. A phase that was stored with more time
     * left than a phase has moves the pattern the other way: then the gap
     * comes first, and the lit part ends at the top.
     *
     * @param gone how far the ring has run down as the page took it, 0 at
     *   the start of a phase and 1 at its end, or null where it took
     *   nothing, which leaves the ring whole
     */
    fun arc(gone: Double?): Arc {
        if (gone == null) return Arc(0.0, 1.0)
        // Where in the pattern the circle begins: the pattern is two circles long.
        val start = gone - 2 * floor(gone / 2)
        return if (start <= 1) Arc(0.0, 1 - start) else Arc(2 - start, 1.0)
    }
}

/** A part of a circle, as two shares of it from its top and clockwise. */
data class Arc(val from: Double, val to: Double)

/**
 * Everything on the Routine screen, ready to draw. It is the screen as the
 * classic app has it: one of three pages, drawn when the classic app draws
 * it and changed in place where the classic app changes it in place, which
 * is the clock of a série as it ticks. Nothing else changes it. So a card
 * says "today" for a série that was finished today until the screen is
 * next drawn, also once midnight has passed, as in the classic app.
 */
sealed interface RoutinePage

/** A série on the overview. */
data class SeriesCard(
    val series: Series,
    /** "Série 2": its name without the blocks that follow it. */
    val title: String,
    /** "Psoas · Hamstrings": the blocks it goes through. */
    val blocks: String,
    /** "20 holds · ~20 min". */
    val meta: String,
    /** It was finished in this cycle: the card is drawn as done, and its button starts it once more. */
    val finished: Boolean,
    /** How wide the page took the filling of its bar, in hundredths of the bar ([Drawn.filled]). */
    val bar: Double?,
    /** "Complete · 5d ago", "7 of 21 holds", or "Not started". */
    val status: String,
    /** Its button carries on where the série stands ([RoutineEngine.resume]). Otherwise it starts the série ([RoutineEngine.start]). */
    val resumes: Boolean,
    /** On that button: [RoutineWords.START], [RoutineWords.RESUME] or [RoutineWords.REDO]. The classic app draws the button of a finished série as a pale one. */
    val action: String,
)

/** The overview: the cycle, and a card for every série. */
data class OverviewPage(
    val name: String,
    /** "2h00 · 80 holds". */
    val total: String,
    val tagline: String,
    /**
     * The holds done in this cycle, as the classic app adds them up: "23".
     * It adds what is stored, so a position that was stored as text is
     * written behind the others and not added to them.
     */
    val cycleHolds: String,
    /** Behind that number: " of 80 holds this cycle". */
    val cycleOf: String,
    /** "1h 15 left". */
    val cycleLeft: String,
    /** The cycle's bar, a piece for every série: how wide the page took each filling ([Drawn.filled]). */
    val segments: List<Double?>,
    val cards: List<SeriesCard>,
) : RoutinePage

/** One figure of the row that says what comes next. */
data class RailItem(
    val exercise: Exercise,
    /** [RoutineWords.NOW] for the hold that is on, and the exercise's name for those after it. */
    val label: String,
    /** "L" or "R" behind that, or null. Behind [RoutineWords.NOW] it is "· L". */
    val side: String?,
    val now: Boolean,
)

/** A série in its player: one hold, the clock, and what comes next. */
data class SeriesPage(
    val series: Series,
    /** "Série 2 · 3/20": the série, and which of its holds this is. */
    val slot: String,
    /** "−17:30": what is left of the série. Changed in place while the clock ticks. */
    val left: String,
    val exercise: Exercise,
    /** "L" or "R" beside the name, or null. */
    val side: String?,
    /** The bar under the figure, which fills as the série goes on: how wide the page took its filling ([Drawn.filled]). Changed in place. */
    val bar: Double?,
    /** How far the ring around the clock has run down, as the page took it ([Drawn.arc]). Changed in place. */
    val ring: Double?,
    /** "0:27". Changed in place. */
    val clock: String,
    /** The phase is a rest: under the clock stands [RoutineWords.PHASE_REST], and otherwise [RoutineWords.PHASE_HOLD]. */
    val resting: Boolean,
    /** The hold that is on and up to five after it. */
    val rail: List<RailItem>,
    /** "5 holds left", beside [RoutineWords.UP_NEXT]. */
    val holdsLeft: String,
) : RoutinePage {
    /** The word under the clock. */
    val phase: String get() = if (resting) RoutineWords.PHASE_REST else RoutineWords.PHASE_HOLD
}

/**
 * The page after the last hold of a série: [RoutineWords.DONE], a line, a
 * button for the série that follows if there is one, and a button back to
 * the overview ([RoutineWords.BACK_TO_OVERVIEW], [RoutineEngine.overview]),
 * which the classic app draws as a pale one where the other button stands
 * above it.
 */
data class DonePage(
    /** "Série 1 complete — 21 holds · 21:00 of work." */
    val line: String,
    /** The série after this one, which the first button starts ([RoutineEngine.start]). Null after the last série, where there is no such button. */
    val next: Series?,
    /** On that button: "Continue · Série 2". */
    val nextWord: String?,
) : RoutinePage

/** What the bar at the foot of the screen holds. */
sealed interface Bar {
    /** What a screen reader is told the bar is. */
    val says: String
}

/** One tab of the bar. */
data class BarTab(val id: String, val label: String, val on: Boolean)

/** The tabs: Exercises, Routine, History. */
data class TabsBar(val tabs: List<BarTab>) : Bar {
    override val says: String get() = RoutineWords.SAY_SECTIONS
}

/**
 * The routine's buttons, which take the tabs' place for as long as a série
 * is live, paused or not: back to the hold before ([RoutineEngine.back]),
 * pause or carry on ([RoutineEngine.playPause]), on to the next hold
 * ([RoutineEngine.skip]), and [RoutineWords.END], which leaves the série
 * ([RoutineEngine.exit]) and brings the tabs back.
 */
data class TransportBar(
    /** The clock runs: the button in the middle pauses. Otherwise it carries on. */
    val running: Boolean,
) : Bar {
    override val says: String get() = RoutineWords.SAY_CONTROLS

    /** What a screen reader is told for the button in the middle. */
    val playPause: String get() = if (running) RoutineWords.SAY_PAUSE else RoutineWords.SAY_RESUME
}
