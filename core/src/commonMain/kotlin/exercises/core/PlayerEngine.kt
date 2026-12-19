package exercises.core

import exercises.core.json.Js
import exercises.core.json.JsonNumber
import exercises.core.json.JsonObject
import exercises.core.json.JsonString
import exercises.core.json.JsonValue
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/** The countdown of a timed exercise. */
class PlayerTimer(
    /** Seconds left as of the last tick or pause. */
    val remaining: Double,
    val running: Boolean,
)

/** What the player shows. A new one is published after every change. */
class PlayerState(
    val list: List<String>,
    val index: Int,
    val exercise: Exercise,
    /**
     * "reps", or anything else for a timed exercise: how the exercise is
     * counted on this screen. It is read when the exercise is put on screen
     * and stays until the screen is drawn again, also if a sync changes the
     * stored choice meanwhile.
     */
    val mode: JsonValue,
    /** The steppers for weight, sets, reps and timer are showing. */
    val editing: Boolean,
    val reps: JsonValue,
    val sets: JsonValue,
    /** Null for an exercise without a weight. */
    val weight: JsonValue?,
    /** The timer's length in seconds. */
    val time: JsonValue,
    val timer: PlayerTimer?,
    /** The list is finished and the closing screen is showing. */
    val finished: Boolean,
    /** On the closing screen: how many of the list's exercises have a set today. */
    val doneToday: Int,
) {
    val timed: Boolean get() = !Js.strictEquals(mode, "reps")
}

/**
 * The full-screen player: one exercise at a time from a list, a tap to log
 * the prescription, a countdown for timed ones. This is the player of the
 * classic app's js/app.js, action for action, without its HTML.
 *
 * An action that has no button in the classic app at that moment does nothing
 * here either. Which buttons there are follows the screen as it was last
 * drawn, as in the classic app: if a sync or another tab changes how the
 * exercise is counted, the countdown or the reps stay on screen with their
 * own buttons until the screen is drawn again, while a set that is logged
 * meanwhile is counted the way storage says at that moment.
 *
 * Time passes only through [tick], which the platform calls a few times a
 * second while the player is open. Like the classic app, a timed set that is
 * ended early logs the seconds as of the last tick.
 */
