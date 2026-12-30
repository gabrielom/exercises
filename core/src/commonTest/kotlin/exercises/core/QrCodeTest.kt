package exercises.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** The QR code, against what other programs make of the same texts. */
class QrCodeTest {
    private fun rows(code: QrCode): String = buildString {
        for (y in 0 until code.size) for (x in 0 until code.size) append(if (code.dark(x, y)) '1' else '0')
    }

    /** Bytes of every value, which is more than a text has. */
    private fun bytes(version: Int, count: Int) = ByteArray(count) { i -> (i * i * 7 + i * 13 + version * 31).toByte() }

    /**
     * Two texts for each of the 40 sizes, one that fills it and one that does
     * not, under each of the eight patterns in turn. The Python package
     * qrcode says what comes out (its version 8), and the program qrencode
     * said the same of 120 other texts.
     */
    @Test fun everySizeIsWhatAnotherProgramMakesOfIt() {
        val room = listOf(
            14, 26, 42, 62, 84, 106, 122, 152, 180, 213, 251, 287, 331, 362, 412, 450, 504, 560, 624, 666,
            711, 779, 857, 911, 997, 1059, 1125, 1190, 1264, 1370, 1452, 1538, 1628, 1722, 1809, 1911, 1989, 2099, 2213, QrCode.MOST_BYTES,
        )
        val all = StringBuilder()
        for (version in 1..40) {
            val full = room[version - 1]
            for (count in listOf(full, if (version == 1) full - 1 else (full + room[version - 2]) / 2 + 1)) {
                val code = assertNotNull(QrCode.of(bytes(version, count), (version + count) % 8))
                assertEquals(17 + 4 * version, code.size, "$count bytes")
                all.append(rows(code))
            }
        }
        assertEquals("4a10c625e5a8601d0f202270884a2e45462eb9d3d93e388e6afd097fabf6ddb4", Sha256.of(all.toString().encodeToByteArray()).toHexString())
    }

    /** Which of the eight patterns misleads a camera least is what two other programs choose as well (qrcode and segno, both 2). */
    @Test fun theBestPatternIsLaidOverIt() {
        for (text in listOf("exsync2:abc", "https://gabrielom.github.io/exercises/v2/#exsync2:AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_AbCdEfG.relay.example,relay.example.org,wss.example.net")) {
            val code = assertNotNull(QrCode.of(text))
            assertEquals(rows(assertNotNull(QrCode.of(text.encodeToByteArray(), 2))), rows(code), text)
        }
    }

    /** The standard's four rules, written down a second time and in another way. */
    private fun flaws(rows: List<String>): List<Int> {
        val lines = rows + rows.indices.map { x -> rows.map { it[x] }.joinToString("") }
        // Five of one shade in a row are three points, and each one more is a point.
        val runs = lines.sumOf { line -> Regex("0{5,}|1{5,}").findAll(line).sumOf { it.value.length - 2 } }
        var areas = 0
        for (y in 1 until rows.size) for (x in 1 until rows.size) if (setOf(rows[y][x], rows[y - 1][x], rows[y][x - 1], rows[y - 1][x - 1]).size == 1) areas += 3
        // What looks like one of the large marks has light beside it, and around the code it is light.
        val marks = lines.sumOf { line -> "0000${line}0000".let { wide -> wide.indices.count { wide.startsWith("00001011101", it) || wide.startsWith("10111010000", it) } } } * 40
        val dark = rows.sumOf { row -> row.count { it == '1' } } * 100
        val all = rows.size * rows.size
        var steps = 0
        while (dark < (45 - 5 * steps) * all || dark > (55 + 5 * steps) * all) steps++
        return listOf(runs, areas, marks, steps * 10)
    }

    @Test fun noOtherPatternHasFewerFlaws() {
        val chosen = HashSet<Int>()
        val decided = IntArray(4)
        for (n in 0 until 60) {
            val text = ByteArray(5 + n * 2) { i -> ((i + n) * (i + 7) * 37 + n * 11).toByte() }
            // Of large areas of one shade, as a text of one letter has, the rules say more than of a mixture.
            if (n % 4 == 0) text.fill(if (n % 8 == 0) 0 else -1)
            val codes = (0 until 8).map { p -> rows(assertNotNull(QrCode.of(text, p))) }
            val size = assertNotNull(QrCode.of(text, 0)).size
            val found = codes.map { flaws(it.chunked(size)) }
            val best = codes.indices.minBy { found[it].sum() }
            for (rule in decided.indices) if (codes.indices.minBy { found[it].sum() - found[it][rule] } != best) decided[rule]++
            assertEquals(codes[best], rows(assertNotNull(QrCode.of(text, null))), "text $n: pattern $best")
            chosen += best
        }
        assertEquals((0 until 8).toSet(), chosen, "each of the eight was the best once")
        assertTrue(decided.all { it > 0 }, "and each of the four rules has decided once: ${decided.toList()}")
    }

    @Test fun aTextThatIsTooLongHasNone() {
        assertNotNull(QrCode.of("a".repeat(QrCode.MOST_BYTES)))
        assertNull(QrCode.of("a".repeat(QrCode.MOST_BYTES + 1)))
        // It is the bytes that count, and this letter has two.
        assertNotNull(QrCode.of("é".repeat(QrCode.MOST_BYTES / 2)))
        assertNull(QrCode.of("é".repeat(QrCode.MOST_BYTES / 2 + 1)))
        assertTrue(assertNotNull(QrCode.of("")).size == 21)
    }
}
