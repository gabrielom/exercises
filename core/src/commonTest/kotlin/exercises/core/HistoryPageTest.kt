package exercises.core

import exercises.core.fakes.FakeZone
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
 * The History screen in plain words. That it is the classic app's screen is
 * what the generated cases are for (family L, DiffReplay): they compare
 * every word, square and bar of it after every step. These tests say what
 * the screen is, so that a change to it is read here first: three tiles, a
 * heat map, and a list of days or of weight changes, worked out from the
 * log when the screen is drawn and left alone until it is drawn again.
 *
 * What stands in them as expected is what the classic app's own code said of
 * the same log. The cases hold every value to it, these the few that are
 * written out here.
 */
class HistoryPageTest {
    private val lat = "lat-machine"
    private val legs = "leg-press-90"
    private val push = "push-up"

    // The exercises these tests stand on, as the catalog has them. If the catalog changes, this says so first.
    @Test fun theCatalogStillHoldsWhatTheseTestsStandOn() {
        fun about(id: String) = Catalog.byId(id)!!.let { listOf(it.name, it.cat, it.group) }
        assertEquals(listOf("Lat Pulldown Machine", "gym", "g"), about(lat))
        assertEquals(listOf("Leg Press 90°", "gym", "d"), about(legs))
        assertEquals(listOf("Leg Extension · Iso Hold", "gym", "h"), about("leg-extension-iso"))
        assertEquals(listOf("Forward Fold", "stretch", "hams"), about("forward-fold"))
        assertEquals(listOf("cal", null), about(push).drop(1))
        assertEquals(listOf("Pec Deck Fly", "gym", "a"), about("pec-deck"))
    }

    // ————— coming and going —————

    @Test fun theScreenIsDrawnAtItsTabAndComesOnAsItWasMade() {
        val rig = HistoryRig().sets("2027-01-14", push, 20).weight("2027-01-13", lat, 35.0, 37.5)
        assertNull(rig.page, "the app starts on Exercises, and History has no page")
        rig.shown()
        assertFalse(rig.drawn.showsWeights)
        assertNull(rig.day("2027-01-14").open)

        // Its own tab draws it again, as it stands.
        rig.history.toggleDay("2027-01-14")
        val open = rig.page
        rig.shown()
        assertNotSame(open, rig.page)
        assertEquals(1, rig.day("2027-01-14").open?.size, "a tap on its own tab closed the day")
        rig.history.toggleWeights()
        rig.shown()
        assertTrue(rig.drawn.showsWeights, "a tap on its own tab went back to the days")

        // Another screen takes it away, and it comes back on its days, with none of them open.
        for (other in listOf(Screens.EXERCISES, Screens.ROUTINE)) {
            rig.screens.show(other)
            assertNull(rig.page, "History has a page under $other")
            rig.shown()
            assertFalse(rig.drawn.showsWeights)
            assertNull(rig.day("2027-01-14").open)
            assertTrue(rig.history.openSettings())
        }
        rig.screens.show(Screens.EXERCISES)
        rig.shown()
        assertTrue(rig.page is LogPage, "History came back on Settings")
    }

    @Test fun settingsAreAPageOfTheScreenAndTheWayBackLeadsToTheDays() {
        val rig = HistoryRig().sets("2027-01-14", push, 20).shown()
        rig.history.toggleWeights()
        assertFalse(rig.history.closeSettings(), "there was a way back from the list")
        assertTrue(rig.history.openSettings())
        assertTrue(rig.page is SettingsPage)
        assertFalse(rig.history.openSettings(), "Settings came on twice")
        // Nothing of the list can be tapped here.
        rig.history.toggleDay("2027-01-14")
        rig.history.toggleWeights()
        rig.shown()
        assertTrue(rig.page is SettingsPage, "a tap on its own tab left Settings")
        assertTrue(rig.history.closeSettings())
        assertFalse(rig.drawn.showsWeights)
        // Under another tab neither button is there.
        rig.screens.show(Screens.EXERCISES)
        assertFalse(rig.history.openSettings())
        assertFalse(rig.history.closeSettings())
        assertNull(rig.page)
    }

    @Test fun betweenTwoDrawingsTheScreenStaysAsItIs() {
        val rig = HistoryRig().sets("2027-01-15", push, 20).shown()
        val before = rig.page
        rig.store.logSet(AppRig.set(lat))
        // Past midnight.
        rig.clock.advance(20 * 3_600_000)
        assertSame(before, rig.page)
        assertEquals(listOf("Today"), rig.days.map { it.label })
        rig.history.toggleDay("2027-01-15")
        assertEquals(listOf("Yesterday" to "2 sets · 28 reps"), rig.days.map { it.label to it.meta })
    }

    @Test fun aTapOnWhatIsNotThereDoesNothing() {
        val rig = HistoryRig().sets("2027-01-14", push, 20).shown()
        val before = rig.page
        rig.history.toggleDay("2027-01-13")
        assertSame(before, rig.page)
        rig.history.toggleWeights()
        val weights = rig.page
        rig.history.toggleDay("2027-01-14")
        assertSame(weights, rig.page, "a day was opened that the list of weight changes does not show")
        rig.screens.show(Screens.EXERCISES)
        rig.history.toggleDay("2027-01-14")
        rig.history.toggleWeights()
        rig.history.redraw()
        assertNull(rig.page, "History was drawn under another tab")
    }

    // ————— the tiles —————

    @Test fun withNothingLoggedAndNoWeightChangedTheScreenSaysSo() {
        val rig = HistoryRig().shown()
        assertSame<Any?>(EmptyHistory, rig.page)
        rig.history.toggleWeights()
        rig.history.toggleDay("2027-01-14")
        assertSame<Any?>(EmptyHistory, rig.page)
        assertTrue(rig.history.openSettings(), "the gear stands on the empty screen too")
        assertTrue(rig.history.closeSettings())
        assertSame<Any?>(EmptyHistory, rig.page)

        // A weight change alone is history too. The list has no day then, and nothing was logged "since".
        rig.weight("2025-12-11", lat, 40.0, 41.0).shown()
        assertEquals(listOf("+1", 0, 0, null), listOf(rig.drawn.added, rig.drawn.streak, rig.drawn.sessions, rig.drawn.since))
        assertEquals(emptyList(), rig.days)
        // While no set is logged the heat map goes back to the first change, also while it counts sets.
        assertEquals("2025-12-08 · 0 sets", rig.drawn.weeks.first().days.first().title)
    }

