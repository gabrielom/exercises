package exercises.core

import exercises.core.json.Json
import exercises.core.json.JsonArray
import exercises.core.json.JsonObject
import exercises.core.json.JsonValue
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertSame
import kotlin.test.assertTrue

/**
 * Links into the app: what stands behind the # of its address. The classic
 * app reads no address, so what each leads to is said here.
 */
class PlacesTest {
    private val rig = AppRig()

    private fun app(): App = rig.live().also { it.viewer.window(390.0, 844.0) }

    /** Sets of push-ups on some days. */
    private fun logged(vararg days: String) {
        val log: List<JsonValue> = days.map { day ->
            JsonObject.build { put("t", rig.clock.midnight(Calendar.day(day)!!) + 12 * 3_600_000L); put("d", day); put("ex", "push-up"); put("mode", "reps"); put("v", 10) }
        }
        rig.classicHas("log", Json.stringify(JsonArray(log)))
    }

    private fun App.open(): String? = player.state.value?.let { "${it.exercise.id} of ${it.list.size}" }

    // ————— what a link is —————

    /**
     * Links that somebody may have written down. They have to lead where
     * they led on the day they were written, whatever becomes of the app, so
     * these stand here to the letter and a line is only ever added.
     */
    @Test fun aLinkOnceWrittenDownLeadsToTheSamePlaceForever() {
        logged("2027-01-14", "2026-12-25")
        val leads = listOf<Pair<String, (App) -> Unit>>(
            "ex-pigeon" to { assertEquals("pigeon of 1", it.open()) },
            "ex-leg-press-45" to { assertEquals("leg-press-45 of 1", it.open()) },
            "today" to { assertEquals("ex:today:all", it.screens.state.value.view) },
            "exercises" to { assertEquals("ex:all:all", it.screens.state.value.view) },
            "gym" to { assertEquals("ex:gym:all", it.screens.state.value.view) },
            "gym-e" to { assertEquals("ex:gym:e", it.screens.state.value.view) },
            "stretch" to { assertEquals("ex:stretch:all", it.screens.state.value.view) },
            "stretch-hams" to { assertEquals("ex:stretch:hams", it.screens.state.value.view) },
            "cal" to { assertEquals("ex:cal:all", it.screens.state.value.view) },
            "routine" to { assertEquals("routine", it.screens.state.value.view) },
            "corpo-psoas" to { assertEquals("routine", it.screens.state.value.view) },
            "history" to { assertIs<LogPage>(it.history.page.value) },
            "day-2026-12-25" to { assertEquals("2026-12-25", (it.history.page.value as LogPage).goTo) },
            "settings" to { assertIs<SettingsPage>(it.history.page.value) },
            "exsync2:xbkzGAAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8.a.example,b.example/x,ws://localhost:7447" to {
                assertIs<SettingsPage>(it.history.page.value)
                assertEquals("exsync2:xbkzGAAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8.a.example,b.example/x,ws://localhost:7447", assertIs<RelaySetup>(it.settings.relays.card.value).brought)
            },
        )
        rig.sockets = FakeRelays(rig.clock)
        rig.secrets = ToySecrets("a")
        for ((link, holds) in leads) for (written in listOf(link, "#$link")) for (tab in Screens.TABS) {
            val app = app()
            app.screens.show(tab)
            assertTrue(app.places.follow(written), "$written from $tab")
            holds(app)
            if (!link.startsWith("ex-")) assertNull(app.open(), written)
            assertNull(app.routine.state.value, "$written: a link starts nothing that runs for half an hour")
        }
        assertEquals(2, app().store.log().size, "and no link logs anything")
    }

