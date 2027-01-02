package exercises.core

import exercises.core.json.Js

/**
 * The fixed words of the History screen, the classic app's: what stands on
 * it whatever was logged, and what a screen reader is told for its buttons.
 */
object HistoryWords {
    const val TITLE = "History"
    const val SAY_THEME = "Toggle theme"
    const val SAY_SETTINGS = "Settings"

    // The three tiles.
    const val WEIGHTS_TILE = "kg · weight changes"
    const val STREAK_TILE = "day streak"
    const val SESSIONS_TILE = "sessions this week"

    // The heat map.
    /** In front of the month of the first day that was logged. */
    const val SINCE = "Since "
    /** In its place while no set is logged. */
    const val LAST_WEEKS = "Last 5 weeks"
    const val LESS = "less"
    const val MORE = "more"
    /** Above its seven columns. */
    val WEEKDAYS = listOf("M", "T", "W", "T", "F", "S", "S")

    // Above the list, and in its place where it is empty. [DONE] is set in bold.
    const val RECENT = "Recent"
    const val WEIGHT_CHANGES = "Weight changes"
    const val NO_SETS_TAP = "No sets logged yet — tap "
    const val NO_SETS_TO_START = " on an exercise to start a session."
    const val NO_CHANGES = "No weight changes recorded yet."

    // With no set logged and no weight changed: a line, and one below it. [DONE] is set in bold.
    const val NOTHING = "No sets logged yet."
    const val NOTHING_TAP = "Open any exercise and tap "
    const val NOTHING_OR = ", or run the Corpo routine."
    const val DONE = "Done"

    /** What a screen reader is told for the button that a row shows when it is swiped aside. */
    const val SAY_DELETE = "Delete"

    /** Behind their number, beside the heat map ([LogPage.inARow]). */
    const val WEEKS_IN_A_ROW = "weeks in a row"

    // The sheet of an exercise ([ExerciseSheet]). Its sets stand on a line: "Logged 30 · 30 reps at 40 kg — 9:12, 9:19".
    const val LOGGED = "Logged "
    const val REPS = " reps"
    const val AT = " at "
    const val WHEN = " — "
    /** In place of the weight above a pair of months without sets. */
    const val NO_WEIGHT = "·"
    const val OPEN_EXERCISE = "Open exercise"
    const val SAY_CLOSE_SHEET = "Close"
    const val SAY_DELETE_SETS = "Delete these sets"
}

/**
 * Everything on the History screen, ready to draw. It is the screen as the
 * classic app has it, and it is drawn when the classic app draws it: at a
 * tap on the tab, at a tap on anything that changes what the screen shows,
 * after a delete and its Undo, and when the player that was open over it
 * closes. Until the cutover it is drawn once more than that: when the app
 * comes back into view and finds that the classic app has logged something
 * ([App.back]).
 *
 * Nothing else changes it. "Today" stays "Today" until the screen is drawn
 * again, also once midnight has passed, as in the classic app.
 */
sealed interface HistoryPage

/** Nothing was ever logged and no weight was changed: the head of the screen, and the two lines of [HistoryWords.NOTHING]. */
data object EmptyHistory : HistoryPage

/** The three tiles, the heat map and a list, which the first tile switches between days and weight changes. */
class LogPage(
    /** "+12.5": what all weight changes add up to, in kilograms. The tile is a button ([HistoryEngine.toggleWeights]). */
    val added: String,
    /** How many days without a gap up to today, or up to yesterday while nothing is logged today. */
    val streak: Int,
    /** On how many of the last seven days something was logged. */
    val sessions: Int,
    /** "Aug 2026", behind [HistoryWords.SINCE], or null where [HistoryWords.LAST_WEEKS] stands instead. */
    val since: String?,
    /**
     * The heat map, from the oldest week to this one: five weeks at least.
     * The classic app shows five at a time and opens on the newest.
     *
     * There is none at all where the first day that was logged is no day,
     * which only a file that was edited by hand can bring.
     */
    val weeks: List<HeatWeek>,
    val list: HistoryList,
    /**
     * "13 weeks in a row", for a place beside the heat map: weeks in which
     * something was logged, without a gap up to this one or up to the last.
     * Null for fewer than two, and nothing is ever said of a row that has
     * ended. The classic app has no such line.
     */
    val inARow: String? = null,
    /** The day that a link has just led to ([HistoryEngine.openAt]), for the screen to be scrolled to. Null on every other drawing. */
    val goTo: String? = null,
) : HistoryPage {
    /** The first tile is on: the heat map counts weight changes, and so does the list. */
    val showsWeights: Boolean get() = list is WeightChanges
}