    @Test fun theTilesSumUpTheLog() {
        val rig = HistoryRig().sets("2026-11-20", lat, 12, 12, 12, w = 35.0).sets("2027-01-13", lat, 12, 12, 10, w = 37.5).sets("2027-01-14", push, 20).shown()
        assertEquals("+2.5", rig.drawn.added, "a set with another weight is a change too")
        assertEquals(2, rig.drawn.streak)
        assertEquals(2, rig.drawn.sessions)
        assertEquals("Nov 2026", rig.drawn.since)
        rig.sets("2027-01-15", lat, 10, w = 30.0).shown()
        assertEquals("-5", rig.drawn.added)
        // A tenth and two tenths are no more than three tenths.
        rig.sets("2027-01-15", lat, 10, w = 35.1).sets("2027-01-15", lat, 10, w = 35.3).shown()
        assertEquals("+0.3", rig.drawn.added)
    }

    @Test fun theStreakIsTheDaysWithoutAGapUpToTodayOrYesterday() {
        fun tiles(vararg days: String) = HistoryRig().also { rig -> days.forEach { rig.sets(it, push, 10) } }.shown().drawn.let { it.streak to it.sessions }
        assertEquals(1 to 1, tiles("2027-01-15"))
        assertEquals(1 to 1, tiles("2027-01-14"), "nothing is logged today yet")
        assertEquals(0 to 1, tiles("2027-01-13"), "yesterday was a gap")
        assertEquals(1 to 2, tiles("2027-01-13", "2027-01-15"))
        assertEquals(2 to 3, tiles("2027-01-11", "2027-01-13", "2027-01-14"))
        assertEquals(4 to 4, tiles("2027-01-12", "2027-01-13", "2027-01-14", "2027-01-15"))
        // The week is seven days with today, and a day that has not begun here counts among them.
        assertEquals(0 to 1, tiles("2027-01-08", "2027-01-09"))
        assertEquals(1 to 2, tiles("2027-01-15", "2027-01-16"))
    }

    // ————— the heat map —————

    @Test fun theHeatMapGoesFromTheWeekOfTheFirstDayToThisSunday() {
        val rig = HistoryRig().sets("2027-01-13", push, 10).shown()
        assertEquals(listOf("Dec:0000000", ":0000000", ":0000000", "Jan:0000000", ":00100.."), rig.heat(), "five weeks at least")
        assertEquals(listOf("2027-01-11 · 0 sets", "2027-01-17 · 0 sets"), rig.drawn.weeks.last().days.let { listOf(it.first().title, it.last().title) })

        // The first day is a Monday, five weeks and a day ago, and then the Sunday before it.
        rig.sets("2026-12-07", push, 10).shown()
        assertEquals(6, rig.drawn.weeks.size)
        assertEquals("Dec:1000000", rig.heat().first())
        rig.sets("2026-12-06", push, 10).shown()
        assertEquals(listOf("Nov:0000001", "Dec:1000000", ":0000000", ":0000000", ":0000000", "Jan:0000000", ":00100.."), rig.heat())
        // It does not get smaller when it counts weight changes.
        rig.weight("2027-01-12", lat, 40.0, 41.0).shown()
        rig.history.toggleWeights()
        assertEquals(listOf("Nov:0000000", "Dec:0000000", ":0000000", ":0000000", ":0000000", "Jan:0000000", ":01000.."), rig.heat())
        assertEquals("2027-01-12 · 1 change", rig.drawn.weeks.last().days[1].title)
    }

    @Test fun aSquareIsColouredByHowMuchWasDone() {
        val rig = HistoryRig()
        for ((day, n) in listOf("2027-01-04" to 11, "2027-01-05" to 12, "2027-01-06" to 23, "2027-01-07" to 24)) rig.sets(day, push, *IntArray(n) { 10 })
        // One change on the first day, two on the next, and so on, each of another exercise.
        val weighted = Catalog.exercises.filter { it.weight != null }.iterator()
        for ((day, n) in listOf("2027-01-04" to 1, "2027-01-05" to 2, "2027-01-06" to 3, "2027-01-07" to 4)) repeat(n) { rig.weight(day, weighted.next().id, 40.0, 41.0) }
        rig.shown()
        assertEquals("Jan:1223000", rig.heat()[3])
        assertEquals("2027-01-07 · 24 sets", rig.drawn.weeks[3].days[3].title)
        rig.history.toggleWeights()
        assertEquals("Jan:1223000", rig.heat()[3])
        assertEquals("2027-01-07 · 4 changes", rig.drawn.weeks[3].days[3].title)
    }

    /**
     * The classic app steps through the calendar in days of 24 hours, and so
     * does this. Within an hour of midnight such a step over a turn of the
     * clocks does not end on the next day: a day is passed over, or stands
     * twice, and every week before it begins a day off.
     */
    @Test fun whereTheClocksTurnedTheSquaresFollowTheClassicApp() {
        // New York in 2027: an hour forward on 14 March, and back on 7 November.
        val hour = 3_600_000L
        val newYork = FakeZone(-5 * hour, listOf(1_805_007_600_000 to -4 * hour, 1_825_567_200_000 to -5 * hour))
        fun squares(now: Long, day: String): List<String> {
            val rig = HistoryRig(newYork)
            rig.clock.now = now
            return rig.sets(day, push, 10).shown().drawn.weeks.flatMap { it.days }.map { it.day }
        }
        // Half past midnight on 20 March: the 14th is not there.
        val spring = squares(1_805_517_000_000, "2027-03-19")
        assertEquals(listOf("2027-03-13", "2027-03-15"), spring.filter { it in "2027-03-13".."2027-03-15" })
        assertEquals(listOf("2027-02-14", "2027-03-21"), listOf(spring.first(), spring.last()))
        // Half past eleven in the evening of 9 November: the 7th is there twice.
        val autumn = squares(1_825_821_000_000, "2027-11-08")
        assertEquals(listOf("2027-11-06", "2027-11-07", "2027-11-07", "2027-11-08"), autumn.filter { it in "2027-11-06".."2027-11-08" })
        assertEquals(listOf(35, 35), listOf(spring.size, autumn.size))
        // At noon the same weeks are whole.
        assertEquals(35, squares(1_805_517_000_000 + 12 * hour, "2027-03-19").toSet().size)
    }

