package exercises.app

import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyGridState
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.inset
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.text
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import exercises.core.Cell
import exercises.core.Chip
import exercises.core.GroupHead
import exercises.core.Screens
import exercises.core.ScreensState
import exercises.core.Tile
import kotlin.math.roundToInt

// The Exercises screen: two filter bars that stand still, and under them the
// grid of every exercise that the bars leave, with what is to be trained today
// above it (TodayCard.kt). What is on it and what a tap does is the core's to
// say (Screens, Grid, Today, Theme). This file draws it, after the classic
// app's page (css/style.css, "filter tabs" and "exercise grid").

/** What the card above the tiles is known by among the cells. No exercise has this id. */
private const val TODAY = "today"

/** One cell of the grid as it is drawn: the head of a sub-group, or a tile. */
private class Drawn(val key: String, val head: String?, val tile: Tile?)

private fun drawn(cells: List<Cell>): List<Drawn> {
    var heads = 0
    return cells.map { cell ->
        when (cell) {
            // A head is known by where it stands: two sub-groups may carry the same name.
            is GroupHead -> Drawn("head ${heads++}", cell.label, null)
            is Tile -> Drawn(cell.exercise.id, null, cell)
        }
    }
}

/**
 * @param asked changes whenever the core is to be asked again for what the
 *   screen shows: after anything was stored, and when the day has changed
 */
@Composable
internal fun ExercisesScreen(session: Session, where: ScreensState, asked: Any, look: Look, safeBottom: Dp) {
    val app = session.app
    val sizes = look.sizes
    val view = where.view
    val scope = rememberCoroutineScope()

    // In front of the classic app's categories stands v2's own: what is to be trained today.
    val chip = remember(where, asked) { app.grid.todayChip() }
    val categories = remember(where, asked) { listOfNotNull(chip) + app.grid.categories() }
    val groups = remember(where, asked) { app.grid.groups() }
    val cells = remember(where, asked) { drawn(app.grid.cells()) }
    val today = remember(where, asked) { app.today.entry() }

    // Each view has a grid of its own, which starts where that view was left.
    val grid = remember(view) { session.scroll.position.let { LazyGridState(it.index, it.offset) } }
    SideEffect { session.grid = grid }
    DisposableEffect(grid) { onDispose { if (session.grid === grid) session.grid = null } }
    Scrolls(session.page, grid)
    // When something comes in above the first tile, a grid holds on to that
    // tile. One that stands at its top is to stand there with the card as well.
    val stoodThere = remember(grid) { BooleanArray(1) { today != null } }
    SideEffect {
        if (today != null && !stoodThere[0] && grid.firstVisibleItemIndex == 0 && grid.firstVisibleItemScrollOffset == 0) grid.requestScrollToItem(0)
        stoodThere[0] = today != null
    }
    LaunchedEffect(grid) {
        snapshotFlow { GridPlace(grid.firstVisibleItemIndex, grid.firstVisibleItemScrollOffset) }.collect {
            // A grid that is still gliding when a chip is tapped would otherwise
            // write its place under the view that was just chosen.
            if (app.screens.state.value.view == view) session.scroll.scrolled(it)
        }
    }

    Column(Modifier.fillMaxSize()) {
        // The bars keep their place. A line under them says that the grid has moved on.
        val four = with(LocalDensity.current) { 4.dp.toPx() }
        val moved by remember(grid, four) {
            derivedStateOf { grid.firstVisibleItemIndex > 0 || grid.firstVisibleItemScrollOffset > four }
        }
        Column(Modifier.fillMaxWidth().scrollsThePage(session.page)) {
            Row(Modifier.fillMaxWidth().padding(start = sizes.side), verticalAlignment = Alignment.Top) {
                ChipRow(
                    categories, session.categoryBar, look.type.chip, look.type.chipOn, look.c.accent,
                    // The sun beside the words is 32 high with the room under it, and the
                    // words stand in the middle of that.
                    // With one word more than the classic app's they stand a little closer on a phone, where all of them have room then.
                    gap = if (chip != null && !sizes.wide) 14.dp else 18.dp, start = sizes.edge, end = 0.dp, top = 8.125.dp, bottom = 14.125.dp,
                    modifier = Modifier.weight(1f).fadesOut(session.categoryBar, look.c.bg),
                ) {
                    if (session.measuring) Unit
                    else if (it == Screens.TODAY) app.today.open()
                    else app.screens.chooseCategory(it)
                }
                ThemeButton(look, end = sizes.side + sizes.edge) { if (!session.measuring) app.theme.next() }
            }
            if (groups.isNotEmpty()) {
                ChipRow(
                    groups, session.groupBar(where.category), look.type.groupChip, look.type.groupChipOn, look.c.accent,
                    gap = 14.dp, start = sizes.side + sizes.edge, end = sizes.side + sizes.edge, top = 0.dp, bottom = 12.dp,
                    modifier = Modifier.fillMaxWidth(),
                ) { if (!session.measuring) app.screens.chooseGroup(it) }
            }
            Spacer(Modifier.fillMaxWidth().height(1.dp).drawBehind { if (moved) drawRect(look.c.line) })
        }

        key(view) {
            val onScreen = remember(grid) { OnScreen.Grid(grid) }
            LazyVerticalGrid(
                columns = GridCells.Fixed(sizes.columns),
                modifier = Modifier.fillMaxSize(),
                state = grid,
                contentPadding = PaddingValues(
                    start = sizes.side + sizes.edge, end = sizes.side + sizes.edge,
                    top = 4.dp, bottom = 24.dp + sizes.underContent + safeBottom,
                ),
                verticalArrangement = Arrangement.spacedBy(18.dp),
                horizontalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                if (today != null) {
                    item(TODAY, span = { GridItemSpan(maxLineSpan) }, contentType = 2) {
                        TodayCard(today, opens = where.category != Screens.TODAY, session, look, Modifier.toldOnScreen(onScreen, TODAY))
                    }
                }
                items(
                    count = cells.size,
                    key = { cells[it].key },
                    span = { if (cells[it].head != null) GridItemSpan(maxLineSpan) else GridItemSpan(1) },
                    contentType = { if (cells[it].head != null) 0 else 1 },
                ) { index ->
                    val cell = cells[index]
                    val tile = cell.tile
                    val told = Modifier.toldOnScreen(onScreen, cell.key)
                    if (tile == null) {
                        // Drawn in capitals, and told to a screen reader as it is written.
                        val head = cell.head.orEmpty()
                        Words(
                            head.uppercase(), look.type.groupHead,
                            told.padding(start = 2.dp, end = 2.dp, top = 8.dp).clearAndSetSemantics {
                                heading()
                                text = AnnotatedString(head)
                            },
                        )
                    } else {
                        TileView(
                            exercise = tile.exercise.id, name = tile.exercise.name, logged = tile.logged,
                            weight = tile.weight, prescription = tile.prescription, look = look, thumbs = session.thumbs, growing = session.growing,
                            modifier = told, onOpen = session::open,
                        ) { if (!session.measuring && app.grid.tick(it) == true) session.growing.begin(it, scope) { session.still(look) } }
                    }
                }
            }
        }
    }
}