class PlayerEngine(
    private val store: Store,
    private val rules: Rules,
    private val clock: Clock,
    private val effects: Effects,
    private val toast: Toast,
) {
    companion object {
        val TIMER_END = listOf(Note(660.0, 0.14), Note(880.0, 0.2))
        val LIST_DONE = listOf(Note(660.0, 0.15), Note(880.0, 0.15), Note(1100.0, 0.3))

        private val ONE = JsonNumber(1.0)
    }

    private class Timer(var endAt: Double, var remaining: Double, var running: Boolean)

    private var open = false
    private var list: List<String> = emptyList()
    private var index = 0
    private var reps: JsonValue = JsonNumber(0)

    /** How the exercise on screen is counted, as of when it was drawn. */
    private var shownMode: JsonValue = JsonString("reps")
    private var timer: Timer? = null
    private var editing = false
    private var finished = false
    private var doneToday = 0
    private var wakeLockAsked = false

    private val published = MutableStateFlow<PlayerState?>(null)

    /** Null while the player is closed. */
    val state: StateFlow<PlayerState?> get() = published

    private fun current(): Exercise = Catalog.byId(list[index]) ?: throw IllegalArgumentException("${list[index]} is not an exercise")

    /** Counted by time, going by storage right now. */
    private fun timed(ex: Exercise): Boolean = !Js.strictEquals(rules.modeFor(ex), "reps")

    /** The screen shows a countdown or a timer's length, and not reps. */
    private fun showsTimer(): Boolean = !Js.strictEquals(shownMode, "reps")

    /** Opens the player on one exercise of a list of exercise ids. */
    fun open(list: List<String>, index: Int) {
        require(index in list.indices) { "no exercise at $index" }
        for (id in list) requireNotNull(Catalog.byId(id)) { "$id is not an exercise" }
        open = true
        this.list = list
        this.index = index
        editing = false
        show()
    }

    fun close() {
        if (!open) return
        open = false
        stopTimer()
        if (wakeLockAsked) effects.wakeLock.release()
        published.value = null
    }

    /** One exercise back. */
    fun previous() {
        if (!usable() || index == 0) return
        index -= 1
        editing = false
        show()
    }

    fun moreReps() = stepReps(1.0)
    fun fewerReps() = stepReps(-1.0)

    private fun stepReps(by: Double) {
        if (!usable() || !editing || showsTimer()) return
        val n = Js.max(1.0, Js.min(99.0, Js.num(Js.plus(reps, by))))
        reps = JsonNumber(n)
        store.setPref(current().id, JsonObject.build { put("reps", n) })
        effects.haptics.vibrate(listOf(8))
        publish()
    }

    /** A tap on the countdown: pause, or carry on. */
    fun pauseOrResume() {
        if (!usable() || editing || !showsTimer()) return
        val t = timer
        if (t == null) {
            startTimer(rules.timeFor(current()))
        } else if (t.running) {
            t.running = false
            t.remaining = Js.max(0.0, (t.endAt - clock.nowMs()) / 1000)
        } else {
            t.endAt = clock.nowMs() + t.remaining * 1000
            t.running = true
        }
        publish()
    }

    /** Shows or hides the steppers. A countdown starts again from the top when they close. */
    fun toggleEditing() {
        if (!usable()) return
        editing = !editing
        show()
    }

    fun moreWeight() = stepWeight(Rules.WEIGHT_STEP)
    fun lessWeight() = stepWeight(-Rules.WEIGHT_STEP)

    private fun stepWeight(by: Double) {
        val ex = if (usable()) current() else return
        if (!editing || !rules.hasWeight(ex)) return
        rules.setWeight(ex, Js.plus(rules.weightFor(ex), by))
        effects.haptics.vibrate(listOf(8))
        publish()
    }

    /** A short tap on the weight between its two buttons: it says how a weight is typed. */
    fun weightHint() {
        val ex = if (usable()) current() else return
        if (!editing || !rules.hasWeight(ex)) return
        toast.say("Long-press to type a weight")
    }

    /**
     * A weight typed as text: "72,5" and "72.5" both work, and text that does
     * not start with a number changes nothing. Says the weight it is now, and
     * returns true if it was set.
     */
    fun typeWeight(input: String): Boolean {
        val ex = if (usable()) current() else return false
        if (!editing || !rules.hasWeight(ex)) return false
        val n = Js.parseFloat(input.replaceFirst(',', '.'))
        if (n.isNaN()) return false
        rules.setWeight(ex, JsonNumber(n))
        toast.say("Weight · ${Js.str(rules.weightFor(ex))} kg")
        publish()
        return true
    }

    fun moreSets() = stepSets(1.0)
    fun fewerSets() = stepSets(-1.0)

    private fun stepSets(by: Double) {
        val ex = if (usable()) current() else return
        if (!editing) return
        val n = Js.max(1.0, Js.min(Rules.SETS_MAX, Js.num(Js.plus(rules.setsFor(ex), by))))
        store.setPref(ex.id, JsonObject.build { put("sets", n) })
        effects.haptics.vibrate(listOf(8))
        publish()
    }

    fun longerTimer() = stepTime(Rules.TIME_STEP)
    fun shorterTimer() = stepTime(-Rules.TIME_STEP)

    private fun stepTime(by: Double) {
        val ex = if (usable()) current() else return
        if (!editing || !showsTimer()) return
        rules.setTime(ex, Js.plus(rules.timeFor(ex), by))
        effects.haptics.vibrate(listOf(8))
        publish()
    }

    /** Counts this exercise by "reps" or by "time" from now on. */
    fun setMode(mode: String) {
        if (!usable()) return
        store.setPref(current().id, JsonObject.build { put("mode", mode) })
        show()
    }

    /** Logs the prescription and moves on. For a timed exercise this ends the countdown early. */
    fun done() {
        val ex = if (usable()) current() else return
        if (!timed(ex)) {
            logCurrent(reps)
        } else {
            val left = timer?.let { Js.max(0.0, it.remaining) } ?: 0.0
            val elapsed = Js.round(Js.num(rules.timeFor(ex)) - left)
            stopTimer()
            logCurrent(JsonNumber(Js.max(1.0, elapsed)))
        }
        effects.haptics.vibrate(listOf(30))
        val sets = rules.setsFor(ex)
        toast.say("Logged · ${ex.name}" + (if (Js.greaterThan(sets, ONE)) " · ${Js.str(sets)} sets" else ""))
        advance()
    }

    /** Lets time pass. When a countdown reaches zero the set is logged and the player moves on. */
    fun tick() {
        val t = timer ?: return
        if (!t.running) return
        t.remaining = (t.endAt - clock.nowMs()) / 1000
        if (t.remaining <= 0) {
            stopTimer()
            effects.sound.chime(TIMER_END)
            effects.haptics.vibrate(listOf(70, 60, 70))
            logCurrent(rules.timeFor(current()))
            advance()
        } else {
            publish()
        }
    }

    private fun usable(): Boolean = open && !finished

    private fun stopTimer() {
        timer = null
    }

    private fun startTimer(seconds: JsonValue) {
        stopTimer()
        val s = Js.num(seconds)
        timer = Timer(endAt = clock.nowMs() + s * 1000, remaining = s, running = true)
        wakeLockAsked = true
        effects.wakeLock.acquire()
    }

    /** One tap records the whole prescription. */
    private fun logCurrent(value: JsonValue) {
        val ex = current()
        val reps = Js.strictEquals(rules.modeFor(ex), "reps")
        store.logSets(rules.entryFor(ex, value), Js.num(rules.setsFor(ex)))
        if (reps) store.setPref(ex.id, JsonObject.build { put("reps", value) })
    }

    private fun advance() {
        if (index >= list.size - 1) {
            stopTimer()
            finished = true
            doneToday = list.count { rules.doneToday(it) }
            effects.sound.chime(LIST_DONE)
            effects.haptics.vibrate(listOf(80, 80, 160))
            publish()
            return
        }
        index += 1
        editing = false
        show()
    }

    /** Puts the current exercise on screen: its saved reps, and a fresh countdown if it is timed. */
    private fun show() {
        val ex = current()
        finished = false
        shownMode = rules.modeFor(ex)
        reps = Js.or(Js.prop(store.pref(ex.id), "reps"), JsonNumber(ex.target))
        stopTimer()
        if (Js.strictEquals(shownMode, "time") && !editing) startTimer(rules.timeFor(ex))
        publish()
    }

    private fun publish() {
        val ex = current()
        published.value = PlayerState(
            list = list,
            index = index,
            exercise = ex,
            mode = shownMode,
            editing = editing,
            reps = reps,
            sets = rules.setsFor(ex),
            weight = rules.weightFor(ex),
            time = rules.timeFor(ex),
            timer = timer?.let { PlayerTimer(it.remaining, it.running) },
            finished = finished,
            doneToday = doneToday,
        )
    }
}
