package exercises.app

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.PointerInputScope
import androidx.compose.ui.input.pointer.PointerType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.dialog
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import exercises.core.KeyPress
import exercises.core.Keys
import exercises.core.PaletteItem
import exercises.core.PaletteState
import exercises.core.PaletteWords
import exercises.core.Places
import exercises.core.Screens
import exercises.platform.BrowserField

// Whatever the app has, found by typing a few letters of its name: a card over
// the dimmed screen, with a field at its top and what fits under it. It is
// v2's own, and made for a keyboard. What is found, which line is chosen and
// where each of them leads is the core's (Palette). This file draws it.

/** The card is no wider than this, and stands this far from the edges of a window that is narrower. */
private val CARD = 560.dp
private val BESIDE = 12.dp
private val ROUND = 18.dp

/** How high the line of the field is. */
private val ASKED = 54.dp

/** How high a line of the list is, and the room above the first and below the last. */
private val LINE = 52.dp
private val EDGE = 6.dp

/** The list shows seven lines, and half of the next to say that there are more. */
private val SHOWN = EDGE + LINE * 7.5f

/** What the keys do stands under the list in a window that is as high as this. One as narrow as a phone is a phone's, which has none. */
private val ROOM_FOR_KEYS = 480.dp

/**
 * The list to find things in, where it is open. A tap on a line leads there,
 * and one beside the card closes it, as Escape and Back do. A screen reader is
 * told of it alone (Root sees to that).
 *
 * The card is as high when nothing is found as when everything is, so that
 * nothing jumps while someone types.
 *
 * @param finding the list as the core publishes it, null while it is closed
 */
@Composable
internal fun PaletteLayer(session: Session, finding: State<PaletteState?>, look: Look, height: Dp) {
    val state = finding.value ?: return
    val palette = session.app.palette
    val c = look.c
    val wide = look.sizes.wide
    val keys = wide && height >= ROOM_FOR_KEYS
    val line = with(LocalDensity.current) { border(1.dp).toDp() }
    Box(
        Modifier.fillMaxSize().background(c.dim).pointerInput(palette) { detectTapGestures { palette.close() } },
        contentAlignment = Alignment.TopCenter,
    ) {
        Column(
            Modifier
                .padding(start = BESIDE, end = BESIDE, top = if (wide) maxOf(BESIDE, height * 0.12f) else BESIDE, bottom = BESIDE)
                .widthIn(max = CARD).fillMaxWidth()
                .semantics {
                    dialog()
                    contentDescription = PaletteWords.ASK
                }
                .throwsShadow(c.cardShadow, 70.dp, 24.dp, ROUND)
                .lined(c.card, c.line, 1.dp, ROUND)
                // A tap on the card that no line of it takes is not beside it.
                .pointerInput(Unit) { detectTapGestures { } }
                .padding(line),
        ) {
            Asked(session, state.typed, look)
            Rule(line, look)
            // Where it is the last thing on the card, it ends above the card's round corners.
            Box(Modifier.fillMaxWidth().weight(1f, fill = false).padding(bottom = if (keys) 0.dp else EDGE).height(SHOWN), contentAlignment = Alignment.TopCenter) {
                Found(session, state, look, withKeys = wide)
                if (state.items.isEmpty()) BasicText(PaletteWords.NOTHING, Modifier.padding(top = 24.dp), style = look.type.findNothing)
            }
            if (keys) {
                Rule(line, look)
                WhatKeysDo(look)
            }
        }
    }
}

@Composable
private fun Rule(high: Dp, look: Look) = Spacer(Modifier.fillMaxWidth().height(high).drawBehind { drawRect(look.c.line) })

/**
 * The field, which is the browser's own (OverTheCanvas in platform/): all that
 * a device types by goes into it. The core is told what stands in it at every
 * change.
 *
 * It has the keyboard from its first frame on. Letters that were typed before
 * that, and after a click on the canvas has taken the keyboard from it, reach
 * the core as keys, and the field is given what the core has.
 */
