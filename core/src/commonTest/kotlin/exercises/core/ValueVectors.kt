package exercises.core

import exercises.core.json.Js
import exercises.core.json.JsNumber
import exercises.core.json.JsTypeError
import exercises.core.json.Json
import exercises.core.json.JsonArray
import exercises.core.json.JsonNumber
import exercises.core.json.JsonObject
import exercises.core.json.JsonParseException
import exercises.core.json.JsonValue

/**
 * Checks one test vector made by tools/diff/values.mjs. Every expected value
 * in a vector was computed by a JavaScript engine. Returns what went wrong,
 * or null.
 */
internal object ValueVectors {

    fun check(line: String): String? {
        val f = line.split('\t')
        return try {
            when (f[0]) {
                "N" -> numberToText(f)
                "P" -> same("JSON.parse", bits((Json.parse(text(f[1])) as JsonNumber).value), f[2])
                "T" -> same("Number()", bits(Js.stringToNumber(text(f[1]))), f[2])
                "F" -> same("parseFloat()", bits(Js.parseFloat(text(f[1]))), f[2])
                "J" -> json(f)
                "S" -> conversions(f)
                "C" -> pair(f)
                "O" -> same("sort", Json.stringify(JsonArray(Js.sortedByNumber((Json.parse(text(f[1])) as JsonArray).items) { Js.num(Js.prop(it, "t")) })), text(f[2]))
                "K" -> propertyOrder(f)
                "R" -> same("Math.round", bits(Js.round(double(f[1]))), f[2])
                "D" -> same("toISOString", Calendar.isoString(f[1].toDouble().toLong()), text(f[2]))
                "M" -> same("fmtTime", try { hexOf(Format.time(Json.parse(text(f[1])))) } catch (e: JsTypeError) { "!" }, f[2])
                // What the Routine screen writes: a sum of two stored values, what is left, and how long ago.
                "U" -> same("a + b", try { sumOf(Js.plus(value(f[1]), value(f[2]))) } catch (e: JsTypeError) { "!" }, f[3])
                "L" -> same("fmtLong", hexOf(Format.long(double(f[1]))), f[2])
                "E" -> same("fmtLeft", hexOf(Format.left(double(f[1]))), f[2])
                "G" -> same("agoShort", try { hexOf(Format.ago(f[1].toLong(), value(f[2]))) } catch (e: JsTypeError) { "!" }, f[3])
                // What the History screen writes: a number to one place, a number with its thousands apart, a stored day, a month.
                "X" -> same("+toFixed(1)", bits(Js.tenths(double(f[1]))), f[2])
                "Y" -> same("toLocaleString", hexOf(English.number(double(f[1]))), f[2])
                "Z" -> storedDay(f)
                "V" -> same("monthName", hexOf(monthName(double(f[1]))), f[2])
                // What a pasted setup code goes through.
                "W" -> same("trim", hexOf(Js.trim(text(f[1]))), f[2])
                "B" -> same("atob", Js.atob(text(f[1]))?.let(::hexOf) ?: "!", f[2])
                else -> "unknown kind of vector"
            }
        } catch (e: Exception) {
            "threw $e"
        }?.let { "$it\n  in: $line" }
    }

    private fun numberToText(f: List<String>): String? {
        val x = double(f[1])
        val expected = text(f[2])
        same("String(number)", JsNumber.toString(x), expected)?.let { return it }
        // The text reads back as the same number, except for the sign of zero.
        if (x.isFinite() && x != 0.0) same("reading it back", bits(JsNumber.parse(expected)), f[1])?.let { return it }
        return null
    }

    private fun json(f: List<String>): String? {
        val parsed = try { Json.parse(text(f[1])) } catch (e: JsonParseException) { null }
        if (f[2] == "!") return if (parsed == null) null else "accepted what JSON.parse refuses"
        if (parsed == null) return "refused what JSON.parse accepts"
        return same("JSON.stringify", Json.stringify(parsed), text(f[2]))
            ?: same("JSON.stringify with indent", Json.stringifyPretty(parsed), text(f[3]))
            ?: same("reading it back", Json.stringify(Json.parse(Json.stringify(parsed))), text(f[2]))
    }

    private fun conversions(f: List<String>): String? {
        val v = Json.parse(text(f[1]))
        val str = try { hexOf(Js.str(v)) } catch (e: JsTypeError) { "!" }
        val num = try { bits(Js.num(v)) } catch (e: JsTypeError) { "!" }
        return same("String()", str, f[2]) ?: same("Number()", num, f[3]) ?: same("truthiness", if (Js.truthy(v)) "1" else "0", f[4])
    }

