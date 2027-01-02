package exercises.core

import exercises.core.AppRig.Companion.exercises
import exercises.core.AppRig.Companion.set
import exercises.core.fakes.FakeClock
import exercises.core.fakes.FakeDevice
import exercises.core.fakes.FakeGitHub
import exercises.core.fakes.MemoryStorage
import exercises.core.json.Js
import exercises.core.json.Json
import exercises.core.json.JsonObject
import exercises.core.json.JsonValue
import kotlin.io.encoding.Base64
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertSame
import kotlin.test.assertTrue

/**
 * Sync through a gist, in plain words. That it asks GitHub what the classic
 * app asks, at the same moments, and does the same with the answers is what
 * the generated cases hold (family N). What stands here is what they cannot
 * show: two devices with one gist, and where v2 does otherwise on purpose,
 * because the classic app would lose something.
 */
class GistSyncTest {
    private val token = "ghp_notARealToken"
    private val gitHub = FakeGitHub(token)

    /** One device with the app started on it, and Settings on its screen. */
    private inner class Device(name: String = "Mac", id: String = "dev-1") {
        val rig = AppRig(name, id).also { it.network = gitHub }
        var app = rig.start()
        private val said = ArrayList<String>()

        init {
            listen()
        }

        private fun listen() {
            app.toast.heard = { said += it.text }
        }

        fun startAgain() = apply {
            app = rig.start()
            listen()
        }

        fun inSettings() = apply {
            app.screens.show(Screens.HISTORY)
            if (app.history.page.value !is SettingsPage) assertTrue(app.history.openSettings())
        }

        fun take(): List<String> = said.toList().also { said.clear() }

        val settings get() = app.settings
        val page get() = app.history.page.value as SettingsPage
        val status get() = page.sync as SyncStatus
        val logged get() = exercises(app.store)

        /** Connected, with everything answered and said, and at its own moment nothing more to do. */
        fun connected(with: String = token) = apply {
            inSettings()
            settings.connect(with)
            gitHub.answerAll()
            assertTrue(app.sync.connected, take().toString())
            take()
            gitHub.take()
        }

        fun wait(ms: Long) = apply {
            rig.clock.advance(ms)
            app.tick()
        }
    }

    private fun shared(gist: String = gitHub.gists.keys.first()): JsonObject = Json.parse(gitHub.gists.getValue(gist)!!) as JsonObject

    private fun inTheFile(): List<String> = Js.iterate(shared()["log"]!!).map { Js.str(Js.prop(it, "ex")) }

    private fun someFile(vararg exercises: String, more: String = ""): String =
        """{"app":"exercises","v":1,"log":[${exercises.withIndex().joinToString(",") { (i, ex) -> """{"t":${1_700_000_000_000 + i},"d":"2023-11-14","ex":"$ex","mode":"reps","v":9}""" }}]$more}"""

    // ————— two devices —————

    @Test fun whatIsLoggedOnOneDeviceShowsOnTheOther() {
        val mac = Device().inSettings()
        mac.app.store.logSet(set("push-up"))
        mac.settings.connect(" $token\n")
        // What was done in the preview alone goes along, or does not ([JoinTest]).
        mac.settings.questions.yes()
        gitHub.answerAll()
        // Nobody had a gist yet: it is made with what this device holds. Then the first sync, which puts the device on the list.
        assertEquals(listOf("GET /gists?per_page=100", "POST /gists", "GET /gists/made-1", "PATCH /gists/made-1"), gitHub.take())
        assertEquals(listOf("Sync connected"), mac.take())
        // Beside the classic app on the same Mac, which the list knows as "Mac".
        assertEquals(listOf("Mac v2"), mac.status.devices.map { it.name })

        // The other one joins with what the first one shows, and has its sets.
        mac.settings.toggleCode()
        mac.take()
        val phone = Device("iPhone", "dev-2").inSettings()
        phone.app.store.logSet(set("plank"))
        phone.settings.connect(mac.status.code!!)
        phone.settings.questions.yes()
        gitHub.answerAll()
        assertEquals(listOf("GET /gists/made-1", "PATCH /gists/made-1"), gitHub.take())
        assertEquals(listOf("Sync connected · 1 set pulled"), phone.take())
        assertEquals(setOf("push-up", "plank"), phone.logged.toSet())
        assertEquals(listOf("iPhone v2", "Mac v2"), phone.status.devices.map { it.name })

        // What the phone logs from now on goes out by itself, and comes in on the Mac when it is looked at again.
        phone.app.store.logSet(set("pull-up"))
        phone.wait(5999)
        assertEquals(0, gitHub.waiting)
        phone.wait(1)
        gitHub.answerAll()
        assertEquals(setOf("push-up", "plank", "pull-up"), inTheFile().toSet())
        mac.rig.clock.advance(61_000)
        mac.app.back()
        mac.wait(1200)
        gitHub.answerAll()
        assertEquals(setOf("push-up", "plank", "pull-up"), mac.logged.toSet())
        assertEquals(emptyList(), mac.take() + phone.take(), "nobody asked, so nothing is said")
    }

