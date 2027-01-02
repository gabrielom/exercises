package exercises.core

import exercises.core.AppRig.Companion.set
import exercises.core.json.Js
import exercises.core.json.JsonArray
import exercises.core.json.JsonObject
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * Relays that take only so much at a time ([RelaySync.PAUSE_MS]). A real one
 * took six messages, asked for a pause, and turned away for a long time
 * whoever went on all the same.
 */
class RelayPaceTest : RelayRig() {
    private val minute = RelaySync.PAUSE_MS

    /** What has come to a relay since the last look: how many messages were left there or offered, and how many questions asked. */
    private fun offered(relay: String) = net[relay].words().let { words -> words.count { it == "EVENT" } to words.count { it == "REQ" } }

    /** How often a relay has asked for a pause or turned somebody away. */
    private fun complaints(relay: String) = net[relay].refusals.count { "rate-limit" in it }

    private fun Device.says(relay: String) = app.settings.relays.card.value.let { card -> (if (card is RelaySetup) card.relays else (card as RelayStatus).relays).first { it.address == relay } }.also { assertEquals(false, it.failed) }.says

    /** Time goes on, a tick at each moment that a device names, for so long. */
    private fun live(ms: Long) {
        val until = clock.nowMs() + ms
        while (true) {
            val next = devices.mapNotNull { it.relays.dueAt.value }.minOrNull() ?: break
            if (next > until) break
            passAll(maxOf(1, next - clock.nowMs()))
        }
        passAll(until - clock.nowMs())
    }

    @Test fun aRelayThatAsksForAPauseGetsOne() {
        net[b].patience = 4
        val mac = Device().trained(9).begun()
        assertEquals(RelayReport.State.PAUSED, mac.state(b))
        assertEquals(4, net[b].held.size)
        assertEquals(5 to 1, offered(b), "nothing more is sent to it after that")
        for (relay in listOf(a, c)) {
            assertEquals(RelayReport.State.THROUGH, mac.state(relay))
            assertEquals(10, net[relay].held.size)
            offered(relay)
        }
        // A moment later it goes on where it had stopped, by itself, and sends half of what was taken before.
        net[b].patience = Int.MAX_VALUE
        assertEquals(clock.nowMs() + minute, mac.relays.dueAt.value)
        passAll(minute - 1)
        assertEquals(0 to 0, offered(b))
        net[b].questions.clear()
        passAll(1)
        assertEquals(6, net[b].held.size)
        assertEquals(2, offered(b).first)
        assertTrue(net[b].questions.all { it["since"] != null }, "and it is asked only for what is new")
        assertEquals(RelayReport.State.PAUSED, mac.state(b))
        passAll(minute)
        assertEquals(8, net[b].held.size)
        passAll(minute)
        assertEquals(10, net[b].held.size)
        assertEquals(RelayReport.State.THROUGH, mac.state(b))
        for (relay in listOf(a, c)) assertEquals(0 to 0, offered(relay), "nobody else is asked for it")
        assertEquals(1, net[b].refusals.size)
        assertNull(mac.relays.dueAt.value, "and then it is quiet")
    }

    @Test fun twoYearsOfTrainingGoToARelayThatCountsByTheMinute() {
        net[b].aMinute = 6
        val mac = Device().trained(27).begun()
        assertEquals(listOf(28, 6, 28), all.map { net[it].held.size })
        live(8 * minute)
        assertEquals(28, net[b].held.size)
        assertEquals(RelayReport.State.THROUGH, mac.state(b))
        assertEquals(listOf("rate-limited: you are noting too much"), net[b].refusals, "it has complained once, and never again")
        // And so it goes on. The day after that as well.
        live(Calendar.DAY_MS)
        for (i in 1..20) {
            mac.log("set $i")
            live(6000)
        }
        assertEquals(1, net[b].refusals.size)
        live(3 * minute)
        assertEquals(mac.logged.toSet(), setsAt(b, mac))
        assertNull(mac.relays.dueAt.value)
    }

