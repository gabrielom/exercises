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
    val check = Icon("M5 12.5l5 5L19 7", lineWidth = 2.4f)
    val checkLogged = Icon("M5 12.5l5 5L19 7", lineWidth = 3f)

    val exercises = Icon(box(3f, 3f, 8f, 10f, 2.5f) + box(13f, 3f, 8f, 6f, 2.5f) + box(13f, 11f, 8f, 10f, 2.5f) + box(3f, 15f, 8f, 6f, 2.5f))
    val routine = Icon(circle(12f, 12f, 9f), filled = "M10 8.5l5 3.5-5 3.5z")
    val history = Icon("M4 6h16M4 12h16M4 18h10")

    // The player's.
    val cross = Icon("M6 6l12 12M18 6L6 18", lineWidth = 2.4f)
    val back = Icon("M15 5l-7 7 7 7", lineWidth = 2.4f)
    val pencil = Icon("M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z")

    // The routine's, in the bar at the foot. The two signs on the round button are filled and have no line.
    val skip = Icon("M9 5l7 7-7 7", lineWidth = 2.4f)
    val pause = Icon("", filled = "M7 5h3.6v14H7zM13.4 5H17v14h-3.6z")
    val play = Icon("", filled = "M8 5.5v13l11-6.5z")

    // The History screen's: the gear that opens Settings, the sign at the end of a row, to the right and, where the row is open, down, and the bin.
    val gear = Icon(
        circle(12f, 12f, 3.2f) +
            "M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21" +
            "a2 2 0 1 1-4 0v-.1A1.6 1.6 0 0 0 9 19.4a1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1" +
            "a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1A1.6 1.6 0 0 0 4.6 9a1.6 1.6 0 0 0-.3-1.8l-.1-.1" +
            "a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1" +
            "a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9" +
            "a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z",
    )
    val chevron = Icon("M9 5l7 7-7 7", lineWidth = 2.2f)
    val chevronDown = Icon("M19 9l-7 7-7-7", lineWidth = 2.2f)
    val bin = Icon("M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13M10 11v6M14 11v6")

    // Settings': the way back, whose line is thinner here, a backup that goes out and one that comes in, and v2 itself, as the classic app has it.
    val backThin = Icon("M15 5l-7 7 7 7")
    val export = Icon("M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 20h14")
    val import = Icon("M12 20V9m0 0l-4.5 4.5M12 9l4.5 4.5M5 4h14")
    val spark = Icon("M12 3l1.9 5.6L19.5 10.5 13.9 12.4 12 18l-1.9-5.6L4.5 10.5l5.6-1.9z")

    // On the buttons of sync there: to sync now, and the setup code that is copied.
    val refresh = Icon("M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5")
    val copy = Icon(box(9f, 9f, 11f, 11f, 2f) + "M6 15H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v1")

    // The list to find things in, which the classic app has not: a magnifying glass, and what stands on the key that goes to the chosen line.
    val find = Icon(circle(10.5f, 10.5f, 6.5f) + "M15.3 15.3L20.5 20.5")
    val enter = Icon("M20 5v6a3 3 0 0 1-3 3H4.5M9 9.5L4.5 14 9 18.5")

    /** The keypad's key that erases: a key with a point to the left and a cross on it. The classic app has none. */
    val erase = Icon("M9.2 5H19a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9.2a2 2 0 0 1-1.5-.7L2.5 12l5.2-6.3A2 2 0 0 1 9.2 5zM11.5 9.5l5 5M16.5 9.5l-5 5")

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

    /**
     * A flexed arm, for the line after the last exercise of a list
     * ("2/3 exercises logged today. 💪"). The classic app writes the emoji,
     * which a device draws in its own colours. Here it is a drawing in the
     * colour of the text, like the other two.
     */
    val flexedArm = Icon(
        "M11 8.2C12.6 7.4 12.6 2.2 8.6 2.2C5.2 2.2 4.4 4.6 4.6 7.2L3.2 15.2C2.8 18.6 5 21.2 8.6 21.2H20.4a1.4 1.4 0 0 0 1.4-1.4V14.2" +
            "C21.8 10.6 18.6 8.2 15.6 8.2C13.4 8.2 11.8 9.6 11 11.6ZM11 11.6c-.7 1.7-.5 3.4.5 4.6",
    )
}

/**
 * The lines of [icon] in the square this is called in, drawn as lines. Only
 * for a drawing that is kept: lines with round ends are a kind of drawing
 * that the app does not put on the screen (Kept.kt).
 */
internal fun DrawScope.strokes(icon: Icon, color: Color) {
    val k = size.minDimension / 24f
    scale(k, k, pivot = Offset.Zero) {
        drawPath(icon.line, color, style = Stroke(icon.lineWidth, cap = StrokeCap.Round, join = StrokeJoin.Round))
        icon.filled?.let { drawPath(it, color, style = Fill) }
    }
}

/** Draws [icon] to fill the square this is called in: once as lines, and from then on as the picture kept of that. */
internal fun DrawScope.draw(icon: Icon, color: Color) = drawKept(icon to color) { strokes(icon, color) }
