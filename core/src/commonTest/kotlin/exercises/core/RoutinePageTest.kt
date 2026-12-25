package exercises.core

import exercises.core.fakes.FakeClock
import exercises.core.fakes.FakeDevice
import exercises.core.fakes.MemoryStorage
import exercises.core.fakes.RecordingEffects
import exercises.core.json.Json
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNotSame
import kotlin.test.assertNull
import kotlin.test.assertSame
import kotlin.test.assertTrue

/**
 * The Routine screen in plain words. That it is the classic app's screen is
 * what the generated cases are for (family R, DiffReplay): they compare
 * every word and every width of it after every step. These tests say what
 * the screen is, so that a change to it is read here first: one of three
 * pages, drawn when its tab is tapped and when a série begins a phase,
 * pauses or is left, changed in place by the clock, and otherwise left
 * alone until it is drawn again. And the bar at the foot, which holds the
 * routine's buttons and no tab for as long as a série is live.
 */
class RoutinePageTest {
    private class Rig(routine: String? = null, done: String? = null) {
        val storage = MemoryStorage()
        val clock = FakeClock(1_800_000_000_000L, offsetMinutes = -180)
        val fx = RecordingEffects()
        val store = Store(storage, clock, FakeDevice("Mac", listOf("dev-1"))).also {
            if (routine != null) it.set("routine", Json.parse(routine))
            if (done != null) it.set("routineDone", Json.parse(done))
        }
        val toast = Toast()
        val routine = RoutineEngine(store, clock, fx.effects, toast)
        val screens = Screens(this.routine)

        val page: RoutinePage? get() = this.routine.page.value
        fun overview(): OverviewPage = page as OverviewPage
        fun series(): SeriesPage = page as SeriesPage
        fun card(id: String): SeriesCard = overview().cards.single { it.series.id == id }

        /** So much time passes, and the page's timer comes round once at the end of it. */
        fun after(ms: Long) {
            clock.advance(ms)
            this.routine.tick()
        }

        fun tabs(chosen: String) = TabsBar(Screens.TABS.map { BarTab(it, Screens.TAB_NAMES.getValue(it), it == chosen) })
    }

    private val feet = Catalog.routine.seriesById("feet")!!
    private val psoas = Catalog.routine.seriesById("psoas")!!
    private val pancake = Catalog.routine.seriesById("pancake")!!

    // The routine these tests stand on, as the catalog has it. If the programme changes, this says so first.
    @Test fun theCatalogStillHoldsWhatTheseTestsStandOn() {
        val r = Catalog.routine
        assertEquals(listOf("feet" to 21, "psoas" to 19, "split" to 20, "pancake" to 19), r.series.map { it.id to it.slots.size })
        assertEquals(listOf(60.0, 30.0, 90.0), listOf(r.hold, r.rest, r.slotSeconds))
        assertEquals("Corpo", r.name)
        assertEquals(listOf("Série 1 · Feet & Ankles", "Série 4 · Pancake & Glutes"), listOf(feet.name, pancake.name))
        assertEquals(listOf("Warm-up", "Feet & Ankles"), feet.blocks)
        assertEquals(listOf("leg-swings" to null, "cat-cow" to null), feet.slots.take(2).map { it.ex to it.side })
        assertEquals(listOf("psoas-march" to null, "low-lunge" to "L"), psoas.slots.take(2).map { it.ex to it.side })
    }

    // ————— the overview —————

