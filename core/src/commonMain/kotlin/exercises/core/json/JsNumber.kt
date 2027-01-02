package exercises.core.json

import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.log10
import kotlin.math.nextDown
import kotlin.math.nextUp

/**
 * Numbers to text and back, exactly as JavaScript does it.
 *
 * The classic app writes numbers with JSON.stringify and reads them with
 * JSON.parse. Both are defined exactly: the text of a number is the shortest
 * one that reads back as the same double, and reading rounds to the nearest
 * double. Kotlin's own conversions print "40.0" and "1.0E21", and differ
 * between the JVM and WebAssembly, so the core carries its own, in whole-number
 * arithmetic, with nothing left to the platform.
 */
internal object JsNumber {

    private const val TWO_53 = 9007199254740992.0
    private const val HIDDEN_BIT = 1L shl 52
    private const val FRACTION_MASK = HIDDEN_BIT - 1

    // ————— number to text —————

    /** JavaScript's String(value). */
    fun toString(value: Double): String {
        if (value.isNaN()) return "NaN"
        if (value == 0.0) return "0"
        if (value < 0) return "-" + toString(-value)
        if (value.isInfinite()) return "Infinity"
        // A whole number below 2^53 is written with all of its digits.
        if (value < TWO_53 && value == floor(value)) return value.toLong().toString()
        shortDecimal(value)?.let { return it }

        val digits = StringBuilder()
        val n = shortestDigits(value, digits) // value = 0.DIGITS × 10^n
        val k = digits.length
        val text = StringBuilder()
        when {
            n in k..21 -> {
                text.append(digits)
                repeat(n - k) { text.append('0') }
            }
            n in 1..21 -> text.append(digits, 0, n).append('.').append(digits, n, k)
            n in -5..0 -> {
                text.append("0.")
                repeat(-n) { text.append('0') }
                text.append(digits)
            }
            else -> {
                text.append(digits[0])
                if (k > 1) text.append('.').append(digits, 1, k)
                val exponent = n - 1
                text.append('e').append(if (exponent < 0) '-' else '+').append(abs(exponent))
            }
        }
        return text.toString()
    }

    /**
     * A number like 42.5 or 0.125, without the long arithmetic below: a value
     * of at least one thousandth that is a whole number of at most 15 digits
     * divided by a power of ten up to a million. Null for every other value.
     *
     * Why this is the shortest text: both the whole number and the power of
     * ten are exact doubles, so their quotient is the double nearest to the
     * decimal, and the check below says that this double is `value`. So the
     * decimal reads back as `value`. Two different decimals of up to 15
     * digits never read back as the same double, so no other decimal that
     * short does, and none shorter.
     */
    private fun shortDecimal(value: Double): String? {
        if (value < 1e-3) return null
        for (places in 1..6) {
            val scaled = value * POWERS_OF_TEN[places]
            if (scaled >= 1e15) return null
            if (scaled != floor(scaled)) continue
            if (scaled / POWERS_OF_TEN[places] != value) return null
            // The product can be whole here and not one step earlier, because
            // each is rounded: 4.35 gives 43.5, then 434.99999999999994, then
            // 4350. The zeros at the end are not part of the number.
            var whole = scaled.toLong()
            var after = places
            while (whole % 10 == 0L) { whole /= 10; after-- }
            val digits = whole.toString()
            val text = StringBuilder(digits.length + after + 2)
            if (digits.length > after) {
                text.appendRange(digits, 0, digits.length - after).append('.').appendRange(digits, digits.length - after, digits.length)
            } else {
                text.append("0.")
                repeat(after - digits.length) { text.append('0') }
                text.append(digits)
            }
            return text.toString()
        }
        return null
    }

