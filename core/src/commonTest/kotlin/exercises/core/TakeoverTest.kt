package exercises.core

import exercises.core.AppRig.Companion.exercises
import exercises.core.AppRig.Companion.of
import exercises.core.AppRig.Companion.reps
import exercises.core.AppRig.Companion.set
import exercises.core.fakes.FakeGitHub
import exercises.core.json.Js
import exercises.core.json.Json
import exercises.core.json.JsonArray
import exercises.core.json.JsonNumber
import exercises.core.json.JsonObject
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The start of v2 in the classic app's place: it works on the classic app's
 * data, and what the preview still held of its own is taken in once. The
 * classic app has no such thing, so no case can say this. What it does with
 * the data from then on is what every generated case holds: they are
 * replayed on the classic app's own keys.
 */
class TakeoverTest {
    private fun weighted(n: Int = 0): Exercise = Catalog.exercises.filter { it.weight != null }[n]

    private fun AppRig.theme(app: App): String = Js.str(app.theme.current())

    /** Whatever lies on the device under one of the preview's data keys. */
    private fun AppRig.left(): Set<String> = mine().keys.map { it.removePrefix(Preview.DATA_PREFIX) }.toSet()

    // ————— a device that has seen no preview —————

    @Test fun onADeviceWithoutThePreviewV2IsAtHomeInTheClassicAppsDataAtOnce() {
        val rig = AppRig()
        rig.classic.logSets(set("pull-up"), 3.0)
        rig.theirTheme("dark")
        rig.theirRoutine(2, "{\"psoas\":1799999000000}")
        val before = rig.theirs()

        val app = rig.live()

        assertEquals(before, rig.theirs(), "a start changed the data")
        assertEquals(listOf("-exercises.wdeleted"), rig.roomy.changes, "it removes one key of an older build, as the classic app does, and touches nothing else")
        assertNull(app.preview)
        assertNull(app.trouble())
        assertEquals(listOf("pull-up", "pull-up", "pull-up"), exercises(app.store))
        assertEquals("dark", rig.theme(app))
        assertEquals(2.0 + Catalog.routine.seriesById("psoas")!!.slots.size, Catalog.routine.series.sumOf(app.routine::holdsDone))
        // What it logs, the classic app has.
        rig.clock.advance(1_000)
        app.store.logSet(set("dip"))
        assertEquals(listOf("pull-up", "pull-up", "pull-up", "dip"), exercises(rig.classic))
        assertEquals(emptySet(), rig.left())
    }

    @Test fun onAnEmptyDeviceItStartsEmpty() {
        val rig = AppRig()
        rig.under.map.clear()
        val app = rig.live()
        assertEquals(mapOf("exercises.v" to "1"), rig.under.map.toMap())
        assertTrue(app.store.log().isEmpty())
        assertNull(app.trouble())
    }

    // ————— what was logged in the preview —————

    @Test fun whatWasLoggedInThePreviewIsThereAndNothingIsTwice() {
        val rig = AppRig()
        rig.classic.logSet(set("pull-up"))
        rig.clock.advance(60_000)
        rig.start().store.logSets(set("dip"), 2.0)
        rig.clock.advance(60_000)
        rig.classic.logSet(set("squat"))
        rig.clock.advance(60_000)

        val app = rig.live()

        assertEquals(listOf("pull-up", "dip", "dip", "squat"), exercises(app.store), "in the order of their times")
        assertEquals(rig.theirs("log"), Json.stringify(rig.classic.get("log")!!))
        assertEquals(emptySet(), rig.left(), "the preview's data are still there")
        assertNull(app.trouble())
        // The next start finds nothing to do.
        val before = rig.under.map.toMap()
        rig.roomy.changes.clear()
        rig.live()
        assertEquals(before, rig.under.map.toMap())
        assertEquals(listOf("-exercises.wdeleted"), rig.roomy.changes)
    }

    @Test fun whatElseV2KeepsOnTheDeviceIsLeftAlone() {
        val rig = AppRig()
        val others = mapOf("exv2.launch" to "1", "exv2.look" to "dark", "exv2.database" to "7", "exv2.data" to "8", "espanol.progress" to "{}")
        rig.under.map.putAll(others)
        rig.start().store.logSet(set("dip"))
        rig.live()
        assertEquals(emptySet(), rig.left())
        assertEquals(others, rig.under.map.filterKeys { !it.startsWith(Store.CLASSIC_PREFIX) })
        // Nor does a reset take more than the data.
        rig.live().store.resetAll()
        assertEquals(others + ("exercises.v" to "1"), rig.under.map.toMap())
    }