    @Test fun theOverviewIsDrawnWhenTheRoutineTabIsTapped() {
        val rig = Rig()
        assertNull(rig.page, "the app starts on Exercises, and the routine has no page")
        rig.screens.show(Screens.ROUTINE)
        val page = rig.overview()
        assertEquals(listOf("Corpo", "2h00 · 79 holds", Catalog.routine.tagline), listOf(page.name, page.total, page.tagline))
        // 79 holds of a minute and a half are 118 and a half minutes, which JavaScript rounds up.
        assertEquals(listOf("0", " of 79 holds this cycle", "1h 59 left"), listOf(page.cycleHolds, page.cycleOf, page.cycleLeft))
        assertEquals(listOf<Double?>(0.0, 0.0, 0.0, 0.0), page.segments)
        assertEquals(
            SeriesCard(
                series = feet, title = "Série 1", blocks = "Warm-up · Feet & Ankles", meta = "21 holds · ~32 min", finished = false,
                bar = 0.0, status = "Not started", resumes = false, action = "Start",
            ),
            page.cards[0],
        )
        assertEquals(listOf("Série 1", "Série 2", "Série 3", "Série 4"), page.cards.map { it.title })
        assertEquals(listOf("19 holds · ~29 min", "20 holds · ~30 min", "19 holds · ~29 min"), page.cards.drop(1).map { it.meta })
        assertEquals(rig.tabs(Screens.ROUTINE), rig.screens.bar())
    }

    @Test fun aSérieInFlightAndOneThatIsDoneAreSaidOnTheirCards() {
        val rig = Rig(routine = """{"feet":{"i":20,"phase":"hold","remaining":2}}""", done = """{"psoas":${1_800_000_000_000L - 5 * 86_400_000L}}""")
        rig.screens.show(Screens.ROUTINE)
        val page = rig.overview()
        // 20 of feet's 21 and all 19 of psoas. 40 holds are left, an hour.
        assertEquals(listOf("39", "1h 00 left"), listOf(page.cycleHolds, page.cycleLeft))
        assertEquals(listOf<Double?>(95.0, 100.0, 0.0, 0.0), page.segments)
        assertEquals(listOf("20 of 21 holds", true, "Resume", false, 95.0), rig.card("feet").let { listOf(it.status, it.resumes, it.action, it.finished, it.bar) })
        assertEquals(listOf("Complete · 5d ago", false, "Redo", true, 100.0), rig.card("psoas").let { listOf(it.status, it.resumes, it.action, it.finished, it.bar) })
    }

    @Test fun whatIsStoredAsTextIsWrittenBehindTheOthersAndNotAddedToThem() {
        // JavaScript adds numbers and joins texts: 0 + 3 is 3, 3 + "5" is "35", and from there on everything is joined.
        val rig = Rig(routine = """{"feet":{"i":3,"phase":"hold","remaining":60},"psoas":{"i":"5","phase":"hold","remaining":60}}""")
        rig.screens.show(Screens.ROUTINE)
        val page = rig.overview()
        assertEquals("3500", page.cycleHolds)
        // 79 less 3500 holds is no time at all, and the classic app writes it out all the same.
        assertEquals("-5131 min left", page.cycleLeft)
        assertEquals(listOf("5 of 19 holds", 26.0, "Resume"), rig.card("psoas").let { listOf(it.status, it.bar, it.action) })
        assertEquals(listOf<Double?>(14.0, 26.0, 0.0, 0.0), page.segments)
        // And carrying it on takes the text for the number it reads as.
        rig.routine.resume("psoas")
        assertEquals("Série 2 · 6/19", rig.series().slot)
    }

    @Test fun aWidthThatThePageDoesNotTakeLeavesItsBarFull() {
        val rig = Rig(routine = """{"feet":{"i":-3,"phase":"hold","remaining":60},"psoas":{"i":"abc","phase":"hold","remaining":60},"split":{"i":50,"phase":"hold","remaining":60}}""")
        rig.screens.show(Screens.ROUTINE)
        val page = rig.overview()
        // A width below nothing and one that is no number are not widths. Two and a half bars is one, and the bar cuts it off.
        assertEquals(listOf(null, null, 250.0, 0.0), page.segments)
        assertEquals(listOf(1.0, 1.0, 1.0, 0.0), page.segments.map { Drawn.filled(it) })
        assertEquals(listOf("-3 of 21 holds", "abc of 19 holds", "50 of 20 holds"), page.cards.take(3).map { it.status })
        assertEquals(listOf("-3abc500", "NaN min left"), listOf(page.cycleHolds, page.cycleLeft))
    }

