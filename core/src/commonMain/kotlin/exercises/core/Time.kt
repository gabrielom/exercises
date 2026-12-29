package exercises.core

import exercises.core.json.Js
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.truncate

/** A day of the calendar. The 25th of December 2026 is (2026, 12, 25). */
data class CalendarDay(
    /** The year itself: 26 is a year of the first century. */
    val year: Int,
    /** 1 to 12. */
    val month: Int,
    /** 1 to 31. */
    val day: Int,
)

/**
 * Calendar arithmetic, without a date library. The core needs three things
 * from the calendar: the text of a moment in UTC for the export file, the
 * text of a day, and the day that such a text means. Which day it is here
 * and now comes from the [Clock] port.
 */
internal object Calendar {
    const val DAY_MS = 86_400_000L

    /** JavaScript's calendar ends this many days before and after 1 January 1970. */
    private const val MOST_DAYS = 100_000_000L

    class Date(val year: Long, val month: Int, val day: Int)

    /** The date of a day counted from 1 January 1970. Proleptic Gregorian, like JavaScript. */
    fun dateOfDay(daysSinceEpoch: Long): Date {
        // Counting from 1 March of year 0 puts the leap day at the end of a year.
        val z = daysSinceEpoch + 719_468
        val era = z.floorDiv(146_097)
        val dayOfEra = z - era * 146_097
        val yearOfEra = (dayOfEra - dayOfEra / 1_460 + dayOfEra / 36_524 - dayOfEra / 146_096) / 365
        val dayOfYear = dayOfEra - (365 * yearOfEra + yearOfEra / 4 - yearOfEra / 100)
        val marchMonth = (5 * dayOfYear + 2) / 153
        val day = (dayOfYear - (153 * marchMonth + 2) / 5 + 1).toInt()
        val month = (if (marchMonth < 10) marchMonth + 3 else marchMonth - 9).toInt()
        val year = yearOfEra + era * 400 + (if (month <= 2) 1 else 0)
        return Date(year, month, day)
    }

    /** The other way around: the days from 1 January 1970 to a date. A day past the end of its month counts on into the next. */
    fun dayOfDate(year: Long, month: Int, day: Long): Long {
        val y = if (month <= 2) year - 1 else year
        val era = y.floorDiv(400)
        val yearOfEra = y - era * 400
        val marchMonth = if (month > 2) month - 3 else month + 9
        val dayOfYear = (153L * marchMonth + 2) / 5
        return era * 146_097 + yearOfEra * 365 + yearOfEra / 4 - yearOfEra / 100 + dayOfYear - 719_468 + (day - 1)
    }

    /** The number of the week that a day is in, from Monday to Sunday: the next Monday begins the next number. */
    fun weekOf(daysSinceEpoch: Long): Long = (daysSinceEpoch + 3).floorDiv(7L)

    /** Where a day stands in its week, from Monday, 0, to Sunday, 6. */
    fun weekday(daysSinceEpoch: Long): Int = (daysSinceEpoch + 3).mod(7L).toInt()

    /**
     * `new Date(year, month, day)`, the way JavaScript reads three numbers
     * as a day: the month counts from 0, what is behind a point is dropped,
     * a year from 0 to 99 is one of the last century, and a month or a day
     * that does not exist counts on into the year or the month after. Null
     * where that is no day: a number that is none, or a day beyond the end
     * of JavaScript's calendar. (Its very last day counts as beyond it here.
     * Whether it is a day there depends on the time zone.)
     */
    fun day(year: Double, month: Double, day: Double): CalendarDay? {
        if (!year.isFinite() || !month.isFinite() || !day.isFinite()) return null
        // Nothing this large ends inside the calendar, and what is smaller is counted without a loss.
        if (abs(year) > 1e6 || abs(month) > 1e7 || abs(day) > 1e9) return null
        val whole = truncate(year)
        val y = if (whole in 0.0..99.0) 1900 + whole else whole
        val m = truncate(month)
        val days = dayOfDate((y + floor(m / 12)).toLong(), m.toLong().mod(12) + 1, truncate(day).toLong())
        if (abs(days) >= MOST_DAYS) return null
        return dateOfDay(days).let { CalendarDay(it.year.toInt(), it.month, it.day) }
    }

    /**
     * The day that a stored text means: "2026-12-25". The classic app takes
     * the text apart at its hyphens and has JavaScript read the parts as
     * numbers, so "2026-7-4" is a day as well, "2026-13-45" is the 14th of
     * February 2027, and a text without two hyphens is no day.
     */
    fun day(text: String): CalendarDay? = text.split('-').let { day(part(it, 0), part(it, 1) - 1, part(it, 2)) }

    /** The first day of the month that such a text means. It can be the beginning of one: "2026-12". */
    fun firstOfMonth(text: String): CalendarDay? = text.split('-').let { day(part(it, 0), part(it, 1) - 1, 1.0) }

    /** The months from the year 0 to the one that such a text means, which may be no number at all. */
    fun monthIndex(text: String): Double = text.split('-').let { part(it, 0) * 12 + (part(it, 1) - 1) }

    /** The first day of a month that is counted that way. */
    fun month(index: Double): CalendarDay? = day(floor(index / 12), index % 12, 1.0)

    private fun part(parts: List<String>, i: Int): Double = parts.getOrNull(i)?.let(Js::stringToNumber) ?: Double.NaN

    /** `new Date(ms).toISOString()`: 2026-12-17T21:42:16.765Z. */
    fun isoString(ms: Long): String {
        val date = dateOfDay(ms.floorDiv(DAY_MS))
        val inDay = ms.mod(DAY_MS)
        val year = when {
            date.year in 0..9999 -> date.year.toString().padStart(4, '0')
            date.year < 0 -> "-" + (-date.year).toString().padStart(6, '0')
            else -> "+" + date.year.toString().padStart(6, '0')
        }
        return year + "-" + two(date.month) + "-" + two(date.day) +
            "T" + two((inDay / 3_600_000).toInt()) + ":" + two((inDay / 60_000 % 60).toInt()) + ":" + two((inDay / 1_000 % 60).toInt()) +
            "." + (inDay % 1_000).toString().padStart(3, '0') + "Z"
    }

    /**
     * The day as the classic app writes it: 2026-12-17. The year is not
     * padded, because the classic app's localDate() does not pad it.
     */
    fun dayString(daysSinceEpoch: Long): String {
        val date = dateOfDay(daysSinceEpoch)
        return "${date.year}-${two(date.month)}-${two(date.day)}"
    }

    private fun two(n: Int): String = if (n < 10) "0$n" else n.toString()
}