@Composable
private fun Asked(session: Session, typed: String, look: Look) {
    val field = remember { Finder(session).field }
    SideEffect { if (field.text != typed) field.text = typed }
    Box(Modifier.fillMaxWidth().height(ASKED), contentAlignment = Alignment.CenterStart) {
        Spacer(Modifier.padding(start = 18.dp).size(19.dp).drawBehind { draw(Icons.find, look.c.muted2) })
        val words = Modifier.padding(start = 50.dp, end = 18.dp)
        // The browser's field says what it is for by itself, to whoever is told and does not see.
        if (typed.isEmpty()) {
            BasicText(PaletteWords.ASK, words.clearAndSetSemantics { }, style = look.type.findAsks, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Laid(field, words.fillMaxSize(), onThere = { field.focus() })
    }
}

private class Finder(session: Session) {
    val field: BrowserField = BrowserField(
        PAGE, PaletteWords.ASK, secret = false, "font-size:16px", onText = { session.app.palette.look(text()) }, onKeyboard = {},
        onKey = { key, held -> key in CHOOSE && session.key(KeyPress(key, held = held)) },
    )

    private fun text() = field.text

    private companion object {
        /** The keys that do something with the list while one types. All others are the field's. */
        val CHOOSE = setOf(Keys.UP, Keys.DOWN, Keys.ENTER)
    }
}

/** What a line is known by from one letter to the next. */
private fun keyOf(item: PaletteItem): String = item.exercise?.id ?: "${item.name} · ${item.about}"

/**
 * What fits, the best first, with a figure or the sign of the screen that it
 * leads to. One line is chosen, for Enter. The arrows move that, and the mouse
 * where it is moved.
 *
 * @param withKeys the chosen line shows that Enter goes there
 */
@Composable
private fun Found(session: Session, state: PaletteState, look: Look, withKeys: Boolean) {
    val place = rememberLazyListState()
    val mouse = remember { Mouse() }
    val density = LocalDensity.current
    // The chosen line is on the screen from the first frame with it on. What is found anew begins at its top.
    DisposableEffect(state) {
        val anew = state.typed != mouse.typed
        // What the mouse has chosen is under it, and stays there.
        if (anew || state.chosen != mouse.chose) {
            place.bringOn(state.chosen, density, anew)
            mouse.chose = -1
        }
        mouse.typed = state.typed
        onDispose { }
    }
    // How much of the list shows is known once it is laid out, and is another in a window that has become lower.
    // One function for as long as the list is open: Compose calls one that it has not had before as if the size had changed.
    val chosen = rememberUpdatedState(state.chosen)
    val sized = remember(density) { { _: IntSize -> place.bringOn(chosen.value, density) } }
    LazyColumn(
        Modifier.fillMaxSize().onSizeChanged(sized).pointerInput(place) { mouse.chooses(session, place, this) },
        place, contentPadding = PaddingValues(vertical = EDGE),
    ) {
        items(state.items.size, key = { keyOf(state.items[it]) }) { at ->
            val item = state.items[at]
            Line(item, at == state.chosen, session, look, withKeys, Modifier.toldOnScreen(OnScreen.List(place), keyOf(item))) { session.goTo(at) }
        }
    }
}

/** How far the list is scrolled, in pixels. Its lines are equally high. */
private fun LazyListState.scrolled(line: Int): Int = firstVisibleItemIndex * line + firstVisibleItemScrollOffset

/**
 * Scrolls as little as it takes for all of a line to show.
 *
 * @param anew the lines are others. By itself a list holds on to the one that was its first, wherever that is now
 */
private fun LazyListState.bringOn(chosen: Int, density: Density, anew: Boolean = false) {
    val high = with(density) { LINE.roundToPx() }
    val room = layoutInfo.viewportSize.height - 2 * with(density) { EDGE.roundToPx() }
    val at = scrolled(high)
    val top = chosen * high
    val to = if (top < at) top else if (room > 0 && top + high > at + room) top + high - room else at
    if (anew || to != at) requestScrollToItem(to / high, to % high)
}

/** The mouse chooses the line that it is moved over. One that rests chooses none, also when the lines are scrolled away under it, and Compose says of such a one that it moved. */
private class Mouse {
    private var at: Offset? = null

    /** The line that it has chosen, until another one is, and what was typed when the list was last drawn. */
    var chose = -1
    var typed: String? = null

    suspend fun chooses(session: Session, place: LazyListState, scope: PointerInputScope) = scope.awaitPointerEventScope {
        while (true) {
            val event = awaitPointerEvent(PointerEventPass.Initial)
            val mouse = event.changes.first()
            if (mouse.type != PointerType.Mouse) continue
            val was = at
            at = mouse.position
            if (event.type != PointerEventType.Move || was == mouse.position) continue
            val state = session.app.palette.state.value ?: continue
            val high = LINE.roundToPx()
            val down = place.scrolled(high) + mouse.position.y - EDGE.roundToPx()
            val line = (down / high).toInt()
            if (down < 0 || line > state.items.lastIndex || line == state.chosen) continue
            chose = line
            session.app.palette.move(line - state.chosen)
        }
    }
}

@Composable
private fun Line(item: PaletteItem, chosen: Boolean, session: Session, look: Look, withKeys: Boolean, modifier: Modifier, onTap: () -> Unit) {
    val c = look.c
    val touched = remember(c) { Pressed { drawField(c.accentSoft, 12.dp.toPx()); drawContent() } }
    Row(
        modifier
            .fillMaxWidth().height(LINE).padding(horizontal = EDGE)
            .clickable(interactionSource = null, indication = touched, role = Role.Button, onClick = onTap)
            .semantics { selected = chosen }
            .drawBehind { if (chosen) drawField(c.accentSoft, 12.dp.toPx()) }
            .padding(start = 8.dp, end = 14.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically,
    ) {
        val exercise = item.exercise
        if (exercise != null) {
            val picture = Thumbs.inAList(exercise.id)
            DisposableEffect(picture) { onDispose { session.thumbs.hides(picture) } }
            Thumb(picture, session.thumbs, Modifier.size(40.dp))
        } else {
            Box(Modifier.size(40.dp), contentAlignment = Alignment.Center) { Spacer(Modifier.size(20.dp).drawBehind { draw(signOf(item.screen), c.muted2) }) }
        }
        Column(Modifier.weight(1f)) {
            Words(item.name, look.type.findName, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Words(item.about, look.type.findAbout, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        if (chosen && withKeys) Spacer(Modifier.size(16.dp).drawBehind { draw(Icons.enter, c.muted2) })
    }
}

private fun signOf(screen: String): Icon = when (screen) {
    Screens.ROUTINE -> Icons.routine
    Screens.HISTORY -> Icons.history
    Places.SETTINGS -> Icons.gear
    else -> Icons.exercises
}

/** The keys that the app knows, wherever one is: whoever has opened this list has a keyboard. */
@Composable
private fun WhatKeysDo(look: Look) {
    val c = look.c
    InLines(across = 16.dp, down = 7.dp, Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 11.dp)) {
        for ((key, does) in Keys.HELP) {
            Row(Modifier.semantics(mergeDescendants = true) { }, horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                BasicText(key, Modifier.lined(c.bg, c.line, 1.dp, 5.dp).padding(horizontal = 6.dp, vertical = 2.dp), style = look.type.keyCap, maxLines = 1)
                BasicText(does, style = look.type.keySays, maxLines = 1)
            }
        }
    }
}
