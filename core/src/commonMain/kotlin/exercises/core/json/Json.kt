package exercises.core.json

/** The text was not JSON. The classic app's JSON.parse throws a SyntaxError here. */
class JsonParseException(message: String) : Exception(message)

/** JSON.parse and JSON.stringify, with JavaScript's exact output. */
object Json {

    // ————— stringify —————

    /** JSON.stringify(value). */
    fun stringify(value: JsonValue): String = StringBuilder().also { write(value, it, null, 0) }.toString()

    /** JSON.stringify(value, null, 2): the form of the export file. */
    fun stringifyPretty(value: JsonValue): String = StringBuilder().also { write(value, it, "  ", 0) }.toString()

    /**
     * True if reading the text of this value back gives a different value.
     * That happens for the two numbers JSON cannot carry: an infinite one is
     * written as null, and minus zero as 0.
     */
    internal fun losesOnTheWay(value: JsonValue): Boolean = when (value) {
        is JsonNumber -> !value.value.isFinite() || (value.value == 0.0 && 1.0 / value.value < 0)
        is JsonArray -> value.items.any(::losesOnTheWay)
        is JsonObject -> value.values.any(::losesOnTheWay)
        else -> false
    }

    private fun write(value: JsonValue, out: StringBuilder, indent: String?, depth: Int) {
        when (value) {
            JsonNull -> out.append("null")
            is JsonBool -> out.append(if (value.value) "true" else "false")
            is JsonNumber -> out.append(if (value.value.isFinite()) JsNumber.toString(value.value) else "null")
            is JsonString -> quote(value.value, out)
            is JsonArray -> {
                if (value.items.isEmpty()) { out.append("[]"); return }
                out.append('[')
                var first = true
                for (item in value.items) {
                    if (!first) out.append(',')
                    first = false
                    newLine(out, indent, depth + 1)
                    write(item, out, indent, depth + 1)
                }
                newLine(out, indent, depth)
                out.append(']')
            }
            is JsonObject -> {
                if (value.size == 0) { out.append("{}"); return }
                if (indent != null) return writeObject(value, out, indent, depth)
                // A small object remembers its text. Values never change, and
                // the app writes the same sets again and again: after every
                // change the whole log is written out, one new set among
                // thousands that were written before.
                value.compactText?.let { out.append(it); return }
                if (value.size > REMEMBERED_PROPERTIES_MAX) return writeObject(value, out, null, depth)
                // Written on its own first. Cutting the text out of `out`
                // afterwards would copy all of `out` on some platforms.
                val own = StringBuilder(128)
                writeObject(value, own, null, depth)
                val text = own.toString()
                if (text.length <= REMEMBERED_TEXT_MAX) value.compactText = text
                out.append(text)
            }
        }
    }

    private fun writeObject(value: JsonObject, out: StringBuilder, indent: String?, depth: Int) {
        out.append('{')
        var first = true
        for ((key, item) in value.entries) {
            if (!first) out.append(',')
            first = false
            newLine(out, indent, depth + 1)
            quote(key, out)
            out.append(':')
            if (indent != null) out.append(' ')
            write(item, out, indent, depth + 1)
        }
        newLine(out, indent, depth)
        out.append('}')
    }

    // A set in the log has up to eight properties and about a hundred
    // characters. An object beyond these limits is put together again each
    // time, from the remembered texts of its parts.
    private const val REMEMBERED_PROPERTIES_MAX = 16
    private const val REMEMBERED_TEXT_MAX = 1024

    private fun newLine(out: StringBuilder, indent: String?, depth: Int) {
        if (indent == null) return
        out.append('\n')
        repeat(depth) { out.append(indent) }
    }

    private const val HEX = "0123456789abcdef"

    /** A string in quotes, with the escapes JSON.stringify uses and no others. */
    internal fun quote(text: String, out: StringBuilder) {
        out.append('"')
        // Most strings need no escape and go out in one piece.
        var i = 0
        while (i < text.length) {
            val c = text[i]
            if (c == '"' || c == '\\' || c < ' ' || c.isSurrogate()) break
            i++
        }
        if (i == text.length) {
            out.append(text).append('"')
            return
        }
        out.appendRange(text, 0, i)
        while (i < text.length) {
            val c = text[i]
            when {
                c == '"' -> out.append("\\\"")
                c == '\\' -> out.append("\\\\")
                c == '\b' -> out.append("\\b")
                c == '\u000C' -> out.append("\\f")
                c == '\n' -> out.append("\\n")
                c == '\r' -> out.append("\\r")
                c == '\t' -> out.append("\\t")
                c < ' ' -> unicode(c, out)
                // Half of a surrogate pair on its own is written as an escape.
                c.isHighSurrogate() -> {
                    if (i + 1 < text.length && text[i + 1].isLowSurrogate()) {
                        out.append(c).append(text[i + 1])
                        i++
                    } else unicode(c, out)
                }
                c.isLowSurrogate() -> unicode(c, out)
                else -> out.append(c)
            }
            i++
        }
        out.append('"')
    }

