package exercises.core

/**
 * The ways into the app that lead past its tabs, chips and tiles: a line of
 * the [Palette], and a link ([follow]). Each of them ends where a few taps
 * would have led. The classic app has neither.
 *
 * None of them leads anywhere while a série of the routine is live: the bar
 * holds no tabs then ([Screens.bar]).
 *
 * @param free nothing lies over the screens and nothing runs. A link is
 *   followed only then.
 */
class Places internal constructor(
    private val screens: Screens,
    private val player: PlayerEngine,
    private val routine: RoutineEngine,
    private val history: HistoryEngine,
    private val today: Today,
    private val free: () -> Boolean,
    private val relays: RelaySettings,
) {
    companion object {
        /**
         * How a link is written: what stands behind the # of the app's
         * address. The names are the catalog's own, so a link lives as long
         * as what it leads to. Links get written down and shared, which
         * makes this a format: a new kind may come, and none may change.
         */
        const val EXERCISE = "ex-"
        const val CORPO = "corpo-"
        const val DAY = "day-"
        const val SETTINGS = "settings"
        const val INVITE = RelayCode.BEGINS
    }

    /** One of the three screens, as a tap on its tab brings it on. */
    fun screen(tab: String): Unit = screens.show(tab)

    /** Every exercise of a category, or with "all" every exercise there is. */
    fun category(category: String) {
        screens.show(Screens.EXERCISES)
        screens.chooseCategory(category)
        // A category comes back on the sub-group it was left on, and this is the way to all of it.
        screens.chooseGroup(Screens.ALL)
    }

    /** One série of the gym programme, or one block of the stretches. */
    fun group(category: String, group: String) {
        screens.show(Screens.EXERCISES)
        screens.chooseCategory(category)
        screens.chooseGroup(group)
    }

    /** What is to be trained today ([Today.open]). */
    fun today() {
        screens.show(Screens.EXERCISES)
        today.open()
    }

    /**
     * One exercise by itself, in the player.
     *
     * @param tapped whether a touch of the user's on this page has led here,
     *   which a link that opens the page has not ([PlayerEngine.open])
     */
    fun exercise(id: String, tapped: Boolean = true) {
        if (Catalog.byId(id) != null && routine.state.value == null) player.open(listOf(id), 0, tapped)
    }

    /** A série of the Corpo routine: it goes on where it was left, or begins. */
    fun corpo(id: String) {
        if (Catalog.routine.seriesById(id) == null || routine.state.value != null) return
        screens.show(Screens.ROUTINE)
        routine.resume(id)
    }

    /** Settings, which are a page of the History screen. */
    fun settings() {
        screens.show(Screens.HISTORY)
        history.openSettings()
    }

    /** One day of History, open ([HistoryEngine.openAt]). */
    fun day(day: String) {
        screens.show(Screens.HISTORY)
        history.openAt(day)
    }

    /**
     * A link: the page was opened with this behind the # of its address, or
     * it was put there since. "ex-pigeon" is one exercise, "gym-e" and
     * "stretch-hams" are one série or one block, "gym" is all of a category,
     * "day-2026-12-25" is one day of History, and "today", "exercises",
     * "routine", "history" and "settings" are what they say. "corpo-psoas"
     * is the Routine screen, where that série waits with its button: a link
     * starts no half hour of holds. "exsync2:…" is another device's setup
     * code, which stands in its field in Settings then and waits for a tap
     * ([RelaySettings.bring]).
     *
     * True if it was followed. It is not if it leads nowhere, and not while
     * something is open or running.
     */
    fun follow(link: String): Boolean {
        val to = link.removePrefix("#")
        if (!free()) return false
        val (first, rest) = to.substringBefore('-') to to.substringAfter('-', "")
        when {
            to == Screens.TODAY -> today()
            to in Screens.TABS -> screen(to)
            to == SETTINGS -> settings()
            to.startsWith(INVITE) -> return invited(to)
            to in Catalog.categories -> category(to)
            to.startsWith(EXERCISE) && Catalog.byId(to.removePrefix(EXERCISE)) != null -> exercise(to.removePrefix(EXERCISE), tapped = false)
            to.startsWith(CORPO) && Catalog.routine.seriesById(to.removePrefix(CORPO)) != null -> screen(Screens.ROUTINE)
            to.startsWith(DAY) && ISO_DAY.matches(to.removePrefix(DAY)) -> day(to.removePrefix(DAY))
            rest in Catalog.groupsOf(first).orEmpty() -> group(first, rest)
            else -> return false
        }
        return true
    }

    private fun invited(code: String): Boolean {
        // Settings first: whatever stood in the field goes when they come on.
        if (!relays.possible) return false
        settings()
        return relays.bring(code)
    }

    private val ISO_DAY = Regex("\\d{4}-\\d{2}-\\d{2}")
}