    /**
     * The shortest run of digits that reads back as `value`, and among those
     * the nearest to it. Appends the digits to `out` and returns n, where
     * value = 0.DIGITS × 10^n.
     *
     * This is the free-format algorithm of Steele and White as refined by
     * Burger and Dybvig, in exact arithmetic. `r / s` is what is left of the
     * value, and `above / s` and `below / s` are half the distance to the next
     * double on each side.
     */
    private fun shortestDigits(value: Double, out: StringBuilder): Int {
        val bits = value.toRawBits()
        val biased = ((bits ushr 52) and 0x7FF).toInt()
        val fraction = bits and FRACTION_MASK
        val f = if (biased == 0) fraction else fraction or HIDDEN_BIT
        val e = if (biased == 0) -1074 else biased - 1075
        // A double with an even last bit also owns the two ends of its range.
        val even = (f and 1L) == 0L
        // Just above a power of two, the double below is only half as far away.
        val lopsided = fraction == 0L && biased > 1

        val r: BigNat
        val s: BigNat
        val above: BigNat
        val below: BigNat
        if (e >= 0) {
            if (!lopsided) {
                r = BigNat.of(f).shiftLeft(e + 1); s = BigNat.of(2)
                above = BigNat.powerOfTwo(e); below = BigNat.powerOfTwo(e)
            } else {
                r = BigNat.of(f).shiftLeft(e + 2); s = BigNat.of(4)
                above = BigNat.powerOfTwo(e + 1); below = BigNat.powerOfTwo(e)
            }
        } else {
            if (!lopsided) {
                r = BigNat.of(f).shiftLeft(1); s = BigNat.powerOfTwo(1 - e)
                above = BigNat.of(1); below = BigNat.of(1)
            } else {
                r = BigNat.of(f).shiftLeft(2); s = BigNat.powerOfTwo(2 - e)
                above = BigNat.of(2); below = BigNat.of(1)
            }
        }

        fun reachesTop(): Boolean {
            val c = r.copy().plus(above).compareTo(s)
            return if (even) c >= 0 else c > 0
        }

        // An estimate of n from the logarithm, then made exact in both directions.
        var n = ceil(log10(value) - 1e-10).toInt()
        if (n >= 0) s.timesPowerOfTen(n) else { r.timesPowerOfTen(-n); above.timesPowerOfTen(-n); below.timesPowerOfTen(-n) }
        while (reachesTop()) { s.times(10); n++ }
        while (true) {
            r.times(10); above.times(10); below.times(10)
            if (reachesTop()) break
            n--
        }

        while (true) {
            var digit = 0
            while (r >= s) { r.minus(s); digit++ }
            val low = if (even) r <= below else r < below
            val high = reachesTop()
            if (!low && !high) {
                out.append('0' + digit)
                r.times(10); above.times(10); below.times(10)
                continue
            }
            val roundUp = when {
                low && !high -> false
                high && !low -> true
                else -> {
                    // Both ends are in reach: take the nearer, and the even digit on a tie.
                    val c = r.copy().shiftLeft(1).compareTo(s)
                    if (c != 0) c > 0 else digit % 2 == 1
                }
            }
            out.append('0' + (if (roundUp) digit + 1 else digit))
            return n
        }
    }

    // ————— text to number —————

    private val POWERS_OF_TEN = doubleArrayOf(
        1e0, 1e1, 1e2, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9, 1e10, 1e11,
        1e12, 1e13, 1e14, 1e15, 1e16, 1e17, 1e18, 1e19, 1e20, 1e21, 1e22,
    )

    /** 10 to the power `n`, for n from 0 to 22: the powers of ten that are exact doubles. */
    fun powerOfTen(n: Int): Double = POWERS_OF_TEN[n]

    /**
     * The double nearest to a decimal number, ties to even: what JSON.parse
     * and Number() return. The text is digits with an optional sign, fraction
     * and exponent, and must already be known to have that form.
     */
    fun parse(text: CharSequence): Double {
        var i = 0
        var negative = false
        if (i < text.length && (text[i] == '-' || text[i] == '+')) { negative = text[i] == '-'; i++ }

        // The significant digits, and the power of ten that scales them.
        val digits = StringBuilder()
        var exponent = 0
        while (i < text.length && text[i] in '0'..'9') {
            if (digits.isNotEmpty() || text[i] != '0') digits.append(text[i])
            i++
        }
        if (i < text.length && text[i] == '.') {
            i++
            while (i < text.length && text[i] in '0'..'9') {
                if (digits.isNotEmpty() || text[i] != '0') digits.append(text[i])
                exponent--
                i++
            }
        }
        if (i < text.length && (text[i] == 'e' || text[i] == 'E')) {
            i++
            var minus = false
            if (i < text.length && (text[i] == '-' || text[i] == '+')) { minus = text[i] == '-'; i++ }
            var written = 0
            while (i < text.length && text[i] in '0'..'9') {
                // Far past any double already; stop before the count overflows.
                if (written < 100_000) written = written * 10 + (text[i] - '0')
                i++
            }
            exponent += if (minus) -written else written
        }
        var end = digits.length
        while (end > 0 && digits[end - 1] == '0') { end--; exponent++ }
        digits.setLength(end)

        val magnitude = magnitude(digits, exponent)
        return if (negative) -magnitude else magnitude
    }

