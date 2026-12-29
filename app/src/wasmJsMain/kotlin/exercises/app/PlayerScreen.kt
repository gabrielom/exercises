package exercises.app

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerHoverIcon
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.Placeable
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.onLongClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import exercises.core.ClosingPage
import exercises.core.Countdown
import exercises.core.ExercisePage
import exercises.core.PlayerEngine
import exercises.core.PlayerSets
import exercises.core.PlayerState
import exercises.core.PlayerWeight
import exercises.core.PlayerWords
import exercises.core.RepsCounter
import exercises.core.TimerLength
import kotlin.math.roundToInt

// The player: one exercise at a time, over the screen and the tab bar. What
// stands on its page and what a tap does is the core's (PlayerEngine, its
// PlayerPage and PlayerWords). This file draws that page after the classic
// app's (css/style.css, "fullscreen player") and hands each tap on.

/**
 * How long a finger rests on the weight before a number is asked for: the
 * classic app's half second (js/app.js, "Long-press the weight value").
 */
private const val LONG_PRESS_MS = 500L

/** The classic app's "ease", for an exercise that comes in from the side. */
private val Ease = CubicBezierEasing(0.25f, 0.1f, 0.25f, 1f)

private val Shrunk94 = Pressed.shrunkTo(0.94f)

/**
 * The player, where one is open: the whole of the app's box on a phone, and
 * a card in the middle of a dimmed screen from 768 by 600 on, as in the
 * classic app. Nothing under it takes a tap, and a screen reader is told of
 * nothing under it (Root sees to that).
 *
 * @param playing the player's state as the core publishes it, null while closed
 */
@Composable
internal fun PlayerLayer(session: Session, playing: State<PlayerState?>, look: Look, width: Dp, height: Dp, safeBottom: Dp) {
    val state = playing.value ?: return
    val player = session.app.player
    val c = look.c
    val page = state.page
    val exercise = page as? ExercisePage

    // An exercise comes in from the side after "Done", after a countdown that
    // ran out and after the arrow back. One that comes on with its countdown
    // running stands there at once: nothing moves on the screen during a hold
    // but the timer (rule 6), where the classic app slides that one in too.
    val slides = exercise != null && exercise.slide && exercise.counter !is Countdown && !look.calm
    val slide = remember(state.index) { Animatable(if (slides) 0f else 1f) }
    LaunchedEffect(slide, slides) {
        // The page is drawn again without the slide when Edit or the way of counting is tapped: that ends one on its way.
        if (slides) slide.animateTo(1f, tween(220, easing = Ease)) else slide.snapTo(1f)
    }

    // The classic app makes its card anew at every drawing, so a card that was pushed up starts at its top again.
    val scroll = remember(state.index, exercise?.editing, exercise?.counting, exercise == null) { ScrollState(0) }

    val wide = width >= 768.dp && height >= 600.dp
    // What the player's page stands on: the colour under everything it draws.
    val surface = if (wide) c.card else c.bg
    // Nothing under the player gets a tap, a drag or a push of the wheel.
    Box(Modifier.fillMaxSize().pointerInput(Unit) { }) {
        val frame = if (wide) {
            // A tap beside the card closes the player.
            Spacer(Modifier.fillMaxSize().background(c.dim).pointerInput(player) { detectTapGestures { player.close() } })
            Modifier
                .align(Alignment.Center).padding(24.dp).width(448.dp)
                .throwsShadow(c.cardShadow, 70.dp, 24.dp, 28.dp)
                // The line around the card is part of its size, as a border is in CSS.
                .lined(c.card, c.line, 1.dp, 28.dp)
                .pointerInput(Unit) { }
                .verticalScroll(scroll)
                .padding(start = 27.dp, end = 27.dp, top = 17.dp, bottom = 25.dp)
        } else {
            Modifier
                .fillMaxSize().background(c.bg)
                .verticalScroll(scroll)
                .padding(start = 20.dp, end = 20.dp, top = 10.dp, bottom = 16.dp + safeBottom)
        }
        TopMiddleFoot(
            frame,
            head = {
                Column(Modifier.fillMaxWidth()) {
                    TopRow(exercise?.count.orEmpty(), exercise?.previous == true, look, onClose = player::close, onPrevious = player::previous)
                    if (exercise != null) Marks(exercise.marks, exercise.marksLit, exercise.marksClose, c)
                }
            },
            body = {
                Box(
                    Modifier.fillMaxWidth()
                        // An exercise that comes in is pushed aside by whole pixels, and over
                        // it lies a veil of the page's own colour that thins out. On the screen
                        // that is the classic app's fade to the last bit, and it is made of
                        // what the app draws anyway: a page drawn half transparent would be a
                        // kind of drawing of its own, and its first frame would wait (Kept.kt).
                        .offset { IntOffset(((1f - slide.value) * 26.dp.toPx()).roundToInt(), 0) }
                        .drawWithContent {
                            drawContent()
                            val veil = 1f - slide.value
                            if (veil > 0f) drawRect(surface, alpha = veil)
                        },
                    contentAlignment = Alignment.Center,
                ) {
                    when (page) {
                        is ExercisePage -> Exercise(page, session, player, look, surface, figure = minOf(width * 0.52f, 190.dp))
                        is ClosingPage -> Closing(page, look, onBack = player::close)
                    }
                }
            },
            foot = {
                if (exercise != null) {
                    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
                        Spacer(Modifier.height(18.dp))
                        WideButton(exercise.done, look, onTap = player::done)
                        Spacer(Modifier.height(9.dp))
                        val next = exercise.next
                        if (next == null) {
                            BasicText(PlayerWords.LAST, style = look.type.nextLine)
                        } else {
                            Words(PlayerWords.NEXT + next, look.type.nextLine, strongFrom = PlayerWords.NEXT.length, strong = look.type.nextName)
                        }
                    }
                }
            },
        )
    }
}

