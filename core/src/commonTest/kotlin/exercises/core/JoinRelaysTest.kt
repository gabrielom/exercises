package exercises.core

import exercises.core.AppRig.Companion.exercises
import exercises.core.AppRig.Companion.of
import exercises.core.AppRig.Companion.set
import exercises.core.fakes.FakeClock
import exercises.core.fakes.FakeGitHub
import exercises.core.json.Js
import exercises.core.json.Json
import exercises.core.json.JsonNumber
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * What becomes of what was done in the preview alone, on the day it first
 * syncs through relays. It is what becomes of it at a first sync through the
 * gist ([JoinTest]), and whoever has done one of the two has had that day.
 */
class JoinRelaysTest {
    private val token = "ghp_notARealToken"
    private val clock = FakeClock(1_800_000_000_000L)
    private val net = FakeRelays(clock, *RelaySync.PROPOSED.toTypedArray())
    private val gitHub = FakeGitHub(token)
    private val phones = ArrayList<Phone>()

    /** A phone on which the classic app has three sets and a weight that it has changed, and syncs or does not. The preview has been started beside it once. */
    private inner class Phone(name: String = "iPhone", id: String = "dev-1", syncs: Boolean = false) {
        val heavy = Catalog.exercises.filter { it.weight != null }
        val said = ArrayList<String>()
        val rig = AppRig(name, id).also {
            it.sockets = net
            it.secrets = ToySecrets(id)
            it.network = gitHub
            it.clock.advance(clock.nowMs() - it.clock.nowMs())
        }
        var app: App

        init {
            phones += this
            for (ex in listOf("push-up", "plank", "pull-up")) {
                rig.classic.logSet(set(ex))
                pass(60_000)
            }
            Rules(rig.classic, rig.playerFx, Toast()).setWeight(heavy[0], JsonNumber(heavy[0].weight!! + 2.5))
            pass(60_000)
            if (syncs) {
                gitHub.gists["ours"] = null
                rig.classicHas("sync", """{"token":"$token","gistId":"ours","lastSync":0,"auto":true}""")
                GistSync(rig.classic, rig.clock, gitHub).syncNow {}
                gitHub.answerAll()
            }
            app = rig.start()
            settings()
        }

        fun settings() = apply {
            app.toast.heard = { said += it.text }
            app.screens.show(Screens.HISTORY)
            if (app.history.page.value !is SettingsPage) assertTrue(app.history.openSettings())
        }

        fun startAgain() = apply {
            app = rig.start()
            settings()
        }

        fun take(): List<String> = said.toList().also { said.clear() }
        fun question(): Question = assertNotNull(app.settings.questions.state.value, "nothing is asked")
        fun asksNothing() = assertNull(app.settings.questions.state.value?.text)
        fun start() = app.settings.relays.start()
        val logged get() = exercises(app.store)
        fun mine() = Preview.MERGED.associateWith { rig.mine(it) }
        fun theirs() = Preview.MERGED.associateWith { rig.theirs(it) }
    }

    private fun pass(ms: Long) {
        clock.advance(ms)
        for (phone in phones) phone.rig.clock.advance(ms)
    }

    /** What a device that has nothing of its own gets from the relays: what the others have. */
    private fun fetched(from: Phone): Phone = Phone("iPad", "dev-9").apply {
        for (key in Preview.MERGED) rig.classicHas(key, null)
        rig.under.map.keys.removeAll { it.startsWith(Preview.DATA_PREFIX) }
        startAgain()
        app.settings.connect(from.app.relays.setupCode()!!)
        asksNothing()
        net.arriveAll()
        assertTrue(app.relays.connected, "it has joined")
    }

    private fun Phone.weights() = app.store.liveWeightLog().map { Js.str(Js.prop(it, "ex")) }

    @Test fun whatWasDeletedInThePreviewAloneComesBackAndIsDeletedNowhere() {
        val phone = Phone()
        val theirs = phone.rig.theirs()
        phone.app.store.deleteEntries(of("plank"))
        phone.app.store.clearWeightChanges()
        phone.start()
        phone.asksNothing()
        assertEquals(listOf("push-up", "pull-up"), phone.logged, "not before a relay has answered")
        net.arriveAll()
        assertEquals(listOf("Sync connected · 1 set pulled"), phone.take())
        assertEquals(listOf("push-up", "plank", "pull-up"), phone.logged)
        assertEquals(theirs, phone.rig.theirs(), "the classic app's own data")

        val other = fetched(phone)
        assertEquals(listOf("push-up", "plank", "pull-up"), other.logged)
        assertEquals(emptyList(), Js.iterate(other.app.store.get("deleted")!!))
        assertEquals(listOf(phone.heavy[0].id), other.weights())

        // From now on a deletion is one for every device.
        phone.app.store.deleteEntries(of("push-up"))
        phone.app.settings.relays.syncNow()
        net.arriveAll()
        other.app.settings.relays.syncNow()
        net.arriveAll()
        assertEquals(listOf("plank", "pull-up"), other.logged)
        phone.startAgain()
        assertEquals(listOf("plank", "pull-up"), phone.logged)
    }

