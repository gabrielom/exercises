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
        }
    }

    private fun newLine(out: StringBuilder, indent: String?, depth: Int) {
        if (indent == null) return
        out.append('\n')
        repeat(depth) { out.append(indent) }
    }

    private const val HEX = "0123456789abcdef"

    /** A string in quotes, with the escapes JSON.stringify uses and no others. */
    internal fun quote(text: String, out: StringBuilder) {
        out.append('"')
        var i = 0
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

        fun fail(why: String): Nothing = throw JsonParseException("$why at position $at")

        fun skipSpace() {
            while (at < text.length) {
                val c = text[at]
                if (c == ' ' || c == '\n' || c == '\r' || c == '\t') at++ else break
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
            if (text[at] == '-') at++
            if (at >= text.length) fail("unfinished number")
            if (text[at] == '0') at++
            else if (text[at] in '1'..'9') digits()
            else fail("a number needs a digit")
            if (at < text.length && text[at] == '.') {
                at++
                if (at >= text.length || text[at] !in '0'..'9') fail("a fraction needs a digit")
                digits()
            }
            if (at < text.length && (text[at] == 'e' || text[at] == 'E')) {
                at++
                if (at < text.length && (text[at] == '+' || text[at] == '-')) at++
                if (at >= text.length || text[at] !in '0'..'9') fail("an exponent needs a digit")
                digits()
            }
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
                at++
            }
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
            at++
            skipSpace()
            if (at < text.length && text[at] == '}') { at++; return JsonObject.Builder().build() }
            val builder = JsonObject.Builder()
            while (true) {
                skipSpace()
                if (at >= text.length || text[at] != '"') fail("expected a property name")
                val key = string()
                skipSpace()
                if (at >= text.length || text[at] != ':') fail("expected a colon")
                at++
                skipSpace()
                builder.put(key, value(depth + 1))
                skipSpace()
                if (at >= text.length) fail("unfinished object")
                when (text[at++]) {
                    ',' -> continue
                    '}' -> return builder.build()
                    else -> { at--; fail("expected a comma or the end of the object") }
                }
            }
        }
    }
}
