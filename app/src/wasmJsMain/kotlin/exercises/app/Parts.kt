package exercises.app

import androidx.compose.foundation.clickable
import androidx.compose.foundation.indication
import androidx.compose.foundation.interaction.InteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.Measurable
import androidx.compose.ui.layout.Placeable
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.text
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.constrainHeight
import androidx.compose.ui.unit.constrainWidth
import androidx.compose.ui.unit.dp
import kotlin.math.roundToInt

// What several of the screens are made of.

/**
 * What stands at the top, what stands at the foot, and between the two the
 * rest, in the middle of the room that is left. Where that room is too small
 * the whole is as high as what it holds, and whoever holds it scrolls.
 */
@Composable
internal fun TopMiddleFoot(modifier: Modifier, head: @Composable () -> Unit, body: @Composable () -> Unit, foot: @Composable () -> Unit) {
    Layout(contents = listOf(head, body, foot), modifier = modifier) { (heads, bodies, feet), constraints ->
        val free = constraints.copy(minHeight = 0, maxHeight = Constraints.Infinity)
        val top = heads.map { it.measure(free) }
        val bottom = feet.map { it.measure(free) }
        val taken = top.sumOf { it.height } + bottom.sumOf { it.height }
        val middle = bodies.map { it.measure(free.copy(minHeight = (constraints.minHeight - taken).coerceAtLeast(0))) }
        val height = (taken + middle.sumOf { it.height }).coerceAtLeast(constraints.minHeight)
        layout(constraints.maxWidth, height) {
            // What is in the middle fills the room that is left, so what follows it ends at the foot.
            var y = 0
            for (part in top + middle + bottom) {
                part.placeRelative(0, y)
                y += part.height
            }
        }
    }
}

/**
 * Things side by side on as many lines as they need, as CSS wraps them: each
 * is as wide as it would be alone, and those of one line are equally high.
 *
 * @param across how far apart they stand on a line, and [down] one line from the next
 * @param end a line ends at the right edge, where it does not fill the room
 */
@Composable
internal fun InLines(across: Dp, down: Dp, modifier: Modifier = Modifier, end: Boolean = false, content: @Composable () -> Unit) {
    Layout(content, modifier) { things, constraints ->
        val gap = across.roundToPx()
        val lines = mutableListOf<MutableList<Pair<Measurable, Int>>>()
        var room = 0
        for (thing in things) {
            val wide = thing.maxIntrinsicWidth(Constraints.Infinity).coerceAtMost(constraints.maxWidth)
            if (lines.isEmpty() || wide > room) {
                lines += mutableListOf<Pair<Measurable, Int>>()
                room = constraints.maxWidth
            }
            lines.last() += thing to wide
            room -= wide + gap
        }
        val measured = lines.map { line ->
            val high = line.maxOf { (thing, wide) -> thing.minIntrinsicHeight(wide) }
            line.map { (thing, wide) -> thing.measure(Constraints.fixed(wide, high)) }
        }
        fun wide(line: List<Placeable>) = line.sumOf { it.width } + gap * (line.size - 1)
        val width = constraints.constrainWidth(measured.maxOfOrNull(::wide) ?: 0)
        val next = down.roundToPx()
        layout(width, constraints.constrainHeight(measured.sumOf { it[0].height + next } - next)) {
            var y = 0
            for (line in measured) {
                var x = if (end) width - wide(line) else 0
                for (thing in line) {
                    thing.place(x, y)
                    x += thing.width + gap
                }
                y += line[0].height + next
            }
        }
    }
}

/**
 * A line of the height CSS gives it, where that is less than the letters
 * need: the classic app writes its large numbers in a line as high as the
 * font's size (`line-height: 1`), and the letters reach over it above and
 * below. A text of Compose is never lower than its font, so the text keeps
 * its own height and stands in the middle of the room it is given here.
 */
internal fun Modifier.lineOf(height: Dp) = layout { measurable, constraints ->
    val text = measurable.measure(constraints)
    val line = height.roundToPx()
    layout(text.width, line) { text.place(0, (line - text.height) / 2) }
}

