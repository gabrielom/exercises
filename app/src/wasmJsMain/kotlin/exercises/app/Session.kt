package exercises.app

import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.gestures.scrollBy
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.grid.LazyGridState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.geometry.Rect
import exercises.core.App
import exercises.core.Clock
import exercises.core.KeyPress
import exercises.core.Keys
import exercises.core.RoutineEngine
import exercises.core.Screens
import exercises.core.ScrollMemory
import exercises.core.json.JsonString
import exercises.platform.BrowserEffects
import exercises.platform.Shell
import kotlinx.coroutines.delay
import kotlin.math.roundToInt

/** Where a grid stands: the first cell that shows, and how far that cell is scrolled out at the top, in pixels. */
internal class GridPlace(val index: Int, val offset: Int) {
    override fun equals(other: Any?): Boolean = other is GridPlace && other.index == index && other.offset == offset
    override fun hashCode(): Int = index * 31 + offset
}

/**
 * What the screens keep while the page lives, and the core does not: where
 * each view was scrolled to, where the two filter bars stand, the pictures,
 * and which day it is on the screen.
 */
internal class Session(val app: App, private val effects: BrowserEffects, private val clock: Clock) {
    /** Each category and sub-group of the Exercises screen comes back where it was left. */
    val scroll = ScrollMemory(app.screens, GridPlace(0, 0))

    val thumbs = Thumbs()

    /** The figures at their full size, for the player and for the figure on a screen of its own. */
    val figures = Figures()

    /** Every finger and every turn of the wheel, before the screen hears of it: the viewer's, and the pinch that is nobody's. */
    val fingers = Fingers(app.viewer, app.keypad, ::touched)

    /** The mark of the exercise that was ticked last, while it grows into its place. */
    val growing = Growing()

    /** The scroll of whichever screen shows, for the bars above it and over it. */
    val page = PageScroll()

    /** What a page is scrolled for with no finger on it. */
    val sight = Sight()

    /** The first filter bar, sideways. */
    val categoryBar = ScrollState(0)

    private val groupBars = HashMap<String, ScrollState>()

    /** The second filter bar, sideways: each category's own, as in the classic app. */
    fun groupBar(category: String): ScrollState = groupBars.getOrPut(category) { ScrollState(0) }

    /**
     * The day the screen was last drawn for. A tick is about today, so the
     * grid is asked again when this changes.
     */
    var today by mutableStateOf(app.store.today())
        private set

    /** Looks at the calendar: every half minute, and whenever the page is back on the screen. */
    fun lookAtTheDay() {
        val now = app.store.today()
        if (now != today) today = now
    }

    /**
     * A tap on a tile: the player opens on that exercise, with the tiles
     * that show as its list.
     */
    fun open(exercise: String) {
        if (measuring) return
        // A browser lets a page start its sound inside a touch. This is the
        // one that leads to a chime: a countdown that runs out, a list that is done.
        effects.sound.prime()
        app.grid.open(exercise)
    }

    /** The button on what is to be trained today: the player opens on the first exercise that is still to do. A touch that leads to a chime, like a tap on a tile ([open]). */
    fun startToday() {
        if (measuring) return
        effects.sound.prime()
        app.today.start()
    }

    /** The same for the routine's série that is next: its screen comes on, and it begins. */
    fun startCorpo() {
        if (measuring) return
        effects.sound.prime()
        app.today.startCorpo()
    }

    /** A tap on a line of the list to find things in. It can lead to an exercise, and so to a chime, like a tap on a tile ([open]). */
    fun goTo(line: Int) {
        if (measuring) return
        effects.sound.prime()
        app.palette.choose(line)
    }

    /** A key of a keyboard, which is a touch to a browser as well: the Enter that leads from the list to find things in to an exercise is what [goTo] is. */
    fun key(press: KeyPress): Boolean {
        if (measuring) return false
        if (press.key == Keys.ENTER && app.palette.state.value != null) effects.sound.prime() else soundForThePlayer()
        return app.keyboard(press)
    }

    /** A finger has lifted, or a button of the mouse, and what lies under it has had its tap. */
    private fun touched() {
        soundForThePlayer()
        app.touched()
    }