    private fun pair(f: List<String>): String? {
        val a = Json.parse(text(f[1]))
        val b = Json.parse(text(f[2]))
        val equal = (if (Js.strictEquals(a, b)) "1" else "0") + (if (Js.sameValueZero(a, b)) "1" else "0")
        val order = try {
            flag(Js.lessThan(a, b)) + flag(Js.greaterThan(a, b)) + flag(Js.atLeast(b, a)) + flag(Js.atLeast(a, b))
        } catch (e: JsTypeError) { "!" }
        val sum = try { hexOf(Json.stringify(JsonArray(listOf(Js.plus(a, double(f[5])))))) } catch (e: Exception) { "!" }
        return same("=== and Set", equal, f[3]) ?: same("< > <= >=", order, f[4]) ?: (if (f[5] == "!") same("+", sum, "!") else same("+", sum, f[6]))
    }

    /** A value as the routine's vectors write it: "u" for none, "n" and the bits of a number that JSON cannot say, "j" and JSON. */
    private fun value(field: String): JsonValue? = when (field[0]) {
        'u' -> null
        'n' -> JsonNumber(double(field.substring(1)))
        else -> Json.parse(text(field.substring(1)))
    }

    /** Which day a stored text means, the months up to it, and how it is written in each of the ways the History screen writes one. */
    private fun storedDay(f: List<String>): String? {
        val text = text(f[1])
        val day = Calendar.day(text)
        val month = Calendar.monthIndex(text)
        fun written(write: (CalendarDay) -> String) = hexOf(if (day == null) "Invalid Date" else write(day))
        return same("the day", day?.let { "${it.year}/${it.month}/${it.day}" } ?: "!", f[2])
            ?: same("monthIdx", bits(month), f[3])
            ?: same("monthName", hexOf(monthName(month)), f[4])
            ?: same("the row of the day", written(English::weekdayAndDay), f[5])
            ?: same("the month and the year", written(English::monthAndYear), f[6])
            ?: same("the month in full", hexOf(Calendar.firstOfMonth(text.take(7))?.let(English::wholeMonthAndYear) ?: "Invalid Date"), f[7])
    }

    private fun monthName(index: Double): String = Calendar.month(index)?.let(English::month) ?: "Invalid Date"

    /** A sum as the vectors write it: "s" and the text, or "n" and the number's bits. */
    private fun sumOf(sum: JsonValue): String = when (sum) {
        is exercises.core.json.JsonString -> "s" + hexOf(sum.value)
        else -> "n" + bits((sum as JsonNumber).value)
    }

    private fun propertyOrder(f: List<String>): String? {
        val builder = JsonObject.Builder()
        if (f[1] != "-") {
            for ((k, step) in f[1].split(',').withIndex()) {
                val key = text(step.substring(1))
                if (step[0] == '+') builder.put(key, k) else builder.remove(key)
            }
        }
        // The steps are numbered in the generator by position, deletions included.
        val built = builder.build()
        return same("property order", Json.stringify(built), text(f[2]))
            ?: same("keys", Json.stringify(JsonArray(built.keys.map { exercises.core.json.JsonString(it) })), text(f[3]))
    }

    private fun flag(b: Boolean) = if (b) "1" else "0"

    private fun same(what: String, got: String, expected: String): String? =
        if (got == expected) null else "$what: got ${show(got)}, JavaScript gives ${show(expected)}"

    private fun show(s: String) = if (s.length > 300) s.take(300) + "…" else s

    private const val NAN = "7ff8000000000000"

    private fun bits(x: Double): String = if (x.isNaN()) NAN else x.toRawBits().toULong().toString(16).padStart(16, '0')

    private fun double(bits: String): Double = Double.fromBits(bits.toULong(16).toLong())

    fun text(hex: String): String {
        if (hex == "-") return ""
        val out = StringBuilder(hex.length / 4)
        var i = 0
        while (i < hex.length) { out.append(hex.substring(i, i + 4).toInt(16).toChar()); i += 4 }
        return out.toString()
    }

    private fun hexOf(text: String): String {
        if (text.isEmpty()) return "-"
        val out = StringBuilder(text.length * 4)
        for (c in text) out.append(c.code.toString(16).padStart(4, '0'))
        return out.toString()
    }

    @Suppress("unused")
    private fun unused(v: JsonValue) = v
}
