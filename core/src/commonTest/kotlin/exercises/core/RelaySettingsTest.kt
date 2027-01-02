package exercises.core

import exercises.core.AppRig.Companion.exercises
import exercises.core.AppRig.Companion.set
import exercises.core.fakes.FakeClipboard
import exercises.core.fakes.FakeClock
import exercises.core.fakes.FakeGitHub
import exercises.core.json.Js
import exercises.core.json.JsonNumber
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNotNull
import kotlin.test.assertNotSame
import kotlin.test.assertNull
import kotlin.test.assertSame
import kotlin.test.assertTrue

/** What Settings show of sync through relays, and what the taps there do. What becomes of the data is in [RelaySyncTest]. */
class RelaySettingsTest {
    private val clock = FakeClock(1_800_000_000_000L)
    private val net = FakeRelays(clock, *RelaySync.PROPOSED.toTypedArray(), "wss://a.example")
    private val devices = ArrayList<Device>()
    private val here = "https://example.org/exercises/v2/"

    private inner class Device(name: String = "Mac", id: String = "dev-1", address: String = here) {
        val clipboard = FakeClipboard()
        val rig = AppRig(name, id).also {
            it.sockets = net
            it.secrets = ToySecrets(id)
            it.clipboard = clipboard
            it.host = object : Host by NoHost { override val address = address }
            it.clock.advance(clock.nowMs() - it.clock.nowMs())
        }
        var app = rig.start()
        private val said = ArrayList<String>()

        init {
            devices += this
            app.toast.heard = { said += it.text }
        }

        val on get() = app.settings.relays
        val setup get() = assertIs<RelaySetup>(on.card.value)
        val status get() = assertIs<RelayStatus>(on.card.value)
        fun take(): List<String> = said.toList().also { said.clear() }
        fun inSettings() = apply {
            app.screens.show(Screens.HISTORY)
            if (app.history.page.value !is SettingsPage) assertTrue(app.history.openSettings())
        }

        fun begun() = apply {
            inSettings()
            on.start()
            net.arriveAll()
            assertIs<RelayStatus>(on.card.value)
            take()
        }
    }

    private fun pass(ms: Long) {
        clock.advance(ms)
        for (d in devices) {
            d.rig.clock.advance(ms)
            d.app.tick()
        }
        net.arriveAll()
    }

    @Test fun oneDeviceBeginsAndAnotherJoins() {
        val mac = Device().inSettings()
        mac.app.store.logSet(set("push-up"))
        assertEquals(listOf("relay.damus.io", "nos.lol", "relay.primal.net"), mac.setup.relays.map { it.name })
        assertTrue(mac.setup.relays.all { it.says == null && !it.failed && it.canGo })
        mac.on.start()
        // What the preview holds alone is asked about first ([JoinRelaysTest]).
        assertEquals(0, net.lines.size)
        mac.app.settings.questions.yes()
        // The page stays as it is until it is sure that it goes through, and says how it goes.
        assertEquals(RelayWork.STARTING, mac.setup.work)
        assertEquals(listOf("Asking…", "Asking…", "Asking…"), mac.setup.relays.map { it.says })
        assertFalse(mac.on.add("a.example"), "nothing is changed on the way")
        mac.on.remove("wss://nos.lol")
        assertEquals(3, mac.setup.relays.size)
        assertFalse(mac.app.quiet(), "a new start would break it off")
        net.arriveAll()
        assertTrue(mac.app.quiet())
        assertEquals(listOf("Sync connected"), mac.take())
        assertNull(mac.status.work)
        assertEquals("just now", mac.status.synced)
        assertEquals(listOf("Mac v2"), mac.status.devices.map { it.name })
        assertEquals(listOf("Has everything", "Has everything", "Has everything"), mac.status.relays.map { it.says })
        assertNull(mac.status.invite, "the code is not there before it is asked for")

        // It shows what the other one needs, as a text, as a link and as a picture of the link.
        mac.on.toggleCode()
        val invite = mac.status.invite!!
        assertEquals(mac.app.relays.setupCode(), invite.code)
        assertEquals("$here#${invite.code}", invite.link)
        val picture = invite.picture!!
        val same = QrCode.of(invite.link!!)!!
        assertEquals(same.size, picture.size)
        assertTrue((0 until same.size).all { y -> (0 until same.size).all { x -> same.dark(x, y) == picture.dark(x, y) } })
        assertEquals(emptyList(), mac.take(), "nothing was copied")
        mac.on.copyCode()
        assertEquals(invite.code, mac.clipboard.holds)
        mac.on.copyLink()
        assertEquals(invite.link, mac.clipboard.holds)
        assertEquals(listOf("Setup code copied — paste it on the other device", "Link copied — open it on the other device"), mac.take())

        val phone = Device("iPhone", "dev-2").inSettings()
        phone.app.settings.connect(" ${mac.clipboard.holds}\n")
        assertEquals(RelayWork.JOINING, phone.on.card.value.work)
        net.arriveAll()
        assertEquals(listOf("Sync connected · 1 set pulled"), phone.take())
        assertEquals(listOf("push-up"), exercises(phone.app.store))
        assertEquals(listOf("iPhone v2" to true, "Mac v2" to false), phone.status.devices.map { it.name to it.self })

        // "Sync now".
        phone.app.store.logSet(set("plank"))
        phone.on.syncNow()
        assertEquals(RelayWork.SYNCING, phone.status.work)
        net.arriveAll()
        assertEquals(listOf("Synced ✓"), phone.take())
        mac.on.syncNow()
        net.arriveAll()
        assertEquals(listOf("Synced · 1 new set pulled"), mac.take())
        pass(5 * 60_000)
        assertEquals("just now", mac.status.synced)
        mac.app.history.redraw()
        assertEquals("5 min ago", mac.status.synced)
    }