    @Test fun aSetThatWasDeletedInThePreviewAloneStays() {
        val rig = AppRig()
        rig.classic.logSet(set("pull-up"))
        rig.clock.advance(1_000)
        val preview = rig.start()
        preview.store.logSet(set("dip"))
        rig.clock.advance(1_000)
        preview.store.logSet(set("squat"))
        preview.store.deleteEntries(of("pull-up"))
        preview.store.deleteEntries(of("dip"))
        val app = rig.live()
        // What was logged in the preview and deleted there again is gone with it.
        assertEquals(listOf("pull-up", "squat"), exercises(app.store))
        assertEquals("[]", rig.theirs("deleted") ?: "[]")
    }

    @Test fun aWeightChangeThatWasDeletedInThePreviewAloneStays() {
        val rig = AppRig()
        val first = weighted(0)
        val second = weighted(1)
        val third = weighted(2)
        val theirs = Rules(rig.classic, rig.playerFx, Toast())
        theirs.setWeight(first, JsonNumber(first.weight!! + 1))
        theirs.setWeight(second, JsonNumber(second.weight!! + 1))
        rig.clock.advance(1_000)
        val preview = rig.start()
        preview.rules.setWeight(third, JsonNumber(third.weight!! + 1))
        preview.store.deleteWeightChanges(of(second.id))
        rig.clock.advance(1_000)
        assertEquals(2, preview.store.clearWeightChanges())
        // Changed once more after it: that is the newer one.
        preview.rules.setWeight(first, JsonNumber(first.weight + 4))
        val app = rig.live()
        val changes = app.store.weightLog().associate { Js.str(Js.prop(it, "ex")) to Js.str(Js.prop(it, "to")) }
        assertEquals(mapOf(second.id to Js.str(JsonNumber(second.weight + 1)), first.id to Js.str(JsonNumber(first.weight + 4))), changes)
        assertEquals(emptySet(), rig.left())
    }

    @Test fun aSetThatWasDeletedInTheClassicAppDoesNotComeBack() {
        val rig = AppRig()
        rig.classic.logSet(set("pull-up"))
        rig.clock.advance(1_000)
        rig.start()
        rig.classic.deleteEntries(of("pull-up"))
        assertEquals("[]", rig.live().let { Json.stringify(rig.classic.get("log")!!) })
    }

    @Test fun ofAWeightAndAPreferenceTheNewerStays() {
        val rig = AppRig()
        val first = weighted(0)
        val second = weighted(1)
        val theirs = Rules(rig.classic, rig.playerFx, Toast())
        rig.classic.setPref("pull-up", JsonObject.build { put("reps", 8) })
        rig.classic.setPref("dip", JsonObject.build { put("reps", 9) })
        theirs.setWeight(first, JsonNumber(first.weight!! + 1))
        rig.clock.advance(1_000)
        val preview = rig.start()
        preview.store.setPref("pull-up", JsonObject.build { put("reps", 20) })
        preview.rules.setWeight(first, JsonNumber(first.weight + 5))
        preview.rules.setWeight(second, JsonNumber(second.weight!! + 5))
        preview.store.setPref("dip", JsonObject.build { put("reps", 21) })
        rig.clock.advance(1_000)
        rig.classic.setPref("dip", JsonObject.build { put("reps", 10) })
        theirs.setWeight(second, JsonNumber(second.weight + 2))

        val app = rig.live()

        assertEquals(20.0, reps(app.store, "pull-up"))
        assertEquals(10.0, reps(app.store, "dip"))
        assertEquals(first.weight + 5, Js.num(app.rules.weightFor(first)))
        assertEquals(second.weight + 2, Js.num(app.rules.weightFor(second)))
        val changes = app.store.liveWeightLog().associate { Js.str(Js.prop(it, "ex")) to Js.num(Js.prop(it, "to")) }
        assertEquals(mapOf(first.id to first.weight + 5, second.id to second.weight + 2), changes)
        assertEquals(emptySet(), rig.left())
    }