/** One week of the heat map, from Monday to Sunday. */
class HeatWeek(
    /** "Aug", beside the first week that begins in a month. Null beside the others. */
    val label: String?,
    val days: List<HeatDay>,
)

/** One square of the heat map. */
class HeatDay(
    /** "2026-08-03". */
    val day: String,
    /** How many sets were logged that day, or how many weights changed. */
    val count: Int,
    /** How strongly it is coloured, from 0 for nothing to 3. */
    val level: Int,
    /** It is still to come: the classic app draws it pale. */
    val future: Boolean,
    private val weights: Boolean,
) {
    /** What it stands for, in words: "2026-08-03 · 3 sets". The classic app shows it to a mouse that rests on the square. */
    val title: String get() = "$day · $count " + (if (!weights) "sets" else if (count == 1) "change" else "changes")
}

/** What stands under the heat map. */
sealed interface HistoryList

/** Under [HistoryWords.RECENT]: the last days on which something was logged, thirty at most, the newest first. Empty while weights were changed and nothing was logged. */
class RecentDays(val days: List<DayRow>) : HistoryList

/** Under [HistoryWords.WEIGHT_CHANGES]: every weight change, the newest first, and month by month. */
class WeightChanges(val months: List<MonthOfChanges>) : HistoryList

/** A day of the list. */
data class DayRow(
    /** The day as it is stored, which is also what a tap on the row hands back ([HistoryEngine.toggleDay]). */
    val day: String,
    /** "Today", "Yesterday", or "Fri, Dec 25". */
    val label: String,
    /** "9 sets · 270 reps · 2,700 kg". */
    val meta: String,
    /** What was trained: "Série A", "Hamstrings". On one line where the day is closed, as many as fit ([Chips]), and all of them where it is open. */
    val chips: List<String>,
    /** The exercises of the day, or null while it is closed. One day is open at a time. */
    val open: List<DaySection>?,
) {
    /** The row of an open day stays where it is and has no delete button. */
    val id: RowId get() = RowId(HistoryTarget.Day(day))
}

/** The exercises of a day that belong together: a série, a block of stretching. */
data class DaySection(
    /** "Série G · Back & biceps", or null where the whole day belongs to one group and nothing stands above it. */
    val label: String?,
    val exercises: List<ExerciseRow>,
)

/** One exercise of an open day. */
data class ExerciseRow(
    val id: RowId,
    val day: String,
    /** The exercise's id, as text. */
    val exercise: String,
    val name: String,
    /** "3 sets · 28–30 reps". */
    val detail: String,
    /** A year of weights that ends with this day's month: six bars of two months each, the newest last. */
    val bars: List<WeightBar>,
    /** "42.5 kg", or null for an exercise that has no weight. */
    val weight: String?,
)

/** Two months of an exercise. */
data class WeightBar(
    /** "Nov–Dec". */
    val period: String,
    /** "Dec", the later of the two. */
    val month: String,
    /** The weight of the last day in them that it was trained, or null where it was not trained at all. Then the classic app draws a short pale stub. */
    val weight: Double?,
    /** How high the bar stands, in hundredths: the page took this height. Null where it took none, which leaves a bar without a height, and that is nothing to see. */
    val height: Double?,
) {
    /** "Nov–Dec · 40 kg". The classic app shows it to a mouse that rests on the bar. */
    val title: String get() = "$period · " + (if (weight == null) "no sets" else Js.str(weight) + " kg")
}

/**
 * One exercise of a day, lifted out of the list as a card of its own: what
 * was logged, when, and where its weight has gone over the year. The day
 * stays open under it. It is drawn once, as it opens, and says what it said
 * then until it is closed.
 */
