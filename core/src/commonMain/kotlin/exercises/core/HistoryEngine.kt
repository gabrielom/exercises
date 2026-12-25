package exercises.core

import exercises.core.json.Js
import exercises.core.json.JsTypeError
import exercises.core.json.JsonNull
import exercises.core.json.JsonNumber
import exercises.core.json.JsonObject
import exercises.core.json.JsonValue
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlin.math.ceil
import kotlin.math.floor

/**
 * The History screen: what it shows of the log and of the weight changes,
 * and what a tap on it does. This is the history of the classic app's
 * js/app.js, function for function and word for word, without its HTML.
 * Nothing on the screen is stored: all of it is worked out from the log.
 *
 * The screen is drawn when the classic app draws it ([HistoryPage]), and
 * between two drawings it stays as it is. A tap on what it does not show
 * does nothing. A delete is the exception ([delete]).
 *
 * Only a file that was edited by hand can hold an entry that is no object,
 * or a day that is no text. The classic app stops there and shows nothing
 * at all. Here such an entry is passed over, and such a day goes by the text
 * that JavaScript makes of it.
 *
 * @param language the device's own words for days and numbers
 */
class HistoryEngine(
    private val store: Store,
    private val clock: Clock,
    private val language: Language,
    private val haptics: Haptics,
    private val toast: Toast,
) {
    companion object {
        /** No more days than this are listed. */
        const val MOST_DAYS = 30

        /** The heat map goes back this many weeks at least, so that a new log looks like a calendar as well. */
        const val FEWEST_WEEKS = 5

        /**
         * Up to how many sets a day has the first colour of the heat map and
         * up to how many the second. One tap logs three sets, so these are
         * three and seven exercises.
         */
        private val SETS_STEPS = 11 to 23

        /** The same for weight changes, of which a day has few. */
        private val CHANGES_STEPS = 1 to 3

        private val SERIES = Regex("^Série\\s+(.+)$")
        private val DAY = Calendar.DAY_MS
    }

    private enum class View { LIST, WEIGHTS, SETTINGS }

    private var view = View.LIST
    private var openDay: String? = null
    private var mounted = false

    private val shown = MutableStateFlow<HistoryPage?>(null)

    /** What stands on the screen, or null while another screen shows. */
    val page: StateFlow<HistoryPage?> get() = shown

    // ————— coming and going —————

    /** The screen comes on, or its tab is tapped once more. From another screen it comes on as it was made: the days, and none of them open. */
    internal fun mount() {
        if (!mounted) {
            view = View.LIST
            openDay = null
        }
        mounted = true
        draw()
    }

    /** Another screen comes on. */
    internal fun leave() {
        mounted = false
        shown.value = null
    }

    /** The player that was open over the screen has closed: what was logged in it belongs on the list. */
    internal fun redraw() {
        if (mounted) draw()
    }

    // ————— taps —————

    /** A tap on a day: it opens, and any other closes. A tap on the open one closes it. */
    fun toggleDay(day: String) {
        val days = ((shown.value as? LogPage)?.list as? RecentDays)?.days ?: return
        if (days.none { it.day == day }) return
        openDay = if (openDay == day) null else day
        draw()
    }

    /** A tap on the first tile: from the days to the weight changes, and back. */
    fun toggleWeights() {
        if (shown.value !is LogPage) return
        view = if (view == View.WEIGHTS) View.LIST else View.WEIGHTS
        draw()
    }

    /** The gear. True if Settings came on: the page is put to its top then, which is for whoever draws it to do. */
    fun openSettings(): Boolean {
        val now = shown.value
        if (now == null || now === SettingsPage) return false
        view = View.SETTINGS
        draw()
        return true
    }

    /** The way back out of Settings, to the days. True if it was taken, and the page is put to its top then as well. */
    fun closeSettings(): Boolean {
        if (shown.value !== SettingsPage) return false
        view = View.LIST
        draw()
        return true
    }

    /**
     * Takes away what a row stands for, and offers it back: the message that
     * says so has an Undo. Nothing happens where there is nothing to take
     * away.
     *
     * This is the classic app's one function behind its delete buttons, and
     * like it this asks what is stored and not what the screen shows. What
     * the classic app does then on another screen it does by mistake: it
     * draws History over it. Here that screen stays.
     */
    fun delete(target: HistoryTarget) {
        val matches: (JsonValue) -> Boolean = when (target) {
            is HistoryTarget.Day -> { e -> Js.strictEquals(Js.prop(e, "d"), target.day) }
            is HistoryTarget.OneExercise -> { e -> Js.strictEquals(Js.prop(e, "d"), target.day) && Js.strictEquals(Js.prop(e, "ex"), target.exercise) }
            is HistoryTarget.WeightChange -> { e -> Js.strictEquals(Js.prop(e, "d"), target.day) && Js.strictEquals(Js.prop(e, "ex"), target.exercise) }
        }
        val weights = target is HistoryTarget.WeightChange
        val removed = if (weights) store.deleteWeightChanges(matches) else store.deleteEntries(matches)
        if (removed.isEmpty()) return
        haptics.vibrate(listOf(14))
        // With the last exercise of a day the day goes as well, and is still the open one: it is open when an Undo brings it back.
        if (target is HistoryTarget.Day && openDay == target.day) openDay = null
        redraw()
        val what = when (target) {
            is HistoryTarget.Day -> dayLabel(target.day)
            is HistoryTarget.OneExercise -> nameOf(target.exercise)
            is HistoryTarget.WeightChange -> nameOf(target.exercise)
        }
        toast.say("Deleted · $what") {
            if (weights) store.restoreWeightChanges(removed) else store.restoreEntries(removed)
            redraw()
        }
    }

    // ————— the page —————

    private fun draw() {
        if (view == View.SETTINGS) {
            shown.value = SettingsPage
            return
        }
        val log = store.log().filter { it is JsonObject }
        val weights = store.weightLog().filter { it is JsonObject && !Js.truthy(it["deleted"]) }
        shown.value = try {
            page(log, weights)
        } catch (e: JsTypeError) {
            page(log.filter(::readable), weights.filter(::readable))
        }
    }

    /** False for an entry with something in it that JavaScript can make neither a text nor a number of. */
    private fun readable(e: JsonValue): Boolean = try {
        Js.values(e).forEach(Js::str)
        true
    } catch (none: JsTypeError) {
        false
    }

    private fun page(log: List<JsonValue>, weightLog: List<JsonValue>): HistoryPage {
        val changes = weightChanges(log, weightLog)
        if (log.isEmpty() && changes.isEmpty()) return EmptyHistory

        val byDay = log.groupBy(::dayOf)
        // Days are text and are sorted as text, the newest first.
        val days = byDay.keys.sorted().reversed()
        val weights = view == View.WEIGHTS
        val changeDays = changes.groupBy { it.day }
        val now = clock.nowMs()
        val weekAgo = clock.localDay(now - 6 * DAY)
        val added = changes.fold(0.0) { sum, c -> sum + c.delta }
        val sets = byDay.mapValues { it.value.size }
        val changed = changeDays.mapValues { it.value.size }
        return LogPage(
            added = (if (added >= 0) "+" else "") + Js.str(Js.tenths(added)),
            streak = streak(byDay.keys, now),
            sessions = days.count { it >= weekAgo },
            since = days.lastOrNull()?.let { day -> written(Calendar.day(day)) { language.monthAndYear(it) } },
            // It goes back as far either way, so that it stays as it is when the tile is tapped.
            weeks = heatMap(if (weights) changed else sets, (if (byDay.isEmpty()) changed else sets).keys.minOrNull(), weights, now),
            list = if (weights) WeightChanges(months(changes)) else RecentDays(days.take(MOST_DAYS).map { dayRow(it, byDay.getValue(it), log) }),
        )
    }

    /**
     * Days without a gap, counted back from today in steps of 24 hours. A
     * day on which nothing is logged yet is allowed at the very start, so
     * that the streak still shows on the morning after.
     */
    private fun streak(days: Set<String>, now: Long): Int {
        var at = now
        if (clock.localDay(at) !in days) at -= DAY
        var n = 0
        while (clock.localDay(at) in days) {
            n += 1
            at -= DAY
        }
        return n
    }

    /**
     * Every week from the one of the first day to this one. The squares are
     * steps of 24 hours from this moment, as in the classic app.
     *
     * @param counts what is counted, by day
     * @param first the first day there is, or null while there is none
     */
    private fun heatMap(counts: Map<String, Int>, first: String?, weights: Boolean, now: Long): List<HeatWeek> {
        val today = Calendar.day(clock.localDay(now)) ?: return emptyList()
        // Until Sunday.
        val toCome = 6 - Calendar.weekday(Calendar.dayOfDate(today.year.toLong(), today.month, today.day.toLong()))
        val end = now + toCome * DAY
        val from = if (first == null) now - 34 * DAY else clock.midnight(Calendar.day(first) ?: return emptyList())
        val span = Js.round((end - from) / DAY.toDouble()) + 1
        val weeks = maxOf(FEWEST_WEEKS, ceil(span / 7).toInt())
        val steps = if (weights) CHANGES_STEPS else SETS_STEPS

        var before: String? = null
        return List(weeks) { row ->
            val monday = end - ((weeks - 1 - row) * 7L + 6) * DAY
            val days = List(7) { i ->
                val at = monday + i * DAY
                val day = clock.localDay(at)
                val n = counts[day] ?: 0
                val level = if (n == 0) 0 else if (n <= steps.first) 1 else if (n <= steps.second) 2 else 3
                HeatDay(day, n, level, future = at > now, weights)
            }
            val month = days[0].day.take(7)
            val label = if (month == before) null else monthName(Calendar.monthIndex(days[0].day))
            before = month
            HeatWeek(label, days)
        }
    }

    private fun dayRow(day: String, entries: List<JsonValue>, log: List<JsonValue>): DayRow {
        // The reps are added up as they are stored, and a text among them is joined on.
        val reps = entries.filter(::countsReps).fold<JsonValue, JsonValue>(JsonNumber(0)) { sum, e -> Js.plus(sum, Js.prop(e, "v")) }
        val volume = entries.fold(0.0) { sum, e -> sum + (if (countsReps(e)) Js.num(Js.prop(e, "v")) * weightOf(e) else 0.0) }
        return DayRow(
            day = day,
            label = dayLabel(day),
            meta = sets(entries.size) +
                (if (Js.truthy(reps)) " · ${Js.str(reps)} reps" else "") +
                (if (volume == 0.0 || volume.isNaN()) "" else " · ${language.number(volume)} kg"),
            chips = chips(entries),
            open = if (openDay == day) sections(day, entries, log) else null,
        )
    }

    /**
     * One chip for each thing that a day touched, the busiest first. The
     * séries are one chip together, and it stands in front: "Séries E · F".
     */
    private fun chips(entries: List<JsonValue>): List<String> {
        val tally = LinkedHashMap<String, Int>()
        for (e in entries) groupOf(exerciseOf(e))?.let { tally[it] = (tally[it] ?: 0) + 1 }
        val labels = tally.entries.sortedByDescending { it.value }.map { it.key }
        val series = labels.mapNotNull { SERIES.find(it)?.groupValues?.get(1) }.sorted()
        val rest = labels.filter { SERIES.find(it) == null }
        return when (series.size) {
            0 -> rest
            1 -> listOf("Série ${series[0]}") + rest
            else -> listOf("Séries ${series.joinToString(" · ")}") + rest
        }
    }

    /**
     * The exercises of a day in the order they were trained, under the name
     * of the group they belong to where the day has more than one.
     */
    private fun sections(day: String, entries: List<JsonValue>, log: List<JsonValue>): List<DaySection> {
        val rows = LinkedHashMap<String, ArrayList<ExerciseRow>>()
        // Looked up once and not once for each exercise: the log can be long, and so can a day (SpeedTest).
        val all = log.groupBy(::exerciseKey)
        for ((key, sets) in entries.groupBy(::exerciseKey)) {
            rows.getOrPut(sectionLabel(exerciseOf(sets[0]))) { ArrayList() } += exerciseRow(day, sets, all.getValue(key))
        }
        return rows.map { (label, exercises) -> DaySection(label.takeIf { rows.size > 1 }, exercises) }
    }

    /**
     * @param sets what was logged of one exercise on that day
     * @param ever all that was ever logged of it
     */
    private fun exerciseRow(day: String, sets: List<JsonValue>, ever: List<JsonValue>): ExerciseRow {
        val exercise = Js.prop(sets[0], "ex")
        val reps = sets.filter(::countsReps).map { Js.num(Js.prop(it, "v")) }
        val seconds = sets.filterNot(::countsReps).map { Js.num(Js.prop(it, "v")) }
        val bars = yearOf(day, ever)
        // As high as its share of the heaviest of the six, and never so low that it is hard to see.
        val heaviest = bars.fold(1.0) { most, bar -> maxOf(most, bar.weight?.takeUnless { it.isNaN() } ?: 0.0) }
        val weight = heaviestOf(sets)
        return ExerciseRow(
            day = day,
            exercise = Js.str(exercise),
            name = nameOf(exercise),
            detail = sets(sets.size) +
                (if (reps.isEmpty()) "" else " · ${range(reps) { Js.str(it) }} reps") +
                (if (seconds.isEmpty()) "" else " · ${range(seconds) { Format.time(it) }}"),
            bars = bars.map { bar -> if (bar.weight == null) bar else bar.copy(height = Drawn.width(Js.max(12.0, Js.round(bar.weight / heaviest * 100)))) },
            weight = if (weight == 0.0 || weight.isNaN()) null else "${Js.str(weight)} kg",
        )
    }

    /**
     * The weights of an exercise over the year that ends with a day's month:
     * six bars of two months, each with the weight of the last day in them
     * on which it was trained, up to that day.
     *
     * @param ever all that was ever logged of the exercise
     */
    private fun yearOf(day: String, ever: List<JsonValue>): List<WeightBar> {
        val last = Calendar.monthIndex(day)
        val weights = arrayOfNulls<Double>(6)
        val sessions = ever.groupBy(::dayOf)
        for (on in sessions.keys.sorted()) {
            if (on > day) break
            val back = floor((last - Calendar.monthIndex(on)) / 2)
            if (back in 0.0..5.0) weights[5 - back.toInt()] = heaviestOf(sessions.getValue(on))
        }
        return List(6) { i ->
            val to = last - (5 - i) * 2
            WeightBar("${monthName(to - 1)}–${monthName(to)}", weights[i], height = null)
        }
    }

    // ————— weight changes —————

    private class Change(val exercise: JsonValue?, val from: JsonValue, val to: JsonValue?, val delta: Double, val day: String, val edited: Boolean)

    private class Observation(val e: JsonValue, val weight: JsonValue?, val from: JsonValue?, val edited: Boolean)

    /**
     * Two things say what an exercise weighed at a moment: a weight that was
     * edited, and the weight of a set that was logged. On one line of time a
     * change is wherever two that follow each other differ. So an edit counts
     * by itself, and a set logged at that weight afterwards does not repeat
     * it. An edit knows what it moved from, and can be the first thing known
     * of an exercise. A set can not. The newest change comes first.
     */
    private fun weightChanges(log: List<JsonValue>, weightLog: List<JsonValue>): List<Change> {
        val seen = ArrayList<Observation>()
        for (e in log) Js.prop(e, "w").let { if (Js.truthy(it)) seen += Observation(e, it, null, edited = false) }
        for (e in weightLog) seen += Observation(e, Js.prop(e, "to"), Js.prop(e, "from"), edited = true)
        val last = HashMap<String, JsonValue?>()
        val changes = ArrayList<Change>()
        for (o in Js.sortedByNumber(seen) { Store.time(it.e) }) {
            val exercise = Js.prop(o.e, "ex")
            val id = Js.str(exercise)
            val before = last[id]?.takeUnless { it === JsonNull } ?: o.from
            if (before != null && !Js.strictEquals(before, o.weight)) {
                changes += Change(exercise, before, o.weight, Js.num(o.weight) - Js.num(before), dayOf(o.e), o.edited)
            }
            last[id] = o.weight
        }
        return changes.asReversed()
    }

    private fun months(changes: List<Change>): List<MonthOfChanges> =
        changes.groupBy { it.day.take(7) }.map { (month, list) ->
            MonthOfChanges(written(Calendar.firstOfMonth(month)) { language.wholeMonthAndYear(it) }, list.map(::changeRow))
        }

    private fun changeRow(c: Change): ChangeRow {
        val id = Js.str(c.exercise)
        val ago = ago(c.day)
        return ChangeRow(
            target = if (c.edited) HistoryTarget.WeightChange(c.day, id) else HistoryTarget.OneExercise(c.day, id),
            name = nameOf(c.exercise),
            line = (if (ago == "today") "Today" else ago) + " · " + (groupOf(byId(c.exercise)) ?: ""),
            change = "${Js.str(c.from)} → ${Js.str(c.to)} kg",
            way = if (c.delta > 0) Way.UP else if (c.delta < 0) Way.DOWN else Way.FLAT,
            delta = if (c.delta > 0) "+${Js.str(Js.tenths(c.delta))}" else if (c.delta < 0) Js.str(Js.tenths(c.delta)) else "±0",
        )
    }

    // ————— words —————

    private fun sets(n: Int): String = if (n == 1) "1 set" else "$n sets"

    /** What one set was, for a row that has said how many there were: "30", or "28–30" where they differ. */
    private fun range(values: List<Double>, written: (Double) -> String): String {
        val low = values.reduce(Js::min)
        val high = values.reduce(Js::max)
        return if (low == high) written(low) else "${written(low)}–${written(high)}"
    }

    private fun dayLabel(day: String): String {
        val now = clock.nowMs()
        return when (day) {
            clock.localDay(now) -> "Today"
            clock.localDay(now - DAY) -> "Yesterday"
            else -> written(Calendar.day(day)) { language.weekdayAndDay(it) }
        }
    }

    /** How long ago a day was, from midnight to midnight: "today", "yesterday", "5d ago", "2w ago", "3mo ago". */
    private fun ago(day: String): String {
        val then = Calendar.day(day)?.let(clock::midnight)
        val today = Calendar.day(clock.localDay(clock.nowMs()))?.let(clock::midnight)
        val days = if (then == null || today == null) Double.NaN else Js.round((today - then) / DAY.toDouble())
        return when {
            days <= 0 -> "today"
            days == 1.0 -> "yesterday"
            days < 7 -> Js.str(days) + "d ago"
            days < 30 -> Js.str(Js.round(days / 7)) + "w ago"
            else -> Js.str(Js.round(days / 30)) + "mo ago"
        }
    }

    /** A day in the device's words. What is no day is written as JavaScript writes it. */
    private fun written(day: CalendarDay?, write: (CalendarDay) -> String): String = if (day == null) "Invalid Date" else write(day)

    private fun monthName(index: Double): String = written(Calendar.month(index)) { language.month(it) }

    // ————— the entries of the log —————

    private fun dayOf(e: JsonValue): String = Js.str(Js.prop(e, "d"))

    /** Entries with the same one are of one exercise. */
    private fun exerciseKey(e: JsonValue): Any? = Js.identity(Js.prop(e, "ex"))

    private fun countsReps(e: JsonValue): Boolean = Js.strictEquals(Js.prop(e, "mode"), "reps")

    /** The weight of a set as a number, 0 where it has none. */
    private fun weightOf(e: JsonValue): Double = Js.prop(e, "w").let { if (Js.truthy(it)) Js.num(it) else 0.0 }

    /** The most that some sets weighed, which is no number as soon as one of them weighs none. */
    private fun heaviestOf(sets: List<JsonValue>): Double = sets.fold(0.0) { most, e -> Js.max(most, weightOf(e)) }

    // ————— the catalog —————

    private fun byId(id: JsonValue?): Exercise? = Catalog.byId(Js.str(id))

    private fun exerciseOf(e: JsonValue): Exercise? = byId(Js.prop(e, "ex"))

    /** An exercise's name, and for one that is not in the catalog its id. */
    private fun nameOf(id: JsonValue?): String = nameOf(Js.str(id))

    private fun nameOf(id: String): String = Catalog.byId(id)?.name ?: id

    /** What an exercise belongs to: a série, a block of stretching, or its category. */
    private fun groupOf(ex: Exercise?): String? {
        if (ex == null) return null
        val groups = Catalog.groupsOf(ex.cat)
        return if (groups != null && ex.group != null) groups[ex.group] else Catalog.categories[ex.cat]
    }

    /** The same with what it is for: "Série G · Back & biceps". Nothing for an exercise that is not in the catalog. */
    private fun sectionLabel(ex: Exercise?): String {
        if (ex == null) return ""
        val focus = if (ex.cat == "gym") Catalog.groupFocus[ex.group] else null
        return listOfNotNull(groupOf(ex), focus).joinToString(" · ", transform = ::sentenceCase)
    }

    /** A capital to begin with, and none after it. A letter that stands alone keeps its own: "Série G". */
    private fun sentenceCase(phrase: String): String {
        val words = phrase.split(' ').joinToString(" ") { if (it.length == 1 && it[0].isUpperCase()) it else it.lowercase() }
        return words.take(1).uppercase() + words.drop(1)
    }
}