    @Test fun todayStaysOnACardUntilTheScreenIsDrawnAgain() {
        val rig = Rig(done = """{"feet":1800000000000}""")
        rig.screens.show(Screens.ROUTINE)
        assertEquals("Complete · today", rig.card("feet").status)
        val drawn = rig.page
        // Two days on the page has not been touched, and says what it said.
        rig.clock.advance(2 * 86_400_000L)
        rig.routine.tick()
        assertSame(drawn, rig.page)
        // A tap on the tab that shows draws it again, as in the classic app.
        rig.screens.show(Screens.ROUTINE)
        assertEquals("Complete · 2d ago", rig.card("feet").status)
        assertNotSame(drawn, rig.page)
    }

    // ————— a série —————

    @Test fun aSérieIsDrawnWhenItStartsAndItsClockIsChangedInPlace() {
        val rig = Rig()
        rig.screens.show(Screens.ROUTINE)
        rig.routine.start("feet")
        val swings = Catalog.byId("leg-swings")!!
        val first = rig.series()
        assertEquals(
            SeriesPage(
                series = feet, slot = "Série 1 · 1/21", left = "−31:30", exercise = swings, side = null, bar = 0.0, ring = 0.0, clock = "1:00", resting = false,
                rail = feet.slots.take(6).mapIndexed { k, slot ->
                    val ex = Catalog.byId(slot.ex)!!
                    RailItem(ex, if (k == 0) "Now" else ex.name, slot.side, k == 0)
                },
                holdsLeft = "20 holds left",
            ),
            first,
        )
        assertEquals("Hold", first.phase)
        assertEquals(TransportBar(running = true), rig.screens.bar())

        // A second and a half later the clock says 0:59, because it counts a second that has begun as a whole one.
        rig.after(1500)
        val ticked = rig.series()
        assertEquals(listOf("0:59", "−31:29"), listOf(ticked.clock, ticked.left))
        assertEquals(listOf<Double?>(1 - 58.5 / 60, (1.5 / 1890) * 100), listOf(ticked.ring, ticked.bar))
        // Nothing else on the page was touched.
        assertEquals(first.copy(clock = ticked.clock, left = ticked.left, ring = ticked.ring, bar = ticked.bar), ticked)
    }

    @Test fun aPauseDrawsThePageAndTheClockThenRoundsWhereItCountedUp() {
        val rig = Rig()
        rig.screens.show(Screens.ROUTINE)
        rig.routine.start("feet")
        rig.after(1700)
        assertEquals("0:59", rig.series().clock)
        // 58.3 seconds are left. A page that is drawn rounds them, so the clock loses a second at the pause.
        rig.routine.playPause()
        assertEquals("0:58", rig.series().clock)
        assertEquals(TransportBar(running = false), rig.screens.bar())
        assertEquals("Resume", (rig.screens.bar() as TransportBar).playPause)
        // And while it is paused the page is left alone.
        val paused = rig.page
        rig.after(5000)
        assertSame(paused, rig.page)
        rig.routine.playPause()
        assertEquals("0:58", rig.series().clock)
        assertEquals("Pause", (rig.screens.bar() as TransportBar).playPause)
    }

    @Test fun aRestIsSaidUnderTheClockAndTheSideBesideTheName() {
        val rig = Rig(routine = """{"psoas":{"i":1,"phase":"rest","remaining":12}}""")
        rig.screens.show(Screens.ROUTINE)
        rig.routine.resume("psoas")
        val page = rig.series()
        assertEquals(listOf("Série 2 · 2/19", "0:12", "Rest", "L"), listOf(page.slot, page.clock, page.phase, page.side))
        assertTrue(page.resting)
        // 12 of a rest's 30 seconds are left, so three fifths of the ring have run down. The hold before the rest lies behind as well.
        assertEquals(listOf<Double?>(1 - 12.0 / 30, ((90 + 60 + 18) / (19 * 90.0)) * 100), listOf(page.ring, page.bar))
        // The hold that is on says which side with a dot before it, and those after it without.
        assertEquals(listOf("Now" to "· L", Catalog.byId("low-lunge")!!.name to "R"), page.rail.take(2).map { it.label to it.side })
        assertEquals("17 holds left", page.holdsLeft)
    }

