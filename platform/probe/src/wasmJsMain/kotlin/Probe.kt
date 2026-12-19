@file:OptIn(ExperimentalWasmJsInterop::class)

package exercises.platform.probe

import exercises.core.Note
import exercises.core.StorageException
import exercises.core.Store
import exercises.core.json.Json
import exercises.core.json.JsonObject
import exercises.platform.BrowserClock
import exercises.platform.BrowserDevice
import exercises.platform.BrowserEffects
import exercises.platform.BrowserPage
import exercises.platform.BrowserStorage
import exercises.platform.every
import kotlin.js.ExperimentalWasmJsInterop

// For the tests only. It puts one function on the page, `__probe.run`, which
// takes the name of a call and up to two texts and answers with a text. That
// is all a browser test needs to try each port of the platform module against
// the real browser: the test changes the browser around it and asks again.
//
// An answer that starts with "!" is a refusal, with the reason after it.

private fun jsExpose(run: (String, String, String) -> String): Unit = js(
    """void (globalThis.__probe = {
        run: (what, a, b) => run(String(what), a === undefined ? '' : String(a), b === undefined ? '' : String(b)),
    })"""
)

/** "660/0.14 880/0.2": pitch and length of each tone. */
private fun notes(text: String): List<Note> = text.split(' ').filter { it.isNotEmpty() }.map {
    Note(it.substringBefore('/').toDouble(), it.substringAfter('/').toDouble())
}

fun main() {
    val storage = BrowserStorage()
    val clock = BrowserClock()
    val device = BrowserDevice()
    val effects = BrowserEffects()
    // Two parts of the app, each with its own say in whether the screen stays on.
    val player = effects.forOneEngine()
    val routine = effects.forOneEngine()
    var ticks = 0
    // What the page's coming and going was said to be, in order: "away" and "back".
    val page = ArrayList<String>()
    BrowserPage.onAwayAndBack({ page.add("away") }, { page.add("back") })
    var stopTicking: (() -> Unit)? = null

    jsExpose { what, a, b ->
        try {
            when (what) {
                // Storage: "=" and the value, or nothing where there is none.
                "storage.read" -> storage.read(a)?.let { "=$it" } ?: ""
                "storage.write" -> { storage.write(a, b); "" }
                "storage.remove" -> { storage.remove(a); "" }
                "storage.keys" -> storage.keys().joinToString("\n")
                "storage.refusal" -> storage.refusal() ?: ""

                "clock.now" -> clock.nowMs().toString()
                "clock.day" -> clock.localDay(a.toLong())
                "device.id" -> device.newId()
                "device.name" -> device.guessName()

                "sound.prime" -> effects.sound.prime().toString()
                // Through what an engine is handed, as the core would call it.
                "sound.chime" -> { (if (b == "routine") routine else player).sound.chime(notes(a)); "" }
                "sound.state" -> effects.sound.state()
                // Chimes asked for, given up, and times the sound's clock stood still.
                "sound.counts" -> effects.sound.run { "$chimes $dropped $stuck" }
                "haptics.vibrate" -> { player.haptics.vibrate(a.split(',').filter { it.isNotEmpty() }.map { it.toInt() }); "" }
                // `a` says whose wish it is: the player's unless it says "routine".
                "wake.acquire" -> { (if (a == "routine") routine else player).wakeLock.acquire(); "" }
                "wake.release" -> { (if (a == "routine") routine else player).wakeLock.release(); "" }
                "wake.state" -> effects.screen.state()

                "page.inView" -> BrowserPage.inView().toString()
                "page.told" -> page.joinToString(" ").also { page.clear() }

                "tick.start" -> { stopTicking?.invoke(); ticks = 0; stopTicking = every(a.toInt()) { ticks++ }; "" }
                "tick.stop" -> { stopTicking?.invoke(); stopTicking = null; "" }
                "tick.count" -> ticks.toString()

                // The core's own store on this browser's storage, clock and
                // device, under the prefix in `a`. What it writes can then be
                // laid beside what the classic app's js/store.js writes.
                "store.init" -> { Store(storage, clock, device, a).init(); "" }
                "store.log" -> {
                    val sets = b.substringBefore(' ').toDouble()
                    Store(storage, clock, device, a).logSets(Json.parse(b.substringAfter(' ')) as JsonObject, sets)
                    ""
                }
                "store.device" -> Json.stringify(Store(storage, clock, device, a).device())
                "store.today" -> Store(storage, clock, device, a).today()
                "store.failed" -> {
                    val store = Store(storage, clock, device, a)
                    store.set("probe", Json.parse(b))
                    store.failedWrites.value.joinToString(",")
                }

                else -> "!no such call: $what"
            }
        } catch (e: StorageException) {
            "!" + e.message
        }
    }
}
