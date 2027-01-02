package exercises.core

import exercises.core.AppRig.Companion.set
import exercises.core.json.Json
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNotSame
import kotlin.test.assertNull
import kotlin.test.assertSame
import kotlin.test.assertTrue

/**
 * The sheet that a tap on an exercise of the open day lifts out of the list,
 * in plain words. That it is the classic app's sheet is what the generated
 * cases hold (family L, `sheetAgrees` in DiffReplay.kt): they open it on
 * every kind of day and compare every word and bar of it. What stands here
 * as expected is what the classic app's own code said of the same log.
 */
class ExerciseSheetTest {
    private val lat = "lat-machine"
    private val legs = "leg-press-90"
    private val iso = "leg-extension-iso"
    private val fold = "forward-fold"
    private val push = "push-up"
    private val day = "2027-01-13"

    private val HistoryRig.sheet: ExerciseSheet? get() = history.sheet.value

    /** The day is opened, and an exercise of it tapped. */
    private fun HistoryRig.tapped(exercise: String, on: String = day): ExerciseSheet? {
        shown()
        if (day(on).open == null) history.toggleDay(on)
        history.closeSheet()
        history.openSheet(on, exercise)
        return sheet
    }

    /** What has come on or gone, as whoever counts the layers is told of it. */
    private fun HistoryRig.layers(): MutableList<List<String>> = ArrayList<List<String>>().also { told ->
        history.comeOrGone = { told += history.over().map { it.name } }
    }

    /** A good session: a machine that was trained twice that day and has a year behind it, and one of each other kind. */
    private fun session() = HistoryRig()
        .sets("2026-03-20", lat, 12, 12, w = 30.0).sets("2026-06-20", lat, 12, 12, w = 32.5).sets("2026-11-20", lat, 12, 12, 12, w = 35.0)
        .sets(day, lat, 12, 12, 10, w = 37.5, time = "9:05").sets(day, legs, 10, w = 90.0, time = "9:08")
        .sets(day, iso, 60, 45, w = 70.0, mode = "time", time = "9:11").sets(day, fold, 60, mode = "time", time = "9:14").sets(day, push, 20, 18, time = "9:17")
        .sets(day, lat, 8, w = 40.0, time = "9:20")

    // ————— what stands on it —————

    @Test fun itSaysWhatWasLoggedThatDayAndWhen() {
        val rig = session()
        val sheet = rig.tapped(lat)!!
        assertEquals(listOf("Lat Pulldown Machine", "Série G · 2d ago", "Dorsal · back & biceps"), listOf(sheet.name, sheet.chip, sheet.about))
        assertEquals(listOf(SheetTotal("4×", "sets"), SheetTotal("42", "reps"), SheetTotal("1,595", "kg total")), sheet.totals)
        // The sets by themselves, in their order. The three that one tap logged share a time, which stands there once.
        assertEquals(listOf("12 · 12 · 10 · 8", true, "37.5–40 kg", "9:05, 9:20"), listOf(sheet.sets, sheet.reps, sheet.weight, sheet.times))
        assertTrue(sheet.known)
        assertEquals(HistoryTarget.OneExercise(day, lat), sheet.target)

        // Held for a time: there is no volume, so the weight itself is the third number.
        val held = rig.tapped(iso)!!
        assertEquals(listOf(SheetTotal("2×", "sets"), SheetTotal("1:45", "time"), SheetTotal("70", "kg")), held.totals)
        assertEquals(listOf("1:00 · 0:45", false, "70 kg"), listOf(held.sets, held.reps, held.weight))

        // Without a weight there are two numbers, no weight on the line and no bars.
        val plain = rig.tapped(push)!!
        assertEquals(listOf(SheetTotal("2×", "sets"), SheetTotal("38", "reps")), plain.totals)
        assertEquals(listOf("20 · 18", null, emptyList<SheetBar>()), listOf(plain.sets, plain.weight, plain.bars))
        assertEquals("Calisthenics · 2d ago", plain.chip)
        assertEquals("Calisthenics", plain.about, "an exercise without a name in Portuguese says only what it works")
        assertEquals(listOf(SheetTotal("1×", "sets"), SheetTotal("1:00", "time")), rig.tapped(fold)!!.totals)
    }

