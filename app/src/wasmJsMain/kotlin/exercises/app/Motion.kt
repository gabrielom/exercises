package exercises.app

import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.Easing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animate
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.offset
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.IntOffset
import kotlin.math.roundToInt
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

// What moves by itself in the app, which is little and short:
//
// - an exercise comes on from the side that it lies on (PlayerScreen.kt),
// - the mark of an exercise that a tap has logged grows into its place, and
//   the bar of today's plan goes on to where it is now (this file),
// - what the player says after a list rises into its place (PlayerScreen.kt),
// - a row of the History screen that a finger has let go of goes to where it
//   stays (HistoryScreen.kt), and the message comes and goes (Bars.kt).
//
// What a tap has done is there in the tap's own frame, and what moves only
// rounds it off: nothing has to be waited for. How far it has got is read
// while it is placed or drawn and at no other time, so a frame of it composes
// nothing and measures nothing. And nothing moves by itself where a countdown
// runs (rule 6), or where the device asks for calm: there all of it is in its
// place at once, and what is on its way when a countdown begins has arrived
// with the next frame.

/** The classic app's "ease". */
internal val Ease: Easing = CubicBezierEasing(0.25f, 0.1f, 0.25f, 1f)

/** Nothing may move by itself at the moment. */
internal fun Session.still(look: Look): Boolean = look.calm || app.running()

/**
 * What comes on by itself: beside its place by whole pixels, and under a veil
 * of the colour that it stands on, which thins out. On the screen that is a
 * fade to the last bit, and it is made of what the app draws anyway:
 * something drawn half transparent would be a kind of drawing of its own, and
 * its first frame would wait (Kept.kt).
 *
 * @param from where it comes from, counted from its place
 * @param along how much of its way lies behind it, from 0 to 1
 */
internal fun Modifier.comesOn(from: DpOffset, on: Color, along: () -> Float): Modifier =
    offset { IntOffset(((1f - along()) * from.x.toPx()).roundToInt(), ((1f - along()) * from.y.toPx()).roundToInt()) }
        .drawWithContent {
            drawContent()
            val veil = 1f - along()
            if (veil > 0f) drawRect(on, alpha = veil)
        }

/** A number that goes to another one by itself. */
internal class Goes(at: Float) {
    var at by mutableFloatStateOf(at)
        private set

    /** @param still asked at every frame: once it says so, the number has arrived */
    suspend fun to(goal: Float, ms: Int, easing: Easing, still: () -> Boolean) {
        if (at != goal && !still()) animate(at, goal, animationSpec = tween(ms, easing = easing)) { value, _ -> at = if (still()) goal else value }
        at = goal
    }
}

/** A number that is drawn, and that goes by itself to what it is next. */
@Composable
internal fun goesTo(goal: Float, ms: Int, still: () -> Boolean): Goes {
    val number = remember { Goes(goal) }
    LaunchedEffect(goal) { number.to(goal, ms, Ease, still) }
    return number
}

/** The mark that is growing into its place, on the tile whose tick was tapped last. */
internal class Growing {
    private var which by mutableStateOf<String?>(null)
    private var share by mutableFloatStateOf(1f)
    private var going: Job? = null

    /** How much of its time the mark of an exercise has been growing, from 0 to 1. Read while the mark is drawn. */
    fun shareOf(exercise: String): Float = if (which == exercise) share else 1f

    /** Called in the tap itself, so that the first frame in which the mark shows is the first of its growing. */
    fun begin(exercise: String, scope: CoroutineScope, still: () -> Boolean) {
        going?.cancel()
        which = null
        if (still()) return
        which = exercise
        share = 0f
        going = scope.launch {
            animate(0f, 1f, animationSpec = tween(GROWS_MS, easing = LinearEasing)) { value, _ -> share = if (still()) 1f else value }
            which = null
        }
    }

    companion object {
        private const val GROWS_MS = 240
        // As large as the check in it, which so stands on it from the first frame on.
        private const val FROM = 0.45f
        // Goes a little beyond its goal and comes back.
        private val Beyond = CubicBezierEasing(0.34f, 1.56f, 0.64f, 1f)

        /** How large a mark is drawn after that [share] of its time, beside how large it is at rest. */
        fun size(share: Float): Float = FROM + (1f - FROM) * Beyond.transform(share)
    }
}
