package exercises.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.asComposePaint
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.drawscope.inset
import androidx.compose.ui.input.pointer.PointerEvent
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.PointerIcon
import androidx.compose.ui.input.pointer.PointerInputScope
import androidx.compose.ui.input.pointer.PointerType
import androidx.compose.ui.input.pointer.changedToDownIgnoreConsumed
import androidx.compose.ui.input.pointer.changedToUp
import androidx.compose.ui.input.pointer.isCtrlPressed
import androidx.compose.ui.input.pointer.pointerHoverIcon
import androidx.compose.ui.layout.layout
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import exercises.core.Keypad
import exercises.core.Viewer
import exercises.core.ViewerState
import exercises.core.ViewerWords
import org.jetbrains.skia.FilterBlurMode
import org.jetbrains.skia.MaskFilter
import kotlin.math.roundToInt

// The figure on a screen of its own, over the player and everything else:
// as large as the window lets it be, with a cross in the corner. What two
// fingers, a double tap, a drag, the wheel and a single tap do to it is the
// core's (Viewer). This file draws what the core says, after the classic
// app's page (css/style.css, "image viewer"), and hands on what the browser
// sends.

/**
 * The cross is this large and stands this far from the top and from the right
 * edge, as in the classic app. Where a device keeps a part of the right edge
 * for itself, a phone on its side, the cross stands [CROSS_CLEAR] clear of
 * that part: [crossFromRight].
 */
private val CROSS = 38.dp
private val CROSS_EDGE = 14.dp
private val CROSS_CLEAR = 8.dp

/** How far the cross stands from the right edge of a window whose device keeps [safeRight] of that edge. */
internal fun crossFromRight(safeRight: Dp): Dp = maxOf(CROSS_EDGE, safeRight + CROSS_CLEAR)

/** A finger this close to the cross is on it: a finger's button is 48 across, as everywhere in the app. */
private val FINGER_SLACK = 5.dp

/** The room around the cross that its shadow takes, in the drawing that is kept of the two. */
private val SHADOW_ROOM = 14.dp

/** The classic app's pointers over the viewer: a magnifying glass, and a hand once the figure is zoomed. */
internal val ZoomIn = PointerIcon("zoom-in")
private val Grab = PointerIcon("grab")

/**
 * Every finger, every mouse button and every turn of the wheel, before
 * anything on the screen hears of it: what of them is the viewer's, and what
 * is nobody's.
 *
 * It listens at the root of the app for two reasons. The viewer holds on to
 * a finger that came down on it until that finger lifts, also when the
 * viewer has closed under it meanwhile, as a page does that captures a
 * pointer, and the core counts on hearing of it (Viewer in core/). And
 * whether a press is the viewer's is asked of the core at the moment of the
 * press and not of what was last drawn: a wait that has run out closes the
 * viewer before the press that follows it, as a timer that is due comes
 * before the next event in a browser.
 *
 * What the viewer takes is used up, so nothing under it sees a tap, a drag
 * or a turn of the wheel. A press that finds the viewer closed is left as it
 * is, for whatever lies there.
 *
 * Nobody's is a pinch with no figure to zoom: two fingers on the screen at
 * once, or the turn of the wheel that two fingers on a trackpad arrive as.
 * The classic app refuses both for its whole page (js/app.js, "no zooming
 * the app itself"), and a browser gives no click to a finger that had
 * company. So here they are used up as well: once a second finger is down,
 * no finger taps, pushes or drags anything until all have lifted.
 *
 * The keypad is the one place where two fingers are two taps: a number is
 * typed with two thumbs, and the second is down before the first has
 * lifted. A finger that comes down while the keypad is open is the
 * keypad's, and is not counted here.
 *
 * @param touched is told of every finger that lifts and of every button of
 *   the mouse, once what lies under it has had its tap. One that the device
 *   took away is no touch, to a browser as well
 */
internal class Fingers(private val viewer: Viewer, private val keypad: Keypad, private val touched: () -> Unit) {
    /** How far the cross stands from the right edge of the window. Root says so whenever the window changes. */
    var crossRight: Dp = CROSS_EDGE

    /** The pointers that went down on the viewer, in the app's pixels, where each was last said to be. */
    private val held = LinkedHashMap<Long, Offset>()

    /** The pointers that went down on the cross. */
    private val onCross = HashSet<Long>()

    /** The fingers that came down with no viewer open: the screen's own. */
    private val onScreen = HashSet<Long>()

    /** Two of the screen's fingers were down at once, and not all have lifted since. */
    private var pinched = false

