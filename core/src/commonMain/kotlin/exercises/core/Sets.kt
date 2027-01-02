package exercises.core

import exercises.core.json.Js
import exercises.core.json.JsonNumber
import exercises.core.json.JsonValue

/**
 * What some sets of the log come to: the classic app's arithmetic, for the
 * History screen and for whatever else sums up a day.
 */
internal object Sets {
    /** "9 sets · 270 reps · 2,700 kg". Reps and kilograms only where there are some. */
    fun line(entries: List<JsonValue>, language: Language): String {
        val reps = total(entries.filter(::countsReps).map { Js.prop(it, "v") })
        val volume = volume(entries)
        return count(entries.size) +
            (if (Js.truthy(reps)) " · ${Js.str(reps)} reps" else "") +
            (if (volume == 0.0 || volume.isNaN()) "" else " · ${language.number(volume)} kg")
    }

    fun count(n: Int): String = if (n == 1) "1 set" else "$n sets"

    /** Reps or seconds added up as they are stored: a text among them is joined on. */
    fun total(values: List<JsonValue?>): JsonValue = values.fold<JsonValue?, JsonValue>(JsonNumber(0)) { sum, v -> Js.plus(sum, v) }

    /** The weight that was moved: the reps of each set times what it weighed. A set that was held for a time adds nothing. */
    fun volume(sets: List<JsonValue>): Double =
        sets.fold(0.0) { sum, e -> sum + (if (countsReps(e)) Js.num(Js.prop(e, "v")) * weightOf(e) else 0.0) }

    fun countsReps(e: JsonValue): Boolean = Js.strictEquals(Js.prop(e, "mode"), "reps")

    /** The weight of a set as a number, 0 where it has none. */
    fun weightOf(e: JsonValue): Double = Js.prop(e, "w").let { if (Js.truthy(it)) Js.num(it) else 0.0 }

    /** The most that some sets weighed, which is no number as soon as one of them weighs none. */
    fun heaviestOf(sets: List<JsonValue>): Double = sets.fold(0.0) { most, e -> Js.max(most, weightOf(e)) }
}
