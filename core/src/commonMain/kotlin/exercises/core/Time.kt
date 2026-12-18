package exercises.core

/**
 * Calendar arithmetic, without a date library. The core needs two things from
 * the calendar: the text of a moment in UTC for the export file, and the text
 * of a day. Which day it is here and now comes from the [Clock] port.
 */
internal object Calendar {
    const val DAY_MS = 86_400_000L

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