    // ————— the days —————

    @Test fun whereTheClocksTurnedYesterdayAndTheStreakFollowTheClassicApp() {
        // The same clocks. Both go back by 24 hours at a time, so late or early on such a day they miss a day or meet one twice.
        val hour = 3_600_000L
        val newYork = FakeZone(-5 * hour, listOf(1_805_007_600_000 to -4 * hour, 1_825_567_200_000 to -5 * hour))
        fun shows(now: Long, vararg days: String): Pair<Int, List<String>> {
            val rig = HistoryRig(newYork)
            rig.clock.now = now
            days.forEach { rig.sets(it, push, 10) }
            return rig.shown().let { it.drawn.streak to it.days.map { day -> day.label } }
        }
        val spring = arrayOf("2027-03-12", "2027-03-13", "2027-03-14", "2027-03-15")
        assertEquals(3 to listOf("Today", "Sun, Mar 14", "Yesterday", "Fri, Mar 12"), shows(1_805_085_000_000, *spring), "half past midnight on 15 March")
        assertEquals(4 to listOf("Today", "Yesterday", "Sat, Mar 13", "Fri, Mar 12"), shows(1_805_085_000_000 + hour, *spring), "an hour later")
        val autumn = arrayOf("2027-11-05", "2027-11-06", "2027-11-07")
        assertEquals(4 to listOf("Today", "Sat, Nov 6", "Fri, Nov 5"), shows(1_825_648_200_000, *autumn), "half past eleven in the evening of 7 November")
        assertEquals(3 to listOf("Today", "Yesterday", "Fri, Nov 5"), shows(1_825_648_200_000 - 2 * hour, *autumn), "two hours earlier")
    }

    @Test fun aDayOfTheListSaysWhatWasDone() {
        val rig = HistoryRig()
            .sets("2026-11-20", lat, 12, 12, 12, w = 35.0)
            .sets("2027-01-13", lat, 12, 12, 10, w = 37.5).sets("2027-01-13", legs, 10, w = 90.0)
            .sets("2027-01-13", "leg-extension-iso", 60, 45, w = 70.0, mode = "time").sets("2027-01-13", "forward-fold", 60, mode = "time")
            .sets("2027-01-14", push, 20)
            .shown()
        assertEquals(
            listOf(
                DayRow("2027-01-14", "Yesterday", "1 set · 20 reps", listOf("Calisthenics"), null),
                // What was held for a time has no reps, and so no part in the kilograms.
                DayRow("2027-01-13", "Wed, Jan 13", "7 sets · 44 reps · 2,175 kg", listOf("Séries D · G · H", "Hamstrings"), null),
                DayRow("2026-11-20", "Fri, Nov 20", "3 sets · 36 reps · 1,260 kg", listOf("Série G"), null),
            ),
            rig.days,
        )
        assertEquals(HistoryTarget.Day("2027-01-13"), rig.day("2027-01-13").id.target)
    }

    @Test fun theChipsStandTheBusiestFirstWithTheSériesTogetherInFront() {
        val rig = HistoryRig().sets("2027-01-14", push, 10, 10, 10).sets("2027-01-14", "forward-fold", 60, 60, mode = "time").sets("2027-01-14", lat, 10, w = 35.0).sets("2027-01-14", "cat-cow", 60, 60, mode = "time").shown()
        assertEquals(listOf("Série G", "Calisthenics", "Hamstrings", "Warm-up"), rig.days[0].chips)
        rig.sets("2027-01-14", "pec-deck", 10, w = 40.0).shown()
        assertEquals(listOf("Séries A · G", "Calisthenics", "Hamstrings", "Warm-up"), rig.days[0].chips)
        // An exercise that is no longer in the catalog belongs to nothing.
        assertEquals(emptyList(), HistoryRig().sets("2027-01-14", "old-move", 10).shown().days[0].chips)
    }

    @Test fun anOpenDayShowsItsExercisesUnderTheGroupsTheyBelongTo() {
        val rig = HistoryRig()
            .sets("2026-11-20", lat, 12, 12, 12, w = 35.0)
            .sets("2027-01-13", lat, 12, 12, 10, w = 37.5).sets("2027-01-13", legs, 10, w = 90.0)
            .sets("2027-01-13", "leg-extension-iso", 60, 45, w = 70.0, mode = "time").sets("2027-01-13", "forward-fold", 60, mode = "time")
            .sets("2027-01-13", lat, 8, w = 40.0)
            .shown()
        rig.history.toggleDay("2027-01-13")
        val open = rig.day("2027-01-13").open!!
        // In the order they were trained, and what was trained twice stands once.
        assertEquals(listOf("Série G · Back & biceps", "Série D · Legs & glutes", "Série H · Legs & lower back", "Hamstrings"), open.map { it.label })
        val rows = open.map { it.exercises.single() }
        assertEquals(
            listOf(
                listOf("Lat Pulldown Machine", "4 sets · 8–12 reps", "40 kg"), listOf("Leg Press 90°", "1 set · 10 reps", "90 kg"),
                listOf("Leg Extension · Iso Hold", "2 sets · 0:45–1:00", "70 kg"), listOf("Forward Fold", "1 set · 1:00", null),
            ),
            rows.map { listOf(it.name, it.detail, it.weight) },
        )
        assertEquals(HistoryTarget.OneExercise("2027-01-13", lat), rows[0].id.target)
        assertEquals(listOf(null, null, null, null, "Oct–Nov · 35 kg", "Dec–Jan · 40 kg"), rows[0].bars.map { if (it.weight == null) null else it.title })
        assertEquals("Feb–Mar · no sets", rows[0].bars[0].title)
        // A day that belongs to one group has nothing above its rows, and a tap on another day closes this one.
        rig.history.toggleDay("2026-11-20")
        assertNull(rig.day("2027-01-13").open)
        assertEquals(listOf<String?>(null), rig.day("2026-11-20").open!!.map { it.label })
        rig.history.toggleDay("2026-11-20")
        assertTrue(rig.days.all { it.open == null })
    }

