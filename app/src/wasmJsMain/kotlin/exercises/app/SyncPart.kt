package exercises.app

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.InlineTextContent
import androidx.compose.foundation.text.appendInlineContent
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.Placeholder
import androidx.compose.ui.text.PlaceholderVerticalAlign
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.round
import androidx.compose.ui.unit.sp
import androidx.compose.ui.unit.toSize
import exercises.core.NoSync
import exercises.core.Settings
import exercises.core.SettingsWords
import exercises.core.SyncCard
import exercises.core.SyncSetup
import exercises.core.SyncStatus
import exercises.core.SyncWork
import exercises.platform.BrowserField
import exercises.platform.BrowserText
import exercises.platform.OverTheCanvas
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

// Sync, the first part of Settings: how to begin on a device that does not
// sync, and on one that does when it last did, with which others, and the
// code that one more device needs to join. What stands there and what its
// buttons do is the core's (SyncCard, Settings). This file draws it after the
// classic app's (css/style.css, "gist sync").
//
// Two things on it are the browser's own and lie over what is drawn here: the
// field for a token, so that it can be pasted and filled in as anywhere else
// on the device, and the setup code, so that it can be selected
// (OverTheCanvas in platform/).

/**
 * What stands in the card.
 *
 * @param foot so much at the foot of the window lies under the bar there
 */
@Composable
internal fun SyncPart(session: Session, sync: SyncCard, look: Look, foot: Dp) {
    val settings = session.app.settings
    val work by settings.work.collectAsState()
    Column(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 13.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
        when (sync) {
            is NoSync -> Note(SettingsWords.NO_SYNC, look)
            is SyncSetup -> HowToBegin(session, sync, work, look, foot)
            is SyncStatus -> HowItStands(session, sync, work, look)
        }
    }
}

@Composable
private fun Note(words: String, look: Look) = BasicText(words, Modifier.eachLineOf(look.type.settingsNote.line), style = look.type.settingsNote)

@Composable
private fun Fine(words: String, look: Look) = BasicText(words, Modifier.eachLineOf(look.type.syncFine.line), style = look.type.syncFine)

@Composable
private fun Pills(content: @Composable () -> Unit) = InLines(across = 8.dp, down = 8.dp, Modifier.fillMaxWidth().padding(top = 2.dp), content = content)

// ————— a device that does not sync —————

@Composable
private fun HowToBegin(session: Session, sync: SyncSetup, work: SyncWork?, look: Look, foot: Dp) {
    val settings = session.app.settings
    if (sync.classicSyncs) {
        val joining = work == SyncWork.JOINING
        Note(SettingsWords.CLASSIC_SYNCS, look)
        Pills { Pill(if (joining) SettingsWords.JOINING else SettingsWords.JOIN, look, PillOn.TINT, idle = joining) { settings.join() } }
    }
    Steps(look)
    TokenAndConnect(session, connecting = work == SyncWork.CONNECTING, look, foot)
    Fine(SettingsWords.WHERE_IT_GOES, look)
}

/**
 * How to begin, step by step, each behind its number.
 *
 * The words of a step stand on the line of its number, which is larger and so
 * begins a little higher. How much higher is no whole number of pixels, and
 * neither is a line of the words, and down the card that adds up. So every
 * step stands where a browser puts it, to the nearest pixel.
 */
@Composable
private fun Steps(look: Look) {
    val style = look.type.settingsNote
    // The pieces of a step are in turn plain and bold.
    val steps = remember(look.type) {
        SettingsWords.STEPS.map { step ->
            buildAnnotatedString { step.forEachIndexed { at, piece -> if (at % 2 == 0) append(piece) else withStyle(look.type.syncStrong) { append(piece) } } }
        }
    }
    Layout({
        steps.forEachIndexed { at, words ->
            BasicText((at + 1).toString(), style = look.type.syncNumber)
            BasicText(words, style = style)
        }
    }) { parts, constraints ->
        val across = 28.dp.roundToPx()
        val lower = 1.3.dp.toPx()
        val line = style.line.toPx()
        var down = 0f
        val placed = parts.chunked(2) { (number, words) ->
            val step = Triple(down, number.measure(Constraints()), words.measure(Constraints(maxWidth = constraints.maxWidth - across)))
            // Beside words of one line the number is the higher of the two.
            down += maxOf(look.type.syncNumber.line.toPx(), lower + (step.third.height / line).roundToInt() * line) + 7.dp.toPx()
            step
        }
        layout(constraints.maxWidth, (down - 7.dp.toPx()).roundToInt()) {
            for ((top, number, words) in placed) {
                number.place(0, top.roundToInt())
                words.place(across, (top + lower).roundToInt())
            }
        }
    }
}