    /** A link opens the player with no touch at all, and a countdown can run in it. So whatever touch is the first one after that readies the sound that ends it. */
    private fun soundForThePlayer() {
        if (app.player.state.value != null) effects.sound.prime()
    }

    /** How far the Routine screen is scrolled. Its three pages have one place between them, as in the classic app. */
    val routinePlace = ScrollState(0)

    /**
     * A tap on a button of the routine, on its screen or in the bar at the
     * foot. Every one of them can lead to a chime, and a browser lets a page
     * start its sound inside a touch.
     */
    fun routine(tap: RoutineEngine.() -> Unit) {
        if (measuring) return
        effects.sound.prime()
        app.routine.tap()
    }

    /** Where the History screen is scrolled to. */
    val historyPlace = LazyListState()

    /**
     * "Open exercise" on the sheet of one: the player takes its place, with
     * what was trained that day as its list. This is a touch that leads to a
     * chime, like a tap on a tile ([open]).
     */
    fun openFromSheet() {
        effects.sound.prime()
        app.history.openExercise()
    }

    /**
     * A tap on the player's figure: the figure on a screen of its own. The
     * core is told at once how large the picture is, so that the viewer's
     * first frame has the figure in it.
     */
    fun zoom() {
        app.player.zoom()
        sayFigure()
    }

    /**
     * Tells the viewer how large its picture is, once after every opening
     * and as soon as the picture is there. Until then the viewer has no
     * figure, as a page has none before its picture has arrived.
     */
    fun sayFigure() {
        val shown = app.viewer.state.value ?: return
        if (shown.width > 0.0 || shown.height > 0.0) return
        val picture = figures.picture(shown.exercise.id) ?: return
        app.viewer.figure(picture.width.toDouble(), picture.height.toDouble())
    }

    /** What the clock says, for what a screen has to leave alone for a moment. */
    fun nowMs(): Long = clock.nowMs()

    /**
     * Lets time pass in the app when the viewer's wait after a single tap is
     * over. The wait is the core's, and so is the moment: this only comes
     * back then, and coming late changes nothing but when the figure leaves
     * the screen.
     */
    suspend fun settleAt(moment: Long) {
        while (true) {
            val left = moment - clock.nowMs()
            if (left <= 0) break
            delay(left)
        }
        app.tick()
    }

    private var effectsReported = ""
    private var screenWhileCounting = LinkedHashSet<String>()
    private var looksLeft = 0

    /**
     * For the Diagnostics screen: whether sound runs, how many chimes were
     * asked for and how many of them could not sound, and what the browser
     * said to the wish that the screen stay on, at every look while a
     * countdown ran. Looked at once a second while the player is open and
     * for a few seconds after, because a chime is given up a second after
     * it was asked for and a browser answers the wish when it likes.
     */
    fun lookAtEffects() {
        if (app.player.state.value != null || app.routine.state.value != null) looksLeft = 4
        if (looksLeft == 0) return
        looksLeft--
        val screen = effects.screen.state()
        if (app.running()) screenWhileCounting += screen
        val sound = effects.sound
        // A visit in which nothing chimed and nothing was counted down has nothing to say,
        // and the Diagnostics screen keeps what an earlier visit of this build said.
        if (sound.chimes == 0 && screenWhileCounting.isEmpty()) return
        val now = "{\"sound\":${JsonString(sound.state())},\"chimes\":${sound.chimes},\"dropped\":${sound.dropped},\"stuck\":${sound.stuck}," +
            "\"screen\":${JsonString(screen)},\"screenWhileCounting\":[${screenWhileCounting.joinToString(",") { JsonString(it).toString() }}]}"
        if (now == effectsReported) return
        effectsReported = now
        Shell.report("effects", now)
    }

    private var dataReported = ""

    /**
     * For the Diagnostics screen: when the classic app's data was last taken
     * into the preview's own, and what stands in the way of keeping it, if
     * anything does.
     */
    fun reportData() {
        val trouble = app.trouble()?.let { JsonString(it).toString() } ?: "null"
        val now = "{\"followedAt\":${app.preview?.followedAt() ?: "null"},\"trouble\":$trouble," +
            "\"failedWrites\":${app.store.failedWrites.value.size}}"
        if (now == dataReported) return
        dataReported = now
        Shell.report("data", now)
    }