    @Test fun theBarsOfAnExerciseAreTheYearThatEndsWithItsDay() {
        val rig = HistoryRig()
            .sets("2025-12-20", lat, 10, w = 20.0).sets("2026-02-10", lat, 10, w = 30.0).sets("2026-05-02", lat, 10, w = 25.0).sets("2026-05-30", lat, 10, 10, w = 32.5)
            .sets("2026-08-01", lat, 10, w = 1.0).sets("2026-12-01", lat, 10, w = 50.0).sets("2027-01-14", lat, 10, w = 40.0)
            .shown()
        fun bars(day: String): List<Pair<String, Double?>> {
            rig.history.toggleDay(day)
            return rig.day(day).open!!.single().exercises.single().bars.map { it.title to it.height }
        }
        assertEquals(
            // The last day of each two months counts, and no bar is lower than an eighth or so: 1 kg is a fortieth of 40.
            listOf("Feb–Mar · 30 kg" to 75.0, "Apr–May · 32.5 kg" to 81.0, "Jun–Jul · no sets" to null, "Aug–Sep · 1 kg" to 12.0, "Oct–Nov · no sets" to null, "Dec–Jan · 40 kg" to 100.0),
            bars("2027-01-14"),
        )
        assertEquals(
            listOf("Jun–Jul · no sets" to null, "Aug–Sep · no sets" to null, "Oct–Nov · no sets" to null, "Dec–Jan · 20 kg" to 62.0, "Feb–Mar · 30 kg" to 92.0, "Apr–May · 32.5 kg" to 100.0),
            bars("2026-05-30"),
        )
    }

    @Test fun noMoreThanThirtyDaysAreListed() {
        val rig = HistoryRig()
        val days = (0L until 32).map { Calendar.dayString(Calendar.dayOfDate(2027, 1, 15) - it) }
        days.reversed().forEach { rig.sets(it, push, 10) }
        rig.shown()
        assertEquals(days.take(30), rig.days.map { it.day })
        assertEquals(32, rig.drawn.streak, "the tiles count every day")
        assertEquals("2026-12-15 · 1 sets", rig.drawn.weeks.flatMap { it.days }.first { it.count > 0 }.title)
        // A day beyond the list cannot be opened.
        val before = rig.page
        rig.history.toggleDay(days[30])
        assertSame(before, rig.page)
    }

    // ————— the weight changes —————

    @Test fun aWeightChangeIsAnEditOrASetWithAnotherWeight() {
        val rig = HistoryRig()
            .sets("2027-01-02", lat, 10, w = 35.0)
            // Edited, and then trained with it: one change and not two.
            .weight("2027-01-05", lat, 35.0, 40.0).sets("2027-01-05", lat, 10, w = 40.0)
            .weight("2027-01-10", "pec-deck", 40.0, 42.5)
            .sets("2027-01-11", lat, 10, w = 37.5)
            .shown()
        rig.history.toggleWeights()
        val list = rig.drawn.list as WeightChanges
        assertEquals(listOf("January 2027"), list.months.map { it.title })
        assertEquals(
            listOf(
                ChangeRow(RowId(HistoryTarget.OneExercise("2027-01-11", lat)), "Lat Pulldown Machine", "4d ago · Série G", "40 → 37.5 kg", Way.DOWN, "-2.5"),
                ChangeRow(RowId(HistoryTarget.WeightChange("2027-01-10", "pec-deck")), "Pec Deck Fly", "5d ago · Série A", "40 → 42.5 kg", Way.UP, "+2.5"),
                ChangeRow(RowId(HistoryTarget.WeightChange("2027-01-05", lat)), "Lat Pulldown Machine", "1w ago · Série G", "35 → 40 kg", Way.UP, "+5"),
            ),
            rig.changes,
        )
        assertEquals("+5", rig.drawn.added)
        // With none there is a list all the same, and it is empty.
        val none = HistoryRig().sets("2027-01-02", push, 10).shown()
        none.history.toggleWeights()
        assertEquals(emptyList(), (none.drawn.list as WeightChanges).months)
        assertEquals("+0", none.drawn.added)
    }

    @Test fun aChangeSaysHowLongAgoItWasFromMidnightToMidnight() {
        val rig = HistoryRig()
        val ago = listOf(400, 45, 44, 30, 29, 11, 10, 7, 6, 2, 1, 0, -1)
        ago.forEachIndexed { i, n -> rig.weight(Calendar.dayString(Calendar.dayOfDate(2027, 1, 15) - n), lat, 40.0 + i, 41.0 + i) }
        rig.shown()
        rig.history.toggleWeights()
        assertEquals(
            listOf("Today", "Today", "yesterday", "2d ago", "6d ago", "1w ago", "1w ago", "2w ago", "4w ago", "1mo ago", "1mo ago", "2mo ago", "13mo ago"),
            rig.changes.map { it.line.substringBefore(" · ") },
        )
        assertEquals(listOf("January 2027", "December 2026", "December 2025"), (rig.drawn.list as WeightChanges).months.map { it.title })
        // Late in the evening today is still today.
        rig.clock.advance(18 * 3_600_000)
        rig.shown()
        assertEquals(listOf("Today", "Today", "yesterday"), rig.changes.take(3).map { it.line.substringBefore(" · ") })
    }

    // ————— deleting —————