    /** Hears every pointer event of the app, for as long as it is left running. */
    suspend fun listen(scope: PointerInputScope) {
        scope.awaitPointerEventScope {
            while (true) {
                val event = awaitPointerEvent(PointerEventPass.Initial)
                // Asked before anything here uses it up. One that arrives used up was taken away.
                val lifted = event.changes.any { it.changedToUp() }
                hear(event, size.width.toFloat(), density)
                if (lifted) {
                    awaitPointerEvent(PointerEventPass.Final)
                    touched()
                }
            }
        }
    }

    private fun hear(event: PointerEvent, width: Float, density: Float) {
        // The wait after a single tap may be over. That comes before whatever arrives now.
        viewer.tick()
        if (event.type == PointerEventType.Scroll) {
            val turn = event.changes.firstOrNull() ?: return
            // Two fingers that spread on a trackpad arrive as a turn of the wheel with ctrl held.
            val pinch = event.keyboardModifiers.isCtrlPressed
            if (viewer.state.value == null) {
                // With no figure to zoom, that turn is nobody's: nothing
                // scrolls by it and the browser does not zoom the page at
                // it, as in the classic app, which refuses it for its whole
                // page (js/app.js, "no zooming the app itself").
                if (pinch) event.changes.forEach { it.consume() }
                return
            }
            // Compose hands on the browser's own number for the turn.
            viewer.wheel(
                pinch, turn.scrollDelta.y.toDouble(),
                (turn.position.x / density).toDouble(), (turn.position.y / density).toDouble(),
            )
            event.changes.forEach { it.consume() }
            return
        }
        // Something was said to the viewer for this event: a finger came down, moved or lifted.
        var said = false
        for (change in event.changes) {
            val id = change.id.value
            val at = change.position
            val x = (at.x / density).toDouble()
            val y = (at.y / density).toDouble()
            if (change.changedToDownIgnoreConsumed()) {
                // A pointer that the device took away without a word, and that now comes down again.
                held.remove(id)?.let { viewer.up(id, (it.x / density).toDouble(), (it.y / density).toDouble()) }
                onCross -= id
                onScreen -= id
                if (viewer.state.value == null) {
                    if (change.type != PointerType.Mouse && keypad.state.value == null) onScreen += id
                    continue
                }
                if (cross(width, density, change.type).contains(at)) {
                    onCross += id
                } else {
                    held[id] = at
                    viewer.down(id, x, y)
                    said = true
                }
                change.consume()
            } else if (id in held) {
                if (!change.pressed) {
                    // A lift, or the device took the pointer away: the viewer makes no difference between the two.
                    held -= id
                    viewer.up(id, x, y)
                    said = true
                } else if (at != held[id]) {
                    held[id] = at
                    viewer.move(id, x, y)
                    said = true
                }
                change.consume()
            } else if (id in onCross) {
                if (!change.pressed) {
                    onCross -= id
                    // A press that the device took away arrives as a lift that is used up already. That is no tap.
                    if (!change.isConsumed && cross(width, density, change.type).contains(at)) viewer.close()
                }
                change.consume()
            }
        }
        // A move in which no finger changed its place: a browser says so when a finger
        // presses harder. The classic app's viewer counts with it as with any move, and
        // whichever finger it was, the viewer does the same with it. A mouse is left out:
        // Compose makes such moves up for one whenever something is laid out anew.
        if (!said && event.type == PointerEventType.Move && held.isNotEmpty() &&
            event.changes.all { it.id.value in held && it.type != PointerType.Mouse }
        ) {
            val (id, at) = held.entries.first()
            viewer.move(id, (at.x / density).toDouble(), (at.y / density).toDouble())
        }
        // The screen's own fingers. With a second one down they are a pinch, which is
        // nobody's. Compose holds a finger to be down until the browser says that it
        // lifted or was taken away, and names it with every finger after it. A lift
        // that a browser left out would so make a pinch of every tap after it, for
        // good. The page sees to that: it asks the browser's own list of fingers and
        // says the lift that is missing (shell/boot.js, "a finger that left without a
        // word"), which arrives here like any other.
        if (onScreen.size >= 2) pinched = true
        for (change in event.changes) {
            val id = change.id.value
            if (id !in onScreen) continue
            if (pinched) change.consume()
            if (!change.pressed) onScreen -= id
        }
        if (onScreen.isEmpty()) pinched = false
    }

    /** Where the cross is for a press, in the app's pixels. */
    private fun cross(width: Float, density: Float, pointer: PointerType): Rect {
        val slack = if (pointer == PointerType.Mouse) 0f else FINGER_SLACK.value * density
        val right = width - crossRight.value * density
        val top = CROSS_EDGE.value * density
        return Rect(right - CROSS.value * density - slack, top - slack, right + slack, top + CROSS.value * density + slack)
    }
}