    @Test fun aTokenFindsTheGistThatIsThere() {
        gitHub.gists["notes"] = null
        gitHub.gists["ours"] = someFile("push-up", "plank")
        val mac = Device().inSettings()
        mac.settings.connect(token)
        gitHub.answerAll()
        assertEquals(listOf("GET /gists?per_page=100", "GET /gists/ours", "PATCH /gists/ours"), gitHub.take())
        assertEquals(listOf("Sync connected · 2 sets pulled"), mac.take())
        assertEquals(listOf("notes", "ours"), gitHub.gists.keys.toList())
        assertEquals("ours", mac.status.gist)
    }

    @Test fun aGistThatOnlyNamesTheFileIsNotTheOne() {
        val mac = Device().inSettings()
        mac.settings.connect(token)
        gitHub.say(200, """[{"id":"g1"},{"id":"g2","files":null},{"id":"g3","files":{"${GistSync.FILE}":null}}]""")
        gitHub.answerAll()
        assertEquals(listOf("GET /gists?per_page=100", "POST /gists", "GET /gists/made-1", "PATCH /gists/made-1"), gitHub.take())
        assertEquals(listOf("Sync connected"), mac.take())
    }

    @Test fun aDeviceThatIsDisconnectedGoesOffTheListAndNothingElseGoes() {
        gitHub.gists["ours"] = someFile("push-up")
        val mac = Device().connected()
        val phone = Device("iPhone", "dev-2").connected()
        mac.settings.syncNow()
        gitHub.answerAll()
        assertEquals(listOf("Mac v2", "iPhone v2"), mac.status.devices.map { it.name })
        assertEquals(listOf("Synced ✓"), mac.take())
        gitHub.take()

        phone.settings.disconnect()
        assertEquals("Disconnect sync on this device? The gist and other devices keep their data.", phone.settings.questions.state.value!!.text)
        assertEquals("Disconnect", phone.settings.questions.state.value!!.yes)
        phone.settings.questions.yes()
        // It is disconnected at once, whatever becomes of the rest.
        assertEquals(listOf("Sync disconnected"), phone.take())
        assertIs<SyncSetup>(phone.page.sync)
        assertFalse(phone.app.sync.connected)
        gitHub.answerAll()
        assertEquals(listOf("GET /gists/ours", "PATCH /gists/ours"), gitHub.take())
        assertEquals(listOf("dev-1"), (shared()["devices"] as JsonObject).entries.map { it.key })
        assertEquals(listOf("push-up"), inTheFile())
        assertEquals(listOf("push-up"), phone.logged, "what it had it keeps")
        phone.app.store.logSet(set("plank"))
        phone.wait(60_000)
        phone.app.away()
        phone.app.back()
        phone.wait(60_000)
        assertEquals(emptyList(), gitHub.take(), "it goes on asking")
    }

    @Test fun whoLeavesWritesNothingWhereThereIsNothingToTakeOffTheList() {
        gitHub.gists["ours"] = someFile("push-up")
        for ((what, file) in listOf(
            "another device has taken this one off" to someFile("push-up", more = ""","devices":{"dev-2":{"id":"dev-2","name":"iPhone","seen":5}}"""),
            "the file is something else's" to """{"app":"other","v":1,"log":[],"devices":{"dev-1":{"id":"dev-1","name":"Mac","seen":5}}}""",
            "the file has no list" to someFile("push-up"),
            "the file is no JSON" to "devices",
            "the gist no longer has the file" to null,
        )) {
            val mac = Device().connected()
            gitHub.gists["ours"] = file
            mac.settings.disconnect()
            mac.settings.questions.yes()
            gitHub.answerAll()
            assertEquals(listOf("GET /gists/ours"), gitHub.take(), what)
            assertEquals(file, gitHub.gists.getValue("ours"), what)
            assertEquals(listOf("Sync disconnected"), mac.take(), what)
        }
        // A device that has no name of its own is on no list, so nobody is asked.
        gitHub.gists["ours"] = someFile("push-up")
        val mac = Device().connected()
        mac.app.store.remove("device")
        mac.settings.disconnect()
        mac.settings.questions.yes()
        assertEquals(emptyList(), gitHub.take())
        assertFalse(mac.app.sync.connected)
    }

    @Test fun aDeviceThatCannotTellGitHubIsDisconnectedAllTheSame() {
        val mac = Device().connected()
        val before = gitHub.gists.toMap()
        mac.settings.disconnect()
        mac.settings.questions.yes()
        gitHub.lose()
        assertEquals(0, gitHub.waiting)
        assertEquals(before, gitHub.gists.toMap())
        assertEquals(listOf("Sync disconnected"), mac.take())
        assertNull(mac.app.store.get("sync"))
        assertNull(mac.app.store.get("devices"))
    }

    // ————— what is typed, and what goes wrong —————