    @Test fun aDeleteSaysWhatWentAndCanBeTakenBack() {
        val rig = HistoryRig().sets("2027-01-14", lat, 10, 10, w = 35.0).sets("2027-01-14", push, 20).sets("2027-01-15", push, 20).weight("2027-01-13", legs, 90.0, 95.0).shown()
        val before = Json.stringify(rig.store.get("log")!!)
        fun message() = rig.toast.state.value!!

        rig.history.delete(rig.day("2027-01-14").id.target)
        assertEquals(listOf("vibrate 14"), rig.fx.take())
        assertEquals("Deleted · Yesterday", message().text)
        assertEquals(listOf("2027-01-15"), rig.days.map { it.day })
        message().undo!!()
        assertEquals(before, Json.stringify(rig.store.get("log")!!))
        assertEquals(listOf("2027-01-15", "2027-01-14"), rig.days.map { it.day })
        assertEquals(emptyList(), rig.fx.take(), "the Undo vibrated")

        rig.history.toggleDay("2027-01-14")
        rig.history.delete(HistoryTarget.OneExercise("2027-01-14", lat))
        assertEquals("Deleted · Lat Pulldown Machine", message().text)
        assertEquals(listOf(push), rig.day("2027-01-14").open!!.flatMap { it.exercises }.map { it.exercise })
        message().undo!!()
        assertEquals(before, Json.stringify(rig.store.get("log")!!))

        rig.history.toggleWeights()
        assertEquals(1, rig.changes.size)
        rig.history.delete(rig.changes[0].id.target)
        assertEquals("Deleted · Leg Press 90°", message().text)
        assertEquals(emptyList(), rig.changes)
        assertEquals(before, Json.stringify(rig.store.get("log")!!), "a weight change took sets along")
        message().undo!!()
        assertEquals(listOf("90 → 95 kg"), rig.changes.map { it.change })

        // Nothing there: nothing vibrates, nothing is said and nothing is drawn.
        rig.fx.take()
        val said = message()
        val page = rig.page
        rig.history.delete(HistoryTarget.Day("2027-01-10"))
        rig.history.delete(HistoryTarget.OneExercise("2027-01-15", lat))
        rig.history.delete(HistoryTarget.WeightChange("2027-01-15", lat))
        assertEquals(emptyList(), rig.fx.take())
        assertSame(said, message())
        assertSame(page, rig.page)
    }

    @Test fun theLastThingDeletedLeavesTheEmptyScreen() {
        val rig = HistoryRig().sets("2027-01-14", push, 20).shown()
        rig.history.delete(rig.days[0].id.target)
        assertSame<Any?>(EmptyHistory, rig.page)
        rig.toast.state.value!!.undo!!()
        assertEquals(listOf("2027-01-14"), rig.days.map { it.day })
    }

    @Test fun aDayThatWasDeletedComesBackClosedAndOneThatRanOutComesBackOpen() {
        val rig = HistoryRig().sets("2027-01-14", push, 20).sets("2027-01-15", push, 20).shown()
        rig.history.toggleDay("2027-01-14")
        rig.history.delete(HistoryTarget.OneExercise("2027-01-14", push))
        assertEquals(listOf("2027-01-15"), rig.days.map { it.day })
        rig.toast.state.value!!.undo!!()
        assertEquals(1, rig.day("2027-01-14").open?.size, "the day of which the last exercise was deleted came back closed")
        rig.history.delete(HistoryTarget.Day("2027-01-14"))
        rig.toast.state.value!!.undo!!()
        assertNull(rig.day("2027-01-14").open, "a day that was deleted whole came back open")
        // Another day that is deleted leaves the open one open.
        rig.history.toggleDay("2027-01-14")
        rig.history.delete(HistoryTarget.Day("2027-01-15"))
        assertEquals(1, rig.day("2027-01-14").open?.size)
    }

    @Test fun anUndoUnderAnotherTabPutsBackWhatWentAndDrawsNothing() {
        val rig = HistoryRig().sets("2027-01-14", push, 20).sets("2027-01-15", push, 20).shown()
        rig.history.delete(HistoryTarget.Day("2027-01-14"))
        rig.screens.show(Screens.EXERCISES)
        rig.toast.state.value!!.undo!!()
        assertEquals(2, rig.store.log().size)
        assertNull(rig.page, "the Undo drew History over the grid")
        rig.history.delete(HistoryTarget.Day("2027-01-15"))
        assertEquals("Deleted · Today", rig.toast.state.value!!.text)
        assertNull(rig.page)
        rig.shown()
        assertEquals(listOf("2027-01-14"), rig.days.map { it.day })
    }

    // ————— what only a file that was edited by hand holds —————

    @Test fun anEntryThatIsNoSetIsPassedOver() {
        val rig = HistoryRig().stored("log", """[null, 7, "a set", [], {"t":1799938800000,"d":"2027-01-14","ex":"push-up","mode":"reps","v":20}]""")
            .stored("wlog", """[null, "x", {"t":1799938800001,"d":"2027-01-14","ex":"lat-machine","from":35,"to":40}]""").shown()
        assertEquals(listOf("2027-01-14" to "1 set · 20 reps"), rig.days.map { it.day to it.meta })
        assertEquals("+5", rig.drawn.added)
        assertSame<Any?>(EmptyHistory, HistoryRig().stored("log", "[null, 7]").shown().page)
    }

    @Test fun aDayThatIsNoTextIsReadAsJavaScriptWritesIt() {
        val rig = HistoryRig().stored("log", """[{"t":1,"ex":"push-up","mode":"reps","v":20},{"t":2,"d":7,"ex":"push-up","mode":"reps","v":20},{"t":3,"d":null,"ex":"push-up","mode":"reps","v":20},{"t":4,"d":"2027-01-14","ex":"push-up","mode":"reps","v":20}]""").shown()
        assertEquals(listOf("undefined" to "Invalid Date", "null" to "Invalid Date", "7" to "Invalid Date", "2027-01-14" to "Yesterday"), rig.days.map { it.day to it.label })
        rig.history.toggleDay("undefined")
        assertEquals("push-up", rig.day("undefined").open!!.single().exercises.single().exercise)
        // The first day in the order of texts is "2027-01-14", so there is a heat map.
        assertEquals(5, rig.drawn.weeks.size)
        assertEquals(0, HistoryRig().stored("log", """[{"t":1,"d":"","ex":"push-up","mode":"reps","v":20}]""").shown().drawn.weeks.size, "a first day that is no day leaves no heat map")
    }

