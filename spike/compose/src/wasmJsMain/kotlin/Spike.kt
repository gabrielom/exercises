package spike.compose

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.scrollBy
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyGridState
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.TextFieldBuffer
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.clearText
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.decodeToImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.platform.Font
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import spike.platform.afterPendingInput
import spike.platform.chime
import spike.platform.fetchBytes
import spike.platform.figureBase
import spike.platform.figureNames
import spike.platform.fontUrl
import spike.platform.nowMs
import spike.platform.pixelRatio
import spike.platform.primeAudio
import spike.platform.releaseWakeLock
import spike.platform.requestWakeLock
import spike.platform.shellPersist
import spike.platform.shellQuiet
import spike.platform.shellReady
import spike.platform.shellReport
import spike.platform.thumbBase
import spike.platform.thumbNames
import kotlin.math.ceil
import kotlin.math.roundToInt

// The classic app's "Minimal sage" colours (css/style.css).
private class Palette(
    val bg: Color, val card: Color, val ink: Color, val muted: Color, val line: Color,
    val accent: Color, val accentDark: Color, val accentSoft: Color, val panel: Color,
)

private val Light = Palette(
    bg = Color(0xFFF6F6F1), card = Color(0xFFFDFDF9), ink = Color(0xFF26271F), muted = Color(0xFF83857A),
    line = Color(0xFFE3E4D8), accent = Color(0xFF5C7A52), accentDark = Color(0xFF4C6A44),
    accentSoft = Color(0xFFE8EEE0), panel = Color(0xFFEAEEE2),
)

private val Dark = Palette(
    bg = Color(0xFF1B1C16), card = Color(0xFF24251D), ink = Color(0xFFF3F3EC), muted = Color(0xFF9FA193),
    line = Color(0xFF303128), accent = Color(0xFF5C7A52), accentDark = Color(0xFFAEC49F),
    accentSoft = Color(0xFF2A3124), panel = Color(0xFF23261D),
)

/**
 * Pictures decoded so far, and what decoding them cost.
 *
 * The grid shows thumbnails: a figure at full size is 768 pixels square and
 * 2.3 MB once decoded, and milestone 0 measured 250 MiB for the 122 of them.
 * Only the exercise that is open has its figure at full size.
 */