/** The cross, where the player stands in its list, and the arrow back, which keeps its room where there is none. */
@Composable
private fun TopRow(count: String, previous: Boolean, look: Look, onClose: () -> Unit, onPrevious: () -> Unit) {
    val pressed = remember(look.c) { Pressed.onRound(look.c.line) }
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
        RoundIcon(Icons.cross, PlayerWords.SAY_CLOSE, look.c.muted, pressed, onClose)
        BasicText(count, style = look.type.playerCount, maxLines = 1)
        if (previous) RoundIcon(Icons.back, PlayerWords.SAY_PREVIOUS, look.c.muted, pressed, onPrevious) else Spacer(Modifier.size(34.dp))
    }
}

@Composable
private fun RoundIcon(icon: Icon, say: String, color: Color, pressed: Pressed, onTap: () -> Unit) {
    Box(
        Modifier
            .size(34.dp)
            .clickable(interactionSource = null, indication = pressed, role = Role.Button, onClick = onTap)
            .semantics { contentDescription = say },
        contentAlignment = Alignment.Center,
    ) {
        Spacer(Modifier.size(18.dp).drawBehind { draw(icon, color) })
    }
}

/** One mark for each exercise of the list, the ones that are done or on the screen in the accent. */
@Composable
private fun Marks(marks: Int, lit: Int, close: Boolean, c: Palette) {
    Spacer(
        Modifier.padding(top = 10.dp).fillMaxWidth().height(3.dp).drawBehind {
            val gap = (if (close) 1.5.dp else 4.dp).toPx()
            val each = ((size.width - gap * (marks - 1)) / marks).coerceAtLeast(0f)
            // A corner is no rounder than half the mark, as in CSS.
            val round = CornerRadius(minOf(2.dp.toPx(), each / 2, size.height / 2))
            for (i in 0 until marks) {
                drawRoundRect(if (i < lit) c.accent else c.segRest, Offset(i * (each + gap), 0f), Size(each, size.height), round)
            }
        },
    )
}