/**
 * The viewer, where it is open: the figure on the page's own ground, and the
 * cross. It takes no tap itself ([Fingers] hears them all), and a
 * screen reader is told of the figure by the exercise's name and of the
 * cross, and of nothing under them (Root sees to that).
 *
 * @param viewing the viewer's state as the core publishes it, null while closed
 * @param crossRight how far the cross stands from the right edge: [crossFromRight]
 */
@Composable
internal fun ViewerLayer(session: Session, viewing: State<ViewerState?>, look: Look, crossRight: Dp) {
    val state = viewing.value ?: return
    val viewer = session.app.viewer
    val c = look.c
    val picture = session.figures.picture(state.exercise.id)

    // The picture arrived after the viewer was opened: the core hears of its size now.
    val sized = state.width > 0.0 || state.height > 0.0
    LaunchedEffect(picture, sized) { session.sayFigure() }
    // The wait after a single tap is the core's. This comes back when it is over.
    val settlesAt = state.settlesAt
    LaunchedEffect(settlesAt) { if (settlesAt != null) session.settleAt(settlesAt) }

    Box(Modifier.fillMaxSize().background(c.bg).pointerHoverIcon(if (state.zoomed) Grab else ZoomIn)) {
        if (picture != null && state.width > 0.0 && state.height > 0.0) {
            Spacer(
                Modifier
                    // The figure is as large as the core says and stands where it says, on whole
                    // pixels. A screen reader is told of it there, as it is of a picture on a page.
                    .layout { measurable, constraints ->
                        val width = (state.width * state.scale * density).roundToInt().coerceAtLeast(0)
                        val height = (state.height * state.scale * density).roundToInt().coerceAtLeast(0)
                        val figure = measurable.measure(Constraints.fixed(width, height))
                        layout(constraints.maxWidth, constraints.maxHeight) {
                            figure.place(
                                ((constraints.maxWidth - width) / 2.0 + state.x * density).roundToInt(),
                                ((constraints.maxHeight - height) / 2.0 + state.y * density).roundToInt(),
                            )
                        }
                    }
                    .semantics {
                        role = Role.Image
                        contentDescription = state.exercise.name
                    }
                    // Nothing is cut and nothing is smoothed at its edge: the window cuts what
                    // hangs over, and no figure has paint at its edge (Kept.kt).
                    .drawBehind { drawPicture(picture) },
            )
        }
        Spacer(
            Modifier
                .align(Alignment.TopEnd)
                .offset(x = SHADOW_ROOM - crossRight, y = CROSS_EDGE - SHADOW_ROOM)
                .size(CROSS + SHADOW_ROOM * 2)
                .drawBehind { drawKept(CrossButton(c)) { drawCross(c) } },
        )
        // What a screen reader is told of the cross, as large as the cross is.
        Spacer(
            Modifier
                .align(Alignment.TopEnd)
                .offset(x = -crossRight, y = CROSS_EDGE)
                .size(CROSS)
                .pointerHoverIcon(PointerIcon.Hand)
                .semantics {
                    role = Role.Button
                    contentDescription = ViewerWords.SAY_CLOSE
                    onClick {
                        viewer.close()
                        true
                    }
                },
        )
    }
}

/** Which drawing of the cross: in which theme. */
private data class CrossButton(val c: Palette)

/**
 * The cross in its round button, with the button's line and the shadow it
 * throws, in a square that leaves [SHADOW_ROOM] around the button. For a
 * drawing that is kept: a soft shadow, a ring and a line with round ends are
 * each a kind of drawing that the app does not put on the screen (Kept.kt).
 */
private fun DrawScope.drawCross(c: Palette) {
    val radius = CROSS.toPx() / 2
    // The classic app's shadow: 2 down, blurred over 10, black at 18 in 100.
    val shadow = org.jetbrains.skia.Paint().apply {
        color = 0x2E000000
        isAntiAlias = true
        maskFilter = MaskFilter.makeBlur(FilterBlurMode.NORMAL, 10.dp.toPx() / 2)
    }.asComposePaint()
    drawIntoCanvas { it.drawCircle(center + Offset(0f, 2.dp.toPx()), radius, shadow) }
    drawCircle(c.card, radius)
    val line = border(1.dp)
    drawCircle(c.line, radius - line / 2, style = Stroke(line))
    inset((size.minDimension - 19.dp.toPx()) / 2) { strokes(Icons.cross, c.ink) }
}