    @Test fun twoDevicesAtHomeAreOneAddressToIt() {
        net[b].aMinute = 6
        val mac = Device().trained(20).begun()
        val phone = Device("iPhone", "dev-2").joined(mac)
        // The Mac has used up what there was for both of them, so the phone's first message was one too many.
        assertEquals(2, complaints(b))
        live(10 * minute)
        for (device in devices) {
            device.log("push-up")
            live(6000)
        }
        live(10 * minute)
        for (device in devices) assertEquals(RelayReport.State.THROUGH, device.state(b))
        assertEquals(2, complaints(b), "and none was after that")
        assertEquals((mac.logged + phone.logged).toSet(), setsAt(b, mac))
    }

    @Test fun theNewestGoesThereFirst() {
        net[b].patience = 3
        val mac = Device().trained(9).begun()
        assertEquals(setOf("ex-8", "ex-9"), setsAt(b, mac))
        assertEquals(1, at(b, mac).count { it["devices"] != null }, "and who syncs")
        net[b].patience = Int.MAX_VALUE
        passAll(minute)
        assertEquals(setOf("ex-7", "ex-8", "ex-9"), setsAt(b, mac))
    }

    @Test fun theCardSaysWhatIsGoingOn() {
        net[b].patience = 4
        val mac = Device().trained(9)
        fun Device.look() { app.screens.show(Screens.HISTORY); app.history.openSettings() }
        mac.look()
        mac.begun()
        assertEquals("Takes a few at a time, 6 to go", mac.says(b))
        assertEquals("Has everything", mac.says(a))
        net[b].patience = Int.MAX_VALUE
        passAll(minute)
        assertEquals("Takes a few at a time, 4 to go", mac.says(b))
        net[b].against = { "banned: too many" }
        live(2 * minute)
        assertEquals("Wants a longer pause, 4 to go", mac.says(b))
        // Nobody has asked it yet since the app was started, and nobody will for a while.
        mac.startAgain()
        mac.look()
        assertEquals("Wants a longer pause", mac.says(b))
        assertEquals("Not asked yet", mac.says(a))
        // What is left of it is what counts. A start asks the others, and not this one.
        passAll(3_600_000 - minute - 600_000)
        mac.look()
        assertEquals("Wants a pause", mac.says(b))
    }

    @Test fun whoeverTapsAsksItAndLeavesNothing() {
        net[b].patience = 4
        val mac = Device().trained(9).begun()
        net[b].patience = Int.MAX_VALUE
        offered(b)
        assertEquals(0, mac.synced())
        assertEquals(0 to 2, offered(b), "it is read")
        assertEquals(RelayReport.State.PAUSED, mac.state(b))
        assertEquals(6, mac.relays.reports()[1].lacks)
        // What another device has left there comes all the same, and goes to the others.
        leave(b, mac, "log/2027-01", clock.nowMs() / 1000 + 1) { put("log", JsonArray(listOf(set("from afar").edit { put("t", clock.nowMs()) }))) }
        assertEquals(1, mac.synced())
        assertTrue("from afar" in mac.logged)
        assertEquals(0, offered(b).first)
        assertTrue("from afar" in setsAt(a, mac))
        // And it is not put off by that.
        assertEquals(clock.nowMs() + minute, mac.relays.dueAt.value)
    }

    @Test fun noTapMakesALongPauseShorter() {
        val mac = Device().trained(5).begun()
        net[b].held.clear()
        net[b].against = { "banned: too many rate-limit violations, try again later" }
        mac.synced()
        net[b].against = { null }
        val later = clock.nowMs() + 3_600_000
        live(600_000)
        offered(b)
        repeat(2) {
            mac.synced()
            assertEquals(0 to 1, offered(b))
        }
        assertEquals(later, mac.relays.dueAt.value)
        live(later - clock.nowMs())
        assertEquals(3, offered(b).first)
    }