    // ————— the theme and the routine —————

    @Test fun v2WearsTheThemeItWoreAsThePreview() {
        // Never chosen there: it followed the classic app, and does so for the last time.
        var rig = AppRig()
        rig.theirTheme("dark")
        rig.start()
        rig.theirTheme("light")
        assertEquals("light", rig.theme(rig.live()))
        assertEquals(emptySet(), rig.left())
        // Chosen there.
        rig = AppRig()
        rig.theirTheme("light")
        assertEquals("dark", rig.start().theme.next())
        rig.theirTheme("auto")
        assertEquals("dark", rig.theme(rig.live()))
        assertEquals("{\"theme\":\"dark\"}", rig.theirs("settings"))
        assertEquals(emptySet(), rig.left())
        // Chosen again after the cutover, it is not put back.
        val app = rig.live()
        app.theme.set("light")
        assertEquals("light", rig.theme(rig.live()))
    }

    @Test fun theRoutineStandsWhereItStoodInThePreview() {
        val rig = AppRig()
        rig.theirRoutine(2, "{\"psoas\":1799999000000}")
        // Not touched there: where the classic app has it.
        rig.start()
        rig.theirRoutine(5, null)
        assertEquals(5.0, rig.live().routine.holdsDone(Catalog.routine.seriesById("feet")!!))
        assertEquals(emptySet(), rig.left())
        // A série begun there.
        val preview = rig.start()
        preview.routine.start("psoas")
        preview.routine.exit()
        val own = rig.mine("routine")
        rig.theirRoutine(7, null)
        val app = rig.live()
        assertEquals(own, rig.theirs("routine"))
        assertNotNull(app.routine.saved(Catalog.routine.seriesById("psoas")!!))
        assertEquals(emptySet(), rig.left())
    }

    @Test fun aNewCycleThatWasBegunInThePreviewGoesOn() {
        val rig = AppRig()
        val done = Catalog.routine.series.joinToString(",", "{", "}") { "\"${it.id}\":1799999000000" }
        rig.theirRoutine(2, done)
        val preview = rig.start()
        assertTrue(preview.routine.cycleComplete())
        preview.routine.start("psoas")
        preview.routine.exit()
        val app = rig.live()
        assertFalse(app.routine.cycleComplete(), "back to the cycle that was over")
        assertEquals("{}", rig.theirs("routineDone"))
        assertNotNull(app.routine.saved(Catalog.routine.seriesById("psoas")!!))
        assertEquals(emptySet(), rig.left())
    }

    @Test fun whereBothHaveGoneOnTheOneThatFinishedASerieLastSaysWhereTheRoutineStands() {
        val rig = AppRig()
        rig.theirRoutine(2, null)
        rig.start()
        rig.under.map[Preview.DATA_PREFIX + "routineDone"] = "{\"feet\":1799999900000}"
        // Finished in the classic app after it, both keys of it.
        rig.theirRoutine(5, "{\"psoas\":1799999000000,\"split\":1799999900001,\"pancake\":1799999000001}")
        rig.live()
        assertEquals("{\"psoas\":1799999000000,\"split\":1799999900001,\"pancake\":1799999000001}", rig.theirs("routineDone"))
        assertEquals("5", Js.str(Js.prop(Js.prop(rig.classic.get("routine")!!, "feet"), "i")))
        assertEquals(emptySet(), rig.left())
        // And before it: as it was in the preview.
        rig.start()
        rig.under.map[Preview.DATA_PREFIX + "routineDone"] = "{\"feet\":1799999900002}"
        rig.theirRoutine(6, "{\"psoas\":1799999000000,\"split\":1799999900001,\"pancake\":1799999000001}")
        rig.live()
        assertEquals("{\"feet\":1799999900002}", rig.theirs("routineDone"))
        // At the same moment, or with no série finished at all: v2 goes on as it was.
        rig.classicHas("routineDone", null)
        rig.start()
        rig.under.map[Preview.DATA_PREFIX + "routine"] = "{\"feet\":{\"i\":9,\"phase\":\"hold\",\"remaining\":40}}"
        rig.theirRoutine(7, null)
        rig.live()
        assertEquals("9", Js.str(Js.prop(Js.prop(rig.classic.get("routine")!!, "feet"), "i")))
    }