    @Test fun anExerciseThatWasChangedFromRepsToTimeOnThatDaySaysItsReps() {
        val sheet = HistoryRig().sets(day, push, 20).sets(day, push, 30, mode = "time").tapped(push)!!
        assertEquals(listOf(SheetTotal("2×", "sets"), SheetTotal("20", "reps")), sheet.totals)
        assertEquals(listOf("20", true), listOf(sheet.sets, sheet.reps))
    }

    @Test fun anExerciseThatIsNoLongerInTheCatalogHasItsIdForAName() {
        val sheet = HistoryRig().sets(day, "old-move", 5, w = 10.0).tapped("old-move")!!
        assertEquals(listOf("old-move", "2d ago", ""), listOf(sheet.name, sheet.chip, sheet.about))
        assertEquals(SheetTotal("50", "kg total"), sheet.totals.last())
        assertFalse(sheet.known)
    }

    @Test fun theBarsShowAClimbBetweenTheLightestAndTheHeaviestOfTheYear() {
        assertEquals(
            listOf(
                SheetBar("Mar", "30", 45.0, none = false, now = false, title = "Feb–Mar · 30 kg"), SheetBar("May", "·", null, none = true, now = false, title = "Apr–May · no sets"),
                SheetBar("Jul", "32.5", 59.0, none = false, now = false, title = "Jun–Jul · 32.5 kg"), SheetBar("Sep", "·", null, none = true, now = false, title = "Aug–Sep · no sets"),
                SheetBar("Nov", "35", 73.0, none = false, now = false, title = "Oct–Nov · 35 kg"), SheetBar("Jan", "40", 100.0, none = false, now = true, title = "Dec–Jan · 40 kg"),
            ),
            session().tapped(lat)!!.bars,
        )
        // One weight all year is no climb, and every bar is whole.
        val steady = HistoryRig().sets("2026-11-20", lat, 10, w = 35.0).sets(day, lat, 10, w = 35.0).tapped(lat)!!.bars
        assertEquals(listOf(null, null, null, null, 100.0, 100.0), steady.map { it.height })
        assertEquals(listOf(false, false, false, false, false, true), steady.map { it.now })
        // On the day itself without a weight: the full colour is the last pair of months that had one.
        val dropped = HistoryRig().sets("2026-11-20", lat, 10, w = 35.0).sets(day, lat, 10).tapped(lat)!!
        assertEquals(listOf(false, false, false, false, true, false), dropped.bars.map { it.now })
        assertEquals(listOf(null, "35", "·"), listOf(dropped.weight) + dropped.bars.takeLast(2).map { it.value })
        // The year ends with the day that was tapped and not with today.
        assertEquals("Feb–Mar · 30 kg", session().tapped(lat, on = "2026-03-20")!!.bars.last().title)
    }

    // ————— coming and going —————

    @Test fun itComesOnWithATapOnAnExerciseOfTheOpenDayAndWithNothingElse() {
        val rig = session()
        val told = rig.layers()
        fun nothing(why: String) {
            assertNull(rig.sheet, why)
            assertEquals(emptyList(), told, why)
        }
        rig.history.openSheet(day, lat)
        nothing("another tab shows")
        rig.shown()
        rig.history.openSheet(day, lat)
        nothing("the day is closed")
        rig.history.toggleDay(day)
        rig.history.openSheet("2026-11-20", lat)
        nothing("another day is open")
        rig.history.openSheet(day, "pull-up")
        nothing("it was not trained that day")
        // It is logged under the open day, as on another device. The screen does not show it before it is drawn again.
        rig.sets(day, "pull-up", 6)
        rig.history.openSheet(day, "pull-up")
        nothing("its row is not on the screen yet")

        rig.history.openSheet(day, lat)
        val sheet = assertNotNull(rig.sheet)
        assertEquals(listOf(listOf("sheet")), told)
        rig.history.openSheet(day, push)
        assertSame(sheet, rig.sheet, "a sheet was opened under the one that is open")
        assertTrue(rig.history.closeSheet())
        assertNull(rig.sheet)
        assertEquals(listOf(listOf("sheet"), listOf()), told)
        assertFalse(rig.history.closeSheet(), "it was closed twice")
        assertEquals(2, told.size)

        rig.history.toggleWeights()
        rig.history.openSheet(day, lat)
        assertNull(rig.sheet, "the weight changes show, and no day")
        rig.history.toggleWeights()
        rig.history.openSettings()
        rig.history.openSheet(day, lat)
        assertNull(rig.sheet, "Settings show")
    }

