package exercises.app

import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.platform.Font
import androidx.compose.ui.unit.dp
import exercises.core.Screens
import exercises.core.Theme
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
    val family = FontFamily(
        Font("Inter-Regular", regular, FontWeight.Normal),
        Font("Inter-SemiBold", semiBold, FontWeight.SemiBold),
    )
    Shell.report("app.fontMs", (Shell.sinceStartMs() - before).roundToInt().toString())
    return family
}

/** Everything on the app's part of the page: the screen that shows, and over it the tab bar and the message. */
@Composable
internal fun Root(session: Session) {
    // Nothing is drawn until the font is in. The shell's splash is on the screen meanwhile.
    var loaded by remember { mutableStateOf<FontFamily?>(null) }
    LaunchedEffect(Unit) { loaded = loadFonts() }
    val family = loaded ?: return

    val app = session.app
    val where by app.screens.state.collectAsState()
    val revision by app.store.revision.collectAsState()
    val writes by app.store.writes.collectAsState()
    val failed by app.store.failedWrites.collectAsState()
    val message by app.toast.state.collectAsState()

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

    val scope = rememberCoroutineScope()
    LaunchedEffect(Unit) {
        // The Diagnostics screen has a button for this.
        Shell.offer("Scroll test") { scope.launch { session.scrollTest(density) } }
        // The first frame with the real screen on it: the shell takes its splash away.
        withFrameNanos { }
        Shell.report("app.density", "{\"compose\":$density,\"devicePixelRatio\":${BrowserPage.pixelRatio()}}")
        Shell.ready()
    }
    LaunchedEffect(session.thumbs) { session.thumbs.serve() }
    // The shell's own bar wears the theme that is chosen here.
    LaunchedEffect(theme) { Shell.look(theme) }
    LaunchedEffect(failed.size) { session.reportData() }
    // From the first change on there is something to lose.
    LaunchedEffect(revision > 0) { if (revision > 0) Shell.persist() }

    BoxWithConstraints(Modifier.fillMaxSize().background(c.bg)) {
        val sizes = remember(maxWidth) { Sizes(maxWidth) }
        // Asked again when the window changes: turning a phone moves the strip it keeps for itself.
        val safeBottom = remember(maxWidth, maxHeight) { BrowserPage.safeBottom() }.dp
        val calm = remember(maxWidth, maxHeight, where, message) { BrowserPage.reducedMotion() }
        val look = remember(c, type, sizes, calm) { Look(c, type, sizes, calm) }

        when (where.tab) {
            Screens.EXERCISES -> ExercisesScreen(session, where, asked = Triple(revision, writes, session.today), look = look, safeBottom = safeBottom)
            Screens.ROUTINE -> ComingScreen("Routine", look)
            else -> ComingScreen("History", look)
        }
        TabBar(
            where.tab, look,
            Modifier.align(Alignment.BottomCenter).padding(bottom = sizes.tabsBottom(safeBottom)),
        ) { if (!session.measuring) app.screens.show(it) }
        ToastView(
            message, look,
            Modifier.align(Alignment.BottomCenter).padding(bottom = sizes.toastBottom(safeBottom)),
            onOver = app.toast::over, onUndo = app.toast::undo,
        )
    }
}
