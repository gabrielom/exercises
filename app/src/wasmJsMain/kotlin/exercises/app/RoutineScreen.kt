package exercises.app

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.InlineTextContent
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.text
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.Placeholder
import androidx.compose.ui.text.PlaceholderVerticalAlign
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import exercises.core.DonePage
import exercises.core.Drawn
import exercises.core.OverviewPage
import exercises.core.RailItem
import exercises.core.RoutinePage
import exercises.core.RoutineWords
import exercises.core.SeriesCard
import exercises.core.SeriesPage
import kotlin.math.roundToInt

// The Routine screen: the overview of the cycle, a série in its player, or
// the page after a série. Which of the three stands there and what is on it
// is the core's (RoutineEngine.page, RoutineWords). This file draws that page
// after the classic app's (css/style.css, "routine") and hands each tap on.
// The buttons of a série that is live stand in the bar at the foot (Bars.kt).

/**
 * @param showing the page as the core publishes it, null while another screen shows
 * @param width the window's, and [height] its height: the app's part of the page
 */
@Composable
internal fun RoutineScreen(session: Session, showing: State<RoutinePage?>, look: Look, width: Dp, height: Dp, safeBottom: Dp) {
    val page = showing.value ?: return
    // The bar at the foot floats over the page, which ends that much higher.
    val under = look.sizes.underContent + safeBottom
    // One place for the three pages, as the classic app's window has one: a page
    // that is lower than the one before it pulls the place up with it.
    Column(Modifier.fillMaxSize().verticalScroll(session.routinePlace), horizontalAlignment = Alignment.CenterHorizontally) {
        when (page) {
            is OverviewPage -> Overview(page, session, look)
            is SeriesPage -> SeriesOn(page, session, look, width = width, least = height - under)
            is DonePage -> After(page, session, look, least = height - under)
        }
        Spacer(Modifier.height(under))
    }
}

// ————— the overview —————

@Composable
private fun Overview(page: OverviewPage, session: Session, look: Look) {
    val c = look.c
    val type = look.type
    Column(
        Modifier.widthIn(max = 560.dp).fillMaxWidth()
            .padding(start = look.sizes.edge, end = look.sizes.edge, top = 18.dp, bottom = 32.dp),
    ) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            BasicText(page.name, Modifier.alignByBaseline().semantics { heading() }, style = type.routineName)
            BasicText(page.total, Modifier.alignByBaseline(), style = type.routineTotal, maxLines = 1)
        }
        Spacer(Modifier.height(2.dp))
        BasicText(page.tagline, style = type.routineLine)
        Spacer(Modifier.height(14.dp))
        Cycle(page, look)
        Spacer(Modifier.height(14.dp))
        if (look.sizes.wide) {
            // Two cards beside each other are as high as the higher of the two.
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                for (pair in page.cards.chunked(2)) {
                    Row(Modifier.fillMaxWidth().height(IntrinsicSize.Max), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        for (card in pair) CardOf(card, session, look, Modifier.weight(1f).fillMaxHeight())
                        if (pair.size < 2) Spacer(Modifier.weight(1f))
                    }
                }
            }
        } else {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                for (card in page.cards) CardOf(card, session, look, Modifier.fillMaxWidth())
            }
        }
        Spacer(Modifier.height(18.dp))
        BasicText(RoutineWords.SOURCE, style = type.routineSource)
    }
}

/** A card with a line around it. The line is part of its size, as a border is in CSS. */
private fun Modifier.card(c: Palette): Modifier = lined(c.card, c.line, 1.dp, 14.dp).padding(horizontal = 14.dp, vertical = 13.dp)

/** How far the cycle is: its holds, what is left of it, and a bar with a piece for every série. */
@Composable
private fun Cycle(page: OverviewPage, look: Look) {
    val c = look.c
    Column(Modifier.fillMaxWidth().card(c)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            // Two sizes of letters in one line, told to a screen reader as the one sentence they are.
            Row(Modifier.alignByBaseline().clearAndSetSemantics { text = AnnotatedString(page.cycleHolds + page.cycleOf) }) {
                BasicText(page.cycleHolds, Modifier.alignByBaseline(), style = look.type.cycleHolds, maxLines = 1)
                BasicText(page.cycleOf, Modifier.alignByBaseline(), style = look.type.cycleOf, maxLines = 1)
            }
            BasicText(page.cycleLeft, Modifier.alignByBaseline(), style = look.type.routineTotal, maxLines = 1)
        }
        Spacer(Modifier.height(10.dp))
        Spacer(
            Modifier.fillMaxWidth().height(5.dp).drawBehind {
                val gap = 4.dp.toPx()
                val each = (size.width - gap * (page.segments.size - 1)) / page.segments.size
                page.segments.forEachIndexed { at, width ->
                    drawBar(Drawn.filled(width), c, 3.dp.toPx(), Offset(at * (each + gap), 0f), Size(each, size.height))
                }
            },
        )
    }
}

