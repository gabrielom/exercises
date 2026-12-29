package exercises.core

import exercises.core.json.Js
import exercises.core.json.JsonObject
import exercises.core.json.JsonString
import exercises.core.json.JsonValue

/** The fixed words of Today. They are v2's own: the classic app has nothing like it. */
object TodayWords {
    /** On the chip, and above the entry. */
    const val TODAY = "Today"
    const val SERIES = "Série"
    const val MORE_SERIES = "Séries"
    const val EXERCISES = "exercises"
    const val DONE = "done"
    /** In front of the count once every exercise has a set. */
    const val ALL = "All"
    const val START = "Start"
    const val CONTINUE = "Continue"
    /** Above the weights that are higher than they were this morning. */
    const val WENT_UP = "Went up"
}

/**
 * What stands above the tiles of the Exercises screen: what comes next of the
 * gym programme, and of the Corpo routine. At least one of the two is there.
 */
data class TodayEntry(val plan: TodayPlan?, val corpo: SeriesCard?)

/**
 * What is to be trained of the gym programme today, and how far it has got:
 * one série or more. A tap on it shows its exercises and no others
 * ([Today.open]), and its button starts with the first that is still to do
 * ([Today.start]).
 */
data class TodayPlan(
    /** The séries, in the catalog's order: "e", "f". */
    val series: List<String>,
    /** "Série E", or "Séries E · F". */
    val title: String,
    /** What they are for: "chest & triceps · legs & abs". */
    val about: String,
    /** How many of their exercises have a set today. */
    val done: Int,
    /** How many exercises they have. */
    val of: Int,
    /** "14 exercises" before the first set, then "5 of 14 done", and at last "All 14 done". */
    val status: String,
    /** On the button: [TodayWords.START], or [TodayWords.CONTINUE] once something is done. Null when there is nothing left to do, and then there is no button. */
    val action: String?,
    /** What was done of them today, or null before the first set. */
    val summary: Summary?,
)

/** What was done today of some exercises. */
data class Summary(
    /** "36 sets · 1080 reps · 32,400 kg", as the History screen says it of a day. */
    val line: String,
    /**
     * "1h 52", from the first set to the last. Null where that says nothing:
     * less than a minute, which is sets that were ticked off together, or
     * with a pause of two hours in it, which is more than one session.
     */
    val time: String?,
    /** The weights that are higher than they were this morning, in the order they were changed. */
    val up: List<WeightUp>,
)

/** A weight that went up today. */
data class WeightUp(
    /** The exercise's id. */
    val exercise: String,
    val name: String,
    /** "40 → 42.5 kg". */
    val change: String,
)

/**
 * What to train today, read off the log: the one obvious next thing.
 *
 * The programme has eight séries, and it was made of sessions of two hours
 * that were cut in two. So one day can have one série or two of them, and
 * nobody has to train all eight. That is why nothing here counts from A to
 * H. **What comes next is what usually came next**: of the last three days
 * on which the same séries were trained as on the last one, the days that
 * followed are looked at, and what was trained on most of them is the plan.
 * Someone who trains one série a day gets one, in the order they have made
 * their own, and someone who trains two gets both. Only for a day that is
 * like no day before it does the alphabet say what follows.
 *
 * A série was trained on a day if a third of its exercises were done. Fewer
 * are something that was done beside it.
 *
 * What is begun decides over what is expected: a set of another série makes
 * today a day of that one. And the plan of a day stays the same until
 * midnight, because it is worked out from the days before.
 *
 * Nothing of this is stored. All of it is worked out from the log when it is
 * asked for, like the grid.
 */