    @Test fun aChangeGoesToTheOthersAtOnceAndThereAfterThePause() {
        net[b].patience = 4
        val mac = Device().trained(9).begun()
        net[b].patience = Int.MAX_VALUE
        for (relay in all) offered(relay)
        val later = clock.nowMs() + minute
        mac.log("push-up")
        passAll(6000)
        assertEquals(1, offered(a).first)
        assertTrue("push-up" in setsAt(a, mac))
        assertEquals(0 to 0, offered(b), "it is not even asked")
        assertEquals(RelayReport.State.PAUSED, mac.state(b))
        assertEquals(later, mac.relays.dueAt.value)
        passAll(later - clock.nowMs())
        assertTrue("push-up" in setsAt(b, mac))
    }

    @Test fun aPauseGoesOnAfterANewStart() {
        net[b].patience = 4
        val mac = Device().trained(9).begun()
        net[b].patience = Int.MAX_VALUE
        offered(b)
        val later = clock.nowMs() + minute
        pass(20_000)
        mac.startAgain()
        live(10_000)
        assertEquals(0 to 0, offered(b))
        assertEquals(RelayReport.State.THROUGH, mac.state(a), "the others were asked as after any start")
        assertEquals(later, mac.relays.dueAt.value)
        live(later - clock.nowMs())
        assertEquals(6, net[b].held.size, "and it remembers how many it gets")
        live(2 * minute)
        assertEquals(10, net[b].held.size)
    }

    @Test fun aRelayThatTurnsAwayIsLeftAloneForAnHourThenForTwoAndNeverForMoreThanADay() {
        val mac = Device().trained(5).begun()
        net[b].held.clear()
        net[b].against = { "banned: too many rate-limit violations, try again later" }
        mac.synced()
        offered(b)
        for (hours in listOf(1, 2, 4, 8, 16, 24, 24, 24)) {
            live(hours * 3_600_000L - 1)
            assertEquals(0 to 0, offered(b), "for $hours hours")
            live(1)
            assertEquals(1, offered(b).first, "one message after $hours hours, and no second one")
        }
        // Once it takes something again the next pause is a short one.
        net[b].against = { null }
        live(Calendar.DAY_MS + 10 * minute)
        assertEquals(RelayReport.State.THROUGH, mac.state(b))
        net[b].held.clear()
        net[b].patience = 0
        mac.synced()
        assertEquals(clock.nowMs() + minute, mac.relays.dueAt.value)
    }

    @Test fun whoAsksAgainInARowGetsTwiceThePause() {
        net[b].patience = 2
        val mac = Device().trained(5).begun()
        offered(b)
        for (times in listOf(1, 2, 4, 8)) {
            live(times * minute - 1)
            assertEquals(0 to 0, offered(b), "after $times")
            live(1)
            assertEquals(1, offered(b).first, "after $times")
        }
        net[b].patience = Int.MAX_VALUE
        live(16 * minute)
        // It did not take a single one of late, so it gets one at a time.
        assertEquals(1, offered(b).first)
        live(minute)
        assertEquals(1, offered(b).first)
        live(10 * minute)
        assertEquals(RelayReport.State.THROUGH, mac.state(b))
    }

    @Test fun aRelayMayWantAPauseFromQuestionsAsWell() {
        val mac = Device().trained(2).begun()
        net[b].instead = { said -> if (Js.str(said.items[0]) == "REQ") listOf("""["CLOSED","${Js.str(said.items[1])}","rate-limited: slow down"]""") else null }
        offered(b)
        assertEquals(0, mac.synced())
        assertEquals(RelayReport.State.PAUSED, mac.state(b))
        assertEquals(0, mac.relays.reports()[1].lacks, "nobody knows what it lacks")
        assertEquals(0 to 1, offered(b))
        live(minute - 1)
        assertEquals(0 to 0, offered(b))
        net[b].instead = null
        mac.trained(6)
        live(1)
        assertEquals(RelayReport.State.THROUGH, mac.state(b))
        assertEquals(6, offered(b).first, "nobody has said that it takes only a few messages")
    }