/**
 * A filter bar: words in a row that scrolls sideways, the chosen one in ink
 * with a rule under it, from where its first letter begins to where its last
 * one ends. A tap anywhere from the top of the bar to its bottom counts for
 * the word above or below it, so that a thumb need not aim.
 */
@Composable
private fun ChipRow(
    chips: List<Chip>, place: ScrollState, style: TextStyle, styleOn: TextStyle, rule: Color,
    gap: Dp, start: Dp, end: Dp, top: Dp, bottom: Dp, modifier: Modifier, onChoose: (String) -> Unit,
) {
    Row(modifier.horizontalScroll(place).padding(start = start - gap / 2, end = (end - gap / 2).coerceAtLeast(0.dp))) {
        for (chip in chips) {
            // Where the bar ends with its last word, so does what can be pushed.
            val after = if (chip === chips.last()) minOf(gap / 2, end) else gap / 2
            key(chip.id) {
                val (before, behind) = remember(chip.label) { Letters.freeBeside(chip.label) }
                Box(
                    Modifier
                        .clickable(interactionSource = null, indication = null, role = Role.Tab) { onChoose(chip.id) }
                        .semantics { selected = chip.on }
                        .padding(start = gap / 2, end = after, top = top, bottom = bottom),
                ) {
                    Words(
                        chip.label, if (chip.on) styleOn else style,
                        Modifier
                            .drawBehind {
                                if (!chip.on) return@drawBehind
                                val high = whole(2.dp).toPx()
                                val letters = styleOn.fontSize.toPx()
                                val from = (before * letters).roundToInt().toFloat()
                                val to = (size.width - behind * letters).roundToInt().toFloat()
                                drawRect(rule, topLeft = Offset(from, size.height - high), size = Size(to - from, high))
                            }
                            .padding(bottom = 6.dp),
                        maxLines = 1,
                    )
                }
            }
        }
    }
}

/**
 * What a bar cuts at its end fades out there, where that is not the end of
 * the window: a word that stops within a letter beside something else looks
 * like a fault.
 */
private fun Modifier.fadesOut(place: ScrollState, into: Color): Modifier = drawWithContent {
    drawContent()
    if (place.canScrollForward) {
        inset(left = size.width - whole(20.dp).toPx(), top = 0f, right = 0f, bottom = 0f) {
            drawKept(FadesInto(into)) { drawRect(Brush.horizontalGradient(listOf(into.copy(alpha = 0f), into))) }
        }
    }
}