    @Test fun aBuildWithNoWayToRelaysSaysNothingOfThem() {
        val gitHub = FakeGitHub()
        val rig = AppRig()
        rig.network = gitHub
        val app = rig.start()
        val said = ArrayList<String>()
        app.toast.heard = { said += it.text }
        app.screens.show(Screens.HISTORY)
        app.history.openSettings()
        assertSame(NoRelays, app.settings.relays.card.value)
        assertNull(NoRelays.work)
        app.settings.relays.start()
        assertFalse(app.settings.relays.add("a.example"))
        assertFalse(app.settings.relays.add("no address"))
        app.settings.relays.remove("wss://nos.lol")
        assertFalse(app.places.follow("exsync2:abc"))
        assertNull(rig.mine("relays"))
        assertEquals(emptyList(), said)
        // A code of theirs that is put into the only field there is: it is a secret, and no token to ask GitHub about.
        val code = Device().begun().app.relays.setupCode()!!
        for (text in listOf(code, " $code\n", "$here#$code")) {
            app.settings.connect(text)
            assertEquals(listOf("This version of the app does not sync through relays"), said, text)
            assertEquals(0, gitHub.waiting)
            assertEquals(emptyList(), gitHub.log)
            assertFalse(app.settings.relays.busy)
            said.clear()
        }
    }

