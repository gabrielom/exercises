package exercises.app

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Fill
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.vector.PathParser

// The app's icons: the classic app's own drawings (index.html and js/app.js),
// each on a field of 24 by 24 and drawn with a line of 2, unless it says
// otherwise. A drawing is parsed once and drawn at whatever size it is given.

/** One icon: the line that is drawn, and what is filled in besides. */
internal class Icon(line: String, filled: String? = null, val lineWidth: Float = 2f) {
    val line: Path = PathParser().parsePathString(line).toPath()
    val filled: Path? = filled?.let { PathParser().parsePathString(it).toPath() }
}

/** A circle as a path, for the drawings that are written with one. */
private fun circle(cx: Float, cy: Float, r: Float): String =
    "M${cx - r} ${cy}a$r $r 0 1 0 ${2 * r} 0a$r $r 0 1 0 ${-2 * r} 0z"

/** A rectangle with round corners as a path. */
private fun box(x: Float, y: Float, w: Float, h: Float, r: Float): String =
    "M${x + r} ${y}h${w - 2 * r}a$r $r 0 0 1 $r ${r}v${h - 2 * r}a$r $r 0 0 1 ${-r} ${r}" +
        "h${-(w - 2 * r)}a$r $r 0 0 1 ${-r} ${-r}v${-(h - 2 * r)}a$r $r 0 0 1 $r ${-r}z"

internal object Icons {
    /** The theme button: a sun. */
    val sun = Icon(circle(12f, 12f, 4f) + "M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4")

    /** The tick on a tile. Its line is drawn heavier once the exercise is logged. */
    val check = Path().also { PathParser().parsePathString("M5 12.5l5 5L19 7").toPath(it) }

    val exercises = Icon(box(3f, 3f, 8f, 10f, 2.5f) + box(13f, 3f, 8f, 6f, 2.5f) + box(13f, 11f, 8f, 10f, 2.5f) + box(3f, 15f, 8f, 6f, 2.5f))
    val routine = Icon(circle(12f, 12f, 9f), filled = "M10 8.5l5 3.5-5 3.5z")
    val history = Icon("M4 6h16M4 12h16M4 18h10")

    /**
     * A stopwatch, for the line under a timed exercise. The classic app
     * writes the character for one there, which the app's own font does not
     * have, so it is drawn.
     */
    val stopwatch = Icon(circle(12f, 13.5f, 7.5f) + "M12 13.5V9.5M12 6V3M9.5 3h5M18.3 7.2l1.2-1.2", lineWidth = 2.2f)

    /**
     * An arrow to the right over an arrow to the left, as one exercise has
     * it in its name ("Lunge ⇄ Half-split Flow"). Not in the font either.
     */
    val toAndFro = Icon("M3 8h17M15.5 3.5 20 8l-4.5 4.5M21 16H4M8.5 11.5 4 16l4.5 4.5", lineWidth = 2.2f)
}

/** Draws [icon] to fill the square this is called in. */
internal fun DrawScope.draw(icon: Icon, color: Color) {
    val k = size.minDimension / 24f
    scale(k, k, pivot = Offset.Zero) {
        drawPath(icon.line, color, style = Stroke(icon.lineWidth, cap = StrokeCap.Round, join = StrokeJoin.Round))
        icon.filled?.let { drawPath(it, color, style = Fill) }
    }
}

/** Draws the tick of a tile to fill the square this is called in. */
internal fun DrawScope.drawCheck(color: Color, lineWidth: Float) {
    val k = size.minDimension / 24f
    scale(k, k, pivot = Offset.Zero) {
        drawPath(Icons.check, color, style = Stroke(lineWidth, cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}
