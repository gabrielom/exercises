@file:OptIn(ExperimentalWasmJsInterop::class)

package exercises.platform

import exercises.core.CalendarDay
import exercises.core.Clock
import exercises.core.DeviceIdentity
import exercises.core.DeviceNames
import kotlin.js.ExperimentalWasmJsInterop

/**
 * The device's clock and calendar. A day is the device's own local day, read
 * the way the classic app's `localDate` reads it, so that both apps file a
 * set under the same day whatever the time zone and its summer time.
 */
class BrowserClock : Clock {
    override fun nowMs(): Long = jsNow().toLong()

    override fun localDay(ms: Long): String = jsLocalDay(ms.toDouble())

    override fun localTime(ms: Long): String = jsLocalTime(ms.toDouble())

    override fun midnight(day: CalendarDay): Long = jsMidnight(day.year, day.month, day.day).toLong()
}

private fun jsNow(): Double = js("Date.now()")

private fun jsLocalDay(ms: Double): String = js(
    """(() => {
        const d = new Date(ms), two = n => String(n).padStart(2, '0');
        return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
    })()"""
)

/** The classic app's `clockOf`. */
private fun jsLocalTime(ms: Double): String = js(
    """(() => {
        const d = new Date(ms);
        return d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0');
    })()"""
)

/** `new Date(year, month - 1, day)`, but for the years below 100, which that takes for years of the last century. */
private fun jsMidnight(year: Int, month: Int, day: Int): Double = js(
    """(() => {
        const d = new Date(2000, 0, 1);
        d.setFullYear(year, month - 1, day);
        return d.getTime();
    })()"""
)

/**
 * What this device is to the others it syncs with. The id is made the way
 * the classic app makes it: the time in base 36, then six random characters.
 */
class BrowserDevice : DeviceIdentity {
    override fun newId(): String = jsNewId()

    override fun guessName(): String = DeviceNames.guess(jsUserAgent(), jsMaxTouchPoints())
}

private fun jsNewId(): String = js("Date.now().toString(36) + Math.random().toString(36).slice(2, 8)")

private fun jsUserAgent(): String = js("String(globalThis.navigator.userAgent || '')")

private fun jsMaxTouchPoints(): Int = js("(globalThis.navigator.maxTouchPoints | 0)")

// ————— the passing of time —————

/**
 * Calls [block] every [ms] milliseconds, until the function this returns is
 * called. The engines of the core take the time from the clock at each call,
 * so a browser that slows these calls down in the background makes nothing
 * drift: the next call finds out how late it is.
 */
fun every(ms: Int, block: () -> Unit): () -> Unit {
    val id = jsEvery(ms, block)
    return { jsStop(id) }
}

private fun jsEvery(ms: Int, block: () -> Unit): Int = js("setInterval(() => { block(); }, ms)")

private fun jsStop(id: Int): Unit = js("clearInterval(id)")