    @Test fun nothingIsTakenWhereItsButtonIsNotOnTheScreen() {
        val mac = Device()
        val on = mac.on
        // Another screen shows.
        on.start()
        assertFalse(on.add("a.example"))
        on.remove("wss://nos.lol")
        assertFalse(mac.app.relays.connected)
        assertEquals(3, mac.setup.relays.size)
        // On the page of a device that does not sync there is nothing to sync, to show or to disconnect.
        mac.inSettings()
        on.syncNow()
        on.disconnect()
        on.toggleCode()
        on.copyCode()
        on.copyLink()
        on.copyBrought()
        assertNull(mac.app.settings.questions.state.value)
        assertNull(mac.clipboard.holds)
        // While one thing is under way no other begins.
        on.start()
        on.start()
        mac.app.settings.connect("exsync2:")
        net.arriveAll()
        assertEquals(listOf("Sync connected"), mac.take())
        // And on that of one that does there is nothing to begin.
        val stored = mac.rig.mine("relays")
        on.start()
        mac.app.settings.connect("exsync2:")
        assertEquals(listOf("This device syncs through relays already"), mac.take())
        assertEquals(stored, mac.rig.mine("relays"))
        on.syncNow()
        on.syncNow()
        net.arriveAll()
        assertEquals(listOf("Synced ✓"), mac.take())
        // Under a question nothing can be tapped.
        on.disconnect()
        on.toggleCode()
        on.syncNow()
        assertNull(mac.status.invite)
        assertNull(mac.status.work)
        assertTrue(mac.app.settings.questions.no())
        on.toggleCode()
        on.disconnect()
        on.copyCode()
        on.copyLink()
        assertNull(mac.clipboard.holds)
        assertTrue(mac.app.settings.questions.no())
        // And nothing at all once another screen shows.
        mac.app.screens.show(Screens.EXERCISES)
        on.syncNow()
        on.disconnect()
        on.toggleCode()
        on.copyCode()
        on.remove(RelaySync.PROPOSED[0])
        assertFalse(on.add("a.example"))
        assertNull(mac.app.settings.questions.state.value)
        assertNull(mac.clipboard.holds)
        assertNull(mac.status.work)
        assertEquals(stored, mac.rig.mine("relays")!!.replace(Regex("\"lastSync\":\\d+"), Regex("\"lastSync\":\\d+").find(stored!!)!!.value))
        assertEquals(emptyList(), mac.take())
    }

    @Test fun theCardFollowsWhatHappensByItself() {
        val mac = Device().begun()
        pass(5 * 60_000)
        mac.app.history.redraw()
        assertEquals("5 min ago", mac.status.synced)
        // A sync that nobody has asked for is not shown while it goes on, only what comes of it.
        mac.app.store.logSet(set("push-up"))
        clock.advance(6000)
        mac.rig.clock.advance(6000)
        mac.app.tick()
        assertNull(mac.status.work)
        assertEquals("5 min ago", mac.status.synced)
        // Who asks for one meanwhile sees that it is under way, and gets the answer of that one.
        mac.on.syncNow()
        assertEquals(RelayWork.SYNCING, mac.status.work)
        net.arriveAll()
        assertNull(mac.status.work)
        assertEquals("just now", mac.status.synced)
        assertEquals(listOf("Synced ✓"), mac.take())
        pass(5 * 60_000)
        mac.app.history.redraw()
        assertEquals("5 min ago", mac.status.synced)
        // Also where the last thing that happens is that a relay is given up.
        net[RelaySync.PROPOSED[1]].gone = true
        mac.app.store.logSet(set("dip"))
        pass(6000)
        assertEquals("5 min ago", mac.status.synced)
        pass(3000)
        assertEquals("just now", mac.status.synced)
        assertEquals(listOf("Has everything", "No connection", "Has everything"), mac.status.relays.map { it.says })
        assertEquals(emptyList(), mac.take())
        net[RelaySync.PROPOSED[1]].gone = false
        // The picture of the code is drawn once and not at every change of the card.
        mac.on.toggleCode()
        val invite = mac.status.invite!!
        mac.on.syncNow()
        net.arriveAll()
        assertSame(invite, mac.status.invite)
        assertTrue(mac.on.add("a.example"))
        assertNotSame(invite, mac.status.invite)
        assertEquals(mac.app.relays.setupCode(), mac.status.invite!!.code)
    }

