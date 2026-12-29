package exercises.core

import exercises.core.AppRig.Companion.exercises
import exercises.core.AppRig.Companion.set
import exercises.core.json.Js
import exercises.core.json.JsonObject
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertNull
import kotlin.test.assertSame
import kotlin.test.assertTrue

/**
 * The app as a screen finds it: what [App] answers the shell and the
 * platform, and that its parts are wired to each other and not to copies.
 * What each part does by itself is in the other tests.
 */
class AppTest {
    /** The first exercise, as a timed one of five seconds and one set. */
    private fun timed(app: App): Exercise = Catalog.exercises.first().also {
        app.store.setPref(it.id, JsonObject.build { put("mode", "time"); put("time", 5); put("sets", 1) })
    }

    // ————— its answer to the shell —————

    @Test fun theAppIsQuietOnlyWhileNothingIsOpenRunningOrOfferedBack() {
        val app = AppRig().start()
        assertTrue(app.quiet())
        assertFalse(app.running())

        val ex = timed(app)
        app.grid.open(ex.id)
        assertFalse(app.quiet(), "quiet with a countdown running")
        assertTrue(app.running())
        app.player.pauseOrResume()
        assertFalse(app.quiet(), "quiet with the player open")
        assertFalse(app.running(), "a countdown that is paused wants ticks")
        app.player.close()
        assertTrue(app.quiet())

        app.routine.start("feet")
        assertFalse(app.quiet(), "quiet with a série running")
        assertTrue(app.running())
        app.routine.playPause()
        assertFalse(app.quiet(), "quiet with a série in its player")
        assertFalse(app.running(), "a série that is paused wants ticks")
        app.routine.exit()
        assertTrue(app.quiet())

        // An Undo that a new start would take away.
        app.toast.say("Deleted · Today") {}
        assertFalse(app.quiet(), "quiet while an Undo is offered")
        val plain = app.toast.also { it.say("Theme: dark") }.state.value!!
        assertTrue(app.quiet(), "a message without an Undo keeps a waiting build from starting")
        app.toast.over(plain)
        assertTrue(app.quiet())
    }

    // ————— time —————

    @Test fun aTickLetsTimePassInThePlayerAndInTheRoutine() {
        val rig = AppRig()
        val app = rig.start()
        val ex = timed(app)
        app.routine.start("feet")
        app.player.open(listOf(ex.id), 0)
        rig.clock.advance(5_000)
        app.tick()
        assertEquals(listOf(ex.id), exercises(app.store), "the player's countdown ran out and logged nothing")
        assertEquals(Catalog.routine.hold - 5, app.routine.state.value!!.remaining)
        assertEquals("hold", app.routine.state.value!!.phase)

        rig.clock.advance(55_000)
        app.tick()
        assertEquals("rest", app.routine.state.value!!.phase)
        assertEquals(2, app.store.log().size, "the hold that ended was not logged")
        // Nothing runs in the player any more, and a tick there is nothing.
        app.player.close()
        app.routine.exit()
        val log = rig.mine("log")
        rig.clock.advance(600_000)
        app.tick()
        assertEquals(log, rig.mine("log"))
        assertFalse(app.running())
    }

    @Test fun awayTheRoutineKeepsItsPlaceAndBackItCatchesUpOnTheTime() {
        val rig = AppRig()
        val app = rig.start()
        app.routine.start("feet")
        rig.clock.advance(20_000)
        app.away()
        val kept = Js.prop(Js.prop(app.store.get("routine"), "feet"), "remaining")
        assertEquals(Catalog.routine.hold - 20, Js.num(kept), "the place was kept as of the start, and not as of leaving")

        // The hold ends while the page is away. Nothing ticks there.
        rig.clock.advance(50_000)
        assertEquals("hold", app.routine.state.value!!.phase)
        rig.routineFx.take()
        app.back()
        assertEquals("rest", app.routine.state.value!!.phase)
        assertEquals(1, app.store.log().size, "the hold that ended while away was not logged")
        assertTrue("wake" in rig.routineFx.take(), "the screen is not asked to stay on again")
    }

    // ————— the History screen —————

    private fun days(app: App): List<Pair<String, String>> = ((app.history.page.value as LogPage).list as RecentDays).days.map { it.label to it.meta }

