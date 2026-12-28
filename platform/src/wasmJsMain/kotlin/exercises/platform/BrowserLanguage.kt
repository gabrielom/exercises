@file:OptIn(ExperimentalWasmJsInterop::class)

package exercises.platform

import exercises.core.CalendarDay
import exercises.core.English
import exercises.core.Language
import kotlin.js.ExperimentalWasmJsInterop
import kotlin.js.JsAny

/**
 * The language that the browser writes days and numbers in when it is asked
 * for none by name, which is how the classic app asks (`toLocaleDateString`
 * and `toLocaleString`): the one the device or the browser is set to.
 *
 * A day is written as the day it is, wherever the device is: it is made and
 * read in UTC. So a device that is carried into another time zone while the
 * page is open goes on writing the right one.
 *
 * What writes them is made once, at the first word asked for. Making it
 * costs a browser far more than writing with it, and a screen writes many.
 * A browser that refuses to make it leaves the app with English.
 */
object BrowserLanguage : Language {
    private val writers: JsAny by lazy { jsWriters() }

    override fun weekdayAndDay(day: CalendarDay): String = write("weekdayAndDay", day) ?: English.weekdayAndDay(day)

    override fun month(day: CalendarDay): String = write("month", day) ?: English.month(day)

    override fun monthAndYear(day: CalendarDay): String = write("monthAndYear", day) ?: English.monthAndYear(day)

    override fun wholeMonthAndYear(day: CalendarDay): String = write("wholeMonthAndYear", day) ?: English.wholeMonthAndYear(day)

    override fun date(day: CalendarDay): String = write("date", day) ?: English.date(day)

    override fun number(n: Double): String = jsNumber(writers, n) ?: English.number(n)

    /** What the browser said when it refused, or null: it writes. */
    fun refusal(): String? = jsRefusal(writers)

    private fun write(how: String, day: CalendarDay): String? = jsWriteDay(writers, how, day.year, day.month, day.day)
}

private fun jsWriters(): JsAny = js(
    """(() => {
        const day = how => new Intl.DateTimeFormat(undefined, { ...how, timeZone: 'UTC' });
        try {
            return {
                weekdayAndDay: day({ weekday: 'short', month: 'short', day: 'numeric' }),
                month: day({ month: 'short' }),
                monthAndYear: day({ month: 'short', year: 'numeric' }),
                wholeMonthAndYear: day({ month: 'long', year: 'numeric' }),
                date: day({ year: 'numeric', month: 'numeric', day: 'numeric' }),
                number: new Intl.NumberFormat(),
                refusal: null,
            };
        } catch (e) {
            return { refusal: String(e) };
        }
    })()"""
)

private fun jsWriteDay(writers: JsAny, how: String, year: Int, month: Int, day: Int): String? = js(
    """(() => {
        if (writers.refusal !== null) return null;
        const d = new Date(0);
        d.setUTCFullYear(year, month - 1, day);
        return writers[how].format(d);
    })()"""
)

private fun jsNumber(writers: JsAny, n: Double): String? = js("writers.refusal === null ? writers.number.format(n) : null")

private fun jsRefusal(writers: JsAny): String? = js("writers.refusal")
