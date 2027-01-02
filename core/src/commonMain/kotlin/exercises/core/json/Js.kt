package exercises.core.json

import kotlin.math.floor

/**
 * JavaScript rejects this where it stands: reading a property of `null`, or
 * turning an object into text when its own `toString` is not a function. The
 * classic app stops there with a TypeError and writes nothing further.
 */
class JsTypeError(message: String) : Exception(message)

/**
 * The few rules of JavaScript that the classic app's data code leans on, for
 * JSON values. A Kotlin `null` is JavaScript's `undefined` throughout.
 *
 * The classic app is the specification for stored data, and its code says
 * `a.t - b.t`, `e.side || ''` and `p._ts >= q._ts` about values that came out
 * of JSON.parse. Whatever those expressions do to an odd value, the rewrite
 * does the same, and the differential tests hold it to that.
 */
object Js {

    /** `v.key`: undefined for anything that is not an object, a TypeError for null. */
    fun prop(v: JsonValue?, key: String): JsonValue? = when (v) {
        is JsonObject -> v[key]
        null -> throw JsTypeError("cannot read '$key' of undefined")
        JsonNull -> throw JsTypeError("cannot read '$key' of null")
        else -> null
    }

    /** What `if (v)` sees. */
    fun truthy(v: JsonValue?): Boolean = when (v) {
        null, JsonNull -> false
        is JsonBool -> v.value
        is JsonNumber -> !(v.value == 0.0 || v.value.isNaN())
        is JsonString -> v.value.isNotEmpty()
        is JsonArray, is JsonObject -> true
    }

    /** `a || b`. */
    fun or(a: JsonValue?, b: JsonValue): JsonValue = if (truthy(a)) a!! else b

    /** `String(v)`, also what a template literal writes. */
    fun str(v: JsonValue?): String = when (v) {
        null -> "undefined"
        JsonNull -> "null"
        is JsonBool -> if (v.value) "true" else "false"
        is JsonNumber -> JsNumber.toString(v.value)
        is JsonString -> v.value
        is JsonArray -> v.items.joinToString(",") { if (it === JsonNull) "" else str(it) }
        is JsonObject -> {
            // A value from JSON is never a function, so an own toString cannot be called.
            if ("toString" in v) throw JsTypeError("cannot convert object to primitive value")
            "[object Object]"
        }
    }

    /** `String(n)` for a number. */
    fun str(n: Double): String = JsNumber.toString(n)

    /** `Number(v)`. */
    fun num(v: JsonValue?): Double = when (v) {
        null -> Double.NaN
        JsonNull -> 0.0
        is JsonBool -> if (v.value) 1.0 else 0.0
        is JsonNumber -> v.value
        is JsonString -> stringToNumber(v.value)
        is JsonArray, is JsonObject -> stringToNumber(str(v))
    }

    /** `a === b`. Two lists or two objects are equal only when they are the same one. */
    fun strictEquals(a: JsonValue?, b: JsonValue?): Boolean = when {
        a == null || b == null -> a == null && b == null
        a is JsonNumber && b is JsonNumber -> a.value == b.value
        a is JsonString && b is JsonString -> a.value == b.value
        a is JsonBool && b is JsonBool -> a.value == b.value
        else -> a === b
    }

    fun strictEquals(a: JsonValue?, b: String): Boolean = a is JsonString && a.value == b

    fun strictEquals(a: JsonValue?, b: Double): Boolean = a is JsonNumber && a.value == b

    /** The comparison inside Set and Map: like `===`, except that NaN equals NaN. */
    fun sameValueZero(a: JsonValue?, b: JsonValue?): Boolean =
        if (a is JsonNumber && b is JsonNumber && a.value.isNaN() && b.value.isNaN()) true else strictEquals(a, b)

