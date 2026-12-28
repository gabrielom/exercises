package exercises.app

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.ui.graphics.drawscope.inset
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.shadow.Shadow
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.dp
import exercises.core.Bar
import exercises.core.BarTab
import exercises.core.Message
import exercises.core.RoutineWords
import exercises.core.Screens
import exercises.core.TabsBar
import exercises.core.TransportBar
import kotlinx.coroutines.delay
import kotlin.math.roundToInt

// What floats over every screen: the bar at the foot, and the short message
// above it. Both are the classic app's (css/style.css, "floating tab bar",
// "the same pill, as the routine transport" and "toast").

private val TAB_ICONS = mapOf(Screens.EXERCISES to Icons.exercises, Screens.ROUTINE to Icons.routine, Screens.HISTORY to Icons.history)

/**
 * The pill at the foot, which hugs what it holds: the three screens, or the
 * routine's buttons for as long as a série is live. Which of the two, and
 * what they are called, is the core's to say (Screens.bar).
 *
 * @param shadow the bar throws its shadow. Not in the app's first frame: a
 *   shadow is a kind of drawing of its own (Kept.kt), and the first screen
 *   does not wait for it.
 */
@Composable
internal fun BottomBar(bar: Bar, session: Session, look: Look, shadow: Boolean, modifier: Modifier) {
    val c = look.c
    val sizes = look.sizes
    val shape = RoundedCornerShape(sizes.tabsRadius)
    val below = with(LocalDensity.current) { whole(6.dp) }
    Row(
        modifier
            .semantics { contentDescription = bar.says }
            .then(if (shadow) Modifier.dropShadow(shape, Shadow(radius = 20.dp, color = c.barShadow, offset = DpOffset(0.dp, below))) else Modifier)
            // The line around the bar is part of its size, as a border is in CSS.
            .lined(c.card, c.line, 1.dp, sizes.tabsRadius)
            // What is under the bar gets none of the taps that land on it.
            .pointerInput(Unit) { }
            .padding(sizes.tabsPadding + 1.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        when (bar) {
            is TabsBar -> for (tab in bar.tabs) TabOf(tab, look) { if (!session.measuring) session.app.screens.show(tab.id) }
            is TransportBar -> Transport(bar, session, look)
        }
    }
}

/** One screen: its icon over its name. The one that shows has a capsule of its own. */
@Composable
private fun TabOf(tab: BarTab, look: Look, onShow: () -> Unit) {
    val c = look.c
    val sizes = look.sizes
    val on = tab.on
    Column(
        Modifier
            .drawBehind { if (on) drawField(c.accentSoft, sizes.tabRadius.toPx()) }
            .clickable(interactionSource = null, indication = null, role = Role.Tab, onClick = onShow)
            .semantics { selected = on }
            .padding(start = sizes.tabSide, end = sizes.tabSide, top = sizes.tabTop, bottom = sizes.tabBottom),
        verticalArrangement = Arrangement.spacedBy(sizes.tabGap),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        val icon = TAB_ICONS.getValue(tab.id)
        Spacer(Modifier.size(sizes.tabIcon).drawBehind { draw(icon, if (on) c.accent else c.muted2) })
        BasicText(tab.label, style = (if (on) look.type.tabOn else look.type.tab).copy(fontSize = sizes.tabLabel), maxLines = 1)
    }
}

/** The routine's buttons: back to the hold before, pause or carry on, on to the next hold, and End. */
@Composable
private fun Transport(bar: TransportBar, session: Session, look: Look) {
    val c = look.c
    val sizes = look.sizes
    // Two apart, and the line between Skip and End has 8 more on either side.
    RoundSign(Icons.back, RoutineWords.SAY_PREVIOUS, look) { session.routine { back() } }
    Spacer(Modifier.width(2.dp))
    PlayPause(bar, look) { session.routine { playPause() } }
    Spacer(Modifier.width(2.dp))
    RoundSign(Icons.skip, RoutineWords.SAY_SKIP, look) { session.routine { skip() } }
    Spacer(Modifier.padding(horizontal = 10.dp).width(1.dp).height(sizes.playButton - 14.dp).background(c.line))
    Box(
        Modifier
            .height(sizes.playButton)
            .clickable(interactionSource = null, indication = null, role = Role.Button) { session.routine { exit() } }
            .padding(horizontal = sizes.endSide),
        contentAlignment = Alignment.Center,
    ) {
        BasicText(RoutineWords.END, style = look.type.end.copy(fontSize = sizes.endLabel), maxLines = 1)
    }
}

/** An arrow of the routine's bar, with room around it for a finger. */
@Composable
private fun RoundSign(icon: Icon, say: String, look: Look, onTap: () -> Unit) {
    Box(
        Modifier
            .size(look.sizes.roundButton)
            .clickable(interactionSource = null, indication = null, role = Role.Button, onClick = onTap)
            .semantics { contentDescription = say },
        contentAlignment = Alignment.Center,
    ) {
        Spacer(Modifier.size(look.sizes.roundIcon).drawBehind { draw(icon, look.c.muted2) })
    }
}

/** The round button in the middle, with two bars on it while the clock runs and the sign to play while it stands. */
@Composable
private fun PlayPause(bar: TransportBar, look: Look, onTap: () -> Unit) {
    val c = look.c
    val sizes = look.sizes
    Spacer(
        Modifier
            .size(sizes.playButton)
            .clickable(interactionSource = null, indication = null, role = Role.Button, onClick = onTap)
            .semantics { contentDescription = bar.playPause }
            .drawBehind {
                drawKept(PlayButton(bar.running, c)) {
                    drawCircle(c.accent)
                    inset((size.minDimension - sizes.playIcon.toPx()) / 2) { strokes(if (bar.running) Icons.pause else Icons.play, c.doneInk) }
                }
            },
    )
}

/** Which of the round button's two drawings, in which theme. */
private data class PlayButton(val running: Boolean, val c: Palette)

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
