package exercises.core

import exercises.core.json.Js
import exercises.core.json.JsTypeError
import exercises.core.json.JsonBool
import exercises.core.json.JsonNull
import exercises.core.json.JsonNumber
import exercises.core.json.JsonObject
import exercises.core.json.JsonValue
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.truncate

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
    /** Settings, which are a page of this screen: what stands on it, and what its buttons do. */
    val settings: Settings = Settings(store, clock, language, toast, Theme(store, toast)),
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

    /** The day that a link led to ([openAt]). It has a row for as long as the screen is there, however old it is. */
    private var linked: String? = null

    /** That day as well, until the screen has been drawn with it once. */
    private var goTo: String? = null
    private var mounted = false

    private val shown = MutableStateFlow<HistoryPage?>(null)
    private val lifted = MutableStateFlow<ExerciseSheet?>(null)

    init {
        settings.shown = { shown.value as? SettingsPage }
        settings.redraw = ::redraw
    }

    /** What stands on the screen, or null while another screen shows. */
    val page: StateFlow<HistoryPage?> get() = shown

    /** The sheet of an exercise, which lies over the screen and everything else but the player, or null. */
    val sheet: StateFlow<ExerciseSheet?> get() = lifted

    /** The row that is being swiped aside or lies there, with its delete button uncovered. */
    val swipe = Swipe()

    /** Called when the sheet has come on or gone, for whoever keeps count of what lies on top ([WayBack]). */
    internal var comeOrGone: () -> Unit = {}

    /** Opens the player on one of some exercises, for [openExercise]. */
    internal var openPlayer: (list: List<String>, index: Int) -> Unit = { _, _ -> }

    /** What of this screen lies over the screens right now, with what takes it away ([PlayerEngine.over]). */
    internal fun over(): List<Layer> = if (lifted.value == null) emptyList() else listOf(Layer("sheet") { closeSheet() })

    // ————— coming and going —————

    /** The screen comes on, or its tab is tapped once more. From another screen it comes on as it was made: the days, and none of them open. */
    internal fun mount() {
        if (!mounted) {
            view = View.LIST
            openDay = null
            linked = null
        }
        mounted = true
        draw()
    }

    /** Another screen comes on. */
    internal fun leave() {
        mounted = false
        shown.value = null
        swipe.reset()
    }

    /** The player that was open over the screen has closed: what was logged in it belongs on the list. */
    internal fun redraw() {
        if (mounted) draw()
    }

    // ————— taps —————

    /** A tap on a day: it opens, and any other closes. A tap on the open one closes it. A day that lies aside goes back at a tap and does no more. */
    fun toggleDay(day: String) {
        val days = ((shown.value as? LogPage)?.list as? RecentDays)?.days ?: return
        if (days.none { it.day == day }) return
        if (swipe.tap(HistoryTarget.Day(day))) return
        openDay = if (openDay == day) null else day
        draw()
    }

    /**
     * A link to one day: the screen stands on its days with that one open,
     * and the page says which it is, so that it can be scrolled to
     * ([LogPage.goTo]). The classic app shows the last thirty days on which
     * something was logged. An older one stands below them after this, until
     * another screen comes on. A day without a set opens nothing.
     */
    internal fun openAt(day: String) {
        if (!mounted || store.log().none { it is JsonObject && isOf(it, day) }) return
        view = View.LIST
        openDay = day
        linked = day
        goTo = day
        draw()
        goTo = null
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
        if (now == null || now is SettingsPage) return false
        view = View.SETTINGS
        draw()
        return true
    }

    /** The way back out of Settings, to the days. True if it was taken, and the page is put to its top then as well. */
    fun closeSettings(): Boolean {
        if (shown.value !is SettingsPage) return false
        view = View.LIST
        draw()
        return true
    }

    /** A tap on an exercise of the open day lifts it out of the list ([ExerciseSheet]). One that lies aside goes back at a tap and does no more. */
    fun openSheet(day: String, exercise: String) {
        if (lifted.value != null) return
        val open = ((shown.value as? LogPage)?.list as? RecentDays)?.days?.firstOrNull { it.day == day }?.open ?: return
        if (open.none { section -> section.exercises.any { it.exercise == exercise } }) return
        if (swipe.tap(HistoryTarget.OneExercise(day, exercise))) return
        // The screen can be older than the log. Where nothing of the exercise is left on that day, nothing opens.
        lifted.value = sheetOf(day, exercise) ?: return
        comeOrGone()
    }

    /** The sheet's cross, a tap beside its card, Escape, and Back. True if it was open. */
    fun closeSheet(): Boolean {
        if (lifted.value == null) return false
        lifted.value = null
        comeOrGone()
        return true
    }

    /**
     * "Open exercise" on the sheet: the player comes on in the sheet's
     * place, with all that was trained that day to go through. What is not
     * in the catalog is left out, which the player could not show.
     */
    fun openExercise() {
        val now = lifted.value ?: return
        val list = store.log().filter { isOf(it, now.day) }.map { Js.str(Js.prop(it, "ex")) }.distinct().filter { Catalog.byId(it) != null }
        // One takes the other's place, and whoever counts the layers is told once.
        lifted.value = null
        if (now.known && list.isNotEmpty()) openPlayer(list, maxOf(0, list.indexOf(now.exercise)))
        comeOrGone()
    }

    /** The bin on the sheet: it closes, and what it showed is deleted as the row's own button would ([delete]). */
    fun deleteSheet() {
        val now = lifted.value ?: return
        closeSheet()
        delete(now.target)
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
            is HistoryTarget.Day -> { e -> isOf(e, target.day) }
            is HistoryTarget.OneExercise -> { e -> isOf(e, target.day, target.exercise) }
            is HistoryTarget.WeightChange -> { e -> isOf(e, target.day, target.exercise) }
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
        swipe.reset()
        if (view == View.SETTINGS) {
            shown.value = settings.draw()
            return
        }
        settings.left()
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
            weeks = heatMap(if (weights) changed else sets, (if (byDay.isEmpty()) changed else sets).keys.min(), weights, now),
            list = if (weights) WeightChanges(months(changes)) else RecentDays(recent(days).map { dayRow(it, byDay.getValue(it), log) }),
            inARow = weeksInARow(byDay.keys, now).takeIf { it >= 2 }?.let { "$it ${HistoryWords.WEEKS_IN_A_ROW}" },
            goTo = goTo,
        )
    }

    /** The days that have a row: the last thirty, and an older one that a link led to. */
    private fun recent(days: List<String>): List<String> {
        val last = days.take(MOST_DAYS)
        val older = linked?.takeIf { it in days && it !in last }
        return if (older == null) last else last + older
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
     * Weeks without a gap, counted back from this one, or from the last one
     * for as long as nothing is logged in this. They go from Monday to
     * Sunday like the rows of the heat map, and by the calendar: a week has
     * no hour that a change of the clocks could take away.
     */
    private fun weeksInARow(days: Set<String>, now: Long): Int {
        fun week(day: String): Long? = Calendar.day(day)?.let { Calendar.weekOf(Calendar.dayOfDate(it.year.toLong(), it.month, it.day.toLong())) }
        val trained = days.mapNotNullTo(HashSet(), ::week)
        var at = week(clock.localDay(now)) ?: return 0
        if (at !in trained) at -= 1
        var n = 0
        while (at in trained) {
            n += 1
            at -= 1
        }
        return n
    }

    /**
     * Every week from the one of the first day to this one. The squares are
     * steps of 24 hours from this moment, as in the classic app.
     *
     * @param counts what is counted, by day
     * @param first the first day there is
     */
    private fun heatMap(counts: Map<String, Int>, first: String, weights: Boolean, now: Long): List<HeatWeek> {
        val today = Calendar.day(clock.localDay(now)) ?: return emptyList()
        // Until Sunday.
        val toCome = 6 - Calendar.weekday(Calendar.dayOfDate(today.year.toLong(), today.month, today.day.toLong()))
        val end = now + toCome * DAY
        val from = clock.midnight(Calendar.day(first) ?: return emptyList())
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
        return DayRow(
            day = day,
            label = dayLabel(day),
            meta = Sets.line(entries, language),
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
        val ids = Ids()
        // Looked up once and not once for each exercise: the log can be long, and so can a day (SpeedTest).
        val all = log.groupBy(::exerciseKey)
        for ((key, sets) in entries.groupBy(::exerciseKey)) {
            rows.getOrPut(sectionLabel(exerciseOf(sets[0]))) { ArrayList() } += exerciseRow(ids, day, sets, all.getValue(key))
        }
        return rows.map { (label, exercises) -> DaySection(label.takeIf { rows.size > 1 }, exercises) }
    }

    /**
     * @param sets what was logged of one exercise on that day
     * @param ever all that was ever logged of it
     */
    private fun exerciseRow(ids: Ids, day: String, sets: List<JsonValue>, ever: List<JsonValue>): ExerciseRow {
        val exercise = Js.prop(sets[0], "ex")
        val reps = sets.filter(Sets::countsReps).map { Js.num(Js.prop(it, "v")) }
        val seconds = sets.filterNot(Sets::countsReps).map { Js.num(Js.prop(it, "v")) }
        val bars = yearOf(day, ever)
        // As high as its share of the heaviest of the six, and never so low that it is hard to see.
        val heaviest = bars.fold(1.0) { most, bar -> maxOf(most, bar.weight?.takeUnless { it.isNaN() } ?: 0.0) }
        val weight = Sets.heaviestOf(sets)
        return ExerciseRow(
            id = ids.of(HistoryTarget.OneExercise(day, Js.str(exercise))),
            day = day,
            exercise = Js.str(exercise),
            name = nameOf(exercise),
            detail = Sets.count(sets.size) +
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
            if (back in 0.0..5.0) weights[5 - back.toInt()] = Sets.heaviestOf(sessions.getValue(on))
        }
        return List(6) { i ->
            val to = last - (5 - i) * 2
            WeightBar("${monthName(to - 1)}–${monthName(to)}", monthName(to), weights[i], height = null)
        }
    }

    // ————— the sheet of an exercise —————

    /** Null where nothing of the exercise is logged on that day. */
    private fun sheetOf(day: String, exercise: String): ExerciseSheet? {
        val ever = store.log().filter { Js.strictEquals(Js.prop(it, "ex"), exercise) }
        val sets = ever.filter { isOf(it, day) }
        if (sets.isEmpty()) return null
        val ex = Catalog.byId(exercise)
        val reps = sets.filter(Sets::countsReps).map { Js.prop(it, "v") }
        val seconds = sets.filterNot(Sets::countsReps).map { Js.prop(it, "v") }
        val volume = Sets.volume(sets)
        val heaviest = Sets.heaviestOf(sets)
        val weights = sets.map { Js.prop(it, "w") }.filter(Js::truthy).map { Js.num(it) }
        return ExerciseSheet(
            day = day,
            exercise = exercise,
            name = nameOf(exercise),
            chip = listOfNotNull(groupOf(ex), ago(day)).joinToString(" · "),
            about = if (ex == null) "" else listOfNotNull(ex.pt, if (ex.cat == "gym") Catalog.groupFocus[ex.group] else groupOf(ex)).filter { it.isNotEmpty() }.joinToString(" · "),
            totals = listOfNotNull(
                SheetTotal("${sets.size}×", "sets"),
                // Added up as they are stored, like the reps of a day.
                if (reps.isNotEmpty()) SheetTotal(Js.str(Sets.total(reps)), "reps") else SheetTotal(Format.time(Sets.total(seconds)), "time"),
                if (volume != 0.0 && !volume.isNaN()) SheetTotal(language.number(volume), "kg total")
                else if (heaviest != 0.0 && !heaviest.isNaN()) SheetTotal(Js.str(heaviest), "kg")
                else null,
            ),
            // Sets of both kinds happen only where the exercise was changed from one to the other that day, and then only the reps are said.
            sets = if (reps.isNotEmpty()) reps.joinToString(" · ") { Js.str(it) } else seconds.joinToString(" · ") { Format.time(it) },
            reps = reps.isNotEmpty(),
            weight = if (weights.isEmpty()) null else range(weights) { Js.str(it) } + " kg",
            times = sets.map { timeOf(it) }.distinct().joinToString(", "),
            bars = sheetBars(yearOf(day, ever)),
            known = ex != null,
        )
    }

    /** What the clock on the wall read when a set was logged. A moment that is stored as a text is no moment here. */
    private fun timeOf(e: JsonValue): String {
        val t = Js.prop(e, "t")
        val ms = if (t is JsonNumber || t === JsonNull || t is JsonBool) truncate(Js.num(t)) else Double.NaN
        // JavaScript's calendar ends there.
        return if (abs(ms) <= 8.64e15) clock.localTime(ms.toLong()) else "NaN:NaN"
    }

    private fun sheetBars(year: List<WeightBar>): List<SheetBar> {
        val weights = year.map { bar -> bar.weight?.takeUnless { it == 0.0 || it.isNaN() } }
        val seen = weights.filterNotNull()
        if (seen.isEmpty()) return emptyList()
        val most = seen.max()
        val least = seen.min()
        val last = weights.indexOfLast { it != null }
        return year.mapIndexed { i, bar ->
            val weight = weights[i]
            SheetBar(
                month = bar.month,
                value = if (weight == null) HistoryWords.NO_WEIGHT else Js.str(weight),
                height = weight?.let { Drawn.width(if (most == least) 100.0 else Js.round(45 + 55 * ((it - least) / (most - least)))) },
                none = weight == null,
                now = i == last,
                title = "${bar.period} · " + (if (weight == null) "no sets" else "${Js.str(weight)} kg"),
            )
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

    private fun months(changes: List<Change>): List<MonthOfChanges> {
        val ids = Ids()
        return changes.groupBy { it.day.take(7) }.map { (month, list) ->
            MonthOfChanges(written(Calendar.firstOfMonth(month)) { language.wholeMonthAndYear(it) }, list.map { changeRow(ids, it) })
        }
    }

    private fun changeRow(ids: Ids, c: Change): ChangeRow {
        val exercise = Js.str(c.exercise)
        val ago = ago(c.day)
        return ChangeRow(
            id = ids.of(if (c.edited) HistoryTarget.WeightChange(c.day, exercise) else HistoryTarget.OneExercise(c.day, exercise)),
            name = nameOf(c.exercise),
            line = (if (ago == "today") "Today" else ago) + " · " + (groupOf(byId(c.exercise)) ?: ""),
            change = "${Js.str(c.from)} → ${Js.str(c.to)} kg",
            way = if (c.delta > 0) Way.UP else if (c.delta < 0) Way.DOWN else Way.FLAT,
            delta = if (c.delta > 0) "+${Js.str(Js.tenths(c.delta))}" else if (c.delta < 0) Js.str(Js.tenths(c.delta)) else "±0",
        )
    }

    /** Hands out the ids of a list's rows, from the top. */
    private class Ids {
        private val above = HashMap<HistoryTarget, Int>()

        fun of(target: HistoryTarget): RowId {
            val nth = above[target] ?: 0
            above[target] = nth + 1
            return RowId(target, nth)
        }
    }

    // ————— words —————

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

    /** Was it logged on this day, and of this exercise? The day and the id are the text they are stored as. */
    private fun isOf(e: JsonValue, day: String, exercise: String? = null): Boolean =
        Js.strictEquals(Js.prop(e, "d"), day) && (exercise == null || Js.strictEquals(Js.prop(e, "ex"), exercise))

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