/** Everything about one exercise: its figure, its names, what is prescribed, and what is counted. */
@Composable
private fun Exercise(page: ExercisePage, session: Session, player: PlayerEngine, look: Look, surface: Color, figure: Dp) {
    val c = look.c
    val exercise = page.exercise
    Column(Modifier.widthIn(max = 520.dp).fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
        Figure(exercise.id, figure, session, onTap = session::zoom)
        // Between two things of the page the classic app leaves 3, and each thing asks for more above itself.
        Spacer(Modifier.height(11.dp))
        Words(exercise.name, look.type.playerName, Modifier.semantics { heading() })
        exercise.pt?.takeIf { it.isNotEmpty() }?.let {
            Spacer(Modifier.height(3.dp))
            Words(it, look.type.playerPt)
        }
        exercise.cue?.takeIf { it.isNotEmpty() }?.let {
            Spacer(Modifier.height(7.dp))
            Words(it, look.type.playerCue)
        }
        Spacer(Modifier.height(12.dp))
        Badges {
            page.weight?.let { weight ->
                if (weight.steppers) WeightSteppers(weight, player, look)
                else TintBadge("${weight.text} ${PlayerWords.KG}", look.type.badgeWeight, c.accentSoft)
            }
            page.sets?.let { sets ->
                if (sets.steppers) SetsSteppers(sets, player, look) else LinedBadge("${sets.text} ${sets.word}", look, surface)
            }
            if (exercise.side) LinedBadge(PlayerWords.PER_SIDE, look, surface)
            EditButton(page.editing, look, surface, onTap = player::toggleEditing)
        }
        Spacer(Modifier.height(15.dp))
        Counting(page.counting, look, onChoose = player::setMode)
        when (val counter = page.counter) {
            is RepsCounter -> {
                Spacer(Modifier.height(17.dp))
                Stepper(
                    counter.text, counter.label, counter.steppers, PlayerWords.SAY_FEWER_REPS, PlayerWords.SAY_MORE_REPS, look,
                    onLess = player::fewerReps, onMore = player::moreReps,
                )
            }
            is TimerLength -> {
                Spacer(Modifier.height(17.dp))
                Stepper(
                    counter.text, counter.label, true, PlayerWords.SAY_SHORTER_TIMER, PlayerWords.SAY_LONGER_TIMER, look,
                    onLess = player::shorterTimer, onMore = player::longerTimer,
                )
            }
            is Countdown -> {
                Spacer(Modifier.height(13.dp))
                Clock(counter, look, onTap = player::pauseOrResume)
            }
        }
    }
}

/**
 * The figure, as large as the classic app shows it. The small picture of the
 * grid stands in until the figure itself is decoded.
 */
@Composable
private fun Figure(exercise: String, side: Dp, session: Session, onTap: () -> Unit) {
    val picture = session.figures.picture(exercise) ?: session.thumbs.picture(exercise)
    Spacer(
        Modifier
            .size(side)
            // The classic app's pointer over its figure: a magnifying glass.
            .pointerHoverIcon(ZoomIn)
            .clickable(interactionSource = null, indication = null, role = Role.Button, onClick = onTap)
            .semantics { contentDescription = PlayerWords.SAY_FIGURE }
            // The classic app rounds the picture's corners off. No figure has anything in
            // them, which a test looks at (tests/v2/real.spec.cjs), so nothing is cut here:
            // a picture cut to a round corner would be a kind of drawing of its own (Kept.kt).
            .drawBehind { if (picture != null) drawPicture(picture, exercise) },
    )
}

/**
 * The badges under the names, in a row in the middle. Where one row is too
 * narrow for them, whole badges go to a second row. (The classic app
 * squeezes them into one, which breaks "20 kg" into two lines on a phone.)
 */
