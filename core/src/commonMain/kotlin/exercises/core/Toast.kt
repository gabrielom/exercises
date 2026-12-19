package exercises.core

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/** One message, as it stands at the foot of the screen. */
class Message(
    val text: String,
    /** What "Undo" beside the message does, for a message that has one. */
    val undo: (() -> Unit)?,
) {
    /** How long it stays up, in milliseconds. Longer with an Undo, so that a slip can be taken back. */
    val staysMs: Int get() = if (undo == null) Toast.SHORT_MS else Toast.WITH_UNDO_MS
}

/**
 * The short message at the foot of the screen: `toast` of the classic app's
 * js/app.js. There is one place for it, and what is said next takes it.
 *
 * What is said is the classic app's, word for word, and is said by whatever
 * the tap reached: the tick on a tile, the player's buttons, the theme
 * button, a série that has run to its end.
 *
 * Keeping time is left to whoever draws it. A message says how long it stays
 * ([Message.staysMs]), and [over] takes it down when that time has passed.
 */
class Toast {
    companion object {
        const val SHORT_MS = 1800
        const val WITH_UNDO_MS = 5000
    }

    private val published = MutableStateFlow<Message?>(null)

    /** The message that is up, or null. */
    val state: StateFlow<Message?> get() = published

    fun say(text: String, undo: (() -> Unit)? = null) {
        val message = Message(text, undo)
        heard?.invoke(message)
        published.value = message
    }

    /** The time of this message has passed. Does nothing if something else was said meanwhile. */
    fun over(message: Message) {
        if (published.value === message) published.value = null
    }

    /** A tap on "Undo": the message goes, and what it stood for is taken back. */
    fun undo() {
        val message = published.value ?: return
        val undo = message.undo ?: return
        published.value = null
        undo()
    }

    /** For tests: told of every message, also of one that the next takes the place of at once. */
    internal var heard: ((Message) -> Unit)? = null
}
