package exercises.app

import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.InlineTextContent
import androidx.compose.foundation.text.appendInlineContent
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.isSpecified
import androidx.compose.ui.text.Placeholder
import androidx.compose.ui.text.PlaceholderVerticalAlign
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.em
import org.jetbrains.skia.Data
import org.jetbrains.skia.Font
import org.jetbrains.skia.FontMgr
import org.jetbrains.skia.Typeface
import org.jetbrains.skia.impl.use

// The app draws its text with the font it brings along (shell/fonts/), and
// asks the device for no other: a font to fall back on is megabytes, from an
// address the shell's policy does not allow. That font has the Latin letters
// and little else. The classic app, which writes with the device's own font,
// uses three characters that it lacks, and the app draws those itself.
//
// `node tools/glyphs.mjs` reads this file, the font and every text the app
// can show, and stops the build over a character that is in neither.

/**
 * The characters that are drawn in place of a letter of the font. Each is one
 * line of this map, as `"x" to Icons.name`: tools/glyphs.mjs reads them here.
 * A character is written as a text of its own, because the one for a flexed
 * arm is two of Kotlin's `Char`s and would not fit into one.
 */
private val drawn: Map<String, Icon> = mapOf(
    "⏱" to Icons.stopwatch,
    "⇄" to Icons.toAndFro,
    "💪" to Icons.flexedArm,
)

/**
 * Which characters the app's two font files hold. What the app says itself
 * is looked at when it is built (tools/glyphs.mjs). What a device writes, a
 * day or a number in its own language, is looked at here, and is written in
 * English where the font lacks a letter of it (`orEnglish` in core/).
 */
internal object Letters {
    private var fonts: List<Typeface> = emptyList()

    /** The files as they came. Without them the app can write nothing, and what it is told here makes no difference. */
    fun areIn(vararg files: ByteArray) {
        fonts = files.mapNotNull { FontMgr.default.makeFromData(Data.makeFromBytes(it)) }
    }

    fun has(letter: Char): Boolean = fonts.isNotEmpty() && fonts.all { it.getUTF32Glyph(letter.code).toInt() != 0 }

    /**
     * How far within its room a word in the heavier letters begins, and how
     * far before the end of it the last letter stops, in parts of the letters'
     * size. Every letter has a little room of its own at either side, and not
     * as much of it here as there.
     */
    fun freeBeside(word: String): Pair<Float, Float> {
        if (fonts.isEmpty() || word.isEmpty()) return 0f to 0f
        return Font(fonts.last(), 1000f).use { font ->
            val letters = font.getStringGlyphs(word).let { shortArrayOf(it.first(), it.last()) }
            val (first, last) = font.getBounds(letters)
            first.left.coerceAtLeast(0f) / 1000 to (font.getWidths(letters)[1] - last.right).coerceAtLeast(0f) / 1000
        }
    }
}

/** The first `Char` of each character that is drawn: a text that holds none of these is written as it is. */
private val firsts: Set<Char> = drawn.keys.mapTo(HashSet()) { it[0] }

/**
 * [text] in pieces: what is written as it stands, and each character that is
 * drawn, on its own. A character beyond the first 65,536 takes two `Char`s,
 * and is one character all the same.
 */
private fun pieces(text: String): List<String> {
    val out = ArrayList<String>()
    val plain = StringBuilder()
    var at = 0
    while (at < text.length) {
        val long = text[at].isHighSurrogate() && at + 1 < text.length && text[at + 1].isLowSurrogate()
        val character = text.substring(at, at + if (long) 2 else 1)
        if (character in drawn) {
            if (plain.isNotEmpty()) {
                out += plain.toString()
                plain.clear()
            }
            out += character
        } else {
            plain.append(character)
        }
        at += character.length
    }
    if (plain.isNotEmpty()) out += plain.toString()
    return out
}

/**
 * [text] as [BasicText] writes it, with a drawing in place of each character
 * that the font does not have. The drawing is as large as a letter, stands
 * in the line like one and has the colour of the text. A screen reader is
 * told the text as it is written.
 *
 * @param strongFrom from this place in [text] to its end, the text is
 *   written in [strong]: the name in "Next · Chest Press Machine"
 * @param behind stands in the line behind the last word, as a word of its
 *   own would: the side of a hold behind its name. Whoever gives one says
 *   what a screen reader is told
 * @param overflow what becomes of a text that is too long for its [maxLines]
 */
@Composable
internal fun Words(
    text: String, style: TextStyle, modifier: Modifier = Modifier, maxLines: Int = Int.MAX_VALUE,
    strongFrom: Int = text.length, strong: SpanStyle? = null, behind: InlineTextContent? = null,
    overflow: TextOverflow = TextOverflow.Clip,
) {
    val plain = text.none { it in firsts }
    val stressed = strong != null && strongFrom < text.length
    if (plain && !stressed && behind == null) {
        BasicText(text, modifier, style = style, maxLines = maxLines, overflow = overflow)
        return
    }
    val follows = behind != null
    val marked = remember(text, strongFrom, strong, follows) {
        buildAnnotatedString {
            var at = 0
            for (piece in pieces(text)) {
                // What stands in for a drawing is the character itself, so a place in this text is a place in [text].
                if (piece in drawn) appendInlineContent(if (stressed && at >= strongFrom) piece + STRONG else piece, piece) else append(piece)
                at += piece.length
            }
            if (strong != null && stressed) addStyle(strong, strongFrom, text.length)
            if (follows) appendInlineContent(BEHIND)
        }
    }
    if (plain) {
        BasicText(marked, modifier, style = style, maxLines = maxLines, overflow = overflow, inlineContent = if (behind == null) emptyMap() else mapOf(BEHIND to behind))
        return
    }
    val strongColor = strong?.color?.takeIf { it.isSpecified } ?: style.color
    val drawings = remember(style.color, strongColor) {
        val all = HashMap<String, InlineTextContent>()
        for ((character, icon) in drawn) {
            all[character] = drawing(icon, style.color)
            all[character + STRONG] = drawing(icon, strongColor)
        }
        all
    }
    BasicText(marked, modifier, style = style, maxLines = maxLines, overflow = overflow, inlineContent = if (behind == null) drawings else drawings + (BEHIND to behind))
}

/** The name of what stands behind the last word. No character is called that. */
private const val BEHIND = "behind"

/** Behind the name of a drawing that stands in the strong part of a text, which has a colour of its own. */
private const val STRONG = "*"

private fun drawing(icon: Icon, color: Color) = InlineTextContent(Placeholder(1.em, 1.em, PlaceholderVerticalAlign.TextCenter)) {
    Spacer(Modifier.fillMaxSize().drawBehind { draw(icon, color) })
}
