package exercises.core

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/**
 * The keypad's fixed words: its two buttons, and what a screen reader is
 * told for the two keys that show no word. A digit is its own name.
 */
object KeypadWords {
    const val OK = "OK"
    const val CANCEL = "Cancel"

    /** On the key beside the 0, and in the number that is typed. */
    const val POINT = "."

    // What a screen reader is told.
    const val SAY_POINT = "Decimal point"
    const val SAY_ERASE = "Delete"
}

/**
 * What the keypad asks for, and so what a number may look like there.
 *
 * @param whole at most so many digits in front of the point
 * @param part at most so many behind it. With none there is no point.
 * @param unit the word behind the number
 */
enum class Asked(val whole: Int, val part: Int, val unit: String) {
    /** A weight goes up to 999 kg. It is kept to the half kilogram, and the smallest plate is 1.25. */
    WEIGHT(3, 2, PlayerWords.KG),

    /** A count of reps, up to 99 as with the two buttons beside it. */
    REPS(2, 0, PlayerWords.COUNTS_REPS),
}

/**
 * The keypad as it stands: what it asks, and the number as far as it is
 * typed.
 *
 * @param title the question, in the classic app's words: "Weight for Pec
 *   Deck Fly (kg)".
 * @param text what stands in it: at first the weight as it is stored, then
 *   what the keys made of it.
 * @param whole no key was taken yet. The text is the stored one and is
 *   shown as selected, as a browser shows the text its own question starts
 *   from: the next key takes its place, and the key that erases takes all
 *   of it.
 * @param asked what the number is.
 */
data class KeypadState(val title: String, val text: String, val whole: Boolean, val asked: Asked = Asked.WEIGHT) {
    /** A digit would be taken, any of the ten: a screen shows them lit. */
    val takesDigits: Boolean get() = Keypad.after(typed, '0', asked) != null

    /** The point would be taken. */
    val takesPoint: Boolean get() = Keypad.after(typed, '.', asked) != null

    /** There is something to erase. */
    val erases: Boolean get() = text.isNotEmpty()

    /** What the next key adds to: nothing while the text is the stored one. */
    internal val typed: String get() = if (whole) "" else text
}

/**
 * The keypad for a number that is typed in full: v2's own, in place of the
 * question that the classic app has the browser ask (`prompt` in js/app.js).
 * A long press on the player's weight opens it ([PlayerEngine.askForWeight]),
 * and it goes with OK or Cancel and with nothing else. A digit of a keyboard
 * opens it as well, for the count of reps ([PlayerEngine.typeReps]), which
 * the classic app has no way to type.
 *
 * What it asks, what it starts from and what OK stores are the classic
 * app's: OK hands the text to the player as that question's answer. The keys
 * in between are its own, and they keep the text a number that the app can
 * hold: as many digits in front of the point and behind it as what is
 * [Asked] can have, no second point, and no 0 in front of another
 * digit. A key that would break that is not taken, and says so
 * ([KeypadState.takesDigits], [KeypadState.takesPoint]).
 *
 * The browser's question stops the page until it is answered. So does this
 * one, as far as the player goes: while it is open the player takes nothing
 * else ([PlayerEngine.keypad]).
 */
class Keypad internal constructor(private val haptics: Haptics) {
    companion object {
        /** What its keys type. */
        internal const val TYPES = "0123456789.,"

        /**
         * The text after one more key, or null where the key is not taken.
         * [typed] is what the keys made so far: nothing where the next key
         * starts the number.
         */
        internal fun after(typed: String, key: Char, asked: Asked = Asked.WEIGHT): String? {
            val point = typed.indexOf('.')
            return when (key) {
                in '0'..'9' -> when {
                    point >= 0 -> if (typed.length - point - 1 < asked.part) typed + key else null
                    // A 0 that stands alone is the whole number or the start of "0.": another digit takes its place.
                    typed == "0" -> key.toString()
                    typed.length < asked.whole -> typed + key
                    else -> null
                }
                // A keyboard has one or the other, by its country. The number is written with a point, as everywhere in the app.
                '.', ',' -> when {
                    point >= 0 || asked.part == 0 -> null
                    typed.isEmpty() -> "0."
                    else -> "$typed."
                }
                else -> null
            }
        }
    }

