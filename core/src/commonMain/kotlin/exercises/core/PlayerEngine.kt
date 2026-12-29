package exercises.core

import exercises.core.json.Js
import exercises.core.json.JsonNumber
import exercises.core.json.JsonObject
import exercises.core.json.JsonString
import exercises.core.json.JsonValue
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlin.math.ceil

/** The countdown of a timed exercise. */
class PlayerTimer(
    /** Seconds left as of the last tick or pause. */
    val remaining: Double,
    val running: Boolean,
    /**
     * The first reading of the clock at which the countdown is over, or
     * null while it is paused. A [PlayerEngine.tick] at that moment logs the
     * set and chimes, and one a millisecond before it does not: a screen
     * asks for a tick then, beside its ticks of every quarter of a second.
     * Null as well where the countdown never ends by itself, which a
     * stored time that is no number makes of it.
     */
    val endsAt: Long?,
)

/**
 * The player's fixed words, the classic app's: what stands on its page
 * whatever the exercise, and what a screen reader is told for its buttons.
 */
object PlayerWords {
    const val KG = "kg"
    const val SET = "set"
    const val SETS = "sets"
    const val PER_SIDE = "per side"
    const val EDIT = "Edit"
    const val OK = "OK"
    const val REPS = "Reps"
    const val TIMER = "Timer"
    const val DONE = "Done"
    const val DONE_EARLY = "Done early"
    /** In front of the name of the exercise that comes next. */
    const val NEXT = "Next · "
    const val LAST = "Last one"

    // Under the count of reps, the timer's length and the countdown.
    const val COUNTS_REPS = "reps"
    const val COUNTS_TIMER = "timer"
    const val COUNTS_DOWN = "tap to pause"
    /** Behind the first and the last of those three, for an exercise that is done once on each side. */
    const val ON_EACH_SIDE = " · per side"

    // After the last exercise of a list.
    const val CLOSING_TITLE = "Done."
    const val BACK = "Back to the list"

    // What a screen reader is told.
    const val SAY_CLOSE = "Close"
    const val SAY_PREVIOUS = "Previous"
    const val SAY_FIGURE = "View image full screen"
    const val SAY_LESS_WEIGHT = "Less weight"
    const val SAY_WEIGHT = "Weight — long-press to type"
    const val SAY_MORE_WEIGHT = "More weight"
    const val SAY_FEWER_SETS = "Fewer sets"
    const val SAY_MORE_SETS = "More sets"
    const val SAY_EDIT = "Edit weight, reps and timer"
    const val SAY_FINISH_EDITING = "Finish editing"
    const val SAY_COUNTING = "Counting mode"
    const val SAY_FEWER_REPS = "Fewer reps"
    const val SAY_MORE_REPS = "More reps"
    const val SAY_SHORTER_TIMER = "Shorter timer"
    const val SAY_LONGER_TIMER = "Longer timer"
    const val SAY_PAUSE = "Pause or resume"
}

/** The weight on the player's page: the number as it stands there, with [PlayerWords.KG] behind it. */
data class PlayerWeight(
    val text: String,
    /** Its two buttons are beside it, and a long press on it asks for a number. */
    val steppers: Boolean,
)

/** The sets on the player's page: "3" and "sets". */
data class PlayerSets(
    val text: String,
    /** [PlayerWords.SET] or [PlayerWords.SETS]. */
    val word: String,
    /** Their two buttons are beside them. Without, the two words stand together as one badge. */
    val steppers: Boolean,
)

/** The large number in the middle of the player's page, with the small words under it. */
sealed interface PlayerCounter {
    val text: String
    val label: String
}

/** The count of reps. Its two buttons are there while the steppers show. */
data class RepsCounter(override val text: String, override val label: String, val steppers: Boolean) : PlayerCounter

/** The timer's length between its two buttons, while the steppers show. */
data class TimerLength(override val text: String, override val label: String) : PlayerCounter

/** The countdown. A tap on it pauses it or lets it run. */
data class Countdown(override val text: String, override val label: String, val paused: Boolean) : PlayerCounter