/**
 * A bar with round ends, and what is filled of it.
 *
 * @param filled from 0 to 1
 * @param radius of its corners, which are no rounder than the bar and its filling have the room for, as in CSS
 */
private fun DrawScope.drawBar(filled: Double, c: Palette, radius: Float, topLeft: Offset = Offset.Zero, size: Size = this.size) {
    drawField(c.track, radius, topLeft, size)
    val width = size.width * filled.toFloat()
    if (width > 0f) drawField(c.accent, radius, topLeft, Size(width, size.height))
}

/** One série: what it is, how far it is, and the button that starts it, carries it on or does it once more. */
@Composable
private fun CardOf(card: SeriesCard, session: Session, look: Look, modifier: Modifier) {
    val c = look.c
    val type = look.type
    Column((if (card.finished) modifier.fainter(c.bg, shows = 0.75f, radius = 14.dp) else modifier).card(c)) {
        BasicText(card.title, style = type.cardName)
        Spacer(Modifier.height(2.dp))
        BasicText(card.blocks, style = type.cardBlocks)
        Spacer(Modifier.height(2.dp))
        BasicText(card.meta, style = type.cardMeta)
        Spacer(Modifier.height(9.dp))
        Spacer(Modifier.fillMaxWidth().height(3.dp).drawBehind { drawBar(Drawn.filled(card.bar), c, 2.dp.toPx()) })
        Spacer(Modifier.height(8.dp))
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            BasicText(card.status, Modifier.alignByBaseline(), style = if (card.finished) type.cardStatusDone else type.cardStatus)
            BasicText(
                card.action,
                Modifier
                    .alignByBaseline()
                    .clickable(interactionSource = null, indication = null, role = Role.Button) {
                        session.routine { if (card.resumes) resume(card.series.id) else start(card.series.id) }
                    }
                    // Four of these can say "Start". A screen reader is told which série each is for.
                    .semantics { contentDescription = "${card.action} ${card.title}" }
                    .padding(vertical = 2.dp),
                style = if (card.finished) type.cardActionPale else type.cardAction, maxLines = 1,
            )
        }
    }
}

// ————— a série in its player —————

/**
 * The hold that is on. On a phone everything stands in one column, the
 * figure's panel from edge to edge. In a wide window the panel is a card
 * beside the name and the ring, and the row of what comes next stands at the
 * foot of the screen, just above the bar.
 *
 * Nothing on this page moves but the clock, its ring and the bar of the
 * série, and those go on by steps, at every look at the clock: nothing is
 * animated over a running countdown (rule 6). The classic app glides from
 * one step to the next.
 */
@Composable
private fun SeriesOn(page: SeriesPage, session: Session, look: Look, width: Dp, least: Dp) {
    if (look.sizes.wide) {
        TopMiddleFoot(
            Modifier.widthIn(max = 980.dp).fillMaxWidth().heightIn(min = least).padding(top = 4.dp, bottom = 32.dp),
            head = {},
            body = {
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = look.sizes.edge),
                    horizontalArrangement = Arrangement.spacedBy(22.dp), verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(
                        Modifier.weight(1f).field(look.c.panel, 20.dp).padding(start = 18.dp, end = 18.dp, top = 14.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        PanelLine(page, look, Modifier)
                        Figure(page.exercise.id, session, Modifier.widthIn(max = look.sizes.holdFigure).fillMaxWidth())
                        SeriesBar(page.bar, look.c)
                    }
                    Hold(page, look, Modifier.weight(1f))
                }
            },
            foot = { Rail(page, session, look) },
        )
    } else {
        Column(Modifier.widthIn(max = 620.dp).fillMaxWidth().padding(top = 4.dp, bottom = 32.dp)) {
            Column(Modifier.fillMaxWidth().background(look.c.panel).padding(top = 12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                PanelLine(page, look, Modifier.padding(horizontal = look.sizes.edge))
                Figure(page.exercise.id, session, Modifier.width(minOf(width * 0.78f, look.sizes.holdFigure)))
                SeriesBar(page.bar, look.c)
            }
            Hold(page, look, Modifier.fillMaxWidth().padding(start = look.sizes.edge, end = look.sizes.edge, top = 16.dp))
            Spacer(Modifier.height(20.dp))
            Rail(page, session, look)
        }
    }
}