    @Test fun theCalendarEndsWhereJavaScriptsDoes() {
        assertEquals(CalendarDay(275_760, 9, 12), Calendar.day("275760-09-12"))
        assertEquals(CalendarDay(-271_821, 4, 21), Calendar.day(-271_821.0, 3.0, 21.0))
        // The very last day on either side is one in some time zones and none in others. Here it is none.
        assertNull(Calendar.day("275760-09-13"))
        assertNull(Calendar.day(-271_821.0, 3.0, 20.0))
        // A month before the year 0 is where the classic app's own division puts it: a year early.
        assertEquals(CalendarDay(-2, 12, 1), Calendar.month(-1.0))
        assertEquals(CalendarDay(-1, 1, 1), Calendar.month(-12.0))
        assertEquals("Dec", Calendar.month(-1.0)?.let(English::month))
    }

    @Test fun whatJavaScriptCannotMakeATextOfIsLeftOut() {
        // An object that brings its own "toString" stops the classic app. Its neighbours are shown here.
        val odd = """{"t":5,"d":"2027-01-13","ex":"lat-machine","mode":"reps","v":{"toString":1,"valueOf":1},"w":35}"""
        val good = """{"t":6,"d":"2027-01-14","ex":"push-up","mode":"reps","v":20}"""
        val rig = HistoryRig().stored("log", "[$odd,$good]").stored("wlog", """[{"t":7,"d":"2027-01-14","ex":{"toString":1},"from":1,"to":2},{"t":8,"d":"2027-01-14","ex":"lat-machine","from":35,"to":40}]""").shown()
        assertEquals(listOf("2027-01-14"), rig.days.map { it.day })
        rig.history.toggleWeights()
        assertEquals(listOf("35 → 40 kg"), rig.changes.map { it.change })
        // Such an entry alone leaves the screen empty, and it can be opened all the same.
        assertSame<Any?>(EmptyHistory, HistoryRig().stored("log", "[$odd]").shown().page)
    }

    @Test fun numbersThatAreTextsAreCountedAsJavaScriptCountsThem() {
        val rig = HistoryRig().stored("log", """[{"t":1,"d":"2027-01-14","ex":"lat-machine","mode":"reps","v":10,"w":"35.5"},{"t":2,"d":"2027-01-14","ex":"lat-machine","mode":"reps","v":"12","w":40}]""").shown()
        // Reps are joined on where one of them is a text. Kilograms are multiplied, which makes numbers of both.
        assertEquals("2 sets · 1012 reps · 835 kg", rig.days[0].meta)
        rig.history.toggleDay("2027-01-14")
        assertEquals(listOf("2 sets · 10–12 reps", "40 kg"), rig.days[0].open!!.single().exercises.single().let { listOf(it.detail, it.weight) })
        // Where one is no number at all there are no kilograms to tell of.
        val word = HistoryRig().stored("log", """[{"t":1,"d":"2027-01-14","ex":"lat-machine","mode":"reps","v":"ten","w":35},{"t":2,"d":"2027-01-14","ex":"lat-machine","mode":"reps","v":10,"w":35}]""").shown()
        assertEquals("2 sets · 0ten10 reps", word.days[0].meta)
        word.history.toggleDay("2027-01-14")
        assertEquals(listOf("2 sets · NaN–NaN reps", "35 kg"), word.days[0].open!!.single().exercises.single().let { listOf(it.detail, it.weight) })
        // Such a weight has a bar without a height, which a page shows as nothing, and the other bars keep theirs.
        val heavy = HistoryRig().stored("log", """[{"t":1,"d":"2026-11-17","ex":"lat-machine","mode":"reps","v":10,"w":"heavy"},{"t":2,"d":"2027-01-14","ex":"lat-machine","mode":"reps","v":10,"w":40}]""").shown()
        heavy.history.toggleDay("2027-01-14")
        assertEquals(
            listOf("Aug–Sep · no sets" to null, "Oct–Nov · NaN kg" to null, "Dec–Jan · 40 kg" to 100.0),
            heavy.days[0].open!!.single().exercises.single().bars.drop(3).map { it.title to it.height },
        )
        heavy.history.toggleDay("2026-11-17")
        assertNull(heavy.days[1].open!!.single().exercises.single().weight)
        // And beside a set that has a weight it takes that weight's place.
        val both = HistoryRig().stored("log", """[{"t":1,"d":"2027-01-14","ex":"lat-machine","mode":"reps","v":10,"w":"heavy"},{"t":2,"d":"2027-01-14","ex":"lat-machine","mode":"reps","v":10,"w":40}]""").shown()
        both.history.toggleDay("2027-01-14")
        assertEquals(
            listOf(null, "Dec–Jan · NaN kg", null),
            both.days[0].open!!.single().exercises.single().let { row -> listOf(row.weight, row.bars.last().title, row.bars.last().height) },
        )
        // A weight of "35.5" and one of 35.5 are not the same to JavaScript, and nothing lies between them.
        val flat = HistoryRig().stored("log", """[{"t":1,"d":"2027-01-14","ex":"lat-machine","mode":"reps","v":10,"w":"35.5"},{"t":2,"d":"2027-01-14","ex":"lat-machine","mode":"reps","v":10,"w":35.5}]""").shown()
        flat.history.toggleWeights()
        assertEquals(listOf("35.5 → 35.5 kg" to "±0"), flat.changes.map { it.change to it.delta })
        assertEquals(Way.FLAT, flat.changes[0].way)
    }

    @Test fun aNumberAndItsTextAreTwoExercises() {
        val rig = HistoryRig().stored("log", """[{"t":1,"d":"2027-01-14","ex":7,"mode":"reps","v":10,"w":10},{"t":2,"d":"2027-01-14","ex":"7","mode":"reps","v":12,"w":20},{"t":3,"d":"2027-01-14","ex":7,"mode":"reps","v":10,"w":10}]""").shown()
        rig.history.toggleDay("2027-01-14")
        assertEquals(
            listOf(listOf("7", "2 sets · 10 reps", "10 kg"), listOf("7", "1 set · 12 reps", "20 kg")),
            rig.days[0].open!!.single().exercises.map { listOf(it.name, it.detail, it.weight) },
        )
    }

    @Test fun afterAWeightThatWasClearedAChangeStartsFromWhatTheNextEditSays() {
        val rig = HistoryRig().stored("wlog", """[{"t":5,"d":"2027-01-14","ex":"lat-machine","from":35,"to":null},{"t":6,"d":"2027-01-14","ex":"lat-machine","from":40,"to":45}]""").shown()
        rig.history.toggleWeights()
        assertEquals(listOf("40 → 45 kg" to "+5", "35 → null kg" to "-35"), rig.changes.map { it.change to it.delta })
        assertEquals("-30", rig.drawn.added)
    }