    @Test fun itSaysWhatItSaidWhenItOpened() {
        val rig = session()
        val sheet = rig.tapped(push)
        // The same exercise is trained once more, as on another device, and the screen below is drawn again.
        rig.sets(day, push, 15).shown()
        assertSame(sheet, rig.sheet)
        rig.history.closeSheet()
        rig.history.openSheet(day, push)
        assertEquals(listOf("20 · 18 · 15", "9:17, 12:00"), rig.sheet!!.let { listOf(it.sets, it.times) })
    }

    @Test fun itLiesOverEveryScreenAndNotOnlyOverHistory() {
        val rig = session()
        val sheet = rig.tapped(push)
        val told = rig.layers()
        rig.screens.show(Screens.EXERCISES)
        assertNull(rig.page)
        assertSame(sheet, rig.sheet, "what shows under it took it away")
        assertEquals(emptyList(), told)
        assertEquals(listOf("sheet"), rig.history.over().map { it.name })
        assertTrue(rig.history.closeSheet())
        assertEquals(listOf(listOf()), told)
    }

    @Test fun nothingOpensOnSetsThatHaveGoneMeanwhile() {
        val rig = session().shown()
        rig.history.toggleDay(day)
        val told = rig.layers()
        rig.stored("log", "[]")
        rig.history.openSheet(day, push)
        assertNull(rig.sheet)
        assertEquals(emptyList(), told)
        assertNotNull(rig.day(day).open, "the row stands there until the screen is drawn again")
    }

    // ————— its two buttons —————

    @Test fun openExerciseHandsThePlayerTheDayAndTheExerciseInIt() {
        val rig = session().sets(day, "old-move", 5)
        val opened = ArrayList<Pair<List<String>, Int>>()
        val told = rig.layers()
        rig.history.openPlayer = { list, index ->
            assertNull(rig.sheet, "the player came on over the sheet")
            opened += list to index
        }
        rig.tapped(iso)
        told.clear()
        rig.history.openExercise()
        // Each once, in the order they were trained, and none that the player could not show.
        assertEquals(listOf(listOf(lat, legs, iso, fold, push) to 2), opened)
        assertNull(rig.sheet)
        assertEquals(1, told.size, "one takes the other's place, which is one change and not two")

        rig.history.openExercise()
        assertEquals(1, opened.size, "with no sheet there is nothing to open")
        // The player cannot show this one, and the sheet closes. The screen offers no such button (`known`).
        rig.tapped("old-move")
        rig.history.openExercise()
        assertNull(rig.sheet)
        assertEquals(1, opened.size)
        // The day's sets went while the sheet was open.
        rig.tapped(push)
        rig.stored("log", "[]")
        rig.history.openExercise()
        assertNull(rig.sheet)
        assertEquals(1, opened.size, "the player was opened on nothing")
    }

    @Test fun theExerciseWhoseOwnSetsWentOpensTheFirstOfTheDay() {
        val rig = session()
        val opened = ArrayList<Pair<List<String>, Int>>()
        rig.history.openPlayer = { list, index -> opened += list to index }
        rig.tapped(iso)
        rig.store.deleteEntries(AppRig.of(iso))
        rig.history.openExercise()
        assertEquals(listOf(listOf(lat, legs, fold, push) to 0), opened)
    }