    @Test fun whatIsNeitherATokenNorACodeIsToldSoAndNothingIsStored() {
        val mac = Device().inSettings()
        fun code(text: String) = Sync.PAIR + Base64.encode(text.encodeToByteArray())
        val page = mac.page
        for ((typed, why) in listOf(
            "" to "paste a token or setup code first",
            " \n\uFEFF" to "paste a token or setup code first",
            Sync.PAIR + "abc%" to "that setup code is damaged — copy it again",
            code("{\"t\":") to "that setup code is damaged — copy it again",
            code("null") to "that setup code is damaged — copy it again",
            "ghp_half\nghp_other" to "that is no token and no setup code",
            "ghp_\u0142" to "that is no token and no setup code",
        )) {
            mac.settings.connect(typed)
            assertEquals(listOf("Sync failed: $why"), mac.take(), typed)
            assertNull(mac.settings.work.value, typed)
        }
        assertEquals(emptyList(), gitHub.take(), "GitHub was asked about it")

        // A code that names no gist goes to GitHub as if it were a token, as in the classic app.
        mac.settings.connect(code("{\"t\":\"a\"}"))
        gitHub.answerAll()
        assertEquals(listOf("GET /gists?per_page=100"), gitHub.take())
        assertEquals(listOf("Sync failed: token rejected — check it has the gist scope"), mac.take())
        assertNull(mac.app.store.get("sync"))
        assertSame(page, mac.page, "nothing has changed, so nothing is drawn, and what was typed stays")
    }

    @Test fun aSetupCodeWhoseFirstSyncFailsLeavesNoConnectionBehind() {
        val mac = Device().inSettings()
        val code = Sync.PAIR + Base64.encode("""{"t":"$token","g":"gone"}""".encodeToByteArray())
        mac.settings.connect(code)
        assertEquals(SyncWork.CONNECTING, mac.settings.work.value)
        gitHub.answer()
        assertEquals(listOf("Sync failed: gist not found"), mac.take())
        assertNull(mac.app.store.get("sync"))
        // With a token the gist was found, and the device is connected to it. Only the first sync has failed.
        gitHub.gists["ours"] = someFile("push-up")
        mac.settings.connect(token)
        gitHub.answer()
        gitHub.say(502, "")
        assertEquals(listOf("Sync failed: GitHub error 502"), mac.take())
        assertTrue(mac.app.sync.connected)
    }

    @Test fun whatIsWrongWithAnAnswerIsSaidInAFewWords() {
        val mac = Device().connected()
        for ((answer, why) in listOf<Pair<() -> Unit, String>>(
            { gitHub.lose() } to "no connection to GitHub",
            { gitHub.say(401) } to "token rejected — check it has the gist scope",
            { gitHub.say(404) } to "gist not found",
            { gitHub.say(403) } to "GitHub error 403",
            { gitHub.say(200, "<html>") } to "GitHub's answer could not be read",
            { gitHub.say(200, "null") } to "GitHub's answer could not be read",
            { gitHub.say(200, """{"files":{"exercises-sync.json":{"content":"{\"app\":\"exercises\",\"log\":5}"}}}""") } to "the data could not be read",
        )) {
            mac.settings.syncNow()
            answer()
            assertEquals(listOf("Sync failed: $why"), mac.take())
            assertEquals(0, gitHub.waiting)
            assertNull(mac.settings.work.value)
        }
        // What was asked for goes out once more, and by itself nothing is said of it.
        mac.app.store.logSet(set("push-up"))
        mac.wait(6000)
        gitHub.lose()
        assertEquals(emptyList(), mac.take())
    }

    // ————— by itself —————

    @Test fun changesThatFollowEachOtherAreSyncedTogether() {
        val mac = Device().connected()
        assertNull(mac.app.sync.dueAt.value)
        mac.app.store.logSet(set("push-up"))
        mac.wait(4000)
        mac.app.store.setPref("push-up", JsonObject.build { put("reps", 12) })
        assertEquals(mac.rig.clock.now + 6000, mac.app.sync.dueAt.value)
        mac.wait(5999)
        assertEquals(0, gitHub.waiting)
        mac.wait(1)
        assertNull(mac.app.sync.dueAt.value)
        gitHub.answerAll()
        assertEquals(listOf("GET /gists/made-1", "PATCH /gists/made-1"), gitHub.take())
        assertEquals(listOf("push-up"), inTheFile())
        assertEquals("""12""", Js.str(Js.prop(Js.prop(shared()["prefs"], "push-up"), "reps")))
        // A theme is each device's own, and so is where the routine stands.
        mac.app.theme.next()
        assertNull(mac.app.sync.dueAt.value)
    }

    @Test fun aStartAndAReturnFetchWhatTheOthersHaveLogged() {
        val mac = Device().connected().startAgain()
        assertEquals(mac.rig.clock.now + 1500, mac.app.sync.dueAt.value)
        mac.wait(1500)
        gitHub.answerAll()
        assertEquals(listOf("GET /gists/made-1"), gitHub.take(), "there was nothing to send")
        // Seen again within the minute, and seen again after it.
        mac.rig.clock.advance(60_000)
        mac.app.back()
        assertNull(mac.app.sync.dueAt.value)
        mac.rig.clock.advance(1)
        mac.app.back()
        assertEquals(mac.rig.clock.now + 1200, mac.app.sync.dueAt.value)

        val alone = Device("iPad", "dev-3")
        alone.app.back()
        alone.app.store.logSet(set("push-up"))
        assertNull(alone.app.sync.dueAt.value)
    }

    @Test fun whatWaitsForItsMomentGoesWhenThePageGoes() {
        val mac = Device().connected()
        mac.app.away()
        assertEquals(0, gitHub.waiting)
        mac.app.store.logSet(set("push-up"))
        mac.app.away()
        assertEquals(1, gitHub.waiting)
        assertNull(mac.app.sync.dueAt.value)
        gitHub.answerAll()
        assertEquals(listOf("push-up"), inTheFile())
    }