    // ————— the chips of a day —————

    @Test fun chipsAreDroppedOffTheEndUntilTheRestFits() {
        val widths = listOf(60.0, 40.0, 50.0)
        // 60 + 4 + 40 + 4 + 50 is 158. One less, and the last goes: 104, and the 18 of "…" with its gap.
        assertEquals(3, Chips.shown(widths, more = 18.0, room = 158.0))
        assertEquals(2, Chips.shown(widths, more = 18.0, room = 157.9))
        assertEquals(2, Chips.shown(widths, more = 18.0, room = 126.0))
        assertEquals(1, Chips.shown(widths, more = 18.0, room = 125.9))
        assertEquals(1, Chips.shown(widths, more = 18.0, room = 82.0))
        assertEquals(0, Chips.shown(widths, more = 18.0, room = 81.9))
        assertEquals(3, Chips.shown(widths, more = 18.0, room = 0.0), "a row that is not laid out drops nothing")
        assertEquals(1, Chips.shown(listOf(60.0), more = 18.0, room = 60.0), "the last chip needs no room behind it")
        assertEquals(0, Chips.shown(emptyList(), more = 18.0, room = 60.0))
        assertEquals(2, Chips.shown(widths, more = 18.0, room = 129.0, gap = 5.0))
        assertEquals(1, Chips.shown(widths, more = 18.0, room = 127.9, gap = 5.0))
    }

    // ————— the language —————

    /** A language made of whatever a test says. */
    private class Words(val month: String, val point: String = ",") : Language {
        var asked = 0
        override fun weekdayAndDay(day: CalendarDay) = "${day.day}. $month".also { asked++ }
        override fun month(day: CalendarDay) = month
        override fun monthAndYear(day: CalendarDay) = "$month ${day.year}"
        override fun wholeMonthAndYear(day: CalendarDay) = "$month ${day.year}"
        override fun date(day: CalendarDay) = "${day.day}.${day.month}.${day.year}"
        override fun number(n: Double) = "1${point}5"
    }

    @Test fun theDevicesOwnWordsAreUsedWhereTheAppCanWriteThem() {
        val latin = (' '..'~').toSet() + ('\u00A0'..'\u00FF')
        val day = CalendarDay(2026, 12, 25)
        val portuguese = Words("março").orEnglish { it in latin }
        assertEquals(listOf("25. março", "março", "março 2026", "março 2026", "25.12.2026", "1,5"), with(portuguese) { listOf(weekdayAndDay(day), month(day), monthAndYear(day), wholeMonthAndYear(day), date(day), number(1.5)) })
        // One word it cannot write, wherever it comes, and all of it is English: also the numbers, and from the first word on.
        for (other in listOf(Words("Δεκ"), Words("dez", point = "\u066B"))) {
            val english = other.orEnglish { it in latin }
            assertEquals(listOf("1,234.5", "Fri, Dec 25", "Dec", "Dec 2026", "December 2026", "12/25/2026"), with(english) { listOf(number(1234.5), weekdayAndDay(day), month(day), monthAndYear(day), wholeMonthAndYear(day), date(day)) })
        }
        // It is found wherever it stands: in one month alone, on one day of the week, in a sign that only some numbers have.
        class One(val odd: (String) -> Boolean) : Language {
            private fun word(asked: String) = if (odd(asked)) "Δ" else "a"
            override fun weekdayAndDay(day: CalendarDay) = word("day ${Calendar.weekday(Calendar.dayOfDate(day.year.toLong(), day.month, day.day.toLong()))}") + word("month of day ${day.month}")
            override fun month(day: CalendarDay) = word("month ${day.month}")
            override fun monthAndYear(day: CalendarDay) = word("month and year ${day.month}")
            override fun wholeMonthAndYear(day: CalendarDay) = word("whole month ${day.month}")
            override fun date(day: CalendarDay) = word("a date in month ${day.month}")
            override fun number(n: Double) = word(if (n < 0) "below nothing" else if (n % 1 != 0.0) "a fraction" else "whole")
        }
        val places = (1..12).flatMap { listOf("month of day $it", "month $it", "month and year $it", "whole month $it", "a date in month $it") } + (0..6).map { "day $it" } + "below nothing" + "a fraction"
        assertEquals(emptyList(), places.filter { place -> One { it == place }.orEnglish { it in latin }.month(day) != "Dec" })
        assertEquals("a", One { false }.orEnglish { it in latin }.month(day))
        // The year is looked at once.
        val counted = Words("dez")
        val once = counted.orEnglish { it in latin }
        repeat(3) { once.month(day) }
        val looked = counted.asked
        once.weekdayAndDay(day)
        assertEquals(looked + 1, counted.asked)
    }

    // ————— the weeks in a row, which are v2's own —————

    @Test fun theWeeksInARowGoFromMondayToSunday() {
        fun row(vararg days: String): String? = HistoryRig().apply { for (day in days) sets(day, push, 20) }.shown().drawn.inARow
        assertNull(row("2027-01-15"), "one week is no row")
        assertNull(row("2027-01-15", "2027-01-14", "2027-01-11"), "three days of one week")
        assertEquals("2 weeks in a row", row("2027-01-15", "2027-01-04"), "a Friday, and the Monday of the week before")
        assertEquals("2 weeks in a row", row("2027-01-11", "2027-01-10"), "a Monday, and the Sunday before it")
        assertEquals("3 weeks in a row", row("2027-01-12", "2027-01-10", "2027-01-08", "2026-12-28"), "across the year")
        assertEquals("2 weeks in a row", row("2027-01-15", "2027-01-08", "2026-12-27", "2026-12-20"), "up to the week without a set")

        // A week that has only begun takes nothing away, and one that is over does.
        assertEquals("2 weeks in a row", row("2027-01-10", "2027-01-03"))
        assertNull(row("2027-01-03", "2026-12-27", "2026-12-20"))
        // What a clock that was wrong has logged is not counted before its time.
        assertNull(row("2027-01-15", "2027-01-20", "2027-01-27"))
    }

