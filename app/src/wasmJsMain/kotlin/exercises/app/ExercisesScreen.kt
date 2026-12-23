package exercises.app

import androidx.compose.foundation.Image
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
import androidx.compose.foundation.layout.fillMaxHeight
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
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import exercises.core.Cell
import exercises.core.Chip
import exercises.core.GroupHead
import exercises.core.ScreensState
import exercises.core.Tile

// The Exercises screen: two filter bars that stand still, and under them the
// grid of every exercise that the bars leave. What is on it and what a tap
// does is the core's to say (Screens, Grid, Theme). This file draws it, after
// the classic app's page (css/style.css, "filter tabs" and "exercise grid").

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

    val categories = remember(where, asked) { app.grid.categories() }
    val groups = remember(where, asked) { app.grid.groups() }
    val cells = remember(where, asked) { drawn(app.grid.cells()) }

    // Each view has a grid of its own, which starts where that view was left.
    val grid = remember(view) { session.scroll.position.let { LazyGridState(it.index, it.offset) } }
    SideEffect { session.grid = grid }
    DisposableEffect(grid) { onDispose { if (session.grid === grid) session.grid = null } }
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
        Column(Modifier.fillMaxWidth()) {
            Row(Modifier.fillMaxWidth().padding(start = sizes.side), verticalAlignment = Alignment.Top) {
                ChipRow(
                    categories, session.categoryBar, look.type.chip, look.type.chipOn, look.c.accent,
                    // The sun beside the words is 32 high with the room under it, and the
                    // words stand in the middle of that.
                    gap = 18.dp, start = sizes.edge, end = 0.dp, top = 8.125.dp, bottom = 14.125.dp,
                    modifier = Modifier.weight(1f),
                ) { if (!session.measuring) app.screens.chooseCategory(it) }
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
                items(
                    count = cells.size,
                    key = { cells[it].key },
                    span = { if (cells[it].head != null) GridItemSpan(maxLineSpan) else GridItemSpan(1) },
                    contentType = { if (cells[it].head != null) 0 else 1 },
                ) { index ->
                    val cell = cells[index]
                    val tile = cell.tile
                    if (tile == null) {
                        BasicText(
                            cell.head.orEmpty().uppercase(),
                            Modifier.padding(start = 2.dp, end = 2.dp, top = 8.dp).semantics { heading() },
                            style = look.type.groupHead,
                        )
                    } else {
                        TileView(
                            exercise = tile.exercise.id, name = tile.exercise.name, logged = tile.logged,
                            weight = tile.weight, prescription = tile.prescription, look = look, thumbs = session.thumbs,
                        ) { if (!session.measuring) app.grid.tick(it) }
                    }
                }
            }
        }
    }
}

/**
 * A filter bar: words in a row that scrolls sideways, the chosen one in ink
 * with a rule under it. A tap anywhere from the top of the bar to its bottom
 * counts for the word above or below it, so that a thumb need not aim.
 */
@Composable
private fun ChipRow(
    chips: List<Chip>, place: ScrollState, style: TextStyle, styleOn: TextStyle, rule: Color,
    gap: Dp, start: Dp, end: Dp, top: Dp, bottom: Dp, modifier: Modifier, onChoose: (String) -> Unit,
) {
    Row(modifier.horizontalScroll(place).padding(start = start - gap / 2, end = (end - gap / 2).coerceAtLeast(0.dp))) {
        for (chip in chips) {
            key(chip.id) {
                Box(
                    Modifier
                        .clickable(interactionSource = null, indication = null, role = Role.Tab) { onChoose(chip.id) }
                        .semantics { selected = chip.on }
                        .padding(start = gap / 2, end = gap / 2, top = top, bottom = bottom),
                ) {
                    BasicText(
                        chip.label,
                        Modifier
                            .drawBehind {
                                if (chip.on) drawRect(rule, topLeft = Offset(0f, size.height - 2.dp.toPx()), size = Size(size.width, 2.dp.toPx()))
                            }
                            .padding(bottom = 6.dp),
                        style = if (chip.on) styleOn else style,
                        maxLines = 1,
                    )
                }
            }
        }
    }
}