data class ExerciseSheet(
    val day: String,
    /** The exercise's id, as text. */
    val exercise: String,
    /** What it is called, and what a screen reader is told that the card is. */
    val name: String,
    /** "Série G · 2d ago", over the figure. */
    val chip: String,
    /** Under the name: what the exercise is called in Portuguese, which is how the gym knows it, and what it works. Empty for one that is not in the catalog. */
    val about: String,
    /** Two or three numbers with what they count: "3×" sets, "90" reps or "1:30" time, "2,700" kg total or "40" kg. */
    val totals: List<SheetTotal>,
    /** Every set by itself: "30 · 30 · 28", or "1:00 · 0:45". */
    val sets: String,
    /** They are reps ([HistoryWords.REPS]), and not times. */
    val reps: Boolean,
    /** "40 kg" or "37.5–40 kg", or null where none of the sets had a weight. */
    val weight: String?,
    /** When they were logged: "9:12, 9:19". Sets that one tap logged share a time, and it stands there once. */
    val times: String,
    /** The six bars of the row once more, large enough to read. None at all for an exercise that had no weight all year. */
    val bars: List<SheetBar>,
    /** It is in the catalog, so there is a figure of it and the player can open it. */
    val known: Boolean,
) {
    val target: HistoryTarget get() = HistoryTarget.OneExercise(day, exercise)
}

/** "90" and "reps". */
data class SheetTotal(val value: String, val label: String)

/** Two months of an exercise on its sheet. */
data class SheetBar(
    /** "Dec", under the bar: the later of the two months. */
    val month: String,
    /** "40", over the bar, or [HistoryWords.NO_WEIGHT]. */
    val value: String,
    /** How high the bar stands, in hundredths: the lightest of the year at 45 and the heaviest at 100, so that a small climb can be seen. Null where there was no weight, or where the page took no height. */
    val height: Double?,
    /** There was no weight in these months, and a short pale stub stands there. */
    val none: Boolean,
    /** The last pair of months with a weight, which has the full colour. */
    val now: Boolean,
    /** "Nov–Dec · 40 kg". The classic app shows it to a mouse that rests on the bar. */
    val title: String,
)

/** The weight changes of a month, or a part of them: a month stands once, where its newest change comes. */
data class MonthOfChanges(
    /** "December 2026". */
    val title: String,
    val changes: List<ChangeRow>,
)

/** One weight change. */
data class ChangeRow(
    /** Its delete button takes away the record of the change where the weight was edited, and that day's sets of the exercise where the change is read off the sets. */
    val id: RowId,
    val name: String,
    /** "Today · Série A". */
    val line: String,
    /** "40 → 42.5 kg". */
    val change: String,
    val way: Way,
    /** "+2.5", "-5" or "±0". */
    val delta: String,
)

/** Which way a weight went. */
enum class Way { UP, DOWN, FLAT }

/**
 * A row of the list that can be swiped aside, and which one: no two rows of
 * a page have the same.
 */
data class RowId(
    val target: HistoryTarget,
    /** Of several rows about the same thing, how many stand above this one. An exercise whose sets of one day show two changes of its weight has two, and either's button takes both away. */
    val nth: Int = 0,
)

/** What a row's delete button takes away ([HistoryEngine.delete]). */
sealed interface HistoryTarget {
    /** Everything that was logged on a day. */
    data class Day(val day: String) : HistoryTarget

    /** The sets of one exercise on a day. */
    data class OneExercise(val day: String, val exercise: String) : HistoryTarget

    /** The record that an exercise's weight was changed on a day. No set goes with it. */
    data class WeightChange(val day: String, val exercise: String) : HistoryTarget
}

/**
 * Which chips of a closed day are shown: `fitChips` of the classic app's
 * js/app.js. The row stays one line. Where the chips need more room than
 * they have, they are dropped off the end until the rest fits together with
 * one that says "…".
 */
object Chips {
    /** The space between two chips, in the classic app's pixels. */
    const val GAP = 4.0

    /** The chip that stands for those that were dropped. */
    const val MORE = "…"

    /**
     * How many chips show, from the first. If that is not all of them,
     * [MORE] stands behind them.
     *
     * @param widths how wide each chip is, as a browser measures it for the
     *   classic app (`offsetWidth`): in whole pixels, and none wider than
     *   [room], because a chip that is too long for the row is cut short
     * @param more how wide the chip with [MORE] is, measured in the same way
     * @param room how wide the row lets them all be together. Nothing is
     *   dropped where that is nothing, which is a row that is not laid out.
     * @param gap the space between two chips
     */
    fun shown(widths: List<Double>, more: Double, room: Double, gap: Double = GAP): Int {
        if (room == 0.0) return widths.size
        var used = 0.0
        for ((i, width) in widths.withIndex()) {
            val with = used + width + (if (i > 0) gap else 0.0)
            // Behind every chip but the last there has to be room for the one that says there are more.
            if (with + (if (i < widths.size - 1) gap + more else 0.0) > room) return i
            used = with
        }
        return widths.size
    }
}