/** Text of one line or more, of which each is so [high] in CSS: together as high as a browser makes them, to the nearest pixel. */
internal fun Modifier.eachLineOf(high: Dp) = layout { measurable, constraints ->
    val text = measurable.measure(constraints)
    val line = high.toPx()
    layout(text.width, ((text.height / line).roundToInt().coerceAtLeast(1) * line).roundToInt()) { text.place(0, 0) }
}

/** How high a line of this style is in CSS, which has fractions of a pixel. */
internal val TextStyle.line: Dp get() = (fontSize.value * lineHeight.value).dp

/**
 * One text under another, [gap] apart, which together are as high as a
 * browser makes them, to the nearest pixel. Compose makes every line a whole
 * number of pixels high, and down a list of rows with two lines each that
 * adds up to several points.
 *
 * @param content the two, each of any number of lines
 * @param upper how high a line of the one is, and [lower] of the other
 */
@Composable
internal fun TwoTexts(upper: Dp, lower: Dp, gap: Dp, modifier: Modifier = Modifier, end: Boolean = false, content: @Composable () -> Unit) {
    Layout(content, modifier) { texts, constraints ->
        val (first, second) = texts.map { it.measure(constraints.copy(minWidth = 0, minHeight = 0)) }
        fun high(text: Placeable, line: Float) = (text.height / line).roundToInt().coerceAtLeast(1) * line
        val under = high(first, upper.toPx()) + gap.toPx()
        val width = constraints.constrainWidth(maxOf(first.width, second.width))
        layout(width, constraints.constrainHeight((under + high(second, lower.toPx())).roundToInt())) {
            first.place(if (end) width - first.width else 0, 0)
            second.place(if (end) width - second.width else 0, under.roundToInt())
        }
    }
}

/**
 * A number in large digits, in a line of the height that CSS gives it
 * ([lineOf]).
 *
 * Skia draws letters of 162 pixels and more in a way of their own, from a
 * picture that says of each place how far off the letter's edge is. The
 * player's number is that large on an iPhone, which has three pixels to a
 * point, and nothing else of the app is. That would be one more kind of
 * drawing (Kept.kt), and the screen would stand still for it when the first
 * exercise opens. So a number of that size is written on the processor, once
 * for each new number, and drawn as a picture.
 */
@Composable
internal fun LargeNumber(number: String, line: Dp, style: TextStyle) {
    val asPicture = with(LocalDensity.current) { style.fontSize.toPx() } >= 162f
    val written = remember { WrittenNumber() }
    BasicText(
        number,
        if (asPicture) Modifier.lineOf(line).drawWithContent { written.picture(this, style.color)?.let { drawPicture(it) } } else Modifier.lineOf(line),
        style = style, maxLines = 1, onTextLayout = { written.text = it },
    )
}

/** The number that shows, as a picture. It is made when the first frame with it is drawn. */
private class WrittenNumber {
    var text: TextLayoutResult? = null

    private var picture: ImageBitmap? = null
    private var isOf: Pair<TextLayoutResult, Color>? = null

    fun picture(scope: DrawScope, color: Color): ImageBitmap? {
        val text = text ?: return null
        if (isOf != text to color) {
            picture = scope.pictureOf(text.size.width, text.size.height) { drawText(text, color) }
            isOf = text to color
        }
        return picture
    }
}

/**
 * A sign on a round field that shows while a finger rests on its button. That
 * can be larger than the field: a finger is given the room around a small
 * sign as well, and sees which one it has.
 *
 * @param across the field's size
 * @param touched what the button's `clickable` hears of fingers. Null for a sign without a field
 */
@Composable
internal fun RoundSign(icon: Icon, across: Dp, touched: InteractionSource?, look: Look) {
    val pressed = remember(look.c) { Pressed.onRound(look.c.line) }
    Box(Modifier.size(across).then(if (touched != null) Modifier.indication(touched, pressed) else Modifier), contentAlignment = Alignment.Center) {
        Spacer(Modifier.size(18.dp).drawBehind { draw(icon, look.c.muted) })
    }
}

/** Small words that are drawn in capitals. A screen reader is told them as they are written, and that they are the name of what follows where they are ([heads]). */
@Composable
internal fun Label(words: String, style: TextStyle, modifier: Modifier = Modifier, heads: Boolean = false) {
    val told = Modifier.clearAndSetSemantics {
        text = AnnotatedString(words)
        if (heads) heading()
    }
    Words(words.uppercase(), style, modifier.then(told), maxLines = 1)
}