/** The field for a token or a setup code. It is the browser's, and says what the app has to know of it. */
private class Token(private val session: Session, private val scope: CoroutineScope) {
    /** Nothing stands in it, so the app writes into it what it is for. */
    var empty by mutableStateOf(true)
        private set

    /** What is typed goes into it, which the line around it shows. */
    var listens by mutableStateOf(false)
        private set

    /** Where it stands on the page, and it with some of the page above it and with the room that the bar at the foot takes below it. */
    val place = BringIntoViewRequester()
    var around = Rect.Zero

    val field = BrowserField(PAGE, SettingsWords.ASKS_FOR, secret = true, "padding:0 13px;font-size:16px", onText = { typed() }, onKeyboard = { listens = it })

    private fun typed() {
        empty = field.text.isEmpty()
        session.typing = !empty
        // One can go on typing when the page has been scrolled on. A browser shows its own page there then, and knows nothing of this one.
        scope.launch { place.bringIntoView(around) }
    }
}

/** What was typed stays in the field where nothing came of it, and is gone with the field once the device is connected. */
@Composable
private fun TokenAndConnect(session: Session, connecting: Boolean, look: Look, foot: Dp) {
    val c = look.c
    val scope = rememberCoroutineScope()
    val token = remember { Token(session, scope) }
    DisposableEffect(token) { onDispose { session.typing = false } }
    // As high as its letters with 9 above and below them, and the line around it.
    val high = 42.4.dp
    val density = LocalDensity.current
    SideEffect { token.around = with(density) { Rect(0f, -12.dp.toPx(), 1f, (high + foot).toPx()) } }
    Row(Modifier.height(high), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Box(
            Modifier.weight(1f).fillMaxHeight().bringIntoViewRequester(token.place).drawBehind {
                // The line that shows where one types reaches a point further out than the field, as CSS's outline does there.
                val out = if (token.listens) 1.dp.toPx() else 0f
                val line = if (token.listens) 2.dp.toPx() else border(1.dp)
                drawField(if (token.listens) c.accent else c.lineStrong, 10.dp.toPx() + out, Offset(-out, -out), Size(size.width + 2 * out, size.height + 2 * out))
                drawField(c.bg, 10.dp.toPx() + out - line, Offset(line - out, line - out), Size(size.width - 2 * (line - out), size.height - 2 * (line - out)))
            },
            contentAlignment = Alignment.CenterStart,
        ) {
            // The browser's field says what it is for by itself, to whoever is told and does not see.
            if (token.empty) {
                BasicText(
                    SettingsWords.ASKS_FOR, Modifier.padding(horizontal = 13.dp).clearAndSetSemantics { },
                    style = look.type.syncAsks, softWrap = false, maxLines = 1,
                )
            }
            Laid(token.field, session, Modifier.fillMaxSize())
        }
        Pill(if (connecting) SettingsWords.CONNECTING else SettingsWords.CONNECT, look, PillOn.TINT, Modifier.fillMaxHeight(), idle = connecting) {
            session.app.settings.connect(token.field.text)
        }
    }
}

// ————— a device that syncs —————

