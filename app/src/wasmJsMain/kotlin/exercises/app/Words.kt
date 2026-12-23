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
import androidx.compose.ui.text.Placeholder
import androidx.compose.ui.text.PlaceholderVerticalAlign
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.unit.em

// The app draws its text with the font it brings along (shell/fonts/), and
// asks the device for no other: a font to fall back on is megabytes, from an
// address the shell's policy does not allow. That font has the Latin letters
// and little else. The classic app, which writes with the device's own font,
// uses two characters that it lacks, and the app draws those itself.
//
// `node tools/glyphs.mjs` reads this file, the font and every text the app
// can show, and stops the build over a character that is in neither.

/**
 * The characters that are drawn in place of a letter of the font. Each is one
 * line of this map, as `'x' to Icons.name`: tools/glyphs.mjs reads them here.
 */
private val drawn: Map<Char, Icon> = mapOf(
    '⏱' to Icons.stopwatch,
    '⇄' to Icons.toAndFro,
)

/**
 * [text] as [BasicText] writes it, with a drawing in place of each character
 * that the font does not have. The drawing is as large as a letter, stands
 * in the line like one and has the colour of the text. A screen reader is
 * told the text as it is written.
 */
@Composable
internal fun Words(text: String, style: TextStyle, modifier: Modifier = Modifier, maxLines: Int = Int.MAX_VALUE) {
    if (text.none { it in drawn }) {
        BasicText(text, modifier, style = style, maxLines = maxLines)
        return
    }
    val marked = remember(text) {
        buildAnnotatedString {
            for (character in text) {
                if (character in drawn) appendInlineContent(character.toString(), character.toString()) else append(character)
            }
        }
    }
    val drawings = remember(style.color) {
        drawn.entries.associate { (character, icon) ->
            character.toString() to InlineTextContent(Placeholder(1.em, 1.em, PlaceholderVerticalAlign.TextCenter)) {
                Spacer(Modifier.fillMaxSize().drawBehind { draw(icon, style.color) })
            }
        }
    }
    BasicText(marked, modifier, style = style, maxLines = maxLines, inlineContent = drawings)
}
