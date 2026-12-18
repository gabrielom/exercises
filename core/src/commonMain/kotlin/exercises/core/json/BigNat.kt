package exercises.core.json

/**
 * A non-negative whole number of any size, with only the operations that exact
 * conversion between doubles and decimal text needs. It changes in place.
 *
 * Limbs are 32 bits each, least significant first, and `size` counts the limbs
 * in use. Zero has size 0.
 */
internal class BigNat private constructor(private var limbs: IntArray, private var size: Int) {

    companion object {
        private const val MASK = 0xFFFFFFFFL

        fun of(value: Long): BigNat {
            require(value >= 0)
            val big = BigNat(IntArray(4), 0)
            var rest = value
            while (rest != 0L) {
                big.limbs[big.size++] = rest.toInt()
                rest = rest ushr 32
            }
            return big
        }

        /** 2 to the power of `exponent`. */
        fun powerOfTwo(exponent: Int): BigNat = of(1).shiftLeft(exponent)

        /** The whole number written by these decimal digits. */
        fun ofDigits(digits: CharSequence): BigNat {
            val big = of(0)
            var i = 0
            while (i < digits.length) {
                // Nine digits at a time: 10^9 still fits a limb.
                val end = minOf(i + 9, digits.length)
                var chunk = 0
                var scale = 1
                for (j in i until end) {
                    chunk = chunk * 10 + (digits[j] - '0')
                    scale *= 10
                }
                big.times(scale).plus(chunk)
                i = end
            }
            return big
        }
    }

    fun copy(): BigNat = BigNat(limbs.copyOf(), size)

    val isZero: Boolean get() = size == 0

    private fun room(n: Int) {
        if (limbs.size < n) limbs = limbs.copyOf(maxOf(n, limbs.size * 2))
    }

    /** Multiplies by a small factor, 0 to 2^31 - 1. */
    fun times(factor: Int): BigNat {
        require(factor >= 0)
        if (factor == 0) { size = 0; return this }
        var carry = 0L
        for (i in 0 until size) {
            val product = (limbs[i].toLong() and MASK) * factor + carry
            limbs[i] = product.toInt()
            carry = product ushr 32
        }
        if (carry != 0L) {
            room(size + 1)
            limbs[size++] = carry.toInt()
        }
        return this
    }

    /** Multiplies by 10 to the power of `exponent`. */
    fun timesPowerOfTen(exponent: Int): BigNat {
        require(exponent >= 0)
        var left = exponent
        while (left >= 9) { times(1_000_000_000); left -= 9 }
        var small = 1
        repeat(left) { small *= 10 }
        return times(small)
    }

    /** Adds a small number, 0 to 2^31 - 1. */
    fun plus(small: Int): BigNat {
        require(small >= 0)
        var carry = small.toLong()
        var i = 0
        while (carry != 0L) {
            if (i == size) { room(size + 1); limbs[size++] = 0 }
            val sum = (limbs[i].toLong() and MASK) + carry
            limbs[i] = sum.toInt()
            carry = sum ushr 32
            i++
        }
        return this
    }

    fun shiftLeft(bits: Int): BigNat {
        require(bits >= 0)
        if (size == 0 || bits == 0) return this
        val whole = bits / 32
        val part = bits % 32
        room(size + whole + 1)
        limbs[size + whole] = 0
        if (part == 0) {
            for (i in size - 1 downTo 0) limbs[i + whole] = limbs[i]
        } else {
            for (i in size - 1 downTo 0) {
                val limb = limbs[i].toLong() and MASK
                limbs[i + whole + 1] = limbs[i + whole + 1] or (limb ushr (32 - part)).toInt()
                limbs[i + whole] = (limb shl part).toInt()
            }
        }
        for (i in 0 until whole) limbs[i] = 0
        size += whole + 1
        trim()
        return this
    }

    fun plus(other: BigNat): BigNat {
        room(maxOf(size, other.size) + 1)
        while (size < other.size) limbs[size++] = 0
        var carry = 0L
        for (i in 0 until size) {
            val theirs = if (i < other.size) other.limbs[i].toLong() and MASK else 0L
            val sum = (limbs[i].toLong() and MASK) + theirs + carry
            limbs[i] = sum.toInt()
            carry = sum ushr 32
        }
        if (carry != 0L) limbs[size++] = carry.toInt()
        return this
    }

    /** Subtracts a number that is not larger than this one. */
    fun minus(other: BigNat): BigNat {
        var borrow = 0L
        for (i in 0 until size) {
            val theirs = if (i < other.size) other.limbs[i].toLong() and MASK else 0L
            var difference = (limbs[i].toLong() and MASK) - theirs - borrow
            borrow = if (difference < 0) { difference += 1L shl 32; 1L } else 0L
            limbs[i] = difference.toInt()
        }
        check(borrow == 0L) { "the result would be negative" }
        trim()
        return this
    }

    operator fun compareTo(other: BigNat): Int {
        if (size != other.size) return if (size < other.size) -1 else 1
        for (i in size - 1 downTo 0) {
            val mine = limbs[i].toLong() and MASK
            val theirs = other.limbs[i].toLong() and MASK
            if (mine != theirs) return if (mine < theirs) -1 else 1
        }
        return 0
    }

    private fun trim() {
        while (size > 0 && limbs[size - 1] == 0) size--
    }
}