    // ————— sync —————

    private fun AppRig.connect(gist: String) {
        under.map[Store.CLASSIC_PREFIX + "sync"] = "{\"token\":\"ghp_notARealToken\",\"gistId\":\"$gist\",\"lastSync\":5,\"auto\":true}"
    }

    private fun openSettings(app: App) {
        app.screens.show(Screens.HISTORY)
        app.history.openSettings()
    }

    /** A device on which both apps sync with one gist, and both have done so. */
    private fun both(gitHub: FakeGitHub): AppRig = AppRig().apply {
        network = gitHub
        connect("g1")
        gitHub.gists["g1"] = null
        classic.logSet(set("pull-up"))
        clock.advance(1_000)
        val rules = Rules(classic, playerFx, Toast())
        rules.setWeight(weighted(), JsonNumber(weighted().weight!! + 1))
        GistSync(classic, clock, gitHub).syncNow {}
        gitHub.answerAll()
        clock.advance(1_000)
        val preview = start()
        openSettings(preview)
        preview.settings.join()
        gitHub.answerAll()
        clock.advance(1_000)
    }

    @Test fun whatWasDeletedInAPreviewThatSyncedWithTheAppsGistIsDeletedHereToo() {
        val gitHub = FakeGitHub()
        val rig = both(gitHub)
        val preview = rig.start()
        preview.store.deleteEntries(of("pull-up"))
        preview.store.clearWeightChanges()
        rig.clock.advance(1_000)
        preview.store.logSet(set("dip"))
        gitHub.take()

        val app = rig.live()

        assertEquals(listOf("dip"), exercises(app.store))
        assertTrue(app.store.liveWeightLog().isEmpty())
        assertEquals(emptySet(), rig.left())
        assertNull(app.trouble())
        // Nobody is asked before the app's own sync, which comes when it always does after a start, and brings it to the others.
        assertEquals(emptyList(), gitHub.take())
        assertEquals(rig.clock.now + GistSync.AFTER_A_START_MS, app.sync.dueAt.value)
        rig.clock.advance(GistSync.AFTER_A_START_MS)
        app.tick()
        gitHub.answerAll()
        val shared = Json.parse(gitHub.gists.getValue("g1")!!)
        assertEquals(listOf("dip"), (Js.prop(shared, "log") as JsonArray).items.map { Js.str(Js.prop(it, "ex")) })
        // The preview's name is still on the list, like that of any device that is gone.
        assertEquals(setOf("Mac", "Mac v2"), (Js.prop(shared, "devices") as JsonObject).entries.map { (_, device) -> Js.str(Js.prop(device, "name")) }.toSet())
    }

    @Test fun aPreviewThatNeverCameToItsFirstSyncHadItsDeletionsForItself() {
        for (byRelays in listOf(false, true)) {
            val gitHub = FakeGitHub()
            val net = FakeRelays(AppRig().clock, *RelaySync.PROPOSED.toTypedArray())
            val rig = AppRig().apply {
                network = gitHub
                sockets = net
                secrets = ToySecrets("a")
            }
            rig.connect("g1")
            gitHub.gists["g1"] = null
            rig.classic.logSet(set("pull-up"))
            rig.classic.logSet(set("dip"))
            Rules(rig.classic, rig.playerFx, Toast()).setWeight(weighted(), JsonNumber(weighted().weight!! + 1))
            val preview = rig.start()
            preview.store.deleteEntries(of("pull-up"))
            preview.store.clearWeightChanges()
            openSettings(preview)
            if (byRelays) preview.settings.relays.start() else preview.settings.join()
            assertTrue(if (byRelays) preview.relays.connected else preview.sync.connected)
            // The page is closed before anybody has answered, and the next one that opens is the app of after the cutover.
            gitHub.forget()
            net.forget()

            val app = rig.live()

            assertEquals(listOf("pull-up", "dip"), exercises(app.store))
            assertEquals(1, app.store.liveWeightLog().size)
            assertEquals(emptySet(), rig.left())
            assertNull(app.trouble())
        }
    }