    private val published = MutableStateFlow<KeypadState?>(null)

    /** Null while nothing is asked. */
    val state: StateFlow<KeypadState?> get() = published

    /**
     * Called for whoever keeps count of what lies on top ([WayBack]): when
     * the keypad has gone, and when a touch of one of its keys is complete
     * ([touched]). Not when it comes on, and not as a finger comes down.
     * A long press brings it on, and to a browser a finger is no touch of
     * the user's until it lifts. An entry that a page adds to the browser's
     * trail with no touch behind it is one that Safari and Chrome do not
     * trust: their Back jumps over the entry before it, which is the
     * player's, and would close the player with the keypad from then on. So
     * the keypad is counted from the lift after its first key, which is the
     * end of a tap.
     */
    internal var comeOrGone: () -> Unit = {}

    /** A key was pressed since the keypad came on, whether or not it was taken. */
    private var keyed = false

    /**
     * A touch of one of its keys is complete since the keypad came on
     * ([touched]). Until then it is on top and has no entry of the
     * browser's trail ([Layer.tapped]).
     */
    internal var tapped = false
        private set

    /** What the player makes of an answer. True if it set something. */
    private var given: (String) -> Boolean = { false }

    /** Opens it on a question and on the text to start from. */
    internal fun ask(title: String, text: String, asked: Asked, given: (String) -> Boolean) {
        keyed = false
        tapped = false
        this.given = given
        // Nothing stored that could be selected: the keys start from nothing.
        published.value = KeypadState(title, text, whole = text.isNotEmpty(), asked)
    }

    /**
     * A key with a digit on it, or the point. A keyboard's digits, its point
     * and its comma come here as well. True if the key was taken, and then
     * the device ticks as it does for the player's steppers.
     *
     * A screen may call this as the finger comes down on the key, so that
     * two thumbs can type. It then calls [touched] when that finger lifts.
     */
    fun key(char: Char): Boolean {
        val now = published.value ?: return false
        keyed = true
        val next = after(now.typed, char, now.asked) ?: return false
        haptics.vibrate(listOf(8))
        published.value = now.copy(text = next, whole = false)
        return true
    }

    /**
     * The key that erases, and a keyboard's Backspace: the last character,
     * or all of the stored text while no key was taken yet. True if there
     * was something to erase.
     */
    fun erase(): Boolean {
        val now = published.value ?: return false
        keyed = true
        if (!now.erases) return false
        haptics.vibrate(listOf(8))
        published.value = now.copy(text = now.typed.dropLast(1), whole = false)
        return true
    }

    /**
     * A touch of the keypad is complete, as a browser counts a touch: a
     * finger has lifted from one of its keys, a digit, the point or the key
     * that erases, whether or not the key was taken. A screen says so at
     * that lift. A keyboard's key is a touch as it goes down, and
     * [App.keyboard] says so itself.
     *
     * From here on the keypad is counted among what lies on top
     * ([comeOrGone]). A lift with no key before it is none of the keypad's:
     * the finger that pressed long to bring it on lifts over it too.
     */
    fun touched() {
        if (published.value == null || !keyed) return
        tapped = true
        comeOrGone()
    }

    /**
     * OK, and a keyboard's Enter. The keypad goes, and the text as it stands
     * is the answer: the stored one where no key was taken, nothing where
     * all was erased, and then nothing changes.
     */
    fun enter() {
        published.value?.let { answer(it.text) }
    }

    /** Cancel, a keyboard's Escape, and Back. The keypad goes and nothing changes. True if it was open. */
    fun cancel(): Boolean {
        if (published.value == null) return false
        published.value = null
        comeOrGone()
        return true
    }

    /**
     * Answers the question with a text of any kind, as the browser's
     * question can be answered in the classic app: " 72,5kg" is a weight
     * there, and "abc" is none. No key of the keypad makes such a text, so
     * this is for the tests that hold the answer to the classic app's. True
     * if something was set.
     */
    internal fun answer(text: String): Boolean {
        if (published.value == null) return false
        // Gone before the player hears of it, which takes nothing while a keypad is open.
        published.value = null
        val set = given(text)
        comeOrGone()
        return set
    }
}