    /** The grid that is on the screen, for the scroll test. */
    var grid: LazyGridState? = null

    /** Something stands in the field for a token in Settings, and would be gone with the page. */
    var typing = false

    /** Where the bar at the foot lies, in the pixels of the canvas, and where the last message did. An element of the page that lies over the canvas is cut out there ([exercises.platform.OverTheCanvas]). */
    var barAt by mutableStateOf<Rect?>(null)
    var messageAt by mutableStateOf<Rect?>(null)

    /** A test is driving the screen. Taps are left alone meanwhile, and no newer build starts. */
    var measuring by mutableStateOf(false)
        private set

    /** Nothing is running that a reload would take along: the shell asks before it starts a newer build. */
    fun quiet(): Boolean = app.quiet() && !measuring && !typing

    /**
     * Says what is running. The shell keeps it across visits: a phone that
     * runs out of memory closes the page without a word, and the next visit
     * can then tell what the page was doing.
     */
    private fun doing(what: String) = Shell.report("doing", "\"$what\"")

    /**
     * The gate's scroll test, on the real grid: every exercise, scrolled to
     * the end and back at a steady speed, with the time between frames
     * written down on the way. The gate asks for 95 frames in 100 within
     * 16.7 ms. Pictures are decoded on the way as they are in use, so their
     * cost is in the numbers.
     */
    suspend fun scrollTest(density: Float) {
        if (measuring) return
        // The grid lies under the player, and a countdown may be running there. A série that
        // is live keeps its own screen, because the bar holds no tabs then. The Diagnostics
        // screen comes back and says why nothing was measured.
        val inTheWay = when {
            app.player.state.value != null -> "Close the player first. The scroll test runs on the grid under it."
            app.routine.state.value != null -> "End the série first. The scroll test runs on the Exercises screen."
            else -> null
        }
        if (inTheWay != null) {
            Shell.report("notNow", "\"$inTheWay\"")
            doing("not now")
            doing("")
            return
        }
        measuring = true
        try {
            doing("scroll test")
            app.screens.show(Screens.EXERCISES)
            app.screens.chooseCategory(Screens.ALL)
            // Two frames: one to draw that view, one for its grid to be laid out.
            withFrameNanos { }
            withFrameNanos { }
            val grid = grid ?: return
            val gaps = ArrayList<Double>(2048)
            val speed = 1500f * density                 // pixels a second: a brisk flick
            val started = Shell.sinceStartMs()
            grid.scrollToItem(0)
            var last = withFrameNanos { it }
            for (direction in listOf(1f, -1f)) {
                while (if (direction > 0) grid.canScrollForward else grid.canScrollBackward) {
                    val now = withFrameNanos { it }
                    val seconds = (now - last) / 1_000_000_000.0
                    last = now
                    // No frame for a second: the page was out of view, and what was counted says nothing.
                    if (seconds > 1.0) return
                    gaps += seconds * 1000
                    grid.scrollBy(direction * speed * seconds.coerceAtMost(0.05).toFloat())
                    if (Shell.sinceStartMs() - started > 30_000) break
                }
            }
            val sorted = gaps.sorted()
            if (sorted.isEmpty()) {
                Shell.report("scroll", "{\"frames\":0}")
                return
            }
            fun at(share: Double) = sorted[((sorted.size - 1) * share).roundToInt()]
            fun tenth(x: Double) = (x * 10).roundToInt() / 10.0
            val within = (sorted.count { it <= 16.7 + 0.5 }.toDouble() / sorted.size * 1000).roundToInt() / 10.0
            Shell.report(
                "scroll",
                "{\"frames\":${sorted.size},\"seconds\":${tenth((Shell.sinceStartMs() - started) / 1000)}," +
                    "\"within16_7\":$within,\"p50\":${tenth(at(0.5))},\"p95\":${tenth(at(0.95))},\"max\":${tenth(sorted.last())}," +
                    "\"columns\":${grid.layoutInfo.maxSpan}}",
            )
            thumbs.report()
        } finally {
            doing("")
            measuring = false
        }
    }
}
