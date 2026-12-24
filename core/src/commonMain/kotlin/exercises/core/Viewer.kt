package exercises.core

import exercises.core.json.Js
import kotlin.math.abs
import kotlin.math.hypot
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/** The viewer's one fixed word: what a screen reader is told for the cross. */
object ViewerWords {
    const val SAY_CLOSE = "Close"
}

/**
 * The viewer as it stands on the screen: the figure of one exercise, over
 * everything else, with a cross in the corner.
 *
 * The figure's address is [Catalog.imageFor] of the exercise, and its name
 * is what a screen reader is told for it.
 */
data class ViewerState(
    val exercise: Exercise,
    /**
     * How large the figure is drawn at a scale of 1, in the units of the
     * window: fitted into the window, in its own shape, and never larger
     * than it is by itself. Nothing by nothing until [Viewer.figure] has
     * said how large the figure is.
     */
    val width: Double,
    val height: Double,
    /** How many times that size the figure is drawn, about its own middle: 1 to [Viewer.MAX_ZOOM]. */
    val scale: Double,
    /** How far the middle of the figure stands from the middle of the window, to the right and down. */
    val x: Double,
    val y: Double,
    /** The figure is larger than it fits. A finger then drags it, and a pointer shows a hand in place of a magnifying glass. */
    val zoomed: Boolean,
    /**
     * A single tap is waiting to see whether a second one follows. At this
     * moment of the clock the wait is over: call [Viewer.tick] then, and the
     * viewer closes unless the figure is zoomed by that time. Null while no
     * tap is waiting.
     */
    val settlesAt: Long?,
)

/**
 * The image viewer: the figure of an exercise full screen, where two fingers
 * zoom it, a double tap zooms in and out again, one finger drags it while it
 * is zoomed, and a single tap closes it. This is the viewer of the classic
 * app's js/app.js, listener for listener, without its page.
 *
 * A screen tells it what happens: how large the window is ([window]) and the
 * figure ([figure]), every finger or mouse button that goes down on the
 * viewer, moves and lifts ([down], [move], [up]), the wheel ([wheel]), the
 * Escape key ([escape]) and a tap on the cross ([close]). It draws what
 * [state] says, and calls [tick] at [ViewerState.settlesAt].
 *
 * A press on the cross belongs to the cross: it is not sent as [down]. Any
 * other press on the viewer is, and what that pointer does afterwards is
 * sent for as long as it is down, wherever it goes and whether or not the
 * viewer is still open: in a browser the viewer holds on to its fingers
 * (`setPointerCapture`), and hears of them when it is hidden as well.
 *
 * What the classic app keeps between two events is kept here in the same
 * way and changed in the same order, because that is what decides the next
 * event: a tap that comes 299 ms after the one before is a double tap, and
 * one that comes after 300 is not. Where the classic app's arithmetic ends
 * in a number that is none (two fingers on one spot are no distance apart,
 * and it divides by that distance), so does this one, and the figure stays
 * where it was drawn last, as it does on a page that is given a transform it
 * cannot read.
 *
 * One thing is done differently on purpose. In a window that is lower than
 * the figure is wide (a phone held sideways), the classic app lays the
 * figure out as wide as it can be and lets it hang out below the window,
 * where part of it cannot be reached at any zoom. Here the figure is fitted
 * into the window both ways, so all of it shows. In every other window the
 * two agree to the pixel, and the differential cases stay in those.
 */
class Viewer(private val clock: Clock) {
    companion object {
        /** The most the figure is zoomed. */
        const val MAX_ZOOM = 5.0

        /** What a double tap zooms to. */
        const val TAP_ZOOM = 2.5

        /**
         * A tap within this many milliseconds of the one before makes a
         * double tap. And this long after a single tap the viewer closes.
         */
        const val TAP_MS = 300L

        /** Above this scale the figure counts as zoomed. A little over 1, so that a pinch that ends almost where it began does not. */
        const val ZOOMED_ABOVE = 1.01

        /** A drag of more than this many pixels, sideways or up and down, is no tap. */
        const val TAP_SLOP = 4.0
    }