/** The sun at the end of the first bar: light, dark, and as the device says, in turn. */
@Composable
private fun ThemeButton(look: Look, end: Dp, onClick: () -> Unit) {
    Box(
        Modifier
            .clickable(interactionSource = null, indication = null, role = Role.Button, onClick = onClick)
            .semantics { contentDescription = "Toggle theme" }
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
 * A tap on the tile will open the player. Until the player is there, the
 * tile is not a button, and says so to nobody.
 */
@Composable
private fun TileView(
    exercise: String, name: String, logged: Boolean, weight: String?, prescription: String,
    look: Look, thumbs: Thumbs, onTick: (String) -> Unit,
) {
    DisposableEffect(exercise) {
        thumbs.shows(exercise)
        onDispose { thumbs.hides(exercise) }
    }
    val c = look.c
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.fillMaxWidth().aspectRatio(1.2f)) {
            val picture = thumbs.picture(exercise)
            if (picture != null) {
                Image(picture, contentDescription = null, modifier = Modifier.fillMaxSize(), contentScale = ContentScale.Fit)
            }
            // The round mark is 26 across. What takes the tap is 44, as a finger needs.
            Box(
                Modifier
                    .align(Alignment.TopEnd).offset(x = 1.dp, y = (-1).dp).size(44.dp)
                    .clickable(interactionSource = null, indication = null, role = Role.Button) { onTick(exercise) }
                    .semantics { contentDescription = if (logged) "Undo today’s set" else "Quick-log this exercise" },
                contentAlignment = Alignment.Center,
            ) {
                Box(
                    Modifier.size(26.dp).drawBehind {
                        val edge = 1.5.dp.toPx()
                        drawCircle(if (logged) c.accent else c.card.copy(alpha = 0.85f))
                        drawCircle(if (logged) c.accent else c.checkBorder, radius = (size.minDimension - edge) / 2, style = Stroke(edge))
                    },
                    contentAlignment = Alignment.Center,
                ) {
                    Spacer(Modifier.size(13.dp).drawBehind { drawCheck(if (logged) c.tickInk else c.muted, if (logged) 3f else 2.4f) })
                }
            }
        }
        Spacer(Modifier.height(5.dp))
        BasicText(name, style = look.type.tileName)
        Spacer(Modifier.height(2.dp))
        Row(
            Modifier.defaultMinSize(minHeight = 17.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
        ) {
            if (weight != null) BasicText(weight, style = look.type.tileWeight, maxLines = 1)
            // "3 × ⏱ 1:00 · per side": the font has no stopwatch, so one is drawn where it stands.
            val clock = prescription.indexOf('⏱')
            if (clock < 0) {
                BasicText(prescription, Modifier.weight(1f, fill = false), style = look.type.tileMeta)
            } else {
                val before = prescription.substring(0, clock).trimEnd()
                val after = prescription.substring(clock + 1).trimStart()
                Row(
                    Modifier.weight(1f, fill = false).semantics(mergeDescendants = true) { contentDescription = prescription },
                    horizontalArrangement = Arrangement.spacedBy(3.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (before.isNotEmpty()) BasicText(before, style = look.type.tileMeta, maxLines = 1)
                    Spacer(Modifier.size(11.dp).drawBehind { draw(Icons.stopwatch, c.muted) })
                    BasicText(after, Modifier.weight(1f, fill = false), style = look.type.tileMeta)
                }
            }
        }
    }
}

/** A screen that is not built yet: its name, and where it can be had meanwhile. */
@Composable
internal fun ComingScreen(title: String, look: Look) {
    Column(
        Modifier.fillMaxSize().padding(horizontal = look.sizes.side + look.sizes.edge),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        BasicText(title, Modifier.semantics { heading() }, style = look.type.placeholderTitle)
        Spacer(Modifier.height(6.dp))
        BasicText("Not in the preview yet. It is in the classic app.", style = look.type.placeholderText)
        Spacer(Modifier.fillMaxHeight(0.2f).width(1.dp))
    }
}
