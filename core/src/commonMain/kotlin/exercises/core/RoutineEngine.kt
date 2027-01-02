package exercises.core

import exercises.core.json.Js
import exercises.core.json.JsonNull
import exercises.core.json.JsonNumber
import exercises.core.json.JsonObject
import exercises.core.json.JsonString
import exercises.core.json.JsonValue
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlin.math.ceil

/** A série in progress. A new one is published after every change. */
class RoutineState(
    val series: Series,
    /** The slot being held, or rested after. */
    val slotIndex: Int,
    /** "hold" or "rest". */
    val phase: String,
    /** Seconds left in the phase, as of the last tick or pause. */
    val remaining: Double,
    val running: Boolean,
    /**
     * The first reading of the clock at which the phase that runs is over,
     * or null while the série is paused. A [RoutineEngine.tick] at that
     * moment ends the phase, and one a millisecond before it does not. So a
     * screen that asks for a tick then, beside its ticks of every quarter
     * of a second, has the chime at the boundary. It is the same moment for
     * as long as the phase runs. Null as well where the phase never ends
     * by itself: a stored position that is no time counts down to nothing
     * for good.
     */
    val endsAt: Long?,
) {
    val slot: Slot get() = series.slots[slotIndex]
}

/**
 * The Corpo routine: holds and rests in turn through the slots of a série,
 * with every finished hold logged as a set. This is the classic app's
 * js/routine.js, action for action and word for word, without its HTML.
 *
 * Time passes only through [tick], which the platform calls a few times a
 * second. A tick compares the clock with the moment the phase ends, so a
 * phase is over when its time is up however long the device slept in between.
 * Where each série stands is kept under "routine" and survives a restart:
 * build a new engine on the same storage and [resume].
 *
 * What the Routine screen shows is [page], and which buttons the bar at the
 * foot of the screen holds follows from [state] ([Screens.bar]). The série
 * goes on while another screen shows, chimes and all, and then has no page.
 * An action is taken whether or not its button is on the page, as the
 * classic app's routineControl takes it.
 */
