package exercises.core

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/** The fixed words of the palette. They are v2's own: the classic app has no palette. */
object PaletteWords {
    /** In the place of the text while none is typed. */
    const val ASK = "Find an exercise, a série or a screen"
    /** In the place of the lines where none fits what is typed. */
    const val NOTHING = "Nothing by that name"
    const val SCREEN = "Screen"
    const val EVERYTHING = "All exercises"
    const val SETTINGS = "Settings"
}

/** One line of the palette. */
class PaletteItem internal constructor(
    val name: String,
    /** What it is: "Gym · Série E", "Stretching", "Screen". */
    val about: String,
    /** The exercise it is, whose figure can stand beside it, or null for everything else. */
    val exercise: Exercise?,
    /** Where it leads to, for the sign that stands beside what has no figure: one of [Screens.TABS], or [Places.SETTINGS]. */
    val screen: String,
    /** What it can be found by besides these: its name in Portuguese. */
    also: String = "",
    internal val go: () -> Unit,
) {
    private val plainName = plain(name)
    private val nameWords = words(plainName)
    private val allWords = words(plain("$name $about $also"))

    /**
     * How well this fits what is typed, 0 best, or null where it does not:
     * the name begins like that, every word typed begins one of the name,
     * or one of whatever is known of it, or stands somewhere within. With no
     * word typed, only a space or a sign, everything fits as well as the rest.
     */
    internal fun fits(typed: String): Int? {
        val asked = words(typed)
        return when {
            plainName.startsWith(typed.trim()) -> 0
            asked.all { w -> nameWords.any { it.startsWith(w) } } -> 1
            asked.all { w -> allWords.any { it.startsWith(w) } } -> 2
            asked.all { w -> allWords.any { w in it } } -> 3
            else -> null
        }
    }

    internal companion object {
        private const val ACCENTED = "áàâãäåçéèêëíìîïñóòôõöúùûüýÿ"
        private const val PLAIN = "aaaaaaceeeeiiiinooooouuuuyy"

        /** Small letters without their accents, so that "serie" finds "Série" and "supino inclinado" is typed as it comes. */
        fun plain(text: String): String = text.lowercase().map { c -> ACCENTED.indexOf(c).let { if (it < 0) c else PLAIN[it] } }.joinToString("")

        fun words(plain: String): List<String> = plain.split { !it.isLetterOrDigit() }

        private fun String.split(at: (Char) -> Boolean): List<String> = map { if (at(it)) ' ' else it }.joinToString("").split(' ').filter { it.isNotEmpty() }
    }
}

/**
 * The palette as it stands.
 *
 * @param typed what was typed so far.
 * @param items what fits it, the best first. With nothing typed: what is to
 *   be trained today, the screens, the séries and blocks, and then every
 *   exercise in the catalog's order.
 * @param chosen the line that Enter goes to, or 0 where there is none.
 */
class PaletteState(val typed: String, val items: List<PaletteItem>, val chosen: Int)

/**
 * The palette: whatever the app has, found by typing a few letters of its
 * name in English or Portuguese. It is made for a keyboard ([App.keyboard]):
 * "/" opens it, or the command key with K. The letters go into it, the
 * arrows choose a line, Enter goes there and Escape closes it.
 *
 * It lies over the screens like a question, and only ever over them: with an
 * exercise open or a série live it does not come on.
 *
 * @param free nothing lies over the screens, this included, and nothing runs.
 */
class Palette internal constructor(private val places: Places, private val today: Today, private val free: () -> Boolean) {
    private companion object {
        /** Longer than any name. */
        const val MOST = 40
    }

    private val published = MutableStateFlow<PaletteState?>(null)

    /** Null while it is closed. */
    val state: StateFlow<PaletteState?> get() = published

    /** Called when it has come on or gone, for whoever keeps count of what lies on top ([WayBack]). */
    internal var comeOrGone: () -> Unit = {}

    internal fun over(): List<Layer> = if (published.value == null) emptyList() else listOf(Layer("palette") { close() })