    @Test fun aPhaseThatWasStoredLongerThanAPhaseIsBeginsItsRingLateAndItsBarFull() {
        // 200 seconds of a hold of 60: the ring has run down less than nothing, and so has the série.
        val rig = Rig(routine = """{"feet":{"i":0,"phase":"hold","remaining":200}}""")
        rig.screens.show(Screens.ROUTINE)
        rig.routine.resume("feet")
        val page = rig.series()
        assertEquals(listOf("3:20", "−33:50"), listOf(page.clock, page.left))
        assertEquals(1 - 200.0 / 60, page.ring)
        // The lit part of the ring then ends at the top and begins a third of the way round.
        val arc = Drawn.arc(page.ring)
        assertEquals(1.0, arc.to)
        assertTrue(arc.from > 0.333 && arc.from < 0.334, "the ring begins at ${arc.from}")
        // A width below nothing is not taken, at the drawing and at every tick, until the série has caught up with its clock.
        assertNull(page.bar)
        rig.after(100_000)
        assertNull(rig.series().bar)
        assertEquals(1.0, Drawn.filled(rig.series().bar))
        rig.after(45_000)
        assertEquals((5.0 / 1890) * 100, rig.series().bar)
    }

    @Test fun aClockThatWasStoredAsNoTimeAtAllIsWrittenAsItIsAndLeavesTheRingWhole() {
        val rig = Rig(routine = """{"feet":{"i":2,"phase":"hold","remaining":{}}}""")
        rig.screens.show(Screens.ROUTINE)
        rig.routine.resume("feet")
        assertEquals(listOf<Any?>("NaN:NaN", "−NaN:NaN:NaN", null, null), rig.series().let { listOf(it.clock, it.left, it.ring, it.bar) })
        assertEquals(Arc(0.0, 1.0), Drawn.arc(rig.series().ring))
        // It never ends by itself, and a tick changes what is written and nothing that is drawn.
        rig.after(3_600_000)
        assertEquals(listOf<Any?>("NaN:NaN", "−NaN:NaN:NaN", null, null), rig.series().let { listOf(it.clock, it.left, it.ring, it.bar) })
        // The next hold is a hold like any other.
        rig.routine.skip()
        assertEquals(listOf<Any?>("1:00", 0.0), rig.series().let { listOf(it.clock, it.ring) })
    }

    // ————— after the last hold —————

    @Test fun afterTheLastHoldThePageSaysSoAndOffersTheNextSérie() {
        val rig = Rig(routine = """{"feet":{"i":20,"phase":"hold","remaining":2}}""")
        rig.screens.show(Screens.ROUTINE)
        rig.routine.resume("feet")
        assertEquals(listOf("Série 1 · 21/21", "0:02", "0 holds left"), rig.series().let { listOf(it.slot, it.clock, it.holdsLeft) })
        assertEquals(1, rig.series().rail.size)
        rig.fx.take()
        rig.after(2000)
        assertEquals(DonePage(line = "Série 1 complete — 21 holds · 31:30 of work.", next = psoas, nextWord = "Continue · Série 2"), rig.page)
        assertEquals("Série 1 complete", rig.toast.state.value?.text)
        // The série is over, so the tabs are back, with the hold logged and the device told.
        assertNull(rig.routine.state.value)
        assertEquals(rig.tabs(Screens.ROUTINE), rig.screens.bar())
        assertEquals(1, rig.store.log().size)
        assertTrue(rig.fx.take().any { it.startsWith("chime") })

        // "Back to overview" draws the overview, and the card says today.
        rig.routine.overview()
        assertEquals(listOf("Complete · today", "Redo", 100.0), rig.card("feet").let { listOf(it.status, it.action, it.bar) })
        assertEquals(listOf("21", "1h 27 left"), rig.overview().let { listOf(it.cycleHolds, it.cycleLeft) })
    }