private val Shrunk985 = Pressed.shrunkTo(0.985f)

/** A large button: at the foot of the player, on the page after its last exercise and on the one after a série. */
@Composable
internal fun WideButton(words: String, look: Look, onTap: () -> Unit) {
    BasicText(
        words,
        Modifier
            .widthIn(max = 520.dp).fillMaxWidth()
            .clickable(interactionSource = null, indication = Shrunk985, role = Role.Button, onClick = onTap)
            .field(look.c.accent, 16.dp)
            .padding(15.dp),
        style = look.type.done, maxLines = 1,
    )
}

/** The same for the less likely of two: a line around it in place of the accent, as Cancel has it on the keypad. */
@Composable
internal fun PaleWideButton(words: String, look: Look, onTap: () -> Unit) {
    BasicText(
        words,
        Modifier
            .widthIn(max = 520.dp).fillMaxWidth()
            .clickable(interactionSource = null, indication = Shrunk985, role = Role.Button, onClick = onTap)
            .lined(look.c.card, look.c.lineStrong, 1.5.dp, 16.dp)
            .padding(15.dp),
        style = look.type.donePale, maxLines = 1,
    )
}

private val ShrunkAnswer = Pressed.shrunkTo(0.97f)

/**
 * The answer that does it, to what lies over the screen and waits for one.
 *
 * @param takesAway it takes something away, and is red
 */
@Composable
internal fun Answer(words: String, look: Look, modifier: Modifier = Modifier, takesAway: Boolean = false, onTap: () -> Unit) {
    val c = look.c
    BasicText(
        words,
        modifier
            .clickable(interactionSource = null, indication = ShrunkAnswer, role = Role.Button, onClick = onTap)
            .field(if (takesAway) c.danger else c.accent, 14.dp)
            .padding(vertical = 14.dp),
        style = if (takesAway) look.type.answerTakesAway else look.type.answerDoes, maxLines = 1,
    )
}

/** Any other answer, with a line around it: "Cancel", or another way to go on. */
@Composable
internal fun PaleAnswer(words: String, look: Look, modifier: Modifier = Modifier, onTap: () -> Unit) {
    val c = look.c
    BasicText(
        words,
        modifier
            .clickable(interactionSource = null, indication = ShrunkAnswer, role = Role.Button, onClick = onTap)
            .lined(c.card, c.lineStrong, 1.5.dp, 14.dp)
            .padding(vertical = 14.dp),
        style = look.type.answer, maxLines = 1,
    )
}

/** Two answers side by side: first the one that leaves everything as it is. */
@Composable
internal fun TwoAnswers(no: String, yes: String, look: Look, modifier: Modifier = Modifier, takesAway: Boolean = false, onNo: () -> Unit, onYes: () -> Unit) {
    Row(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        PaleAnswer(no, look, Modifier.weight(1f), onNo)
        Answer(yes, look, Modifier.weight(1f), takesAway, onYes)
    }
}

/**
 * Makes what is drawn here fainter: over it lies a veil of the colour that
 * is under it. On the screen that is the classic app's `opacity` to the last
 * bit, and it is made of what the app draws anyway. Pictures and letters
 * drawn half transparent would be a kind of drawing of their own (Kept.kt).
 *
 * @param under the colour of what this stands on
 * @param shows how much of it still shows, from 0 to 1
 * @param radius the veil's corners, which are those of the field it lies on
 */
internal fun Modifier.fainter(under: Color, shows: Float, radius: Dp): Modifier = drawWithContent {
    drawContent()
    drawField(under.copy(alpha = 1f - shows), radius.toPx())
}

/**
 * A bar with round ends, and what is filled of it.
 *
 * @param filled from 0 to 1
 * @param radius of its corners, which are no rounder than the bar and its filling have the room for, as in CSS
 */
internal fun DrawScope.drawBar(filled: Double, c: Palette, radius: Float, topLeft: Offset = Offset.Zero, size: Size = this.size) {
    drawField(c.track, radius, topLeft, size)
    val width = size.width * filled.toFloat()
    // Two pixels at the least, as soon as there is anything: a narrower field is one more kind of drawing (drawField).
    if (width > 0f) drawField(c.accent, radius, topLeft, Size(width.coerceAtLeast(2f), size.height))
}