private class FigureStore(
    private val figureBase: String,
    private val thumbBase: String,
    private val thumbs: Set<String>,
) {
    /** The grid's pictures, by figure name: the thumbnail where the release lists one, else the figure itself. */
    val images = mutableStateMapOf<String, ImageBitmap>()

    /** The figure of the exercise that is open, at full size. One at a time. */
    var full by mutableStateOf<Pair<String, ImageBitmap>?>(null)
        private set
    private var wanted: String? = null
    private val loading = HashSet<String>()
    var fetchMs = 0.0
    var decodeMs = 0.0
    var pixels = 0L
    var failed = 0
    var thumbnails = 0
    var transparentCorners = 0

    suspend fun load(name: String) {
        if (name in images || !loading.add(name)) return
        try {
            val small = name in thumbs
            val t0 = nowMs()
            val bytes = fetchBytes((if (small) thumbBase else figureBase) + name)
            val t1 = nowMs()
            val bitmap = bytes.decodeToImageBitmap()
            // Reading one pixel makes sure the picture really is decoded, and the
            // alpha of a corner says whether transparency survived the decoder.
            val corner = IntArray(1)
            bitmap.readPixels(corner, startX = 0, startY = 0, width = 1, height = 1)
            val t2 = nowMs()
            fetchMs += t1 - t0
            decodeMs += t2 - t1
            pixels += bitmap.width.toLong() * bitmap.height
            if (corner[0] ushr 24 == 0) transparentCorners++
            if (small) thumbnails++
            images[name] = bitmap
        } catch (e: CancellationException) {
            throw e                                  // the tile scrolled away: not a failure
        } catch (e: Throwable) {
            failed++
        } finally {
            loading.remove(name)
        }
    }

    /** Loads the figure of the exercise that is being opened, and lets go of the one before. */
    suspend fun open(name: String) {
        wanted = name
        if (full?.first == name) return
        full = null
        try {
            val t0 = nowMs()
            val bitmap = fetchBytes(figureBase + name).decodeToImageBitmap()
            // Another exercise may have been opened while this one was decoding.
            if (wanted == name) {
                full = name to bitmap
                shellReport("figure", "{\"ms\":${(nowMs() - t0).roundToInt()},\"width\":${bitmap.width},\"height\":${bitmap.height}}")
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            failed++
        }
    }

    fun close() {
        wanted = null
        full = null
    }

    fun report(listed: Int, wallMs: Double? = null) {
        shellReport(
            "figures",
            "{\"listed\":$listed,\"decoded\":${images.size},\"thumbnails\":$thumbnails,\"failed\":$failed," +
                "\"fetchMs\":${fetchMs.roundToInt()},\"decodeMs\":${decodeMs.roundToInt()}," +
                "\"decodedBytes\":${pixels * 4},\"transparentCorners\":$transparentCorners" +
                (if (wallMs != null) ",\"loadAllMs\":${wallMs.roundToInt()}" else "") + "}",
        )
    }
}

/** Digits only, and at most four of them: what a count of repetitions can be. */
private object Digits : InputTransformation {
    override fun TextFieldBuffer.transformInput() {
        // Anything else is taken out and the digits around it stay. Keys pressed
        // within one frame arrive here as one change, so giving the whole change
        // back would also lose the digits that came with a wrong key.
        var i = length
        while (i-- > 0) {
            if (charAt(i) !in '0'..'9') replace(i, i + 1, "")
        }
        if (length > 4) replace(4, length, "")
    }
}

private suspend fun loadFontFamily(): FontFamily? {
    val regular = fontUrl(400)
    val semiBold = fontUrl(600)
    if (regular.isEmpty() || semiBold.isEmpty()) return null
    val t0 = nowMs()
    val family = FontFamily(
        Font("Inter-Regular", fetchBytes(regular), FontWeight.Normal),
        Font("Inter-SemiBold", fetchBytes(semiBold), FontWeight.SemiBold),
    )
    shellReport("app.fontMs", (nowMs() - t0).roundToInt().toString())
    return family
}

@Composable
fun Spike() {
    // Nothing is drawn until the font is in: a canvas has no fonts of its own,
    // and the shell's splash is still on screen meanwhile.
    var fontsTried by remember { mutableStateOf(false) }
    var family by remember { mutableStateOf<FontFamily?>(null) }
    LaunchedEffect(Unit) {
        family = try {
            loadFontFamily()
        } catch (e: Throwable) {
            shellReport("app.fontError", "\"${e.message?.replace("\"", "'") ?: "unknown"}\"")
            null
        }
        fontsTried = true
    }
    if (!fontsTried) return

    val c = if (isSystemInDarkTheme()) Dark else Light
    val fontFamily = family ?: FontFamily.Default
    val body = TextStyle(color = c.ink, fontSize = 15.sp, fontFamily = fontFamily)
    val small = TextStyle(color = c.muted, fontSize = 12.sp, fontFamily = fontFamily)
    val strong = TextStyle(color = c.accentDark, fontSize = 14.sp, fontFamily = fontFamily, fontWeight = FontWeight.SemiBold)

    val names = remember { figureNames() }
    val store = remember { FigureStore(figureBase(), thumbBase(), thumbNames()) }
    val grid = rememberLazyGridState()
    val scope = rememberCoroutineScope()
    val density = LocalDensity.current.density

    val field = rememberTextFieldState()
    LaunchedEffect(field) {
        snapshotFlow { field.text.length }.collect { shellReport("text", "{\"typed\":$it}") }
    }
    var secondsLeft by remember { mutableStateOf<Int?>(null) }
    var busy by remember { mutableStateOf(false) }
    var status by remember { mutableStateOf("${names.size} figures") }
    var open by remember { mutableStateOf<String?>(null) }      // the exercise that is open, by its figure's name
    var logged by remember { mutableStateOf(0) }

    // The first frame with real content on it: tell the shell.
    LaunchedEffect(Unit) {
        // The shell starts a newer build under this one only when this says yes.
        shellQuiet { secondsLeft == null && !busy && open == null }
        withFrameNanos { }
        shellReport("app.density", "{\"compose\":$density,\"devicePixelRatio\":${pixelRatio()}}")
        shellReady()
    }

    // An exercise that is open has the screen to itself. The grid is not there
    // meanwhile, for a screen reader either, and keeps its place for the way back.
    val current = open
    if (current != null) {
        Player(
            name = current, store = store, c = c, body = body, small = small, strong = strong, logged = logged,
            onLog = { reps ->
                logged++
                // From the first set on there is something to lose.
                if (logged == 1) shellPersist()
                shellReport("logged", "{\"sets\":$logged,\"ex\":\"${current.substringBeforeLast('.')}\",\"v\":$reps}")
            },
            onClose = {
                open = null
                store.close()
            },
        )
        return
    }

    Column(Modifier.fillMaxSize().background(c.bg)) {
        Row(
            Modifier.fillMaxWidth().padding(start = 14.dp, end = 14.dp, top = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                Modifier.weight(1f).height(40.dp)
                    .clip(RoundedCornerShape(12.dp)).background(c.card)
                    .border(1.dp, c.line, RoundedCornerShape(12.dp))
                    .padding(horizontal = 12.dp),
                contentAlignment = Alignment.CenterStart,
            ) {
                if (field.text.isEmpty()) BasicText("Type here", style = body.copy(color = c.muted))
                BasicTextField(
                    state = field,
                    modifier = Modifier.fillMaxWidth(),
                    textStyle = body,
                    lineLimits = TextFieldLineLimits.SingleLine,
                    cursorBrush = SolidColor(c.accent),
                )
            }
            Pill(if (secondsLeft == null) "Timer 10 s" else "${secondsLeft} s", c, strong) {
                if (secondsLeft == null) {
                    // Inside the tap: browsers only start audio from a gesture.
                    val audio = primeAudio()
                    secondsLeft = 10
                    scope.launch {
                        doing("timer")
                        val lock = requestWakeLock()
                        val total = 10_000.0
                        val start = nowMs()
                        while (true) {
                            val left = total - (nowMs() - start)
                            if (left <= 0) break
                            secondsLeft = ceil(left / 1000).toInt()
                            // Never sleep past the end: "late" below is then the timer's own error.
                            delay(minOf(100.0, left).toLong().coerceAtLeast(1L))
                        }
                        val late = nowMs() - start - total
                        val rang = chime()
                        releaseWakeLock()
                        secondsLeft = null
                        shellReport(
                            "timer",
                            "{\"lateMs\":${late.roundToInt()},\"audioStarted\":$audio,\"chimePlayed\":$rang,\"wakeLock\":\"$lock\"}",
                        )
                        doing("")
                    }
                }
            }
        }
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Pill("Load all", c, strong) {
                if (!busy) {
                    busy = true
                    scope.launch {
                        doing("load all")
                        val t0 = nowMs()
                        var n = 0
                        for (name in names) {
                            store.load(name)
                            n++
                            status = "Decoding $n of ${names.size}"
                            if (n % 3 == 0) withFrameNanos { }   // let a frame through
                            if (n % 10 == 0) store.report(names.size)
                        }
                        val wall = nowMs() - t0
                        store.report(names.size, wall)
                        doing("")
                        status = "${store.images.size} decoded in ${(wall / 100).roundToInt() / 10.0} s"
                        busy = false
                    }
                }
            }
            Pill("Scroll test", c, strong) {
                if (!busy) {
                    busy = true
                    scope.launch {
                        status = "Scrolling…"
                        doing("scroll test")
                        val result = scrollTest(grid, density)
                        shellReport("scroll", result.json)
                        store.report(names.size)
                        doing("")
                        status = result.summary
                        busy = false
                    }
                }
            }
            BasicText(status, Modifier.weight(1f), style = small, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        LazyVerticalGrid(
            columns = GridCells.Adaptive(104.dp),
            modifier = Modifier.fillMaxSize(),
            state = grid,
            contentPadding = PaddingValues(start = 14.dp, top = 2.dp, end = 14.dp, bottom = 40.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            items(count = names.size, key = { names[it] }) { index ->
                // Not while a test is driving the grid.
                Tile(names[index], store, c, small) { if (!busy) open = names[index] }
            }
        }
    }
}

@Composable
private fun Pill(label: String, c: Palette, style: TextStyle, onClick: () -> Unit) {
    Box(
        Modifier.height(40.dp)
            .clip(RoundedCornerShape(20.dp)).background(c.accentSoft)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 14.dp),
        contentAlignment = Alignment.Center,
    ) {
        BasicText(label, style = style, maxLines = 1)
    }
}