    private fun unicode(c: Char, out: StringBuilder) {
        val code = c.code
        out.append("\\u")
            .append(HEX[(code shr 12) and 15]).append(HEX[(code shr 8) and 15])
            .append(HEX[(code shr 4) and 15]).append(HEX[code and 15])
    }

    // ————— parse —————

    /**
     * JSON.parse(text). Throws [JsonParseException] for anything JavaScript
     * rejects. Nesting deeper than [MAX_DEPTH] is refused as well, where
     * JavaScript would go on until its stack ran out.
     */
    fun parse(text: String): JsonValue {
        val parser = Parser(text)
        parser.skipSpace()
        val value = parser.value(0)
        parser.skipSpace()
        if (parser.at < text.length) parser.fail("unexpected text after the value")
        return value
    }

    const val MAX_DEPTH = 256

    private class Parser(val text: String) {
        var at = 0

        /**
         * True while everything read since the innermost open object began is
         * written exactly as JSON.stringify would write it. An object that
         * ends with this still true remembers its piece of the text, and is
         * not formatted again when it is written back. Text the app stored is
         * always written that way, so in practice this is every set in the log.
         *
         * The test is on the safe side: it also turns false for a few things
         * that JSON.stringify does write, such as an escaped quote.
         */
        private var asWritten = true

        fun fail(why: String): Nothing = throw JsonParseException("$why at position $at")

        fun skipSpace() {
            while (at < text.length) {
                val c = text[at]
                if (c == ' ' || c == '\n' || c == '\r' || c == '\t') { at++; asWritten = false } else break
            }
        }

        fun value(depth: Int): JsonValue {
            if (at >= text.length) fail("unexpected end")
            return when (val c = text[at]) {
                '{' -> obj(depth)
                '[' -> array(depth)
                '"' -> JsonString(string())
                't' -> word("true", JsonBool.TRUE)
                'f' -> word("false", JsonBool.FALSE)
                'n' -> word("null", JsonNull)
                else -> if (c == '-' || c in '0'..'9') number() else fail("unexpected character")
            }
        }

        private fun word(word: String, value: JsonValue): JsonValue {
            if (!text.startsWith(word, at)) fail("unexpected word")
            at += word.length
            return value
        }

        private fun number(): JsonValue {
            val start = at
            val negative = text[at] == '-'
            if (negative) at++
            if (at >= text.length) fail("unfinished number")
            val whole = at
            if (text[at] == '0') at++
            else if (text[at] in '1'..'9') digits()
            else fail("a number needs a digit")
            var fraction = 0
            if (at < text.length && text[at] == '.') {
                at++
                if (at >= text.length || text[at] !in '0'..'9') fail("a fraction needs a digit")
                val from = at
                digits()
                fraction = at - from
            }
            if (at < text.length && (text[at] == 'e' || text[at] == 'E')) {
                at++
                if (at < text.length && (text[at] == '+' || text[at] == '-')) at++
                if (at >= text.length || text[at] !in '0'..'9') fail("an exponent needs a digit")
                digits()
                asWritten = false
                return JsonNumber(JsNumber.parse(text.subSequence(start, at)))
            }
            // Nearly every number in the app's data is a few plain digits: a
            // time in milliseconds, a count, a weight to the half kilogram.
            // Up to 15 digits are an exact double, and so is the power of ten
            // under them, so one division gives the nearest double.
            val count = at - whole - (if (fraction > 0) 1 else 0)
            if (count <= 15) {
                var mantissa = 0L
                for (i in whole until at) {
                    val c = text[i]
                    if (c != '.') mantissa = mantissa * 10 + (c - '0')
                }
                // JavaScript writes such a number back with the same digits,
                // unless it is minus zero, ends in a zero after the point, or
                // is small enough to be written with an exponent.
                if (mantissa == 0L) {
                    if (negative || fraction > 0) asWritten = false
                } else if (fraction > 0 && (text[at - 1] == '0' || (fraction > 4 && mantissa < JsNumber.powerOfTen(fraction - 4)))) {
                    asWritten = false
                }
                val magnitude = if (fraction == 0) mantissa.toDouble() else mantissa.toDouble() / JsNumber.powerOfTen(fraction)
                return JsonNumber(if (negative) -magnitude else magnitude)
            }
            asWritten = false
            return JsonNumber(JsNumber.parse(text.subSequence(start, at)))
        }