    private fun magnitude(digits: StringBuilder, exponent: Int): Double {
        if (digits.isEmpty()) return 0.0

        // Up to 15 digits and a power of ten up to 22 are both exact doubles,
        // and one multiplication or division of exact doubles rounds correctly.
        if (digits.length <= 15 && exponent in -22..22) {
            val mantissa = digits.toString().toLong().toDouble()
            return if (exponent >= 0) mantissa * POWERS_OF_TEN[exponent] else mantissa / POWERS_OF_TEN[-exponent]
        }

        // The value lies in [10^(point-1), 10^point).
        val point = digits.length + exponent
        if (point > 310) return Double.POSITIVE_INFINITY
        if (point < -325) return 0.0

        // Past 800 digits nothing can change the rounding except the fact that
        // the rest is not zero. One trailing 1 stands for all of it.
        var exact = exponent
        if (digits.length > 800) {
            exact += digits.length - 801
            digits.setLength(800)
            digits.append('1')
        }
        val value = BigNat.ofDigits(digits)

        // A first guess from the leading digits, in ordinary arithmetic. It can
        // be a few steps off, and is then walked to the right double exactly.
        val lead = minOf(digits.length, 17)
        var guess = digits.substring(0, lead).toLong().toDouble()
        var scale = exact + (digits.length - lead)
        while (scale > 0) { val step = minOf(scale, 22); guess *= POWERS_OF_TEN[step]; scale -= step }
        while (scale < 0) { val step = minOf(-scale, 22); guess /= POWERS_OF_TEN[step]; scale += step }
        if (guess.isInfinite()) guess = Double.MAX_VALUE

        repeat(64) {
            val bits = guess.toRawBits()
            val biased = ((bits ushr 52) and 0x7FF).toInt()
            val fraction = bits and FRACTION_MASK
            val f = if (biased == 0) fraction else fraction or HIDDEN_BIT
            val e = if (biased == 0) -1074 else biased - 1075
            val odd = (f and 1L) == 1L

            // Against the point halfway to the next double up: (2f + 1) × 2^(e-1).
            val up = compare(value, exact, 2 * f + 1, e - 1)
            if (up > 0 || (up == 0 && odd)) {
                if (guess == Double.MAX_VALUE) return Double.POSITIVE_INFINITY
                guess = guess.nextUp()
                return@repeat
            }
            if (f != 0L) {
                // And halfway to the next one down, which is nearer just above a power of two.
                val lopsided = fraction == 0L && biased > 1
                val down = if (lopsided) compare(value, exact, 4 * f - 1, e - 2) else compare(value, exact, 2 * f - 1, e - 1)
                if (down < 0 || (down == 0 && odd)) {
                    guess = guess.nextDown()
                    return@repeat
                }
            }
            return guess
        }
        error("no nearest double found")
    }

    /** Compares value × 10^exponent with factor × 2^power, exactly. */
    private fun compare(value: BigNat, exponent: Int, factor: Long, power: Int): Int {
        val left = value.copy()
        val right = BigNat.of(factor)
        if (exponent >= 0) left.timesPowerOfTen(exponent) else right.timesPowerOfTen(-exponent)
        if (power >= 0) right.shiftLeft(power) else left.shiftLeft(-power)
        return left.compareTo(right)
    }

    // ————— rounding —————

    /** Math.round: to the nearest whole number, halves towards plus infinity. */
    fun round(value: Double): Double {
        if (value.isNaN() || value.isInfinite()) return value
        if (value < 0 && value >= -0.5) return -0.0
        val below = floor(value)
        return if (value - below >= 0.5) below + 1.0 else below
    }

    /**
     * `+value.toFixed(1)`: the number with one place behind the point that
     * is nearest to `value`, and of two that are as near the one further
     * from zero. "As near" is meant of the double itself and not of its
     * short text: 0.15 is a little less than its text says, and gives 0.1.
     */
    fun tenths(value: Double): Double {
        if (value.isNaN() || value.isInfinite()) return value
        // The text of zero has no sign, whichever zero it is.
        if (value == 0.0) return 0.0
        if (value < 0) return -tenths(-value)
        // From 2^49 on the doubles lie further apart than twice the way to a tenth, so the text reads back as the same double.
        if (value >= 562949953421312.0) return value
        // Ten times the value, without a loss: 8 and 2 times it are exact, and `rest` is what rounding took from their sum.
        val eight = value * 8
        val two = value * 2
        val ten = eight + two
        val rest = two - (ten - eight)
        val below = floor(ten)
        val behind = ten - below
        val up = behind > 0.5 || behind == 0.5 && rest >= 0 || behind == 0.0 && rest >= 0.5
        return (if (up) below + 1 else below) / 10
    }
}