    @Test fun aRelayThatHandsOutOnlySoMuchAMinuteIsAskedAgainLater() {
        val mac = Device().trained(6).begun()
        live(minute)
        mac.synced()
        val once = net[b].lettersLately()
        live(minute)
        // Whoever taps "Sync now" reads all there is. The third time is one too many.
        net[b].lettersAMinute = 2 * once
        repeat(2) {
            mac.synced()
            assertEquals(RelayReport.State.THROUGH, mac.state(b))
        }
        mac.log("push-up")
        mac.synced()
        assertEquals("Wants a pause", mac.says(b), "that is no failure, whatever it puts in front of its words")
        assertEquals(RelayReport.State.THROUGH, mac.state(a))
        offered(b)
        live(minute)
        assertEquals(1, offered(b).first, "what was logged meanwhile, and nobody has said that it takes only a few messages")
        assertEquals(RelayReport.State.THROUGH, mac.state(b))
        assertEquals(mac.logged.toSet(), setsAt(b, mac))
        // The same words in front of what it says against a message.
        net[b].against = { "ERROR: rate-limited: slow down" }
        mac.log("squat")
        mac.synced()
        assertEquals("Takes a few at a time, 1 to go", mac.says(b))
    }

    @Test fun whereThereIsNoOtherRelayTheDevicesAreConnectedAllTheSame() {
        net[b].aMinute = 3
        val mac = Device().trained(9).begun(listOf(b))
        assertTrue(mac.relays.connected)
        assertEquals(RelayReport.State.PAUSED, mac.state(b))
        val phone = Device("iPhone", "dev-2")
        phone.relays.join(mac.relays.setupCode()!!) { phone.came += it }
        net.arriveAll()
        assertEquals(2, assertIs<SyncResult.Done>(phone.came.removeLast()).pulled, "what is there by now")
        // What is logged now is not at any relay yet, and nobody is told otherwise.
        mac.log("push-up")
        mac.relays.syncNow { mac.came += it }
        net.arriveAll()
        assertEquals("the relay wants a pause", assertIs<SyncResult.Failed>(mac.came.removeLast()).why)
        live(Calendar.DAY_MS)
        assertEquals(mac.logged.toSet(), setsAt(b, mac))
        phone.synced()
        assertEquals(mac.logged.toSet(), phone.logged.toSet())
    }

    @Test fun aRoundWithNobodyToAskIsOverAtOnce() {
        net[b].patience = 3
        val mac = Device().trained(5).begun(listOf(b))
        net[b].patience = Int.MAX_VALUE
        offered(b)
        val later = clock.nowMs() + minute
        mac.log("push-up")
        live(6000)
        assertEquals(0 to 0, offered(b))
        assertEquals(later, mac.relays.dueAt.value)
        live(later - clock.nowMs())
        assertEquals(1, offered(b).first)
        live(5 * minute)
        assertEquals(mac.logged.toSet(), setsAt(b, mac))
    }

    @Test fun whoCannotEvenAskIsNotConnected() {
        net[b].instead = { said -> if (Js.str(said.items[0]) == "REQ") listOf("""["CLOSED","${Js.str(said.items[1])}","rate-limited: slow down"]""") else null }
        val mac = Device().trained(5)
        mac.relays.start(listOf(b)) { mac.came += it }
        net.arriveAll()
        assertEquals("the relay wants a pause", assertIs<SyncResult.Failed>(mac.came.single()).why)
        assertEquals(false, mac.relays.connected)
        assertNull(mac.relays.dueAt.value)
    }

    @Test fun oneOfThoseThatAreProposedIsTakenSlowlyFromTheStart() {
        val damus = RelaySync.PROPOSED[0]
        net.relays[damus] = FakeRelay(damus, clock).also { it.aMinute = 6 }
        val mac = Device().trained(12).begun(listOf(damus, a))
        assertEquals(3, net[damus].held.size)
        val phone = Device("iPhone", "dev-2").joined(mac)
        live(10 * minute)
        for (device in devices) assertEquals(RelayReport.State.THROUGH, device.state(damus))
        assertEquals(mac.logged.toSet(), setsAt(damus, phone))
        assertEquals(0, complaints(damus), "it had no reason to")
    }