    @Test fun aChangeThatComesDueDuringASyncIsSyncedAfterIt() {
        val mac = Device().connected()
        mac.app.store.logSet(set("push-up"))
        mac.wait(6000)
        gitHub.answer()
        assertEquals("PATCH", gitHub.last!!.method, "the data has been read and is on its way")
        mac.app.store.logSet(set("plank"))
        mac.wait(6000)
        assertEquals(1, gitHub.waiting, "one sync at a time")
        gitHub.answerAll()
        assertEquals(listOf("GET /gists/made-1", "PATCH /gists/made-1", "GET /gists/made-1", "PATCH /gists/made-1"), gitHub.take())
        assertEquals(setOf("push-up", "plank"), inTheFile().toSet())

        // Without a network it is tried once more and not for ever.
        mac.app.store.logSet(set("pull-up"))
        mac.wait(6000)
        mac.app.store.logSet(set("squat"))
        mac.wait(6000)
        gitHub.lose()
        gitHub.lose()
        assertEquals(0, gitHub.waiting)
    }

    // ————— a tap in Settings —————

    @Test fun whileGitHubIsAskedTheButtonSaysSoAndIsNotTakenAgain() {
        val mac = Device().inSettings()
        assertTrue(mac.app.quiet())
        mac.settings.connect(token)
        assertEquals(SyncWork.CONNECTING, mac.settings.work.value)
        assertFalse(mac.app.quiet(), "a waiting build would cut it off")
        mac.settings.connect(token)
        assertEquals(1, gitHub.waiting)
        gitHub.answerAll()
        assertNull(mac.settings.work.value)
        assertTrue(mac.app.quiet())
        assertEquals(listOf("Sync connected"), mac.take())

        gitHub.take()
        mac.settings.syncNow()
        assertEquals(SyncWork.SYNCING, mac.settings.work.value)
        mac.settings.syncNow()
        mac.settings.resetWeights()
        assertNull(mac.settings.questions.state.value)
        assertEquals(1, gitHub.waiting)
        gitHub.answerAll()
        assertEquals(listOf("Synced ✓"), mac.take())
        // One that nobody asked for keeps nothing waiting.
        mac.app.store.logSet(set("push-up"))
        mac.wait(6000)
        assertEquals(1, gitHub.waiting)
        assertNull(mac.settings.work.value)
        assertTrue(mac.app.quiet())
    }

    @Test fun syncNowDuringASyncTellsWhatComesOfThatOne() {
        gitHub.gists["ours"] = someFile()
        val mac = Device().connected()
        mac.app.store.logSet(set("push-up"))
        mac.wait(6000)
        gitHub.gists["ours"] = someFile("plank", "pull-up")
        mac.settings.syncNow()
        assertEquals(1, gitHub.waiting)
        assertEquals(emptyList(), mac.take(), "nothing has been synced yet")
        gitHub.answerAll()
        assertEquals(listOf("Synced · 2 new sets pulled"), mac.take())

        mac.app.store.logSet(set("push-up"))
        mac.wait(6000)
        mac.settings.syncNow()
        gitHub.lose()
        assertEquals(listOf("Sync failed: no connection to GitHub"), mac.take())
        assertNull(mac.settings.work.value)
    }

    @Test fun anAnswerThatComesWhenAnotherScreenShowsDrawsNothing() {
        gitHub.gists["ours"] = someFile("push-up")
        val mac = Device().inSettings()
        mac.settings.connect(token)
        mac.app.screens.show(Screens.EXERCISES)
        gitHub.answerAll()
        assertEquals(listOf("Sync connected · 1 set pulled"), mac.take())
        assertNull(mac.app.history.page.value)
        assertEquals("ours", mac.inSettings().status.gist)
        // The rows under "Your data" are of the last drawing as well.
        assertEquals("1 set", mac.page.sets)
    }

    @Test fun aResetOfTheWeightChangesReachesTheOtherDevicesAndTheirsToo() {
        fun wlog(app: App) = app.store.liveWeightLog().map { Js.str(Js.prop(it, "ex")) }
        val mac = Device().connected()
        val phone = Device("iPhone", "dev-2").connected()
        phone.app.store.logWeightChange("squat", Json.parse("40"), Json.parse("42.5"))
        phone.wait(6000)
        gitHub.answerAll()
        // A deletion is a record as well, and the newer of two is right.
        mac.rig.clock.advance(60_000)
        mac.app.store.logWeightChange("bench-press", Json.parse("30"), Json.parse("35"))
        gitHub.take()
        mac.settings.resetWeights()
        mac.settings.questions.yes()
        assertEquals(SyncWork.CLEARING, mac.settings.work.value)
        assertEquals(listOf("Clearing…"), mac.take())
        gitHub.answerAll()
        assertEquals(listOf("GET /gists/made-1", "PATCH /gists/made-1", "GET /gists/made-1", "PATCH /gists/made-1"), gitHub.take())
        assertEquals(listOf("Cleared 2 recorded weight changes"), mac.take())
        assertNull(mac.settings.work.value)
        phone.settings.syncNow()
        gitHub.answerAll()
        assertEquals(emptyList(), wlog(mac.app) + wlog(phone.app))
    }

