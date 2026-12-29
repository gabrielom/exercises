package exercises.core

/**
 * A key of a keyboard that went down, as a browser tells of it.
 *
 * @param key the browser's name for it (`KeyboardEvent.key`): "5", "Enter",
 *   " ", "ArrowLeft".
 * @param alone the key is nobody else's: it was pressed without Ctrl, Alt or
 *   a command key, which make a shortcut of a key, and nothing else on the
 *   page has taken it or has the keyboard.
 * @param command it was pressed with the command key of a Mac, or with the
 *   Ctrl of any other keyboard, and with neither Alt nor Shift.
 * @param held it was down already, and the browser tells of it again and
 *   again for as long as it is held.
 */
data class KeyPress(val key: String, val alone: Boolean = true, val command: Boolean = false, val held: Boolean = false)

/** The keys that the app knows, by the browser's names for them. What each of them does is said at [App.keyboard], which does it. */
object Keys {
    const val DONE = " "
    const val ENTER = "Enter"
    const val PREVIOUS = "ArrowLeft"
    const val NEXT = "ArrowRight"
    const val UP = "ArrowUp"
    const val DOWN = "ArrowDown"
    const val ERASE = "Backspace"
    const val DELETE = "Delete"
    const val CLOSE = "Escape"
    const val FIND = "/"

    /** With the command key, or Ctrl. */
    const val FIND_WITH_COMMAND = "k"

    /**
     * What there is to know of them, for a screen that tells someone with a
     * keyboard: what stands on a key, and what it does.
     */
    val HELP: List<Pair<String, String>> = listOf(
        "/" to "Find anything",
        "Space" to "Done, or pause",
        "Enter" to "Done",
        "←  →" to "Previous, next",
        "0–9" to "Type the reps",
        "Esc" to "Close",
    )
}