    @Test fun theBinDeletesWhatTheSheetShowsAndTheMessageGivesItBack() {
        val rig = session()
        val before = Json.stringify(rig.store.get("log")!!)
        rig.tapped(lat)
        rig.fx.take()
        val saidByThen = ArrayList<String?>()
        rig.history.comeOrGone = { saidByThen += rig.toast.state.value?.text }
        rig.history.deleteSheet()
        assertNull(rig.sheet)
        assertEquals(listOf<String?>(null), saidByThen, "the sheet closes first and once, and its sets go after it")
        assertEquals("Deleted · Lat Pulldown Machine", rig.toast.state.value!!.text)
        assertEquals(listOf("vibrate 14"), rig.fx.take())
        assertEquals(listOf(legs, iso, fold, push), rig.day(day).open!!.flatMap { it.exercises }.map { it.exercise }, "that day's sets of it went, and no others")
        assertEquals(3, rig.days.count { it.day != day }, "sets of other days went too")
        rig.toast.state.value!!.undo!!()
        assertEquals(before, Json.stringify(rig.store.get("log")!!))
        assertNull(rig.sheet, "the Undo brought the sheet back")

        // Nothing left to delete: the sheet closes and nothing is said.
        rig.tapped(push)
        val said = rig.toast.state.value
        rig.stored("log", "[]")
        rig.history.deleteSheet()
        assertNull(rig.sheet)
        assertSame(said, rig.toast.state.value)
        rig.history.deleteSheet()
        assertSame(said, rig.toast.state.value)
    }

    // ————— what only a file that was edited by hand holds —————

    @Test fun aSetWithoutAMomentHasNoTime() {
        fun times(vararg moments: String): String =
            HistoryRig().stored("log", moments.joinToString(",", "[", "]") { """{$it"d":"$day","ex":"$push","mode":"reps","v":10}""" }).tapped(push)!!.times
        assertEquals("NaN:NaN", times("\"t\":\"1799938800000\","), "a moment that is a text")
        assertEquals("NaN:NaN", times(""), "none at all")
        assertEquals("21:00", times("\"t\":null,", "\"t\":true,"), "nothing and yes are the first two milliseconds of 1970")
        assertEquals("12:00", times("\"t\":1799938800000.9,"))
        assertEquals("NaN:NaN", times("\"t\":8.64e15,", "\"t\":8640000000000001,").substringAfter(", "), "JavaScript's calendar ends there")
    }

    @Test fun numbersThatAreTextsAreAddedAsJavaScriptAddsThem() {
        val sheet = HistoryRig().stored("log", """[{"t":1799938800000,"d":"$day","ex":"$lat","mode":"reps","v":10,"w":"35.5"},{"t":1799938800001,"d":"$day","ex":"$lat","mode":"reps","v":"12","w":40}]""").tapped(lat)!!
        assertEquals(listOf(SheetTotal("2×", "sets"), SheetTotal("1012", "reps"), SheetTotal("835", "kg total")), sheet.totals)
        assertEquals(listOf("10 · 12", "35.5–40 kg"), listOf(sheet.sets, sheet.weight))
        // Where one is no number at all there is no volume, and the weight itself stands in its place.
        val word = HistoryRig().stored("log", """[{"t":1799938800000,"d":"$day","ex":"$lat","mode":"reps","v":"ten","w":35},{"t":1799938800001,"d":"$day","ex":"$lat","mode":"reps","v":10,"w":35}]""").tapped(lat)!!
        assertEquals(listOf(SheetTotal("2×", "sets"), SheetTotal("0ten10", "reps"), SheetTotal("35", "kg")), word.totals)
        assertEquals(listOf("ten · 10", "35 kg"), listOf(word.sets, word.weight))
        // A weight that is none is said on the line and has no bar, here not even the pale stub that says there were no sets.
        val heavy = HistoryRig().stored("log", """[{"t":1799938800000,"d":"$day","ex":"$lat","mode":"reps","v":10,"w":"heavy"}]""").tapped(lat)!!
        assertEquals(listOf(SheetTotal("1×", "sets"), SheetTotal("10", "reps")), heavy.totals)
        assertEquals(listOf("NaN–NaN kg", emptyList<SheetBar>()), listOf(heavy.weight, heavy.bars))
    }

