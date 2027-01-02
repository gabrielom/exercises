package exercises.app

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.drawscope.inset
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.offset
import exercises.core.ChangeRow
import exercises.core.Chips
import exercises.core.DayRow
import exercises.core.EmptyHistory
import exercises.core.ExerciseRow
import exercises.core.HistoryPage
import exercises.core.HistoryTarget
import exercises.core.HistoryWords
import exercises.core.LogPage
import exercises.core.RecentDays
import exercises.core.RowAside
import exercises.core.RowId
import exercises.core.SettingsPage
import exercises.core.Swipe
import exercises.core.Way
import exercises.core.WeightBar
import exercises.core.WeightChanges
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.roundToInt

// The History screen: what was logged as three numbers, as a calendar, and day
// by day, or every change of a weight in place of the days. What stands on it
// is the core's (HistoryEngine.page, HistoryWords), which draws the page anew
// at the moments at which the classic app does. This file draws that page after
// the classic app's (css/style.css, "history") and hands taps and pulls on.
// The calendar is in CalendarCard.kt, the sheet of an exercise in SheetScreen.kt.

/** The page is no wider than this, its edges included, and Settings are no wider either. */
internal val MOST_WIDE = 560.dp

/** The corners of the cards. */
private val ROUND = 14.dp

/** Where the row's delete button shows, and how long a row that was let go is on its way: the classic app's `.18s ease`. */
private val BIN = Swipe.OPEN.dp
private const val GLIDE_MS = 180

/**
 * @param showing the page as the core publishes it, null while another screen shows
 * @param width the window's: the app's part of the page
 */
@Composable
internal fun HistoryScreen(session: Session, showing: State<HistoryPage?>, look: Look, width: Dp, safeBottom: Dp) {
    val page = showing.value ?: return
    val history = session.app.history
    val place = session.historyPlace
    if (page is SettingsPage) {
        SettingsScreen(session, page, look, safeBottom) { history.closeSettings() }
        return
    }
    Scrolls(session.page, place)
    val swipe = history.swipe
    val aside = swipe.state.collectAsState()
    val lines = remember(page) { linesOf(page) }
    val onScreen = remember(place) { OnScreen.List(place) }
    val measurer = rememberTextMeasurer(cacheSize = 0)
    val wide = minOf(width, MOST_WIDE)
    val across = wide - look.sizes.edge * 2
    // Within a card's line.
    val within = with(LocalDensity.current) { across - (border(1.dp) * 2).toDp() }

    // A row that lies aside goes back when the page is scrolled.
    LaunchedEffect(place) {
        snapshotFlow { GridPlace(place.firstVisibleItemIndex, place.firstVisibleItemScrollOffset) }.collect { swipe.scrolled() }
    }

    // A link has led to a day: its row stands at the top of the screen, before the first frame with it. The page says so once.
    DisposableEffect(page) {
        val at = (page as? LogPage)?.goTo?.let { day -> keyOf(RowId(HistoryTarget.Day(day))) }?.let { key -> lines.indexOfFirst { it.key == key } } ?: -1
        if (at >= 0) place.requestScrollToItem(at)
        onDispose { }
    }

    // The tapped day stays where it is under the finger, also when a day above it closes.
    fun toggle(day: String) {
        val key = keyOf(RowId(HistoryTarget.Day(day)))
        val at = place.layoutInfo.visibleItemsInfo.firstOrNull { it.key == key }?.offset
        history.toggleDay(day)
        val now = history.page.value
        if (at == null || now == null) return
        val index = linesOf(now).indexOfFirst { it.key == key }
        if (index >= 0) place.requestScrollToItem(index, -at)
    }

    LazyColumn(
        // A tap on nothing in particular: a row that lies aside goes back at it as well.
        modifier = Modifier.fillMaxSize().pointerInput(swipe) { detectTapGestures { swipe.tap(null) } },
        state = place,
        // The title stands in the middle of a line that is as high as a finger's button.
        contentPadding = PaddingValues(top = 12.dp, bottom = 32.dp + look.sizes.underContent + safeBottom),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        items(count = lines.size, key = { lines[it].key }, contentType = { lines[it].kind }) { at ->
            val line = lines[at]
            val told = Modifier.toldOnScreen(onScreen, line.key)
            when (line.kind) {
                Kind.HEAD -> Head(
                    look, told.width(wide),
                    onTheme = {
                        swipe.tap(null)
                        session.app.theme.next()
                    },
                    onSettings = { if (history.openSettings()) place.requestScrollToItem(0) },
                )
                Kind.NUMBERS -> Numbers(line.what as LogPage, look, told.width(across)) { history.toggleWeights() }
                Kind.CALENDAR -> CalendarCard(line.what as LogPage, look, measurer, told.width(across))
                Kind.NAME -> Name(line.what as String, look.type.listName, told.width(across).padding(top = 16.dp, bottom = line.under))
                Kind.MONTH -> Name(line.what as String, look.type.monthName, told.width(across).padding(top = 14.dp, bottom = line.under))
                Kind.NOTHING -> NothingYet(line.what as HistoryPage, look, told.width(across))
                else -> Box(told.width(across)) {
                    val part = line.part!!
                    when (val row = line.what) {
                        is DayRow -> if (row.open == null) {
                            PulledRow(row.id, part, swipe, aside, drawing = page, look, onDelete = { history.delete(it) }) {
                                ClosedDay(row, look, within, measurer) { toggle(row.day) }
                            }
                        } else {
                            Box(Modifier.partOfCard(part, look.c)) { OpenDay(row, look, within) { toggle(row.day) } }
                        }
                        is String -> Box(Modifier.partOfCard(part, look.c)) { Section(row, look) }
                        is ExerciseRow -> PulledRow(row.id, part, swipe, aside, drawing = page, look, onDelete = { history.delete(it) }) {
                            ExerciseOfDay(row, look) { history.openSheet(row.day, row.exercise) }
                        }
                        is ChangeRow -> PulledRow(row.id, part, swipe, aside, drawing = page, look, onDelete = { history.delete(it) }) { Change(row, look) }
                        else -> Unit
                    }
                }
            }
        }
    }
}

