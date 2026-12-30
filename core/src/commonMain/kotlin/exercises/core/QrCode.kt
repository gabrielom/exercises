package exercises.core

/**
 * A text as a QR code (ISO/IEC 18004), for the camera of another device: a
 * square of [size] by [size] little squares, each of them dark or light. A
 * screen draws it with a light border around it that is four of them wide,
 * and dark on light whatever theme the app wears, because not every camera
 * reads the reverse.
 *
 * The text goes in as its bytes, with as much repetition as a scratched
 * screen needs (level M, which outlives 15% of it), in the smallest of the 40
 * sizes that holds it.
 *
 * It is worked out in the way of Project Nayuki's QR Code generator library,
 * which has formulas where the standard has tables. Its licence is in
 * THIRD-PARTY.txt.
 */
class QrCode private constructor(val size: Int, private val dark: BooleanArray) {
    /** Whether the little square in column [x] of row [y] is dark. The first of both is 0. */
    fun dark(x: Int, y: Int): Boolean = dark[y * size + x]

    companion object {
        /** The most bytes that the largest of them holds. */
        const val MOST_BYTES = 2331

        /** The code for a text, or null for one that is too long for any. */
        fun of(text: String): QrCode? = of(text.encodeToByteArray(), null)

        /** The same with one of the eight patterns that are laid over the text, where the standard leaves it to whoever writes the code. */
        internal fun of(bytes: ByteArray, pattern: Int?): QrCode? {
            val version = (1..40).firstOrNull { bytes.size <= room(it) } ?: return null
            val page = Page(version)
            page.write(withRepair(words(bytes, version), version))
            val best = pattern ?: (0 until 8).minBy { p ->
                page.lay(p)
                page.name(p)
                page.flaws().also { page.lay(p) }
            }
            page.lay(best)
            page.name(best)
            return QrCode(page.size, page.dark)
        }

        // The standard's table for level M, by the version, which is 1 for the smallest: how many of the words of a block are for repair, and how many blocks there are.
        private const val REPAIR = "00 10 16 26 18 24 16 18 22 22 26 30 22 22 24 24 28 28 26 26 26 26 28 28 28 28 28 28 28 28 28 28 28 28 28 28 28 28 28 28 28"
        private const val BLOCKS = "00 01 01 01 02 02 04 04 04 05 05 05 08 09 09 10 10 11 13 14 16 17 17 18 20 21 23 25 26 28 29 31 33 35 37 38 40 43 45 47 49"

        private fun repair(version: Int): Int = REPAIR.substring(3 * version, 3 * version + 2).toInt()
        private fun blocks(version: Int): Int = BLOCKS.substring(3 * version, 3 * version + 2).toInt()

        /** How many words of eight bits the page has room for. */
        private fun words(version: Int): Int {
            var squares = (16 * version + 128) * version + 64
            if (version >= 2) {
                val marks = version / 7 + 2
                squares -= (25 * marks - 10) * marks - 55
                if (version >= 7) squares -= 36
            }
            return squares / 8
        }

        /** How many of them are for the text. */
        private fun wordsForText(version: Int): Int = words(version) - repair(version) * blocks(version)

        private fun lengthBits(version: Int): Int = if (version <= 9) 8 else 16

        /** How many bytes of text that is, once it is said that these are bytes and how many they are. */
        private fun room(version: Int): Int = (wordsForText(version) * 8 - 4 - lengthBits(version)) / 8

        private fun words(bytes: ByteArray, version: Int): ByteArray {
            val bits = ArrayList<Boolean>()
            fun put(value: Int, count: Int) { for (i in count - 1 downTo 0) bits += value ushr i and 1 != 0 }
            put(4, 4)
            put(bytes.size, lengthBits(version))
            for (b in bytes) put(b.toInt() and 0xff, 8)
            // Four zeros end the text. With the first four bits they make up a word, and there is always room for them.
            put(0, 4)
            val all = wordsForText(version) * 8
            var filler = 0xec
            while (bits.size < all) {
                put(filler, 8)
                filler = filler xor 0xec xor 0x11
            }
            return ByteArray(all / 8) { at -> (0 until 8).fold(0) { word, i -> word shl 1 or (if (bits[at * 8 + i]) 1 else 0) }.toByte() }
        }

        /** The text's words in blocks, each with the words that repair it, and one of each block in turn. */
        private fun withRepair(text: ByteArray, version: Int): ByteArray {
            val count = blocks(version)
            val extra = repair(version)
            val all = words(version)
            // The first blocks are a word shorter where it does not come out even.
            val short = count - all % count
            val divisor = divisor(extra)
            var at = 0
            val blocks = List(count) { i ->
                val length = all / count - extra + (if (i < short) 0 else 1)
                text.copyOfRange(at, at + length).also { at += length }
            }
            val repairs = blocks.map { rest(it, divisor) }
            val out = ArrayList<Byte>(all)
            for (i in 0 until all / count - extra + 1) for (block in blocks) if (i < block.size) out += block[i]
            for (i in 0 until extra) for (r in repairs) out += r[i]
            return out.toByteArray()
        }

        // Words are counted with here as the standard does: they are added without a carry, and multiplied in the field of 256 whose rule is 0x11d.
        private fun times(a: Int, b: Int): Int {
            var product = 0
            for (i in 7 downTo 0) {
                product = product shl 1 xor (product ushr 7) * 0x11d
                product = product xor (b ushr i and 1) * a
            }
            return product
        }

        private fun divisor(degree: Int): IntArray {
            val out = IntArray(degree)
            out[degree - 1] = 1
            var root = 1
            repeat(degree) {
                for (i in 0 until degree) {
                    out[i] = times(out[i], root)
                    if (i + 1 < degree) out[i] = out[i] xor out[i + 1]
                }
                root = times(root, 2)
            }
            return out
        }

        private fun rest(text: ByteArray, divisor: IntArray): ByteArray {
            val out = IntArray(divisor.size)
            for (b in text) {
                val factor = (b.toInt() and 0xff) xor out[0]
                out.copyInto(out, 0, 1)
                out[out.size - 1] = 0
                for (i in out.indices) out[i] = out[i] xor times(divisor[i], factor)
            }
            return ByteArray(out.size) { out[it].toByte() }
        }
    }

