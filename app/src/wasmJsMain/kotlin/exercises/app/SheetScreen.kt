package exercises.app

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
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
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.shadow.Shadow
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.dialog
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.offset
import exercises.core.ExerciseSheet
import exercises.core.HistoryWords
import exercises.core.SheetBar
import kotlin.math.roundToInt

// The sheet of an exercise: what was done of it on one day, lifted out of the
// History screen's list as a card of its own. What it says is the core's
// (HistoryEngine.sheet, ExerciseSheet), and is what it said when it opened.
// This file draws it after the classic app's (css/style.css, "history: the
// exercise sheet") and hands taps on.

/** The card is as wide as this on every device: it is a card and not a screen. */
private val CARD = 320.dp

/** The room beside it in a window that is narrower, and what is left over it and under it where it has to be scrolled. */
private val BESIDE = 24.dp
private val OVER = 8.dp
private val ROUND = 24.dp

/** How high a bar of the year is at the most, and how wide. */
private val BAR_HIGH = 92.dp
private val BAR_WIDE = 26.dp

/**
 * The sheet, where one is open: a card in the middle of the dimmed screen. A
 * tap beside it closes it, and nothing under it takes a tap. A screen reader
 * is told of the sheet alone (Root sees to that).
 *
 * In a window that is lower than the card the whole can be scrolled. The
 * classic app cuts the card's top off there, with the cross that is on it.
 *
 * @param lifted the sheet as the core publishes it, null while none is open
 */
@Composable
internal fun SheetLayer(session: Session, lifted: State<ExerciseSheet?>, look: Look, height: Dp) {
    val sheet = lifted.value ?: return
    val history = session.app.history
    val c = look.c
    val place = rememberScrollState()
    val below = with(LocalDensity.current) { whole(24.dp) }
    Box(
        Modifier
            .fillMaxSize().background(c.dim)
            .pointerInput(history) { detectTapGestures { history.closeSheet() } }
            .verticalScroll(place).inTheMiddle(height),
    ) {
        Column(
            Modifier
                .widthIn(max = CARD).fillMaxWidth()
                .semantics {
                    dialog()
                    contentDescription = sheet.name
                }
                .dropShadow(RoundedCornerShape(ROUND), Shadow(radius = 70.dp, color = c.cardShadow, offset = DpOffset(0.dp, below)))
                .lined(c.card, c.line, 1.dp, ROUND)
                // A tap on the card that no button of it takes is not beside it.
                .pointerInput(Unit) { detectTapGestures { } }
                .padding(1.dp),
        ) {
            Top(sheet, session, look)
            Column(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 13.dp, bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                TwoTexts(look.type.sheetName.line, look.type.sheetAbout.line, gap = 1.dp) {
                    Words(sheet.name, look.type.sheetName, Modifier.semantics { heading() })
                    Words(sheet.about, look.type.sheetAbout)
                }
                Totals(sheet, look)
                if (sheet.sets.isNotEmpty()) Sets(sheet, look)
                if (sheet.bars.isNotEmpty()) Year(sheet.bars, look)
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Open(look, Modifier.weight(1f)) { session.openFromSheet() }
                    Delete(look) { history.deleteSheet() }
                }
            }
        }
    }
}

/** Puts the card in the middle of the window, and where the window is lower than the card and the room it keeps, into a page that is as high as both. */
private fun Modifier.inTheMiddle(window: Dp): Modifier = layout { measurable, constraints ->
    val card = measurable.measure(constraints.offset(horizontal = -2 * BESIDE.roundToPx()).copy(minWidth = 0, minHeight = 0))
    val high = maxOf(window.roundToPx(), card.height + 2 * OVER.roundToPx())
    layout(constraints.maxWidth, high) { card.place((constraints.maxWidth - card.width) / 2, (high - card.height) / 2) }
}

/** The figure on its tint, and over it the group with how long ago it was, and the cross. */
@Composable
private fun Top(sheet: ExerciseSheet, session: Session, look: Look) {
    val c = look.c
    DisposableEffect(sheet.exercise) { onDispose { session.thumbs.hides(sheet.exercise) } }
    Box(
        Modifier.fillMaxWidth().drawBehind {
            // The upper corners are the card's, a line further in. The lower ones are none.
            val radius = (ROUND - 1.dp).toPx()
            drawField(c.panel, radius)
            drawRect(c.panel, Offset(0f, radius.roundToInt().toFloat()), Size(size.width, size.height - radius.roundToInt()))
        },
    ) {
        if (sheet.known) {
            Thumb(sheet.exercise, session.thumbs, Modifier.align(Alignment.TopCenter).padding(top = 10.dp, bottom = 6.dp).size(190.dp, 158.33.dp))
        } else {
            Spacer(Modifier.height(174.33.dp))
        }
        BasicText(
            sheet.chip,
            Modifier.padding(start = 12.dp, top = 10.dp).field(c.accentSoft, 999.dp).padding(horizontal = 9.dp, vertical = 2.dp),
            style = look.type.sheetChip, maxLines = 1,
        )
        Box(
            Modifier
                .align(Alignment.TopEnd)
                .clickable(interactionSource = null, indication = null, role = Role.Button) { session.app.history.closeSheet() }
                .semantics { contentDescription = HistoryWords.SAY_CLOSE_SHEET }
                // The round button is 30 across. A finger has the room around it as well, out to the card's edge.
                .padding(start = 8.dp, end = 10.dp, top = 8.dp, bottom = 8.dp)
                .size(30.dp).lined(c.card, c.line, 1.dp, 15.dp),
            contentAlignment = Alignment.Center,
        ) {
            Spacer(Modifier.size(15.dp).drawBehind { draw(Icons.cross, c.muted2) })
        }
    }
}