class RoutineEngine(
    private val store: Store,
    private val clock: Clock,
    private val effects: Effects,
    private val toast: Toast,
    private val routine: Routine = Catalog.routine,
) {
    companion object {
        /** Hold finished: relax. */
        val CHIME_REST = listOf(Note(660.0, 0.14), Note(520.0, 0.18))
        /** Rest finished: go. */
        val CHIME_GO = listOf(Note(880.0, 0.16))
        val CHIME_COMPLETE = listOf(Note(660.0, 0.15), Note(880.0, 0.15), Note(1100.0, 0.3))
    }

    private class Run(var i: Int, var phase: JsonValue, var remaining: Double, var running: Boolean)

    /** Where each série in flight stands: { [seriesId]: { i, phase, remaining } }. */
    private var progress: JsonObject = loadProgress()

    /** The séries finished in this cycle: { [seriesId]: finished at }. Cleared when all are done and one is started again. */
    private var doneMap: JsonObject = loadDone()

    private var active: Series? = null
    private var run: Run? = null
    private var endAt = 0.0
    private var wakeLockHeld = false

    private val published = MutableStateFlow<RoutineState?>(null)

    /** Null when no série is in the player. */
    val state: StateFlow<RoutineState?> get() = published

    /** The Routine screen is the one that shows: the classic app's `container`. */
    private var mounted = false

    private val shown = MutableStateFlow<RoutinePage?>(null)

    /**
     * What stands on the Routine screen, or null while another screen
     * shows. It is the screen as the classic app last drew it and has
     * changed it in place since ([RoutinePage]), and is the same object for
     * as long as nothing on it changes.
     */
    val page: StateFlow<RoutinePage?> get() = shown

    /**
     * Another page of the site has written the data ([Store.changedOutside]),
     * so what is kept here of where the séries stand may be out of date.
     * While one is in the player it is left alone: that is what the user is
     * at, and it is written when the série is left.
     */
    fun reread() {
        if (run != null) return
        progress = loadProgress()
        doneMap = loadDone()
        if (shown.value is OverviewPage) drawOverview()
    }

    private fun loadDone(): JsonObject = (store.get("routineDone") as? JsonObject) ?: JsonObject.EMPTY

    private fun loadProgress(): JsonObject {
        val raw = store.get("routine") as? JsonObject ?: return JsonObject.EMPTY
        // An older build kept one position over all 80 slots of the routine in one flat order.
        val flat = raw["i"]
        if (flat is JsonNumber && "started" in raw) {
            val i = flat.value
            val (id, local) = when {
                i < 21 -> "feet" to i
                i < 41 -> "psoas" to i - 21
                i < 53 -> "split" to i - 41
                i < 67 -> "pancake" to i - 53
                i < 75 -> "split" to 12 + (i - 67)
                else -> "pancake" to 14 + (i - 75)
            }
            return JsonObject.build {
                put(id, JsonObject.build { put("i", local); putDefined("phase", raw["phase"]); putDefined("remaining", raw["remaining"]) })
            }
        }
        return raw
    }

    // ————— what the overview shows —————

    /** When a série was finished in this cycle, or null. */
    fun finishedAt(series: Series): JsonValue? = doneMap[series.id]?.takeIf(Js::truthy)

    /** Where a série in flight stands, or null. */
    fun saved(series: Series): JsonValue? = progress[series.id]?.takeIf(Js::truthy)

    fun cycleComplete(): Boolean = routine.series.all { Js.truthy(doneMap[it.id]) }

    /** Holds finished in this cycle: all of a finished série, and the slots already passed of one in flight. */
    fun holdsDone(series: Series): Double = Js.num(holdsAsStored(series))

    /**
     * The same as the classic app's holdsDone gives it: the position of a
     * série in flight is what is stored for it, whatever that is. The
     * overview writes it and adds it up as it comes.
     */
    private fun holdsAsStored(series: Series): JsonValue? {
        if (Js.truthy(doneMap[series.id])) return JsonNumber(series.slots.size.toDouble())
        val p = progress[series.id]
        return if (Js.truthy(p)) Js.prop(p, "i") else JsonNumber(0.0)
    }

    // ————— the screen —————

    /**
     * The Routine screen comes on, at a tap on its tab ([Screens.show]):
     * its page is drawn afresh. That is the overview. The classic app draws
     * the série's page here if a série runs, which no tap brings about
     * while the bar holds no tabs.
     */
    fun mount() {
        mounted = true
        if (run?.running == true) drawSeries() else drawOverview()
    }

    /** Another screen comes on. A série that runs goes on, and only its page is gone. */
    fun leave() {
        mounted = false
        shown.value = null
    }

    /** "Back to overview", on the page after the last hold of a série. */
    fun overview() {
        drawOverview()
    }

    // ————— actions —————

    /** Starts a série from its first slot, dropping where it stood. */
    fun start(seriesId: String) {
        val series = routine.seriesById(seriesId) ?: return
        progress = progress.without(series.id)
        startSeries(series, 0.0, JsonString("hold"), null)
    }

    /** Carries on a série where it was left, or starts it if it was not begun. */
    fun resume(seriesId: String) {
        val series = routine.seriesById(seriesId) ?: return
        val p = progress[series.id]
        if (!Js.truthy(p)) return startSeries(series, 0.0, JsonString("hold"), null)
        val at = Js.prop(p, "i")
        startSeries(series, if (at == null) 0.0 else Js.num(at), Js.prop(p, "phase") ?: JsonString("hold"), Js.prop(p, "remaining"))
    }

    fun playPause() {
        val r = run ?: return
        if (r.running) pause() else beginPhase(r.remaining)
    }

    /** On to the next slot's hold. On the last slot this starts its hold again. */
    fun skip() {
        val r = run ?: return
        goTo(r.i + 1)
    }

    fun back() {
        val r = run ?: return
        goTo(r.i - 1)
    }

    /** Leaves the série, keeping where it stands. */
    fun exit() {
        val r = run ?: return
        r.remaining = currentRemaining()
        r.running = false
        dropWakeLock()
        persist()
        active = null
        run = null
        drawOverview()
        publish()
    }

    /** Lets time pass: ends the phase when its time is up, and otherwise moves the clock on the série's page. */
    fun tick() {
        val r = run ?: return
        if (!r.running) return
        val remaining = (endAt - clock.nowMs()) / 1000
        if (remaining <= 0) return advance()
        r.remaining = remaining
        updateClock()
        publish()
    }

    /** The app went to the background or is closing: keep where the série stands. */
    fun background() {
        val r = run ?: return
        r.remaining = currentRemaining()
        persist()
        publish()
    }

    /** The app is in front again: the screen should stay on while a phase runs. */
    fun foreground() {
        if (run?.running == true && !wakeLockHeld) grabWakeLock()
    }

    // ————— the engine —————

    private fun currentRemaining(): Double {
        val r = run!!
        return if (r.running) Js.max(0.0, (endAt - clock.nowMs()) / 1000) else r.remaining
    }

    private fun persist() {
        val series = active
        val r = run
        if (series != null && r != null) {
            progress = progress.with(series.id, JsonObject.build {
                put("i", r.i)
                put("phase", r.phase)
                put("remaining", Js.round(currentRemaining()))
            })
        }
        store.set("routine", progress)
    }

    private fun grabWakeLock() {
        wakeLockHeld = true
        effects.wakeLock.acquire()
    }

    private fun dropWakeLock() {
        if (wakeLockHeld) effects.wakeLock.release()
        wakeLockHeld = false
    }

    private fun beginPhase(seconds: Double) {
        val r = run!!
        r.remaining = seconds
        endAt = clock.nowMs() + seconds * 1000
        r.running = true
        grabWakeLock()
        persist()
        drawSeries()
        publish()
    }

    private fun advance() {
        val series = active!!
        val r = run!!
        val slot = series.slots[r.i]
        if (Js.strictEquals(r.phase, "hold")) {
            store.logSet(JsonObject.build {
                put("ex", slot.ex)
                put("mode", "time")
                put("v", routine.hold)
                if (!slot.side.isNullOrEmpty()) put("side", slot.side)
                put("routine", true)
            })
            effects.haptics.vibrate(listOf(60, 60, 60))
            if (r.i >= series.slots.size - 1) return complete()
            effects.sound.chime(CHIME_REST)
            r.phase = JsonString("rest")
            beginPhase(routine.rest)
        } else {
            // A rest after the last slot can only come from damaged storage. The série is over.
            if (r.i >= series.slots.size - 1) return complete()
            r.i += 1
            r.phase = JsonString("hold")
            effects.sound.chime(CHIME_GO)
            effects.haptics.vibrate(listOf(40))
            beginPhase(routine.hold)
        }
    }

    private fun startSeries(series: Series, at: Double, phase: JsonValue, remaining: JsonValue?) {
        val i = Js.min(Js.max(at, 0.0), (series.slots.size - 1).toDouble())
        // Refused before anything changes. The classic app breaks on such a position.
        if (!Js.isWhole(i)) throw StoreFormatException("routine", "\"routine\" holds a position that is not a slot")
        // Starting anything once every série is done begins a fresh cycle.
        if (cycleComplete()) {
            doneMap = JsonObject.EMPTY
            store.set("routineDone", doneMap)
        }
        active = series
        run = Run(i.toInt(), phase, routine.hold, false)
        if (remaining != null && remaining !== JsonNull) {
            beginPhase(Js.num(remaining))
        } else {
            beginPhase(if (Js.strictEquals(phase, "rest")) routine.rest else routine.hold)
        }
    }

    private fun goTo(i: Int) {
        val r = run!!
        r.i = i.coerceIn(0, active!!.slots.size - 1)
        r.phase = JsonString("hold")
        beginPhase(routine.hold)
    }

    private fun pause() {
        val r = run!!
        r.remaining = currentRemaining()
        r.running = false
        dropWakeLock()
        persist()
        drawSeries()
        publish()
    }

    private fun complete() {
        val done = active!!
        run!!.running = false
        dropWakeLock()
        progress = progress.without(done.id)
        store.set("routine", progress)
        doneMap = doneMap.with(done.id, JsonNumber(clock.nowMs()))
        store.set("routineDone", doneMap)
        effects.haptics.vibrate(listOf(80, 80, 80, 80, 200))
        effects.sound.chime(CHIME_COMPLETE)
        if (mounted) {
            val next = routine.series.getOrNull(routine.series.indexOf(done) + 1)
            shown.value = DonePage(
                line = "${title(done)} complete — ${done.slots.size} ${RoutineWords.HOLDS} · ${Format.long(seconds(done))} of work.",
                next = next,
                nextWord = next?.let { RoutineWords.CONTINUE + title(it) },
            )
        }
        active = null
        run = null
        publish()
        toast.say("${title(done)} complete")
    }

    // ————— the pages —————

    /** A série's own name, without the blocks that follow it after " · ". */
    private fun title(series: Series): String = series.name.split(" · ")[0]

    /** How long a série takes from its first hold to its last rest. */
    private fun seconds(series: Series): Double = series.slots.size * routine.slotSeconds

    /** How far a bar is filled for so many holds of a série, in whole hundredths. */
    private fun percent(holds: JsonValue?, series: Series): Double = Js.round((Js.num(holds) / series.slots.size) * 100)

    /** The classic app's renderOverview. */
    private fun drawOverview() {
        if (!mounted) return
        val all = routine.slotCount
        var cycleHolds: JsonValue = JsonNumber(0.0)
        for (s in routine.series) cycleHolds = Js.plus(cycleHolds, holdsAsStored(s))
        val left = (all - Js.num(cycleHolds)) * routine.slotSeconds
        val w = RoutineWords
        shown.value = OverviewPage(
            name = routine.name,
            total = "${w.TOTAL_TIME} · $all ${w.HOLDS}",
            tagline = routine.tagline,
            cycleHolds = Js.str(cycleHolds),
            cycleOf = " of $all ${w.THIS_CYCLE}",
            cycleLeft = "${Format.left(left)} ${w.LEFT}",
            segments = routine.series.map { Drawn.width(percent(holdsAsStored(it), it)) },
            cards = routine.series.map(::card),
        )
    }

    /** A série's card as the overview draws it, from where the série stands at this moment. */
    internal fun card(s: Series): SeriesCard {
        val finished = doneMap[s.id]
        val saved = Js.truthy(progress[s.id])
        val done = holdsAsStored(s)
        val w = RoutineWords
        return SeriesCard(
            series = s,
            title = title(s),
            blocks = s.blocks.joinToString(" · "),
            meta = "${s.slots.size} ${w.HOLDS} · ~${Js.str(Js.round(seconds(s) / 60))} ${w.MINUTES}",
            finished = Js.truthy(finished),
            bar = Drawn.width(percent(done, s)),
            status = when {
                Js.truthy(finished) -> "${w.COMPLETE} · ${Format.ago(clock.nowMs(), finished)}"
                saved -> "${Js.str(done)} of ${s.slots.size} ${w.HOLDS}"
                else -> w.NOT_STARTED
            },
            resumes = !Js.truthy(finished) && saved,
            action = if (Js.truthy(finished)) w.REDO else if (saved) w.RESUME else w.START,
        )
    }

    /** Seconds of the série that lie behind, as of the last tick: the classic app's elapsedSeconds. */
    private fun elapsedSeconds(): Double {
        val r = run!!
        val inSlot = if (Js.strictEquals(r.phase, "hold")) routine.hold - r.remaining else routine.hold + (routine.rest - r.remaining)
        return r.i * routine.slotSeconds + inSlot
    }

    /** How far the ring has run down: nothing at the start of a phase, all of it at the end. */
    private fun ringGone(): Double {
        val phaseTotal = if (Js.strictEquals(run!!.phase, "hold")) routine.hold else routine.rest
        return 1 - Js.max(0.0, currentRemaining()) / phaseTotal
    }

    /** The classic app's renderPlayer. */
    private fun drawSeries() {
        if (!mounted) return
        val series = active!!
        val r = run!!
        val total = seconds(series)
        val slot = series.slots[r.i]
        val left = series.slots.size - r.i - 1
        val w = RoutineWords
        shown.value = SeriesPage(
            series = series,
            slot = "${title(series)} · ${r.i + 1}/${series.slots.size}",
            left = "−" + Format.long(total - elapsedSeconds()),
            exercise = exerciseOf(slot),
            side = slot.side?.takeIf { it.isNotEmpty() },
            bar = Drawn.width((elapsedSeconds() / total) * 100),
            ring = Drawn.ring(ringGone()),
            clock = Format.time(currentRemaining()),
            resting = !Js.strictEquals(r.phase, "hold"),
            // The hold that is on and the five after it.
            rail = series.slots.drop(r.i).take(6).mapIndexed { k, next ->
                val now = k == 0
                val ex = exerciseOf(next)
                RailItem(ex, if (now) w.NOW else ex.name, next.side?.takeIf { it.isNotEmpty() }?.let { if (now) "· $it" else it }, now)
            },
            holdsLeft = "$left ${if (left == 1) w.HOLD else w.HOLDS} ${w.LEFT}",
        )
    }

    private fun exerciseOf(slot: Slot): Exercise = Catalog.byId(slot.ex) ?: error("the routine holds ${slot.ex}, which is not in the catalog")

    /**
     * The classic app's updateClock: the clock, the ring, the bar and what
     * is left of the série are changed where they stand, and only on a page
     * that has a clock. A width or a turn of the ring that the page does
     * not take leaves the one before ([Drawn]).
     */
    private fun updateClock() {
        val page = shown.value as? SeriesPage ?: return
        val total = seconds(active!!)
        shown.value = page.copy(
            clock = Format.time(ceil(currentRemaining())),
            ring = Drawn.ring(ringGone()) ?: page.ring,
            bar = Drawn.width((elapsedSeconds() / total) * 100) ?: page.bar,
            left = "−" + Format.long(total - elapsedSeconds()),
        )
    }

    private fun publish() {
        val series = active
        val r = run
        published.value = if (series == null || r == null) null else {
            RoutineState(
                series, r.i, if (Js.strictEquals(r.phase, "hold")) "hold" else "rest", r.remaining, r.running,
                endsAt = if (r.running) firstMomentOver(endAt) else null,
            )
        }
    }
}