    private val fixed: List<PaletteItem> by lazy {
        val screens = Screens.TABS.map { tab ->
            if (tab == Screens.EXERCISES) PaletteItem(PaletteWords.EVERYTHING, PaletteWords.SCREEN, null, tab, Screens.TAB_NAMES.getValue(tab)) { places.category(Screens.ALL) }
            else PaletteItem(Screens.TAB_NAMES.getValue(tab), PaletteWords.SCREEN, null, tab) { places.screen(tab) }
        } + PaletteItem(PaletteWords.SETTINGS, PaletteWords.SCREEN, null, Places.SETTINGS) { places.settings() }
        val groups = Catalog.categories.flatMap { (category, name) ->
            listOf(PaletteItem(name, PaletteWords.SCREEN, null, Screens.EXERCISES) { places.category(category) }) +
                Catalog.groupsOf(category).orEmpty().map { (group, label) ->
                    val about = if (category == "gym") "$name · ${Catalog.groupFocus[group].orEmpty()}" else name
                    PaletteItem(label, about, null, Screens.EXERCISES) { places.group(category, group) }
                }
        }
        val corpo = Catalog.routine.series.map { series ->
            val (title, blocks) = series.name.split(" · ", limit = 2).let { it[0] to it.getOrElse(1) { "" } }
            PaletteItem("${Catalog.routine.name} · $title", blocks, null, Screens.ROUTINE) { places.corpo(series.id) }
        }
        val exercises = Catalog.exercises.map { ex ->
            val group = Catalog.groupsOf(ex.cat)?.get(ex.group)
            PaletteItem(ex.name, listOfNotNull(Catalog.categories[ex.cat], group).joinToString(" · "), ex, Screens.EXERCISES, ex.pt.orEmpty()) { places.exercise(ex.id) }
        }
        screens + groups + corpo + exercises
    }

    /** Everything there is. What is to be trained today stands in front, and is worked out as the palette comes on. */
    private var all: List<PaletteItem> = emptyList()

    /** Brings it on. True if it came. */
    fun open(): Boolean {
        if (!free()) return false
        val plan = today.plan()
        all = listOfNotNull(plan?.let { PaletteItem(TodayWords.TODAY, it.title, null, Screens.EXERCISES) { places.today() } }) + fixed
        show("")
        comeOrGone()
        return true
    }

    /** Escape, Back, and a tap beside it. True if it was open. */
    fun close(): Boolean {
        if (published.value == null) return false
        published.value = null
        comeOrGone()
        return true
    }

    private fun show(typed: String) {
        val plain = PaletteItem.plain(typed)
        val items = all.mapNotNull { item -> item.fits(plain)?.let { it to item } }.sortedBy { it.first }.map { it.second }
        published.value = PaletteState(typed, items, 0)
    }

    /**
     * All that is typed so far, from a field that a screen has for it. The
     * letters go into that field then, with whatever the device puts them
     * there by (a keyboard on the screen, a dictation, a paste), and not
     * through [App.keyboard].
     */
    fun look(text: String) {
        val now = published.value ?: return
        val typed = text.take(MOST)
        if (typed != now.typed) show(typed)
    }

    /** One more letter. */
    fun type(letter: Char) {
        val now = published.value ?: return
        if (now.typed.length < MOST) show(now.typed + letter)
    }

    /** The last letter goes. */
    fun erase() {
        val now = published.value ?: return
        if (now.typed.isNotEmpty()) show(now.typed.dropLast(1))
    }

    /** The line that Enter goes to: so many further down, and no further than the last. */
    fun move(by: Int) {
        val now = published.value ?: return
        if (now.items.isNotEmpty()) published.value = PaletteState(now.typed, now.items, (now.chosen + by).coerceIn(now.items.indices))
    }

    /** A tap on a line, or Enter on the one that is chosen: the palette goes, and the app goes there. */
    fun choose(index: Int = published.value?.chosen ?: -1) {
        val item = published.value?.items?.getOrNull(index) ?: return
        // An exercise takes the palette's place, and whoever counts the layers is told once.
        published.value = null
        item.go()
        comeOrGone()
    }

    /**
     * A key of a keyboard while it is open. True if it was one for the
     * palette. A key that is held types its letter once, because the one
     * that has opened the palette is often still down. The arrows and the
     * key that erases go on for as long as they are held.
     */
    internal fun key(press: KeyPress): Boolean {
        when {
            press.key == Keys.CLOSE -> close()
            press.command && press.key.lowercase() == Keys.FIND_WITH_COMMAND -> if (!press.held) close()
            !press.alone -> return false
            press.key == Keys.ENTER -> if (!press.held) choose()
            press.key == Keys.DOWN -> move(1)
            press.key == Keys.UP -> move(-1)
            press.key == Keys.ERASE || press.key == Keys.DELETE -> erase()
            press.key.length == 1 -> if (!press.held) type(press.key[0])
            else -> return false
        }
        return true
    }
}