    private class Point(val x: Double, val y: Double)

    /** Two fingers: how far apart they were at the last event, the scale then, and the point midway between them. */
    private class Pinch(var d: Double, var s: Double, var mx: Double, var my: Double)

    /** One finger: where it went down, and where the figure stood then. */
    private class Drag(val x: Double, val y: Double, val ox: Double, val oy: Double)

    /** A place in the figure's own measure (`u`, `v`: from its middle, at a scale of 1), and where that middle stands with no shift. */
    private class Local(val u: Double, val v: Double, val cx: Double, val cy: Double)

    // What the classic app keeps between two events (`vw`), under its own names.
    private var s = 1.0
    private var x = 0.0
    private var y = 0.0

    /** The fingers that are down, in the order they came. */
    private val pts = LinkedHashMap<Long, Point>()
    private var pinch: Pinch? = null
    private var drag: Drag? = null

    /** When the last single tap was, or 0. It outlives the viewer's closing, as in the classic app. */
    private var lastTap = 0L

    /** The fingers that are down have done something since the first of them came down, so their lifting is no tap. */
    private var moved = false

    /** The single tap at [lastTap] is still waiting for its [TAP_MS] to pass: the classic app's timer. */
    private var waiting = false

    // What the page holds.
    private var shown: Exercise? = null
    private var windowW = 0.0
    private var windowH = 0.0
    private var naturalW = 0.0
    private var naturalH = 0.0

    /**
     * The transform that stands on the figure: the last scale and shift that
     * were numbers. A page does not take a transform with a number in it
     * that is none, and keeps the one before.
     */
    private var drawnS = 1.0
    private var drawnX = 0.0
    private var drawnY = 0.0
    private var zoomed = false

    private val published = MutableStateFlow<ViewerState?>(null)

    /** Null while the viewer is closed. */
    val state: StateFlow<ViewerState?> get() = published

    /** Called when the viewer has come on or gone, for whoever keeps count of what lies on top ([WayBack]). */
    internal var comeOrGone: () -> Unit = {}

    /**
     * How large the window is, in the same units as every place that is
     * given here. Say it at the start and whenever it changes. The figure is
     * fitted anew, and where it stands is left as it is until the next
     * finger, as in the classic app.
     */
    fun window(width: Double, height: Double) {
        windowW = if (width > 0) width else 0.0
        windowH = if (height > 0) height else 0.0
        if (shown != null) publish()
    }

    /**
     * How large the figure is by itself, in pixels of its file. Say it after
     * every [open], once the picture is there: until then the figure is
     * nothing by nothing, as a picture is on a page before it has arrived.
     */
    fun figure(width: Double, height: Double) {
        naturalW = width
        naturalH = height
        if (shown != null) publish()
    }

    /** Shows the figure of an exercise, as it fits and in the middle. [PlayerEngine.zoom] calls this. */
    fun open(exercise: Exercise) {
        settle()
        s = 1.0
        x = 0.0
        y = 0.0
        pts.clear()
        pinch = null
        drag = null
        shown = exercise
        // A new picture: its size is not known yet.
        naturalW = 0.0
        naturalH = 0.0
        apply()
        comeOrGone()
    }

    /** A tap on the cross. Also what a single tap, Escape and Back come to. Nothing that is kept changes, only the viewer goes. */
    fun close() {
        if (shown == null) return
        shown = null
        published.value = null
        comeOrGone()
    }

    /** The Escape key. True if the viewer was open and is now closed, false if the key is for something else. */
    fun escape(): Boolean {
        settle()
        if (shown == null) return false
        close()
        return true
    }

    /** A finger or a mouse button goes down on the viewer, anywhere but on the cross. */
    fun down(pointer: Long, px: Double, py: Double) {
        settle()
        // A viewer that is not on the screen is under no finger.
        if (shown == null) return
        pts[pointer] = Point(px, py)
        moved = false
        if (pts.size == 2) {
            drag = null
            pinch = Pinch(apart(), s, midX(), midY())
        } else if (pts.size == 1) {
            drag = Drag(px, py, x, y)
        }
    }