    @Test fun whereGitHubDoesNotAnswerTheWeightChangesAreClearedHere() {
        val mac = Device().connected()
        mac.app.store.logWeightChange("squat", Json.parse("40"), Json.parse("42.5"))
        mac.settings.resetWeights()
        mac.settings.questions.yes()
        gitHub.lose()
        assertEquals(0, mac.app.store.liveWeightLog().size)
        gitHub.say(500)
        assertEquals(listOf("Clearing…", "Cleared here, but the gist did not update: GitHub error 500"), mac.take())
        // They go out at the next occasion, which is a moment after the change.
        mac.wait(6000)
        gitHub.answerAll()
        assertEquals("true", Js.str(Js.prop(Js.iterate(shared()["wlog"]!!).single(), "deleted")))
    }

    // ————— an Undo, and a sync that was quicker —————

    private fun Device.times(exercise: String): List<Double> = app.store.log().filter(AppRig.of(exercise)).map(Store::time)

    @Test fun whatAnUndoBringsBackStaysThereAlsoWhenTheDeletionHasGoneOut() {
        val mac = Device().connected()
        val phone = Device("iPhone", "dev-2").connected()
        fun settle() {
            mac.wait(6000)
            gitHub.answerAll()
            phone.app.sync.syncNow {}
            gitHub.answerAll()
        }
        mac.app.store.logSets(set("push-up"), 3.0)
        settle()
        val was = mac.app.store.log()
        mac.app.history.delete(HistoryTarget.OneExercise(mac.app.store.today(), "push-up"))
        settle()
        assertEquals(emptyList(), phone.logged, "it is gone on the phone as well")

        // By the rules of the shared file that holds for good. So the same sets come back as new ones, a few milliseconds later.
        mac.app.toast.undo()
        fun withoutTime(log: List<JsonValue>) = log.map { Json.stringify(JsonObject.build { Js.spread(this, it); put("t", 0) }) }
        assertEquals(withoutTime(was), withoutTime(mac.app.store.log()), "the day, the weight and all the rest are what they were")
        assertEquals(was.map { Store.time(it) + 3 }, mac.times("push-up"))
        settle()
        assertEquals(mac.app.store.text("log"), phone.app.store.text("log"))
        assertEquals(3, phone.logged.size)
        // And then there is nothing more to say.
        gitHub.take()
        settle()
        mac.app.sync.syncNow {}
        gitHub.answerAll()
        assertEquals(listOf("GET /gists/made-1", "GET /gists/made-1"), gitHub.take())
        assertEquals(3, mac.logged.size)
    }

    @Test fun anUndoThatComesInTimeTakesBackTheDeletionItself() {
        val mac = Device().connected()
        mac.app.store.logSets(set("push-up"), 2.0)
        mac.wait(6000)
        gitHub.answerAll()
        val was = listOf("log", "deleted").map(mac.app.store::text)
        fun deletes() = mac.app.history.delete(HistoryTarget.OneExercise(mac.app.store.today(), "push-up"))
        deletes()
        mac.app.toast.undo()
        assertEquals(was[0], mac.app.store.text("log"))
        assertEquals("[]", mac.app.store.text("deleted"))
        // A sync is under way, and has not looked at the data yet.
        mac.app.sync.syncNow {}
        deletes()
        mac.app.toast.undo()
        gitHub.answerAll()
        assertEquals(was[0], mac.app.store.text("log"))
        // The same when it has: what it sends then is what it has just read.
        mac.app.sync.syncNow {}
        deletes()
        gitHub.answer()
        assertEquals("PATCH /gists/made-1", gitHub.take().last())
        mac.app.toast.undo()
        assertEquals(List(2) { "push-up" }, mac.logged)
        assertEquals(2, Js.iterate(mac.app.store.get("deleted")!!).size, "the old ones stay deleted")
    }

    @Test fun aGistThatIsMadeTakesTheDeletionsAlongAsWell() {
        // After the cutover, where nothing that was deleted comes back at the first sync.
        val rig = AppRig("Mac", "dev-1").also { it.network = gitHub }
        val app = rig.live()
        app.store.logSets(set("push-up"), 2.0)
        app.history.delete(HistoryTarget.Day(app.store.today()))
        app.sync.connect(token) {}
        gitHub.answer()
        assertEquals("POST /gists", gitHub.take().last())
        app.toast.undo()
        gitHub.answerAll()
        assertEquals(List(2) { "push-up" }, exercises(app.store))
        assertEquals(List(2) { "push-up" }, inTheFile())
        assertEquals(2, Js.iterate(shared()["deleted"]!!).size)
    }

    @Test fun whatDidNotArriveIsNotThereTwiceAfterAnUndo() {
        val mac = Device().connected()
        mac.app.store.logSets(set("push-up"), 2.0)
        mac.wait(6000)
        gitHub.answerAll()
        mac.app.history.delete(HistoryTarget.Day(mac.app.store.today()))
        mac.app.sync.syncNow {}
        gitHub.answer()
        gitHub.lose()
        mac.app.toast.undo()
        mac.wait(6000)
        gitHub.answerAll()
        assertEquals(List(2) { "push-up" }, mac.logged)
        assertEquals(List(2) { "push-up" }, inTheFile())
    }

