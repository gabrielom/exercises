package exercises.app

import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import exercises.core.About
import exercises.core.Settings
import exercises.core.SettingsPage
import exercises.core.SettingsRow
import exercises.core.SettingsWords
import kotlin.math.roundToInt

// Settings, a page of the History screen: sync, the user's data, the theme,
// and what the app says of itself. What stands there and what its buttons do
// is the core's (SettingsPage, Settings). This file draws it after the
// classic app's (css/style.css, "settings") and hands taps on. What stands
// under "Sync" is drawn in SyncPart.kt, and a question that one of the buttons
// asks in QuestionScreen.kt.
//
// Files and the clipboard are asked within the tap: a browser opens a list of
// files and hands one out only while it answers one. So every button calls
// the core in its own event, and nothing here waits for a frame before it does.

/** The corners of its cards. */
private val ROUND = 16.dp

/** @param onBack the arrow beside the title, which leads to the days */
@Composable
internal fun SettingsScreen(session: Session, page: SettingsPage, look: Look, safeBottom: Dp, onBack: () -> Unit) {
    val settings = session.app.settings
    val about by settings.about.collectAsState()
    // It opens at its top each time.
    val place = remember { ScrollState(0) }
    Scrolls(session.page, place)
    val foot = look.sizes.underContent + safeBottom
    Box(Modifier.fillMaxSize().verticalScroll(place), contentAlignment = Alignment.TopCenter) {
        val edge = look.sizes.edge
        Column(Modifier.widthIn(max = MOST_WIDE).fillMaxWidth().padding(top = 4.dp, bottom = 32.dp + foot)) {
            Head(look, onBack)
            Column(Modifier.fillMaxWidth().padding(horizontal = edge)) {
                Part(SettingsWords.SYNC, look)
                Card(look) { SyncPart(session, page.sync, look, foot) }
                Part(SettingsWords.YOUR_DATA, look)
                YourData(settings, page, look)
                Part(SettingsWords.APPEARANCE, look)
                Themes(page.theme, look) { settings.choose(it) }
                Part(SettingsWords.ABOUT, look)
                AboutIt(settings, about, look)
            }
        }
    }
}

