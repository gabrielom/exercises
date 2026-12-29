package exercises.app

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.input.pointer.changedToDown
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.dialog
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.text
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import exercises.core.Keypad
import exercises.core.KeypadState
import exercises.core.KeypadWords
import exercises.core.PlayerWords
import kotlin.math.floor

// The keypad for a weight that is typed in full: v2's own, where the classic
// app has the browser ask (`prompt` in js/app.js). What it asks, what its
// keys make of the number and what OK does with it is the core's (Keypad).
// This file draws what the core says and hands on taps.
//
// The classic app has no page to draw it after. It is made of what the
// player is made of: a card with a line around it on a dimmed screen, the
// soft tint behind a weight, the accent of the large button.

/** A key is this high where the window has the room, and never lower than the second. */
private val KEY = 54.dp
private val KEY_LEAST = 30.dp

/** Between two keys, and between the two buttons under them. */
private val GAP = 8.dp

/** The card keeps this far from the edges of the window, and its parts this far from its own. */
private val AROUND = 12.dp
private val WITHIN = 16.dp

/** The room for the number, and what Cancel and OK come to: a line of the large button's words and 14 over and under it. */
private val NUMBER = 58.dp
private val ANSWER = 50.5.dp

/** The card is no wider than this on a phone, and this wide where it stands in the middle of a wide window. */
private val CARD_MOST = 400.dp
private val CARD_WIDE = 340.dp

/** In a window that is low and wide, a phone on its side, the keys stand beside the number: they are this wide together. */
private val KEYS_BESIDE = 228.dp

/** The digits as they stand on the keys, row by row. Under them: the point, the 0, and the key that erases. */
private val ROWS = listOf("123", "456", "789")

/**
 * The keypad, where one is open: over the player, which takes nothing while
 * it is there. At the foot of a phone's screen, in the middle of a wide
 * window. Only OK and Cancel close it: a tap beside it does nothing, so a
 * number that is half typed is not lost to a finger that missed a key.
 *
 * A screen reader is told that this is a question which waits for its
 * answer, and of the question, the number as far as it is typed, and the
 * keys, and of nothing under them (Root sees to that).
 *
 * @param asking the keypad's state as the core publishes it, null while closed
 */
@Composable
internal fun KeypadLayer(session: Session, asking: State<KeypadState?>, look: Look, width: Dp, height: Dp, safeBottom: Dp) {
    val state = asking.value ?: return
    val keypad = session.app.keypad
    val c = look.c
    val wide = width >= 768.dp && height >= 600.dp
    val under = if (wide) AROUND else maxOf(AROUND, safeBottom)
    // What the card holds besides its keys, where all of it stands in one column. The question has two lines at most.
    val fixed = WITHIN * 2 + 38.dp + 10.dp + NUMBER + 12.dp + GAP * 3 + 12.dp + ANSWER
    val room = height - AROUND - under
    // A phone on its side: the keys beside the number, where one column would not have the room for keys of a finger's size.
    val beside = !wide && room < fixed + 44.dp * 4 && width >= 520.dp
    val key = if (beside) {
        ((room - WITHIN * 2 - GAP * 3) / 4).coerceIn(KEY_LEAST, KEY)
    } else {
        ((room - fixed) / 4).coerceIn(KEY_LEAST, KEY)
    }

    // Nothing under the keypad gets a tap, a drag or a push of the wheel.
    Box(Modifier.fillMaxSize().background(c.dim).pointerInput(Unit) { }) {
        val card = Modifier
            .align(if (wide) Alignment.Center else Alignment.BottomCenter)
            .padding(start = AROUND, end = AROUND, top = AROUND, bottom = under)
            .width(if (wide) CARD_WIDE else if (beside) minOf(width - AROUND * 2, 560.dp) else minOf(width - AROUND * 2, CARD_MOST))
            .semantics {
                dialog()
                contentDescription = state.title
            }
            .lined(c.card, c.line, 1.dp, 22.dp)
            .padding(WITHIN)
        if (beside) {
            Row(card, horizontalArrangement = Arrangement.spacedBy(WITHIN), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                    Question(state.title, look)
                    Spacer(Modifier.height(10.dp))
                    Number(state, look)
                    Spacer(Modifier.height(12.dp))
                    Answers(keypad, look)
                }
                Keys(state, keypad, look, key, Modifier.width(KEYS_BESIDE))
            }
        } else {
            Column(card, horizontalAlignment = Alignment.CenterHorizontally) {
                Question(state.title, look)
                Spacer(Modifier.height(10.dp))
                Number(state, look)
                Spacer(Modifier.height(12.dp))
                Keys(state, keypad, look, key, Modifier.fillMaxWidth())
                Spacer(Modifier.height(12.dp))
                Answers(keypad, look)
            }
        }
    }
}

