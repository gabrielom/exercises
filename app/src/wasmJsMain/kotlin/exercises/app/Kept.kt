package exercises.app

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.dropShadow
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
import androidx.compose.ui.graphics.shadow.Shadow
import androidx.compose.ui.graphics.skiaCanvas
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import kotlin.math.floor
import kotlin.math.min
import kotlin.math.roundToInt
import org.jetbrains.skia.FilterMipmap
import org.jetbrains.skia.FilterMode
import org.jetbrains.skia.Image
import org.jetbrains.skia.MipmapMode
import org.jetbrains.skia.Rect
import org.jetbrains.skia.impl.use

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

/**
 * Draws a picture into the box this is called in, as large as fits, in the
 * middle, on whole pixels.
 *
 * @param name what is in the picture. One that comes out at less than half
 *   its size is made that small once and kept under this name: for a box that
 *   does not change its size, that is, and not for a figure under two fingers
 */
internal fun DrawScope.drawPicture(picture: ImageBitmap, name: Any? = null) {
    if (picture.width <= 0 || picture.height <= 0) return
    val scale = min(size.width / picture.width, size.height / picture.height)
    val width = (picture.width * scale).roundToInt()
    val height = (picture.height * scale).roundToInt()
    if (width <= 0 || height <= 0) return
    val place = IntOffset(((size.width - width) / 2).roundToInt(), ((size.height - height) / 2).roundToInt())
    val drawn = if (name == null || scale >= 0.5f) picture else Kept.picture(MadeSmall(name), width, height, this) { fillWith(picture) }
    drawIntoCanvas { canvas ->
        canvas.drawImageRect(drawn, IntOffset.Zero, IntSize(drawn.width, drawn.height), place, IntSize(width, height), Plain)
    }
}

/** A picture made smaller, by what is in it. */
private data class MadeSmall(val name: Any)

/** From the picture's half, its quarter and so on: from the smallest of them that is no smaller than what is drawn. */
private val FromItsSteps = FilterMipmap(FilterMode.LINEAR, MipmapMode.NEAREST)
private val PlainForSkia = org.jetbrains.skia.Paint().apply { isAntiAlias = false }

/**
 * Fills the box with a picture that is more than twice as large, from a step
 * between the two sizes, as browsers do. From its full size, each pixel would
 * be made of four of the picture's and the rest passed over, and thin lines
 * come out broken.
 *
 * Compose has a word for that, [FilterQuality.Medium], and it does nothing.
 * Compose also asks Skia to keep strictly to the part of the picture that it
 * names, and Skia then leaves the steps out, even where that part is all of
 * the picture. So Skia is asked here itself. On the graphics card this would
 * be a kind of drawing of its own, so it is done on the processor
 * (docs/rewrite/M4.md, "A figure made smaller").
 */
private fun DrawScope.fillWith(picture: ImageBitmap) {
    val all = Rect.makeWH(picture.width.toFloat(), picture.height.toFloat())
    val box = Rect.makeWH(size.width, size.height)
    drawIntoCanvas { canvas ->
        Image.makeFromBitmap(picture.asSkiaBitmap()).use { canvas.skiaCanvas.drawImageRect(it, all, box, FromItsSteps, PlainForSkia, strict = false) }
    }
}

private val onTheProcessor = CanvasDrawScope()

/** A picture of that many pixels with what [drawing] says, drawn on the processor. */
internal fun DrawScope.pictureOf(width: Int, height: Int, drawing: DrawScope.() -> Unit): ImageBitmap {
    val picture = ImageBitmap(width, height)
    onTheProcessor.draw(this, layoutDirection, Canvas(picture), Size(width.toFloat(), height.toFloat())) {
        drawRect(Color.Transparent, blendMode = BlendMode.Clear)
        drawing()
    }
    // A picture that may still change is handed to the graphics card again at every frame.
    picture.asSkiaBitmap().setImmutable()
    return picture
}