    @Test fun historyIsDrawnAgainWhenThePlayerThatWasOpenOverItCloses() {
        val rig = AppRig()
        rig.classic.logSet(set("pull-up"))
        val app = rig.start()
        app.screens.show(Screens.HISTORY)
        assertEquals(listOf("Today" to "1 set · 8 reps"), days(app))
        app.player.open(listOf("push-up"), 0)
        app.player.close()
        val before = app.history.page.value
        app.player.close()
        assertSame(before, app.history.page.value, "a player that is not open closed")

        app.player.open(listOf("push-up"), 0)
        app.store.logSet(set("push-up"))
        assertEquals(listOf("Today" to "1 set · 8 reps"), days(app), "the screen changed under the player")
        app.player.close()
        assertEquals(listOf("Today" to "2 sets · 16 reps"), days(app))
        // Over the grid the player closes and there is no History to draw.
        app.screens.show(Screens.EXERCISES)
        app.player.open(listOf("push-up"), 0)
        app.player.close()
        assertNull(app.history.page.value)
    }

    @Test fun thePlayerHasGoneBeforeTheScreenUnderItIsDrawnAgain() {
        val rig = AppRig()
        rig.classic.logSet(set("pull-up"))
        lateinit var app: App
        val gone = ArrayList<Boolean>()
        // The names of the months are asked for while the screen is drawn.
        val watching = object : Language by English {
            override fun month(day: CalendarDay) = English.month(day).also { gone += app.player.state.value == null }
        }
        app = with(rig) { App(storage, clock, device, playerFx.effects, routineFx.effects, language = watching) }
        app.screens.show(Screens.HISTORY)
        app.player.open(listOf("push-up"), 0)
        gone.clear()
        app.player.close()
        assertTrue(gone.isNotEmpty() && gone.all { it }, "a player still stood over the screen as it was drawn: $gone")
    }

    @Test fun backInViewHistoryShowsWhatTheClassicAppLoggedMeanwhile() {
        val rig = AppRig()
        rig.classic.logSet(set("pull-up"))
        val app = rig.start()
        app.screens.show(Screens.HISTORY)
        app.history.toggleDay(app.store.today())
        val before = app.history.page.value
        app.away()
        assertFalse(app.back())
        assertSame(before, app.history.page.value, "drawn again with nothing new")
        app.away()
        rig.clock.advance(60_000)
        rig.classic.logSet(set("dip"))
        assertTrue(app.back())
        assertEquals(listOf("Today" to "2 sets · 16 reps"), days(app))
        assertEquals(listOf("pull-up", "dip"), ((app.history.page.value as LogPage).list as RecentDays).days[0].open!!.flatMap { it.exercises }.map { it.exercise }, "the open day closed")
    }

    @Test fun historyWritesDaysInTheLanguageThatTheAppWasHanded() {
        val rig = AppRig()
        rig.classic.logSet(set("pull-up"))
        rig.clock.advance(3 * Calendar.DAY_MS)
        val other = object : Language by English {
            override fun weekdayAndDay(day: CalendarDay) = "${day.day}/${day.month}"
        }
        for ((language, label) in listOf(null to "Fri, Jan 15", other to "15/1")) {
            val app = with(rig) { if (language == null) App(storage, clock, device, playerFx.effects, routineFx.effects) else App(storage, clock, device, playerFx.effects, routineFx.effects, language = language) }
            app.screens.show(Screens.HISTORY)
            assertEquals(listOf(label), days(app).map { it.first })
        }
    }

    @Test fun aDeleteOnHistoryVibratesAndSaysSoInTheAppsOwnMessage() {
        val rig = AppRig()
        rig.classic.logSet(set("pull-up"))
        val app = rig.start()
        app.screens.show(Screens.HISTORY)
        rig.playerFx.take()
        app.history.delete(HistoryTarget.Day(app.store.today()))
        assertEquals(listOf("vibrate 14"), rig.playerFx.take())
        assertEquals("Deleted · Today", app.toast.state.value?.text)
        assertFalse(app.quiet(), "a waiting build would take the Undo away")
        assertTrue(rig.theirs("log")!!.contains("pull-up"), "the classic app's set went too")
    }

    // ————— back in view —————