/** The end of a bar, by the colour that it fades into. */
private data class FadesInto(val color: Color)

/** The sun at the end of the first bar: light, dark, and as the device says, in turn. */
@Composable
private fun ThemeButton(look: Look, end: Dp, onClick: () -> Unit) {
    Box(
        Modifier
            .clickable(interactionSource = null, indication = null, role = Role.Button, onClick = onClick)
            .semantics { contentDescription = "Toggle theme" }
            .saysToAMouse { "Theme" }
            // As high as the bar beside it, and out to the edge of the window.
            .padding(start = 12.dp, end = end + 4.dp, top = 10.dp, bottom = 22.dp),
    ) {
        Spacer(Modifier.size(18.dp).drawBehind { draw(Icons.sun, look.c.muted) })
    }
}

/**
 * One exercise: its picture with the tick in its corner, its name, and the
 * line that says what is prescribed.
 *
 * A tap anywhere on the tile but on its tick opens the player on it. While
 * a finger rests on a tile it is a little smaller, as in the classic app.
 */
@Composable
private fun TileView(
    exercise: String, name: String, logged: Boolean, weight: String?, prescription: String,
    look: Look, thumbs: Thumbs, growing: Growing, modifier: Modifier, onOpen: (String) -> Unit, onTick: (String) -> Unit,
) {
    DisposableEffect(exercise) { onDispose { thumbs.hides(exercise) } }
    val c = look.c
    Column(
        modifier.fillMaxWidth().clickable(interactionSource = null, indication = TilePressed, role = Role.Button) { onOpen(exercise) },
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(Modifier.fillMaxWidth().aspectRatio(1.2f)) {
            Thumb(exercise, thumbs, Modifier.fillMaxSize())
            // The round mark is 26 across. What takes the tap is 44, as a finger needs.
            Box(
                Modifier
                    .align(Alignment.TopEnd).offset(x = 1.dp, y = (-1).dp).size(44.dp)
                    .clickable(interactionSource = null, indication = null, role = Role.Button) { onTick(exercise) }
                    // The classic app calls every tick "Quick-log this exercise". Here each says whose it is.
                    .semantics { contentDescription = if (logged) "Undo today’s set of $name" else "Quick-log $name" },
                contentAlignment = Alignment.Center,
            ) {
                Tick(logged, c) { growing.shareOf(exercise) }
            }
        }
        Spacer(Modifier.height(5.dp))
        Words(name, look.type.tileName)
        Spacer(Modifier.height(2.dp))
        Row(
            Modifier.defaultMinSize(minHeight = 17.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
        ) {
            if (weight != null) BasicText(weight, style = look.type.tileWeight, maxLines = 1)
            // "3 × ⏱ 1:00 · per side": the stopwatch is one of the characters that the app draws.
            Words(prescription, look.type.tileMeta, Modifier.weight(1f, fill = false))
        }
    }
}

private val TilePressed = Pressed.shrunkTo(0.97f)

/**
 * The round mark on a tile, and on a plan that is done. With its ring and its
 * check it is one drawing, kept as a picture: there are two of them in a
 * theme. One that is growing into its place is a field on the mark that was
 * there before, with its check on it.
 *
 * @param grows for how much of its time it has been growing, from 0 to 1 ([Growing])
 */
@Composable
internal fun Tick(logged: Boolean, c: Palette, modifier: Modifier = Modifier, grows: () -> Float = { 1f }) {
    Spacer(
        modifier.size(26.dp).drawBehind {
            val share = if (logged) grows() else 1f
            val whole = logged && share == 1f
            drawKept(TickMark(whole, c)) {
                val edge = border(1.5.dp)
                drawCircle(if (whole) c.accent else c.card.copy(alpha = 0.85f))
                drawCircle(if (whole) c.accent else c.checkBorder, radius = (size.minDimension - edge) / 2, style = Stroke(edge))
                // The check is half as large as the mark, in its middle.
                inset(size.minDimension / 4) {
                    if (whole) strokes(Icons.checkLogged, c.tickInk) else strokes(Icons.check, c.muted)
                }
            }
            if (share == 1f) return@drawBehind
            val across = size.minDimension * Growing.size(share)
            drawField(c.accent, across, Offset((size.width - across) / 2, (size.height - across) / 2), Size(across, across))
            drawKept(TickSign(c)) { inset(size.minDimension / 4) { strokes(Icons.checkLogged, c.tickInk) } }
        },
    )
}

/** Which of the tick's drawings: logged or not, in which theme. */
private data class TickMark(val logged: Boolean, val c: Palette)

/** The check of a mark that is logged, by itself. */
private data class TickSign(val c: Palette)
