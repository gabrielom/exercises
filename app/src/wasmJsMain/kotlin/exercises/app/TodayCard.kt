package exercises.app

import androidx.compose.foundation.clickable
import androidx.compose.foundation.indication
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.layout.FirstBaseline
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.text
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.constrainHeight
import androidx.compose.ui.unit.constrainWidth
import androidx.compose.ui.unit.dp
import exercises.core.Drawn
import exercises.core.Screens
import exercises.core.SeriesCard
import exercises.core.Summary
import exercises.core.TodayEntry
import exercises.core.TodayPlan
import exercises.core.TodayWords
import exercises.core.WeightUp

// What to train today, above the tiles of the Exercises screen: what comes
// next of the gym programme, and of the routine for whoever trains with it.
// The classic app has nothing like it. It is made of what the app's other
// cards are made of. What it says and what a tap on it does is the core's
// (Today); this file draws it.

/**
 * One card for the two of them, one under the other on a phone and side by
 * side in a wide window.
 *
 * @param opens a tap on the plan leads to its exercises. In the view that has them already it leads nowhere, and the plan is no button
 */
@Composable
internal fun TodayCard(entry: TodayEntry, opens: Boolean, session: Session, look: Look, modifier: Modifier = Modifier) {
    val c = look.c
    val line = with(LocalDensity.current) { border(1.dp).toDp() }
    Box(modifier.fillMaxWidth().lined(c.card, c.line, 1.dp, 14.dp).padding(line)) {
        TwoParts(
            sideBySide = look.sizes.wide,
            one = { entry.plan?.let { PlanOf(it, opens, session, look) } },
            between = { if (entry.plan != null && entry.corpo != null) Spacer(Modifier.drawBehind { drawRect(c.line) }) },
            other = { entry.corpo?.let { RoutineOf(it, session, look) } },
        )
    }
}

/** What there is of the two, with a line between them where both are there. Side by side each has half of the width. */
@Composable
private fun TwoParts(sideBySide: Boolean, one: @Composable () -> Unit, between: @Composable () -> Unit, other: @Composable () -> Unit) {
    Layout(listOf(one, between, other), Modifier.fillMaxWidth()) { (one, between, other), constraints ->
        val width = constraints.maxWidth
        val both = between.isNotEmpty()
        val line = if (both) border(1.dp).toInt() else 0
        // The line is part of what comes after it, as a border is in CSS.
        val first = if (both && sideBySide) width / 2 else width
        val second = if (both && sideBySide) width - first - line else width
        val a = one.firstOrNull()?.measure(Constraints.fixedWidth(first))
        val b = other.firstOrNull()?.measure(Constraints.fixedWidth(second))
        val high = if (sideBySide) maxOf(a?.height ?: 0, b?.height ?: 0) else (a?.height ?: 0) + line + (b?.height ?: 0)
        val rule = between.firstOrNull()?.measure(if (sideBySide) Constraints.fixed(line, high) else Constraints.fixed(width, line))
        layout(width, constraints.constrainHeight(high)) {
            a?.place(0, 0)
            val (x, y) = if (!both) 0 to 0 else if (sideBySide) first to 0 else 0 to (a?.height ?: 0)
            rule?.place(x, y)
            b?.place(if (sideBySide) x + line else 0, if (sideBySide) 0 else y + line)
        }
    }
}

/** What is to be trained of the gym programme. Once all of it is done, what was done takes the place of what it is for, and the weights that went up stand below. */
@Composable
private fun PlanOf(plan: TodayPlan, opens: Boolean, session: Session, look: Look) {
    val type = look.type
    val finished = plan.action == null
    Part(
        TodayWords.TODAY, type.todayLabel, plan.title, plan.status, if (finished) type.todayStatusDone else type.todayStatus,
        about = plan.summary?.takeIf { finished }?.inOneLine() ?: plan.about,
        filled = plan.done.toDouble() / plan.of, look = look,
        modifier = if (opens) Modifier.opens { if (!session.measuring) session.app.today.open() } else Modifier,
        end = {
            val action = plan.action
            if (action != null) Go(action, plan.title, soft = false, look) { session.startToday() }
            // As a tile says it of one exercise.
            else Tick(true, look.c, Modifier.padding(start = 10.dp, end = 14.dp, top = 12.dp, bottom = 10.dp))
        },
    ) {
        val up = plan.summary?.up.orEmpty()
        if (finished && up.isNotEmpty()) WentUp(up, look, Modifier.padding(start = 14.dp, end = 14.dp, top = 12.dp))
    }
}

/** The routine's série that is next. A tap beside its button leads to the Routine screen, where it has its card. */
@Composable
private fun RoutineOf(card: SeriesCard, session: Session, look: Look) {
    Part(
        Screens.TAB_NAMES.getValue(Screens.ROUTINE), look.type.groupHead, card.title, if (card.resumes) card.status else card.meta, look.type.todayStatus,
        about = card.blocks, filled = Drawn.filled(card.bar), look = look,
        modifier = Modifier.opens { if (!session.measuring) session.app.screens.show(Screens.ROUTINE) },
        end = { Go(card.action, card.title, soft = true, look) { session.startCorpo() } },
    ) {}
}

