package exercises.core

import exercises.core.json.Js

/**
 * English as a browser writes it. For an app that is handed no language, for
 * the tests, and for a device whose own words the app cannot write
 * ([orEnglish]).
 */
object English : Language {
    private val WEEKDAYS = listOf("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")
    private val MONTHS = listOf(
        "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December",
    )

    override fun weekdayAndDay(day: CalendarDay): String {
        val weekday = Calendar.weekday(Calendar.dayOfDate(day.year.toLong(), day.month, day.day.toLong()))
        return "${WEEKDAYS[weekday]}, ${month(day)} ${day.day}"
    }

    override fun month(day: CalendarDay): String = MONTHS[day.month - 1].take(3)

    override fun monthAndYear(day: CalendarDay): String = "${month(day)} ${day.year}"

    override fun wholeMonthAndYear(day: CalendarDay): String = "${MONTHS[day.month - 1]} ${day.year}"

    override fun number(n: Double): String {
        if (n.isNaN()) return "NaN"
        val sign = if (n < 0 || n == 0.0 && 1 / n < 0) "-" else ""
        val size = if (n < 0) -n else n
        if (size.isInfinite()) return "$sign∞"

        // The number's own shortest text, "1234.5678" or "1.5e+21", as its digits and where the point stands among them.
        val text = Js.str(size)
        val mantissa = text.substringBefore('e')
        val before = mantissa.substringBefore('.')
        val digits = before + mantissa.substringAfter('.', "")
        val point = before.length + (text.substringAfter('e', "0").removePrefix("+").toInt())

        // Rounded to three places behind the point, a five in the fourth away from nothing.
        val whole = digits.take(point.coerceAtLeast(0)).padEnd(point.coerceAtLeast(0), '0')
        val places = "0".repeat((-point).coerceAtLeast(0)) + digits.drop(point.coerceAtLeast(0))
        val kept = (whole + places.take(PLACES).padEnd(PLACES, '0')).toCharArray()
        if (places.length > PLACES && places[PLACES] >= '5') {
            var i = kept.size - 1
            while (i >= 0 && kept[i] == '9') kept[i--] = '0'
            if (i >= 0) kept[i]++ else return sign + grouped("1" + kept.concatToString().dropLast(PLACES))
        }
        val rounded = kept.concatToString()
        val behind = rounded.takeLast(PLACES).trimEnd('0')
        return sign + grouped(rounded.dropLast(PLACES).trimStart('0').ifEmpty { "0" }) + (if (behind.isEmpty()) "" else ".$behind")
    }

    private const val PLACES = 3

    /** "1234567" as "1,234,567". */
    private fun grouped(whole: String): String = whole.reversed().chunked(3).joinToString(",").reversed()
}

/**
 * This language where the app can write it, and English where it cannot. The
 * app draws its text with the one font it brings along, which holds the
 * letters of western Europe and no more: what a device writes in Greek or
 * in Japanese would come out as empty boxes.
 *
 * It is one language or the other for good. When the first word is asked
 * for, the words of a whole year are looked at, and not each word as it
 * comes, which could end in a page that is half in one language and half in
 * the other.
 *
 * Some languages set the thousands of a number apart by a space that is
 * narrower than others, French among them, and hardly any font has it. It
 * becomes the ordinary space that does not break a line.
 *
 * @param canWrite whether the app has a drawing for a character
 */
fun Language.orEnglish(canWrite: (Char) -> Boolean): Language = Readable(this, canWrite)

private class Readable(private val device: Language, private val canWrite: (Char) -> Boolean) : Language {
    private val chosen: Language by lazy { if (everyWord().all { word -> word.all(canWrite) }) device else English }

    /** The names of the months, alone and in each of the three ways they are written with something else, those of the weekdays, and digits. */
    private fun everyWord(): List<String> {
        val firsts = (1..12).map { CalendarDay(2026, it, 1) }
        val week = (1..7).map { CalendarDay(2026, 6, it) }
        val words = firsts.flatMap { listOf(device.month(it), device.monthAndYear(it), device.wholeMonthAndYear(it)) } +
            (firsts + week).map { device.weekdayAndDay(it) } + listOf(device.number(1234567.891), device.number(-0.5))
        return words.map(::plain)
    }

    private fun plain(text: String): String = text.replace('\u202F', '\u00A0').replace('\u2009', '\u00A0')

    override fun weekdayAndDay(day: CalendarDay): String = plain(chosen.weekdayAndDay(day))
    override fun month(day: CalendarDay): String = plain(chosen.month(day))
    override fun monthAndYear(day: CalendarDay): String = plain(chosen.monthAndYear(day))
    override fun wholeMonthAndYear(day: CalendarDay): String = plain(chosen.wholeMonthAndYear(day))
    override fun number(n: Double): String = plain(chosen.number(n))
}