/** Over the figure: which série and which of its holds, and what is left of the série. */
@Composable
private fun PanelLine(page: SeriesPage, look: Look, modifier: Modifier) {
    Row(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Label(page.slot, look.type.panelLine)
        BasicText(page.left, style = look.type.panelLine, maxLines = 1)
    }
}

/**
 * The figure of the hold, as large as the classic app shows it: as high as
 * five sixths of the width it is given. The small picture of the grid stands
 * in until the figure itself is decoded. It says nothing that the name does
 * not say, so a screen reader is not told of it.
 */
@Composable
private fun Figure(exercise: String, session: Session, modifier: Modifier) {
    val picture = session.figures.picture(exercise) ?: session.thumbs.picture(exercise)
    Spacer(
        Modifier.padding(top = 6.dp, bottom = 10.dp).then(modifier).aspectRatio(1.2f)
            // The figure is larger than it is drawn: the steps between its size and that are used, as in the player.
            .drawBehind { if (picture != null) drawPicture(picture, exercise) },
    )
}

/** At the foot of the panel: how much of the série is behind. */
@Composable
private fun SeriesBar(width: Double?, c: Palette) {
    Spacer(
        Modifier.fillMaxWidth().height(3.dp).drawBehind {
            drawRect(c.panelTrack)
            // To a whole pixel, as a browser draws the edge of a box. A plain field that ends
            // within a pixel is smoothed there, and would be a kind of drawing of its own (Kept.kt).
            drawRect(c.accent, size = Size((size.width * Drawn.filled(width).toFloat()).roundToInt().toFloat(), size.height))
        },
    )
}

/** The name with its side, the cue, and the ring with the clock in it. */
@Composable
private fun Hold(page: SeriesPage, look: Look, modifier: Modifier) {
    Column(modifier, horizontalAlignment = Alignment.CenterHorizontally) {
        HoldName(page.exercise.name, page.side, look)
        Spacer(Modifier.height(4.dp))
        // A hold without a cue keeps the line for one, so that its ring stands where the others do.
        Words(page.exercise.cue.orEmpty(), look.type.holdCue, Modifier.widthIn(max = 300.dp).heightIn(min = 17.25.dp))
        Spacer(Modifier.height(16.dp))
        Ring(page.clock, page.phase, page.resting, page.ring, look)
    }
}

/** The exercise, and behind its last word its side on a small field: "L" or "R". */
@Composable
private fun HoldName(name: String, side: String?, look: Look) {
    val style = remember(look) { look.type.holdName.copy(fontSize = look.sizes.holdName) }
    Words(
        name, style,
        Modifier.clearAndSetSemantics {
            heading()
            text = AnnotatedString(if (side == null) name else "$name $side")
        },
        behind = side?.let { sideMark(it, look) },
    )
}

/** The side of a hold as a thing that stands in a line of text: the letter with 7 and 1 around it, 7 behind the word. */
@Composable
private fun sideMark(side: String, look: Look): InlineTextContent {
    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    val letter = remember(side, look) { with(density) { measurer.measure(side, look.type.holdSide).size.width.toDp().value } }
    return InlineTextContent(Placeholder((7 + 7 + letter + 7).sp, 18.sp, PlaceholderVerticalAlign.AboveBaseline)) {
        // The classic app stands the letter 2 above the line that the name's letters stand on. That line runs through the field, 3 above its foot.
        Box(Modifier.fillMaxSize().offset(y = 3.5.dp).padding(start = 7.dp).field(look.c.accentSoft, 6.dp), contentAlignment = Alignment.Center) {
            BasicText(side, style = look.type.holdSide, maxLines = 1)
        }
    }
}