// ————— the page as a list of lines —————

private enum class Kind { HEAD, NUMBERS, CALENDAR, NAME, MONTH, NOTHING, DAY, OPEN_DAY, SECTION, EXERCISE, CHANGE }

/**
 * A line of the page as the list has it. The list composes the lines that
 * are on the screen and a few more, and two years of weight changes are
 * several hundred.
 *
 * @param key what the line is known by from one drawing to the next
 * @param part where the line is a row of a card: which part of it
 * @param under the room below a name: none where the name of a month follows, whose own room is the larger
 */
private class Line(val key: String, val kind: Kind, val what: Any? = null, val part: Part? = null, val under: Dp = 6.dp)

/** Which part of its card a row is: whether the card begins with it, ends with it, and whether a line parts it from the row above. */
private data class Part(val first: Boolean, val last: Boolean, val parted: Boolean)

private fun linesOf(page: HistoryPage): List<Line> = buildList {
    add(Line("head", Kind.HEAD))
    if (page !is LogPage) {
        add(Line("nothing", Kind.NOTHING, page))
        return@buildList
    }
    add(Line("numbers", Kind.NUMBERS, page))
    add(Line("calendar", Kind.CALENDAR, page))
    when (val list = page.list) {
        is RecentDays -> {
            add(Line("name", Kind.NAME, HistoryWords.RECENT))
            if (list.days.isEmpty()) add(Line("nothing", Kind.NOTHING, page)) else addAll(card(rowsOf(list.days)))
        }
        is WeightChanges -> {
            add(Line("name", Kind.NAME, HistoryWords.WEIGHT_CHANGES, under = if (list.months.isEmpty()) 6.dp else 0.dp))
            if (list.months.isEmpty()) add(Line("nothing", Kind.NOTHING, page))
            for ((at, month) in list.months.withIndex()) {
                add(Line("month $at", Kind.MONTH, month.title))
                addAll(card(month.changes.map { Line(keyOf(it.id), Kind.CHANGE, it) }))
            }
        }
    }
}

/** The rows of the days: one for each, and under the one that is open its exercises, with a head over each group of them. */
private fun rowsOf(days: List<DayRow>): List<Line> = buildList {
    for (day in days) {
        val sections = day.open
        val key = keyOf(day.id)
        add(Line(key, if (sections == null) Kind.DAY else Kind.OPEN_DAY, day))
        for ((at, section) in sections.orEmpty().withIndex()) {
            section.label?.let { add(Line("$key section $at", Kind.SECTION, it)) }
            for (exercise in section.exercises) add(Line(keyOf(exercise.id), Kind.EXERCISE, exercise))
        }
    }
}