    // ————— in the app —————

    @Test fun inTheAppItLiesOnTopAndEscapeAndBackCloseIt() {
        val rig = AppRig()
        rig.classic.logSet(set(push))
        rig.classic.logSet(set("pull-up"))
        val app = rig.start()
        val today = app.store.today()
        app.screens.show(Screens.HISTORY)
        app.history.toggleDay(today)
        assertTrue(app.quiet())
        fun asked() = rig.history.log.toList().also { rig.history.log.clear() }

        app.history.openSheet(today, push)
        assertEquals(listOf("push 1"), asked(), "the browser's trail has no entry for the sheet")
        assertFalse(app.quiet(), "a waiting build would take the sheet away")
        assertFalse(app.keyboard("Enter", alone = true))
        assertNotNull(app.history.sheet.value)
        assertTrue(app.keyboard("Escape", alone = false), "Escape is taken however it was pressed")
        assertNull(app.history.sheet.value)
        assertEquals(listOf("go -1"), asked(), "the entry of a sheet that Escape closed is left behind")
        assertFalse(app.keyboard("Escape", alone = true), "with nothing on top the key is not the app's")
        rig.history.land()

        app.history.openSheet(today, push)
        rig.history.back()
        assertNull(app.history.sheet.value, "Back did not close the sheet")
        assertFalse(rig.history.left)
        assertTrue(app.quiet())
    }

    @Test fun whateverComesOnOverTheSheetGoesBeforeIt() {
        val rig = AppRig()
        rig.classic.logSet(set(push))
        val app = rig.start()
        app.viewer.window(390.0, 844.0)
        val today = app.store.today()
        app.screens.show(Screens.HISTORY)
        app.history.toggleDay(today)
        // No screen offers it: "Open exercise" puts the player in the sheet's place. What lies on top goes first all the same.
        fun all() {
            app.history.openSheet(today, push)
            app.player.open(listOf(push), 0)
            app.player.zoom()
        }
        fun open() = listOfNotNull(app.history.sheet.value?.let { "sheet" }, app.player.state.value?.let { "player" }, app.viewer.state.value?.let { "figure" })
        all()
        assertEquals(listOf("sheet", "player", "figure"), open())
        rig.history.back()
        assertEquals(listOf("sheet", "player"), open(), "Back")
        rig.history.back()
        assertEquals(listOf("sheet"), open(), "Back, once more")
        rig.history.back()
        assertEquals(emptyList(), open())
        assertFalse(rig.history.left)

        all()
        assertTrue(app.keyboard("Escape", alone = true))
        assertEquals(listOf("sheet", "player"), open(), "Escape")
    }

    @Test fun inTheAppThePlayerTakesTheSheetsPlaceAndItsEntry() {
        val rig = AppRig()
        rig.classic.logSet(set(push))
        rig.classic.logSet(set("pull-up"))
        val app = rig.start()
        val today = app.store.today()
        app.screens.show(Screens.HISTORY)
        app.history.toggleDay(today)
        app.history.openSheet(today, "pull-up")
        rig.history.log.clear()
        app.history.openExercise()
        assertEquals(listOf(push, "pull-up") to 1, app.player.state.value!!.let { it.list to it.index })
        assertEquals(emptyList<String>(), rig.history.log, "one takes the other's place, and the browser is asked for nothing")

        // Back closes the player, and what lies under it is History and not the sheet. It is drawn again, with what was logged in the player.
        val before = app.history.page.value
        app.store.logSet(set("pull-up"))
        rig.history.back()
        assertNull(app.player.state.value)
        assertNull(app.history.sheet.value)
        assertFalse(rig.history.left)
        assertNotSame(before, app.history.page.value)
        assertEquals("3 sets · 24 reps", ((app.history.page.value as LogPage).list as RecentDays).days.single().meta)
    }
}