private val PressedPart = Pressed.shrunkTo(0.985f)

private fun Modifier.opens(onTap: () -> Unit): Modifier = clickable(interactionSource = null, indication = PressedPart, role = Role.Button, onClick = onTap)

/**
 * One of the two: what it is, with how far it has got behind its name, a
 * button at the right, and a bar under both. The bar is there from the start.
 * So nothing below the card moves when the first set is logged.
 *
 * @param filled how much of the bar, from 0 to 1
 */
@Composable
private fun Part(
    label: String, labelled: TextStyle, title: String, status: String, stated: TextStyle, about: String, filled: Double,
    look: Look, modifier: Modifier, end: @Composable () -> Unit, more: @Composable () -> Unit,
) {
    val type = look.type
    Column(modifier.fillMaxWidth().padding(bottom = 13.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f).padding(start = 14.dp, top = 12.dp, bottom = 10.dp)) {
                Label(label, labelled, Modifier.lineOf(labelled.line))
                Spacer(Modifier.height(2.dp))
                GoesOn(8.dp) {
                    BasicText(title, style = type.todayName)
                    BasicText(status, style = stated)
                }
                Spacer(Modifier.height(1.dp))
                BasicText(about.brokenAtItsDots(), Modifier.eachLineOf(type.todayStatus.line), style = type.todayStatus)
            }
            end()
        }
        Spacer(Modifier.padding(horizontal = 14.dp).fillMaxWidth().height(3.dp).drawBehind { drawBar(filled, look.c, 2.dp.toPx()) })
        more()
    }
}

private val PressedGo = Pressed.shrunkTo(0.97f)

/**
 * The button of one of the two, as a small field with round ends. A finger is
 * given the room around it as well, out to the corner of the card.
 *
 * @param of what it starts: the card can hold two that say "Start"
 * @param soft on the tint, for the one that is not the first thing to do
 */
@Composable
private fun Go(words: String, of: String, soft: Boolean, look: Look, onTap: () -> Unit) {
    val touched = remember { MutableInteractionSource() }
    val style = if (soft) look.type.todayGoSoft else look.type.todayGo
    Box(
        Modifier
            .clickable(touched, indication = null, role = Role.Button, onClick = onTap)
            .semantics { contentDescription = "$words $of" }
            .padding(start = 10.dp, end = 14.dp, top = 12.dp, bottom = 10.dp),
    ) {
        BasicText(
            words,
            Modifier
                .indication(touched, PressedGo)
                .field(if (soft) look.c.accentSoft else look.c.accent, 999.dp)
                .padding(horizontal = 17.dp, vertical = 8.dp)
                .lineOf(style.line),
            style = style, maxLines = 1,
        )
    }
}

/**
 * Words, and smaller ones that go on behind them in the same line, on the
 * line that the letters stand on. Where there is no room for both, the
 * smaller ones stand below.
 */
@Composable
private fun GoesOn(gap: Dp, words: @Composable () -> Unit) {
    Layout(words) { texts, constraints ->
        val (first, second) = texts.map { it.measure(constraints.copy(minWidth = 0, minHeight = 0)) }
        val behind = first.width + gap.roundToPx()
        if (behind + second.width <= constraints.maxWidth) {
            val lower = first[FirstBaseline] - second[FirstBaseline]
            layout(behind + second.width, maxOf(first.height, lower + second.height)) {
                first.place(0, 0)
                second.place(behind, lower)
            }
        } else {
            layout(constraints.constrainWidth(maxOf(first.width, second.width)), first.height + second.height) {
                first.place(0, 0)
                second.place(0, first.height)
            }
        }
    }
}

// ————— what was done —————

/** "36 sets · 1080 reps · 32,400 kg · 1h 52": what was done, and how long it took where that says something. */
internal fun Summary.inOneLine(): String = listOfNotNull(line, time).joinToString(" · ")

/** Goes over to the next line behind one of its dots and nowhere else. */
internal fun String.brokenAtItsDots(): String = split(" · ").joinToString("\u00a0· ") { it.replace(' ', '\u00a0') }

/** The weights that are higher than they were this morning, each with what it was and what it is. */
@Composable
internal fun WentUp(up: List<WeightUp>, look: Look, modifier: Modifier = Modifier) {
    val type = look.type
    Column(modifier.fillMaxWidth()) {
        Label(TodayWords.WENT_UP, type.groupHead, Modifier.lineOf(type.groupHead.line))
        Spacer(Modifier.height(3.dp))
        for (weight in up) {
            Row(Modifier.fillMaxWidth().clearAndSetSemantics { text = AnnotatedString("${weight.name} ${weight.change}") }) {
                Words(weight.name, type.upName, Modifier.weight(1f).padding(end = 12.dp))
                BasicText(weight.change, style = type.upChange, maxLines = 1)
            }
        }
    }
}