    /**
     * `a < b`, `a > b` and the like. Returns a negative number, zero or a
     * positive number, or null where JavaScript finds no order (one side is
     * not a number), in which case every one of those comparisons is false.
     */
    fun compare(a: JsonValue?, b: JsonValue?): Int? {
        val x = primitive(a)
        val y = primitive(b)
        if (x is JsonString && y is JsonString) return x.value.compareTo(y.value).coerceIn(-1, 1)
        val m = num(x)
        val n = num(y)
        return when {
            m.isNaN() || n.isNaN() -> null
            m < n -> -1
            m > n -> 1
            else -> 0
        }
    }

    fun greaterThan(a: JsonValue?, b: JsonValue?): Boolean = (compare(a, b) ?: 0) > 0
    fun lessThan(a: JsonValue?, b: JsonValue?): Boolean = (compare(a, b) ?: 0) < 0
    fun atLeast(a: JsonValue?, b: JsonValue?): Boolean = (compare(a, b) ?: -1) >= 0

    /** `a + b`: text if either side is text, a sum otherwise. */
    fun plus(a: JsonValue?, b: Double): JsonValue {
        val x = primitive(a)
        return if (x is JsonString) JsonString(x.value + str(b)) else JsonNumber(num(x) + b)
    }

    /** The same for two values, of which either may be text: `0 + "5"` is "05", and `"05" + 21` is "0521". */
    fun plus(a: JsonValue?, b: JsonValue?): JsonValue {
        val x = primitive(a)
        val y = primitive(b)
        return if (x is JsonString || y is JsonString) JsonString(str(x) + str(y)) else JsonNumber(num(x) + num(y))
    }

    /** Lists and objects become text first, as they do before `<` or `+`. */
    private fun primitive(v: JsonValue?): JsonValue? = if (v is JsonArray || v is JsonObject) JsonString(str(v)) else v

    // ————— lists and objects —————

    /** `[...v]`: the items of a list, or the characters of a text. Anything else cannot be walked. */
    fun iterate(v: JsonValue?): List<JsonValue> = when (v) {
        is JsonArray -> v.items
        is JsonString -> characters(v.value).map(::JsonString)
        else -> throw JsTypeError("${describe(v)} is not iterable")
    }

    /** `Object.entries(v)`. */
    fun entries(v: JsonValue?): List<Pair<String, JsonValue>> = when (v) {
        is JsonObject -> v.entries.map { it.key to it.value }
        is JsonArray -> v.items.mapIndexed { i, item -> i.toString() to item }
        is JsonString -> v.value.mapIndexed { i, c -> i.toString() to JsonString(c.toString()) }
        null, JsonNull -> throw JsTypeError("cannot convert ${describe(v)} to object")
        else -> emptyList()
    }

    /** `Object.values(v)`. */
    fun values(v: JsonValue?): List<JsonValue> = entries(v).map { it.second }

    /** `{ ...v }` into an object being built. Spreading null or a number adds nothing. */
    fun spread(into: JsonObject.Builder, v: JsonValue?) {
        if (v == null || v === JsonNull) return
        for ((key, value) in entries(v)) into.put(key, value)
    }

    /** `v.length`, or null where there is none. */
    fun length(v: JsonValue?): Int? = when (v) {
        is JsonArray -> v.items.size
        is JsonString -> v.value.length
        null -> throw JsTypeError("cannot read 'length' of undefined")
        JsonNull -> throw JsTypeError("cannot read 'length' of null")
        else -> null
    }

    /**
     * A key under which two values meet exactly when a JavaScript Set or Map
     * treats them as the same: texts by content, numbers by value, and a list
     * or an object only with itself.
     */
    fun identity(v: JsonValue?): Any? = when (v) {
        is JsonString -> v.value
        is JsonNumber -> if (v.value == 0.0) 0.0 else v.value
        else -> v
    }

    private fun characters(text: String): List<String> {
        val out = ArrayList<String>(text.length)
        var i = 0
        while (i < text.length) {
            val pair = text[i].isHighSurrogate() && i + 1 < text.length && text[i + 1].isLowSurrogate()
            out.add(text.substring(i, if (pair) i + 2 else i + 1))
            i += if (pair) 2 else 1
        }
        return out
    }

