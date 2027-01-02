package exercises.app

import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.platform.Font
import androidx.compose.ui.unit.dp
import exercises.core.App
import exercises.core.Bar
import exercises.core.PlayerState
import exercises.core.RoutinePage
import exercises.core.RoutineState
import exercises.core.Screens
import exercises.core.ScreensState
import exercises.core.SeriesPage
import exercises.core.Theme
import exercises.core.ViewerState
import exercises.core.json.Js
import exercises.platform.BrowserPage
import exercises.platform.Files
import exercises.platform.Shell
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

/**
 * The app's own font, from the files of the build. A canvas has no fonts of
 * its own, and the app asks nobody else for one.
 */
private suspend fun loadFonts(): FontFamily {
    val before = Shell.sinceStartMs()
    val regular = Shell.fontUrl(400).takeIf { it.isNotEmpty() }?.let { Files.bytes(it) }
    val semiBold = Shell.fontUrl(600).takeIf { it.isNotEmpty() }?.let { Files.bytes(it) }
    if (regular == null || semiBold == null) {
        Shell.report("app.fontError", "\"${(Files.lastFailure ?: "the build names no font").replace('"', '\'')}\"")
        return FontFamily.Default
    }
    Letters.areIn(regular, semiBold)
    val family = FontFamily(
        Font("Inter-Regular", regular, FontWeight.Normal),
        Font("Inter-SemiBold", semiBold, FontWeight.SemiBold),
    )
    Shell.report("app.fontMs", (Shell.sinceStartMs() - before).roundToInt().toString())
    return family
}

/**
 * The moments of a start, in milliseconds since the page began to load, for
 * the Diagnostics screen: when the font was asked for and when it was in,
 * when the first screen was composed, when it was drawn, and when the frame
 * after that began. A phone's report then says which step its start waits for.
 */
private class StartMarks {
    var asked = 0.0
    var fonts = 0.0
    var composed = 0.0
    var drawn = 0.0

    fun report(frame: Double) {
        fun whole(ms: Double) = ms.roundToInt()
        Shell.report(
            "app.start",
            "{\"fontsAsked\":${whole(asked)},\"fonts\":${whole(fonts)},\"composed\":${whole(composed)},\"drawn\":${whole(drawn)},\"frame\":${whole(frame)}}",
        )
    }
}