/** What is asked, in the classic app's words. An exercise's name may hold a character that the app draws. */
@Composable
private fun Question(title: String, look: Look) {
    Words(title, look.type.keypadTitle, Modifier.semantics { heading() }, maxLines = 2)
}

/**
 * The number as far as it is typed, and its unit. While no key was taken
 * the stored weight stands there as a whole, on the soft tint: the next key
 * takes its place, as it would in a field of the browser's that shows its
 * text selected. Once a key was taken, a line stands where the next
 * character goes. It stands still: nothing on this screen moves by itself.
 *
 * A screen reader is told the number with its unit as one thing, and told
 * again when a key changes it.
 */
@Composable
private fun Number(state: KeypadState, look: Look) {
    val c = look.c
    val told = "${state.text} ${PlayerWords.KG}".trim()
    Row(
        Modifier
            .fillMaxWidth().height(NUMBER)
            .clearAndSetSemantics {
                text = AnnotatedString(told)
                liveRegion = LiveRegionMode.Polite
            }
            .lined(c.bg, c.line, 1.dp, 14.dp),
        horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically,
    ) {
        BasicText(
            state.text,
            if (state.whole) Modifier.field(c.accentSoft, 8.dp).padding(horizontal = 8.dp) else Modifier,
            style = if (state.whole) look.type.keypadNumberWhole else look.type.keypadNumber, maxLines = 1,
        )
        if (!state.whole) Spacer(Modifier.padding(start = 3.dp).size(2.dp, 30.dp).background(c.accent))
        BasicText(PlayerWords.KG, Modifier.padding(start = 7.dp), style = look.type.keypadUnit, maxLines = 1)
    }
}

/** The twelve keys. One that would not be taken is dimmed, and a screen reader is told that it is not to be had. */
@Composable
private fun Keys(state: KeypadState, keypad: Keypad, look: Look, key: Dp, modifier: Modifier) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(GAP)) {
        for (row in ROWS) {
            Row(horizontalArrangement = Arrangement.spacedBy(GAP)) {
                for (digit in row) Digit(digit, state.takesDigits, keypad, look, key, Modifier.weight(1f))
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(GAP)) {
            Key(KeypadWords.SAY_POINT, state.takesPoint, keypad, look, key, Modifier.weight(1f), onKey = { keypad.key('.') }) {
                BasicText(KeypadWords.POINT, style = if (state.takesPoint) look.type.keypadKey else look.type.keypadKeyDim, maxLines = 1)
            }
            Digit('0', state.takesDigits, keypad, look, key, Modifier.weight(1f))
            Key(KeypadWords.SAY_ERASE, state.erases, keypad, look, key, Modifier.weight(1f), onKey = { keypad.erase() }) {
                val ink = if (state.erases) look.c.ink else look.c.keyDim
                Spacer(Modifier.size(26.dp).drawBehind { draw(Icons.erase, ink) })
            }
        }
    }
}