    /** A pointer moves. One that did not go down on the viewer is not followed. */
    fun move(pointer: Long, px: Double, py: Double) {
        settle()
        if (pointer !in pts) return
        pts[pointer] = Point(px, py)
        val pinch = pinch
        val drag = drag
        if (pinch != null && pts.size == 2) {
            val d = apart()
            val mx = midX()
            val my = midY()
            moved = true
            // Measured where the fingers were midway before, and put where they are midway now:
            // the spot of the figure between two fingers stays between them. With the viewer
            // closed there is no figure to measure, and the classic app's listener ends here.
            val at = local(pinch.mx, pinch.my) ?: return
            s = Js.max(1.0, Js.min(MAX_ZOOM, pinch.s * (d / pinch.d)))
            x = mx - at.cx - at.u * s
            y = my - at.cy - at.v * s
            pinch.mx = mx
            pinch.my = my
            pinch.d = d
            pinch.s = s
            apply()
        } else if (drag != null && pts.size == 1 && s > ZOOMED_ABOVE) {
            val dx = px - drag.x
            val dy = py - drag.y
            if (abs(dx) > TAP_SLOP || abs(dy) > TAP_SLOP) moved = true
            x = drag.ox + dx
            y = drag.oy + dy
            apply()
        }
    }

    /**
     * A pointer lifts, or the device takes it away (a `pointercancel`): the
     * classic app makes no difference between the two. When the last one
     * lifts without having moved, that was a tap.
     */
    fun up(pointer: Long, px: Double, py: Double) {
        settle()
        if (pts.remove(pointer) == null) return
        if (pts.size < 2) pinch = null
        if (pts.isNotEmpty()) return
        drag = null
        if (moved) return
        val now = clock.nowMs()
        if (now - lastTap < TAP_MS) {
            // The second of two: in where the finger is, or out again.
            lastTap = 0
            waiting = false
            zoomTo(if (s > ZOOMED_ABOVE) 1.0 else TAP_ZOOM, px, py)
        } else {
            lastTap = now
            waiting = true
            if (shown != null) publish()
        }
    }

    /**
     * The wheel turns over the viewer. With ctrl held it zooms, about the
     * pointer: that is also how two fingers spreading on a trackpad arrive.
     * Without ctrl it does nothing. [deltaY] is the browser's own number.
     */
    fun wheel(ctrl: Boolean, deltaY: Double, px: Double, py: Double) {
        settle()
        if (shown == null || !ctrl) return
        zoomTo(s * (1 - deltaY / 180), px, py)
    }

    /**
     * Lets time pass. [TAP_MS] after a single tap that no second one
     * followed, the viewer closes, unless the figure is zoomed. Does nothing
     * at any other time.
     */
    fun tick() {
        settle()
    }

    /**
     * The classic app's timer, 300 ms after a single tap. It asks whether
     * that tap is still the last one, and it asks about the viewer as it is
     * by then: one that was closed another way meanwhile and opened again
     * is closed by it. Everything else here looks at this first, because in
     * a browser a timer that is due comes before the next event.
     */
    private fun settle() {
        if (!waiting || clock.nowMs() - lastTap < TAP_MS) return
        waiting = false
        if (s <= ZOOMED_ABOVE) close() else if (shown != null) publish()
    }

    /** `vZoomTo`: to a scale, so that the spot of the figure under the pointer stays under it. */
    private fun zoomTo(to: Double, px: Double, py: Double) {
        // With the viewer closed there is no figure to measure, and the classic app's listener ends here.
        val at = local(px, py) ?: return
        s = Js.max(1.0, Js.min(MAX_ZOOM, to))
        x = px - at.cx - at.u * s
        y = py - at.cy - at.v * s
        if (s <= ZOOMED_ABOVE) {
            s = 1.0
            x = 0.0
            y = 0.0
        }
        apply()
    }