/** Everything on the app's part of the page: the screen that shows, over it the bar at the foot, the sheet of an exercise or the player, and the message. */
@Composable
internal fun Root(session: Session) {
    // Nothing is drawn until the font is in. The shell's splash is on the screen meanwhile.
    var loaded by remember { mutableStateOf<FontFamily?>(null) }
    val start = remember { StartMarks() }
    LaunchedEffect(Unit) {
        start.asked = Shell.sinceStartMs()
        val family = loadFonts()
        start.fonts = Shell.sinceStartMs()
        loaded = family
    }
    val family = loaded ?: return
    SideEffect { if (start.composed == 0.0) start.composed = Shell.sinceStartMs() }

    val app = session.app
    val shown = app.screens.state.collectAsState()
    val where by shown
    val revision by app.store.revision.collectAsState()
    val writes by app.store.writes.collectAsState()
    val failed by app.store.failedWrites.collectAsState()
    val message by app.toast.state.collectAsState()
    // The player's state changes four times a second while a countdown runs.
    // Only the player reads all of it. What is read here changes at a tap.
    val playing = app.player.state.collectAsState()
    val playerOpen by remember { derivedStateOf { playing.value != null } }
    // So does the routine's, and so does its page. Only the Routine screen reads all of that.
    val live = app.routine.state.collectAsState()
    val routine = app.routine.page.collectAsState()
    val counting by remember { derivedStateOf { playing.value?.timer?.running == true || live.value?.running == true } }
    // What the bar at the foot holds follows from the screen that shows and from the série that is live, if one is.
    val bar by remember { derivedStateOf { barOf(app, shown.value, live.value) } }
    val history = app.history.page.collectAsState()
    val sheet = app.history.sheet.collectAsState()
    val sheetOpen by remember { derivedStateOf { sheet.value != null } }
    // The viewer's state changes at every frame while a finger moves the figure. Only the viewer reads all of it.
    val viewing = app.viewer.state.collectAsState()
    val viewerOpen by remember { derivedStateOf { viewing.value != null } }
    // The keypad's state changes at every key. Only the keypad reads all of it.
    val asking = app.keypad.state.collectAsState()
    val keypadOpen by remember { derivedStateOf { asking.value != null } }
    val question = app.settings.questions.state.collectAsState()
    val questionOpen by remember { derivedStateOf { question.value != null } }
    val finding = app.palette.state.collectAsState()
    val paletteOpen by remember { derivedStateOf { finding.value != null } }

    // "light" and "dark" are choices. Anything else that is stored follows the device.
    val theme = remember(writes) { Js.str(app.theme.current()) }
    val dark = when (theme) {
        Theme.DARK -> true
        Theme.LIGHT -> false
        else -> isSystemInDarkTheme()
    }
    val c = if (dark) Dark else Light
    val type = remember(family, c) { Type(family, c) }
    val density = LocalDensity.current.density

    // The first frame is drawn. What it left out comes now: the tab bar's shadow.
    var settled by remember { mutableStateOf(false) }

    val scope = rememberCoroutineScope()
    LaunchedEffect(Unit) {
        // The Diagnostics screen has a button for this.
        Shell.offer("Scroll test") { scope.launch { session.scrollTest(density) } }
        // The first frame with the real screen on it: the shell takes its splash away.
        withFrameNanos { }
        start.report(frame = Shell.sinceStartMs())
        settled = true
        Shell.report("app.density", "{\"compose\":$density,\"devicePixelRatio\":${BrowserPage.pixelRatio()}}")
        Shell.ready()
    }
    LaunchedEffect(session.thumbs) { session.thumbs.serve() }
    LaunchedEffect(session.figures) { session.figures.serve() }
    HeldFigures(session, playing, viewing, live, routine)
    // The shell's own bar wears the theme that is chosen here.
    LaunchedEffect(theme) { Shell.look(theme) }
    LaunchedEffect(failed.size) { session.reportData() }
    // From the first change on there is something to lose.
    LaunchedEffect(revision > 0) { if (revision > 0) Shell.persist() }

    BoxWithConstraints(
        Modifier
            .fillMaxSize().background(c.bg)
            .drawWithContent {
                drawContent()
                if (start.drawn == 0.0) start.drawn = Shell.sinceStartMs()
            }
            // Every finger is heard here before anything on the screen hears of it (Fingers).
            .pointerInput(session.fingers) { session.fingers.listen(this) },
    ) {
        val sizes = remember(maxWidth) { Sizes(maxWidth) }
        // Asked again when the window changes: turning a phone moves the strip it keeps for itself.
        val safeBottom = remember(maxWidth, maxHeight) { BrowserPage.safeBottom() }.dp
        // A phone on its side keeps a part of the right edge. The viewer's cross stands clear of it.
        val crossRight = remember(maxWidth, maxHeight) { crossFromRight(BrowserPage.safeRight().dp) }
        SideEffect { session.fingers.crossRight = crossRight }
        val calm = remember(maxWidth, maxHeight, where, message) { BrowserPage.reducedMotion() }
        val look = remember(c, type, sizes, calm) { Look(c, type, sizes, calm) }
        val width = maxWidth
        val height = maxHeight
        // The viewer's window is the app's part of the page, and its places are counted from that part's corner.
        LaunchedEffect(width, height) { app.viewer.window(width.value.toDouble(), height.value.toDouble()) }

        // While the player is open, the sheet of an exercise, the list to find things in or a question, a screen reader is told of that alone.
        Box(if (playerOpen || sheetOpen || paletteOpen || questionOpen) Modifier.fillMaxSize().clearAndSetSemantics { } else Modifier.fillMaxSize()) {
            when (where.tab) {
                Screens.EXERCISES -> ExercisesScreen(session, where, asked = Triple(revision, writes, session.today), look = look, safeBottom = safeBottom)
                Screens.ROUTINE -> RoutineScreen(session, routine, look, width = width, height = height, safeBottom = safeBottom)
                else -> HistoryScreen(session, history, look, width = width, safeBottom = safeBottom)
            }
            BottomBar(
                bar, session, look, shadow = settled,
                Modifier.align(Alignment.BottomCenter).padding(bottom = sizes.tabsBottom(safeBottom)).onGloballyPositioned { session.barAt = it.boundsInRoot() },
            )
        }
        // While a figure is on a screen of its own, a screen reader is told of that screen alone.
        Box(if (viewerOpen || questionOpen) Modifier.fillMaxSize().clearAndSetSemantics { } else Modifier.fillMaxSize()) {
            // And while a weight is asked for, of the question alone.
            Box(if (keypadOpen) Modifier.fillMaxSize().clearAndSetSemantics { } else Modifier.fillMaxSize()) {
                // One of the three at a time: "Open exercise" closes the sheet and opens the player, and so does an exercise that was found.
                SheetLayer(session, sheet, look, height = height)
                PaletteLayer(session, finding, look, height = height)
                PlayerLayer(session, playing, look, width = width, height = height, safeBottom = safeBottom)
                // The message stands over them as well, as in the classic app.
                ToastView(
                    message, look, still = look.calm || counting,
                    Modifier.align(Alignment.BottomCenter).padding(bottom = sizes.toastBottom(safeBottom)).onGloballyPositioned { session.messageAt = it.boundsInRoot() },
                    onOver = app.toast::over, onUndo = app.toast::undo,
                )
            }
            // The keypad lies over the player and over the message: the classic app's question
            // is the browser's own and lies over its whole page, which takes nothing meanwhile.
            KeypadLayer(session, asking, look, width = width, height = height, safeBottom = safeBottom)
        }
        // The figure on a screen of its own lies over everything, the message included, as in the classic app.
        ViewerLayer(session, viewing, look, crossRight)
        // A question that Settings ask is asked with nothing of the above open.
        QuestionLayer(session, question, look, width = width, height = height)
    }
}

