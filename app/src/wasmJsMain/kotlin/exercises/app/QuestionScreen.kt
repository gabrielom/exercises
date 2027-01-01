package exercises.app

import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.State
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.dialog
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import exercises.core.Question
import exercises.core.Questions

// A question that is asked before something is done that cannot be taken
// back: v2's own, where the classic app has the browser ask (`confirm` in
// js/app.js), and the one before the preview syncs for the first time. What
// it says and what its answers do is the core's (Questions).

/**
 * A question takes no answer this soon after it came on. It comes on under
 * the finger that has asked for it, and a finger that taps twice taps again
 * within a third of a second: that is no answer.
 */
private const val NO_ANSWER_MS = 400L

/**
 * The card is no wider than this. Where its three answers stand side by side
 * it is as wide as the second, and each of them about as wide as one of two.
 */
private val CARD = 340.dp
private val CARD_LOW = 480.dp

/** The room beside the card, and what is left over it and under it at the least. */
private val BESIDE = 24.dp
private val OVER = 8.dp

/** Lower than this, a window has no room for the longest question with three answers under each other. */
private val LOW = 440.dp

/**
 * The question, where one is open: a card in the middle of the dimmed screen,
 * over everything else. Its button does what was asked for. "Cancel" and a
 * tap beside the card leave everything as it is, and so do Back and Escape,
 * which are the core's. A screen reader is told of the question alone (Root
 * sees to that). In a window that is lower than the card the whole can be
 * scrolled.
 *
 * @param asked the question as the core publishes it, null while none is open
 */
@Composable
internal fun QuestionLayer(session: Session, asked: State<Question?>, look: Look, width: Dp, height: Dp) {
    val question = asked.value ?: return
    val questions = session.app.settings.questions
    val c = look.c
    val type = look.type
    val answersFrom = remember(question) { session.nowMs() + NO_ANSWER_MS }
    val place = remember(question) { ScrollState(0) }
    // A phone on its side has no height for three answers under each other, but the width for them.
    val sideBySide = question.other != null && height < LOW && width >= CARD_LOW + BESIDE * 2
    Box(
        Modifier
            .fillMaxSize().background(c.dim)
            // Heard here before anything of the question hears it.
            .pointerInput(question) {
                awaitPointerEventScope {
                    while (true) {
                        val event = awaitPointerEvent(PointerEventPass.Initial)
                        if (session.nowMs() < answersFrom) event.changes.forEach { it.consume() }
                    }
                }
            }
            .pointerInput(questions) { detectTapGestures { questions.no() } }
            .verticalScroll(place),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            Modifier
                .padding(horizontal = BESIDE, vertical = OVER).widthIn(max = if (sideBySide) CARD_LOW else CARD).fillMaxWidth()
                .semantics {
                    dialog()
                    contentDescription = question.paragraphs.first()
                }
                .lined(c.card, c.line, 1.dp, 22.dp)
                // A tap on the card that no button of it takes is not beside it.
                .pointerInput(Unit) { detectTapGestures { } }
                .padding(start = 18.dp, end = 18.dp, top = 20.dp, bottom = 18.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            question.paragraphs.forEachIndexed { at, words ->
                val style = if (at == 0) type.questionAsks else type.questionSays
                BasicText(words, if (at == 0) Modifier.semantics { heading() } else Modifier, style = style)
            }
            Answers(question, questions, look, sideBySide, Modifier.padding(top = 10.dp))
        }
    }
}

/**
 * What can be answered. Two stand side by side, first the one that leaves
 * everything as it is. Of three, the one that does it is the uppermost and
 * "Cancel" the last, each with room for its words on the smallest phone.
 * Where they have to stand side by side they stand in the order of two.
 */
@Composable
private fun Answers(question: Question, questions: Questions, look: Look, sideBySide: Boolean, modifier: Modifier) {
    val other = question.other
    val no = { questions.no(); Unit }
    if (other == null) return TwoAnswers(question.no, question.yes, look, modifier, question.takesAway, onNo = no, onYes = questions::yes)
    val three = listOf<@Composable (Modifier) -> Unit>(
        { Answer(question.yes, look, it, question.takesAway, questions::yes) },
        { PaleAnswer(other, look, it, questions::other) },
        { PaleAnswer(question.no, look, it, no) },
    )
    if (sideBySide) {
        Row(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) { for (answer in three.reversed()) answer(Modifier.weight(1f)) }
    } else {
        Column(modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) { for (answer in three) answer(Modifier.fillMaxWidth()) }
    }
}
