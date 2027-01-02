package exercises.app

import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.Velocity
import androidx.compose.ui.unit.dp
import exercises.core.HeatDay
import exercises.core.HeatWeek
import exercises.core.HistoryWords
import exercises.core.LogPage
import kotlin.math.floor
import kotlin.math.roundToInt

// The calendar of the History screen: a square for every day since the first
// that was logged, a week to a row, the stronger coloured the more was done.
// Five weeks show, this one at the foot, and the rest is found by scrolling
// back. After the classic app's (css/style.css, "heat-grid").

/** The column for the name of a month, and the room between two squares. */
private val MONTH = 24.dp
private val GAP = 5.dp

/** The weeks that show at a time. */
private const val WEEKS = 5

/** Over the first week. Behind the head of the calendar while a later one is at the top. */
private val OVER = 4.dp

/** The colour of a day, from nothing done to a lot. */
private fun Palette.heat(level: Int): Color = when (level) {
    0 -> track
    1 -> heat1
    2 -> heat2
    else -> accent
}

@Composable
internal fun CalendarCard(page: LogPage, look: Look, measurer: TextMeasurer, modifier: Modifier) {
    val c = look.c
    val type = look.type
    Column(modifier.padding(top = 12.dp).lined(c.card, c.line, 1.dp, 14.dp).padding(horizontal = 13.dp, vertical = 12.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.weight(1f)) { BasicText(sinceWhen(page, type), Modifier.eachLineOf(type.heatSince.line), style = type.heatSince) }
            Row(horizontalArrangement = Arrangement.spacedBy(3.dp), verticalAlignment = Alignment.CenterVertically) {
                BasicText(HistoryWords.LESS, style = type.heatSmall, maxLines = 1)
                for (level in 0..3) Spacer(Modifier.size(9.dp).field(c.heat(level), 3.dp))
                BasicText(HistoryWords.MORE, style = type.heatSmall, maxLines = 1)
            }
        }
        Spacer(Modifier.height(9.dp))
        Row(Modifier.fillMaxWidth().height(type.heatWeekday.line).padding(start = MONTH + GAP), horizontalArrangement = Arrangement.spacedBy(GAP), verticalAlignment = Alignment.CenterVertically) {
            for (weekday in HistoryWords.WEEKDAYS) {
                Box(Modifier.weight(1f), contentAlignment = Alignment.Center) { BasicText(weekday, style = type.heatWeekday, maxLines = 1) }
            }
        }
        Weeks(page.weeks, look, measurer)
    }
}

/**
 * Since when something is logged, and behind it how many weeks in a row it
 * was by now, which is v2's own. Where there is no room for both beside the
 * shades, the second goes over to a line of its own.
 */
private fun sinceWhen(page: LogPage, type: Type): AnnotatedString = buildAnnotatedString {
    append(page.since?.let { HistoryWords.SINCE + it } ?: HistoryWords.LAST_WEEKS)
    page.inARow?.let {
        append("\u00a0· ")
        withStyle(type.heatInARow) { append(it.replace(' ', '\u00a0')) }
    }
}

/**
 * The squares, in a window of their own that shows five weeks. Every page
 * that the core draws opens it on this week again, as in the classic app,
 * and so does a screen that becomes wider or narrower. The classic app keeps
 * the height it measured until it draws the page again: after a phone was
 * turned it shows more weeks than five or fewer, and not this one.
 *
 * They are one drawing and not a thing each: two years are more than eight
 * hundred. Only the weeks in the window are drawn. A screen reader is told
 * nothing of them, because the list says the same in words. A mouse that
 * rests on one is told which day it is and how much was done.
 */
@Composable
private fun Weeks(weeks: List<HeatWeek>, look: Look, measurer: TextMeasurer) {
    val c = look.c
    val names = remember(weeks, look.type, measurer) {
        weeks.mapNotNull { it.label }.distinct().associateWith { measurer.measure(it, look.type.heatMonth, maxLines = 1) }
    }
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val side = (maxWidth - MONTH - GAP * 7) / 7
        val step = side + GAP
        val place = remember(weeks, side) { ScrollState(Int.MAX_VALUE) }
        Box(Modifier.fillMaxWidth().height((step.value * WEEKS - GAP.value).roundToInt().dp).keepsItsScroll().verticalScroll(place)) {
            Spacer(
                Modifier.fillMaxWidth().height(OVER + step * weeks.size - GAP).saysToAMouse { dayAt(it, weeks, side)?.title }.drawBehind {
                    val each = step.toPx()
                    val over = OVER.toPx()
                    val shown = place.viewportSize.toFloat()
                    val first = floor((place.value - over) / each).toInt().coerceAtLeast(0)
                    for (at in first until weeks.size) {
                        val top = over + at * each
                        if (top > place.value + shown) break
                        val week = weeks[at]
                        week.label?.let { drawMonth(names.getValue(it), top + side.toPx() / 2) }
                        week.days.forEachIndexed { on, day ->
                            val color = c.heat(day.level)
                            // To whole pixels, as a browser draws the edges of a box.
                            val left = (MONTH + GAP + step * on).toPx()
                            drawSquare(if (day.future) color.copy(alpha = 0.35f) else color, left, top, side)
                        }
                    }
                },
            )
        }
    }
}

/** The day whose square lies there. Between two squares lies none. */
private fun Density.dayAt(place: Offset, weeks: List<HeatWeek>, side: Dp): HeatDay? {
    val each = (side + GAP).toPx()
    val across = place.x - (MONTH + GAP).toPx()
    val down = place.y - OVER.toPx()
    val on = floor(across / each).toInt()
    val at = floor(down / each).toInt()
    if (across - on * each >= side.toPx() || down - at * each >= side.toPx()) return null
    return weeks.getOrNull(at)?.days?.getOrNull(on)
}

private fun DrawScope.drawSquare(color: Color, left: Float, top: Float, side: Dp) {
    val from = Offset(left.roundToInt().toFloat(), top.roundToInt().toFloat())
    val to = Offset((left + side.toPx()).roundToInt().toFloat(), (top + side.toPx()).roundToInt().toFloat())
    drawField(color, 4.dp.toPx(), from, Size(to.x - from.x, to.y - from.y))
}

/** The name of a month beside its first week: it ends one point before its column does, in the middle of the row. */
private fun DrawScope.drawMonth(name: TextLayoutResult, middle: Float) {
    val left = (MONTH - 1.dp).toPx() - name.size.width
    drawText(name, topLeft = Offset(left.roundToInt().toFloat(), (middle - name.size.height / 2f).roundToInt().toFloat()))
}

/**
 * What this scrolls stays in it: at its end the page around it does not go
 * on, neither under a finger nor under the wheel. The classic app says so
 * with `overscroll-behavior: contain`.
 */
private fun Modifier.keepsItsScroll(): Modifier = this
    .nestedScroll(ItsOwn)
    .pointerInput(Unit) {
        awaitPointerEventScope {
            while (true) {
                val event = awaitPointerEvent()
                if (event.type == PointerEventType.Scroll) event.changes.forEach { it.consume() }
            }
        }
    }

private object ItsOwn : NestedScrollConnection {
    override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset = available
    override suspend fun onPostFling(consumed: Velocity, available: Velocity): Velocity = available
}
