package exercises.app

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp

// How the app looks: the classic app's "Minimal sage" (css/style.css), which is
// the model for every colour and size in this file. A CSS pixel is a dp here,
// and a CSS font size is an sp: Compose for the web takes its density from the
// browser's own pixel ratio.

/** The colours of one theme. The names are the classic app's variables. */
internal class Palette(
    val bg: Color,
    val card: Color,
    val ink: Color,
    /** Meta text: the line under a tile's name, a chip that is not chosen. */
    val muted: Color,
    /** Secondary text: a tab's label. */
    val muted2: Color,
    val line: Color,
    val checkBorder: Color,
    val accent: Color,
    val accentSoft: Color,
) {
    // The same in both themes, as in the classic app.
    val toastBg = Color(0xFF26271F)
    val toastInk = Color(0xFFF3F3EC)
    val toastUndo = Color(0xFFB9D3A8)
    val tickInk = Color(0xFFF6F6F1)
    val barShadow = Color(0x1F26271F)
}

internal val Light = Palette(
    bg = Color(0xFFF6F6F1), card = Color(0xFFFDFDF9), ink = Color(0xFF26271F),
    muted = Color(0xFFA3A596), muted2 = Color(0xFF83857A),
    line = Color(0xFFE3E4D8), checkBorder = Color(0xFFCFD1C2),
    accent = Color(0xFF5C7A52), accentSoft = Color(0xFFE8EEE0),
)

internal val Dark = Palette(
    bg = Color(0xFF1B1C16), card = Color(0xFF24251D), ink = Color(0xFFF3F3EC),
    muted = Color(0xFF7F8174), muted2 = Color(0xFF9FA193),
    line = Color(0xFF303128), checkBorder = Color(0xFF4A4C41),
    accent = Color(0xFF5C7A52), accentSoft = Color(0xFF2A3124),
)

/**
 * The sizes that follow the width of the window, at the classic app's two
 * steps: 768 and 1200.
 */
internal class Sizes(width: Dp) {
    val wide = width >= 768.dp
    private val widest = width >= 1200.dp

    /** The inset of the page: the bars and the grid start at the same line. */
    val edge: Dp = if (wide) 32.dp else 18.dp

    /** What is left free at either side once the page is as wide as it gets. */
    val side: Dp = if (width > PAGE) (width - PAGE) / 2 else 0.dp

    val columns = if (widest) 5 else if (wide) 4 else 2

    /** Room under a screen's last line, so that it clears the tab bar. */
    val underContent: Dp = if (wide) 120.dp else 100.dp

    // The tab bar.
    val tabsPadding: Dp = if (wide) 6.dp else 5.dp
    val tabsRadius: Dp = if (widest) 24.dp else if (wide) 26.dp else 22.dp
    val tabRadius: Dp = if (widest) 19.dp else if (wide) 21.dp else 17.dp
    val tabSide: Dp = if (widest) 20.dp else if (wide) 22.dp else 16.dp
    val tabTop: Dp = if (widest) 7.dp else if (wide) 8.dp else 6.dp
    val tabBottom: Dp = if (widest) 6.dp else if (wide) 7.dp else 5.dp
    val tabGap: Dp = if (wide) 3.dp else 2.dp
    val tabIcon: Dp = if (widest) 23.dp else if (wide) 25.dp else 21.dp
    val tabLabel: TextUnit = if (widest) 12.5.sp else if (wide) 13.sp else 11.sp

    /**
     * How far the tab bar floats above the bottom edge. A phone keeps a strip
     * there for itself. The bar sits just above that strip and not a whole
     * strip higher, as in the classic app.
     */
    fun tabsBottom(safeBottom: Dp): Dp =
        if (wide) maxOf(20.dp, safeBottom - 6.dp) else maxOf(14.dp, safeBottom - 18.dp)

    fun toastBottom(safeBottom: Dp): Dp = (if (wide) 106.dp else 84.dp) + safeBottom

    companion object {
        /** The page grows no wider than this, and stands in the middle of a wider window. */
        val PAGE = 1180.dp
    }
}

/**
 * The text styles. A line is as high as CSS makes it: the font size times the
 * line height, with the letters in the middle of it.
 */
internal class Type(family: FontFamily, c: Palette) {
    private val base = TextStyle(
        fontFamily = family, color = c.ink, fontSize = 15.sp, lineHeight = 1.45.em,
        lineHeightStyle = LineHeightStyle(LineHeightStyle.Alignment.Center, LineHeightStyle.Trim.None),
    )

    val body = base
    val chip = base.copy(color = c.muted)
    val chipOn = base.copy(fontWeight = FontWeight.SemiBold)
    val groupChip = chip.copy(fontSize = 12.5.sp)
    val groupChipOn = chipOn.copy(fontSize = 12.5.sp)
    val groupHead = base.copy(color = c.muted, fontSize = 10.5.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.12.em)
    val tileName = base.copy(fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold, lineHeight = 1.25.em, textAlign = TextAlign.Center)
    val tileMeta = base.copy(color = c.muted, fontSize = 11.5.sp, fontFeatureSettings = "tnum", textAlign = TextAlign.Center)
    val tileWeight = tileMeta.copy(color = c.accent, fontWeight = FontWeight.SemiBold)
    val tab = base.copy(color = c.muted2)
    val tabOn = base.copy(fontWeight = FontWeight.SemiBold)
    val toast = base.copy(color = c.toastInk, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
    val toastUndo = toast.copy(color = c.toastUndo)
    val placeholderTitle = base.copy(fontSize = 22.sp, fontWeight = FontWeight.SemiBold)
    val placeholderText = base.copy(color = c.muted2)
}

/** Everything a composable needs to draw itself in the theme and at the width of the moment. */
internal class Look(val c: Palette, val type: Type, val sizes: Sizes, val calm: Boolean)
