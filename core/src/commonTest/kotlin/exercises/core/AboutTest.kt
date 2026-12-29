package exercises.core

import exercises.core.fakes.FakeHost
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * What stands under "About" in Settings: which build runs, a newer one, and
 * the ways out of the app. Each app speaks of itself there, so no case
 * compares it. The classic app looks for a newer build with the same button
 * and says the same of what comes of it.
 */
class AboutTest {
    private inner class Rig {
        val host = FakeHost()
        val rig = AppRig("iPhone").also { it.host = host }
        val app = rig.start()
        private val said = ArrayList<String>()

        init {
            app.toast.heard = { said += it.text }
        }

        val about get() = app.settings.about.value

        fun inSettings() = apply {
            app.screens.show(Screens.HISTORY)
            assertTrue(app.history.openSettings())
        }

        fun take(): List<String> = said.toList().also { said.clear() }
        fun done(): List<String> = host.done.toList().also { host.done.clear() }
        fun ends(came: Look, build: String? = null) = host.end(came, rig.clock.now, build)
    }

    @Test fun itSaysWhichBuildRunsAndThatThereIsNoNewerOne() {
        val it = Rig().inSettings()
        assertEquals("2.0.0", it.about.version)
        assertEquals("Preview · build c2abc9b", it.about.says)
        assertFalse(it.about.ready || it.about.looking || it.about.opensFirst)
        // What the app runs in looks by itself after a start, and the page need not be drawn again for it.
        val page = it.app.history.page.value
        it.ends(Look.CURRENT)
        assertEquals("Preview · build c2abc9b · up to date · checked 5:00", it.about.says)
        assertTrue(page === it.app.history.page.value)
        assertEquals(emptyList(), it.take(), "nobody asked")
    }

    @Test fun aNewerBuildIsSaidToComeAndToBeThere() {
        val it = Rig().inSettings()
        it.host.fetch("0c3304914c0d")
        assertEquals("Downloading build 0c33049…", it.about.says)
        assertFalse(it.about.ready)
        it.ends(Look.READY, "0c3304914c0d")
        assertEquals("Build 0c33049 is ready · checked 5:00", it.about.says)
        assertTrue(it.about.ready)
        assertEquals(emptyList(), it.done(), "and nothing starts by itself")
        // The button starts it now and looks for nothing.
        it.app.settings.check()
        assertEquals(listOf("Updating…"), it.take())
        assertEquals(listOf("start"), it.done())
    }

    @Test fun aBuildThatIsThereStaysOnOfferWhileAStillNewerOneIsFetched() {
        val it = Rig().inSettings()
        it.ends(Look.READY, "0c3304914c0d")
        it.host.fetch("9523eb7e8657")
        assertEquals("Build 0c33049 is ready · checked 5:00", it.about.says)
        assertTrue(it.about.ready)
        it.ends(Look.READY, "9523eb7e8657")
        assertEquals("Build 9523eb7 is ready · checked 5:00", it.about.says)
    }

    @Test fun aLookSaysWhatCameOfIt() {
        val it = Rig().inSettings()
        for ((came, message, line) in listOf(
            Triple(Look.CURRENT, "Up to date · 2.0.0", "Preview · build c2abc9b · up to date · checked 5:00"),
            Triple(Look.NO_ANSWER, "Could not check — no connection?", "Preview · build c2abc9b"),
            Triple(Look.CUT_SHORT, "The download did not finish", "Preview · build c2abc9b · a newer one did not come whole"),
        )) {
            it.app.settings.check()
            assertEquals("Checking…", it.about.says)
            assertTrue(it.about.looking)
            it.app.settings.check()
            assertEquals(listOf("look"), it.done(), "one look at a time")
            it.ends(came)
            assertFalse(it.about.looking)
            assertEquals(listOf("Checking…", message), it.take())
            assertEquals(line, it.about.says)
        }
        // With no network nobody looks at all, and what was found last still stands.
        it.app.settings.check()
        it.ends(Look.CURRENT)
        it.rig.clock.advance(3_600_000)
        it.app.settings.check()
        it.take()
        it.host.refuse()
        assertEquals(listOf("Could not check — no connection?"), it.take())
        assertEquals("Preview · build c2abc9b · up to date · checked 5:00", it.about.says)
        assertFalse(it.about.looking)
    }

    @Test fun aBuildThatATapFindsStartsAtOnce() {
        val it = Rig().inSettings()
        it.app.settings.check()
        it.host.fetch("0c3304914c0d")
        assertEquals("Downloading build 0c33049…", it.about.says)
        it.app.settings.check()
        it.ends(Look.READY, "0c3304914c0d")
        assertEquals(listOf("Checking…", "Updating…"), it.take())
        assertEquals(listOf("look", "start"), it.done())
    }

    @Test fun nothingThatIsGoingOnEndsWithAnUpdate() {
        val it = Rig().inSettings()
        it.app.settings.check()
        // The download takes its time, and the user goes on to train.
        it.app.screens.show(Screens.EXERCISES)
        it.app.player.open(listOf("push-up"), 0)
        it.ends(Look.READY, "0c3304914c0d")
        assertEquals(listOf("Checking…", "Update ready — it starts when nothing is running"), it.take())
        assertEquals(listOf("look"), it.done())
        it.app.player.close()
        it.inSettings()
        assertTrue(it.about.ready)
        it.app.settings.check()
        assertEquals(listOf("start"), it.done())
    }

    @Test fun theWaysOutAndTheSwitchAreTheHosts() {
        val it = Rig().inSettings()
        it.app.settings.openClassic()
        it.app.settings.openDiagnostics()
        assertEquals(listOf("classic", "diagnostics"), it.done())
        it.app.settings.openFirst(true)
        assertTrue(it.host.opensFirst && it.about.opensFirst)
        it.app.settings.openFirst(false)
        assertFalse(it.host.opensFirst || it.about.opensFirst)
        assertEquals(emptyList(), it.take())
    }

    @Test fun whatIsNotOnTheScreenTakesNoTap() {
        val it = Rig()
        fun all(where: String) {
            it.app.settings.check()
            it.app.settings.openClassic()
            it.app.settings.openDiagnostics()
            it.app.settings.openFirst(true)
            assertEquals(emptyList(), it.done(), where)
            assertFalse(it.host.opensFirst, where)
            assertEquals(emptyList(), it.take(), where)
        }
        all("on the Exercises screen")
        it.app.screens.show(Screens.HISTORY)
        all("on the days of History")
        it.inSettings().app.settings.reset()
        all("under a question")
    }

    @Test fun anAppThatRunsInNothingSaysSoAndGoesOn() {
        val app = AppRig().start()
        app.screens.show(Screens.HISTORY)
        app.history.openSettings()
        assertEquals("…", app.settings.about.value.version)
        app.settings.check()
        assertEquals("Could not check — no connection?", app.toast.state.value?.text)
        assertFalse(app.settings.about.value.looking)
    }
}