/**
 * Rows that make one card. A line parts each from the row above, but for the
 * first thing under the head of an open day and the first exercise under the
 * head of its group: there the tints do.
 */
private fun card(rows: List<Line>): List<Line> = rows.mapIndexed { at, row ->
    val above = rows.getOrNull(at - 1)?.kind
    val parted = when (row.kind) {
        Kind.SECTION, Kind.EXERCISE -> above == Kind.EXERCISE
        else -> above != null
    }
    Line(row.key, row.kind, row.what, Part(first = at == 0, last = at == rows.lastIndex, parted))
}

/**
 * What a row is known by, as one text: no two rows of a page have the same.
 * A day comes with its length in front, so that nothing a day or an exercise
 * could be called makes two of them read alike.
 */
private fun keyOf(id: RowId): String = when (val of = id.target) {
    is HistoryTarget.Day -> "day ${of.day}"
    is HistoryTarget.OneExercise -> "sets ${of.day.length} ${of.day} ${of.exercise} ${id.nth}"
    is HistoryTarget.WeightChange -> "weight ${of.day.length} ${of.day} ${of.exercise} ${id.nth}"
}

// ————— the head, the numbers, and nothing at all —————

/** The name of the screen, the sun and the gear. The signs are small, and a finger has the room around them as well. */
@Composable
private fun Head(look: Look, modifier: Modifier, onTheme: () -> Unit, onSettings: () -> Unit) {
    Row(modifier.height(44.dp).padding(start = look.sizes.edge), verticalAlignment = Alignment.CenterVertically) {
        BasicText(HistoryWords.TITLE, Modifier.semantics { heading() }, style = look.type.historyName, maxLines = 1)
        Spacer(Modifier.weight(1f))
        Sign(Icons.sun, HistoryWords.SAY_THEME, look, field = false, end = 7.5.dp, onTheme)
        Sign(Icons.gear, HistoryWords.SAY_SETTINGS, look, field = true, end = look.sizes.edge, onSettings)
    }
}

/** @param field it stands on a round field while a finger rests on it. The gear does and the sun does not, as in the classic app */
@Composable
private fun Sign(icon: Icon, say: String, look: Look, field: Boolean, end: Dp, onTap: () -> Unit) {
    val touched = remember { MutableInteractionSource() }
    Box(
        Modifier
            .fillMaxHeight()
            .clickable(touched, indication = null, role = Role.Button, onClick = onTap)
            .semantics { contentDescription = say }
            .padding(start = 7.5.dp, end = end),
        contentAlignment = Alignment.Center,
    ) { RoundSign(icon, 22.dp, if (field) touched else null, look) }
}

/** The three tiles. The first is a button: while it is on, the calendar and the list are about weight changes. */
@Composable
private fun Numbers(page: LogPage, look: Look, modifier: Modifier, onWeights: () -> Unit) {
    val on = page.showsWeights
    Row(modifier.padding(top = 8.dp).height(IntrinsicSize.Max), horizontalArrangement = Arrangement.spacedBy(9.dp)) {
        Box(Modifier.weight(1f).fillMaxHeight().toggleable(on, interactionSource = null, indication = null, role = Role.Switch) { onWeights() }) {
            Number(page.added, HistoryWords.WEIGHTS_TILE, lit = true, tinted = on, look, Modifier.fillMaxSize())
            Spacer(
                Modifier.align(Alignment.TopEnd).padding(top = 10.dp, end = 10.dp).size(12.dp)
                    .drawBehind { draw(if (on) Icons.chevronDown else Icons.chevron, look.c.muted) },
            )
        }
        val told = Modifier.weight(1f).fillMaxHeight().semantics(mergeDescendants = true) { }
        Number(page.streak.toString(), HistoryWords.STREAK_TILE, lit = true, tinted = false, look, told)
        Number(page.sessions.toString(), HistoryWords.SESSIONS_TILE, lit = false, tinted = false, look, told)
    }
}