    @Test fun whatComesBackMeetsNoOtherSet() {
        val mac = Device().connected()
        val t = mac.rig.clock.nowMs()
        mac.app.store.logSets(set("push-up"), 3.0)
        mac.wait(6000)
        gitHub.answerAll()
        mac.app.history.delete(HistoryTarget.OneExercise(mac.app.store.today(), "push-up"))
        mac.wait(6000)
        gitHub.answerAll()
        // Another device has one four milliseconds after the first of them, as chance has it.
        mac.app.store.set("log", Json.parse("""[{"t":${t + 4},"d":"x","ex":"push-up","mode":"reps","v":9},{"t":${t + 5},"d":"x","ex":"plank","mode":"time","v":9}]"""))
        mac.app.toast.undo()
        assertEquals(listOf(4L, 5L, 6L, 7L), mac.times("push-up").map { it.toLong() - t })
    }

    @Test fun aDayThatComesBackIsThatDayAndAsLongAsItWas() {
        val mac = Device().connected()
        val t = mac.rig.clock.nowMs() - Calendar.DAY_MS
        mac.app.store.set("log", Json.parse("""[{"t":${t - 3_600_000},"d":"2027-01-14","ex":"push-up","mode":"reps","v":9,"side":"L"},{"t":$t,"d":"2027-01-14","ex":"plank","mode":"time","v":30}]"""))
        mac.app.history.delete(HistoryTarget.Day("2027-01-14"))
        mac.wait(6000)
        gitHub.answerAll()
        mac.app.toast.undo()
        assertEquals(
            """[{"t":${t - 3_600_000 + 1},"d":"2027-01-14","ex":"push-up","mode":"reps","v":9,"side":"L"},{"t":${t + 1},"d":"2027-01-14","ex":"plank","mode":"time","v":30}]""",
            mac.app.store.text("log"),
        )
    }

    @Test fun aSetWithoutATimeComesBackAsItWas() {
        val mac = Device().connected()
        // What is stored can hold anything, and a time that no millisecond makes another one can be put nowhere else.
        for (entry in listOf("""{"d":"x","ex":"push-up"}""", """{"t":"soon","d":"x","ex":"push-up"}""", """{"t":1e300,"d":"x","ex":"push-up"}""", """{"t":-1e300,"d":"x","ex":"push-up"}""")) {
            mac.app.store.set("log", Json.parse("[$entry]"))
            mac.app.store.set("deleted", Json.parse("[]"))
            val removed = mac.app.store.deleteEntries(AppRig.of("push-up"))
            mac.app.store.deletionsGoOut()
            mac.app.store.restoreEntries(removed)
            assertEquals("[$entry]".replace("1e300", "1e+300"), mac.app.store.text("log"))
            assertEquals("[]", mac.app.store.text("deleted"), entry)
        }
    }

    // ————— beside the classic app on the same device —————

    /** The classic app on the device of this rig syncs with [gist], as it stores that itself. */
    private fun AppRig.classicSyncs(gist: String = "ours", token: String = this@GistSyncTest.token) =
        classicHas("sync", """{"token":"$token","gistId":"$gist","lastSync":1799999000000,"auto":true}""")

    @Test fun whereTheClassicAppSyncsOneTapJoinsItsGist() {
        gitHub.gists["ours"] = someFile("push-up", "plank")
        val mac = Device()
        assertFalse((mac.inSettings().page.sync as SyncSetup).classicSyncs, "the classic app does not sync")
        mac.settings.join()
        assertEquals(0, gitHub.waiting, "nothing was offered")

        mac.rig.classicSyncs()
        val theirs = mac.rig.theirs()
        mac.startAgain().inSettings()
        assertTrue((mac.page.sync as SyncSetup).classicSyncs)
        mac.wait(60_000)
        mac.app.away()
        mac.app.back()
        mac.wait(60_000)
        assertEquals(emptyList(), gitHub.take(), "it was offered, and nobody has tapped yet")
        assertNull(mac.app.store.get("sync"))

        mac.settings.join()
        assertEquals(SyncWork.JOINING, mac.settings.work.value)
        mac.settings.join()
        mac.settings.connect(token)
        assertEquals(1, gitHub.waiting, "one at a time")
        gitHub.answerAll()
        assertEquals(listOf("GET /gists/ours", "PATCH /gists/ours"), gitHub.take())
        assertEquals(listOf("Sync connected · 2 sets pulled"), mac.take())
        assertNull(mac.settings.work.value)
        assertEquals("ours", mac.status.gist)
        assertEquals(listOf("push-up", "plank"), mac.logged)
        assertEquals(theirs, mac.rig.theirs(), "the classic app's own data are as they were")

        // From here on it is one more device: what is logged here goes to the gist, where the classic app finds it.
        mac.app.store.logSet(set("squat"))
        mac.wait(6000)
        gitHub.answerAll()
        assertEquals(listOf("push-up", "plank", "squat"), inTheFile())
        // And it stays connected when the classic app leaves.
        mac.rig.classicHas("sync", null)
        mac.startAgain().inSettings()
        assertEquals("ours", mac.status.gist)
    }

