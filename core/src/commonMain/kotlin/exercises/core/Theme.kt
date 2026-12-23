package exercises.core

import exercises.core.json.Js
import exercises.core.json.JsonObject
import exercises.core.json.JsonString
import exercises.core.json.JsonValue

/**
 * Light, dark, or as the device says: the "theme" in the classic app's
 * settings, and the button that goes round the three.
 *
 * The settings are an object, and whatever else is in it stays. The classic
 * app stops at settings that are no object, at its start already. Here they
 * count as none.
 */
class Theme(private val store: Store, private val toast: Toast) {
    companion object {
        /** Follow the device. Also what it is while nothing is stored. */
        const val AUTO = "auto"
        const val LIGHT = "light"
        const val DARK = "dark"
    }

    private fun settings(): JsonObject = store.get("settings") as? JsonObject ?: JsonObject.EMPTY

    /**
     * What is stored, or "auto". This app writes "auto", "light" and "dark".
     * Anything else that a backup file brought in comes back as it is. The
     * classic app's styles know "light" and "dark" alone, so its screen
     * follows the device for anything else, as it does for "auto".
     */
    fun current(): JsonValue = Js.or(settings()["theme"], JsonString(AUTO))

    /** Stores the choice. With null there is no choice any more, which reads as "auto". */
    fun set(theme: String?) {
        val settings = settings()
        store.set("settings", if (theme == null) settings.without("theme") else settings.with("theme", JsonString(theme)))
    }

    /**
     * The button: from auto to light, to dark, and to auto again. Says what
     * it is now, and returns it. Where something else was stored, that is
     * taken out and null comes back, and the message is the classic app's
     * for it: "Theme: undefined".
     */
    fun next(): String? {
        val next = when (Js.str(current())) {
            AUTO -> LIGHT
            LIGHT -> DARK
            DARK -> AUTO
            else -> null
        }
        set(next)
        toast.say("Theme: ${next ?: "undefined"}")
        return next
    }
}