    private fun describe(v: JsonValue?): String = when (v) {
        null -> "undefined"
        JsonNull -> "null"
        is JsonObject -> "an object"
        else -> Json.stringify(v)
    }

    /**
     * Sorts the way `list.sort(compare)` does for a comparison that returns a
     * number: negative puts the first argument first. Equal items keep their
     * order. Where the comparison is not a number, JavaScript leaves the
     * order to the engine; here such a pair counts as equal.
     */
    fun <T> sorted(list: List<T>, compare: (T, T) -> Double): List<T> {
        if (list.size < 2) return list
        var from = ArrayList(list)
        var into = ArrayList(list)
        var width = 1
        while (width < list.size) {
            var start = 0
            while (start < list.size) {
                val middle = minOf(start + width, list.size)
                val end = minOf(start + 2 * width, list.size)
                var left = start
                var right = middle
                for (slot in start until end) {
                    // The right side goes first only when it is strictly smaller.
                    val takeRight = right < end && (left >= middle || compare(from[right], from[left]) < 0)
                    into[slot] = if (takeRight) from[right++] else from[left++]
                }
                start = end
            }
            val swap = from; from = into; into = swap
            width *= 2
        }
        return from
    }

    /** `list.sort((a, b) => key(a) - key(b))`. */
    fun <T> sortedByNumber(list: List<T>, key: (T) -> Double): List<T> {
        if (list.size < 2) return list
        val keyed = list.map { it to key(it) }
        return sorted(keyed) { a, b -> a.second - b.second }.map { it.first }
    }

    // ————— text —————

    /** `text.trim()`. */
    fun trim(text: String): String = text.trim { isSpace(it) }

    /**
     * `atob(text)`: what a text in Base64 says, one character for each byte,
     * or null where JavaScript stops at it. Blanks and line ends count for
     * nothing, and the "=" at the end can be missing.
     */
    fun atob(text: String): String? {
        var digits = text.filterNot { it == ' ' || it == '\t' || it == '\n' || it == '\u000C' || it == '\r' }
        if (digits.length % 4 == 0) digits = if (digits.endsWith("==")) digits.dropLast(2) else digits.removeSuffix("=")
        if (digits.length % 4 == 1) return null
        val out = StringBuilder()
        var held = 0
        var bits = 0
        for (c in digits) {
            val six = when (c) {
                in 'A'..'Z' -> c - 'A'
                in 'a'..'z' -> c - 'a' + 26
                in '0'..'9' -> c - '0' + 52
                '+' -> 62
                '/' -> 63
                else -> return null
            }
            held = (held shl 6 or six) and 0xffff
            bits += 6
            if (bits >= 8) {
                bits -= 8
                out.append((held shr bits and 0xff).toChar())
            }
        }
        return out.toString()
    }

    // ————— text to number —————

    /** `Number(text)`: the whole text has to be one number. Empty text is 0. */
    fun stringToNumber(text: String): Double {
        val s = text.trim { isSpace(it) }
        if (s.isEmpty()) return 0.0
        if (s.length > 2 && s[0] == '0') {
            val radix = when (s[1]) { 'x', 'X' -> 16; 'o', 'O' -> 8; 'b', 'B' -> 2; else -> 0 }
            if (radix != 0) return radixNumber(s, 2, radix)
        }
        val end = decimalEnd(s, 0)
        return if (end == s.length) parseDecimal(s, end) else Double.NaN
    }

    /** `parseFloat(text)`: the longest number the text starts with. */
    fun parseFloat(text: String): Double {
        val s = text.trimStart { isSpace(it) }
        val end = decimalEnd(s, 0)
        return if (end == 0) Double.NaN else parseDecimal(s, end)
    }

