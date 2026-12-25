package exercises.core

import kotlin.math.ceil

/**
 * The first reading of the clock at which a countdown is over that ends at
 * [endAt]. Both engines end one when no time is left of it,
 * `(endAt - now) / 1000 <= 0`, and the clock reads whole milliseconds: so
 * that is the first whole millisecond at or after the end, and a tick one
 * millisecond before it leaves the countdown running.
 *
 * Null where that moment never comes. An end that is no number, which a
 * stored value can make of it, counts down to nothing for good, as it does
 * in the classic app.
 */
internal fun firstMomentOver(endAt: Double): Long? =
    if (endAt.isNaN() || endAt >= Long.MAX_VALUE.toDouble()) null else ceil(endAt).toLong()