    @Test fun whatGoesWrongIsSaidAndCanBeTriedAgain() {
        net.offline = true
        val mac = Device().inSettings()
        mac.on.start()
        net.arriveAll()
        assertEquals(listOf("Sync failed: no relay could be reached"), mac.take())
        assertNull(mac.setup.work)
        // The list was not to be touched on the way.
        mac.on.start()
        mac.on.remove("wss://nos.lol")
        assertFalse(mac.on.add("a.example"))
        net.arriveAll()
        assertEquals(RelaySync.PROPOSED, mac.setup.relays.map { it.address })
        assertEquals(listOf("Sync failed: no relay could be reached"), mac.take())
        mac.app.settings.connect("exsync2:damaged")
        assertEquals(listOf("Sync failed: that setup code is damaged — copy it again"), mac.take())
        net.offline = false
        mac.on.start()
        net.arriveAll()
        assertEquals(listOf("Sync connected"), mac.take())
        // A relay that does not go through says why, and the others are not touched by it.
        net["wss://nos.lol"].closed = true
        net["wss://relay.primal.net"].against = { "blocked: not today" }
        mac.app.store.logSet(set("dip"))
        mac.on.syncNow()
        net.arriveAll()
        assertEquals(listOf("Synced ✓"), mac.take())
        assertEquals(listOf("Has everything" to false, "No connection" to true, "Blocked: not today" to true), mac.status.relays.map { it.says to it.failed })
        net.offline = true
        mac.on.syncNow()
        net.arriveAll()
        assertEquals(listOf("Sync failed: no relay could be reached"), mac.take())
        assertNull(mac.status.work)
        // Without the clipboard the code is there to be selected.
        mac.clipboard.takes = false
        mac.on.toggleCode()
        mac.on.copyCode()
        assertEquals(listOf("Clipboard unavailable — select the code below and copy it"), mac.take())
        // After a start nothing is known of the relays yet.
        mac.app = mac.rig.start()
        mac.inSettings()
        assertEquals(listOf("Not asked yet", "Not asked yet", "Not asked yet"), mac.status.relays.map { it.says })
    }

    @Test fun disconnectingAsksFirstAndTheOthersKeepWhatTheyHave() {
        val mac = Device().begun()
        mac.on.toggleCode()
        mac.on.disconnect()
        val question = assertNotNull(mac.app.settings.questions.state.value)
        assertEquals("Disconnect", question.yes)
        assertTrue(mac.app.settings.questions.no())
        assertTrue(mac.app.relays.connected)
        mac.on.disconnect()
        mac.app.settings.questions.yes()
        assertEquals(listOf("Sync disconnected"), mac.take())
        assertFalse(mac.app.relays.connected)
        assertEquals(3, mac.setup.relays.size)
        // The code of the next one is not shown by itself, and nothing is known yet of how it stands with the relays.
        mac.on.start()
        assertEquals(listOf("Asking…", "Asking…", "Asking…"), mac.setup.relays.map { it.says })
        net.arriveAll()
        assertNull(mac.status.invite)
    }

    @Test fun afterItHasLeftADeviceBeginsWhereANewOneDoes() {
        val mac = Device().begun()
        val phone = Device("iPhone", "dev-2")
        val code = mac.app.relays.setupCode()!!
        assertTrue(phone.app.places.follow(code))
        assertTrue(phone.on.add("a.example"))
        assertEquals(4, phone.setup.relays.size)
        phone.app.settings.connect(phone.setup.brought!!)
        net.arriveAll()
        phone.on.disconnect()
        phone.app.settings.questions.yes()
        // Neither the code that a link had brought nor what was changed of the list comes back.
        assertNull(phone.setup.brought)
        assertEquals(RelaySync.PROPOSED, phone.setup.relays.map { it.address })
    }

    // ————— the list —————

    @Test fun theListCanBeChangedBeforeTheStartAndAfterIt() {
        val mac = Device().inSettings()
        assertTrue(mac.on.add(" A.example/ "))
        assertFalse(mac.on.add("wss://a.example"))
        assertFalse(mac.on.add("https://a.example"))
        assertEquals(listOf("a.example is on the list already", "That is no address of a relay"), mac.take())
        for (address in RelaySync.PROPOSED) mac.on.remove(address)
        assertEquals(listOf("a.example"), mac.setup.relays.map { it.name })
        assertFalse(mac.setup.relays.single().canGo)
        mac.on.remove("wss://a.example")
        assertEquals(1, mac.setup.relays.size, "the last one stays")
        mac.on.start()
        net.arriveAll()
        assertEquals(listOf("wss://a.example"), mac.app.relays.relays)
        for (address in RelaySync.PROPOSED) assertEquals(0, net[address].calls)

        assertTrue(mac.on.add("nos.lol"))
        assertEquals(listOf("Has everything", "Not asked yet"), mac.status.relays.map { it.says })
        assertTrue(mac.status.relays.all { it.canGo })
        pass(6000)
        assertEquals(listOf("Has everything", "Has everything"), mac.status.relays.map { it.says })
        mac.on.remove("wss://a.example")
        assertEquals(listOf("nos.lol"), mac.status.relays.map { it.name })
        for (n in 1..7) assertTrue(mac.on.add("more$n.example"))
        mac.take()
        assertFalse(mac.on.add("ninth.example"))
        assertEquals(listOf("8 relays are the most"), mac.take())
    }

