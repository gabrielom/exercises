package exercises.core

import exercises.core.json.Js
import exercises.core.json.JsonNumber
import exercises.core.json.JsonString

/** One chip of a filter bar. */
class Chip(val id: String, val label: String, val on: Boolean)

/**
 * What the grid is made of, in order: tiles, and above the tiles of each
 * sub-group its name while all sub-groups of a category show.
 */
sealed interface Cell

class GroupHead(val label: String) : Cell

class Tile(
    val exercise: Exercise,
    /** A set of it was logged today: the tick is on, and a tap on the tick takes today's sets back off. */
    val logged: Boolean,
    /** "40 kg ·", or null where no weight shows: an exercise that has none, or a weight of 0. */
    val weight: String?,
    /** The rest of the line under the name: "3 × 30 reps · per side", "⏱ 1:00". */
    val prescription: String,
) : Cell

/**
 * The Exercises screen: its two filter bars, the tiles that follow from
 * them, and what a tap on a tile does. This is the grid of the classic app's
 * js/app.js, without its HTML.
 *
 * What the classic app does not have is the view of what is to be trained
 * today, which [today] works out: a chip of its own brings it on
 * ([todayChip]), and what stands above the tiles there and under "All" is
 * [Today.entry]. Without one the screen is the classic app's.
 *
 * Everything is worked out when it is asked for, from what is stored at that
 * moment. A screen asks again when [Screens.state] or [Store.revision]
 * changes, and when the day does, because a tick is about today.
 */
class Grid(
    private val screens: Screens,
    private val store: Store,
    private val rules: Rules,
    private val player: PlayerEngine,
    private val today: Today? = null,
) {
    companion object {
        const val ALL_CATEGORIES = "All"
        const val ALL_GROUPS = "All groups"

        private val ONE = JsonNumber(1.0)
    }

    private val where: ScreensState get() = screens.state.value

    /** The first bar: "All", and every category. */
    fun categories(): List<Chip> {
        val chosen = where.category
        return listOf(Chip(Screens.ALL, ALL_CATEGORIES, chosen == Screens.ALL)) +
            Catalog.categories.map { (id, label) -> Chip(id, label, chosen == id) }
    }

    /**
     * The chip in front of that bar, for the view of what is to be trained
     * today. A tap on it is [Today.open]. Null where there is no such thing
     * ([Today.plan]). In that view none of the bar's own chips is lit.
     */
    fun todayChip(): Chip? = if (today?.series() == null) null else Chip(Screens.TODAY, TodayWords.TODAY, where.category == Screens.TODAY)

    /** The second bar: "All groups", and the sub-groups of the category. Empty for a category that has none. */
    fun groups(): List<Chip> {
        val now = where
        val groups = Catalog.groupsOf(now.category) ?: return emptyList()
        return listOf(Chip(Screens.ALL, ALL_GROUPS, now.group == Screens.ALL)) +
            groups.map { (id, label) -> Chip(id, label, now.group == id) }
    }

    /** The exercises that show, in the catalog's order. */
    fun list(): List<Exercise> {
        val now = where
        // With nothing to train today any more, as after the Undo of a very first set, the view shows everything and not nothing.
        if (now.category == Screens.TODAY) return today?.exercises().orEmpty().ifEmpty { Catalog.exercises }
        val inCategory = if (now.category == Screens.ALL) Catalog.exercises else Catalog.exercises.filter { it.cat == now.category }
        val oneGroup = Catalog.groupsOf(now.category) != null && now.group != Screens.ALL
        return if (oneGroup) inCategory.filter { it.group == now.group } else inCategory
    }

    fun cells(): List<Cell> {
        val now = where
        // Names stand above the sub-groups only while all of a category's sub-groups show, and above the séries of a day that has more than one.
        val names = if (now.category == Screens.TODAY) Catalog.gymGroups.takeIf { (today?.series()?.size ?: 0) > 1 }
        else Catalog.groupsOf(now.category)?.takeIf { now.group == Screens.ALL }
        val done = doneToday()
        val cells = ArrayList<Cell>()
        var last: String? = null
        for (ex in list()) {
            if (names != null && ex.group != last) {
                last = ex.group
                cells += GroupHead(names[ex.group].orEmpty())
            }
            cells += tile(ex, ex.id in done)
        }
        return cells
    }

    /**
     * The exercises with a set today. The classic app asks the log once for
     * every tile, with [Rules.doneToday]. This reads it once for all of them
     * and gives the same answers.
     */
    private fun doneToday(): Set<String> {
        val today = store.today()
        val done = HashSet<String>()
        for (e in store.log()) {
            val ex = Js.prop(e, "ex")
            if (ex is JsonString && Js.strictEquals(Js.prop(e, "d"), today)) done += ex.value
        }
        return done
    }

    private fun tile(ex: Exercise, logged: Boolean): Tile {
        val weight = rules.weightFor(ex)
        val sets = rules.setsFor(ex)
        val line = StringBuilder()
        if (Js.greaterThan(sets, ONE)) line.append(Js.str(sets)).append(" × ")
        if (Js.strictEquals(rules.modeFor(ex), "time")) {
            line.append("⏱ ").append(Format.time(rules.timeFor(ex)))
        } else {
            line.append(Js.str(Js.or(Js.prop(store.pref(ex.id), "reps"), JsonNumber(ex.target)))).append(" reps")
        }
        if (ex.side) line.append(" · per side")
        return Tile(ex, logged, if (Js.truthy(weight)) Js.str(weight) + " kg ·" else null, line.toString())
    }

    /**
     * A tap on a tile: the player opens on that exercise and goes through
     * the tiles that show. Nothing happens for a tile that is not showing.
     */
    fun open(exerciseId: String) {
        if (where.tab != Screens.EXERCISES) return
        val ids = list().map { it.id }
        val at = ids.indexOf(exerciseId)
        if (at >= 0) player.open(ids, at)
    }

    /**
     * A tap on a tile's tick: logs the whole prescription, or takes today's
     * sets back off. True if it logged, false if it took them off, and null
     * for a tile that is not showing.
     */
    fun tick(exerciseId: String): Boolean? {
        if (where.tab != Screens.EXERCISES) return null
        val ex = list().firstOrNull { it.id == exerciseId } ?: return null
        return rules.quickLog(ex)
    }
}