    @Test fun halfAConnectionOfTheClassicAppIsNotOffered() {
        for (left in listOf("""{"lastSync":5}""", """{"token":"a","lastSync":5}""", """{"gistId":"b"}""", """{"token":"","gistId":"b"}""", "null", "5", "no JSON", "[]")) {
            val mac = Device()
            mac.rig.classicHas("sync", left)
            assertFalse((mac.startAgain().inSettings().page.sync as SyncSetup).classicSyncs, left)
        }
    }

    @Test fun anOfferIsAsOldAsThePageAndIsLookedAtAgainAtTheTap() {
        gitHub.gists["ours"] = someFile("push-up")
        gitHub.gists["other"] = someFile("plank")
        val mac = Device()
        mac.rig.classicSyncs()
        mac.startAgain().inSettings()
        // The classic app has moved to another gist since the page was drawn.
        mac.rig.classicSyncs("other")
        mac.settings.join()
        gitHub.answerAll()
        assertEquals("other", mac.status.gist)
        assertEquals(listOf("plank"), mac.logged)
        // And here it has left.
        val phone = Device("iPhone", "dev-2")
        phone.rig.classicSyncs()
        phone.startAgain().inSettings()
        phone.rig.classicHas("sync", null)
        gitHub.take()
        phone.settings.join()
        assertEquals(listOf("The classic app does not sync any more"), phone.take())
        assertFalse((phone.page.sync as SyncSetup).classicSyncs)
        assertNull(phone.settings.work.value)
        assertEquals(emptyList(), gitHub.take())
    }

    @Test fun whereJoiningFailsNothingIsLeftOfItAndItIsStillOffered() {
        val mac = Device()
        mac.rig.classicSyncs(gist = "gone")
        mac.startAgain().inSettings()
        mac.settings.join()
        gitHub.answerAll()
        assertEquals(listOf("Sync failed: gist not found"), mac.take())
        assertNull(mac.app.store.get("sync"))
        assertTrue((mac.page.sync as SyncSetup).classicSyncs)
        mac.settings.join()
        gitHub.lose()
        assertEquals(listOf("Sync failed: no connection to GitHub"), mac.take())
        assertNull(mac.settings.work.value)
    }

    @Test fun whoLeavesIsNotTakenBackUnasked() {
        gitHub.gists["ours"] = someFile("push-up")
        for (how in listOf("disconnect", "reset")) {
            val mac = Device()
            mac.rig.classicSyncs()
            mac.startAgain().inSettings()
            mac.settings.join()
            gitHub.answerAll()
            if (how == "reset") mac.settings.reset() else mac.settings.disconnect()
            mac.settings.questions.yes()
            gitHub.answerAll()
            gitHub.take()
            mac.startAgain().inSettings()
            mac.wait(60_000)
            assertTrue((mac.page.sync as SyncSetup).classicSyncs, how)
            assertEquals(emptyList(), gitHub.take(), how)
        }
    }

    @Test fun whatTheClassicAppSyncsWithIsCopiedNowhereUnasked() {
        val mac = Device()
        mac.rig.classicSyncs()
        mac.startAgain().inSettings()
        mac.app.back()
        mac.settings.export()
        assertTrue(mac.rig.mine().isNotEmpty())
        assertEquals(emptyList(), mac.rig.mine().filterValues { token in it || Base64.encode(token.encodeToByteArray()).take(12) in it }.keys.toList())
    }

    @Test fun aBuildWithNoWayToGitHubOffersNoSync() {
        val rig = AppRig().also { it.classicSyncs() }
        fun shown(): SettingsPage = rig.start().let { app ->
            app.screens.show(Screens.HISTORY)
            assertTrue(app.history.openSettings())
            // None of its buttons is there.
            app.settings.join()
            app.settings.connect(token)
            app.settings.syncNow()
            app.settings.disconnect()
            app.settings.toggleCode()
            assertNull(app.toast.state.value)
            assertNull(app.settings.questions.state.value)
            assertNull(app.settings.work.value)
            app.history.page.value as SettingsPage
        }
        assertSame<Any>(NoSync, shown().sync)
        // Nor where an earlier build has connected it.
        rig.under.map[Preview.DATA_PREFIX + "sync"] = rig.theirs("sync")!!
        assertSame<Any>(NoSync, shown().sync)
        assertEquals(rig.theirs("sync"), rig.mine("sync"), "which it leaves as it is")
    }

    // ————— where the classic app would lose something —————

    @Test fun aSyncThatWasUnderWayBringsNothingBackAfterADisconnectOrAReset() {
        gitHub.gists["ours"] = someFile("push-up", "plank")
        for (how in listOf("disconnect", "reset")) {
            val mac = Device().connected()
            mac.settings.syncNow()
            if (how == "reset") mac.settings.reset() else mac.settings.disconnect()
            mac.settings.questions.yes()
            mac.take()
            while (gitHub.waiting > 0) gitHub.answer()
            assertEquals(emptyList(), mac.take(), how)
            assertEquals(if (how == "reset") emptyList() else listOf("push-up", "plank"), mac.logged, how)
            assertNull(mac.app.store.get("sync"), "$how left half a connection behind")
            assertNull(mac.settings.work.value, how)
            assertIs<SyncSetup>(mac.page.sync, how)
            assertEquals(2, inTheFile().size, how)
        }
        // The same when the answer to what was sent is what is still to come.
        val mac = Device().connected()
        mac.app.store.logSet(set("pull-up"))
        mac.settings.syncNow()
        gitHub.answer()
        mac.settings.reset()
        mac.settings.questions.yes()
        gitHub.answerAll()
        assertNull(mac.app.store.get("sync"))
        assertEquals(emptyList(), mac.logged)
    }

