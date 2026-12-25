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

    /**
     * Seconds as minutes and seconds, and from an hour on with the hours in
     * front: 1260 as "21:00", 3725 as "1:02:05". The routine's fmtLong in
     * the classic app. What is no number at all it writes "NaN:NaN:NaN".
     */
    fun long(totalSeconds: Double): String {
        val s = Js.max(0.0, Js.round(totalSeconds))
        if (s < 3600) return time(s)
        return Js.str(floor(s / 3600)) + ":" + Js.str(floor((s % 3600) / 60)).padStart(2, '0') + ":" + Js.str(s % 60).padStart(2, '0')
    }

    /**
     * Seconds as whole minutes, and from an hour on as hours and minutes:
     * 2700 as "45 min", 4500 as "1h 15". The routine's fmtLeft in the
     * classic app, which writes less than nothing as it comes: "-3 min".
     */
    fun left(totalSeconds: Double): String {
        val m = Js.round(totalSeconds / 60)
        return if (m >= 60) Js.str(floor(m / 60)) + "h " + Js.str(m % 60).padStart(2, '0') else Js.str(m) + " min"
    }

    /**
     * How long ago a moment was, in a word or two: "today", "yesterday",
     * "5d ago", "2w ago", "3mo ago". The routine's agoShort in the classic
     * app. A moment that is still to come was today, and a stored value
     * that is no moment at all was "NaNmo ago".
     */
    fun ago(nowMs: Long, then: JsonValue?): String {
        val d = floor((nowMs - Js.num(then)) / 86400000)
        return when {
            d <= 0 -> "today"
            d == 1.0 -> "yesterday"
            d < 7 -> Js.str(d) + "d ago"
            d < 30 -> Js.str(Js.round(d / 7)) + "w ago"
            else -> Js.str(Js.round(d / 30)) + "mo ago"
        }
    }
}