/**
 * Everything on the player's page, ready to draw. It is the page as the
 * classic app has it: drawn when an exercise is put on screen, when the
 * steppers are shown or hidden and when the way of counting is chosen, and
 * changed in place where the classic app changes it in place, by its
 * steppers and by the countdown. Nothing else changes it. So a value that a
 * sync or another tab stores meanwhile shows when the page is next drawn and
 * not before, as in the classic app.
 */
sealed interface PlayerPage

data class ExercisePage(
    /** "3 / 12". */
    val count: String,
    /** The arrow back to the exercise before is there. */
    val previous: Boolean,
    /** The marks under the top line: one for each exercise of the list, the first [marksLit] of them lit. */
    val marks: Int,
    val marksLit: Int,
    /** More than 24 of them: they stand closer together. */
    val marksClose: Boolean,
    /** The exercise came in from the side when this page was drawn: after "Done", a countdown that ran out, and the arrow back. */
    val slide: Boolean,
    val exercise: Exercise,
    /** Null where no weight shows: an exercise that has none, or one of 0 while the steppers are hidden. */
    val weight: PlayerWeight?,
    /** Null where no sets show: one set, while the steppers are hidden. */
    val sets: PlayerSets?,
    /** The steppers show, and the button for them reads [PlayerWords.OK] in place of [PlayerWords.EDIT]. */
    val editing: Boolean,
    /** "reps" or "time": which of the two buttons for the way of counting is lit. Null if neither is. */
    val counting: String?,
    val counter: PlayerCounter,
    /** On the large button: [PlayerWords.DONE], or [PlayerWords.DONE_EARLY] where time is counted. */
    val done: String,
    /** The name of the exercise after this one, or null on the last. */
    val next: String?,
) : PlayerPage

/** The page after the last exercise of a list. */
data class ClosingPage(
    /** "2/3 exercises logged today. 💪" */
    val line: String,
    /** What was done of the list today, or null if nothing was. The classic app has no such thing. */
    val summary: Summary? = null,
) : PlayerPage

/** Where the player stands. A new one is published after every change. */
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
    /** What "Done" logs for an exercise that is counted in reps. */
    val reps: JsonValue,
    val timer: PlayerTimer?,
    /** The list is finished and the closing screen is showing. */
    val finished: Boolean,
    /** On the closing screen: how many of the list's exercises have a set today. */
    val doneToday: Int,
    /**
     * What the page shows. It is the same object for as long as nothing on
     * the page changes, also while the countdown ticks within one second.
     */
    val page: PlayerPage,
)

/**
 * The full-screen player: one exercise at a time from a list, a tap to log
 * the prescription, a countdown for timed ones. This is the player of the
 * classic app's js/app.js, action for action and word for word, without its
 * HTML.
 *
 * An action that has no button in the classic app at that moment does nothing
 * here either. Which buttons there are follows the page as it was last
 * drawn, as in the classic app: if a sync or another tab changes how the
 * exercise is counted, the countdown or the reps stay on the page with their
 * own buttons until the page is drawn again, while a set that is logged
 * meanwhile is counted the way storage says at that moment. The same goes for
 * every number on the page ([PlayerPage]).
 *
 * Time passes only through [tick], which the platform calls a few times a
 * second while the player is open. Like the classic app, a timed set that is
 * ended early logs the seconds as of the last tick.
 *
 * @param viewer what a tap on the figure opens ([zoom]). It lies over the
 *   player and is closed by itself: the player goes on under it, and can
 *   move to the next exercise while the viewer still shows the one before.
 */
