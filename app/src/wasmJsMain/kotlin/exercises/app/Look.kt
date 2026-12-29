package exercises.app

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.SpanStyle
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
    /** The line around a badge and a small round button of the player. */
    val lineStrong: Color,
    val checkBorder: Color,
    val accent: Color,
    /** Text on the soft tint: the weight in the player. */
    val accentDark: Color,
    val accentSoft: Color,
    /** A mark of the player's top line that is not lit. */
    val segRest: Color,
    /** What a figure of the routine stands on, and on that the bar of the série where it is not filled. */
    val panel: Color,
    val panelTrack: Color,
    /** What stands on the panel over the figure: which série, which hold, what is left. */
    val panelInk: Color,
    /** A bar and the ring of the routine where they are not filled, a square of the heat map with nothing on its day, and the line between two rows of History. */
    val track: Color,
    /** The tint again, where it has to show on the tint: the line around a tile that is on, a weight that went up. */
    val accentSoft2: Color,
    /** The two lighter colours of the heat map. The strongest is the accent. */
    val heat1: Color,
    val heat2: Color,
    /** The head of a day that is open, what stands under it, and the line above each of its exercises. */
    val dayHead: Color,
    val dayBody: Color,
    val dayLine: Color,
    /** Behind a weight that went down. */
    val dangerSoft: Color,
) {
    // The same in both themes, as in the classic app.
    val toastBg = Color(0xFF26271F)
    val toastInk = Color(0xFFF3F3EC)
    val toastUndo = Color(0xFFB9D3A8)
    val tickInk = Color(0xFFF6F6F1)
    val barShadow = Color(0x1F26271F)

    /** The line around the figure that is on, in the routine's row of what comes next. */
    val nowLine = Color(0xFFCFDCC2)

    /** The words on the player's large button, and the sign on the routine's round one. */
    val doneInk = Color(0xFFF7F8F2)

    /** What takes something away: the button behind a row that lies aside, with its sign, and the sign alone on a sheet. */
    val danger = Color(0xFFA8574A)
    val dangerInk = Color(0xFFF7F2F0)

    /** What lies over the screen around the player, where the player is a card in the middle of it, and under the keypad. */
    val dim = Color(0x80181914)
    val cardShadow = Color(0x6B000000)

    /** Under the theme that is chosen, which stands out of its field a little. */
    val segShadow = Color(0x1426271F)

    /** What stands on a key of the keypad that would not be taken as things are. */
    val keyDim = ink.copy(alpha = 0.26f)
}

internal val Light = Palette(
    bg = Color(0xFFF6F6F1), card = Color(0xFFFDFDF9), ink = Color(0xFF26271F),
    muted = Color(0xFFA3A596), muted2 = Color(0xFF83857A),
    line = Color(0xFFE3E4D8), lineStrong = Color(0xFFDCDDD0), checkBorder = Color(0xFFCFD1C2),
    accent = Color(0xFF5C7A52), accentDark = Color(0xFF4C6A44), accentSoft = Color(0xFFE8EEE0),
    segRest = Color(0xFFDFE0D3),
    panel = Color(0xFFEAEEE2), panelTrack = Color(0xFFD6DCC9), panelInk = Color(0xFF7F8A74), track = Color(0xFFECEDDF),
    accentSoft2 = Color(0xFFE2EAD8), heat1 = Color(0xFFD5E0C9), heat2 = Color(0xFF9DBA8E),
    dayHead = Color(0xFFF2F5EC), dayBody = Color(0xFFF8F9F3), dayLine = Color(0xFFE7EBDD), dangerSoft = Color(0xFFF6E7E3),
)

