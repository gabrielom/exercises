package exercises.core

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/**
 * A question that is asked before the app does what cannot be taken back. It
 * has two answers: [yes] does it, and [no] leaves everything as it is. One
 * that can go on in two ways has a third, [other].
 */
class Question internal constructor(
    /** What is asked, in the classic app's words where it asks the same. */
    val text: String,
    /** The button that does it, named for what it does: "Clear". */
    val yes: String,
    /** What v2 has to add to it in a paragraph of its own, or null. */
    val note: String? = null,
    /** The button that goes on in another way, named for that, or null: most questions have none. */
    val other: String? = null,
    /** [yes] takes something away for good. Its button says so by its colour. */
    val takesAway: Boolean = true,
    internal val orElse: () -> Unit = {},
    internal val then: () -> Unit,
) {
    val no: String get() = "Cancel"

    /** The question as it is set: what is asked, and below it whatever there is to know. */
    val paragraphs: List<String> get() = text.split("\n\n") + listOfNotNull(note)
}

/**
 * The question that is being asked, if there is one: v2's own, in the place
 * of the one that the classic app has the browser ask (`confirm` in
 * js/app.js). It lies over everything else, and until it is answered nothing
 * under it can be tapped. Whoever draws it sees to that, and that the button
 * which does it does not come on under the finger that has just tapped.
 *
 * Escape and Back are a no ([App.keyboard], [WayBack]). No key is anything else: the
 * browser's own question takes Enter for one, and an Enter that is held down
 * a moment too long on "Reset all data" would have answered it.
 */
class Questions {
    private val published = MutableStateFlow<Question?>(null)

    /** Null while nothing is asked. */
    val state: StateFlow<Question?> get() = published

    /** Called when a question has come on or gone, for whoever keeps count of what lies on top ([WayBack]). */
    internal var comeOrGone: () -> Unit = {}

    /** Asks. Where a question is open already it stays, and this one is not asked. */
    internal fun ask(question: Question) {
        if (published.value != null) return
        published.value = question
        comeOrGone()
    }

    /** The button that does it: the question goes, and then it is done. */
    fun yes() {
        val asked = published.value ?: return
        published.value = null
        comeOrGone()
        asked.then()
    }

    /** The button that goes on in the other way. A question without one ([Question.other]) stays. */
    fun other() {
        val asked = published.value?.takeIf { it.other != null } ?: return
        published.value = null
        comeOrGone()
        asked.orElse()
    }

    /** "Cancel", Escape, Back, and a tap beside the card. True if there was a question. */
    fun no(): Boolean {
        if (published.value == null) return false
        published.value = null
        comeOrGone()
        return true
    }

    internal fun over(): List<Layer> = if (published.value == null) emptyList() else listOf(Layer("question") { no() })
}