@Composable
private fun Number(number: String, says: String, lit: Boolean, tinted: Boolean, look: Look, modifier: Modifier) {
    val c = look.c
    val field = if (tinted) c.accentSoft else c.card
    val large = if (lit) look.type.tileNumberLit else look.type.tileNumber
    Box(modifier.lined(field, if (tinted) c.accentSoft2 else c.line, 1.dp, ROUND).padding(horizontal = 13.dp, vertical = 12.dp)) {
        TwoTexts(large.line, look.type.tileSays.line, gap = 1.dp) {
            BasicText(number, Modifier.lineOf(large.line), style = large, maxLines = 1)
            BasicText(says, style = look.type.tileSays)
        }
    }
}

/** The name of a list, or of a month of it. The room around it is not part of what a screen reader is told. */
@Composable
private fun Name(words: String, style: TextStyle, modifier: Modifier) {
    Box(modifier) { BasicText(words, Modifier.lineOf(style.line), style = style, maxLines = 1) }
}

/** What stands in place of a list that is empty, and in place of everything where nothing was ever logged. */
@Composable
private fun NothingYet(page: HistoryPage, look: Look, modifier: Modifier) {
    val strong = look.type.strong
    val whole = page is EmptyHistory
    val words = remember(page, look) {
        buildAnnotatedString {
            if (whole) {
                append(HistoryWords.NOTHING + "\n" + HistoryWords.NOTHING_TAP)
                withStyle(strong) { append(HistoryWords.DONE) }
                append(HistoryWords.NOTHING_OR)
            } else if ((page as LogPage).showsWeights) {
                append(HistoryWords.NO_CHANGES)
            } else {
                append(HistoryWords.NO_SETS_TAP)
                withStyle(strong) { append(HistoryWords.DONE) }
                append(HistoryWords.NO_SETS_TO_START)
            }
        }
    }
    // The room around the words is not part of what a screen reader is told. Over them the head of the screen has left four of its points already.
    Box(modifier.padding(start = 20.dp, end = 20.dp, top = if (whole) 44.dp else 22.dp, bottom = if (whole) 48.dp else 22.dp), contentAlignment = Alignment.TopCenter) {
        BasicText(words, style = if (whole) look.type.nothing else look.type.nothingSmall)
    }
}

// ————— a card made of rows —————

/**
 * A row of a card with its part of the card: the ground, the lines at both
 * sides, the line and the round corners above the first row and under the
 * last. The card is as long as what was logged, and only the rows that are
 * on the screen are ever drawn, so there is nothing that could draw it whole.
 *
 * Nothing is cut to the card's shape, which would be a kind of drawing of
 * its own (Kept.kt): over the row's corner lies a small picture that has the
 * page's colour outside the line and nothing within it.
 *
 * @param cut whether the row reaches over its edge just now, and is cut there: to whole pixels, which is no drawing at all
 */
private fun Modifier.partOfCard(part: Part, c: Palette, cut: () -> Boolean = { false }): Modifier = this
    .drawWithContent {
        val line = border(1.dp)
        drawRect(c.card)
        if (part.parted) drawRect(c.track, size = Size(size.width, line))
        if (cut()) clipRect(left = line, right = size.width - line) { this@drawWithContent.drawContent() } else drawContent()
        drawRect(c.line, size = Size(line, size.height))
        drawRect(c.line, Offset(size.width - line, 0f), Size(line, size.height))
        if (part.first) {
            drawRect(c.line, size = Size(size.width, line))
            drawCorner(c, right = false, foot = false)
            drawCorner(c, right = true, foot = false)
        }
        if (part.last) {
            drawRect(c.line, Offset(0f, size.height - line), Size(size.width, line))
            drawCorner(c, right = false, foot = true)
            drawCorner(c, right = true, foot = true)
        }
    }
    .roomForLines(left = true, top = part.first || part.parted, right = true, bottom = part.last)

/** Which corner of a card, in which theme. */
private data class Corner(val right: Boolean, val foot: Boolean, val c: Palette)

private fun DrawScope.drawCorner(c: Palette, right: Boolean, foot: Boolean) {
    val radius = ROUND.toPx()
    val side = ceil(radius)
    val beside = size.width - side
    val beyond = size.height - side
    inset(if (right) beside else 0f, if (foot) beyond else 0f, if (right) 0f else beside, if (foot) 0f else beyond) {
        drawKept(Corner(right, foot, c)) {
            val middle = Offset(if (right) size.width - radius else radius, if (foot) size.height - radius else radius)
            drawRect(c.bg)
            drawCircle(c.line, radius, middle)
            drawCircle(Color.Black, radius - border(1.dp), middle, blendMode = BlendMode.DstOut)
        }
    }
}