class PlayerEngine(
    private val store: Store,
    private val rules: Rules,
    private val clock: Clock,
    private val effects: Effects,
    private val toast: Toast,
    val viewer: Viewer = Viewer(clock),
) {
    companion object {
        val TIMER_END = listOf(Note(660.0, 0.14), Note(880.0, 0.2))
        val LIST_DONE = listOf(Note(660.0, 0.15), Note(880.0, 0.15), Note(1100.0, 0.3))

        /**
         * v2's own, where the classic app is silent: Done was taken, and the
         * next exercise is on. It is the first of the three notes that the
         * last Done of a list gets, short and at half their loudness,
         * because it is heard after every exercise and they are heard once.
         * It is not 880 Hz, which by itself is the routine's word for "go"
         * ([RoutineEngine.CHIME_GO]).
         */
        val DONE = listOf(Note(660.0, 0.1, loudness = 0.5))

        private const val REPS_MAX = 99.0

        /** From this many exercises on, the marks under the top line stand closer together. */
        const val MARKS_CLOSE_FROM = 25

        private val ONE = JsonNumber(1.0)
    }

    private class Timer(var endAt: Double, var remaining: Double, var running: Boolean)

    private var open = false
    private var tapped = true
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

    /** What stands on the page. Only [show], [advance] and [onPage] put another one here. */
    private var page: PlayerPage = ClosingPage("")

    /**
     * The keypad that a long press on the weight opens ([askForWeight]), and
     * that takes the number key by key. It lies over the player and stops
     * it: while it is open, no other tap on the player does anything, the
     * cross and the dimmed edge included. The classic app has the browser
     * ask, and a browser's question stops the page until it is answered.
     *
     * It is open only over the steppers of an exercise with a weight, or
     * over one that is counted in reps ([typeReps]). No countdown runs in
     * either, so time takes nothing from under it.
     */
    val keypad = Keypad(effects.haptics)

    private val published = MutableStateFlow<PlayerState?>(null)

    /** Null while the player is closed. */
    val state: StateFlow<PlayerState?> get() = published

    /**
     * Called when the player or its viewer has come on or gone and when its
     * keypad has gone, for whoever keeps count of what lies on top
     * ([WayBack]). The keypad that comes on says so at the lift after its
     * first key ([Keypad.touched]).
     */
    internal var comeOrGone: () -> Unit = {}

    /**
     * Called when the player has closed, for the screen that it was open
     * over and that is drawn anew then: the History screen. (The Exercises
     * screen is told by the store what was logged.)
     */
    internal var closed: () -> Unit = {}

    /** What was done today of some exercises ([Today.summary]), for the page after the last of a list. */
    internal var summaryOf: (List<String>) -> Summary? = { null }

    init {
        keypad.comeOrGone = { comeOrGone() }
        viewer.comeOrGone = { comeOrGone() }
    }

    /**
     * What of the player lies over the screens right now, from the bottom
     * up, each with what takes it away as its own button does: the player
     * with its cross, and over it the keypad with Cancel or the figure full
     * screen with its cross. The keypad and the figure are never there
     * together, and the figure is named last because it covers everything.
     * The keypad comes on at a long press, and says whether a finger has
     * lifted from one of its keys yet ([Keypad.touched]).
     */
    fun over(): List<Layer> = buildList {
        if (published.value != null) add(Layer("player", tapped) { close() })
        if (keypad.state.value != null) add(Layer("keypad", tapped = keypad.tapped) { keypad.cancel() })
        if (viewer.state.value != null) add(Layer("figure") { viewer.close() })
    }

    private fun current(): Exercise = Catalog.byId(list[index]) ?: throw IllegalArgumentException("${list[index]} is not an exercise")

    /** Counted by time, going by storage right now. */
    private fun timed(ex: Exercise): Boolean = !Js.strictEquals(rules.modeFor(ex), "reps")

    /** The screen shows a countdown or a timer's length, and not reps. */
    private fun showsTimer(): Boolean = !Js.strictEquals(shownMode, "reps")

    /**
     * Opens the player on one exercise of a list of exercise ids.
     *
     * @param tapped a touch of the user's on this page has led here. A link
     *   that opens the page has not, and then the player gets its entry of
     *   the browser's trail at the first touch ([touched]).
     */
    fun open(list: List<String>, index: Int, tapped: Boolean = true) {
        require(index in list.indices) { "no exercise at $index" }
        for (id in list) requireNotNull(Catalog.byId(id)) { "$id is not an exercise" }
        if (asking()) return
        open = true
        this.tapped = tapped
        this.list = list
        this.index = index
        editing = false
        show(slide = false)
        comeOrGone()
    }

    /** The user has touched the page: a finger lifted from it, or a key went down. A player that came on without that is counted from here ([Layer.tapped]). */
    internal fun touched() {
        if (!open || tapped) return
        tapped = true
        comeOrGone()
    }

    /** The cross, "Back to the list", a tap on the dimmed edge around the player, and Back. */
    fun close() {
        if (!open || asking()) return
        open = false
        stopTimer()
        if (wakeLockAsked) effects.wakeLock.release()
        published.value = null
        closed()
        comeOrGone()
    }

    /** A tap on the figure: the figure full screen, in the [viewer]. */
    fun zoom() {
        if (usable()) viewer.open(current())
    }

    /** One exercise back. */
    fun previous() {
        if (!usable() || index == 0) return
        index -= 1
        editing = false
        show(slide = true)
    }

    /**
     * One exercise on, with nothing logged. The classic app has no button
     * for it, and this is the arrow of a keyboard ([App.keyboard]). From the
     * last exercise there is nowhere to go: the page after it is for a list
     * that was gone through.
     */
    fun next() {
        if (!usable() || index >= list.size - 1) return
        index += 1
        editing = false
        show(slide = true)
    }

    fun moreReps() = stepReps(1.0)
    fun fewerReps() = stepReps(-1.0)

    private fun stepReps(by: Double) {
        if (!usable() || !editing || showsTimer()) return
        setReps(Js.max(1.0, Js.min(REPS_MAX, Js.num(Js.plus(reps, by)))))
        effects.haptics.vibrate(listOf(8))
        publish()
    }

    /** What "Done" logs from now on, here and on the page and in what is stored. */
    private fun setReps(n: Double) {
        reps = JsonNumber(n)
        store.setPref(current().id, JsonObject.build { put("reps", n) })
        onPage { it.copy(counter = (it.counter as RepsCounter).copy(text = Js.str(n))) }
    }

    /**
     * A digit of a keyboard while the exercise is counted in reps: the
     * [keypad] opens for the count, with that digit as its first. OK takes
     * the number as the two buttons beside the count would have made it, and
     * a 0 changes nothing. The keypad has room for two digits, and the
     * buttons go up to 99 ([Asked.REPS]). The steppers need not show for it.
     * True if the keypad opened. The classic app has no such key.
     */
    fun typeReps(first: Char): Boolean {
        val ex = if (usable()) current() else return false
        if (first !in '0'..'9' || showsTimer()) return false
        viewer.tick()
        if (viewer.state.value != null) return false
        keypad.ask("Reps for ${ex.name}", Js.str(reps), Asked.REPS, ::takeReps)
        return keypad.key(first)
    }

    private fun takeReps(input: String): Boolean {
        val n = Js.parseFloat(input)
        if (!usable() || showsTimer() || !(n >= 1)) return false
        setReps(n)
        publish()
        return true
    }

    /** A tap on the countdown: pause, or carry on. */
    fun pauseOrResume() {
        if (!usable() || editing || !showsTimer()) return
        val t = timer
        if (t == null) {
            startTimer(rules.timeFor(current()))
        } else {
            if (t.running) {
                t.running = false
                t.remaining = Js.max(0.0, (t.endAt - clock.nowMs()) / 1000)
            } else {
                t.endAt = clock.nowMs() + t.remaining * 1000
                t.running = true
            }
            // The time on the page stays what the last tick wrote. Only its colour says that it stands.
            onPage { it.copy(counter = (it.counter as Countdown).copy(paused = !t.running)) }
        }
        publish()
    }

    /** Shows or hides the steppers. A countdown starts again from the top when they close. */
    fun toggleEditing() {
        if (!usable()) return
        editing = !editing
        show(slide = false)
    }

    fun moreWeight() = stepWeight(Rules.WEIGHT_STEP)
    fun lessWeight() = stepWeight(-Rules.WEIGHT_STEP)

    private fun stepWeight(by: Double) {
        val ex = if (usable()) current() else return
        if (!editing || !rules.hasWeight(ex)) return
        rules.setWeight(ex, Js.plus(rules.weightFor(ex), by))
        weightOnPage(ex)
        effects.haptics.vibrate(listOf(8))
        publish()
    }

    /** The weight on the page becomes what is stored now. Where storage was full, that is what it was. */
    private fun weightOnPage(ex: Exercise) {
        val now = Js.str(rules.weightFor(ex))
        onPage { it.copy(weight = it.weight?.copy(text = now)) }
    }

    /** A short tap on the weight between its two buttons: it says how a weight is typed. */
    fun weightHint() {
        val ex = if (usable()) current() else return
        if (!editing || !rules.hasWeight(ex)) return
        toast.say("Long-press to type a weight")
    }

    /**
     * A long press on the weight between its two buttons: the device buzzes
     * and the [keypad] opens, under the classic app's question and on the
     * weight as it is stored at this moment. Nothing happens where there is
     * no weight to type, and nothing while the figure is shown full screen:
     * the weight is under it then, and a finger that was on it before has
     * nothing to press any more.
     *
     * The classic app keeps the click that a browser sends after a long
     * press from the button. Nothing here has to: a tap that comes while
     * the keypad is open is not taken, [weightHint] like every other.
     */
    fun askForWeight() {
        val ex = if (usable()) current() else return
        if (!editing || !rules.hasWeight(ex)) return
        // A wait of the viewer's that is over is over, whether or not a tick has said so yet.
        viewer.tick()
        if (viewer.state.value != null) return
        effects.haptics.vibrate(listOf(20))
        keypad.ask("Weight for ${ex.name} (kg)", Js.str(rules.weightFor(ex)), Asked.WEIGHT, ::typeWeight)
    }

    /**
     * The answer to that question, as the classic app takes it from the
     * browser: "72,5" and "72.5" both work, and text that does not start
     * with a number changes nothing. Says the weight it is now, and returns
     * true if it was set. The keypad is gone when this is called.
     */
    private fun typeWeight(input: String): Boolean {
        val ex = if (usable()) current() else return false
        if (!editing || !rules.hasWeight(ex)) return false
        val n = Js.parseFloat(input.replaceFirst(',', '.'))
        if (n.isNaN()) return false
        rules.setWeight(ex, JsonNumber(n))
        weightOnPage(ex)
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
        // The page shows the number that was tapped to, whatever storage made of it.
        onPage { it.copy(sets = PlayerSets(Js.str(n), if (n == 1.0) PlayerWords.SET else PlayerWords.SETS, steppers = true)) }
        effects.haptics.vibrate(listOf(8))
        publish()
    }

    fun longerTimer() = stepTime(Rules.TIME_STEP)
    fun shorterTimer() = stepTime(-Rules.TIME_STEP)

    private fun stepTime(by: Double) {
        val ex = if (usable()) current() else return
        if (!editing || !showsTimer()) return
        rules.setTime(ex, Js.plus(rules.timeFor(ex), by))
        val now = Format.time(rules.timeFor(ex))
        onPage { it.copy(counter = (it.counter as TimerLength).copy(text = now)) }
        effects.haptics.vibrate(listOf(8))
        publish()
    }

    /** Counts this exercise by "reps" or by "time" from now on. */
    fun setMode(mode: String) {
        if (!usable()) return
        store.setPref(current().id, JsonObject.build { put("mode", mode) })
        show(slide = false)
    }

    /**
     * Logs the prescription and moves on. For a timed exercise this ends the
     * countdown early. It answers in the same moment: a tap of the device
     * where it has one, a short note ([DONE]), and the next exercise. After
     * the last one the chime of the whole list takes the note's place.
     */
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
        if (index < list.size - 1) effects.sound.chime(DONE)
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
            // The whole seconds that are left, a second counting from its first moment to its last.
            val left = Format.time(ceil(Js.max(0.0, t.remaining)))
            onPage { page -> (page.counter as? Countdown)?.takeIf { it.text != left }?.let { page.copy(counter = it.copy(text = left)) } ?: page }
            publish()
        }
    }

    /** The keypad is open, and the player takes nothing but its keys. */
    private fun asking(): Boolean = keypad.state.value != null

    private fun usable(): Boolean = open && !finished && !asking()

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
            page = ClosingPage("$doneToday/${list.size} exercises logged today. 💪", summaryOf(list))
            effects.sound.chime(LIST_DONE)
            effects.haptics.vibrate(listOf(80, 80, 160))
            publish()
            return
        }
        index += 1
        editing = false
        show(slide = true)
    }

    /** Puts the current exercise on screen: its saved reps, its page drawn afresh, and a new countdown if it is timed. */
    private fun show(slide: Boolean) {
        val ex = current()
        finished = false
        shownMode = rules.modeFor(ex)
        reps = Js.or(Js.prop(store.pref(ex.id), "reps"), JsonNumber(ex.target))
        stopTimer()
        page = draw(ex, slide)
        if (Js.strictEquals(shownMode, "time") && !editing) startTimer(rules.timeFor(ex))
        publish()
    }

    /** The page of an exercise as the classic app draws it, from what is stored at this moment. */
    private fun draw(ex: Exercise, slide: Boolean): ExercisePage {
        val weight = rules.weightFor(ex)
        val sets = rules.setsFor(ex)
        val counted = Js.strictEquals(shownMode, "reps")
        val side = if (ex.side) PlayerWords.ON_EACH_SIDE else ""
        return ExercisePage(
            count = "${index + 1} / ${list.size}",
            previous = index != 0,
            marks = list.size,
            marksLit = index + 1,
            marksClose = list.size >= MARKS_CLOSE_FROM,
            slide = slide,
            exercise = ex,
            weight = when {
                !rules.hasWeight(ex) -> null
                editing -> PlayerWeight(Js.str(weight), steppers = true)
                Js.truthy(weight) -> PlayerWeight(Js.str(weight), steppers = false)
                else -> null
            },
            sets = when {
                editing -> PlayerSets(Js.str(sets), if (Js.strictEquals(sets, 1.0)) PlayerWords.SET else PlayerWords.SETS, steppers = true)
                Js.greaterThan(sets, ONE) -> PlayerSets(Js.str(sets), PlayerWords.SETS, steppers = false)
                else -> null
            },
            editing = editing,
            counting = when {
                counted -> "reps"
                Js.strictEquals(shownMode, "time") -> "time"
                else -> null
            },
            counter = when {
                counted -> RepsCounter(Js.str(reps), PlayerWords.COUNTS_REPS + side, steppers = editing)
                editing -> TimerLength(Format.time(rules.timeFor(ex)), PlayerWords.COUNTS_TIMER)
                else -> Countdown(Format.time(rules.timeFor(ex)), PlayerWords.COUNTS_DOWN + side, paused = false)
            },
            done = if (counted) PlayerWords.DONE else PlayerWords.DONE_EARLY,
            next = list.getOrNull(index + 1)?.let { Catalog.byId(it)?.name },
        )
    }

    /** Changes the page of an exercise in place. Does nothing on the closing page, which nothing changes. */
    private fun onPage(change: (ExercisePage) -> ExercisePage) {
        (page as? ExercisePage)?.let { page = change(it) }
    }

    private fun publish() {
        published.value = PlayerState(
            list = list,
            index = index,
            exercise = current(),
            mode = shownMode,
            editing = editing,
            reps = reps,
            timer = timer?.let { PlayerTimer(it.remaining, it.running, if (it.running) firstMomentOver(it.endAt) else null) },
            finished = finished,
            doneToday = doneToday,
            page = page,
        )
    }
}