    // ————— a link —————

    @Test fun aLinkPutsTheCodeIntoTheFieldAndJoinsNobody() {
        val mac = Device().begun()
        mac.app.store.logSet(set("push-up"))
        mac.on.syncNow()
        net.arriveAll()
        mac.on.toggleCode()
        val link = mac.status.invite!!.link!!.substringAfter('#')
        val calls = net[RelaySync.PROPOSED[0]].calls

        val phone = Device("iPhone", "dev-2")
        assertTrue(phone.app.places.follow("#$link"))
        assertIs<SettingsPage>(phone.app.history.page.value)
        assertEquals(link, phone.setup.brought)
        net.arriveAll()
        assertEquals(calls, net[RelaySync.PROPOSED[0]].calls, "nobody was asked before the tap")
        phone.on.copyBrought()
        assertEquals(link, phone.clipboard.holds)
        assertEquals(listOf("Setup code copied — paste it into the Home Screen app"), phone.take())
        // The same link once more: the field is to have its code again, whatever was typed in it since.
        assertEquals(1, phone.setup.links)
        assertTrue(phone.app.places.follow("#$link"))
        assertEquals(link, phone.setup.brought)
        assertEquals(2, phone.setup.links)
        phone.app.settings.connect(phone.setup.brought!!)
        net.arriveAll()
        assertEquals(listOf("push-up"), exercises(phone.app.store))
        assertEquals(listOf("Sync connected · 1 set pulled"), phone.take())
        // On a device that syncs already a link changes nothing.
        val stored = phone.rig.mine("relays")
        assertTrue(phone.app.places.follow(link))
        assertEquals(listOf("This device syncs through relays already"), phone.take())
        assertEquals(stored, phone.rig.mine("relays"))

        // It does not wait behind the user's back either.
        val other = Device("Phone", "dev-3")
        assertTrue(other.app.places.follow(link))
        assertTrue(other.app.history.closeSettings())
        other.inSettings()
        assertNull(other.setup.brought)
    }

    @Test fun neitherDoesTheCodeThatIsShown() {
        val mac = Device().begun()
        mac.on.toggleCode()
        assertNotNull(mac.status.invite)
        mac.app.history.closeSettings()
        mac.inSettings()
        assertNull(mac.status.invite)
        mac.on.toggleCode()
        mac.on.toggleCode()
        assertNull(mac.status.invite)
        // Where the app does not know where it is, the picture holds the code.
        val lost = Device("Phone", "dev-3", address = "").begun()
        lost.on.toggleCode()
        val invite = lost.status.invite!!
        assertNull(invite.link)
        assertEquals(QrCode.of(invite.code)!!.size, invite.picture!!.size)
        lost.on.copyLink()
        assertNull(lost.clipboard.holds)
    }

    // ————— the rest of Settings —————

    @Test fun clearingTheWeightChangesReachesTheOtherDevices() {
        val mac = Device().begun()
        mac.on.toggleCode()
        val phone = Device("iPhone", "dev-2").inSettings()
        phone.app.settings.connect(mac.status.invite!!.code)
        net.arriveAll()
        phone.app.store.logWeightChange("goblet-squat", JsonNumber(12), JsonNumber(14))
        phone.on.syncNow()
        net.arriveAll()
        pass(1000)
        // The Mac has not heard of it, and clears it all the same.
        mac.app.settings.resetWeights()
        assertEquals("The devices that sync through the relays clear theirs with it.", mac.app.settings.questions.state.value!!.note)
        mac.take()
        mac.app.settings.questions.yes()
        assertEquals(SyncWork.CLEARING, mac.app.settings.work.value)
        net.arriveAll()
        assertNull(mac.app.settings.work.value)
        assertEquals(listOf("Clearing…", "Cleared 1 recorded weight change"), mac.take())
        phone.on.syncNow()
        net.arriveAll()
        assertEquals(emptyList(), phone.app.store.liveWeightLog())

        net.offline = true
        mac.app.settings.resetWeights()
        mac.app.settings.questions.yes()
        net.arriveAll()
        assertEquals(listOf("Clearing…", "Cleared here, but the relays did not update: no relay could be reached"), mac.take())
    }

