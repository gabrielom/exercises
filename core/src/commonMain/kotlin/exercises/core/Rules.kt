package exercises.core

import exercises.core.json.Js
import exercises.core.json.JsonNull
import exercises.core.json.JsonNumber
import exercises.core.json.JsonObject
import exercises.core.json.JsonString
import exercises.core.json.JsonValue

/**
 * What is prescribed for an exercise right now: the programme's numbers from
 * the catalog, unless they were edited for this exercise. These are the small
 * functions near the top of the classic app's js/app.js.
 *
 * A preference comes back as the JSON value that is stored, and goes into a
 * logged set unchanged. Only arithmetic turns it into a number.
 */
class Rules(private val store: Store, private val haptics: Haptics, private val toast: Toast) {
    companion object {
        const val SETS_MAX = 10.0
        const val WEIGHT_STEP = 1.0
        const val TIME_STEP = 15.0

        /** What holds for an exercise of which nothing was chosen, each under the name that a choice has in the preferences. */
        fun programme(ex: Exercise): Map<String, JsonValue> = buildMap {
            ex.weight?.let { put("weight", JsonNumber(it)) }
            put("sets", JsonNumber(ex.sets?.takeIf { it != 0.0 } ?: 1.0))
            put("mode", JsonString(ex.mode))
            put("time", JsonNumber(if (ex.mode == "time") ex.target else 60.0))
            put("reps", JsonNumber(ex.target))
        }
    }

    private fun pref(ex: Exercise, name: String): JsonValue? = Js.prop(store.pref(ex.id), name)

    /** "reps" or "time": the chosen way of counting, else the programme's. */
    fun modeFor(ex: Exercise): JsonValue = Js.or(pref(ex, "mode"), JsonString(ex.mode))

    fun doneToday(exId: String): Boolean = store.todayFor(exId).isNotEmpty()

    /** Prescribed sets: the programme's number, or one, unless it was edited. */
    fun setsFor(ex: Exercise): JsonValue {
        val n = pref(ex, "sets")
        return if (n == null || n === JsonNull) JsonNumber(ex.sets?.takeIf { it != 0.0 } ?: 1.0) else n
    }

    /** True for a gym exercise. Only those carry a weight, which may be 0. */
    fun hasWeight(ex: Exercise): Boolean = ex.weight != null

    /** The weight in kilograms: the edited one, else the programme's. Null where there is none. */
    fun weightFor(ex: Exercise): JsonValue? {
        val w = pref(ex, "weight")
        return if (w == null || w === JsonNull) ex.weight?.let(::JsonNumber) else w
    }

    /** Sets the weight, to the half kilogram and from 0 to 999, and records the change for today. */
    fun setWeight(ex: Exercise, w: JsonValue?) {
        val from = weightFor(ex)
        val to = Js.max(0.0, Js.min(999.0, Js.round(Js.num(w) * 2) / 2))
        store.setPref(ex.id, JsonObject.build { put("weight", to) })
        store.logWeightChange(ex.id, from, JsonNumber(to))
    }

    /** The timer in seconds: the edited one, else the programme's for a timed exercise, else a minute. */
    fun timeFor(ex: Exercise): JsonValue {
        val t = pref(ex, "time")
        if (Js.truthy(t)) return t!!
        return JsonNumber(if (ex.mode == "time") ex.target else 60.0)
    }

    /** Sets the timer, to the quarter minute and from 15 seconds to 10 minutes. */
    fun setTime(ex: Exercise, t: JsonValue?) {
        store.setPref(ex.id, JsonObject.build { put("time", Js.max(15.0, Js.min(600.0, Js.round(Js.num(t) / 15) * 15))) })
    }

    /** The set that one tap records: the exercise, how it is counted, the count, and the weight if there is one. */
    fun entryFor(ex: Exercise, value: JsonValue): JsonObject = JsonObject.build {
        put("ex", ex.id)
        put("mode", modeFor(ex))
        put("v", value)
        val w = weightFor(ex)
        if (Js.truthy(w)) put("w", w!!)
    }

    /**
     * The tick on the grid. Not done today: logs the whole prescription, the
     * same record as finishing it in the player. Done today: takes today's
     * sets of it back off. Says which it did, and returns true if it logged.
     */
    fun quickLog(ex: Exercise): Boolean {
        if (doneToday(ex.id)) {
            val today = store.today()
            store.deleteEntries { Js.strictEquals(Js.prop(it, "d"), today) && Js.strictEquals(Js.prop(it, "ex"), ex.id) }
            haptics.vibrate(listOf(12))
            toast.say("Removed · ${ex.name}")
            return false
        }
        val mode = modeFor(ex)
        val v = if (Js.strictEquals(mode, "reps")) Js.or(pref(ex, "reps"), JsonNumber(ex.target)) else timeFor(ex)
        store.logSets(entryFor(ex, v), Js.num(setsFor(ex)))
        haptics.vibrate(listOf(20))
        toast.say("Logged · ${ex.name} ✓")
        return true
    }
}