@Composable
private fun HowItStands(session: Session, sync: SyncStatus, work: SyncWork?, look: Look) {
    val settings = session.app.settings
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
        Spacer(Modifier.size(8.dp).field(look.c.accent, 4.dp))
        BasicText(SettingsWords.SYNCED + sync.synced, Modifier.lineOf(look.type.settingsRow.line), style = look.type.settingsRow, maxLines = 1)
        // The names of the devices give way, not when it was.
        Box(Modifier.weight(1f), contentAlignment = Alignment.CenterEnd) {
            BasicText(sync.devices.joinToString(" · ") { it.name }, style = look.type.syncDevices, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
    WhichGist(sync.gist, look)
    Pills {
        val syncing = work == SyncWork.SYNCING
        Pill(
            if (syncing) SettingsWords.SYNCING else SettingsWords.SYNC_NOW, look, PillOn.TINT,
            sign = if (syncing) null else Icons.refresh, idle = syncing,
        ) { settings.syncNow() }
        Pill(if (sync.code == null) SettingsWords.SHOW_CODE else SettingsWords.HIDE_CODE, look, PillOn.LINE, sign = Icons.copy) { settings.toggleCode() }
        Pill(SettingsWords.DISCONNECT, look, PillOn.LINE) { settings.disconnect() }
    }
    sync.code?.let { SetupCode(session, settings, it, look) }
    Fine(SettingsWords.CODE_CARE, look)
}

/** In which gist. Its name stands among the words on a field of its own, which begins a little before it and ends as much behind it. */
@Composable
private fun WhichGist(gist: String, look: Look) {
    val style = look.type.settingsNote
    val words = remember(gist, look.type) {
        buildAnnotatedString {
            append(SettingsWords.GIST)
            appendInlineContent(ROOM, " ")
            withStyle(look.type.syncGist) { append(gist) }
            appendInlineContent(ROOM, " ")
            append(SettingsWords.GIST_HOLDS)
        }
    }
    // As high as the letters are and a point more above and below, which is less than the line is.
    val room = InlineTextContent(Placeholder(6.sp, (1.21f * style.fontSize.value + 2).sp, PlaceholderVerticalAlign.TextCenter)) { }
    var laid by remember { mutableStateOf<TextLayoutResult?>(null) }
    BasicText(
        words,
        Modifier.eachLineOf(style.line).drawBehind {
            val rooms = laid?.placeholderRects.orEmpty().filterNotNull()
            if (rooms.size == 2) {
                val (left, top) = rooms[0].topLeft.round()
                val (right, bottom) = rooms[1].bottomRight.round()
                drawField(look.c.accentSoft, 5.dp.toPx(), Offset(left.toFloat(), top.toFloat()), Size((right - left).toFloat(), (bottom - top).toFloat()))
            }
        },
        style = style, onTextLayout = { laid = it }, inlineContent = mapOf(ROOM to room),
    )
}

private const val ROOM = "room"

/** What another device needs to join. It is copied as it comes on, and it can be selected and copied by hand. */
@Composable
private fun SetupCode(session: Session, settings: Settings, code: String, look: Look) {
    val c = look.c
    val text = remember(code) { BrowserText(PAGE, code, "padding:9px 11px;font:12px/1.55 ui-monospace,SFMono-Regular,Menlo,monospace;word-break:break-all") }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Fine(SettingsWords.CODE_HELP, look)
        // As high as the browser needs it for the code, in letters that only the browser has.
        Laid(
            text, session,
            Modifier
                .lined(c.bg, c.lineStrong, 1.dp, 10.dp)
                .layout { measurable, constraints ->
                    val line = border(1.dp).roundToInt()
                    val width = constraints.maxWidth - 2 * line
                    val high = (text.heightAt(width / density.toDouble()) * density).roundToInt()
                    val inside = measurable.measure(constraints.copy(minWidth = width, maxWidth = width, minHeight = high, maxHeight = high))
                    layout(constraints.maxWidth, high + 2 * line) { inside.place(line, line) }
                },
        )
        Pills { Pill(SettingsWords.COPY, look, PillOn.TINT, sign = Icons.copy) { settings.copyCode() } }
    }
}

// ————— the browser's own —————

/** The element of the page that the app draws in, by its name. */
internal const val PAGE = "app"

/**
 * Keeps the place of an element of the page that lies over the canvas, and
 * keeps the element there while the page is scrolled. What is drawn over it,
 * which is the bar at the foot and the message, is cut out of it, and while a
 * question lies over the screen it is not there. It goes when this does.
 */
@Composable
private fun Laid(element: OverTheCanvas, session: Session, modifier: Modifier) {
    val density = LocalDensity.current.density
    val asked by session.app.settings.questions.state.collectAsState()
    val message by session.app.toast.state.collectAsState()
    val hidden = asked != null
    val covers = listOfNotNull(session.barAt, session.messageAt.takeIf { message != null })
    val place = remember(element) { Place(element) }
    SideEffect { place.put(hidden, covers, density) }
    DisposableEffect(element) { onDispose { element.remove() } }
    // Told in the frame that moves it, so that the element moves with what is drawn around it.
    Spacer(modifier.onGloballyPositioned { place.moved(Rect(it.positionInRoot(), it.size.toSize())) })
}

private class Place(private val element: OverTheCanvas) {
    private var at: Rect? = null
    private var hidden = false
    private var covers = emptyList<Rect>()
    private var density = 1f

    fun put(hidden: Boolean, covers: List<Rect>, density: Float) {
        this.hidden = hidden
        this.covers = covers
        this.density = density
        put()
    }

    fun moved(to: Rect) {
        at = to
        put()
    }

    private fun put() {
        val at = at
        if (at == null || hidden) return element.hide()
        fun points(pixels: Float) = pixels / density.toDouble()
        element.place(
            points(at.left), points(at.top), points(at.width), points(at.height),
            covers.map { OverTheCanvas.Cover(points(it.left), points(it.top), points(it.right), points(it.bottom)) },
        )
    }
}
