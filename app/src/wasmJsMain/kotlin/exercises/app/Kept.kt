package exercises.app

import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Canvas
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Paint
import androidx.compose.ui.graphics.asSkiaBitmap
import androidx.compose.ui.graphics.drawscope.CanvasDrawScope
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import kotlin.math.floor
import kotlin.math.min
import kotlin.math.roundToInt

// The kinds of drawing the app allows itself.
//
// The app draws through WebGL, and for every kind of drawing the browser
// has to build a small program the first time one is asked for: a filled
// rectangle is one kind, text another, a field with round corners, a ring,
// a line with round ends, a picture, a picture drawn half transparent,
// anything cut to a round corner. While the browser builds one the screen
// stands still, on a phone for a twentieth of a second and more
// (docs/rewrite/M3.md, "The kinds of drawing"). At the start that is paid
// for every kind the first screen holds, and later by whatever tap first
// needs a new one.
//
// So the app keeps to four kinds, which its first screen needs anyway: a
// plain rectangle, a field with round corners, text, and a picture. What is
// none of these is drawn once on the processor and kept as a picture (an
// icon, the tick of a tile, a round button with its sign), a line around a
// field is two fields, one in the other, and a picture is never cut to a
// shape, drawn half transparent or smoothed at its edge. A test counts the
// programs (tests/v2/real.spec.cjs).

// A picture's edge is not smoothed: a picture that is not on whole pixels,
// as under a finger that makes its tile smaller, would otherwise be a kind
// of its own. The edges of the app's pictures are empty anyway.
private val Plain = Paint().apply {
    isAntiAlias = false
    filterQuality = FilterQuality.Low
}
private val Smooth = Paint().apply {
    isAntiAlias = false
    filterQuality = FilterQuality.Medium
}

/**
 * Draws a picture into the box this is called in, as large as fits, in the
 * middle, on whole pixels.
 *
 * @param smooth for a picture that is drawn much smaller than it is: the
 *   steps between its size and the drawn one are used
 */
internal fun DrawScope.drawPicture(picture: ImageBitmap, smooth: Boolean = false) {
    if (picture.width <= 0 || picture.height <= 0) return
    val scale = min(size.width / picture.width, size.height / picture.height)
    val width = (picture.width * scale).roundToInt()
    val height = (picture.height * scale).roundToInt()
    if (width <= 0 || height <= 0) return
    val place = IntOffset(((size.width - width) / 2).roundToInt(), ((size.height - height) / 2).roundToInt())
    drawIntoCanvas { canvas ->
        canvas.drawImageRect(picture, IntOffset.Zero, IntSize(picture.width, picture.height), place, IntSize(width, height), if (smooth) Smooth else Plain)
    }
}

/** What is drawn once and kept: one picture for each drawing, size and density. */
private object Kept {
    private data class Key(val what: Any, val width: Int, val height: Int, val density: Float, val fontScale: Float)

    private val pictures = LinkedHashMap<Key, ImageBitmap>()
    private val scope = CanvasDrawScope()

    fun picture(what: Any, width: Int, height: Int, from: DrawScope, drawing: DrawScope.() -> Unit): ImageBitmap {
        val key = Key(what, width, height, from.density, from.fontScale)
        pictures[key]?.let { return it }
        val picture = ImageBitmap(width, height)
        scope.draw(from, from.layoutDirection, Canvas(picture), Size(width.toFloat(), height.toFloat())) {
            drawRect(Color.Transparent, blendMode = BlendMode.Clear)
            drawing()
        }
        // A picture that may still change is handed to the graphics card again at every frame.
        picture.asSkiaBitmap().setImmutable()
        // The app has a few dozen of these. Beyond that something makes them without end, and the oldest go.
        if (pictures.size >= MOST) pictures.remove(pictures.keys.first())
        pictures[key] = picture
        return picture
    }

    private const val MOST = 400
}

/**
 * Draws what [drawing] says, to fill the box this is called in: on the
 * processor the first time, and from then on as the picture that was kept.
 *
 * @param what says which drawing it is, colours included: two calls with
 *   equal [what] in boxes of one size draw the same picture
 */
internal fun DrawScope.drawKept(what: Any, drawing: DrawScope.() -> Unit) {
    val width = size.width.roundToInt()
    val height = size.height.roundToInt()
    if (width <= 0 || height <= 0) return
    drawPicture(Kept.picture(what, width, height, this, drawing))
}

/** A field with round corners. A radius larger than half the field makes its ends round. */
internal fun DrawScope.drawField(color: Color, radius: Float, topLeft: Offset = Offset.Zero, size: Size = this.size) {
    val round = min(radius, min(size.width, size.height) / 2).coerceAtLeast(0f)
    drawRoundRect(color, topLeft, size, CornerRadius(round))
}

/** A field with round corners behind what is drawn here. */
internal fun Modifier.field(color: Color, radius: Dp): Modifier = drawBehind { drawField(color, radius.toPx()) }

/**
 * A field with round corners and a line around it, drawn as two fields, one
 * in the other. The line is part of the size, as a border is in CSS, and as
 * wide as a browser draws it: a whole number of the screen's pixels, the
 * next lower one where the width asked for lies between two.
 */
internal fun Modifier.lined(field: Color, line: Color, width: Dp, radius: Dp): Modifier = drawBehind {
    val w = floor(width.toPx()).coerceAtLeast(1f)
    val r = min(radius.toPx(), size.minDimension / 2)
    drawField(line, r)
    drawField(field, r - w, Offset(w, w), Size(size.width - 2 * w, size.height - 2 * w))
}