internal val Dark = Palette(
    bg = Color(0xFF1B1C16), card = Color(0xFF24251D), ink = Color(0xFFF3F3EC),
    muted = Color(0xFF7F8174), muted2 = Color(0xFF9FA193),
    line = Color(0xFF303128), lineStrong = Color(0xFF3A3B31), checkBorder = Color(0xFF4A4C41),
    accent = Color(0xFF5C7A52), accentDark = Color(0xFFAEC49F), accentSoft = Color(0xFF2A3124),
    segRest = Color(0xFF34352B),
    panel = Color(0xFF23261D), panelTrack = Color(0xFF39402F), panelInk = Color(0xFF9FA193), track = Color(0xFF2C2E25),
    accentSoft2 = Color(0xFF313A28), heat1 = Color(0xFF3C4A32), heat2 = Color(0xFF6D8A5E),
    dayHead = Color(0xFF23261D), dayBody = Color(0xFF1F221A), dayLine = Color(0xFF33372B), dangerSoft = Color(0xFF3A2622),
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

    // The routine's buttons, which stand in the same bar while a série is live.
    val roundButton: Dp = if (widest) 40.dp else if (wide) 42.dp else 38.dp
    val roundIcon: Dp = if (wide) 23.dp else 21.dp
    val playButton: Dp = if (widest) 48.dp else if (wide) 50.dp else 46.dp
    val playIcon: Dp = if (wide) 26.dp else 24.dp
    val endSide: Dp = if (wide) 16.dp else 14.dp
    val endLabel: TextUnit = if (widest) 14.sp else if (wide) 14.5.sp else 12.5.sp

    // The routine's série in its player: the ring with its clock, and how large the figure gets.
    val ring: Dp = if (widest) 220.dp else if (wide) 250.dp else 152.dp
    val ringClock: Dp = if (widest) 58.dp else if (wide) 66.dp else 40.dp
    val holdName: TextUnit = if (wide) 24.sp else 20.sp
    val holdFigure: Dp = if (widest) 460.dp else if (wide) 350.dp else 300.dp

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

    // What to train today, above the tiles, which is v2's own (TodayCard.kt). A line is so many whole points high.
    val todayLabel = groupHead.copy(lineHeight = 15.sp)
    val todayLabelLit = todayLabel.copy(color = c.accentDark)
    val todayName = base.copy(fontSize = 16.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.01).em, lineHeight = 21.sp)
    val todayStatus = base.copy(color = c.muted2, fontSize = 12.sp, lineHeight = 17.sp, fontFeatureSettings = "tnum")
    val todayStatusDone = todayStatus.copy(color = c.accentDark)
    val todayGo = base.copy(color = c.doneInk, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, lineHeight = 19.sp)
    val todayGoSoft = todayGo.copy(color = c.accentDark)
    val upName = base.copy(fontSize = 12.5.sp, lineHeight = 21.sp)
    val upChange = upName.copy(color = c.accentDark, fontWeight = FontWeight.SemiBold, fontFeatureSettings = "tnum")

    // The list to find things in, which is v2's own as well (PaletteScreen.kt). The field's letters are the browser's, as large as what it asks for.
    val findAsks = base.copy(color = c.muted, fontSize = 16.sp, lineHeight = 24.sp)
    val findName = base.copy(fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold, lineHeight = 20.sp)
    val findAbout = base.copy(color = c.muted2, fontSize = 12.sp, lineHeight = 16.sp)
    val findNothing = base.copy(color = c.muted2, fontSize = 14.sp, lineHeight = 20.sp)
    val keyCap = base.copy(color = c.muted2, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, lineHeight = 15.sp)
    val keySays = base.copy(color = c.muted2, fontSize = 11.5.sp, lineHeight = 17.sp)

    val tab = base.copy(color = c.muted2)
    val tabOn = base.copy(fontWeight = FontWeight.SemiBold)
    val toast = base.copy(color = c.toastInk, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
    val toastUndo = toast.copy(color = c.toastUndo)

    // The player (css/style.css, "fullscreen player").
    val playerCount = base.copy(color = c.muted2, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, fontFeatureSettings = "tnum")
    val playerName = base.copy(fontSize = 24.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.01).em, textAlign = TextAlign.Center)
    val playerPt = base.copy(color = c.muted2, fontSize = 13.sp, textAlign = TextAlign.Center)
    val playerCue = base.copy(color = c.muted2, fontSize = 12.5.sp, textAlign = TextAlign.Center)
    val badgeWeight = base.copy(color = c.accentDark, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
    val badgeValue = badgeWeight.copy(fontFeatureSettings = "tnum")
    val badgeValueHeld = badgeValue.copy(color = Color.White)
    val badge = base.copy(color = c.muted2, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
    val badgeOn = badge.copy(color = c.bg)
    val counting = base.copy(color = c.muted2, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold)
    val countingOn = counting.copy(color = c.bg)
    /**
     * The large number. The classic app gives it a line no higher than the
     * font's size, which is less than a text of Compose can be: the player
     * sees to the line itself (`lineOf`), and none is asked for here.
     */
    val counter = base.copy(
        fontSize = 62.sp, fontWeight = FontWeight.SemiBold, fontFeatureSettings = "tnum", letterSpacing = (-0.02).em,
        lineHeight = 1.em, textAlign = TextAlign.Center,
    )
    val clock = counter
    val clockPaused = clock.copy(color = c.muted)
    val counterLabel = base.copy(
        color = c.muted, fontSize = 10.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.12.em, textAlign = TextAlign.Center,
    )
    /** Under the countdown the words stand in a line of the button's own height, which is the page's: 15 at 1.45. */
    val clockLabel = counterLabel.copy(lineHeight = 21.75.sp)
    val done = base.copy(color = c.doneInk, fontSize = 15.5.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
    val nextLine = base.copy(color = c.muted2, fontSize = 11.5.sp, textAlign = TextAlign.Center)
    val nextName = SpanStyle(color = c.ink, fontWeight = FontWeight.SemiBold)
    val closingTitle = base.copy(fontSize = 30.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.01).em, textAlign = TextAlign.Center)
    val closingLine = base.copy(color = c.muted2, textAlign = TextAlign.Center)
    val closingSummary = todayStatus.copy(fontSize = 13.sp, lineHeight = 19.sp, textAlign = TextAlign.Center)

    // The routine's overview (css/style.css, "routine").
    val routineName = base.copy(fontSize = 21.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.01).em)
    val routineTotal = base.copy(color = c.muted2, fontSize = 12.sp, fontFeatureSettings = "tnum")
    val routineLine = base.copy(color = c.muted2, fontSize = 11.5.sp)
    val cycleHolds = base.copy(color = c.accent, fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
    val cycleOf = base.copy(color = c.muted2, fontSize = 12.5.sp)
    val cardName = base.copy(fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
    val cardBlocks = base.copy(color = c.muted, fontSize = 11.sp, lineHeight = 1.35.em)
    val cardMeta = base.copy(color = c.muted2, fontSize = 11.5.sp, fontFeatureSettings = "tnum")
    val cardStatus = base.copy(color = c.muted2, fontSize = 11.5.sp)
    val cardStatusDone = cardStatus.copy(color = c.accent)
    val cardAction = base.copy(color = c.accent, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
    val cardActionPale = base.copy(color = c.muted, fontSize = 12.5.sp)
    val routineSource = base.copy(color = c.muted2, fontSize = 11.5.sp, lineHeight = 1.6.em)

    // A série in its player, and the page after it.
    val panelLine = base.copy(color = c.panelInk, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.1.em, fontFeatureSettings = "tnum")
    /** As large as the window has it (`Sizes.holdName`), and so is the clock in the ring. */
    val holdName = base.copy(fontWeight = FontWeight.SemiBold, letterSpacing = (-0.01).em, textAlign = TextAlign.Center)
    val holdSide = base.copy(color = c.accent, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
    val holdCue = base.copy(color = c.muted2, fontSize = 11.5.sp, lineHeight = 1.5.em, textAlign = TextAlign.Center)
    val ringClock = base.copy(
        fontWeight = FontWeight.SemiBold, fontFeatureSettings = "tnum", letterSpacing = (-0.02).em, lineHeight = 1.em, textAlign = TextAlign.Center,
    )
    val phase = base.copy(color = c.accent, fontSize = 10.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.14.em)
    val phaseRest = phase.copy(color = c.muted2)
    val railHead = base.copy(color = c.muted, fontSize = 10.5.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.1.em)
    val railLeft = base.copy(color = c.muted, fontSize = 10.5.sp)
    val railName = base.copy(color = c.muted, fontSize = 9.sp, lineHeight = 1.25.em)
    val railSide = railName.copy(fontWeight = FontWeight.SemiBold)
    val railNow = railSide.copy(color = c.accent)
    val end = base.copy(color = c.accent, fontWeight = FontWeight.SemiBold)
    /** On the paler of two large buttons. */
    val donePale = done.copy(color = c.ink)

    // The History screen (css/style.css, "history").
    val historyName = base.copy(fontSize = 22.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.01).em)
    /** The number of one of the three tiles stands in a line of 1.1 times its size, which is less than its letters need (`lineOf`). */
    val tileNumber = base.copy(fontSize = 22.sp, fontWeight = FontWeight.SemiBold, fontFeatureSettings = "tnum", lineHeight = 1.1.em)
    val tileNumberLit = tileNumber.copy(color = c.accent)
    val tileSays = base.copy(color = c.muted, fontSize = 10.5.sp, lineHeight = 1.3.em)
    val heatSince = base.copy(color = c.muted2, fontSize = 11.5.sp)
    val heatInARow = SpanStyle(color = c.accentDark, fontWeight = FontWeight.SemiBold)
    val heatSmall = base.copy(color = c.muted, fontSize = 9.5.sp)
    val heatWeekday = heatSmall.copy(textAlign = TextAlign.Center)
    val heatMonth = base.copy(color = c.muted, fontSize = 9.sp, fontWeight = FontWeight.SemiBold)
    val listName = base.copy(color = c.muted2, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
    val monthName = base.copy(color = c.muted, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
    val dayName = base.copy(fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
    val dayMeta = base.copy(color = c.muted, fontSize = 11.sp)
    val dayChip = base.copy(color = c.accent, fontSize = 10.5.sp, fontWeight = FontWeight.SemiBold)
    val sectionName = base.copy(color = c.muted, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.02.em)
    val rowName = base.copy(fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
    val rowDetail = base.copy(color = c.muted, fontSize = 10.5.sp)
    val rowWeight = rowName.copy(fontFeatureSettings = "tnum", textAlign = TextAlign.End)
    private val delta = base.copy(fontSize = 9.5.sp, fontWeight = FontWeight.SemiBold, fontFeatureSettings = "tnum")
    val deltaUp = delta.copy(color = c.accent)
    val deltaDown = delta.copy(color = c.danger)
    val deltaFlat = delta.copy(color = c.muted)
    val nothing = base.copy(color = c.muted2, fontSize = 14.sp, textAlign = TextAlign.Center)
    val nothingSmall = nothing.copy(fontSize = 12.5.sp)
    val strong = SpanStyle(fontWeight = FontWeight.SemiBold)

    // The sheet of an exercise.
    val sheetChip = base.copy(color = c.accentDark, fontSize = 10.5.sp, fontWeight = FontWeight.SemiBold)
    val sheetName = base.copy(fontSize = 19.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.01).em)
    val sheetAbout = base.copy(color = c.muted2, fontSize = 11.5.sp)
    val sheetTotal = base.copy(fontSize = 16.sp, fontWeight = FontWeight.SemiBold, fontFeatureSettings = "tnum", textAlign = TextAlign.Center)
    val sheetTotalSays = base.copy(color = c.muted, fontSize = 9.5.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.1.em, textAlign = TextAlign.Center)
    val sheetSets = base.copy(color = c.muted2, fontSize = 11.sp, fontFeatureSettings = "tnum")
    val sheetSetsStrong = SpanStyle(color = c.ink, fontWeight = FontWeight.SemiBold)
    val sheetBarSays = base.copy(color = c.muted, fontSize = 9.5.sp, fontFeatureSettings = "tnum")
    val sheetBarSaysNow = sheetBarSays.copy(color = c.accentDark, fontWeight = FontWeight.SemiBold)
    val sheetBarMonth = base.copy(color = c.muted, fontSize = 9.sp)
    val sheetOpen = base.copy(color = c.doneInk, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)

    // Settings (css/style.css, "settings").
    val settingsName = base.copy(fontSize = 21.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.01).em)
    val settingsPart = base.copy(color = c.muted, fontSize = 10.5.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.12.em)
    val settingsRow = base.copy(fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
    val settingsRowDanger = settingsRow.copy(color = c.danger)
    val settingsVersion = settingsRow.copy(fontFeatureSettings = "tnum")
    val settingsHelp = base.copy(color = c.muted, fontSize = 10.5.sp, lineHeight = 1.35.em)
    val settingsValue = base.copy(color = c.muted, fontSize = 11.5.sp, fontFeatureSettings = "tnum")
    val settingsTheme = base.copy(color = c.muted2, fontSize = 12.sp, textAlign = TextAlign.Center)
    val settingsThemeOn = settingsTheme.copy(color = c.ink, fontWeight = FontWeight.SemiBold)
    val settingsNote = base.copy(color = c.muted2, fontSize = 11.5.sp, lineHeight = 1.5.em)
    val pill = base.copy(color = c.muted2, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
    val pillOn = pill.copy(color = c.accent)
    val pillOnTint = pill.copy(color = c.accentDark)

    // Sync, there (css/style.css, "gist sync").
    val syncNumber = base.copy(color = c.accentDark, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
    val syncStrong = SpanStyle(color = c.ink, fontWeight = FontWeight.SemiBold)
    val syncFine = base.copy(color = c.muted, fontSize = 10.5.sp)
    /** In the field for a token, while nothing stands in it. The browser writes what is typed there as large. */
    val syncAsks = base.copy(color = c.muted, fontSize = 16.sp, lineHeight = 1.4.em)
    val syncDevices = base.copy(color = c.muted, fontSize = 11.sp)
    val syncGist = SpanStyle(color = c.accentDark)

    // A question that Settings ask, which is v2's own: what is asked, and what there is to know. Its lines are whole points high, so that a question of any length is as high on every screen.
    val questionAsks = base.copy(fontSize = 15.5.sp, fontWeight = FontWeight.SemiBold, lineHeight = 21.sp)
    val questionSays = base.copy(color = c.muted2, fontSize = 13.sp, lineHeight = 19.sp)

    // The keypad, which is v2's own. Its texts are the player's in kind: the question as the
    // line under a name, the number as a number that counts, OK as the large button.
    val keypadTitle = base.copy(color = c.muted2, fontSize = 13.sp, lineHeight = 1.35.em, textAlign = TextAlign.Center)
    val keypadNumber = base.copy(fontSize = 32.sp, fontWeight = FontWeight.SemiBold, fontFeatureSettings = "tnum", lineHeight = 1.2.em)
    /** The stored weight, before a key was taken: on the soft tint, as the weight in the player. */
    val keypadNumberWhole = keypadNumber.copy(color = c.accentDark)
    val keypadUnit = base.copy(color = c.muted2, fontWeight = FontWeight.SemiBold)
    val keypadKey = base.copy(fontSize = 23.sp, fontFeatureSettings = "tnum", lineHeight = 1.2.em, textAlign = TextAlign.Center)
    val keypadKeyDim = keypadKey.copy(color = c.keyDim)

    // The two answers under a question: the one that leaves everything as it is, the one that does it, and that where it takes something away.
    val answer = base.copy(fontSize = 15.5.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
    val answerDoes = answer.copy(color = c.doneInk)
    val answerTakesAway = answer.copy(color = c.dangerInk)
}

/** Everything a composable needs to draw itself in the theme and at the width of the moment. */
internal class Look(val c: Palette, val type: Type, val sizes: Sizes, val calm: Boolean)