    @Test fun whereOnlyThePreviewSyncedTheAppGoesOnWithItsGist() {
        val rig = both(FakeGitHub())
        rig.classicHas("sync", null)
        rig.start().store.deleteEntries(of("pull-up"))
        val connection = rig.mine("sync")
        val app = rig.live()
        assertEquals(connection, rig.theirs("sync"))
        assertTrue(app.sync.connected)
        assertEquals(emptyList(), exercises(app.store), "deleted on every device")
        assertEquals("Mac", Js.str(Js.prop(app.store.device(), "name")), "under the device's own name again")
        assertEquals(emptySet(), rig.left())
    }

    @Test fun ofTwoGistsTheClassicAppsStaysAndWhatWasDeletedInThePreviewIsNotDeletedHere() {
        val gitHub = FakeGitHub()
        val rig = both(gitHub)
        rig.connect("g2")
        gitHub.gists["g2"] = null
        rig.start().store.run { deleteEntries(of("pull-up")); clearWeightChanges() }
        val app = rig.live()
        assertEquals(listOf("pull-up"), exercises(app.store))
        assertEquals(1, app.store.liveWeightLog().size)
        assertEquals("g2", Js.str(app.sync.gist()))
        assertEquals(emptySet(), rig.left())
    }

    @Test fun aConnectionThatIsNoneIsNotTaken() {
        for (none in listOf("null", "{}", "{\"token\":\"\",\"gistId\":\"g1\"}", "{\"token\":\"ghp_x\"}", "{\"token\":\"ghp_x\",\"gistId\":\"\"}", "{\"token\":\"ghp_x\",\"gistId\":null}", "7", "not JSON")) {
            val rig = AppRig()
            rig.classic.logSet(set("pull-up"))
            rig.clock.advance(1_000)
            rig.start().store.deleteEntries(of("pull-up"))
            rig.under.map[Preview.DATA_PREFIX + "sync"] = none
            val app = rig.live()
            assertNull(rig.theirs("sync"), none)
            assertEquals(listOf("pull-up"), exercises(app.store), none)
            assertEquals(emptySet(), rig.left(), none)
        }
    }

    /** A device whose preview syncs through relays. The classic app knows of none, and has a set and a weight change of its own. */
    private fun throughRelays(net: FakeRelays): AppRig = AppRig().apply {
        sockets = net
        secrets = ToySecrets("a")
        classic.logSet(set("pull-up"))
        clock.advance(1_000)
        Rules(classic, playerFx, Toast()).setWeight(weighted(), JsonNumber(weighted().weight!! + 1))
        clock.advance(1_000)
        val preview = start()
        openSettings(preview)
        preview.settings.relays.start()
        net.arriveAll()
        assertTrue(preview.relays.connected)
        clock.advance(1_000)
    }

    @Test fun theRelaysOfThePreviewAreTheAppsAndWhatWasDeletedThereIsDeletedHere() {
        val clock = AppRig().clock
        val net = FakeRelays(clock, *RelaySync.PROPOSED.toTypedArray())
        val rig = throughRelays(net)
        val preview = rig.start()
        preview.store.deleteEntries(of("pull-up"))
        preview.store.clearWeightChanges()
        rig.clock.advance(1_000)
        preview.store.logSet(set("dip"))
        val connection = rig.mine("relays")
        val calls = net[RelaySync.PROPOSED[0]].calls

        val app = rig.live()

        assertEquals(connection, rig.theirs("relays"))
        assertTrue(app.relays.connected)
        assertFalse(app.sync.connected)
        assertEquals(listOf("dip"), exercises(app.store))
        assertTrue(app.store.liveWeightLog().isEmpty())
        assertEquals(emptySet(), rig.left())
        assertNull(app.trouble())
        assertEquals(calls, net[RelaySync.PROPOSED[0]].calls, "nobody is asked before the app's own sync")
        assertEquals(rig.clock.now + GistSync.AFTER_A_START_MS, app.relays.dueAt.value)
        // And another device hears of it under the app's own name. The preview's is still on the list, as with the gist.
        rig.clock.advance(GistSync.AFTER_A_START_MS)
        app.tick()
        net.arriveAll()
        val other = AppRig("iPhone", "dev-2").apply {
            sockets = net
            secrets = ToySecrets("b")
            this.clock.advance(rig.clock.now - this.clock.now)
        }
        val phone = other.start()
        openSettings(phone)
        phone.settings.connect(app.relays.setupCode()!!)
        net.arriveAll()
        assertEquals(listOf("dip"), exercises(phone.store))
        assertEquals(setOf("iPhone v2", "Mac", "Mac v2"), assertIs<RelayStatus>(phone.settings.relays.card.value).devices.map { it.name }.toSet())
    }