@Composable
private fun Tile(name: String, store: FigureStore, c: Palette, label: TextStyle, onOpen: () -> Unit) {
    LaunchedEffect(name) { store.load(name) }
    val bitmap = store.images[name]
    // One button for a screen reader: the name below the picture is its label.
    Column(
        Modifier.fillMaxWidth()
            .clip(RoundedCornerShape(16.dp)).background(c.card)
            .border(1.dp, c.line, RoundedCornerShape(16.dp))
            .clickable(onClickLabel = "Open", role = Role.Button, onClick = onOpen)
            .padding(8.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        // The panel colour shows through a figure only if its transparency survived.
        Box(
            Modifier.fillMaxWidth().aspectRatio(1f).clip(RoundedCornerShape(12.dp)).background(c.panel),
            contentAlignment = Alignment.Center,
        ) {
            if (bitmap != null) {
                Image(bitmap, contentDescription = null, modifier = Modifier.fillMaxSize(), contentScale = ContentScale.Fit)
            }
        }
        Spacer(Modifier.height(6.dp))
        BasicText(
            name.substringBeforeLast('.').replace('-', ' '),
            style = label, maxLines = 1, overflow = TextOverflow.Ellipsis,
        )
    }
}

/**
 * One exercise, open: its figure at full size, a field for the repetitions and a
 * button that logs a set. The gate asks whether the number pad comes up for the
 * field, and whether VoiceOver can get here from the grid and log a set.
 * Nothing is stored: the preview writes none of the app's data.
 */
@Composable
private fun Player(
    name: String, store: FigureStore, c: Palette, body: TextStyle, small: TextStyle, strong: TextStyle,
    logged: Int, onLog: (Int) -> Unit, onClose: () -> Unit,
) {
    val title = name.substringBeforeLast('.').replace('-', ' ')
    val reps = rememberTextFieldState()
    LaunchedEffect(name) { store.open(name) }
    // The thumbnail stands in until the figure is decoded.
    val full = store.full
    val bitmap = if (full != null && full.first == name) full.second else store.images[name]

    Column(Modifier.fillMaxSize().background(c.bg).padding(14.dp)) {
        Row(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Pill("Back", c, strong, onClose)
            BasicText(
                title,
                Modifier.weight(1f).semantics { heading() },
                style = body.copy(fontSize = 17.sp, fontWeight = FontWeight.SemiBold),
                maxLines = 1, overflow = TextOverflow.Ellipsis,
            )
        }
        Box(
            Modifier.fillMaxWidth().weight(1f).padding(vertical = 12.dp)
                .clip(RoundedCornerShape(16.dp)).background(c.panel),
            contentAlignment = Alignment.Center,
        ) {
            if (bitmap != null) {
                Image(
                    bitmap, contentDescription = "Figure: $title",
                    modifier = Modifier.fillMaxSize().padding(12.dp), contentScale = ContentScale.Fit,
                )
            }
        }
        Row(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                Modifier.width(96.dp).height(40.dp)
                    .clip(RoundedCornerShape(12.dp)).background(c.card)
                    .border(1.dp, c.line, RoundedCornerShape(12.dp))
                    .padding(horizontal = 12.dp),
                contentAlignment = Alignment.CenterStart,
            ) {
                // The hint is for the eye. A screen reader gets the field's own label.
                if (reps.text.isEmpty()) BasicText("Reps", Modifier.clearAndSetSemantics { }, style = body.copy(color = c.muted))
                BasicTextField(
                    state = reps,
                    modifier = Modifier.fillMaxWidth().semantics { contentDescription = "Reps" },
                    inputTransformation = Digits,
                    textStyle = body,
                    // Not KeyboardType.Number: Compose 1.13 writes that into the page as
                    // inputmode="number", which is not one of HTML's input modes (the word
                    // is "numeric"), so a phone would bring up its letters. Decimal becomes
                    // inputmode="decimal", the number pad with a decimal separator, and
                    // Digits lets nothing but digits through.
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    lineLimits = TextFieldLineLimits.SingleLine,
                    cursorBrush = SolidColor(c.accent),
                )
            }
            Pill("Log set", c, strong) {
                // Not read here and now: keys typed just before this tap may
                // not be in the field yet (see afterPendingInput).
                afterPendingInput {
                    val count = reps.text.toString().toIntOrNull()
                    if (count != null && count > 0) {
                        onLog(count)
                        reps.clearText()
                    }
                }
            }
            BasicText(
                when (logged) {
                    0 -> "No set yet"
                    1 -> "1 set logged"
                    else -> "$logged sets logged"
                },
                Modifier.weight(1f).semantics { liveRegion = LiveRegionMode.Polite },
                style = small, maxLines = 1, overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

/**
 * Says what is running. The shell keeps it across visits: a phone that runs out
 * of memory closes the page without a word, and the next visit can then tell
 * what the page was doing.
 */
private fun doing(what: String) = shellReport("doing", "\"$what\"")

private class ScrollResult(val json: String, val summary: String)

/**
 * Scrolls the grid to the end and back at a steady speed, and records the time
 * between frames on the way. The gate after milestone 2 asks for 95% of frames
 * within 16.7 ms.
 */
private suspend fun scrollTest(grid: LazyGridState, density: Float): ScrollResult {
    val gaps = ArrayList<Double>(2048)
    val speed = 1500f * density                 // pixels a second: a brisk flick
    val started = nowMs()
    grid.scrollToItem(0)
    var last = withFrameNanos { it }
    for (direction in listOf(1f, -1f)) {
        while (if (direction > 0) grid.canScrollForward else grid.canScrollBackward) {
            val now = withFrameNanos { it }
            val seconds = (now - last) / 1_000_000_000.0
            last = now
            gaps += seconds * 1000
            grid.scrollBy(direction * speed * seconds.coerceAtMost(0.05).toFloat())
            if (nowMs() - started > 30_000) break
        }
    }
    val sorted = gaps.sorted()
    if (sorted.isEmpty()) return ScrollResult("{\"frames\":0}", "Nothing to scroll")
    fun at(share: Double) = sorted[((sorted.size - 1) * share).roundToInt()]
    fun tenth(x: Double) = (x * 10).roundToInt() / 10.0
    val within = sorted.count { it <= 16.7 + 0.5 }.toDouble() / sorted.size
    val percent = (within * 1000).roundToInt() / 10.0
    val json = "{\"frames\":${sorted.size},\"seconds\":${tenth((nowMs() - started) / 1000)}," +
        "\"within16_7\":$percent,\"p50\":${tenth(at(0.5))},\"p95\":${tenth(at(0.95))},\"max\":${tenth(sorted.last())}}"
    // Short enough for the status line on a phone; the full numbers are in the report.
    return ScrollResult(json, "${percent.roundToInt()}% in 16.7 ms · p95 ${at(0.95).roundToInt()} ms")
}