/** Leaves the room of a line at the sides that are named, as wide as a browser draws one of a point ([border]). */
private fun Modifier.roomForLines(left: Boolean = false, top: Boolean = false, right: Boolean = false, bottom: Boolean = false): Modifier =
    layout { measurable, constraints ->
        val line = border(1.dp).toInt()
        fun of(there: Boolean) = if (there) line else 0
        val row = measurable.measure(constraints.offset(-of(left) - of(right), -of(top) - of(bottom)))
        layout(row.width + of(left) + of(right), row.height + of(top) + of(bottom)) { row.place(of(left), of(top)) }
    }

/**
 * A row that a finger can pull to the right, which uncovers the button that
 * deletes what the row stands for. The finger is told to the core as it
 * comes, and the row stands where the core says (Swipe): under the finger,
 * and once it was let go on its way to its rest.
 *
 * @param aside the row that does not lie where it belongs, if one does
 * @param drawing the page as the core drew it. Drawn anew, all its rows lie where they belong, and none is on its way there
 */
@Composable
private fun PulledRow(
    id: RowId, part: Part, swipe: Swipe, aside: State<RowAside?>, drawing: Any, look: Look,
    onDelete: (HistoryTarget) -> Unit, body: @Composable () -> Unit,
) {
    val mine by remember(id) { derivedStateOf { aside.value?.takeIf { it.id == id } } }
    val glide = remember(id, drawing) { Animatable(0f) }
    LaunchedEffect(glide, mine) {
        val to = (mine?.by ?: 0.0).toFloat()
        if (mine?.held == true || look.calm) glide.snapTo(to) else glide.animateTo(to, tween(GLIDE_MS, easing = Ease))
    }
    // Under a finger it stands where the finger is, and not where it was a frame ago.
    val by = { mine?.takeIf { it.held }?.by?.toFloat() ?: glide.value }
    Box(Modifier.partOfCard(part, look.c, cut = { by() != 0f }).pulls(id, swipe)) {
        // The classic app's button is there while the row is pulled or lies aside, and gone as soon as it goes back.
        if (mine != null) {
            Box(Modifier.matchParentSize()) {
                Box(
                    Modifier
                        .width(BIN).fillMaxHeight()
                        .drawBehind { drawRect(look.c.danger) }
                        .clickable(interactionSource = null, indication = null, role = Role.Button) { onDelete(id.target) }
                        .semantics { contentDescription = HistoryWords.SAY_DELETE },
                    contentAlignment = Alignment.Center,
                ) {
                    Spacer(Modifier.size(19.dp).drawBehind { draw(Icons.bin, look.c.dangerInk) })
                }
            }
        }
        Box(Modifier.offset { IntOffset(by().dp.roundToPx(), 0) }) { body() }
    }
}

/**
 * Tells the core of a finger on this row, and leaves the finger to nobody
 * else once the core says that it has the row: no list is scrolled by it
 * and no button is tapped.
 */
private fun Modifier.pulls(id: RowId, swipe: Swipe): Modifier = pointerInput(id, swipe) {
    awaitEachGesture {
        // The button that the row is has heard of the press first and used it up.
        val down = awaitFirstDown(requireUnconsumed = false)
        // On the delete button nothing is pulled.
        val aside = swipe.state.value?.takeIf { it.id == id }
        if (aside != null && down.position.x < aside.by.dp.toPx()) return@awaitEachGesture
        swipe.down(id, (down.position.x / density).toDouble(), (down.position.y / density).toDouble())
        try {
            while (true) {
                val event = awaitPointerEvent()
                val finger = event.changes.firstOrNull { it.id == down.id }
                // It lifted, or the browser took it away. Where a second finger came down both are used up already, because two are nobody's (Fingers).
                if (finger == null || !finger.pressed || finger.isConsumed) break
                if (swipe.move((finger.position.x / density).toDouble(), (finger.position.y / density).toDouble())) finger.consume()
            }
        } finally {
            swipe.up()
        }
    }
}

// ————— the days —————