    @Test fun whatARelayOnceSaidCountsForAWeek() {
        net[b].patience = 4
        val mac = Device().trained(5).begun()
        net[b].patience = Int.MAX_VALUE
        live(2 * minute)
        assertEquals(RelayReport.State.THROUGH, mac.state(b))
        for ((days, atATime) in listOf(6 to 2, 2 to 6)) {
            live(days * Calendar.DAY_MS)
            net[b].held.clear()
            offered(b)
            mac.synced()
            assertEquals(atATime, offered(b).first, "after $days days more")
            live(minute * 3)
            offered(b)
        }
    }

    @Test fun aClockThatWasWrongHoldsNothingUp() {
        net[b].patience = 2
        val mac = Device().trained(5).begun()
        net[b].patience = Int.MAX_VALUE
        // The pause was noted two days ahead of time.
        for (ahead in listOf(2 * Calendar.DAY_MS, 400 * Calendar.DAY_MS)) {
            mac.app.store.set("relays", mac.stored.edit {
                put("pace", JsonObject.build { put(b, JsonObject.build { put("most", 2); put("times", 1); put("asked", clock.nowMs() + ahead); put("until", clock.nowMs() + ahead + minute) }) })
            })
            offered(b)
            mac.startAgain()
            live(5000)
            assertTrue(offered(b).second > 0, "it is asked")
            assertEquals(0.0, Js.num(Js.prop(Js.prop(mac.stored["pace"], b), "until")), "and the pause is forgotten")
        }
        assertEquals(RelayReport.State.THROUGH, mac.state(b))
    }

    @Test fun aClockThatIsSetBackStopsNoMessage() {
        net[b].patience = 4
        val mac = Device().trained(3).begun()
        net[b].held.clear()
        mac.synced()
        assertEquals(RelayReport.State.PAUSED, mac.state(b))
        net[b].patience = Int.MAX_VALUE
        live(2 * minute)
        assertEquals(RelayReport.State.THROUGH, mac.state(b))
        // Back to a moment after the complaint and before the last messages.
        mac.rig.clock.advance(-75_000)
        offered(b)
        mac.log("push-up")
        mac.synced()
        assertEquals(1, offered(b).first, "what was sent in a time to come was not sent lately")
    }

    @Test fun eachMessageMakesRoomForAnotherOneAMinuteLater() {
        net[b].patience = 4
        val mac = Device().trained(4).begun()
        net[b].patience = Int.MAX_VALUE
        live(3 * minute)
        offered(b)
        // Two sets go out some seconds apart, and then a third one and a fourth.
        val sent = ArrayList<Long>()
        for (i in 1..2) {
            mac.log("set $i")
            live(6000)
            assertEquals(1, offered(b).first)
            sent += clock.nowMs()
            live(20_000)
        }
        mac.log("set 3")
        live(6000)
        assertEquals(0, offered(b).first)
        assertEquals(sent[0] + minute, mac.relays.dueAt.value)
        live(mac.relays.dueAt.value!! - clock.nowMs())
        assertEquals(1, offered(b).first)
        mac.log("set 4")
        live(6000)
        assertEquals(sent[1] + minute, mac.relays.dueAt.value)
    }

    @Test fun howManyItGetsIsHalfOfWhatItTookTheLastTime() {
        net[b].patience = 9
        val mac = Device().trained(20).begun()
        net[b].patience = Int.MAX_VALUE
        offered(b)
        live(minute)
        assertEquals(4, offered(b).first)
        net[b].patience = 2
        live(minute)
        assertEquals(3, offered(b).first, "two, and one that is refused")
        net[b].patience = Int.MAX_VALUE
        for (i in 1..3) {
            live(minute)
            assertEquals(1, offered(b).first)
        }
        assertEquals(RelayReport.State.PAUSED, mac.state(b))
    }