    @Test fun afterTheLastSérieThereIsNoNextOneAndAStartBeginsANewCycle() {
        val at = 1_800_000_000_000L
        val rig = Rig(routine = """{"pancake":{"i":18,"phase":"hold","remaining":1}}""", done = """{"feet":$at,"psoas":$at,"split":$at}""")
        rig.screens.show(Screens.ROUTINE)
        rig.routine.resume("pancake")
        rig.after(1000)
        assertEquals(DonePage(line = "Série 4 complete — 19 holds · 28:30 of work.", next = null, nextWord = null), rig.page)
        rig.routine.overview()
        assertEquals(listOf("79", "0 min left"), rig.overview().let { listOf(it.cycleHolds, it.cycleLeft) })
        assertTrue(rig.overview().cards.all { it.finished && it.action == "Redo" })

        // Whatever is started now starts the cycle afresh: the other three are no longer done.
        rig.routine.start("psoas")
        rig.routine.exit()
        assertEquals(listOf("Not started", "0 of 19 holds", "Not started", "Not started"), rig.overview().cards.map { it.status })
        assertEquals(listOf("Start", "Resume", "Start", "Start"), rig.overview().cards.map { it.action })
    }

    // ————— the bar, and the screen that shows —————

    @Test fun aTabThatIsTappedTheMomentASérieHasEndedIsTaken() {
        // The last hold ends, and at that tick the routine's buttons go from the bar and the tabs are back. A finger
        // that was on its way finds a tab, and the tap is taken: on the Routine tab it draws the overview where the
        // page after the série stood.
        val rig = Rig(routine = """{"feet":{"i":20,"phase":"hold","remaining":2}}""")
        rig.screens.show(Screens.ROUTINE)
        rig.routine.resume("feet")
        rig.screens.show(Screens.HISTORY)
        assertEquals(Screens.ROUTINE, rig.screens.state.value.tab, "the clock runs, and no tab is taken")
        rig.after(2000)
        assertTrue(rig.page is DonePage)
        rig.screens.show(Screens.ROUTINE)
        assertEquals("Complete · today", rig.card("feet").status)

        // And on another tab it shows that screen, and the routine has no page.
        rig.screens.show(Screens.HISTORY)
        assertEquals(Screens.HISTORY, rig.screens.state.value.tab)
        assertNull(rig.page)
    }

    @Test fun noTabIsTakenWhileASérieIsLive() {
        val rig = Rig()
        rig.screens.show(Screens.ROUTINE)
        rig.routine.start("feet")
        for (tab in Screens.TABS) {
            rig.screens.show(tab)
            assertEquals(Screens.ROUTINE, rig.screens.state.value.tab, "a tap on $tab while the clock runs")
        }
        assertTrue(rig.page is SeriesPage)
        // Paused it is live all the same.
        rig.routine.playPause()
        rig.screens.show(Screens.HISTORY)
        assertEquals(Screens.ROUTINE, rig.screens.state.value.tab)
        assertEquals(listOf("Routine controls", "Sections"), listOf(rig.screens.bar().says, rig.tabs(Screens.ROUTINE).says))

        // "End" leaves the série where it stands, draws the overview and brings the tabs back.
        rig.routine.exit()
        assertEquals(rig.tabs(Screens.ROUTINE), rig.screens.bar())
        assertEquals("0 of 21 holds", rig.card("feet").status)
        rig.screens.show(Screens.HISTORY)
        assertEquals(Screens.HISTORY, rig.screens.state.value.tab)
        assertEquals(rig.tabs(Screens.HISTORY), rig.screens.bar())
        assertNull(rig.page, "another screen shows, and the routine has no page")
    }