/** A day with what it came to, and on the right what was trained, as much of it as has the room. */
@Composable
private fun ClosedDay(row: DayRow, look: Look, width: Dp, measurer: TextMeasurer, onTap: () -> Unit) {
    // Beside the chips stand the day, which keeps 150, and the sign at the end, with 10 between each. The classic app's other limit for them, 70 parts of 100, is the larger one on a page of this width.
    val room = width - 209.dp
    val shown = remember(row.chips, room, look.type) { chipsThatFit(row.chips, look, measurer, room) }
    Row(
        Modifier
            .fillMaxWidth()
            .clickable(interactionSource = null, indication = null, role = Role.Button, onClick = onTap)
            .drawBehind { drawRect(look.c.card) }
            .padding(horizontal = 13.dp, vertical = 11.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically,
    ) {
        DayAndNumbers(row, look, Modifier.weight(1f))
        // Several of them were counted, and stand within a point of their room. One alone is cut to it.
        Row(if (row.chips.size == 1) Modifier.widthIn(max = room) else Modifier, horizontalArrangement = Arrangement.spacedBy(Chips.GAP.dp)) {
            for (chip in row.chips.take(shown)) ChipOf(chip, look)
            if (shown < row.chips.size) ChipOf(Chips.MORE, look)
        }
        Spacer(Modifier.size(13.dp).drawBehind { draw(Icons.chevron, look.c.muted) })
    }
}

/**
 * How many of a day's chips have the room, which the core says once it is
 * told how wide each is: in whole points, as a browser counts them. No chip
 * is wider than the room of them all. So the only chip of a day always shows,
 * and its words are cut where they do not fit.
 */
private fun chipsThatFit(chips: List<String>, look: Look, measurer: TextMeasurer, room: Dp): Int {
    fun wide(words: String): Double {
        val text = measurer.measure(words, look.type.dayChip, maxLines = 1)
        val width = (text.getLineRight(0) - text.getLineLeft(0)) / text.layoutInput.density.density + 18
        return minOf(width, room.value).roundToInt().toDouble()
    }
    return Chips.shown(chips.map(::wide), more = wide(Chips.MORE), room = room.value.roundToInt().toDouble())
}

@Composable
private fun DayAndNumbers(row: DayRow, look: Look, modifier: Modifier) {
    TwoTexts(look.type.dayName.line, look.type.dayMeta.line, gap = 1.dp, modifier) {
        BasicText(row.label, style = look.type.dayName, maxLines = 1, overflow = TextOverflow.Ellipsis)
        BasicText(row.meta, style = look.type.dayMeta, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun ChipOf(words: String, look: Look) {
    val style = look.type.dayChip
    Words(
        words, style, Modifier.field(look.c.accentSoft, 999.dp).padding(horizontal = 9.dp, vertical = 2.dp).lineOf(style.line),
        maxLines = 1, overflow = TextOverflow.Ellipsis,
    )
}

/** The head of the day that is open: the same with a tint, and with all its chips, on as many lines as they need. */
@Composable
private fun OpenDay(row: DayRow, look: Look, width: Dp, onTap: () -> Unit) {
    val room = width - 26.dp
    Row(
        Modifier
            .fillMaxWidth()
            .clickable(interactionSource = null, indication = null, role = Role.Button, onClick = onTap)
            .drawBehind { drawRect(look.c.dayHead) }
            .padding(horizontal = 13.dp, vertical = 11.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically,
    ) {
        DayAndNumbers(row, look, Modifier.weight(1f))
        InLines(across = Chips.GAP.dp, down = 4.dp, Modifier.widthIn(max = minOf(room * 0.62f, room - 183.dp)), end = true) { for (chip in row.chips) ChipOf(chip, look) }
        Spacer(Modifier.size(13.dp).drawBehind { draw(Icons.chevronDown, look.c.muted) })
    }
}

/** Over the exercises of one série or one block of stretching. */
@Composable
private fun Section(label: String, look: Look) {
    val style = look.type.sectionName
    Box(Modifier.fillMaxWidth().drawBehind { drawRect(look.c.dayBody) }.padding(start = 13.dp, end = 13.dp, top = 9.dp, bottom = 3.dp)) {
        Words(label, style, Modifier.lineOf(style.line), maxLines = 1)
    }
}

/** One exercise of the open day: what was done, a year of its weights as six bars, and the weight. A tap lifts it out as a sheet. */
@Composable
private fun ExerciseOfDay(row: ExerciseRow, look: Look, onTap: () -> Unit) {
    val c = look.c
    Row(
        Modifier
            .fillMaxWidth()
            .clickable(interactionSource = null, indication = null, role = Role.Button, onClick = onTap)
            .drawBehind {
                drawRect(c.dayBody)
                drawRect(c.dayLine, size = Size(size.width, border(1.dp)))
            }
            .roomForLines(top = true)
            .padding(horizontal = 13.dp, vertical = 9.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically,
    ) {
        TwoTexts(look.type.rowName.line, look.type.rowDetail.line, gap = 1.dp, Modifier.weight(1f)) {
            Words(row.name, look.type.rowName)
            BasicText(row.detail, style = look.type.rowDetail)
        }
        Spacer(Modifier.size(39.dp, YEAR_HIGH).saysToAMouse { barAt(it, row.bars)?.title }.drawBehind { drawYear(row.bars, c) })
        Box(Modifier.widthIn(min = 74.dp), contentAlignment = Alignment.CenterEnd) {
            row.weight?.let { BasicText(it, style = look.type.rowWeight, maxLines = 1) }
        }
    }
}

private val YEAR_HIGH = 22.dp
private val THIN_BAR = 4.dp
private val FROM_BAR_TO_BAR = 7.dp

/** Six bars of two months each, the newest at the end in the full colour. Two months without the exercise keep their place with a short pale stub. */
private fun DrawScope.drawYear(bars: List<WeightBar>, c: Palette) {
    val wide = THIN_BAR.toPx().roundToInt().toFloat()
    bars.forEachIndexed { at, bar ->
        val top = topOf(bar)
        val color = if (bar.weight == null) c.track else if (at == bars.lastIndex) c.accent else c.heat2
        if (top < size.height) drawField(color, 2.dp.toPx(), Offset((FROM_BAR_TO_BAR * at).toPx().roundToInt().toFloat(), top), Size(wide, size.height - top))
    }
}

private fun Density.topOf(bar: WeightBar): Float {
    val high = YEAR_HIGH.roundToPx().toFloat()
    val height = if (bar.weight == null) 3.dp.toPx() else high * ((bar.height ?: 0.0) / 100).toFloat()
    return (high - height).roundToInt().toFloat()
}

/** The bar that is drawn there. Between two of them and over a low one is none. */
private fun Density.barAt(place: Offset, bars: List<WeightBar>): WeightBar? {
    val at = floor(place.x / FROM_BAR_TO_BAR.toPx()).toInt()
    return bars.getOrNull(at)?.takeIf { place.x < (FROM_BAR_TO_BAR * at + THIN_BAR).toPx() && place.y >= topOf(it) }
}

// ————— the weight changes —————

/** The chip with how much a weight changed stands in a line of letters half a size larger than its own, which makes that line a little higher. */
private val DELTA_LINE = 14.77.dp

/** One change of a weight: of which exercise, when, from what to what, and by how much. */
@Composable
private fun Change(row: ChangeRow, look: Look) {
    val c = look.c
    Row(
        Modifier
            .fillMaxWidth()
            .semantics(mergeDescendants = true) { }
            .drawBehind { drawRect(c.card) }
            .padding(horizontal = 13.dp, vertical = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically,
    ) {
        TwoTexts(look.type.rowName.line, look.type.rowDetail.line, gap = 1.dp, Modifier.weight(1f)) {
            Words(row.name, look.type.rowName)
            BasicText(row.line, style = look.type.rowDetail)
        }
        TwoTexts(look.type.rowWeight.line, DELTA_LINE, gap = 2.dp, Modifier.widthIn(min = 74.dp), end = true) {
            BasicText(row.change, style = look.type.rowWeight, maxLines = 1)
            val (style, field) = when (row.way) {
                Way.UP -> look.type.deltaUp to c.accentSoft2
                Way.DOWN -> look.type.deltaDown to c.dangerSoft
                Way.FLAT -> look.type.deltaFlat to c.track
            }
            Box(Modifier.height(DELTA_LINE), contentAlignment = Alignment.Center) {
                BasicText(row.delta, Modifier.field(field, 5.dp).padding(horizontal = 4.dp).lineOf(style.line), style = style, maxLines = 1)
            }
        }
    }
}