    @Test fun whatIsLeftOfAConnectionIsNone() {
        val mac = Device()
        for (left in listOf("""{"lastSync":5}""", """{"token":"a","lastSync":5}""", """{"gistId":"b"}""")) {
            mac.app.store.set("sync", Json.parse(left))
            mac.app.screens.show(Screens.HISTORY)
            assertIs<SyncSetup>(mac.inSettings().page.sync, left)
            assertFalse(mac.app.sync.connected, left)
        }
    }

    @Test fun aLongFileIsFetchedWholeOrNotWrittenOver() {
        gitHub.longest = 60
        gitHub.gists["ours"] = someFile("push-up", "plank")
        val mac = Device().inSettings()
        mac.settings.connect(token)
        gitHub.answerAll()
        assertEquals(listOf("GET /gists?per_page=100", "GET /gists/ours", "GET ${FakeGitHub.RAW}ours", "PATCH /gists/ours"), gitHub.take())
        assertEquals(listOf("push-up", "plank"), mac.logged)

        val before = gitHub.gists.getValue("ours")
        mac.app.store.logSet(set("pull-up"))
        for (gone in listOf<() -> Unit>({ gitHub.lose() }, { gitHub.say(404, "404: Not Found") })) {
            mac.take()
            mac.settings.syncNow()
            gitHub.answer()
            // The whole file is anybody's who knows where it is. The token is not sent there.
            assertEquals(emptyList(), gitHub.last!!.headers)
            gone()
            assertEquals(0, gitHub.waiting)
            assertTrue(mac.take().single().startsWith("Sync failed: "))
            assertEquals(before, gitHub.gists.getValue("ours"), "the file was written over with what this device has")
        }
    }

    @Test fun aDeviceThatCannotStoreWhatCameDoesNotWriteTheFile() {
        val storage = MemoryStorage()
        val clock = FakeClock(1_800_000_000_000L)
        val store = Store(storage, clock, FakeDevice("Mac", listOf("dev-1"))).also { it.init() }
        val sync = GistSync(store, clock, gitHub)
        val came = ArrayList<SyncResult>()
        gitHub.gists["ours"] = someFile("push-up")
        sync.connect(token) { came += it }
        gitHub.answerAll()
        assertEquals(1, (came.single() as SyncResult.Done).pulled)

        gitHub.gists["ours"] = someFile("push-up", "plank", "pull-up", "squat")
        val before = gitHub.gists.getValue("ours")
        storage.quota = storage.map.entries.sumOf { it.key.length + it.value.length } + 10
        store.logSet(set("dip"))
        sync.syncNow { came += it }
        gitHub.answerAll()
        assertEquals("this device could not store it", (came.last() as SyncResult.Failed).why)
        assertEquals(before, gitHub.gists.getValue("ours"))
        storage.quota = null
        sync.syncNow { came += it }
        gitHub.answerAll()
        assertEquals(3, (came.last() as SyncResult.Done).pulled)

        // Nor does it say that it is connected where it could not note that.
        store.remove("sync")
        storage.quota = storage.map.entries.sumOf { it.key.length + it.value.length }
        sync.connect(token) { came += it }
        gitHub.answerAll()
        assertEquals("this device could not store it", (came.last() as SyncResult.Failed).why)
        assertFalse(sync.connected)
    }

    @Test fun twoConnectionsDoNotMeet() {
        // Disconnected in the middle of a sync, and connected to another gist before the answer to the first has come.
        gitHub.gists["ours"] = someFile("push-up")
        gitHub.gists["theirs"] = someFile("plank")
        val mac = Device()
        fun code(gist: String) = Sync.PAIR + Base64.encode("""{"t":"$token","g":"$gist"}""".encodeToByteArray())
        mac.connected(code("ours"))
        mac.settings.syncNow()
        mac.settings.disconnect()
        mac.settings.questions.yes()
        mac.app.store.deleteEntries { true }
        mac.settings.connect(code("theirs"))
        assertNull(mac.settings.work.value.takeIf { it != SyncWork.SYNCING }, "the first tap still waits for its answer")
        gitHub.answerAll()
        assertNotNull(gitHub.gists["theirs"])
        assertEquals(emptyList(), mac.logged)
    }

    @Test fun whoAsksForASyncWithOneGistIsNotAnsweredWithAnothers() {
        gitHub.gists["ours"] = someFile("push-up")
        gitHub.gists["theirs"] = someFile("push-up", "plank")
        val mac = Device().connected()
        mac.settings.syncNow()
        // Another tab connects the device to another gist before the answer has come.
        mac.app.store.set("sync", Json.parse("""{"token":"$token","gistId":"theirs","lastSync":0,"auto":true}"""))
        val came = ArrayList<SyncResult>()
        mac.app.sync.syncNow { came += it }
        assertEquals(listOf("GET /gists/ours", "GET /gists/theirs"), gitHub.take())
        gitHub.answerAll()
        assertEquals(1, (came.single() as SyncResult.Done).pulled)
        assertEquals(listOf("push-up", "plank"), mac.logged)
    }
}