@Composable
private fun Badges(content: @Composable () -> Unit) {
    Layout(content) { measurables, constraints ->
        val gap = 7.dp.roundToPx()
        val badges = measurables.map { it.measure(Constraints(maxWidth = constraints.maxWidth)) }
        val rows = ArrayList<ArrayList<Placeable>>()
        var wide = 0
        for (badge in badges) {
            val row = rows.lastOrNull()
            if (row == null || wide + gap + badge.width > constraints.maxWidth) {
                rows += arrayListOf(badge)
                wide = badge.width
            } else {
                row += badge
                wide += gap + badge.width
            }
        }
        val widths = rows.map { row -> row.sumOf { it.width } + gap * (row.size - 1) }
        val heights = rows.map { row -> row.maxOf { it.height } }
        val width = widths.maxOrNull() ?: 0
        layout(width, heights.sum() + gap * (rows.size - 1).coerceAtLeast(0)) {
            var y = 0
            rows.forEachIndexed { at, row ->
                var x = (width - widths[at]) / 2
                for (badge in row) {
                    badge.placeRelative(x, y + (heights[at] - badge.height) / 2)
                    x += badge.width + gap
                }
                y += heights[at] + gap
            }
        }
    }
}

/**
 * A badge is told to a screen reader as large as it is drawn, as an element
 * of the classic app's page is: its words alone would be told as large as
 * the words, without the room around them.
 */
private val WholeBadge = Modifier.semantics(mergeDescendants = true) { }

/** A word or two with a line around them: "3 sets", "per side". */
@Composable
private fun LinedBadge(words: String, look: Look, surface: Color) {
    BasicText(
        words,
        // The line is part of the badge's size, as a border is in CSS.
        WholeBadge.lined(surface, look.c.lineStrong, 1.5.dp, 8.dp).padding(horizontal = 11.5.dp, vertical = 4.5.dp),
        style = look.type.badge, maxLines = 1,
    )
}

/**
 * A number and its unit on a tint: the weight, and the sets between their two buttons.
 *
 * @param modifier what the badge is besides: the weight is a button. It is told whole in either case
 */
@Composable
private fun TintBadge(words: String, style: TextStyle, tint: Color, modifier: Modifier = WholeBadge) {
    BasicText(
        words,
        modifier.field(tint, 8.dp).padding(horizontal = 10.dp, vertical = 3.dp),
        style = style, maxLines = 1,
    )
}

/**
 * The weight between its two buttons. A tap on the number says how a weight
 * is typed, and a finger that rests on it for half a second asks for one.
 * The lift after that is no tap: the core swallows none.
 */
@Composable
private fun WeightSteppers(weight: PlayerWeight, player: PlayerEngine, look: Look) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        SmallRound(plus = false, PlayerWords.SAY_LESS_WEIGHT, look, onTap = player::lessWeight)
        var held by remember { mutableStateOf(false) }
        TintBadge(
            "${weight.text} ${PlayerWords.KG}",
            if (held) look.type.badgeValueHeld else look.type.badgeValue,
            if (held) look.c.accent else look.c.accentSoft,
            Modifier
                .pointerInput(player) {
                    awaitEachGesture {
                        awaitFirstDown()
                        held = true
                        // 0: the finger rests. 1: it was lifted. 2: it left the number, or the press was taken away.
                        var end = 0
                        withTimeoutOrNull(LONG_PRESS_MS) { end = if (waitForUpOrCancellation() != null) 1 else 2 }
                        when (end) {
                            1 -> player.weightHint()
                            0 -> {
                                player.askForWeight()
                                // Whatever this finger still does belongs to the long press.
                                do {
                                    val event = awaitPointerEvent()
                                    event.changes.forEach { it.consume() }
                                } while (event.changes.any { it.pressed })
                            }
                        }
                        held = false
                    }
                }
                .semantics(mergeDescendants = true) {
                    role = Role.Button
                    contentDescription = PlayerWords.SAY_WEIGHT
                    onClick {
                        player.weightHint()
                        true
                    }
                    onLongClick {
                        player.askForWeight()
                        true
                    }
                },
        )
        SmallRound(plus = true, PlayerWords.SAY_MORE_WEIGHT, look, onTap = player::moreWeight)
    }
}

