package exercises.app

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.text.BasicText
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
import androidx.compose.ui.unit.dp
import exercises.core.Question

// A question that is asked before something is taken away that cannot be had
// back: v2's own, where the classic app has the browser ask (`confirm` in
// js/app.js). What it says and what its answers do is the core's (Questions).

/**
 * A question takes no answer this soon after it came on. It comes on under
 * the finger that has asked for it, and a finger that taps twice taps again
 * within a third of a second: that is no answer.
 */
private const val NO_ANSWER_MS = 400L

/**
 * The question, where one is open: a card in the middle of the dimmed screen,
 * over everything else. Its button does what was asked for. "Cancel" and a
 * tap beside the card leave everything as it is, and so do Back and Escape,
 * which are the core's. A screen reader is told of the question alone (Root
 * sees to that).
 *
 * @param asked the question as the core publishes it, null while none is open
 */
@Composable
internal fun QuestionLayer(session: Session, asked: State<Question?>, look: Look) {
    val question = asked.value ?: return
    val questions = session.app.settings.questions
    val c = look.c
    val type = look.type
    val answersFrom = remember(question) { session.nowMs() + NO_ANSWER_MS }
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
            .pointerInput(questions) { detectTapGestures { questions.no() } },
        contentAlignment = Alignment.Center,
    ) {
        Column(
            Modifier
                .padding(24.dp).widthIn(max = 340.dp).fillMaxWidth()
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
                BasicText(words, Modifier.eachLineOf(style.line).then(if (at == 0) Modifier.semantics { heading() } else Modifier), style = style)
            }
            TwoAnswers(question.no, question.yes, look, Modifier.padding(top = 10.dp), takesAway = true, onNo = { questions.no() }, onYes = { questions.yes() })
        }
    }
}