    @Test fun backInViewTheAppTakesInWhatTheClassicAppLoggedMeanwhile() {
        val rig = AppRig()
        rig.classic.logSet(set("pull-up"))
        rig.theirRoutine(2, null)
        rig.clock.advance(1_000)
        val app = rig.start()
        app.away()
        rig.clock.advance(60_000)
        rig.classic.logSet(set("dip"))
        rig.theirTheme("dark")
        rig.theirRoutine(5, null)

        val writes = app.store.writes.value
        assertTrue(app.back(), "nothing new was found")
        assertEquals(listOf("pull-up", "dip"), exercises(app.store))
        assertEquals("dark", Js.str(app.theme.current()))
        assertTrue(app.store.writes.value > writes, "a screen is not told to draw again")
        assertEquals(rig.clock.now, app.preview!!.followedAt())
        // Where the routine stands is in the engine's mind, so that waits for the next start.
        assertNotEquals(rig.theirs("routine"), rig.mine("routine"))
        assertFalse(app.back(), "the same was found twice")
        rig.start()
        assertEquals(rig.theirs("routine"), rig.mine("routine"))
    }

    // ————— one of each, wired to each other —————

    @Test fun theScreensPartsWorkOnTheOneStoreAndSayItInTheOnePlace() {
        val rig = AppRig()
        val app = rig.start()
        val ex = Catalog.exercises.first()
        val revision = app.store.revision.value

        assertEquals(true, app.grid.tick(ex.id))
        assertEquals("Logged · ${ex.name} ✓", app.toast.state.value?.text)
        assertTrue(app.rules.doneToday(ex.id))
        assertTrue(app.store.revision.value > revision)
        assertTrue(app.grid.cells().filterIsInstance<Tile>().first { it.exercise.id == ex.id }.logged)

        app.screens.chooseCategory(ex.cat)
        val showing = app.grid.list()
        assertTrue(showing.size < Catalog.exercises.size && showing.all { it.cat == ex.cat }, "the grid does not follow the app's screens")
        app.grid.open(ex.id)
        assertEquals(showing.map { it.id }, app.player.state.value?.list, "the player goes through other tiles than the grid shows")
        app.player.done()
        val said = app.toast.state.value!!.text
        assertTrue(said.startsWith("Logged · ${ex.name}") && !said.endsWith("✓"), "after Done in the player the app says: $said")
        app.player.close()

        assertEquals("light", app.theme.next())
        assertEquals("Theme: light", app.toast.state.value?.text)
        assertEquals("light", Js.str(Js.prop(app.store.get("settings"), "theme")))

        // All of it is under the preview's keys.
        val written = rig.storage.changes.map { it.drop(1) }.toSet()
        assertTrue(written.isNotEmpty() && written.all { it.startsWith(Preview.DATA_PREFIX) }, written.toString())
    }

    @Test fun theRoutineTabDrawsTheAppsRoutineAndALiveSérieHoldsTheAppsBar() {
        val rig = AppRig()
        rig.theirRoutine(at = 7, done = null)
        val app = rig.start()
        assertNull(app.routine.page.value, "the app starts on Exercises")
        assertTrue(app.screens.bar() is TabsBar)

        // The tab draws the overview from the app's own data, which the classic app's place was taken into.
        app.screens.show(Screens.ROUTINE)
        val overview = app.routine.page.value as OverviewPage
        assertEquals("7 of 21 holds", overview.cards.first().status)

        app.routine.resume("feet")
        assertTrue(app.routine.page.value is SeriesPage)
        assertEquals(TransportBar(running = true), app.screens.bar())
        app.screens.show(Screens.EXERCISES)
        assertEquals(Screens.ROUTINE, app.screens.state.value.tab, "a tab was taken while a série is live")

        // The app's tick moves the clock on the routine's page.
        val before = app.routine.page.value
        rig.clock.advance(1000)
        app.tick()
        assertNotEquals(before, app.routine.page.value)
        assertEquals("0:39", (app.routine.page.value as SeriesPage).clock)

        app.routine.exit()
        assertTrue(app.routine.page.value is OverviewPage && app.screens.bar() is TabsBar)
        assertTrue(rig.theirs("routine")!!.contains("\"remaining\":40"), "the classic app's own place was written to")
    }