/** The sets between their two buttons. The number takes no tap. */
@Composable
private fun SetsSteppers(sets: PlayerSets, player: PlayerEngine, look: Look) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        SmallRound(plus = false, PlayerWords.SAY_FEWER_SETS, look, onTap = player::fewerSets)
        TintBadge("${sets.text} ${sets.word}", look.type.badgeValue, look.c.accentSoft)
        SmallRound(plus = true, PlayerWords.SAY_MORE_SETS, look, onTap = player::moreSets)
    }
}

/** A minus or a plus in a small round button, beside the weight and the sets. */
@Composable
private fun SmallRound(plus: Boolean, say: String, look: Look, onTap: () -> Unit) {
    val c = look.c
    Spacer(
        Modifier
            .size(30.dp)
            .clickable(interactionSource = null, indication = Shrunk94, role = Role.Button, onClick = onTap)
            .semantics { contentDescription = say }
            .drawBehind {
                drawKept(RoundButton(plus, large = false, c)) {
                    drawRound(c.card, c.lineStrong)
                    drawSign(plus, c.ink, arm = 4.25.dp, line = 1.7.dp)
                }
            },
    )
}

/** The pencil and "Edit", or "OK" while the steppers show. */
@Composable
private fun EditButton(editing: Boolean, look: Look, surface: Color, onTap: () -> Unit) {
    val c = look.c
    Row(
        Modifier
            .clickable(interactionSource = null, indication = null, role = Role.Button, onClick = onTap)
            .semantics { contentDescription = if (editing) PlayerWords.SAY_FINISH_EDITING else PlayerWords.SAY_EDIT }
            .then(if (editing) Modifier.field(c.ink, 8.dp) else Modifier.lined(surface, c.lineStrong, 1.5.dp, 8.dp))
            .padding(horizontal = 11.5.dp, vertical = 4.5.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        if (!editing) Spacer(Modifier.size(12.dp).drawBehind { draw(Icons.pencil, c.muted2) })
        BasicText(if (editing) PlayerWords.OK else PlayerWords.EDIT, style = if (editing) look.type.badgeOn else look.type.badge, maxLines = 1)
    }
}

/** "Reps" and "Timer": how this exercise is counted. The one that is lit says so, as a chip of the grid does. */
@Composable
private fun Counting(counting: String?, look: Look, onChoose: (String) -> Unit) {
    val c = look.c
    Row(
        Modifier
            // The line around the two is part of their size, as a border is in CSS.
            .lined(c.card, c.lineStrong, 1.dp, ROUND_ENDS)
            .padding(3.dp)
            .selectableGroup().semantics { contentDescription = PlayerWords.SAY_COUNTING },
    ) {
        // The words that the core keeps for the two ways, and the names it gives them on the page.
        for ((way, word) in WAYS) {
            val on = counting == way
            BasicText(
                word,
                Modifier
                    .drawBehind { if (on) drawField(c.ink, ROUND_ENDS.toPx()) }
                    .clickable(interactionSource = null, indication = null, role = Role.Tab) { onChoose(way) }
                    .semantics { selected = on }
                    .padding(horizontal = 14.dp, vertical = 3.dp),
                style = if (on) look.type.countingOn else look.type.counting, maxLines = 1,
            )
        }
    }
}

private val WAYS = listOf("reps" to PlayerWords.REPS, "time" to PlayerWords.TIMER)

/** A corner rounder than any field of the player is high: the field's ends come out round. */
private val ROUND_ENDS = 999.dp

/** The large number with the small words under it, between its two buttons where the steppers show. */
@Composable
private fun Stepper(
    number: String, label: String, steppers: Boolean, sayLess: String, sayMore: String, look: Look,
    onLess: () -> Unit, onMore: () -> Unit,
) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(18.dp)) {
        if (steppers) LargeRound(plus = false, sayLess, look, onLess)
        Column(Modifier.widthIn(min = 96.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            LargeNumber(number, line = 62.dp, look.type.counter)
            Spacer(Modifier.height(4.dp))
            Label(label, look.type.counterLabel)
        }
        if (steppers) LargeRound(plus = true, sayMore, look, onMore)
    }
}