    @Test fun aSérieGoesOnUnderAnotherScreenAndHasNoPageThere() {
        // No tap brings this about, because a live série holds the bar. The classic app's routineControl takes
        // an action wherever the app is, and so does the core.
        val rig = Rig()
        rig.routine.start("feet")
        assertNull(rig.page)
        assertEquals(TransportBar(running = true), rig.screens.bar())
        assertEquals(Screens.EXERCISES, rig.screens.state.value.tab)
        rig.after(61_000)
        assertNull(rig.page)
        assertEquals("rest", rig.routine.state.value?.phase)
        assertEquals(1, rig.store.log().size)
        rig.routine.exit()
        assertNull(rig.page, "leaving it draws no overview where the Routine screen does not show")
        assertEquals(rig.tabs(Screens.EXERCISES), rig.screens.bar())

        // And one that ends there is over as it is anywhere, with no page that says so.
        val end = Rig(routine = """{"feet":{"i":20,"phase":"hold","remaining":2}}""")
        end.routine.resume("feet")
        end.after(2000)
        assertNull(end.routine.state.value)
        assertEquals("Série 1 complete", end.toast.state.value?.text)
        assertNull(end.page)
        assertEquals(end.tabs(Screens.EXERCISES), end.screens.bar())
    }

    @Test fun theScreenComesOnWithTheSériesPageOnlyWhileItsClockRuns() {
        // What the classic app's mountRoutine does. A screen of v2 reaches it through a tap on the tab,
        // which a live série does not take, so these two are for whatever else may mount the screen one day.
        val rig = Rig()
        rig.routine.start("feet")
        rig.routine.mount()
        assertNotNull(rig.page as? SeriesPage)
        rig.routine.playPause()
        rig.routine.leave()
        assertNull(rig.page)
        rig.routine.mount()
        assertNotNull(rig.page as? OverviewPage, "a paused série is live, and the screen comes on with the overview")
        assertEquals(TransportBar(running = false), rig.screens.bar())
        // Its clock has no page to be written on.
        rig.routine.playPause()
        assertNotNull(rig.page as? SeriesPage)
    }

    @Test fun withoutARoutineTheBarAlwaysHoldsTheTabs() {
        val screens = Screens()
        assertEquals(TabsBar(listOf(BarTab("exercises", "Exercises", true), BarTab("routine", "Routine", false), BarTab("history", "History", false))), screens.bar())
        screens.show(Screens.HISTORY)
        assertEquals(listOf(false, false, true), (screens.bar() as TabsBar).tabs.map { it.on })
    }

    // ————— what a browser draws of a number —————

    @Test fun aBarIsFilledByWhatThePageTookAndCutOffAtItsEnd() {
        assertEquals(listOf(0.0, 0.26, 1.0, 1.0, 1.0), listOf(0.0, 26.0, 100.0, 250.0, null).map { Drawn.filled(it) })
        assertEquals(listOf(26.0, 0.0, null, null, null, null), listOf(26.0, 0.0, -14.0, Double.NaN, Double.POSITIVE_INFINITY, Double.NEGATIVE_INFINITY).map { Drawn.width(it) })
        assertEquals(listOf(0.5, -2.5, null, null), listOf(0.5, -2.5, Double.NaN, Double.NEGATIVE_INFINITY).map { Drawn.ring(it) })
    }

    @Test fun theRingIsLitFromTheTopForWhatIsLeftOfThePhase() {
        assertEquals(Arc(0.0, 1.0), Drawn.arc(0.0), "at the start of a phase the ring is whole")
        assertEquals(Arc(0.0, 0.75), Drawn.arc(0.25))
        assertEquals(Arc(0.0, 0.0), Drawn.arc(1.0), "at its end nothing is lit")
        assertEquals(Arc(0.0, 1.0), Drawn.arc(null), "a turn that the page did not take leaves the ring whole")
        // A phase with more time left than a phase has: the ring begins late, and ends at the top.
        assertEquals(Arc(0.5, 1.0), Drawn.arc(-0.5))
        assertEquals(Arc(0.0, 1.0), Drawn.arc(-2.0), "twice a phase too many is a whole ring again")
        assertEquals(Arc(0.0, 0.5), Drawn.arc(-1.5), "and from there it runs down from the top as a ring does")
        assertEquals(Arc(0.0, 0.0), Drawn.arc(-1.0))
    }
}