    /** The code while it is made. */
    private class Page(private val version: Int) {
        val size = version * 4 + 17
        val dark = BooleanArray(size * size)

        /** Squares that say how to read the others. No text goes there, and no pattern is laid over them. */
        private val fixed = BooleanArray(size * size)

        init {
            // The two dotted lines, by which a camera counts.
            for (i in 0 until size) {
                fix(6, i, i % 2 == 0)
                fix(i, 6, i % 2 == 0)
            }
            // The three large marks in the corners, by which it finds the code.
            for ((cx, cy) in listOf(3 to 3, size - 4 to 3, 3 to size - 4)) {
                for (dy in -4..4) for (dx in -4..4) {
                    val far = maxOf(if (dx < 0) -dx else dx, if (dy < 0) -dy else dy)
                    if (cx + dx in 0 until size && cy + dy in 0 until size) fix(cx + dx, cy + dy, far != 2 && far != 4)
                }
            }
            // The small ones in between, by which it sees where the picture is bent.
            val marks = marks()
            for ((i, x) in marks.withIndex()) for ((j, y) in marks.withIndex()) {
                val inACorner = i == 0 && j == 0 || i == 0 && j == marks.size - 1 || i == marks.size - 1 && j == 0
                if (!inACorner) for (dy in -2..2) for (dx in -2..2) fix(x + dx, y + dy, maxOf(if (dx < 0) -dx else dx, if (dy < 0) -dy else dy) != 1)
            }
            name(0)
            version()
        }

        private fun fix(x: Int, y: Int, on: Boolean) {
            dark[y * size + x] = on
            fixed[y * size + x] = true
        }

        private fun marks(): List<Int> {
            if (version == 1) return emptyList()
            val count = version / 7 + 2
            val step = if (version == 32) 26 else (version * 4 + count * 2 + 1) / (count * 2 - 2) * 2
            return listOf(6) + List(count - 1) { size - 7 - (count - 2 - it) * step }
        }

