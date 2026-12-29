package exercises.app

import exercises.core.App
import exercises.core.Clock
import exercises.platform.BrowserPage
import exercises.platform.Shell
import exercises.platform.every
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch

/**
 * Lets time pass in the app while a countdown runs, and writes down how late
 * each one ended.
 *
 * The app looks at its clock four times a second, as the classic app does.
 * A countdown that ended at the next of those looks would chime up to a
 * quarter of a second late. The core names the moment at which each one is
 * over ([exercises.core.PlayerTimer.endsAt], [exercises.core.RoutineState.endsAt]),
 * so the app looks once more at that moment.
 *
 * How late a browser makes that look is what the roadmap wants from a device
 * ("Chime within 50 ms of the boundary in the foreground"), and no build
 * machine can say. So every end is counted for the Diagnostics report.
 */
internal class Countdowns(private val app: App, private val clock: Clock) {
    private var lookedAt = clock.nowMs()

    // What the report says: the countdowns that ended while the app was on the screen, how many of
    // those within 50 ms of their moment, how late the latest was, and those that ended out of view.
    private var ended = 0
    private var inTime = 0
    private var latest = 0L
    private var away = 0

    /** From now on, for as long as [scope] lasts. */
    fun start(scope: CoroutineScope) {
        every(LOOK_MS) {
            if (app.running()) look()
            lookedAt = clock.nowMs()
        }
        lookAtTheEnd(scope, app.player.state.map { it?.timer?.endsAt })
        lookAtTheEnd(scope, app.routine.state.map { it?.endsAt })
        // No countdown, and nobody waits for it: the moment at which a sync begins by itself.
        lookAtTheEnd(scope, app.sync.dueAt)
    }

    /** Looks at the clock at each of [moments]. One that was named before is forgotten when another is, or none. */
    private fun lookAtTheEnd(scope: CoroutineScope, moments: Flow<Long?>) {
        scope.launch {
            moments.distinctUntilChanged().collectLatest { moment ->
                if (moment == null) return@collectLatest
                while (true) {
                    val left = moment - clock.nowMs()
                    if (left <= 0) break
                    delay(left)
                }
                look()
            }
        }
    }

    private fun look() = passing { app.tick() }

    /** The page is back in view: what ended meanwhile ended with nobody there to hear it. */
    fun back(whatIsDone: () -> Unit) = passing(outOfView = true, whatIsDone)

    /** Does [what], in which time passes for the app, and counts the countdowns that this ends. */
    private fun passing(outOfView: Boolean = false, what: () -> Unit) {
        val before = moments()
        // A phone stops a page that is out of view without a word, and can let it run again before it says so:
        // a page that has not looked at its clock for seconds was not there, whatever it says of itself.
        val gone = outOfView || !BrowserPage.inView() || clock.nowMs() - lookedAt > STOPPED_MS
        what()
        val after = moments()
        val now = clock.nowMs()
        var counted = false
        for (at in before.indices) {
            val moment = before[at] ?: continue
            // What a tap ends early ends in the tap and not in here.
            if (after[at] == moment || now < moment) continue
            counted = true
            if (gone) {
                away++
                continue
            }
            val late = now - moment
            ended++
            if (late <= IN_TIME_MS) inTime++
            if (late > latest) latest = late
        }
        if (counted) Shell.report("countdowns", "{\"ended\":$ended,\"within50\":$inTime,\"latestMs\":$latest,\"away\":$away}")
    }

    private fun moments(): List<Long?> = listOf(app.player.state.value?.timer?.endsAt, app.routine.state.value?.endsAt)

    private companion object {
        /** The classic app's: four times a second. */
        const val LOOK_MS = 250
        /** The roadmap's: a chime that comes this long after its moment is in time. */
        const val IN_TIME_MS = 50L
        const val STOPPED_MS = 2000L
    }
}