@Composable
private fun LargeRound(plus: Boolean, say: String, look: Look, onTap: () -> Unit) {
    val c = look.c
    Spacer(
        Modifier
            .size(52.dp)
            .clickable(interactionSource = null, indication = null, role = Role.Button, onClick = onTap)
            .semantics { contentDescription = say }
            .drawBehind {
                drawKept(RoundButton(plus, large = true, c)) {
                    drawRound(c.card, c.line)
                    drawSign(plus, c.ink, arm = 6.25.dp, line = 2.1.dp)
                }
            },
    )
}

/** The countdown. A tap on it pauses it or lets it run, and a countdown that stands is written in grey. */
@Composable
private fun Clock(countdown: Countdown, look: Look, onTap: () -> Unit) {
    Column(
        Modifier
            .clickable(interactionSource = null, indication = null, role = Role.Button, onClick = onTap)
            .semantics { contentDescription = PlayerWords.SAY_PAUSE },
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        LargeNumber(countdown.text, line = 65.1.dp, if (countdown.paused) look.type.clockPaused else look.type.clock)
        Label(countdown.label, look.type.clockLabel)
    }
}

/**
 * The page after the last exercise of a list: how many of them have a set
 * today, and the way back. Between the two stands what was done, and which
 * weights went up on the way, which is v2's own.
 */
@Composable
private fun Closing(page: ClosingPage, look: Look, onBack: () -> Unit) {
    Column(
        Modifier.widthIn(max = 520.dp).fillMaxWidth().padding(vertical = 40.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        BasicText(PlayerWords.CLOSING_TITLE, Modifier.semantics { heading() }, style = look.type.closingTitle)
        Spacer(Modifier.height(9.dp))
        // The flexed arm at its end is one of the characters that the app draws.
        Words(page.line, look.type.closingLine)
        val summary = page.summary
        if (summary != null) {
            Spacer(Modifier.height(4.dp))
            BasicText(summary.inOneLine().brokenAtItsDots(), style = look.type.closingSummary)
            if (summary.up.isNotEmpty()) {
                Spacer(Modifier.height(20.dp))
                WentUp(summary.up, look, Modifier.lined(look.c.card, look.c.line, 1.dp, 14.dp).padding(horizontal = 15.dp, vertical = 13.dp))
            }
        }
        Spacer(Modifier.height(21.dp))
        WideButton(PlayerWords.BACK, look, onTap = onBack)
    }
}

/** Which of the round buttons' drawings: its sign, its size, in which theme. */
private data class RoundButton(val plus: Boolean, val large: Boolean, val c: Palette)

/** A round button's field and the line around it. For a drawing that is kept: a ring is no kind of drawing of the screen's (Kept.kt). */
private fun DrawScope.drawRound(field: Color, edge: Color) {
    val line = 1.dp.toPx()
    drawCircle(field)
    drawCircle(edge, radius = (size.minDimension - line) / 2, style = Stroke(line))
}

/**
 * A minus or a plus in the middle of a button. The classic app writes the
 * two characters in the device's font. Here they are drawn, so that they
 * stand in the middle whatever the font would have made of them. For a
 * drawing that is kept, as the ring is.
 */
private fun DrawScope.drawSign(plus: Boolean, color: Color, arm: Dp, line: Dp) {
    val reach = arm.toPx()
    val thick = line.toPx()
    drawLine(color, Offset(center.x - reach, center.y), Offset(center.x + reach, center.y), thick)
    if (plus) drawLine(color, Offset(center.x, center.y - reach), Offset(center.x, center.y + reach), thick)
}