    @Test fun aQuestionThatIsTooMuchSaysNothingOfMessages() {
        net[b].patience = 8
        val mac = Device().trained(20).begun()
        net[b].patience = Int.MAX_VALUE
        live(minute)
        net[b].instead = { said -> if (Js.str(said.items[0]) == "REQ") listOf("""["CLOSED","${Js.str(said.items[1])}","rate-limited: slow down"]""") else null }
        mac.synced()
        net[b].instead = null
        offered(b)
        live(minute)
        assertEquals(4, offered(b).first)
    }

    @Test fun aPauseThatEndsDuringARoundWaitsForItsEnd() {
        net[b].patience = 4
        val mac = Device().trained(9).begun()
        net[b].patience = Int.MAX_VALUE
        val later = clock.nowMs() + minute
        live(minute - 7000)
        net[a].silent = true
        mac.log("push-up")
        offered(b)
        while (clock.nowMs() <= later + 1000) {
            passAll(1000)
            assertTrue(mac.relays.dueAt.value!! > clock.nowMs(), "no tick is wanted for what is over")
        }
        assertEquals(0 to 0, offered(b))
        live(10_000)
        assertEquals(2, offered(b).first)
    }

    @Test fun ofARelayThatAnotherDeviceHasTakenOffNothingIsKept() {
        net[b].patience = 4
        val mac = Device().trained(9).begun()
        val phone = Device("iPhone", "dev-2").joined(mac)
        phone.relays.remove(b)
        phone.synced()
        mac.synced()
        assertEquals(listOf(a, c), mac.relays.relays)
        net[c].held.clear()
        net[c].patience = 4
        mac.synced()
        assertEquals(listOf(c), (mac.stored["pace"] as JsonObject).keys.toList())
    }

    @Test fun whoIsTakenOffTheListIsToldAfterItsPause() {
        net[b].patience = 4
        val mac = Device().trained(9).begun()
        net[b].patience = Int.MAX_VALUE
        offered(b)
        assertTrue(mac.relays.remove(b))
        live(6000)
        assertEquals(0 to 0, offered(b))
        assertEquals(listOf(b), mac.leaving)
        live(minute)
        assertEquals(1, offered(b).first, "which relays there are now, and nothing else")
        assertEquals(emptyList(), mac.leaving)
        assertNull(mac.relays.dueAt.value)
        assertNull((mac.stored["pace"] as JsonObject)[b], "nothing is kept of it")
    }

    @Test fun whatIsNewAfterAPauseGoesToTheOthersInTheSameRound() {
        net[b].patience = 4
        val mac = Device().trained(9).begun()
        net[b].patience = Int.MAX_VALUE
        leave(b, mac, "log/2027-01", clock.nowMs() / 1000 + 1) { put("log", JsonArray(listOf(set("from afar").edit { put("t", clock.nowMs()) }))) }
        for (relay in all) offered(relay)
        live(minute)
        assertTrue("from afar" in mac.logged)
        for (relay in listOf(a, c)) assertTrue("from afar" in setsAt(relay, mac), relay)
    }

    @Test fun aSetThatIsLoggedJustBeforeTheEndOfAPauseWaitsForItsOwnMoment() {
        net[b].patience = 4
        val mac = Device().trained(9).begun()
        net[b].patience = Int.MAX_VALUE
        live(minute - 1000)
        mac.log("push-up")
        val later = clock.nowMs() + 6000
        for (relay in all) offered(relay)
        live(1000)
        assertEquals(0 to 0, offered(a))
        assertEquals(2, offered(b).first)
        assertEquals(later, mac.relays.dueAt.value, "the round that the set is waiting for still comes")
        live(5000)
        assertEquals(1, offered(a).first)
        assertTrue("push-up" in setsAt(a, mac))
        assertNotNull(mac.relays.dueAt.value, "and there is more to go to the slow one")
    }
}