    @Test fun ofTheTwoConnectionsEachGoesWithItsOwn() {
        // The classic app syncs with a gist that the preview has not joined, and the preview through relays.
        val net = FakeRelays(AppRig().clock, *RelaySync.PROPOSED.toTypedArray())
        val rig = throughRelays(net)
        rig.network = FakeGitHub()
        rig.connect("g1")
        rig.start().store.deleteEntries(of("pull-up"))
        val gist = rig.theirs("sync")
        val relays = rig.mine("relays")
        val app = rig.live()
        assertEquals(gist, rig.theirs("sync"))
        assertEquals(relays, rig.theirs("relays"))
        assertTrue(app.sync.connected && app.relays.connected)
        assertEquals(emptyList(), exercises(app.store), "deleted on every device that syncs through the relays")
        assertEquals(emptySet(), rig.left())
    }

    @Test fun theRelaysWaitForWhatHasNotGoneThroughAsWell() {
        val net = FakeRelays(AppRig().clock, *RelaySync.PROPOSED.toTypedArray())
        val rig = throughRelays(net)
        val preview = rig.start()
        preview.store.deleteEntries(of("pull-up"))
        preview.store.logSet(set("dip"))
        rig.roomy.full = { it == "exercises.log" }
        var app = rig.live()
        assertFalse(app.relays.connected)
        assertEquals(listOf("pull-up"), exercises(app.store))
        assertTrue("relays" in rig.left() && "log" in rig.left())
        rig.roomy.full = { it == "exercises.relays" }
        app = rig.live()
        assertEquals(listOf("dip"), exercises(app.store))
        assertEquals("the app's \"relays\" could not be stored", app.trouble())
        assertTrue("relays" in rig.left() && "log" !in rig.left())
        rig.roomy.full = { false }
        app = rig.live()
        assertTrue(app.relays.connected)
        assertEquals(emptySet(), rig.left())
        // What is no connection is not taken.
        for (none in listOf("null", "{}", "{\"secret\":\"\"}", "7", "not JSON")) {
            val another = AppRig()
            another.start()
            another.under.map[Preview.DATA_PREFIX + "relays"] = none
            another.live()
            assertNull(another.theirs("relays"), none)
            assertEquals(emptySet(), another.left(), none)
        }
    }

    // ————— what stands in the way —————

    @Test fun whatThereIsNoRoomForStaysWhereItIsUntilTheNextStart() {
        val rig = AppRig()
        rig.classic.logSet(set("pull-up"))
        rig.clock.advance(1_000)
        val preview = rig.start()
        preview.store.logSet(set("dip"))
        preview.store.setPref("dip", JsonObject.build { put("reps", 21) })
        preview.theme.set("dark")
        rig.roomy.full = { it == "exercises.log" || it == "exercises.settings" }
        var app = rig.live()
        assertEquals("the app's \"log\" could not be stored; the app's \"settings\" could not be stored", app.trouble())
        assertEquals(listOf("pull-up"), exercises(app.store))
        assertEquals(21.0, reps(app.store, "dip"), "the piece there was room for was left out too")
        // What was deleted goes with the log, and the note stays until everything has gone.
        assertEquals(setOf("log", "deleted", "settings", "v", "preview"), rig.left())

        rig.roomy.full = { false }
        app = rig.live()
        assertNull(app.trouble())
        assertEquals(listOf("pull-up", "dip"), exercises(app.store))
        assertEquals("dark", rig.theme(app))
        assertEquals(emptySet(), rig.left())
    }

