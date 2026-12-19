package exercises.core

import exercises.core.json.Js
import exercises.core.json.JsonValue
import kotlin.math.floor

/** Numbers as the screens write them, where the classic app has one way of writing them. */
object Format {
    /**
     * Seconds as minutes and seconds, 90 as "1:30". Rounded to the whole
     * second and never below zero. This is the classic app's fmtTime, also
     * for what is not a time at all: it writes "NaN:NaN" and so does this.
     */
    fun time(totalSeconds: Double): String {
        val s = Js.max(0.0, Js.round(totalSeconds))
        return Js.str(floor(s / 60)) + ":" + Js.str(s % 60).padStart(2, '0')
    }

    /** The same for a stored value, which may be text: "90" is "1:30" too. */
    fun time(totalSeconds: JsonValue?): String = time(Js.num(totalSeconds))
}