/** Two numbers or three, between two lines. */
@Composable
private fun Totals(sheet: ExerciseSheet, look: Look) {
    val line = with(LocalDensity.current) { border(1.dp).toDp() }
    Row(
        Modifier
            .fillMaxWidth()
            .drawBehind {
                val high = border(1.dp)
                drawRect(look.c.track, size = Size(size.width, high))
                drawRect(look.c.track, Offset(0f, size.height - high), Size(size.width, high))
            }
            .padding(vertical = 10.dp + line),
    ) {
        for (total in sheet.totals) {
            Column(
                Modifier.weight(1f).semantics(mergeDescendants = true) { },
                verticalArrangement = Arrangement.spacedBy(2.dp), horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                BasicText(total.value, style = look.type.sheetTotal, maxLines = 1)
                Label(total.label, look.type.sheetTotalSays)
            }
        }
    }
}

/** "Logged 30 · 30 · 28 reps at 40 kg — 9:12, 9:19", with what was done in ink. */
@Composable
private fun Sets(sheet: ExerciseSheet, look: Look) {
    val strong = look.type.sheetSetsStrong
    val words = remember(sheet, strong) {
        buildAnnotatedString {
            append(HistoryWords.LOGGED)
            withStyle(strong) { append(sheet.sets) }
            if (sheet.reps) append(HistoryWords.REPS)
            sheet.weight?.let {
                append(HistoryWords.AT)
                withStyle(strong) { append(it) }
            }
            if (sheet.times.isNotEmpty()) append(HistoryWords.WHEN + sheet.times)
        }
    }
    BasicText(words, style = look.type.sheetSets)
}

/** The year's weights: two months to a bar, with the weight over it and the later month under it. */
@Composable
private fun Year(bars: List<SheetBar>, look: Look) {
    val c = look.c
    val type = look.type
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        for (bar in bars) {
            Column(
                Modifier.weight(1f).semantics(mergeDescendants = true) { },
                verticalArrangement = Arrangement.spacedBy(4.dp), horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                BasicText(bar.value, style = if (bar.now) type.sheetBarSaysNow else type.sheetBarSays, maxLines = 1)
                Spacer(
                    Modifier.widthIn(max = BAR_WIDE).fillMaxWidth().height(BAR_HIGH).drawBehind {
                        if (bar.none) drawBar(3.dp.toPx(), c.track)
                        else drawBar(size.height * ((bar.height ?: 0.0) / 100).toFloat(), if (bar.now) c.accent else c.heat2)
                    },
                )
                BasicText(bar.month, style = type.sheetBarMonth, maxLines = 1)
            }
        }
    }
}

/**
 * A bar that stands on the foot of its place, rounder at its top than at its
 * foot: two fields over each other, which are a kind of drawing that the app
 * has anyway (Kept.kt). A low one is a single field.
 */
private fun DrawScope.drawBar(height: Float, color: Color) {
    val high = height.roundToInt().toFloat()
    if (high <= 0f) return
    val top = size.height - high
    val upper = 4.dp.toPx()
    val lower = 2.dp.toPx()
    if (high < (upper + lower) * 2) {
        drawField(color, lower, Offset(0f, top), Size(size.width, high))
        return
    }
    drawField(color, upper, Offset(0f, top), Size(size.width, high - lower.roundToInt()))
    val from = top + upper.roundToInt()
    drawField(color, lower, Offset(0f, from), Size(size.width, size.height - from))
}

@Composable
private fun Open(look: Look, modifier: Modifier, onTap: () -> Unit) {
    Row(
        modifier
            .clickable(interactionSource = null, indication = null, role = Role.Button, onClick = onTap)
            .field(look.c.accent, 12.dp)
            .padding(11.dp),
        horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally), verticalAlignment = Alignment.CenterVertically,
    ) {
        BasicText(HistoryWords.OPEN_EXERCISE, style = look.type.sheetOpen, maxLines = 1)
        Spacer(Modifier.size(13.dp).drawBehind { draw(Icons.chevron, look.c.doneInk) })
    }
}

@Composable
private fun Delete(look: Look, onTap: () -> Unit) {
    Box(
        Modifier
            .size(42.dp)
            .clickable(interactionSource = null, indication = null, role = Role.Button, onClick = onTap)
            .semantics { contentDescription = HistoryWords.SAY_DELETE_SETS }
            .lined(look.c.card, look.c.lineStrong, 1.5.dp, 12.dp),
        contentAlignment = Alignment.Center,
    ) {
        Spacer(Modifier.size(16.dp).drawBehind { draw(Icons.bin, look.c.danger) })
    }
}