    @Test fun whatThePreviewHoldsAloneIsAskedAboutBeforeARelayIsCalled() {
        val mac = Phone("Mac", "dev-2")
        mac.start()
        mac.asksNothing()
        net.arriveAll()
        val code = mac.app.relays.setupCode()!!
        assertEquals(listOf("Sync connected"), mac.take())
        for (joins in listOf(false, true)) for (answer in listOf("no", "other", "yes")) {
            val phone = Phone(id = "dev-$joins-$answer")
            phone.app.store.logSets(set("dip"), 2.0)
            phone.app.store.deleteEntries(of("plank"))
            val mine = phone.mine()
            val calls = net.lines.size
            if (joins) {
                // What no relay is asked about is said at once.
                phone.app.settings.connect("exsync2:")
                phone.app.settings.connect("exsync2:%")
                assertEquals(2, phone.take().size)
                phone.asksNothing()
                phone.app.settings.connect(code)
            } else phone.start()
            assertEquals("v2 holds 2 sets that the classic app does not have.", phone.question().paragraphs[1])
            assertEquals("What you deleted in v2 alone comes back.", phone.question().note)
            assertEquals(calls, net.lines.size)
            assertNull(phone.app.settings.relays.card.value.work)
            phone.app.settings.questions.run { when (answer) { "yes" -> yes(); "other" -> other(); else -> no() } }
            if (answer == "no") {
                assertEquals(calls, net.lines.size)
                assertEquals(mine, phone.mine())
                assertIs<RelaySetup>(phone.app.settings.relays.card.value)
                continue
            }
            assertEquals(if (joins) RelayWork.JOINING else RelayWork.STARTING, phone.app.settings.relays.card.value.work)
            net.arriveAll()
            // Each phone has logged the same three sets with its classic app, a little later than the last one.
            val own = listOf("push-up", "plank", "pull-up") + if (answer == "yes") listOf("dip", "dip") else emptyList()
            assertEquals(own, phone.logged.takeLast(own.size), "$joins $answer")
            assertEquals(own, fetched(phone).logged.takeLast(own.size), "$joins $answer")
            assertEquals(answer == "yes", "dip" in phone.logged)
        }
    }

    @Test fun whoeverHasComeToTheOthersOneWayHasNothingForItselfAnyMore() {
        // By the gist, and then by the relays.
        val phone = Phone(syncs = true)
        phone.app.settings.join()
        gitHub.answerAll()
        phone.app.store.logSet(set("dip"))
        phone.app.store.deleteEntries(of("plank"))
        phone.app.settings.syncNow()
        gitHub.answerAll()
        phone.take()
        phone.start()
        phone.asksNothing()
        net.arriveAll()
        assertEquals(listOf("Sync connected"), phone.take())
        assertEquals(listOf("push-up", "pull-up", "dip"), phone.logged)
        assertEquals(listOf("push-up", "pull-up", "dip"), fetched(phone).logged)

        // By the relays, and then by the gist.
        val mac = Phone("Mac", "dev-2", syncs = true)
        mac.start()
        net.arriveAll()
        mac.app.store.logSet(set("dip"))
        mac.app.store.deleteEntries(of("plank"))
        mac.app.settings.relays.syncNow()
        net.arriveAll()
        mac.take()
        mac.app.settings.join()
        mac.asksNothing()
        gitHub.answerAll()
        assertEquals(listOf("Sync connected"), mac.take())
        assertEquals(listOf("push-up", "pull-up", "dip"), mac.logged)
        assertEquals(listOf("push-up", "pull-up", "dip"), Js.iterate(Js.prop(Json.parse(gitHub.gists.getValue("ours")!!), "log")!!).map { Js.str(Js.prop(it, "ex")) })
    }

    @Test fun whoeverLeavesAndBeginsAgainHasThatDayAgain() {
        val phone = Phone()
        phone.start()
        net.arriveAll()
        phone.app.settings.relays.disconnect()
        phone.app.settings.questions.yes()
        phone.app.store.deleteEntries(of("plank"))
        phone.app.store.logSet(set("dip"))
        phone.take()
        phone.start()
        phone.question()
        phone.app.settings.questions.yes()
        net.arriveAll()
        assertEquals(listOf("Sync connected · 1 set pulled"), phone.take())
        assertEquals(listOf("push-up", "plank", "pull-up", "dip"), phone.logged)
    }