class Today(
    private val store: Store,
    private val clock: Clock,
    private val language: Language,
    private val screens: Screens,
    private val routine: RoutineEngine,
    private val player: PlayerEngine,
) {
    companion object {
        private const val GYM = "gym"

        /** A série counts as trained on a day from one in this many of its exercises on, and a série of the routine from one in so many of its holds. */
        private const val ENOUGH = 3

        /** So many of the days like the last one are looked at. */
        private const val LOOKS_BACK = 3

        /** The Corpo routine is offered to whoever has trained one of its séries in this many days. */
        private const val IN_USE_DAYS = 28

        private const val PAUSE_MS = 2 * 60 * 60 * 1000.0
        private const val MINUTE_MS = 60 * 1000.0

        private val SERIES: List<String> = Catalog.gymGroups.keys.toList()
        private val EXERCISES: Map<String, List<Exercise>> = Catalog.exercises.filter { it.cat == GYM }.groupBy { it.group.orEmpty() }

        private fun after(series: String): String = SERIES[(SERIES.indexOf(series) + 1) % SERIES.size]

        /** The routine's série that an exercise is a hold of. None is in two of them. */
        private val SERIES_OF_HOLD: Map<String, String> = Catalog.routine.series.flatMap { s -> s.slots.map { it.ex to s.id } }.toMap()
    }

    /** A day of the log, as far as the gym programme goes. */
    private class GymDay(val day: String) {
        /** What was done of each série, the one that was begun first in front. */
        val done = LinkedHashMap<String, HashSet<String>>()

        /** The séries that were trained, in the order they were begun. */
        val trained: List<String> by lazy { done.filter { (s, exercises) -> exercises.size * ENOUGH >= EXERCISES.getValue(s).size }.keys.toList() }

        /** The same whatever the order: two days are alike if this is equal. */
        val kind: Set<String> by lazy { trained.toSet() }
    }

    /** What was read off a log. Nothing of it changes while the log and the day stay what they are. */
    private class Seen(val log: List<JsonValue>, val today: String) {
        /** The days before today on which a série was trained, the oldest first. */
        val before: List<GymDay>

        /** What was done today, or null before the first set of the programme. */
        val now: GymDay?

        /** How many holds of each of the routine's séries were logged, by day. */
        val holds = HashMap<String, HashMap<String, Int>>()

        init {
            val byDay = HashMap<String, GymDay>()
            for (item in log) {
                val e = item as? JsonObject ?: continue
                val id = (e["ex"] as? JsonString)?.value ?: continue
                val day = (e["d"] as? JsonString)?.value ?: continue
                val ex = Catalog.byId(id) ?: continue
                if (ex.cat == GYM) {
                    byDay.getOrPut(day) { GymDay(day) }.done.getOrPut(ex.group.orEmpty()) { HashSet() } += id
                } else if (Js.truthy(e["routine"])) {
                    val series = SERIES_OF_HOLD[id] ?: continue
                    holds.getOrPut(day) { HashMap() }.let { it[series] = (it[series] ?: 0) + 1 }
                }
            }
            before = byDay.values.filter { it.day < today && it.trained.isNotEmpty() }.sortedBy { it.day }
            now = byDay[today]
        }

        fun done(series: String): Set<String> = now?.done?.get(series).orEmpty()
    }

    private var last: Seen? = null

    /** The log is gone through once, however often the grid asks: the store hands out the same list until something is written. */
    private fun seen(): Seen {
        val log = store.log()
        val today = store.today()
        last?.let { if (it.log === log && it.today == today) return it }
        return Seen(log, today).also { last = it }
    }

    /** What stands above the tiles that show, or null where nothing does: it is there under "All" and in the view of its own. */
    fun entry(): TodayEntry? {
        val where = screens.state.value
        if (where.tab != Screens.EXERCISES || (where.category != Screens.ALL && where.category != Screens.TODAY)) return null
        return TodayEntry(plan(), corpo()).takeIf { it.plan != null || it.corpo != null }
    }

    // ————— the gym programme —————

    /** What to train today. Null for someone who trains with the Corpo routine and has never trained a série of the gym programme. */
    fun plan(): TodayPlan? {
        val series = series() ?: return null
        val exercises = series.flatMap(EXERCISES::getValue)
        val done = series.sumOf { seen().done(it).size }
        val w = TodayWords
        return TodayPlan(
            series = series,
            title = (if (series.size == 1) w.SERIES else w.MORE_SERIES) + " " + series.joinToString(" · ") { it.uppercase() },
            about = series.map { Catalog.groupFocus[it].orEmpty() }.distinct().joinToString(" · "),
            done = done,
            of = exercises.size,
            status = when (done) {
                0 -> "${exercises.size} ${w.EXERCISES}"
                exercises.size -> "${w.ALL} $done ${w.DONE}"
                else -> "$done of ${exercises.size} ${w.DONE}"
            },
            action = when (done) {
                0 -> w.START
                exercises.size -> null
                else -> w.CONTINUE
            },
            summary = summary(exercises.map { it.id }),
        )
    }

    /** A tap on the plan or on the chip: the Exercises screen shows its exercises, under the names of the séries where it has more than one. */
    fun open() {
        if (series() != null) screens.showToday()
    }

    /**
     * The button on the plan: its exercises show, and the player opens on
     * the first of them that has no set today and goes on from there.
     */
    fun start() {
        val all = exercises().map { it.id }
        val at = all.indexOfFirst { id -> seen().now?.done?.values?.any { id in it } != true }
        if (at < 0 || screens.state.value.tab != Screens.EXERCISES) return
        screens.showToday()
        player.open(all, at)
    }

    /** The exercises of the plan, for the grid. */
    internal fun exercises(): List<Exercise> = series().orEmpty().flatMap(EXERCISES::getValue)

    /** The séries of the plan, in the catalog's order, or null where there is none. */
    internal fun series(): List<String>? {
        val seen = seen()
        val begun = seen.now?.done?.keys.orEmpty()
        if (seen.before.isEmpty() && begun.isEmpty() && corpoInUse(seen)) return null
        val expected = expected(seen.before)
        val plan = if (begun.isEmpty() || begun.any { it in expected }) expected else company(begun.first(), seen.before) ?: setOf(begun.first())
        val all = plan + seen.now?.trained.orEmpty()
        return SERIES.filter { it in all }
    }

    /** What follows some days of training. */
    private fun expected(days: List<GymDay>): Set<String> {
        val last = days.lastOrNull() ?: return setOf(SERIES.first())
        // The newest first, so that of two that came as often the later one is taken.
        val came = ArrayList<Set<String>>()
        for (i in days.size - 2 downTo 0) {
            if (days[i].kind == last.kind) came += days[i + 1].kind
            if (came.size == LOOKS_BACK) break
        }
        return came.maxByOrNull { kind -> came.count { it == kind } } ?: afterADayLikeNone(last, days)
    }

    /**
     * No day was like the last one before. The next of the alphabet comes
     * then, with whatever is usually trained beside it, but for what the last
     * day has had already: so of two séries that go together, the one that
     * was left out comes next by itself. For one that was never trained, as
     * many follow as the last day had.
     */
    private fun afterADayLikeNone(last: GymDay, days: List<GymDay>): Set<String> {
        // Where the row ends. With all of them on one day it does not, and they come again.
        val end = last.trained.lastOrNull { after(it) !in last.kind } ?: return last.kind
        val next = after(end)
        company(next, days)?.let { return it - last.kind }
        return generateSequence(next, ::after).take(SERIES.size).filter { it !in last.kind }.take(last.kind.size).toSet()
    }

    /** What was trained together with a série on the last day that had it, itself included. Null if none did. */
    private fun company(series: String, days: List<GymDay>): Set<String>? = days.lastOrNull { series in it.kind }?.kind

    // ————— the Corpo routine —————

    /**
     * The série of the Corpo routine that is next, as the card it has on the
     * Routine screen: one that was begun and left, or else the first that is
     * still to do in this cycle. Null for someone who does not train with the
     * routine these days, and once one was trained today.
     */
    fun corpo(): SeriesCard? {
        val seen = seen()
        if (!corpoInUse(seen)) return null
        val all = Catalog.routine.series
        all.firstOrNull { routine.saved(it) != null && routine.finishedAt(it) == null }?.let { return routine.card(it) }
        if (enoughHolds(seen.holds[seen.today])) return null
        all.firstOrNull { routine.finishedAt(it) == null }?.let { return routine.card(it) }
        // With all of them done the first begins the next cycle, and is no longer one that is complete.
        return routine.card(all.first()).copy(finished = false, bar = 0.0, status = RoutineWords.NOT_STARTED, action = RoutineWords.START)
    }

    /** The button on that card: the Routine screen comes on, and the série begins or goes on. */
    fun startCorpo() {
        if (screens.state.value.tab != Screens.EXERCISES) return
        val card = corpo() ?: return
        screens.show(Screens.ROUTINE)
        if (card.resumes) routine.resume(card.series.id) else routine.start(card.series.id)
    }

    private fun corpoInUse(seen: Seen): Boolean {
        val from = clock.localDay(clock.nowMs() - IN_USE_DAYS * Calendar.DAY_MS)
        return seen.holds.any { (day, holds) -> day >= from && enoughHolds(holds) }
    }

    private fun enoughHolds(holds: Map<String, Int>?): Boolean =
        holds != null && Catalog.routine.series.any { (holds[it.id] ?: 0) * ENOUGH >= it.slots.size }

    // ————— what was done —————

    /** What was done today of some exercises, or null if nothing was. */
    fun summary(ids: List<String>): Summary? {
        val of = ids.toSet()
        val today = store.today()
        val sets = store.log().filter { it is JsonObject && (it["ex"] as? JsonString)?.value in of && Js.strictEquals(it["d"], today) }
        if (sets.isEmpty()) return null
        return Summary(Sets.line(sets, language), time(sets.map(Store::time)), wentUp(of, today))
    }

    private fun time(moments: List<Double>): String? {
        val at = moments.filter { it.isFinite() }.sorted()
        if (at.isEmpty() || at.zipWithNext().any { (one, next) -> next - one >= PAUSE_MS }) return null
        val ms = at.last() - at.first()
        return if (ms < MINUTE_MS) null else Format.left(ms / 1000)
    }

    private fun wentUp(of: Set<String>, today: String): List<WeightUp> = store.liveWeightLog().mapNotNull { change ->
        val id = (Js.prop(change, "ex") as? JsonString)?.value
        val from = Js.prop(change, "from")
        val to = Js.prop(change, "to")
        if (id == null || id !in of || !Js.strictEquals(Js.prop(change, "d"), today) || !Js.greaterThan(to, from)) null
        else WeightUp(id, Catalog.byId(id)?.name ?: id, "${Js.str(from)} → ${Js.str(to)} ${PlayerWords.KG}")
    }
}