/** What is drawn once and kept: one picture for each drawing, size and density. */
private object Kept {
    private data class Key(val what: Any, val width: Int, val height: Int, val density: Float, val fontScale: Float)

    private val pictures = LinkedHashMap<Key, ImageBitmap>()
    private var pixels = 0

    fun picture(what: Any, width: Int, height: Int, from: DrawScope, drawing: DrawScope.() -> Unit): ImageBitmap {
        val key = Key(what, width, height, from.density, from.fontScale)
        pictures[key]?.let { return it }
        val picture = from.pictureOf(width, height, drawing)
        // The app has a few dozen of these, and on a screen with one pixel to a point the
        // figures as well. The oldest go when they come to more than that together.
        pixels += width * height
        while (pictures.isNotEmpty() && pixels > MOST_PIXELS) pictures.remove(pictures.keys.first())?.let { pixels -= it.width * it.height }
        pictures[key] = picture
        return picture
    }

    /** 24 MB. All the small figures of the grid, as small as they are drawn on such a screen, are 6. */
    private const val MOST_PIXELS = 6_000_000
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

/**
 * So many points as a whole number of pixels, for an edge that would lie
 * within one on a page that is shown a little larger. A rectangle and a soft
 * shadow with such an edge are kinds of drawing of their own.
 */
internal fun Density.whole(points: Dp): Dp = points.roundToPx().toDp()

/**
 * How many pixels wide a browser draws a line of this width, around a box or
 * between two: a whole number of them, the next lower one where the width
 * lies between two, and one at least.
 */
internal fun Density.border(width: Dp): Float = floor(width.toPx()).coerceAtLeast(1f)

/**
 * A field with round corners. A radius larger than half the field makes its
 * ends round. No side of a field is under a pixel: its corners then have less
 * than half of one, for which Skia has a way of drawing of its own.
 */
internal fun DrawScope.drawField(color: Color, radius: Float, topLeft: Offset = Offset.Zero, size: Size = this.size) {
    val round = min(radius, min(size.width, size.height) / 2).coerceAtLeast(0f)
    drawRoundRect(color, topLeft, size, CornerRadius(round))
}

/** A field with round corners behind what is drawn here. */
internal fun Modifier.field(color: Color, radius: Dp): Modifier = drawBehind { drawField(color, radius.toPx()) }

/**
 * A field with round corners and a line around it, drawn as two fields, one
 * in the other. The line is part of the size, as a border is in CSS, and as
 * wide as a browser draws it ([border]).
 */
internal fun Modifier.lined(field: Color, line: Color, width: Dp, radius: Dp): Modifier = drawBehind {
    val w = border(width)
    val r = min(radius.toPx(), size.minDimension / 2)
    drawField(line, r)
    drawField(field, r - w, Offset(w, w), Size(size.width - 2 * w, size.height - 2 * w))
}

/**
 * The soft shadow of a field with round corners, as CSS says one: a kind of
 * drawing of its own.
 *
 * Compose takes a radius, makes the blur so wide that somewhat more than half
 * of the radius is one sigma, and draws the shadow as a picture that ends at
 * the radius, where four parts in a hundred of it are left. In CSS half of
 * the blur is a sigma, and nothing is cut off. With a sigma that is 8 parts
 * in a hundred larger than CSS's the two are nowhere further apart than three
 * parts in a hundred. The radius is a whole number of pixels, because it is
 * where the picture ends ([whole]).
 *
 * @param blur how soft it is, the third number of CSS's `box-shadow`
 * @param below how far under the field it lies, the second one
 * @param corners the field's
 */
@Composable
internal fun Modifier.throwsShadow(color: Color, blur: Dp, below: Dp, corners: Dp): Modifier = with(LocalDensity.current) {
    val radius = ((1.08f * blur.toPx() / 2 - 0.5f) / 0.57735f).roundToInt().coerceAtLeast(1)
    dropShadow(RoundedCornerShape(corners), Shadow(radius = radius.toDp(), color = color, offset = DpOffset(0.dp, whole(below))))
}
