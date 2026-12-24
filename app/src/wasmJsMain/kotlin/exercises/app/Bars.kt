package exercises.app

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.shadow.Shadow
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.dp
import exercises.core.Message
import exercises.core.Screens
import kotlinx.coroutines.delay
import kotlin.math.roundToInt

// What floats over every screen: the tab bar, and the short message above it.
// Both are the classic app's (css/style.css, "floating tab bar" and "toast").

private val TAB_NAMES = mapOf(Screens.EXERCISES to "Exercises", Screens.ROUTINE to "Routine", Screens.HISTORY to "History")
private val TAB_ICONS = mapOf(Screens.EXERCISES to Icons.exercises, Screens.ROUTINE to Icons.routine, Screens.HISTORY to Icons.history)

/**
 * The three screens, in a pill that hugs them. The one that shows has a capsule of its own.
 *
 * @param shadow the bar throws its shadow. Not in the app's first frame: a
 *   shadow is a kind of drawing of its own (Kept.kt), and the first screen
 *   does not wait for it.
 */
@Composable
internal fun TabBar(tab: String, look: Look, shadow: Boolean, modifier: Modifier, onShow: (String) -> Unit) {
    val c = look.c
    val sizes = look.sizes
    val shape = RoundedCornerShape(sizes.tabsRadius)
    Row(
        modifier
            .then(if (shadow) Modifier.dropShadow(shape, Shadow(radius = 20.dp, color = c.barShadow, offset = DpOffset(0.dp, 6.dp))) else Modifier)
            // The line around the bar is part of its size, as a border is in CSS.
            .lined(c.card, c.line, 1.dp, sizes.tabsRadius)
            // What is under the bar gets none of the taps that land on it.
            .pointerInput(Unit) { }
            .padding(sizes.tabsPadding + 1.dp),
    ) {
        for (id in Screens.TABS) {
            val on = id == tab
            Column(
                Modifier
                    .drawBehind { if (on) drawField(c.accentSoft, sizes.tabRadius.toPx()) }
                    .clickable(interactionSource = null, indication = null, role = Role.Tab) { onShow(id) }
                    .semantics { selected = on }
                    .padding(start = sizes.tabSide, end = sizes.tabSide, top = sizes.tabTop, bottom = sizes.tabBottom),
                verticalArrangement = Arrangement.spacedBy(sizes.tabGap),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                val icon = TAB_ICONS.getValue(id)
                Spacer(Modifier.size(sizes.tabIcon).drawBehind { draw(icon, if (on) c.accent else c.muted2) })
                BasicText(TAB_NAMES.getValue(id), style = (if (on) look.type.tabOn else look.type.tab).copy(fontSize = sizes.tabLabel), maxLines = 1)
            }
        }
    }
}

/**
 * The message at the foot of the screen. What it says and for how long is
 * the core's (Toast). This shows it, takes it down when its time is up, and
 * hands a tap on Undo back.
 *
 * Taps go through the message to what is under it. Only Undo takes one.
 *
 * @param still the message is there and gone at once, without fading: on a
 *   device that asks for little motion, and while a countdown runs, when
 *   nothing moves on the screen but the timer (rule 6)
 */
@Composable
internal fun ToastView(message: Message?, look: Look, still: Boolean, modifier: Modifier, onOver: (Message) -> Unit, onUndo: () -> Unit) {
    // The words stay while the message fades out.
    var last by remember { mutableStateOf<Message?>(null) }
    if (message != null) last = message
    LaunchedEffect(message) {
        if (message != null) {
            delay(message.staysMs.toLong())
            onOver(message)
        }
    }
    val shown by animateFloatAsState(if (message != null) 1f else 0f, if (still) snap() else tween(200))
    val drawn = last ?: return
    if (shown == 0f && message == null) return
    Row(
        modifier
            .graphicsLayer {
                alpha = shown
                // Each thing of the message is drawn fainter by itself. Drawn as a whole
                // and then made fainter, the message would be a kind of drawing of its own.
                compositingStrategy = CompositingStrategy.ModulateAlpha
                // On whole pixels, so that nothing of it has to be smoothed on its way.
                translationY = ((1f - shown) * 8.dp.toPx()).roundToInt().toFloat()
            }
            .field(look.c.toastBg, 999.dp)
            .padding(horizontal = 16.dp, vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // The message names the exercise, so it is written as a tile's name is.
        Words(drawn.text, look.type.toast, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, maxLines = 1)
        if (drawn.undo != null) {
            Spacer(Modifier.width(12.dp))
            BasicText(
                "Undo",
                Modifier
                    .clickable(interactionSource = null, indication = null, role = Role.Button, onClick = onUndo)
                    .padding(2.dp),
                style = look.type.toastUndo, maxLines = 1,
            )
        }
    }
}