        private fun digits() {
            while (at < text.length && text[at] in '0'..'9') at++
        }

        private fun string(): String {
            at++ // the opening quote
            val start = at
            // Most strings have no escape and are a plain slice of the text.
            while (at < text.length) {
                val c = text[at]
                if (c == '"') return text.substring(start, at++)
                if (c == '\\') break
                if (c < ' ') fail("a control character inside a string")
                // Half a surrogate pair is written back as an escape. Telling halves from pairs is not worth it here.
                if (c.isSurrogate()) asWritten = false
                at++
            }
            // An escape. JSON.stringify writes some escapes and not others, and nothing here depends on which.
            asWritten = false
            val out = StringBuilder(text.substring(start, at))
            while (at < text.length) {
                val c = text[at++]
                when {
                    c == '"' -> return out.toString()
                    c == '\\' -> {
                        if (at >= text.length) fail("unfinished escape")
                        when (text[at++]) {
                            '"' -> out.append('"')
                            '\\' -> out.append('\\')
                            '/' -> out.append('/')
                            'b' -> out.append('\b')
                            'f' -> out.append('\u000C')
                            'n' -> out.append('\n')
                            'r' -> out.append('\r')
                            't' -> out.append('\t')
                            'u' -> {
                                if (at + 4 > text.length) fail("unfinished escape")
                                var code = 0
                                repeat(4) {
                                    val digit = hex(text[at++])
                                    if (digit < 0) { at--; fail("a bad escape") }
                                    code = code * 16 + digit
                                }
                                out.append(code.toChar())
                            }
                            else -> { at--; fail("a bad escape") }
                        }
                    }
                    c < ' ' -> { at--; fail("a control character inside a string") }
                    else -> out.append(c)
                }
            }
            fail("unfinished string")
        }

        private fun hex(c: Char): Int = when (c) {
            in '0'..'9' -> c - '0'
            in 'a'..'f' -> c - 'a' + 10
            in 'A'..'F' -> c - 'A' + 10
            else -> -1
        }

        private fun array(depth: Int): JsonValue {
            if (depth >= MAX_DEPTH) fail("nested too deep")
            at++
            skipSpace()
            if (at < text.length && text[at] == ']') { at++; return JsonArray(emptyList()) }
            val items = ArrayList<JsonValue>()
            while (true) {
                skipSpace()
                items.add(value(depth + 1))
                skipSpace()
                if (at >= text.length) fail("unfinished list")
                when (text[at++]) {
                    ',' -> continue
                    ']' -> return JsonArray(items)
                    else -> { at--; fail("expected a comma or the end of the list") }
                }
            }
        }

        private fun obj(depth: Int): JsonValue {
            if (depth >= MAX_DEPTH) fail("nested too deep")
            val start = at
            val outer = asWritten
            asWritten = true
            at++
            skipSpace()
            if (at < text.length && text[at] == '}') {
                at++
                asWritten = outer && asWritten
                return JsonObject.Builder().build()
            }
            val builder = JsonObject.Builder()
            var count = 0
            while (true) {
                skipSpace()
                if (at >= text.length || text[at] != '"') fail("expected a property name")
                val key = string()
                skipSpace()
                if (at >= text.length || text[at] != ':') fail("expected a colon")
                at++
                skipSpace()
                // A name that comes twice is written back once, and names that are whole numbers are written back in order.
                if (asWritten && (key in builder || JsonObject.isArrayIndex(key))) asWritten = false
                builder.put(key, value(depth + 1))
                count++
                skipSpace()
                if (at >= text.length) fail("unfinished object")
                when (text[at++]) {
                    ',' -> continue
                    '}' -> {
                        val built = builder.build()
                        if (asWritten && count <= REMEMBERED_PROPERTIES_MAX && at - start <= REMEMBERED_TEXT_MAX) built.compactText = text.substring(start, at)
                        asWritten = outer && asWritten
                        return built
                    }
                    else -> { at--; fail("expected a comma or the end of the object") }
                }
            }
        }
    }
}