    @Test fun eachEngineHasItsOwnSayOverTheScreenAndTheTickIsThePlayers() {
        val rig = AppRig()
        val app = rig.start()
        app.grid.tick(Catalog.exercises.first().id)
        assertEquals(listOf("vibrate 20"), rig.playerFx.take())
        assertEquals(emptyList(), rig.routineFx.take())

        app.routine.start("feet")
        assertEquals(listOf("wake"), rig.routineFx.take())
        assertEquals(emptyList(), rig.playerFx.take())

        val ex = timed(app)
        app.grid.open(ex.id)
        assertEquals(listOf("wake"), rig.playerFx.take())
        app.player.close()
        assertEquals(listOf("sleep"), rig.playerFx.take())
        assertEquals(emptyList(), rig.routineFx.take(), "closing the player let the screen go dark under a série that runs")
    }

    @Test fun aSerieThatRunsToItsEndSaysSoInTheOnePlace() {
        val rig = AppRig()
        val app = rig.start()
        val feet = Catalog.routine.seriesById("feet")!!
        app.routine.start("feet")
        var ticks = 0
        while (app.routine.state.value != null) {
            assertTrue(++ticks < 10 * feet.slots.size, "the série does not come to an end")
            rig.clock.advance((Catalog.routine.hold * 1000).toLong())
            app.tick()
        }
        assertEquals(feet.name.split(" · ")[0] + " complete", app.toast.state.value?.text)
        assertEquals(feet.slots.size, app.store.log().size)
        assertTrue(app.quiet())
    }

    @Test fun aSerieThatWasLeftIsThereAgainAfterAStart() {
        val rig = AppRig()
        var app = rig.start()
        app.routine.start("feet")
        app.routine.skip()
        rig.clock.advance(10_000)
        app.away()
        // The page is gone, and opened again.
        app = rig.start()
        assertNull(app.routine.state.value, "a série runs by itself after a start")
        val feet = Catalog.routine.seriesById("feet")!!
        assertEquals(1.0, app.routine.holdsDone(feet))
        app.routine.resume("feet")
        assertEquals(1, app.routine.state.value!!.slotIndex)
        assertEquals(Catalog.routine.hold - 10, app.routine.state.value!!.remaining)
    }

    // ————— every write is counted —————

    @Test fun everyWriteAndRemovalCountsAndAWriteThatFailedDoesNot() {
        val rig = AppRig()
        val store = rig.start().store
        var at = store.writes.value
        fun counted(what: String, by: Int = 1) {
            assertEquals(at + by, store.writes.value, what)
            at = store.writes.value
        }
        store.set("settings", JsonObject.build { put("theme", "dark") })
        counted("a setting")
        store.logSet(set("pull-up"))
        counted("a set")
        store.remove("settings")
        counted("a removal")
        assertTrue(store.putText("settings", "{\"theme\":\"light\"}"))
        counted("a text stored as it is")
        assertTrue(store.putText("settings", null))
        counted("a text removed")
        store.get("log")
        store.log()
        counted("reading", by = 0)

        rig.storage.full = { true }
        store.set("settings", JsonObject.build { put("theme", "dark") })
        assertFalse(store.putText("routine", "{}"))
        counted("a write that failed", by = 0)
        assertEquals(listOf("settings", "routine"), store.failedWrites.value)
        rig.storage.full = { false }
        assertTrue(store.putText("routine", "{}"))
        assertEquals(listOf("settings"), store.failedWrites.value)
        counted("the write that went through after it")

        // Emptying the store counts also where nothing can be written after it.
        rig.storage.full = { true }
        store.resetAll()
        assertTrue(store.writes.value > at, "emptying the store")
        assertNull(rig.mine("log"))
    }

    @Test fun aTextStoredAsItIsIsWhatIsReadNext() {
        val rig = AppRig()
        val store = rig.start().store
        store.set("settings", JsonObject.build { put("theme", "dark") })
        assertEquals("{\"theme\":\"dark\"}", store.text("settings"))
        // Not the text this store would write: spaces, and a field in another place.
        val theirs = "{ \"other\": 1, \"theme\": \"light\" }"
        assertTrue(store.putText("settings", theirs))
        assertEquals(theirs, store.text("settings"))
        assertEquals(theirs, rig.mine("settings"))
        assertEquals("light", Js.str(Js.prop(store.get("settings"), "theme")))
        assertTrue(store.putText("settings", null))
        assertNull(store.get("settings"))
        assertNull(store.text("settings"))
    }
}
