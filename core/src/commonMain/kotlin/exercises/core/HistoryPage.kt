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

/** Settings, which are a page of this screen. What stands on it is not part of the core yet. */
data object SettingsPage : HistoryPage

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
    /** What the row's delete button takes away. The row of an open day has none. */
    val target: HistoryTarget get() = HistoryTarget.Day(day)
}

/** The exercises of a day that belong together: a série, a block of stretching. */
data class DaySection(
    /** "Série G · Back & biceps", or null where the whole day belongs to one group and nothing stands above it. */
    val label: String?,
    val exercises: List<ExerciseRow>,
)

/** One exercise of an open day. */
data class ExerciseRow(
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
) {
    val target: HistoryTarget get() = HistoryTarget.OneExercise(day, exercise)
}

/** Two months of an exercise. */
data class WeightBar(
    /** "Nov–Dec". */
    val period: String,
    /** The weight of the last day in them that it was trained, or null where it was not trained at all. Then the classic app draws a short pale stub. */
    val weight: Double?,
    /** How high the bar stands, in hundredths: the page took this height. Null where it took none, which leaves a bar without a height, and that is nothing to see. */
    val height: Double?,
) {
    /** "Nov–Dec · 40 kg". The classic app shows it to a mouse that rests on the bar. */
    val title: String get() = "$period · " + (if (weight == null) "no sets" else Js.str(weight) + " kg")
}

/** The weight changes of a month, or a part of them: a month stands once, where its newest change comes. */
data class MonthOfChanges(
    /** "December 2026". */
    val title: String,
    val changes: List<ChangeRow>,
)

/** One weight change. */
data class ChangeRow(
    /** What its delete button takes away: the record of the change where the weight was edited, and that day's sets of the exercise where the change is read off the sets. */
    val target: HistoryTarget,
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
     * @param widths how wide each chip is
     * @param more how wide the chip with [MORE] is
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
