package exercises.core

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/** Where the app is. A new one is published after every change. */
class ScreensState(
    /** "exercises", "routine" or "history". */
    val tab: String,
    /** On the Exercises screen: "all", a category of the catalog, or "today" ([Screens.showToday]). */
    val category: String,
    /** "all", or one of that category's sub-groups. */
    val group: String,
) {
    /**
     * The view these make up. Each view is scrolled by itself: every category
     * and sub-group of the Exercises screen, and each of the other two screens.
     */
    val view: String get() = if (tab == Screens.EXERCISES) "ex:$category:$group" else tab
}

/**
 * Which screen shows, and on the Exercises screen which category and
 * sub-group: `state` and `groupMem` of the classic app's js/app.js.
 *
 * None of it is stored. Like the classic app, a page that is opened again
 * starts on Exercises with every exercise showing, and each category on
 * "All groups".
 *
 * A tap on what the classic app would not be showing does nothing here: a tab
 * that does not exist, a chip of another screen, a sub-group of another
 * category, and any tab while a série of the routine is live, because the
 * bar then holds the routine's buttons and no tabs ([bar]).
 *
 * @param routine the routine, whose screen is one of the three: it is told
 *   when its screen comes on and when another does, and it says whether a
 *   série is live. Without one the bar always holds the tabs.
 * @param history the History screen, which is told the same.
 */
class Screens(private val routine: RoutineEngine? = null, private val history: HistoryEngine? = null) {
    companion object {
        const val EXERCISES = "exercises"
        const val ROUTINE = "routine"
        const val HISTORY = "history"

        /** The tabs, in the order of the bar. */
        val TABS = listOf(EXERCISES, ROUTINE, HISTORY)

        /** What each tab is called, on the bar and for a screen reader. */
        val TAB_NAMES = mapOf(EXERCISES to "Exercises", ROUTINE to "Routine", HISTORY to "History")

        /** The chip for every category, and the one for every sub-group of a category. */
        const val ALL = "all"

        /** In the place of a category while the Exercises screen shows what is to be trained today ([Today]). The classic app has no such view. */
        const val TODAY = "today"
    }

    private val published = MutableStateFlow(ScreensState(EXERCISES, ALL, ALL))

    val state: StateFlow<ScreensState> get() = published

    /** The sub-group each category was left on, so that coming back to Gym shows the série one was on. */
    private val leftOn = HashMap<String, String>()

    /**
     * A tap on a tab. The classic app draws the screen afresh at every such
     * tap, also at one on the tab that shows: so the routine's overview and
     * the History screen are drawn again here, which is what brings a card's
     * "today" and a day's "Today" up to date.
     */
    fun show(tab: String) {
        if (tab !in TABS) return
        // The bar holds no tabs while a série is live.
        if (routine?.state?.value != null) return
        val now = published.value
        published.value = ScreensState(tab, now.category, now.group)
        if (tab == ROUTINE) routine?.mount() else routine?.leave()
        if (tab == HISTORY) history?.mount() else history?.leave()
    }

    /**
     * What the bar at the foot of the screen holds right now: the three
     * tabs, or the routine's buttons for as long as a série is live. Like
     * the grid it is worked out when it is asked for, so a screen asks again
     * when [state] or the routine's state changes.
     */
    fun bar(): Bar {
        val live = routine?.state?.value
        if (live != null) return TransportBar(live.running)
        val chosen = published.value.tab
        return TabsBar(TABS.map { BarTab(it, TAB_NAMES.getValue(it), it == chosen) })
    }

    /** A tap on a chip of the first bar: "all" or a category. It comes back on the sub-group it was left on. */
    fun chooseCategory(id: String) {
        val now = published.value
        if (now.tab != EXERCISES) return
        if (id != ALL && id !in Catalog.categories) return
        published.value = ScreensState(now.tab, id, leftOn[id] ?: ALL)
    }

    /** A tap on a chip of the second bar: "all" or a sub-group of the category that shows. */
    fun chooseGroup(id: String) {
        val now = published.value
        if (now.tab != EXERCISES) return
        val groups = Catalog.groupsOf(now.category) ?: return
        if (id != ALL && id !in groups) return
        leftOn[now.category] = id
        published.value = ScreensState(now.tab, now.category, id)
    }

    /**
     * The Exercises screen shows what is to be trained today and nothing
     * else. That is a view of its own beside the categories, with a place of
     * its own that it was scrolled to. [Today.open] is the tap that brings
     * it on, and a tap on any chip leaves it.
     */
    internal fun showToday() {
        if (published.value.tab == EXERCISES) published.value = ScreensState(EXERCISES, TODAY, ALL)
    }

    /** For tests: the sub-group of every category that was ever given one. */
    internal val remembered: Map<String, String> get() = leftOn
}

/**
 * How far each view was scrolled, so that a view comes back where it was
 * left: `scrollMem` of the classic app's js/app.js. Kept while the page
 * lives, like everything in [Screens].
 *
 * What a position is belongs to whoever draws the screens. The classic app's
 * is a number of pixels, and a lazy grid's is an item and an offset into it.
 *
 * @param top where a view stands that was never scrolled
 */
class ScrollMemory<P>(private val screens: Screens, private val top: P) {
    private val leftAt = HashMap<String, P>()

    /** The view on screen was scrolled to here. */
    fun scrolled(to: P) {
        leftAt[screens.state.value.view] = to
    }

    /** Where the view on screen belongs: where it was left, or its top. */
    val position: P get() = leftAt[screens.state.value.view] ?: top

    /** For tests: every view that was scrolled, with where it stands. */
    internal val remembered: Map<String, P> get() = leftAt
}