@Composable
private fun Digit(digit: Char, taken: Boolean, keypad: Keypad, look: Look, height: Dp, modifier: Modifier) {
    Key(digit.toString(), taken, keypad, look, height, modifier, onKey = { keypad.key(digit) }) {
        BasicText(digit.toString(), style = if (taken) look.type.keypadKey else look.type.keypadKeyDim, maxLines = 1)
    }
}

/**
 * One key. It is taken as the finger comes down and not as it lifts: a
 * number is typed with two thumbs as well, and the second is down before
 * the first has lifted. Each finger that comes down on it is one key.
 * Whether the key does anything is the core's to say, and the core ticks
 * when it does.
 *
 * To a browser a finger has touched the page only when it lifts, so the
 * keypad is told of that too, wherever the finger has slid to by then
 * ([Keypad.touched]): that is when it gets its place in the browser's trail.
 *
 * A key that was taken is lit for as long as its finger stays down, also
 * when it was the last that could be taken and is dimmed from then on.
 *
 * @param say what a screen reader is told the key is
 * @param taken whether the core would take it as things stand: a key that it would not is dimmed
 * @param onKey the key was pressed. True if it was taken.
 */
@Composable
private fun Key(say: String, taken: Boolean, keypad: Keypad, look: Look, height: Dp, modifier: Modifier, onKey: () -> Boolean, content: @Composable () -> Unit) {
    val c = look.c
    val press by rememberUpdatedState(onKey)
    // The pointers whose press was taken and that are still down.
    var lit by remember { mutableStateOf(emptySet<Long>()) }
    Box(
        modifier
            .height(height)
            .pointerInput(keypad) {
                // The pointers that came down on this key and are still down, whether or not it was taken.
                val down = HashSet<Long>()
                awaitPointerEventScope {
                    while (true) {
                        val event = awaitPointerEvent()
                        for (change in event.changes) {
                            val id = change.id.value
                            if (change.changedToDown()) {
                                change.consume()
                                down += id
                                if (press()) lit = lit + id
                            } else if (!change.pressed && down.remove(id)) {
                                lit = lit - id
                                // A press that the device took away arrives as a lift that is used
                                // up already. The page was not touched by it, as a browser sees it.
                                if (!change.isConsumed) keypad.touched()
                            }
                        }
                    }
                }
            }
            .semantics(mergeDescendants = true) {
                role = Role.Button
                contentDescription = say
                if (!taken) disabled()
                onClick { press().also { keypad.touched() } }
            }
            .drawBehind {
                // A line around it, drawn as two fields, one in the other (Kept.kt, `lined`).
                val line = floor(1.dp.toPx()).coerceAtLeast(1f)
                val radius = 14.dp.toPx()
                drawField(c.line, radius)
                drawField(
                    if (lit.isNotEmpty()) c.accentSoft else c.bg, radius - line,
                    Offset(line, line), Size(size.width - 2 * line, size.height - 2 * line),
                )
            },
        contentAlignment = Alignment.Center,
    ) { content() }
}

/** Cancel and OK: the two ways out. They are taken as a finger lifts on them, as every button of the player is. */
@Composable
private fun Answers(keypad: Keypad, look: Look) {
    val c = look.c
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(GAP)) {
        BasicText(
            KeypadWords.CANCEL,
            Modifier
                .weight(1f)
                .clickable(interactionSource = null, indication = ShrunkAnswer, role = Role.Button) { keypad.cancel() }
                .lined(c.card, c.lineStrong, 1.5.dp, 14.dp)
                .padding(vertical = 14.dp),
            style = look.type.keypadCancel, maxLines = 1,
        )
        BasicText(
            KeypadWords.OK,
            Modifier
                .weight(1f)
                .clickable(interactionSource = null, indication = ShrunkAnswer, role = Role.Button) { keypad.enter() }
                .field(c.accent, 14.dp)
                .padding(vertical = 14.dp),
            style = look.type.keypadOk, maxLines = 1,
        )
    }
}

private val ShrunkAnswer = Pressed.shrunkTo(0.97f)