/** The arrow and the title. The arrow stands on a round field, and a finger has the room around that as well, out to the corner of the page. */
@Composable
private fun Head(look: Look, onBack: () -> Unit) {
    val touched = remember { MutableInteractionSource() }
    Row(Modifier.height(50.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(
            Modifier
                .clickable(touched, indication = null, role = Role.Button, onClick = onBack)
                .semantics { contentDescription = SettingsWords.SAY_BACK }
                .padding(start = look.sizes.edge, top = 14.dp, bottom = 2.dp),
        ) { RoundSign(Icons.backThin, 34.dp, touched, look) }
        BasicText(SettingsWords.TITLE, Modifier.padding(start = 4.dp, top = 12.dp).semantics { heading() }, style = look.type.settingsName, maxLines = 1)
    }
}

/** The name of one of the four parts. The room around it is not part of what a screen reader is told. */
@Composable
private fun Part(name: String, look: Look) {
    val style = look.type.settingsPart
    Box(Modifier.padding(top = 20.dp, bottom = 8.dp)) { Label(name, style, Modifier.lineOf(style.line), heads = true) }
}

// ————— the cards —————

/** Where a row stands in its card: what is drawn of it while a finger rests on it follows the card's round corners. */
private enum class Among(val first: Boolean, val last: Boolean) { FIRST(true, false), MIDDLE(false, false), LAST(false, true) }

@Composable
private fun Card(look: Look, content: @Composable () -> Unit) {
    val line = with(LocalDensity.current) { border(1.dp).toDp() }
    Column(Modifier.fillMaxWidth().lined(look.c.card, look.c.line, 1.dp, ROUND).padding(line)) { content() }
}

/** A row that takes a tap stands on the tint while a finger rests on it. */
private fun pressedRow(c: Palette, among: Among) = Pressed {
    val upper = (size.height / 2).roundToInt().toFloat()
    if (among != Among.MIDDLE) drawField(c.accentSoft, (ROUND - 1.dp).toPx())
    if (!among.first) drawRect(c.accentSoft, size = Size(size.width, upper))
    if (!among.last) drawRect(c.accentSoft, Offset(0f, upper), Size(size.width, size.height - upper))
    drawContent()
}

/** What it is, a line below that says more, a sign in front of the two and whatever stands at the end. A line parts it from the row above. */
@Composable
private fun Line(look: Look, among: Among, modifier: Modifier, sign: (@Composable () -> Unit)?, texts: @Composable () -> Unit, end: @Composable () -> Unit) {
    val line = with(LocalDensity.current) { if (among.first) 0.dp else border(1.dp).toDp() }
    val c = look.c
    Row(
        modifier
            .fillMaxWidth()
            .drawBehind { if (!among.first) drawRect(c.track, size = Size(size.width, border(1.dp))) }
            .padding(start = 13.dp, end = 13.dp, top = 10.dp + line, bottom = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(11.dp), verticalAlignment = Alignment.CenterVertically,
    ) {
        sign?.invoke()
        TwoTexts(look.type.settingsRow.line, look.type.settingsHelp.line, gap = 1.dp, Modifier.weight(1f)) { texts() }
        end()
    }
}

@Composable
private fun TextsOf(row: SettingsRow, look: Look) {
    BasicText(row.title, style = if (row.danger) look.type.settingsRowDanger else look.type.settingsRow)
    BasicText(row.help, style = look.type.settingsHelp)
}

/** The sign in front of a row, on a field of its own. */
@Composable
private fun Tile(icon: Icon, danger: Boolean, look: Look) {
    val c = look.c
    Box(Modifier.size(30.dp).field(if (danger) c.dangerSoft else c.accentSoft, 9.dp), contentAlignment = Alignment.Center) {
        Spacer(Modifier.size(15.dp).drawBehind { draw(icon, if (danger) c.danger else c.accentDark) })
    }
}

/** A row that is a button as a whole. */
@Composable
private fun RowButton(row: SettingsRow, icon: Icon, among: Among, look: Look, value: String? = null, onTap: () -> Unit) {
    val c = look.c
    val pressed = remember(c, among) { pressedRow(c, among) }
    Line(
        look, among, Modifier.clickable(interactionSource = null, indication = pressed, role = Role.Button, onClick = onTap),
        sign = { Tile(icon, row.danger, look) }, texts = { TextsOf(row, look) },
        end = { if (value != null) BasicText(value, style = look.type.settingsValue, maxLines = 1) },
    )
}

// ————— your data —————

@Composable
private fun YourData(settings: Settings, page: SettingsPage, look: Look) {
    Card(look) {
        RowButton(SettingsWords.EXPORT, Icons.export, Among.FIRST, look, value = page.sets) { settings.export() }
        RowButton(SettingsWords.IMPORT, Icons.import, Among.MIDDLE, look) { settings.import() }
        RowButton(SettingsWords.RESET_WEIGHTS, Icons.bin, Among.MIDDLE, look) { settings.resetWeights() }
        RowButton(SettingsWords.RESET, Icons.bin, Among.LAST, look) { settings.reset() }
    }
}

// ————— the theme —————

/** The three themes in one field. The chosen one stands out of it. */
@Composable
private fun Themes(chosen: String?, look: Look, onChoose: (String) -> Unit) {
    val c = look.c
    val line = with(LocalDensity.current) { border(1.dp).toDp() }
    val style = look.type.settingsTheme
    Row(
        Modifier
            .fillMaxWidth()
            .semantics { contentDescription = SettingsWords.SAY_THEMES }
            .lined(c.bg, c.line, 1.dp, 11.dp)
            .padding(line + 2.dp),
    ) {
        for ((theme, name) in SettingsWords.THEMES) {
            val on = theme == chosen
            Box(
                Modifier
                    .weight(1f)
                    .selectable(on, interactionSource = null, indication = null, role = Role.RadioButton) { onChoose(theme) }
                    .then(if (on) Modifier.throwsShadow(c.segShadow, 2.dp, 1.dp, 9.dp).field(c.card, 9.dp) else Modifier)
                    .padding(vertical = 6.dp),
                contentAlignment = Alignment.Center,
            ) {
                BasicText(name, Modifier.lineOf(style.line), style = if (on) look.type.settingsThemeOn else style, maxLines = 1)
            }
        }
    }
}

// ————— what the app says of itself —————

@Composable
private fun AboutIt(settings: Settings, about: About, look: Look) {
    // While the app looks for a newer build its line says one word, and keeps
    // the room that it had: what stands below would go up for that moment
    // otherwise, and come down again.
    val lines = remember { intArrayOf(1) }
    Card(look) {
        Line(
            look, Among.FIRST, Modifier, sign = null,
            texts = {
                BasicText(SettingsWords.VERSION + about.version, style = look.type.settingsVersion)
                BasicText(
                    about.says, style = look.type.settingsHelp, minLines = if (about.looking) lines[0] else 1,
                    onTextLayout = { if (!about.looking) lines[0] = it.lineCount },
                )
            },
            end = {
                Pill(if (about.ready) SettingsWords.UPDATE else SettingsWords.CHECK, look, if (about.ready) PillOn.LIT_LINE else PillOn.LINE, idle = about.looking) { settings.check() }
            },
        )
        RowButton(SettingsWords.CLASSIC, Icons.toAndFro, Among.MIDDLE, look) { settings.openClassic() }
        val c = look.c
        val pressed = remember(c) { pressedRow(c, Among.MIDDLE) }
        Line(
            look, Among.MIDDLE,
            Modifier.toggleable(about.opensFirst, interactionSource = null, indication = pressed, role = Role.Switch) { settings.openFirst(it) },
            sign = { Tile(Icons.spark, danger = false, look) }, texts = { TextsOf(SettingsWords.OPENS_FIRST, look) },
            end = { Switch(about.opensFirst, look) },
        )
        RowButton(SettingsWords.DIAGNOSTICS, Icons.stopwatch, Among.LAST, look) { settings.openDiagnostics() }
    }
}

/** What a small button stands on: the soft tint, or the card with a line around it, which is lit where the button is what there is to do now. */
internal enum class PillOn { TINT, LINE, LIT_LINE }

/**
 * A small button.
 *
 * @param sign stands in front of its word
 * @param idle it takes no tap for the moment, and is pale
 */
@Composable
internal fun Pill(words: String, look: Look, on: PillOn, modifier: Modifier = Modifier, sign: Icon? = null, idle: Boolean = false, onTap: () -> Unit) {
    val c = look.c
    val line = if (on == PillOn.TINT) 0.dp else with(LocalDensity.current) { border(1.5.dp).toDp() }
    val style = when (on) {
        PillOn.TINT -> look.type.pillOnTint
        PillOn.LINE -> look.type.pill
        PillOn.LIT_LINE -> look.type.pillOn
    }
    Row(
        modifier
            .clickable(interactionSource = null, indication = null, enabled = !idle, role = Role.Button, onClick = onTap)
            .then(if (idle) Modifier.fainter(c.card, 0.6f, 999.dp) else Modifier)
            .then(if (on == PillOn.TINT) Modifier.field(c.accentSoft, 999.dp) else Modifier.lined(c.card, if (on == PillOn.LINE) c.lineStrong else c.accent, 1.5.dp, 999.dp))
            .padding(horizontal = 15.dp + line, vertical = 7.dp + line),
        horizontalArrangement = Arrangement.spacedBy(5.dp), verticalAlignment = Alignment.CenterVertically,
    ) {
        if (sign != null) Spacer(Modifier.size(13.dp).drawBehind { draw(sign, style.color) })
        BasicText(words, Modifier.lineOf(style.line), style = style, maxLines = 1)
    }
}

/** Whether something is on. It is there and there at once: nothing slides. The row that it stands in is what takes the tap and what a screen reader is told. */
@Composable
private fun Switch(on: Boolean, look: Look) {
    val c = look.c
    Spacer(
        Modifier.size(38.dp, 22.dp).drawBehind {
            val around = 3.dp.roundToPx().toFloat()
            val knob = size.height - 2 * around
            drawField(if (on) c.accent else c.checkBorder, size.height / 2)
            drawField(c.card, knob / 2, Offset(if (on) size.width - around - knob else around, around), Size(knob, knob))
        },
    )
}