    /**
     * `vLocal`: a place in the window, in the figure's own measure. The
     * classic app measures the figure where the page has drawn it and takes
     * its own shift off again. That gives the middle of the window, except
     * while the shift is a number that is none: then the measure is none
     * either, as in the classic app.
     */
    private fun local(px: Double, py: Double): Local? {
        if (shown == null) return null
        val cx = windowW / 2 + drawnX - x
        val cy = windowH / 2 + drawnY - y
        return Local((px - cx - x) / s, (py - cy - y) / s, cx, cy)
    }

    /**
     * `vApply`: keeps the figure over the window. A figure that is narrower
     * than the window stays in the middle, and a wider one goes no further
     * than its own edge. Then the page is given the transform. With the
     * viewer closed there is no figure, and nothing of this is done.
     */
    private fun apply() {
        if (shown == null) return
        val maxX = Js.max(0.0, (fittedWidth() * s - windowW) / 2)
        val maxY = Js.max(0.0, (fittedHeight() * s - windowH) / 2)
        x = Js.max(-maxX, Js.min(maxX, x))
        y = Js.max(-maxY, Js.min(maxY, y))
        if (s.isFinite() && x.isFinite() && y.isFinite()) {
            drawnS = s
            // A shift of minus nothing is written on the page as nothing.
            drawnX = x + 0.0
            drawnY = y + 0.0
        }
        zoomed = s > ZOOMED_ABOVE
        publish()
    }

    /** True if the width is what holds the figure's size down, or neither does. */
    private fun widthDecides(): Boolean = windowW * naturalH <= windowH * naturalW

    private fun fittedWidth(): Double = when {
        !(naturalW > 0) || !(naturalH > 0) -> 0.0
        naturalW <= windowW && naturalH <= windowH -> naturalW
        widthDecides() -> windowW
        else -> windowH * naturalW / naturalH
    }

    private fun fittedHeight(): Double = when {
        !(naturalW > 0) || !(naturalH > 0) -> 0.0
        naturalW <= windowW && naturalH <= windowH -> naturalH
        widthDecides() -> windowW * naturalH / naturalW
        else -> windowH
    }

    /** How far apart the first two fingers are. */
    private fun apart(): Double {
        val (a, b) = firstTwo()
        return hypot(a.x - b.x, a.y - b.y)
    }

    private fun midX(): Double {
        val (a, b) = firstTwo()
        return (a.x + b.x) / 2
    }

    private fun midY(): Double {
        val (a, b) = firstTwo()
        return (a.y + b.y) / 2
    }

    private fun firstTwo(): Pair<Point, Point> {
        val fingers = pts.values.iterator()
        return Pair(fingers.next(), fingers.next())
    }

    private fun publish() {
        val exercise = shown
        published.value = if (exercise == null) null else ViewerState(
            exercise = exercise,
            width = fittedWidth(),
            height = fittedHeight(),
            scale = drawnS,
            x = drawnX,
            y = drawnY,
            zoomed = zoomed,
            settlesAt = if (waiting) lastTap + TAP_MS else null,
        )
    }

    /**
     * For tests: what is kept between two events, as the classic app keeps
     * it. The fingers as pairs in the order they came down, the pinch as
     * distance, scale and the point midway, the drag as where the finger
     * went down and where the figure stood then.
     */
    internal class Kept(
        val s: Double, val x: Double, val y: Double,
        val fingers: List<Pair<Double, Double>>,
        val pinch: List<Double>?,
        val drag: List<Double>?,
        val lastTap: Long,
        val moved: Boolean,
    )

    internal fun kept(): Kept = Kept(
        s, x, y,
        pts.values.map { Pair(it.x, it.y) },
        pinch?.let { listOf(it.d, it.s, it.mx, it.my) },
        drag?.let { listOf(it.x, it.y, it.ox, it.oy) },
        lastTap, moved,
    )
}