/** The clock of the hold or the rest, with its ring, which is whole when the phase begins and gone when it ends. */
@Composable
private fun Ring(clock: String, phase: String, resting: Boolean, gone: Double?, look: Look) {
    val c = look.c
    val sizes = look.sizes
    val style = remember(look) { look.type.ringClock.copy(fontSize = sizes.ringClock.value.sp) }
    Column(
        Modifier.size(sizes.ring).drawBehind { drawRing(Drawn.arc(gone), lit = c.accent, rest = c.track) },
        verticalArrangement = Arrangement.spacedBy(2.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        LargeNumber(clock, line = sizes.ringClock, style)
        Label(phase, if (resting) look.type.phaseRest else look.type.phase)
    }
}

/** The hold that is on and up to five after it, each a sixth of the row. */
@Composable
private fun Rail(page: SeriesPage, session: Session, look: Look) {
    val rail = page.rail
    // The pictures are the grid's small ones. One exercise can stand here twice, once for each side.
    for (exercise in rail.map { it.exercise.id }.distinct()) {
        key(exercise) {
            DisposableEffect(exercise) { onDispose { session.thumbs.hides(exercise) } }
        }
    }
    Column(Modifier.fillMaxWidth().padding(horizontal = look.sizes.edge)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Label(RoutineWords.UP_NEXT, look.type.railHead)
            BasicText(page.holdsLeft, style = look.type.railLeft, maxLines = 1)
        }
        Spacer(Modifier.height(7.dp))
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(7.dp)) {
            for (item in rail) RailTile(item, session.thumbs, look, Modifier.weight(1f))
            repeat(RAIL - rail.size) { Spacer(Modifier.weight(1f)) }
        }
    }
}

/** The row has room for this many figures, and holds fewer towards the end of a série. */
private const val RAIL = 6

@Composable
private fun RailTile(item: RailItem, thumbs: Thumbs, look: Look, modifier: Modifier) {
    val c = look.c
    val exercise = item.exercise.id
    val tile = if (item.now) Modifier.lined(c.accentSoft, c.nowLine, 1.dp, 10.dp) else Modifier.fainter(c.bg, shows = 0.5f, radius = 10.dp).lined(c.card, c.line, 1.dp, 10.dp)
    Column(modifier) {
        Thumb(exercise, thumbs, Modifier.fillMaxWidth().then(tile).padding(4.dp).aspectRatio(1.2f))
        Spacer(Modifier.height(3.dp))
        // What is too long for the tile loses its end. The side behind it never does.
        Row(
            Modifier.fillMaxWidth().clearAndSetSemantics { text = AnnotatedString(listOfNotNull(item.label, item.side).joinToString(" ")) },
            horizontalArrangement = Arrangement.spacedBy(3.dp, Alignment.CenterHorizontally),
        ) {
            val name = if (item.now) look.type.railNow else look.type.railName
            Words(item.label, name, Modifier.weight(1f, fill = false), maxLines = 1, overflow = TextOverflow.Ellipsis)
            item.side?.let { BasicText(it, style = if (item.now) look.type.railNow else look.type.railSide, maxLines = 1) }
        }
    }
}

// ————— the page after a série —————

/**
 * After the last hold of a série. The classic app writes this page without a
 * style: its class is one that css/style.css no longer has, so the words and
 * the two buttons stand in the page's corner as plain text. Here it is made
 * after the classic app's own page for the end of a list in the player.
 */
@Composable
private fun After(page: DonePage, session: Session, look: Look, least: Dp) {
    Box(Modifier.fillMaxWidth().heightIn(min = least).padding(horizontal = 20.dp), contentAlignment = Alignment.Center) {
        Column(
            Modifier.widthIn(max = 520.dp).fillMaxWidth().padding(vertical = 40.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            BasicText(RoutineWords.DONE, Modifier.semantics { heading() }, style = look.type.closingTitle)
            Spacer(Modifier.height(9.dp))
            BasicText(page.line, style = look.type.closingLine)
            Spacer(Modifier.height(21.dp))
            val next = page.next
            if (next == null) {
                WideButton(RoutineWords.BACK_TO_OVERVIEW, look) { session.routine { overview() } }
            } else {
                WideButton(page.nextWord.orEmpty(), look) { session.routine { start(next.id) } }
                Spacer(Modifier.height(10.dp))
                PaleWideButton(RoutineWords.BACK_TO_OVERVIEW, look) { session.routine { overview() } }
            }
        }
    }
}