    @Test fun whereADeletionCannotBeTakenBackNothingGoesOut() {
        for (key in listOf("deleted", "wlog", Preview.NOTE)) {
            val phone = Phone(id = "dev-$key")
            phone.app.store.deleteEntries(of("plank"))
            phone.app.store.clearWeightChanges()
            phone.rig.storage.full = { it == Preview.DATA_PREFIX + key }
            phone.start()
            net.arriveAll()
            assertEquals(listOf("Sync failed: this device could not store it"), phone.take(), key)
            assertFalse(phone.app.relays.connected, key)
            assertTrue(net.relays.values.all { it.held.isEmpty() }, key)
        }
    }

    @Test fun whereNoRelayAnswersNothingHasComeBackYet() {
        val phone = Phone()
        phone.app.store.deleteEntries(of("plank"))
        val mine = phone.mine()
        for (relay in net.relays.values) relay.closed = true
        phone.start()
        net.arriveAll()
        assertEquals(1, phone.take().size)
        assertFalse(phone.app.relays.connected)
        assertEquals(mine, phone.mine())
    }

    @Test fun aPageThatIsClosedBeforeItsFirstRoundHasHadNoneYet() {
        val phone = Phone()
        phone.app.store.deleteEntries(of("plank"))
        phone.start()
        assertTrue(phone.app.relays.connected)
        net.forget()

        phone.startAgain()
        assertTrue(phone.app.relays.connected)
        pass(phone.app.relays.dueAt.value!! - clock.nowMs())
        phone.app.tick()
        net.arriveAll()
        assertEquals(listOf("push-up", "plank", "pull-up"), phone.logged)
        assertEquals(listOf("push-up", "plank", "pull-up"), fetched(phone).logged)
    }

    @Test fun aSetThatCameBackAndThatAnotherDeviceHasDeletedIsNoneThatCameIn() {
        for (relays in 1..3) {
            phones.clear()
            for (relay in net.relays.values) relay.held.clear()
            val mac = Phone("Mac", "dev-2")
            for (address in RelaySync.PROPOSED.take(3 - relays)) mac.app.settings.relays.remove(address)
            mac.start()
            net.arriveAll()
            mac.app.store.deleteEntries(of("plank"))
            mac.app.settings.relays.syncNow()
            net.arriveAll()
            // The other phone's classic app has the same three sets, as after an import, and the preview beside it has deleted the one as well.
            val phone = Phone()
            phone.rig.classicHas("log", mac.rig.theirs("log"))
            for (key in Preview.MERGED) phone.rig.under.map.remove(Preview.DATA_PREFIX + key)
            phone.rig.under.map.remove(AppRig.NOTE_KEY)
            phone.startAgain()
            phone.app.store.deleteEntries(of("plank"))
            phone.take()
            phone.app.settings.connect(mac.app.relays.setupCode()!!)
            phone.asksNothing()
            net.arriveAll()
            assertEquals(listOf("Sync connected"), phone.take())
            assertEquals(relays, phone.app.relays.relays.size)
            assertEquals(listOf("push-up", "pull-up"), phone.logged)
            assertEquals(listOf("push-up", "pull-up"), fetched(phone).logged)
        }
    }

    @Test fun aSetThatIsDeletedWhileOtherRelaysAreStillAskedIsDeletedForAll() {
        val phone = Phone()
        net.afar += RelaySync.PROPOSED.drop(1)
        phone.start()
        net.arriveAll()
        // One relay has everything, and the day is over. The two others have not answered yet.
        phone.app.store.deleteEntries(of("plank"))
        net.arriveFromEverywhere()
        assertEquals(listOf("push-up", "pull-up"), phone.logged)
        pass(60_000)
        phone.app.tick()
        net.arriveFromEverywhere()
        net.afar.clear()
        assertEquals(listOf("push-up", "pull-up"), fetched(phone).logged)
    }

    @Test fun aConnectionThatNothingHasGoneThroughIsNone() {
        val phone = Phone(syncs = true)
        phone.app.store.logSet(set("dip"))
        phone.app.store.deleteEntries(of("plank"))
        phone.app.settings.connect(token)
        phone.app.settings.questions.yes()
        gitHub.answer()
        gitHub.lose()
        assertTrue(phone.app.sync.connected)
        assertEquals(listOf("Sync failed: no connection to GitHub"), phone.take())
        phone.start()
        phone.question()
        phone.app.settings.questions.yes()
        net.arriveAll()
        assertEquals(listOf("push-up", "plank", "pull-up", "dip"), phone.logged)
    }

    @Test fun afterTheCutoverThereIsNothingToAsk() {
        val phone = Phone()
        phone.app = phone.rig.live()
        phone.settings()
        phone.app.store.logSet(set("dip"))
        phone.app.store.deleteEntries(of("plank"))
        phone.start()
        phone.asksNothing()
        net.arriveAll()
        assertEquals(listOf("Sync connected"), phone.take())
        assertEquals(listOf("push-up", "pull-up", "dip"), fetched(phone).logged)
    }
}