    private fun parseDecimal(s: String, end: Int): Double {
        val sign = if (s[0] == '-') -1.0 else 1.0
        val start = if (s[0] == '-' || s[0] == '+') 1 else 0
        if (s.startsWith("Infinity", start)) return sign * Double.POSITIVE_INFINITY
        return JsNumber.parse(s.subSequence(0, end))
    }

    /**
     * Where the decimal number that starts at `from` ends, or `from` if none
     * starts there. JavaScript's own form: an optional sign, then Infinity, or
     * digits with an optional fraction ("1.", ".5" and "1.5" all count), then
     * an optional exponent.
     */
    private fun decimalEnd(s: String, from: Int): Int {
        var i = from
        if (i < s.length && (s[i] == '+' || s[i] == '-')) i++
        if (s.startsWith("Infinity", i)) return i + 8
        val wholeStart = i
        while (i < s.length && s[i] in '0'..'9') i++
        var digits = i - wholeStart
        if (i < s.length && s[i] == '.') {
            val fractionStart = i + 1
            var j = fractionStart
            while (j < s.length && s[j] in '0'..'9') j++
            if (digits > 0 || j > fractionStart) { digits += j - fractionStart; i = j }
        }
        if (digits == 0) return from
        if (i < s.length && (s[i] == 'e' || s[i] == 'E')) {
            var j = i + 1
            if (j < s.length && (s[j] == '+' || s[j] == '-')) j++
            val exponentStart = j
            while (j < s.length && s[j] in '0'..'9') j++
            if (j > exponentStart) i = j
        }
        return i
    }

    /** A whole number in base 2, 8 or 16, rounded to the nearest double. */
    private fun radixNumber(s: String, from: Int, radix: Int): Double {
        val bitsPerDigit = when (radix) { 16 -> 4; 8 -> 3; else -> 1 }
        var mantissa = 0L   // the leading 53 bits
        var dropped = 0     // how many bits follow them
        var half = false    // the first dropped bit
        var sticky = false  // any later dropped bit
        for (i in from until s.length) {
            val digit = when (val c = s[i]) {
                in '0'..'9' -> c - '0'
                in 'a'..'f' -> c - 'a' + 10
                in 'A'..'F' -> c - 'A' + 10
                else -> return Double.NaN
            }
            if (digit >= radix) return Double.NaN
            for (bit in bitsPerDigit - 1 downTo 0) {
                val one = (digit shr bit) and 1 == 1
                if (mantissa < (1L shl 52)) {
                    mantissa = mantissa * 2 + (if (one) 1 else 0)
                } else {
                    if (dropped == 0) half = one else if (one) sticky = true
                    dropped++
                }
            }
        }
        if (half && (sticky || mantissa and 1L == 1L)) mantissa++
        var value = mantissa.toDouble()
        repeat(dropped) { value *= 2.0 }
        return value
    }

    /** JavaScript's white space and line ends, which Number() and parseFloat() skip. */
    private fun isSpace(c: Char): Boolean = when (c) {
        '\t', '\n', '\u000B', '\u000C', '\r', ' ', '\u00A0', '\u1680', '\u2028', '\u2029', '\u202F', '\u205F', '\u3000', '\uFEFF' -> true
        else -> c in '\u2000'..'\u200A'
    }

    // ————— arithmetic —————

    /** `Math.round`. */
    fun round(value: Double): Double = JsNumber.round(value)

    /** `+value.toFixed(1)`: rounded to one place behind the point, and a number again. */
    fun tenths(value: Double): Double = JsNumber.tenths(value)

    /** `Math.max(a, b)` and `Math.min(a, b)`: not a number if either side is not. */
    fun max(a: Double, b: Double): Double = if (a.isNaN() || b.isNaN()) Double.NaN else maxOf(a, b)
    fun min(a: Double, b: Double): Double = if (a.isNaN() || b.isNaN()) Double.NaN else minOf(a, b)

    /** True for a whole number, which is what a count or a list position has to be. */
    fun isWhole(value: Double): Boolean = value.isFinite() && floor(value) == value
}