/**
 * What the bar at the foot holds. The core works it out from its own state
 * when it is asked, so it is asked again whenever one of the two changes
 * that it follows from.
 */
@Suppress("UNUSED_PARAMETER")
private fun barOf(app: App, shown: ScreensState, live: RoutineState?): Bar = app.screens.bar()

/**
 * Says which figures are held at their full size: the one that is on a
 * screen of its own, the one the player or the routine shows, and the ones a
 * tap or the end of a hold may bring on next. Everything else is let go, and
 * with nothing open nothing is held.
 */
@Composable
private fun HeldFigures(
    session: Session, playing: State<PlayerState?>, viewing: State<ViewerState?>, live: State<RoutineState?>, routine: State<RoutinePage?>,
) {
    val wanted by remember {
        derivedStateOf {
            val player = playing.value
            // A série that goes on under another screen shows no figure.
            val hold = live.value?.takeIf { routine.value is SeriesPage }
            val slots = hold?.series?.slots.orEmpty().map { it.ex }
            val at = hold?.slotIndex ?: 0
            listOfNotNull(
                viewing.value?.exercise?.id,
                player?.list?.getOrNull(player.index),
                player?.list?.getOrNull(player.index + 1),
                player?.list?.getOrNull(player.index - 1),
                // An exercise with two sides is two holds with one figure: the one after it is the one that is not here yet.
                slots.getOrNull(at),
                slots.drop(at).firstOrNull { it != slots[at] },
                slots.take(at).lastOrNull { it != slots[at] },
            ).distinct()
        }
    }
    LaunchedEffect(wanted) { session.figures.wants(wanted) }
}