    @Test fun aLongRowIsCountedToItsEnd() {
        val rig = HistoryRig()
        // Every sixth day, for two years and across both ends of summer time in New York.
        val monday = Calendar.dayOfDate(2027, 1, 11)
        for (back in 0L until 122L) rig.sets(Calendar.dayString(monday - back * 6), push, 20)
        assertEquals("105 weeks in a row", rig.shown().drawn.inARow)
    }

    @Test fun theWeeksInARowAreThoseOfTheSetsWhateverTheScreenShows() {
        val rig = HistoryRig().sets("2027-01-14", push, 20).weight("2027-01-05", lat, 35.0, 37.5).shown()
        assertNull(rig.drawn.inARow, "a weight that was changed is no training")
        rig.sets("2027-01-06", push, 20)
        assertNull(rig.drawn.inARow, "the page is what was drawn")
        rig.shown()
        assertEquals("2 weeks in a row", rig.drawn.inARow)
        rig.history.toggleWeights()
        assertTrue(rig.drawn.showsWeights)
        assertEquals("2 weeks in a row", rig.drawn.inARow)

        // A day that is none is in no week.
        rig.stored("log", "[{\"d\":\"2027-01-14\",\"ex\":\"push-up\"},{\"d\":\"soon\",\"ex\":\"push-up\"},{\"ex\":\"push-up\"}]").shown()
        assertNull(rig.drawn.inARow)
    }

    // ————— a day that a link leads to, which is v2's own —————

    @Test fun aLinkOpensItsDayAndThePageSaysWhichItIsOnce() {
        val rig = HistoryRig().sets("2027-01-14", push, 20).sets("2027-01-12", push, 20, 18).sets("2027-01-08", push, 15).shown()
        assertNull(rig.drawn.goTo)
        rig.history.toggleDay("2027-01-14")
        rig.history.openAt("2027-01-12")
        assertEquals("2027-01-12", rig.drawn.goTo)
        assertEquals(listOf("2027-01-12"), rig.days.filter { it.open != null }.map { it.day }, "that day is open and no other")
        val byTap = HistoryRig().sets("2027-01-14", push, 20).sets("2027-01-12", push, 20, 18).sets("2027-01-08", push, 15).shown()
        byTap.history.toggleDay("2027-01-12")
        assertEquals(byTap.day("2027-01-12"), rig.day("2027-01-12"), "as a tap opens it")
        assertEquals(byTap.days.map { it.day }, rig.days.map { it.day })

        // The next drawing says nothing of it, or the page would be pulled back to that day at every tap.
        rig.shown()
        assertNull(rig.drawn.goTo)
        assertNotNull(rig.day("2027-01-12").open)
        rig.history.toggleDay("2027-01-12")
        assertNull(rig.drawn.goTo)
        assertNull(rig.day("2027-01-12").open)
    }

    @Test fun aLinkedDayThatIsOlderThanTheLastThirtyStandsBelowThemUntilAnotherScreenComesOn() {
        val rig = HistoryRig()
        val first = Calendar.dayOfDate(2026, 11, 1)
        for (n in 0L until 40L) rig.sets(Calendar.dayString(first + n), push, 20)
        rig.shown()
        val last = rig.days.map { it.day }
        assertEquals(30, last.size)
        assertEquals("2026-11-11", last.last())

        rig.history.openAt("2026-11-03")
        assertEquals(last + "2026-11-03", rig.days.map { it.day })
        assertNotNull(rig.day("2026-11-03").open)
        assertEquals("2026-11-03", rig.drawn.goTo)
        // It stays while the screen does, closed or open. Another one takes its place.
        rig.history.toggleDay(last.first())
        assertEquals(last + "2026-11-03", rig.days.map { it.day })
        assertNull(rig.day("2026-11-03").open)
        rig.history.openAt("2026-11-01")
        assertEquals(last + "2026-11-01", rig.days.map { it.day })
        // One of the thirty is there once.
        rig.history.openAt("2026-11-11")
        assertEquals(last, rig.days.map { it.day })
        rig.history.openAt("2026-11-10")
        assertEquals(last + "2026-11-10", rig.days.map { it.day }, "the first one that is not")
        rig.screens.show(Screens.EXERCISES)
        rig.shown()
        assertEquals(last, rig.days.map { it.day })
        assertTrue(rig.days.all { it.open == null })
    }

    @Test fun aLinkedDayShowsAmongTheDaysWhateverShowedBefore() {
        val rig = HistoryRig().sets("2027-01-14", push, 20).sets("2027-01-12", push, 20).weight("2027-01-05", lat, 35.0, 37.5).shown()
        rig.history.toggleWeights()
        assertTrue(rig.drawn.showsWeights)
        rig.history.openAt("2027-01-12")
        assertFalse(rig.drawn.showsWeights)
        assertNotNull(rig.day("2027-01-12").open)
    }

    @Test fun aDayWithoutASetOpensNothing() {
        val rig = HistoryRig().sets("2027-01-14", push, 20).weight("2027-01-05", lat, 35.0, 37.5).shown()
        val page = rig.page
        for (day in listOf("2027-01-13", "2027-01-05", "2031-01-01", "", "soon")) rig.history.openAt(day)
        assertSame(page, rig.page)
        // Nor does one while another screen shows.
        rig.screens.show(Screens.EXERCISES)
        rig.history.openAt("2027-01-14")
        assertNull(rig.page)
        assertTrue(rig.shown().days.all { it.open == null })
        // What the log holds besides is of no matter to a link, and neither is a day whose sets are all taken away while it stands there.
        rig.stored("log", """[null,7,"2027-01-14",{"ex":"push-up"},{"t":1,"d":"2027-01-14","ex":"push-up","mode":"reps","v":3}]""").shown()
        rig.history.openAt("2027-01-14")
        assertEquals("2027-01-14", rig.drawn.goTo)
        rig.stored("log", """[{"t":1,"d":"2027-01-12","ex":"push-up","mode":"reps","v":3}]""").shown()
        assertEquals(listOf("2027-01-12"), rig.days.map { it.day })
        assertNull(rig.drawn.goTo)
    }
}