    @Test fun theConnectionWaitsForWhatHasNotGoneThroughBecauseItSaysWhatADeletionWas() {
        val gitHub = FakeGitHub()
        val rig = both(gitHub)
        rig.classicHas("sync", null)
        val preview = rig.start()
        preview.store.deleteEntries(of("pull-up"))
        preview.store.logSet(set("dip"))
        rig.roomy.full = { it == "exercises.log" }
        var app = rig.live()
        assertFalse(app.sync.connected)
        assertEquals(listOf("pull-up"), exercises(app.store))
        assertTrue("sync" in rig.left() && "log" in rig.left())
        // And where it is the connection that there is no room for.
        rig.roomy.full = { it == "exercises.sync" }
        app = rig.live()
        assertEquals(listOf("dip"), exercises(app.store))
        assertEquals("the app's \"sync\" could not be stored", app.trouble())
        assertTrue("sync" in rig.left() && "log" !in rig.left())
        rig.roomy.full = { false }
        app = rig.live()
        assertTrue(app.sync.connected)
        assertEquals(emptySet(), rig.left())
        assertNull(app.trouble())
    }

    @Test fun whatIsNoListIsLeftAloneOnEitherSide() {
        val rig = AppRig()
        rig.classic.logSet(set("pull-up"))
        rig.clock.advance(1_000)
        rig.start().store.logSet(set("dip"))
        val theirs = rig.mine("log")
        rig.under.map[Preview.DATA_PREFIX + "log"] = "{}"
        assertEquals("the preview's \"log\" is not a list", rig.live().trouble())
        assertEquals("{}", rig.mine("log"))
        assertEquals(listOf("pull-up"), exercises(rig.classic))

        rig.under.map[Preview.DATA_PREFIX + "log"] = theirs!!
        rig.classicHas("log", "7")
        assertEquals("the app's \"log\" is not a list", rig.live().trouble())
        assertEquals("7", rig.theirs("log"))
        assertEquals(theirs, rig.mine("log"))
    }

    @Test fun whatCannotBeRemovedIsTakenInOnceMoreAndChangesNothing() {
        val rig = AppRig()
        rig.classic.logSet(set("pull-up"))
        rig.clock.advance(1_000)
        rig.start().store.logSet(set("dip"))
        rig.roomy.stuck = { it.startsWith(Preview.DATA_PREFIX) }
        assertEquals("the preview's \"log\" could not be removed", rig.live().trouble()?.substringBefore(";"))
        val after = rig.theirs()
        rig.live()
        assertEquals(after, rig.theirs())
        rig.roomy.stuck = { false }
        assertNull(rig.live().trouble())
        assertEquals(after, rig.theirs())
        assertEquals(emptySet(), rig.left())
    }

    @Test fun anOlderBuildOfThePreviewThatIsOpenedOnceMoreIsTakenInAsWell() {
        val rig = AppRig()
        rig.classic.logSet(set("pull-up"))
        rig.clock.advance(1_000)
        rig.start().store.logSet(set("dip"))
        rig.clock.advance(1_000)
        rig.live().store.logSet(set("squat"))
        rig.clock.advance(1_000)
        rig.start().store.logSet(set("plank"))
        assertEquals(listOf("pull-up", "dip", "squat", "plank"), exercises(rig.live().store))
        assertEquals(emptySet(), rig.left())
    }

    @Test fun afterAResetNothingOfThePreviewComesBack() {
        val gitHub = FakeGitHub()
        val rig = both(gitHub)
        rig.start().store.logSet(set("dip"))
        rig.roomy.full = { it == "exercises.log" }
        val app = rig.live()
        assertTrue("log" in rig.left() && "sync" in rig.left())
        openSettings(app)
        app.settings.reset()
        assertNull(app.settings.questions.state.value!!.note, "what is said of the preview is of no matter any more")
        app.settings.questions.yes()
        assertEquals(mapOf("exercises.v" to "1"), rig.under.map.toMap())
        rig.roomy.full = { false }
        assertTrue(rig.live().store.log().isEmpty())
    }

    @Test fun afterTheCutoverThereIsNoClassicSyncToJoin() {
        val rig = AppRig()
        rig.network = FakeGitHub()
        rig.connect("g1")
        val app = rig.live()
        openSettings(app)
        assertTrue((app.history.page.value as SettingsPage).sync is SyncStatus, "its connection is the app's own")
        app.store.remove("sync")
        app.history.redraw()
        assertFalse(((app.history.page.value as SettingsPage).sync as SyncSetup).classicSyncs)
    }

