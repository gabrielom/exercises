package exercises.app

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.drawscope.inset
import androidx.compose.ui.graphics.drawscope.rotate
import exercises.core.Arc
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.sin

// The ring around the routine's clock, which runs down with the hold.
//
// The classic app draws it as a line along a circle, with round ends, and a
// browser draws that line afresh as it grows shorter (js/routine.js, `pArc`).
// A part of a ring is a kind of drawing that this app does without (Kept.kt),
// and a picture for each of its lengths would be hundreds of pictures. So the
// lit part is put together from what the app draws anyway:
//
// - Half a ring is drawn once and kept as a picture. Turned about the middle
//   until it ends where the lit part ends, and shown only on its own side of
//   the upright line through the middle, it is the lit part of that side. The
//   other side is lit whole or not at all, with the same picture.
// - The two round ends of the line are round fields.
//
// Nothing is made anew while the ring runs down: a hold turns a picture.

/** The classic app's drawing: a field of 180 by 180, a circle of this radius in its middle, and a line this wide along it. */
private const val FIELD = 180f
private const val RADIUS = 78f
private const val LINE = 10f

/** Which of the ring's pictures: the whole of it or the half from its top to its foot, in which colour. */
private data class RingPicture(val half: Boolean, val color: Color)

/** The ring, or its right half, for a picture that is kept. */
private fun DrawScope.ring(half: Boolean, color: Color) {
    val unit = size.minDimension / FIELD
    val reach = RADIUS * unit
    drawArc(
        color, startAngle = -90f, sweepAngle = if (half) 180f else 360f, useCenter = false,
        topLeft = Offset(center.x - reach, center.y - reach), size = Size(2 * reach, 2 * reach), style = Stroke(LINE * unit),
    )
}

/**
 * Draws the ring to fill the square this is called in.
 *
 * @param arc the part that is lit, in shares of the circle from its top and
 *   clockwise. It begins or ends at the top, as every part does that the
 *   core speaks of ([exercises.core.Drawn.arc]).
 * @param lit the colour of that part
 * @param rest the colour of the whole ring under it
 */
internal fun DrawScope.drawRing(arc: Arc, lit: Color, rest: Color) {
    // An even number of pixels, so that the middle lies between two of them and each side has its own.
    val side = floor(size.minDimension / 2) * 2
    if (side <= 0f) return
    val left = floor((size.width - side) / 2)
    val top = floor((size.height - side) / 2)
    inset(left, top, size.width - side - left, size.height - side - top) {
        drawKept(RingPicture(half = false, rest)) { ring(half = false, rest) }
        if (arc.to <= arc.from) return@inset
        val middle = side / 2
        for (at in 0..1) {
            // The right side is the first half of the circle, and the left side the second.
            val begins = at * 0.5
            val from = maxOf(arc.from, begins)
            val to = minOf(arc.to, begins + 0.5)
            if (to <= from) continue
            // The half ring is turned to begin where the lit part begins on this side, or else to end where it ends.
            val turn = if (from > begins) from else to - 0.5
            clipRect(left = if (at == 0) middle else 0f, right = if (at == 0) side else middle) {
                rotate((turn * 360).toFloat(), Offset(middle, middle)) {
                    drawKept(RingPicture(half = true, lit)) { ring(half = true, lit) }
                }
            }
        }
        // A ring that is lit all round has no ends.
        if (arc.to - arc.from < 1) {
            drawEnd(arc.from, lit)
            drawEnd(arc.to, lit)
        }
    }
}

/** The round end of the line, at a share of the circle. */
private fun DrawScope.drawEnd(share: Double, color: Color) {
    val unit = size.minDimension / FIELD
    val angle = share * 2 * PI
    val line = LINE * unit
    val x = center.x + RADIUS * unit * sin(angle).toFloat()
    val y = center.y - RADIUS * unit * cos(angle).toFloat()
    drawField(color, line / 2, Offset(x - line / 2, y - line / 2), Size(line, line))
}