        /** Which level of repair this is and which pattern lies over it, twice. */
        fun name(pattern: Int) {
            var rest = pattern
            repeat(10) { rest = rest shl 1 xor (rest ushr 9) * 0x537 }
            val bits = (pattern shl 10 or rest) xor 0x5412
            fun bit(i: Int) = bits ushr i and 1 != 0
            for (i in 0..5) fix(8, i, bit(i))
            fix(8, 7, bit(6))
            fix(8, 8, bit(7))
            fix(7, 8, bit(8))
            for (i in 9 until 15) fix(14 - i, 8, bit(i))
            for (i in 0 until 8) fix(size - 1 - i, 8, bit(i))
            for (i in 8 until 15) fix(8, size - 15 + i, bit(i))
            fix(8, size - 8, true)
        }

        /** How large it is, twice, for the larger ones. */
        private fun version() {
            if (version < 7) return
            var rest = version
            repeat(12) { rest = rest shl 1 xor (rest ushr 11) * 0x1f25 }
            val bits = version shl 12 or rest
            for (i in 0 until 18) {
                val on = bits ushr i and 1 != 0
                val a = size - 11 + i % 3
                fix(a, i / 3, on)
                fix(i / 3, a, on)
            }
        }

        /** The words, two squares wide, up and down in turn, from the right to the left. */
        fun write(words: ByteArray) {
            var i = 0
            var right = size - 1
            while (right >= 1) {
                if (right == 6) right = 5
                for (step in 0 until size) for (j in 0..1) {
                    val x = right - j
                    val y = if (right + 1 and 2 == 0) size - 1 - step else step
                    if (!fixed[y * size + x] && i < words.size * 8) {
                        dark[y * size + x] = words[i ushr 3].toInt() ushr (7 - (i and 7)) and 1 != 0
                        i++
                    }
                }
                right -= 2
            }
        }

        /** Lays a pattern over the text, or takes it off again. */
        fun lay(pattern: Int) {
            for (y in 0 until size) for (x in 0 until size) {
                val turn = when (pattern) {
                    0 -> (x + y) % 2 == 0
                    1 -> y % 2 == 0
                    2 -> x % 3 == 0
                    3 -> (x + y) % 3 == 0
                    4 -> (x / 3 + y / 2) % 2 == 0
                    5 -> x * y % 2 + x * y % 3 == 0
                    6 -> (x * y % 2 + x * y % 3) % 2 == 0
                    else -> ((x + y) % 2 + x * y % 3) % 2 == 0
                }
                if (turn && !fixed[y * size + x]) dark[y * size + x] = !dark[y * size + x]
            }
        }

        /** How much of it could mislead a camera, by the standard's four rules: long runs, plain areas, what looks like one of the large marks, and more of one shade than of the other. */
        fun flaws(): Int {
            var flaws = 0
            for (turned in listOf(false, true)) for (a in 0 until size) {
                fun at(b: Int): Boolean? = if (b !in 0 until size) null else if (turned) dark[b * size + a] else dark[a * size + b]
                var run = 0
                for (b in 0 until size) {
                    run = if (b > 0 && at(b) == at(b - 1)) run + 1 else 1
                    if (run == 5) flaws += 3 else if (run > 5) flaws++
                    // Dark, light, three dark, light, dark, with four light ones on one side. Beyond the edge all is light.
                    if (MARK.indices.all { at(b + it) == MARK[it] }) {
                        if ((1..4).all { at(b - it) != true }) flaws += 40
                        if ((7..10).all { at(b + it) != true }) flaws += 40
                    }
                }
            }
            for (y in 0 until size - 1) for (x in 0 until size - 1) {
                val one = dark[y * size + x]
                if (one == dark[y * size + x + 1] && one == dark[(y + 1) * size + x] && one == dark[(y + 1) * size + x + 1]) flaws += 3
            }
            val share = dark.count { it } * 20
            val all = size * size
            val off = share - all * 10
            flaws += (((if (off < 0) -off else off) + all - 1) / all - 1).coerceAtLeast(0) * 10
            return flaws
        }

        private companion object {
            val MARK = listOf(true, false, true, true, true, false, true)
        }
    }
}