    // ————— the classic app beside it, on the same data —————

    @Test fun whatTheClassicAppHasWrittenMeanwhileShowsWhenThePageComesBack() {
        val rig = AppRig()
        rig.theirRoutine(2, null)
        rig.classic.logSet(set("pull-up"))
        val app = rig.live()
        app.screens.show(Screens.HISTORY)
        val writes = app.store.writes.value
        assertFalse(app.back(), "nothing was written")
        assertEquals(writes, app.store.writes.value)
        val page = app.history.page.value

        app.away()
        rig.clock.advance(1_000)
        rig.classic.logSet(set("dip"))
        rig.theirTheme("dark")
        rig.theirRoutine(5, "{\"psoas\":1799999000000}")
        assertTrue(app.back())

        assertTrue(app.store.writes.value > writes, "a screen is not told to draw again")
        assertTrue(app.history.page.value !== page, "the History screen is drawn again")
        assertEquals(listOf("pull-up", "dip"), exercises(app.store))
        assertEquals("dark", rig.theme(app))
        assertEquals(5.0, app.routine.holdsDone(Catalog.routine.seriesById("feet")!!))
        assertNotNull(app.routine.finishedAt(Catalog.routine.seriesById("psoas")!!))
        assertFalse(app.back(), "the same was found twice")
        // What it writes itself is no news, and neither is a reset.
        app.store.logSet(set("squat"))
        app.theme.set("light")
        app.store.remove("settings")
        assertFalse(app.back())
        app.store.resetAll()
        assertFalse(app.back())
    }

    @Test fun theOverviewOfTheRoutineIsDrawnAgainAndASerieInThePlayerIsLeftAlone() {
        val rig = AppRig()
        rig.theirRoutine(2, null)
        val app = rig.live()
        val feet = Catalog.routine.seriesById("feet")!!
        app.screens.show(Screens.ROUTINE)
        rig.theirRoutine(5, null)
        assertTrue(app.back())
        assertEquals("5 of ${feet.slots.size} holds", (app.routine.page.value as OverviewPage).cards.first { it.series.id == "feet" }.status)

        app.routine.start("psoas")
        val page = app.routine.page.value
        rig.theirRoutine(6, null)
        assertTrue(app.back())
        assertEquals(page, app.routine.page.value)
        app.routine.exit()
        // Written as this page knew it: the série that was in its player, and what it had read before.
        assertEquals(5.0, app.routine.holdsDone(feet))
        assertNotNull(app.routine.saved(Catalog.routine.seriesById("psoas")!!))
    }

    @Test fun thePageAfterTheLastHoldOfASerieStays() {
        val rig = AppRig()
        val app = rig.live()
        app.screens.show(Screens.ROUTINE)
        app.routine.start("psoas")
        repeat(Catalog.routine.seriesById("psoas")!!.slots.size) { app.routine.skip() }
        rig.clock.advance(60_000)
        app.tick()
        val page = app.routine.page.value
        assertTrue(page is DonePage)
        rig.theirRoutine(5, null)
        assertTrue(app.back())
        assertEquals(page, app.routine.page.value)
        app.routine.overview()
        assertEquals(5.0, app.routine.holdsDone(Catalog.routine.seriesById("feet")!!))
    }

    @Test fun storageThatAnswersNothingForAMomentIsNoNews() {
        val rig = AppRig()
        rig.classic.logSet(set("pull-up"))
        val app = rig.live()
        assertEquals(1, app.store.log().size)
        rig.roomy.refusing = true
        assertFalse(app.back())
        rig.roomy.refusing = false
        assertFalse(app.back())
    }

    @Test fun itGoesToTheClassicAppsKeysAndNowhereElse() {
        val rig = AppRig()
        assertFailsWith<IllegalArgumentException> { Takeover(rig.under, Store(rig.under, rig.clock, rig.device, Preview.DATA_PREFIX), rig.clock, rig.device) }
    }

    @Test fun storageThatAnswersNothingStillGivesAnApp() {
        val rig = AppRig()
        rig.roomy.refusing = true
        val app = rig.live()
        assertTrue(app.trouble().orEmpty().startsWith("storage refused"))
        assertFalse(app.back())
        assertTrue(app.quiet())
    }
}