    @Test fun whereBothWaysAreThereBothAreTold() {
        val gitHub = FakeGitHub()
        val mac = Device()
        mac.rig.network = gitHub
        mac.app = mac.rig.start()
        val said = ArrayList<String>()
        mac.app.toast.heard = { said += it.text }
        mac.begun()
        mac.app.settings.connect("ghp_notARealToken")
        gitHub.answerAll()
        assertIs<SyncStatus>((mac.app.history.page.value as SettingsPage).sync)
        mac.app.store.logWeightChange("goblet-squat", JsonNumber(12), JsonNumber(14))
        said.clear()
        mac.app.settings.resetWeights()
        mac.app.settings.questions.yes()
        repeat(6) {
            gitHub.answerAll()
            net.arriveAll()
        }
        assertEquals(listOf("Clearing…", "Cleared 1 recorded weight change"), said)
        assertTrue("\"deleted\":true" in gitHub.gists.values.single()!!)
        for (address in RelaySync.PROPOSED) assertTrue(net[address].held.size == 2, "the devices, and the year with the deletion")
        // The first of the two that did not go through is named.
        said.clear()
        mac.app.settings.resetWeights()
        mac.app.settings.questions.yes()
        repeat(6) {
            while (gitHub.waiting > 0) gitHub.lose()
            net.arriveAll()
        }
        assertEquals(listOf("Clearing…", "Cleared here, but the gist did not update: no connection to GitHub"), said)
        // Also where neither did.
        said.clear()
        net.offline = true
        mac.app.settings.resetWeights()
        mac.app.settings.questions.yes()
        repeat(6) {
            while (gitHub.waiting > 0) gitHub.lose()
            net.arriveAll()
        }
        assertEquals(listOf("Clearing…", "Cleared here, but the gist did not update: no connection to GitHub"), said)
    }

    @Test fun whatIsPastedIntoTheWrongFieldGoesToNobody() {
        val gitHub = FakeGitHub()
        val mac = Device()
        mac.rig.network = gitHub
        mac.app = mac.rig.start()
        val said = ArrayList<String>()
        mac.app.toast.heard = { said += it.text }
        mac.inSettings()
        mac.app.store.logSet(set("push-up"))
        for (text in listOf("ghp_notARealToken", "exsync1:eyJnIjoiMSIsInQiOiJnaHBfbm90QVJlYWxUb2tlbiJ9", " exsync1:\n", "")) mac.on.join(text)
        assertEquals(
            listOf("Sync failed: that is no setup code", "Sync failed: that setup code is for GitHub, not for relays", "Sync failed: that setup code is for GitHub, not for relays", "Sync failed: that is no setup code"),
            said,
        )
        assertNull(mac.app.settings.questions.state.value, "nothing is asked about what goes nowhere")
        assertEquals(0, gitHub.waiting)
        assertEquals(0, net.lines.size)
        // And the other way round: a code for relays never goes to GitHub.
        said.clear()
        mac.app.settings.connect("exsync2:damaged")
        assertEquals(listOf("Sync failed: that setup code is damaged — copy it again"), said)
        assertEquals(0, gitHub.waiting)
    }

    @Test fun afterAllDataAreDeletedTheDeviceSyncsNoMore() {
        val mac = Device().begun()
        mac.on.toggleCode()
        mac.app.settings.reset()
        mac.app.settings.questions.yes()
        assertFalse(mac.app.relays.connected)
        assertIs<RelaySetup>(mac.on.card.value)
        assertNull(mac.rig.mine("relays"))
        // And no backup carries the secret.
        mac.begun()
        val secret = Js.str((exercises.core.json.Json.parse(mac.rig.mine("relays")!!) as exercises.core.json.JsonObject)["secret"])
        assertFalse(secret in mac.app.store.exportData())
    }
}