    @Test fun everyExerciseEveryGroupAndEverySerieHasOne() {
        for (ex in Catalog.exercises) {
            val app = app()
            assertTrue(app.places.follow("ex-${ex.id}"), ex.id)
            assertEquals("${ex.id} of 1", app.open())
            app.player.close()
        }
        for (category in Catalog.categories.keys) for (group in listOf(null) + Catalog.groupsOf(category).orEmpty().keys) {
            val app = app()
            val link = if (group == null) category else "$category-$group"
            assertTrue(app.places.follow(link), link)
            assertEquals("ex:$category:${group ?: "all"}", app.screens.state.value.view)
        }
        for (series in Catalog.routine.series) assertTrue(app().places.follow("corpo-${series.id}"), series.id)
        // No two of them are written alike.
        val all = Catalog.exercises.map { "ex-${it.id}" } + Catalog.categories.keys + Catalog.categories.keys.flatMap { c -> Catalog.groupsOf(c).orEmpty().keys.map { "$c-$it" } } +
            Catalog.routine.series.map { "corpo-${it.id}" } + Screens.TABS + "today" + "settings"
        assertEquals(all.size, all.toSet().size)
    }

    @Test fun whatIsNoLinkLeadsNowhereAndSaysSo() {
        logged("2027-01-14")
        val app = app()
        app.screens.show(Screens.HISTORY)
        val page = app.history.page.value
        val none = listOf(
            "", "#", "##today", " today", "today ", "Today", "all", "ex", "ex-", "ex-nothing", "ex-Pigeon", "pigeon", "ex-pigeon-", "gym-", "gym-all", "gym-z", "gym-hams", "stretch-e", "cal-a", "cal-",
            "corpo", "corpo-", "corpo-hams", "day", "day-", "day-today", "day-2027-1-14", "day-2027-01-14x", "x-day-2027-01-14", "2027-01-14", "history-2027-01-14", "exercises-all", "?ex=pigeon", "/", "ex-pigeon?x", "ex/pigeon",
        )
        for (link in none) assertFalse(app.places.follow(link), "\"$link\"")
        assertSame(page, app.history.page.value, "nothing was drawn anew")
        assertNull(app.open())
    }

    // ————— one exercise —————

    @Test fun aLinkedExerciseStandsAloneOverTheScreenThatShows() {
        val app = app()
        app.screens.show(Screens.HISTORY)
        assertTrue(app.places.follow("ex-thoracic-rotation"))
        assertEquals("history", app.screens.state.value.view)
        assertTrue(app.running(), "its countdown runs, as after a tap on its tile")
        val page = app.player.state.value!!.page as ExercisePage
        assertEquals("1 / 1" to null, page.count to page.next)
        app.player.done()
        assertEquals("1/1 exercises logged today. 💪", (app.player.state.value!!.page as ClosingPage).line)
    }

    @Test fun thePlayerOfALinkIsCountedByBackFromTheFirstTouch() {
        // Three ways to touch a page: a finger lifts from it, a key goes down on it, and a tap that opens something more.
        val touches = listOf<Pair<String, (App) -> Unit>>(
            "a finger" to { it.touched() },
            "a key" to { assertTrue(it.keyboard("ArrowRight")) },
            "a key that is nobody's" to { assertFalse(it.keyboard("x")) },
        )
        for ((what, touch) in touches) {
            rig.history = exercises.core.fakes.FakeHistory()
            val trail = rig.history
            val app = app()
            assertTrue(app.places.follow("ex-pec-deck"))
            assertEquals(emptyList(), trail.log, "nobody has touched the page: an entry that it makes now is one that a browser's Back jumps over")
            assertEquals(listOf("player"), app.player.over().map { it.name })
            touch(app)
            assertEquals(listOf("push 1"), trail.log, what)
            app.touched()
            assertEquals(listOf("push 1"), trail.log, "$what: once")
            trail.back()
            assertNull(app.open(), what)
            assertFalse(trail.left, what)
        }

        // Before any touch Back is the browser's own.
        rig.history = exercises.core.fakes.FakeHistory()
        val app = app()
        app.places.follow("ex-pec-deck")
        rig.history.back()
        assertTrue(rig.history.left)

        // Closed at its first touch, by its cross: the finger lifts over what is left, and nothing was ever asked of the browser.
        rig.history = exercises.core.fakes.FakeHistory()
        val other = app()
        other.places.follow("ex-pec-deck")
        other.player.close()
        other.touched()
        assertEquals(emptyList(), rig.history.log)
        // The next one is opened by a tap and counted at once.
        other.grid.open("pec-deck")
        assertEquals(listOf("push 1"), rig.history.log)
    }

    @Test fun aTouchOfAPageWithoutALinkedPlayerAsksTheBrowserNothing() {
        val app = app()
        rig.history.log.clear()
        app.touched()
        app.grid.open("pec-deck")
        app.touched()
        app.player.askForWeight()
        app.touched()
        assertEquals(listOf("push 1"), rig.history.log)
    }

    // ————— when it is followed —————

    @Test fun aLinkIsNotFollowedWhileSomethingIsOpenOrRuns() {
        logged("2027-01-14")
        fun refused(app: App, where: String) {
            val view = app.screens.state.value
            for (link in listOf("ex-pigeon", "gym-e", "today", "history", "day-2027-01-14", "settings", "corpo-psoas")) assertFalse(app.places.follow(link), "$link over $where")
            assertSame(view, app.screens.state.value, where)
        }
        val app = app()
        app.grid.open("thoracic-rotation")
        val open = app.player.state.value
        refused(app, "a countdown")
        assertSame(open, app.player.state.value)
        app.player.close()

        app.screens.show(Screens.ROUTINE)
        app.routine.start("feet")
        refused(app, "a série")
        app.routine.exit()

        app.screens.show(Screens.HISTORY)
        app.history.toggleDay("2027-01-14")
        app.history.openSheet("2027-01-14", "push-up")
        refused(app, "a sheet")
        app.history.closeSheet()
        app.history.openSettings()
        app.settings.reset()
        refused(app, "a question")
        app.settings.questions.no()
        assertTrue(app.places.follow("ex-pigeon"))
        app.player.close()

        assertTrue(app.palette.open())
        refused(app, "the palette")
        assertNotNull(app.palette.state.value)
        app.palette.close()

        // A message that offers an Undo is no reason to stay: it goes along to every screen.
        app.screens.show(Screens.EXERCISES)
        app.screens.show(Screens.HISTORY)
        app.history.delete(HistoryTarget.Day("2027-01-14"))
        val undo = app.toast.state.value
        assertNotNull(undo?.undo)
        assertFalse(app.quiet())
        assertTrue(app.places.follow("gym-e"))
        assertSame(undo, app.toast.state.value)
    }

    @Test fun anAddressThatIsChangedByHandClosesWhatIsOpenAndIsThenFollowed() {
        // To a browser a new # is a step along its trail, onto an entry that says nothing. It tells the page of that
        // step first and of the new # after it (tests/v2/platform.spec.cjs holds the two browsers to that order).
        for (open in listOf<(App) -> Unit>({ it.palette.open() }, { it.grid.open("pec-deck") })) {
            rig.history = exercises.core.fakes.FakeHistory()
            val app = app()
            open(app)
            assertFalse(app.places.follow("gym-e"))
            rig.history.typed()
            assertTrue(app.places.follow("gym-e"))
            assertEquals("ex:gym:e", app.screens.state.value.view)
            assertNull(app.open())
            assertNull(app.palette.state.value)
        }
    }

    // ————— the ways that the palette goes —————

    @Test fun noneOfTheWaysLeadsAwayFromASerieThatIsLive() {
        val app = app()
        app.screens.show(Screens.ROUTINE)
        app.routine.start("feet")
        val live = app.routine.state.value
        with(app.places) {
            screen(Screens.HISTORY); category("gym"); group("gym", "e"); today(); settings(); day("2027-01-14"); exercise("pigeon"); corpo("psoas"); corpo("feet")
        }
        assertEquals("routine", app.screens.state.value.view)
        assertNull(app.open())
        assertSame(live, app.routine.state.value)
        assertEquals(emptyMap(), app.screens.remembered, "and no série is remembered for the day the tabs are back")
    }

    @Test fun aWayToSomethingThatIsNotThereDoesNothing() {
        val app = app()
        with(app.places) { exercise("nothing"); corpo("nothing"); screen("nothing"); category("nothing") }
        assertNull(app.open())
        assertNull(app.routine.state.value)
        assertEquals("ex:all:all", app.screens.state.value.view)
        assertNotNull(app.today.plan())
    }
}
