package exercises.core

import exercises.core.AppRig.Companion.exercises
import exercises.core.AppRig.Companion.of
import exercises.core.AppRig.Companion.set
import exercises.core.fakes.FakeClock
import exercises.core.fakes.FakeGitHub
import exercises.core.json.Js
import exercises.core.json.Json
import exercises.core.json.JsonArray
import exercises.core.json.JsonNumber
import exercises.core.json.JsonObject
import exercises.core.json.JsonString
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * Sync through relays, with devices and relays that a test can have fail in
 * every way there is. The classic app has nothing of the kind, so what holds
 * this is here, and in the browser's tests with a relay that speaks over a
 * real line (`tests/v2/relays.spec.cjs`).
 */
class RelaySyncTest : RelayRig() {
    // ————— two devices —————

    @Test fun whatIsLoggedOnOneDeviceShowsOnTheOther() {
        val mac = Device().log("push-up").begun()
        assertEquals(all, mac.relays.relays)
        for (relay in all) assertEquals(setOf("push-up"), setsAt(relay, mac), relay)

        val phone = Device("iPhone", "dev-2").log("plank")
        phone.relays.join(mac.relays.setupCode()!!) { phone.came += it }
        net.arriveAll()
        assertEquals(1, assertIs<SyncResult.Done>(phone.came.single()).pulled)
        assertEquals(setOf("push-up", "plank"), phone.logged.toSet())
        assertEquals(listOf("iPhone v2", "Mac v2"), phone.app.sync.devices().map { Js.str(it["label"]) })

        // What the phone logs from now on goes out by itself, six seconds after it.
        phone.log("pull-up")
        passAll(5999)
        for (relay in all) assertEquals(setOf("push-up", "plank"), setsAt(relay, mac), relay)
        passAll(1)
        for (relay in all) assertEquals(setOf("push-up", "plank", "pull-up"), setsAt(relay, mac), relay)

        // And comes in on the Mac when it is looked at again.
        assertEquals(listOf("push-up"), mac.logged)
        passAll(61_000)
        mac.app.back()
        passAll(1200)
        assertEquals(setOf("push-up", "plank", "pull-up"), mac.logged.toSet())
        assertEquals(listOf("Mac v2", "iPhone v2"), mac.app.sync.devices().map { Js.str(it["label"]) })
    }

    @Test fun anyOneRelayCanBeGoneAndNothingIsOtherwise() {
        for (missing in all) for (how in listOf("gone", "closed", "silent")) {
            val net = net[missing]
            val mac = Device().log("push-up").begun()
            val phone = Device("iPhone", "dev-2").joined(mac)
            when (how) {
                "gone" -> net.gone = true
                "closed" -> net.closed = true
                else -> net.silent = true
            }
            phone.log("plank")
            passAll(6000)
            passAll(3000)
            passAll(10_000)
            assertNull(phone.relays.dueAt.value, "$missing $how: the round is over")
            assertEquals(RelayReport.State.FAILED, phone.state(missing), "$missing $how")
            assertEquals(if (how == "silent") "no answer" else "no connection", phone.why(missing), "$missing $how")
            for (other in all - missing) {
                assertEquals(RelayReport.State.THROUGH, phone.state(other), "$missing $how")
                assertEquals(setOf("push-up", "plank"), setsAt(other, mac), "$missing $how")
            }
            mac.relays.syncNow { mac.came += it }
            this.net.arriveAll()
            passAll(3000)
            passAll(10_000)
            assertEquals(1, assertIs<SyncResult.Done>(mac.came.removeLast()).pulled, "$missing $how")
            assertEquals(setOf("push-up", "plank"), mac.logged.toSet(), "$missing $how")

            // When it is back it gets what it has missed from whoever syncs next.
            net.gone = false
            net.closed = false
            net.silent = false
            assertEquals(0, mac.synced())
            assertEquals(setOf("push-up", "plank"), setsAt(missing, mac), "$missing $how")
            devices.clear()
        }
    }

    @Test fun whatOnlyOneRelayHasReachesTheOthersInTheSameRound() {
        val mac = Device().log("push-up").begun()
        val phone = Device("iPhone", "dev-2").joined(mac)
        // The phone reaches one relay and no other.
        net[b].closed = true
        net[c].closed = true
        phone.log("plank")
        passAll(6000)
        assertEquals(setOf("push-up"), setsAt(b, mac))
        net[b].closed = false
        net[c].closed = false
        for (relay in all) net[relay].words()
        assertEquals(1, mac.synced())
        for (relay in all) assertEquals(setOf("push-up", "plank"), setsAt(relay, mac), relay)
        assertEquals(0, net[a].words().count { it == "EVENT" }, "where it came from it is not sent")
    }

    @Test fun onlyWhatHasChangedIsSent() {
        val mac = Device()
        // A set in each of three months, and today.
        val day = Calendar.DAY_MS
        mac.app.store.set("log", JsonArray(listOf(100L, 65L, 33L).map { ago ->
            JsonObject.build { put("t", clock.nowMs() - ago * day); put("d", "x"); put("ex", "dip"); put("mode", "reps"); put("v", 5) }
        }))
        mac.log("push-up").begun()
        assertEquals(5, net[a].held.size, "four months and the list of devices")
        for (relay in all) net[relay].words()
        mac.log("plank")
        passAll(6000)
        for (relay in all) assertEquals(1, net[relay].words().count { it == "EVENT" }, "this month")
        assertEquals(5, net[a].held.size)
        // With nothing new there is a look and nothing else.
        assertEquals(0, mac.synced())
        for (relay in all) assertEquals(0, net[relay].words().count { it == "EVENT" }, relay)
        // Half an hour later the device says that it was here.
        pass(31 * 60_000)
        assertEquals(0, mac.synced())
        for (relay in all) assertEquals(1, net[relay].words().count { it == "EVENT" }, relay)
    }

    // ————— what a relay learns —————

    @Test fun aRelaySeesNothingButLengthsAndTimes() {
        val mac = Device("Gabriel's Mac").log("push-up")
        mac.app.store.setPref("push-up", JsonObject.build { put("reps", 31) })
        mac.app.store.logWeightChange("goblet-squat", JsonNumber(12), JsonNumber(14))
        mac.begun()
        Device("iPhone", "dev-2").log("plank").joined(mac)
        passAll(6000)
        val secret = Js.str((Json.parse(mac.rig.mine("relays")!!) as JsonObject)["secret"])
        for (relay in all) {
            assertTrue(net[relay].seen.isNotEmpty())
            for (text in net[relay].seen) {
                val said = Json.parse(text) as JsonArray
                for (word in listOf("push-up", "goblet-squat", "plank", "Gabriel", "Mac", "iPhone", "dev-1", "dev-2", "log/", "prefs", "wlog", "2027", secret, secret.take(12))) assertFalse(word in text, "$word in $text")
                if (!Js.strictEquals(said.items[0], "EVENT")) continue
                val e = said.items[1] as JsonObject
                assertEquals(listOf("id", "pubkey", "created_at", "kind", "tags", "content", "sig"), e.keys.toList())
                assertTrue(Regex("""\[\["d","[0-9a-f]{32}"]]""").matches(Json.stringify(e["tags"]!!)), "one name that says nothing: ${Json.stringify(e["tags"]!!)}")
                assertTrue(Regex("[A-Za-z0-9+/]+=*").matches(Js.str(e["content"])))
            }
        }
        // The same data of somebody else has another author and other names.
        val names = { relay: String -> net[relay].held.keys.toSet() }
        val before = names(a)
        Device("Mac", "dev-9").log("push-up").begun()
        val others = names(a) - before
        assertEquals(2, others.size)
        assertTrue(others.none { theirs -> before.any { ours -> ours.substringAfterLast(' ') == theirs.substringAfterLast(' ') || ours.split(' ')[1] == theirs.split(' ')[1] } })
    }

    // ————— what is merged —————

    @Test fun aSetThatIsDeletedStaysGoneWhateverAnOldCopySays() {
        val mac = Device().log("push-up").log("dip").begun()
        val phone = Device("iPhone", "dev-2").joined(mac)
        // One relay is away while the set is deleted, and comes back with the old copy.
        net[c].gone = true
        phone.app.store.deleteEntries(of("push-up"))
        passAll(6000)
        passAll(3000)
        assertEquals(setOf("dip"), setsAt(a, mac))
        net[c].gone = false
        assertEquals(setOf("push-up", "dip"), setsAt(c, mac))
        assertEquals(0, mac.synced())
        assertEquals(listOf("dip"), mac.logged)
        for (relay in all) assertEquals(setOf("dip"), setsAt(relay, mac), relay)
        assertEquals(listOf("dip"), phone.logged)
        assertEquals(0, phone.synced())
        assertEquals(listOf("dip"), phone.logged)
    }

    @Test fun ofAPreferenceAndOfAWeightTheNewerCounts() {
        val mac = Device().begun()
        val phone = Device("iPhone", "dev-2").joined(mac)
        val reps = { n: Int -> JsonObject.build { put("reps", n) } }
        mac.app.store.setPref("push-up", reps(10))
        mac.app.store.setPref("dip", reps(5))
        mac.app.store.logWeightChange("goblet-squat", JsonNumber(12), JsonNumber(14))
        pass(1000)
        phone.app.store.setPref("push-up", reps(12))
        phone.app.store.logWeightChange("goblet-squat", JsonNumber(12), JsonNumber(16))
        passAll(6000)
        assertEquals(0, mac.synced())
        assertEquals(0, phone.synced())
        for (d in listOf(mac, phone)) {
            assertEquals(12.0, AppRig.reps(d.app.store, "push-up"))
            assertEquals(5.0, AppRig.reps(d.app.store, "dip"))
            assertEquals(16.0, Js.num(Js.prop(d.app.store.weightLog().single(), "to")))
        }
    }

    @Test fun twoDevicesThatWriteInTheSameMomentLoseNothing() {
        val mac = Device().begun()
        val phone = Device("iPhone", "dev-2").joined(mac)
        for (round in 1..12) {
            mac.log("mac-$round")
            phone.log("phone-$round")
            pass(6000)
            // Both are under way, and what they say comes in by turns, each time with another one ahead.
            repeat(round) { if (net.waiting > 0) net.arrive() }
            net.arriveAll()
            pass(1)
            net.arriveAll()
        }
        mac.synced()
        phone.synced()
        mac.synced()
        val both = (1..12).flatMap { listOf("mac-$it", "phone-$it") }.toSet()
        assertEquals(both, mac.logged.toSet())
        assertEquals(both, phone.logged.toSet())
        for (relay in all) assertEquals(both, setsAt(relay, mac), relay)
    }

    // ————— relays with habits of their own —————

    @Test fun aRelayThatHandsOutAFewAtATimeIsAskedUntilThereIsNoMore() {
        val mac = Device()
        val day = Calendar.DAY_MS
        mac.app.store.set("log", JsonArray((1..40).map { i ->
            JsonObject.build { put("t", clock.nowMs() - (40L - i) * 31 * day); put("d", "x"); put("ex", "ex-$i"); put("mode", "reps"); put("v", 5) }
        }))
        mac.begun(listOf(a))
        for (few in listOf(1, 2, 3, 7)) {
            net[a].atMost = few
            val phone = Device("iPhone $few", "dev-2-$few")
            phone.relays.join(mac.relays.setupCode()!!) { phone.came += it }
            net.arriveAll()
            assertEquals(40, assertIs<SyncResult.Done>(phone.came.single()).pulled, "$few at a time")
        }
    }

    @Test fun aRelayThatWantsToKnowWhoAsksIsTold() {
        net[a].strangersOut = true
        net[b].asksWho = true
        val mac = Device().log("push-up").begun()
        for (relay in all) assertEquals(RelayReport.State.THROUGH, mac.state(relay), relay)
        assertEquals(1, net[a].words().count { it == "AUTH" })
        assertEquals(1, net[b].words().count { it == "AUTH" })
        assertEquals(0, net[c].words().count { it == "AUTH" }, "and nobody else")
        assertEquals(1, Device("iPhone", "dev-2").let { it.joined(mac); it.logged.size })
    }

    @Test fun aRelayThatDoesNotBelieveItIsLeftAloneIfItLetsNobodyElseIn() {
        for (r in listOf(a, b)) net[r].believesNobody = true
        net[a].strangersOut = true
        net[b].asksWho = true
        val mac = Device().log("push-up").begun()
        assertEquals(RelayReport.State.FAILED, mac.state(a))
        assertEquals("restricted: who are you", mac.why(a))
        assertEquals(RelayReport.State.THROUGH, mac.state(b), "it did not need to know")
        assertEquals(RelayReport.State.THROUGH, mac.state(c))
    }

    @Test fun aRelayThatAsksForAPauseGetsOne() {
        val mac = Device()
        val day = Calendar.DAY_MS
        mac.app.store.set("log", JsonArray((1..9).map { i ->
            JsonObject.build { put("t", clock.nowMs() - (9L - i) * 31 * day); put("d", "x"); put("ex", "ex-$i"); put("mode", "reps"); put("v", 5) }
        }))
        net[b].patience = 4
        mac.begun()
        assertEquals(RelayReport.State.FAILED, mac.state(b))
        assertEquals("rate-limited: slow down", mac.why(b))
        assertEquals(4, net[b].held.size)
        assertEquals(5, net[b].words().count { it == "EVENT" }, "nothing more is sent to it after that")
        assertEquals(10, net[a].held.size)
        // A minute later it goes on where it had stopped, by itself.
        for (relay in all) net[relay].words()
        net[b].patience = 4
        passAll(59_999)
        assertEquals(emptyList(), net[b].words())
        passAll(1)
        assertEquals(8, net[b].held.size)
        net[b].patience = 100
        passAll(60_000)
        assertEquals(10, net[b].held.size)
        assertEquals(RelayReport.State.THROUGH, mac.state(b))
        assertEquals(0, net[a].words().count { it == "EVENT" })
        assertNull(mac.relays.dueAt.value, "and then it is quiet")
    }

    @Test fun whatARelayDoesNotTakeIsSaidAndTheRestGoesThere() {
        val mac = Device()
        val day = Calendar.DAY_MS
        mac.app.store.set("log", JsonArray((1..6).map { i ->
            JsonObject.build { put("t", clock.nowMs() - (6L - i) * 31 * day); put("d", "x"); put("ex", "ex-$i"); put("mode", "reps"); put("v", 5) }
        }))
        var offered = 0
        net[a].against = { if (++offered == 2) "invalid: too long \uD83D\uDE00 for\nus" else null }
        net[b].against = { "blocked: only friends" }
        mac.begun()
        assertEquals(7, net[c].held.size)
        assertEquals(6, net[a].held.size, "all but one")
        assertEquals("invalid: too long  forus", mac.why(a), "in letters that the app can write")
        assertEquals(RelayReport.State.FAILED, mac.state(a))
        assertEquals("blocked: only friends", mac.why(b))
        assertEquals(3, net[b].words().count { it == "EVENT" }, "a relay that takes nothing is not offered everything")
    }

    // ————— time —————

    @Test fun aRelayThatIsGoneHoldsNobodyUpForLong() {
        net[c].gone = true
        val mac = Device().log("push-up")
        mac.relays.start(all) { mac.came += it }
        net.arriveAll()
        // Two are through, and the third has three seconds more.
        assertEquals(emptyList(), mac.came)
        assertEquals(clock.nowMs() + 3000, mac.relays.dueAt.value)
        passAll(2999)
        assertEquals(emptyList(), mac.came)
        passAll(1)
        assertIs<SyncResult.Done>(mac.came.single())
        assertNull(mac.relays.dueAt.value)
        assertTrue(net.lines.all { it.over }, "and every line is closed")
    }

    @Test fun whereNoRelayAnswersItIsGivenUpAfterEightSeconds() {
        for (r in all) net[r].gone = true
        val mac = Device().log("push-up")
        mac.relays.start(all) { mac.came += it }
        net.arriveAll()
        passAll(7999)
        assertEquals(emptyList(), mac.came)
        passAll(1)
        assertEquals("no relay could be reached", assertIs<SyncResult.Failed>(mac.came.single()).why)
        assertFalse(mac.relays.connected, "and the device is not left half connected")
        assertNull(mac.rig.mine("relays"))
        assertNull(mac.relays.dueAt.value)
    }

    @Test fun aRelayThatFallsSilentIsGivenUpAfterTenSecondsOfSilence() {
        val mac = Device().log("push-up").begun(listOf(a))
        net[a].silent = true
        mac.relays.syncNow { mac.came += it }
        net.arriveAll()
        passAll(9999)
        assertEquals(emptyList(), mac.came)
        passAll(1)
        assertEquals("no answer", assertIs<SyncResult.Failed>(mac.came.single()).why)
        assertTrue(mac.relays.connected, "it was connected before, and stays so")
        // What it said last, if it said anything, is a better reason.
        net[a].silent = false
        net[a].instead = { if (Js.strictEquals(it.items[0], "REQ")) listOf("""["NOTICE","too many questions"]""") else null }
        mac.relays.syncNow { mac.came += it }
        net.arriveAll()
        passAll(10_000)
        assertEquals("too many questions", assertIs<SyncResult.Failed>(mac.came.last()).why)
    }

    @Test fun aRelayThatNeverStopsTalkingIsStopped() {
        val mac = Device().log("push-up").begun(listOf(a, b))
        // It says something every nine seconds, and never what was asked.
        net[a].instead = { emptyList() }
        mac.relays.syncNow { mac.came += it }
        net.arriveAll()
        val line = net.lines.last { it.address == a }
        var minutes = 0
        while (mac.came.isEmpty()) {
            pass(9000)
            if (!line.over) line.says("""["NOTICE","still here"]""")
            net.arriveAll()
            assertTrue(++minutes < 30, "it ends")
        }
        assertEquals(20, minutes, "three minutes")
        assertIs<SyncResult.Done>(mac.came.removeLast())
        // And one that floods the device is hung up on.
        net[a].instead = { said -> if (Js.strictEquals(said.items[0], "REQ")) List(6000) { """["NOTICE","$it"]""" } else null }
        assertEquals(0, mac.synced())
        assertEquals("it sends too much", mac.why(a))
        assertEquals(RelayReport.State.THROUGH, mac.state(b))
    }

    @Test fun itSyncsAtTheMomentsAtWhichTheGistDoes() {
        val mac = Device().begun()
        assertNull(mac.relays.dueAt.value)
        // Six seconds after the last of some changes.
        mac.log("push-up")
        assertEquals(clock.nowMs() + 6000, mac.relays.dueAt.value)
        passAll(3000)
        mac.log("dip")
        passAll(5999)
        assertEquals(emptySet(), setsAt(a, mac))
        passAll(1)
        assertEquals(setOf("push-up", "dip"), setsAt(a, mac))
        // At once where the page goes out of view, if something waits.
        mac.log("plank")
        mac.app.away()
        net.arriveAll()
        assertEquals(setOf("push-up", "dip", "plank"), setsAt(a, mac))
        val calls = net[a].calls
        mac.app.away()
        net.arriveAll()
        assertEquals(calls, net[a].calls)
        // When it is in view again, but not within a minute.
        pass(60_000)
        mac.app.back()
        assertNull(mac.relays.dueAt.value)
        pass(1)
        mac.app.back()
        assertEquals(clock.nowMs() + 1200, mac.relays.dueAt.value)
        passAll(1200)
        assertEquals(calls + 1, net[a].calls)
        // And a second and a half after a start.
        mac.startAgain()
        assertEquals(clock.nowMs() + 1500, mac.relays.dueAt.value)
        passAll(1500)
        assertEquals(calls + 2, net[a].calls)
    }

    @Test fun aChangeInTheMiddleOfARoundIsSentInItOrInTheNext() {
        val mac = Device().begun()
        mac.log("push-up")
        pass(6000)
        repeat(4) { net.arrive() }
        mac.log("dip")
        net.arriveAll()
        assertEquals(clock.nowMs() + 6000, mac.relays.dueAt.value)
        passAll(6000)
        for (relay in all) assertEquals(setOf("push-up", "dip"), setsAt(relay, mac), relay)
        assertNull(mac.relays.dueAt.value)
        // One that comes due while a round is under way follows it.
        mac.relays.syncNow { mac.came += it }
        mac.log("plank")
        mac.app.away()
        assertEquals(emptyList(), mac.came)
        val calls = net[a].calls
        net.arriveAll()
        assertIs<SyncResult.Done>(mac.came.single())
        assertEquals(calls + 2, net[a].calls)
        for (relay in all) assertEquals(setOf("push-up", "dip", "plank"), setsAt(relay, mac), relay)
    }

    @Test fun whoeverAsksDuringARoundGetsTheAnswerOfThatOne() {
        val mac = Device().log("push-up").begun()
        val calls = net[a].calls
        val came = ArrayList<String>()
        mac.relays.syncNow { came += "first" }
        repeat(4) { net.arrive() }
        mac.relays.syncNow { came += "second" }
        net.arriveAll()
        assertEquals(listOf("first", "second"), came)
        assertEquals(calls + 1, net[a].calls)
    }

    @Test fun aSyncByHandTakesWithItWhatWaited() {
        val mac = Device().begun()
        mac.log("push-up")
        assertNotNull(mac.relays.dueAt.value)
        mac.synced()
        assertEquals(setOf("push-up"), setsAt(a, mac))
        assertNull(mac.relays.dueAt.value)
    }

    @Test fun aChangeDoesNotWaitForTheEndOfAPause() {
        val mac = Device().log("push-up").begun()
        net[b].held.clear()
        net[b].patience = 0
        mac.relays.syncNow { mac.came += it }
        repeat(4) { net.arrive() }
        mac.log("dip")
        net.arriveAll()
        assertEquals("rate-limited: slow down", mac.why(b))
        assertEquals(clock.nowMs() + 6000, mac.relays.dueAt.value)
    }

    @Test fun whatEachOfThemBringsIsCounted() {
        val mac = Device().log("push-up").begun()
        val phone = Device("iPhone", "dev-2").joined(mac)
        val pad = Device("iPad", "dev-3").joined(mac)
        // The phone reaches one relay and the iPad another.
        for ((device, relay) in listOf(phone to a, pad to b)) {
            for (r in all) net[r].closed = r != relay
            device.log("on ${device.name}").synced()
        }
        for (r in all) net[r].closed = false
        assertEquals(2, mac.synced())
        for (relay in all) assertEquals(setOf("push-up", "on iPhone", "on iPad"), setsAt(relay, mac), relay)
    }

    @Test fun whatARelayFarAwayBringsReachesThoseThatWereDoneAlready() {
        for (hangsUp in listOf(false, true)) {
            val mac = Device("Mac", "dev-1-$hangsUp").log("push-up").begun()
            leave(c, mac, MONTH, second + 1) { put("log", sets(clock.nowMs() + 1, "plank")) }
            net.afar += c
            for (relay in all) net[relay].words()
            mac.relays.syncNow { mac.came += it }
            net.arriveAll()
            assertEquals(emptyList(), mac.came)
            assertEquals(0, net[a].words().count { it == "EVENT" })
            if (hangsUp) {
                // It goes just as there is something for it again.
                net[a].instead = { said ->
                    if (Js.strictEquals(said.items[0], "EVENT")) net.lines.last { it.address == a }.hangUp("bye\u0000 now")
                    null
                }
            }
            net.arriveFromEverywhere()
            assertEquals(1, assertIs<SyncResult.Done>(mac.came.single()).pulled)
            assertEquals(setOf("push-up", "plank"), setsAt(b, mac))
            if (hangsUp) {
                assertEquals(RelayReport.State.FAILED, mac.state(a))
                assertEquals("bye now", mac.why(a))
            } else {
                assertEquals(RelayReport.State.THROUGH, mac.state(a))
                assertEquals(setOf("push-up", "plank"), setsAt(a, mac))
            }
            net.afar.clear()
        }
    }

    @Test fun whatIsKnownOfARelayStandsUntilTheNextRoundIsOver() {
        val mac = Device().log("push-up")
        mac.relays.start(all) { mac.came += it }
        for (relay in all) assertEquals(RelayReport.State.ASKED, mac.state(relay))
        net.arriveAll()
        net[b].closed = true
        mac.synced()
        val stands = { all.map { mac.state(it) } }
        val was = stands()
        assertEquals(listOf(RelayReport.State.THROUGH, RelayReport.State.FAILED, RelayReport.State.THROUGH), was)
        mac.relays.syncNow {}
        assertEquals(was, stands())
        repeat(4) { net.arrive() }
        assertEquals(was, stands())
    }

    // ————— two windows of the app on one device —————

    @Test fun whatIsUnderWayWhenAnotherWindowDisconnectsBringsNothingIn() {
        val mac = Device().log("push-up").begun()
        var moments = 0
        while (true) {
            val phone = Device("iPhone", "dev-2").log("plank").joined(mac)
            mac.log("dip-$moments").synced()
            phone.relays.syncNow { phone.came += it }
            val had = phone.logged.size
            var steps = 0
            while (steps < moments && net.waiting > 0 && phone.logged.size == had) {
                net.arrive()
                steps++
            }
            if (steps < moments || phone.logged.size != had) break
            moments++
            phone.rig.start().relays.disconnect()
            val seen = all.sumOf { relay -> net[relay].seen.count { "\"EVENT\"" in it } }
            net.arriveAll()
            assertEquals(SyncResult.Dropped, phone.came.single())
            assertEquals(had, phone.logged.size, "after $steps steps")
            assertEquals(seen, all.sumOf { relay -> net[relay].seen.count { "\"EVENT\"" in it } }, "nor does anything go out")
            assertTrue(net.lines.all { it.over })
            assertNull(phone.rig.mine("relays"))
            devices -= phone
        }
        assertTrue(moments > 8, "$moments moments")
    }

    @Test fun aNewConnectionThatAnotherWindowHasMadeIsNotTakenForTheOldOne() {
        val mac = Device().log("push-up").log("dip").begun(listOf(a, b))
        net[a].words()
        mac.log("pull-up")
        mac.relays.syncNow { mac.came += it }
        // The first relay has been read to the end, and is left what it lacks.
        while ("EVENT" !in net[a].asked) net.arrive()
        // In the other window the device begins anew, and one of the two relays does not answer there.
        val other = mac.rig.start()
        other.relays.disconnect()
        net[a].closed = true
        val there = ArrayList<SyncResult>()
        other.relays.start(listOf(a, b)) { there += it }
        val second = ArrayList<SyncResult>()
        mac.relays.syncNow { second += it }
        net.arriveAll()
        assertIs<SyncResult.Done>(there.single())
        assertEquals(SyncResult.Dropped, mac.came.single(), "the old connection's round has come to nothing")
        assertIs<SyncResult.Done>(second.single(), "and who asks for a sync now gets one of the new connection")
        assertEquals(listOf(b), mac.known, "nothing is known of the relay that nobody has reached with the new secret")
        // So it gets everything once it is there again.
        net[a].closed = false
        mac.log("plank")
        passAll(6000)
        assertEquals(setOf("push-up", "dip", "pull-up", "plank"), setsAt(a, mac))
    }

    @Test fun nothingGoesOutUnderASecretThatAnotherWindowHasReplaced() {
        // Whoever makes a new secret can have a reason to: somebody else may have had the old one.
        var moments = 0
        while (true) {
            val mac = Device("Mac", "dev-$moments").log("push-up").begun(listOf(a, b))
            val old = mac.author
            leave(b, mac, MONTH, second + 1) { put("log", sets(clock.nowMs() + 1, "dip")) }
            mac.log("plank")
            mac.relays.syncNow { mac.came += it }
            var steps = 0
            while (steps < moments && net.waiting > 0) {
                net.arrive()
                steps++
            }
            if (steps < moments || mac.came.isNotEmpty()) break
            moments++
            val other = mac.rig.start()
            other.relays.disconnect()
            other.relays.start(listOf(a, b)) {}
            net.sent.clear()
            net.arriveAll()
            assertEquals(SyncResult.Dropped, mac.came.single(), "after $steps steps")
            assertEquals(emptyList(), net.sent.filter { old in it }, "after $steps steps")
            devices.clear()
        }
        assertTrue(moments > 20, "$moments moments")
    }

    // ————— reading no more than there is to read —————

    @Test fun onlyWhatIsNewIsReadAndAllOfItOnceAWeekOrByHand() {
        val mac = Device().log("push-up").begun(listOf(a))
        fun question(): JsonObject = net[a].questions.also { assertTrue(it.isNotEmpty()) }.first().also { net[a].questions.clear() }
        assertNull(question()["since"], "all of it the first time")
        val newest = net[a].held.values.maxOf { Js.num(it["created_at"]) }
        mac.log("dip")
        passAll(6000)
        assertEquals(newest - 86_400, Js.num(question()["since"]), "a day more than what is known")
        mac.synced()
        assertNull(question()["since"], "all of it by hand")
        passAll(7 * Calendar.DAY_MS)
        assertEquals(emptyList(), net[a].questions)
        mac.log("plank")
        passAll(6000)
        assertNull(question()["since"], "all of it after a week")
        mac.log("plank")
        passAll(6000)
        assertNotNull(question()["since"])
    }

    @Test fun aRelayThatHasLostEverythingGetsItAgain() {
        val mac = Device().log("push-up").begun()
        net[b].held.clear()
        // The device does not know it, and sends what is new.
        passAll(40 * Calendar.DAY_MS)
        net[b].words()
        mac.log("dip")
        passAll(6000)
        assertEquals(setOf("push-up", "dip"), setsAt(b, mac), "more than a week later it looks at everything")
        net[b].held.clear()
        mac.synced()
        assertEquals(setOf("push-up", "dip"), setsAt(b, mac), "and by hand at once")
    }

    // ————— beginning and ending —————

    @Test fun aCodeThatIsNoneOrIsDamagedConnectsNothing() {
        val mac = Device().log("push-up").begun()
        val code = mac.relays.setupCode()!!
        val phone = Device("iPhone", "dev-2")
        for ((text, why) in listOf(
            "" to "that is no setup code",
            "ghp_notARealToken" to "that is no setup code",
            code.dropLast(1) to "that setup code is damaged — copy it again",
            code.replace("exsync2:", "exsync2:x") to "that setup code is damaged — copy it again",
        )) {
            phone.relays.join(text) { phone.came += it }
            assertEquals(why, assertIs<SyncResult.Failed>(phone.came.removeLast()).why)
            assertFalse(phone.relays.connected)
        }
        assertEquals(0, net.waiting, "and nobody was asked")
    }

    @Test fun aDeviceThatCannotJoinIsNotLeftHalfConnected() {
        val mac = Device().log("push-up").begun()
        val phone = Device("iPhone", "dev-2").log("plank")
        net.offline = true
        phone.relays.join(mac.relays.setupCode()!!) { phone.came += it }
        net.arriveAll()
        assertEquals("no relay could be reached", assertIs<SyncResult.Failed>(phone.came.single()).why)
        assertFalse(phone.relays.connected)
        assertNull(phone.rig.mine("relays"))
        assertEquals(listOf("plank"), phone.logged)
        // Nor one whose browser cannot do what it takes, and this is said in place of what the relays did.
        net.offline = false
        for (unable in listOf<(ToySecrets) -> Unit>({ it.cannotSign = true }, { it.cannotSeal = true })) {
            val other = Device("Phone", "dev-3")
            unable(other.secrets)
            other.relays.join(mac.relays.setupCode()!!) { other.came += it }
            net.arriveAll()
            assertEquals("this browser cannot encrypt or sign", assertIs<SyncResult.Failed>(other.came.single()).why)
            assertFalse(other.relays.connected)
        }
    }

    @Test fun aBuildThatWasHandedNoWayToRelaysAsksNobody() {
        for (lacks in listOf<(AppRig) -> Unit>({ it.sockets = NoSockets }, { it.secrets = NoSecrets })) {
            val mac = Device().log("push-up").begun()
            lacks(mac.rig)
            mac.startAgain()
            assertFalse(mac.relays.possible)
            assertNull(mac.relays.dueAt.value)
            mac.log("dip")
            assertNull(mac.relays.dueAt.value)
            assertEquals(listOf("push-up", "dip"), mac.logged)
            devices.clear()
        }
    }

    @Test fun aBrowserThatCannotMakeUpASecretBeginsNothing() {
        val mac = Device().log("push-up")
        mac.secrets.cannotGuess = true
        mac.relays.start(all) { mac.came += it }
        assertEquals("this browser cannot encrypt or sign", assertIs<SyncResult.Failed>(mac.came.single()).why)
        assertFalse(mac.relays.connected)
        assertEquals(0, net.waiting)
    }

    @Test fun whatIsStoredOfAConnectionIsLookedAt() {
        val mac = Device().log("push-up").begun(listOf(a))
        val secret = Js.str(mac.stored["secret"])
        fun stored(text: String) = mac.app.store.putText("relays", text)
        for (none in listOf(""""text"""", "[]", "{}", """{"relays":["$a"],"relaysAt":1}""", """{"secret":7,"relays":["$a"]}""", """{"secret":"AAAA","relays":["$a"]}""", """{"secret":"${secret}A","relays":["$a"]}""", """{"secret":"not base 64!","relays":["$a"]}""")) {
            stored(none)
            assertFalse(mac.relays.connected, none)
            assertNull(mac.relays.setupCode(), none)
            assertEquals(emptyList(), mac.relays.relays, none)
            mac.log("dip")
            assertNull(mac.relays.dueAt.value, none)
        }
        stored("""{"secret":"$secret","relays":["$a","$a",7,null,"https://b.example","b.example"${(1..9).joinToString("") { ""","wss://more$it.example"""" }}]}""")
        assertTrue(mac.relays.connected)
        assertEquals(listOf(a, b) + (1..6).map { "wss://more$it.example" }, mac.relays.relays, "each once, what is an address, and eight at the most")
    }

    @Test fun aCodeThatNamesOneRelayLeadsToAllOfThem() {
        val mac = Device().log("push-up").begun()
        val phone = Device("iPhone", "dev-2").log("plank")
        phone.relays.join(RelayCode.write(mac.keys.secret, listOf(b))) { phone.came += it }
        assertEquals(listOf(b), phone.relays.relays)
        net.arriveAll()
        assertEquals(1, assertIs<SyncResult.Done>(phone.came.single()).pulled)
        assertEquals(all, phone.relays.relays)
        for (relay in all) assertEquals(setOf("push-up", "plank"), setsAt(relay, mac), relay)
    }

    @Test fun whatWaitedForItsMomentWaitsNoMoreOnceTheDeviceIsDisconnected() {
        val mac = Device().begun()
        mac.log("push-up")
        assertNotNull(mac.relays.dueAt.value)
        mac.relays.disconnect()
        assertNull(mac.relays.dueAt.value)
        // Nor does it wait for the next connection.
        mac.relays.start(all) { mac.came += it }
        net.arriveAll()
        assertNull(mac.relays.dueAt.value)
    }

    @Test fun whatIsUnderWayWhenTheDeviceIsDisconnectedComesToNothing() {
        // Whatever moment it is: at each of them it is left, and nothing goes out or comes in after it.
        val mac = Device().log("push-up").begun()
        var moments = 0
        while (true) {
            val phone = Device("iPhone", "dev-2").log("plank").joined(mac)
            mac.log("dip").synced()
            phone.log("pull-up")
            phone.relays.syncNow { phone.came += it }
            var steps = 0
            while (steps < moments && net.waiting > 0) {
                net.arrive()
                steps++
            }
            if (steps < moments || phone.came.isNotEmpty()) break
            moments++
            val had = phone.logged
            val seen = all.sumOf { net[it].seen.size }
            phone.relays.disconnect()
            assertEquals(SyncResult.Dropped, phone.came.single())
            assertTrue(net.lines.all { it.over }, "every line is closed")
            net.arriveAll()
            assertEquals(had, phone.logged)
            assertEquals(seen, all.sumOf { net[it].seen.size }, "nothing was sent any more")
            assertNull(phone.rig.mine("relays"))
            assertNull(phone.rig.mine("devices"))
            assertNull(phone.relays.dueAt.value)
            phone.log("chin-up")
            assertNull(phone.relays.dueAt.value)
            devices -= phone
        }
        assertTrue(moments > 20, "$moments moments")
    }

    @Test fun whatIsUnderWayWhenAllDataAreDeletedBringsNothingBack() {
        val mac = Device().log("push-up").begun()
        val phone = Device("iPhone", "dev-2").joined(mac)
        mac.log("dip").synced()
        phone.relays.syncNow { phone.came += it }
        repeat(5) { net.arrive() }
        phone.app.store.resetAll()
        net.arriveAll()
        assertEquals(SyncResult.Dropped, phone.came.single())
        assertEquals(emptyList(), phone.logged)
        assertNull(phone.rig.mine("relays"))
        for (relay in all) assertEquals(setOf("push-up", "dip"), setsAt(relay, mac), relay)
    }

    @Test fun aSecretThatWasReplacedMeanwhileEndsTheRoundOfTheOldOne() {
        val mac = Device().log("push-up").begun()
        val phone = Device("iPhone", "dev-2").log("plank").joined(mac)
        phone.relays.syncNow { phone.came += it }
        repeat(4) { net.arrive() }
        phone.relays.disconnect()
        phone.relays.start(listOf(b)) { phone.came += it }
        net.arriveAll()
        assertEquals(SyncResult.Dropped, phone.came[0])
        assertIs<SyncResult.Done>(phone.came[1])
        assertEquals(setOf("push-up", "plank"), setsAt(b, mac), "the others keep what the relays hold")
    }

    // ————— a device that is full —————

    @Test fun whatCannotBeStoredHereIsNotOverwrittenThere() {
        val mac = Device().log("push-up").begun()
        val phone = Device("iPhone", "dev-2").joined(mac)
        mac.log("dip").synced()
        phone.log("plank")
        phone.rig.storage.full = { it == "exv2.data.log" }
        phone.relays.syncNow { phone.came += it }
        net.arriveAll()
        assertEquals("this device could not store it", assertIs<SyncResult.Failed>(phone.came.removeLast()).why)
        for (relay in all) assertEquals(setOf("push-up", "dip"), setsAt(relay, mac), relay)
        phone.rig.storage.full = { false }
        assertEquals(1, phone.synced())
        for (relay in all) assertEquals(setOf("push-up", "dip", "plank"), setsAt(relay, mac), relay)
        // And a device that cannot keep the connection does not begin.
        val other = Device("Phone", "dev-3")
        other.rig.storage.full = { it == "exv2.data.relays" }
        other.relays.start(all) { other.came += it }
        assertEquals("this device could not store it", assertIs<SyncResult.Failed>(other.came.single()).why)
        assertFalse(other.relays.connected)
        assertEquals(0, net.waiting)
    }

    @Test fun nothingOfTheDataIsOverwrittenThereWhereItCannotBeStoredHere() {
        val reps = { n: Int -> JsonObject.build { put("reps", n) } }
        // Something of each kind that the Mac has and the phone does not, and the phone has something of its own in the same part.
        val changes = listOf<Pair<String, (Device) -> Unit>>(
            "log" to { it.log("only on ${it.name}") },
            "prefs" to { it.app.store.setPref("only on ${it.name}", reps(9)) },
            "deleted" to { d -> d.app.store.deleteEntries(of("both-" + d.name)) },
            "wlog" to { it.app.store.logWeightChange("only on ${it.name}", JsonNumber(12), JsonNumber(14)) },
            // Half an hour later each says anew that it was here, by itself.
            "devices" to {},
        )
        for ((key, change) in changes) {
            val mac = Device("Mac", "dev-1-$key").log("both-Mac").log("both-iPhone").begun()
            val phone = Device("iPhone", "dev-2-$key").joined(mac)
            pass(31 * 60_000)
            change(mac)
            assertEquals(0, mac.synced(), key)
            val there = all.associateWith { at(it, mac).map(Json::stringify) }
            change(phone)
            phone.rig.storage.full = { it == "exv2.data.$key" }
            phone.relays.syncNow { phone.came += it }
            net.arriveAll()
            assertEquals("this device could not store it", assertIs<SyncResult.Failed>(phone.came.removeLast()).why, key)
            for (relay in all) assertEquals(there[relay], at(relay, mac).map(Json::stringify), "$key $relay")
            phone.rig.storage.full = { false }
            assertEquals(if (key == "log") 1 else 0, phone.synced(), key)
            mac.synced()
            for (k in listOf("log", "prefs", "deleted", "wlog")) assertEquals(Json.stringify(mac.app.store.get(k) ?: JsonArray.EMPTY).length, Json.stringify(phone.app.store.get(k) ?: JsonArray.EMPTY).length, "$key: $k")
            devices.clear()
        }
    }

    @Test fun whatIsStoredHereAndCannotBeReadIsSaid() {
        for ((log, why) in listOf(""""text"""" to "no list", "[null]" to "a hole in it")) {
            val mac = Device().log("push-up").begun()
            mac.log("dip").synced()
            mac.app.store.putText("log", log)
            // One relay has nothing for it, so that one is through. The sync has failed all the same.
            net[a].held.clear()
            mac.relays.syncNow { mac.came += it }
            net.arriveAll()
            assertEquals("the data could not be read", assertIs<SyncResult.Failed>(mac.came.single()).why, why)
            assertEquals(log, mac.rig.mine("log"), why)
            assertEquals(RelayReport.State.THROUGH, mac.state(a))
            assertEquals("the data could not be read", mac.why(b))
            for (relay in listOf(b, c)) assertEquals(setOf("push-up", "dip"), setsAt(relay, mac), why)
            devices.clear()
        }
    }

    // ————— the list of relays —————

    @Test fun aRelayThatIsPutOnTheListIsFilledAndTheOthersComeToo() {
        val d = "wss://d.example"
        net.relays[d] = FakeRelay(d, clock)
        val mac = Device().log("push-up").begun(listOf(a, b))
        val phone = Device("iPhone", "dev-2").joined(mac)
        assertFalse(mac.relays.remove(d), "it is not on it")
        assertNull(mac.relays.dueAt.value)
        assertTrue(mac.relays.add(d))
        assertFalse(mac.relays.add(d), "once")
        assertEquals(listOf(a, b, d), mac.relays.relays)
        passAll(6000)
        assertEquals(setOf("push-up"), setsAt(d, mac))
        assertEquals(0, phone.synced())
        assertEquals(listOf(a, b, d), phone.relays.relays)
        assertEquals(RelayReport.State.THROUGH, phone.state(d), "in the same round")
        for (n in 1..5) assertTrue(mac.relays.add("wss://more$n.example"))
        assertFalse(mac.relays.add("wss://onetoomany.example"), "eight and no more")
    }

    @Test fun aDeviceFindsTheOthersAlsoWhenEveryRelayItKnowsIsOffTheList() {
        val mac = Device().log("push-up").begun(listOf(a))
        val phone = Device("iPhone", "dev-2").joined(mac)
        assertTrue(mac.relays.add(b))
        passAll(6000)
        assertTrue(mac.relays.remove(a))
        assertFalse(mac.relays.remove(b), "one stays")
        passAll(6000)
        mac.log("dip")
        passAll(6000)
        assertEquals(setOf("push-up"), setsAt(a, mac), "nothing new goes to a relay that is off the list")
        assertEquals(listOf(a), phone.relays.relays)
        assertEquals(1, phone.synced())
        assertEquals(listOf(b), phone.relays.relays)
        // The one that was told is asked no more.
        val calls = net[a].calls
        mac.synced()
        phone.synced()
        assertEquals(calls, net[a].calls)
        assertEquals(listOf(b), (Json.parse(mac.rig.mine("relays")!!) as JsonObject).let { (it["known"] as JsonObject).keys.toList() })
    }

    @Test fun aRelayThatCannotBeToldIsForgottenAfterAMonth() {
        val mac = Device().log("push-up").begun(listOf(a, b))
        net[a].gone = true
        assertTrue(mac.relays.remove(a))
        fun leaving() = ((Json.parse(mac.rig.mine("relays")!!) as JsonObject)["leaving"] as? JsonObject)?.keys.orEmpty().toList()
        passAll(6000)
        passAll(3000)
        assertEquals(listOf(a), leaving())
        assertEquals(listOf(b), mac.relays.reports().map { it.address }, "it is not shown any more")
        passAll(29 * Calendar.DAY_MS)
        val lines = net.lines.size
        mac.relays.syncNow {}
        assertEquals(lines + 2, net.lines.size)
        net.arriveAll()
        passAll(3000)
        passAll(Calendar.DAY_MS)
        mac.relays.syncNow {}
        assertEquals(lines + 3, net.lines.size, "only the one that is on the list")
        net.arriveAll()
        // One that is put back on the list is a relay like any other again.
        net[a].gone = false
        assertTrue(mac.relays.add(a))
        passAll(6000)
        assertEquals(setOf("push-up"), setsAt(a, mac))
        assertEquals(emptyList(), leaving())
    }

    @Test fun severalRelaysThatAreTakenOffAreEachToldWhenTheyCanBe() {
        val mac = Device().log("push-up").begun()
        net[a].gone = true
        assertTrue(mac.relays.remove(a))
        assertTrue(mac.relays.remove(b))
        assertEquals(listOf(a, b), mac.leaving)
        // What is logged from now on is none of theirs.
        mac.log("dip")
        for (relay in all) net[relay].words()
        passAll(6000)
        passAll(3000)
        assertEquals(1, net[b].words().count { it == "EVENT" }, "the list of devices and relays")
        assertEquals(setOf("push-up"), setsAt(b, mac))
        assertEquals(setOf("push-up", "dip"), setsAt(c, mac))
        assertEquals(listOf(a), mac.leaving)
        net[a].gone = false
        mac.synced()
        assertEquals(emptyList(), mac.leaving)
        for (relay in all) assertEquals(listOf(c), at(relay, mac).mapNotNull { it["relays"] as? JsonObject }.single().let { (it["list"] as JsonArray).items.map(Js::str) }, relay)
        assertEquals(listOf(c), mac.known)
        // One that is put back at once is a relay like any other, and is not told that it is off the list.
        assertTrue(mac.relays.add(a))
        assertTrue(mac.relays.remove(a))
        assertEquals(listOf(a), mac.leaving)
        assertTrue(mac.relays.add(a))
        assertEquals(emptyList(), mac.leaving)
        passAll(6000)
        assertEquals(setOf("push-up", "dip"), setsAt(a, mac))
    }

    @Test fun whereOnlyARelayThatIsOffTheListAnswersTheSyncHasFailed() {
        val mac = Device().log("push-up").begun(listOf(a, b))
        val last = mac.stored["lastSync"]
        pass(1000)
        net[b].closed = true
        assertTrue(mac.relays.remove(a))
        mac.relays.syncNow { mac.came += it }
        net.arriveAll()
        assertEquals("no relay could be reached", assertIs<SyncResult.Failed>(mac.came.single()).why)
        assertEquals(Json.stringify(last!!), Json.stringify(mac.stored["lastSync"]!!), "when it last went through")
    }

    @Test fun ofARelayThatGoesOffTheListDuringARoundNothingIsKept() {
        val mac = Device().log("push-up").begun()
        assertEquals(all, mac.known)
        mac.relays.syncNow { mac.came += it }
        repeat(5) { net.arrive() }
        // Of the three it is the last to hear that the round is over.
        assertTrue(mac.relays.remove(c))
        net.arriveAll()
        assertEquals(listOf(a, b), mac.known)
        assertEquals(listOf(a, b), mac.relays.reports().map { it.address })
    }

    @Test fun ofTwoListsTheOneThatWasChangedLastCounts() {
        val mac = Device().log("push-up").begun()
        val at = Js.num(mac.stored["relaysAt"])
        // Each comes with the news of a device, or nobody would look at it.
        fun said(n: Int, t: Double, vararg list: String) = leave(a, mac, RelayParts.DEVICES, second + n) {
            put("devices", JsonObject.build { put("dev-9", JsonObject.build { put("id", "dev-9"); put("name", "Phone"); put("seen", clock.nowMs() + n) }) })
            put("relays", JsonObject.build { put("t", JsonNumber(t)); put("list", JsonArray(list.map(::JsonString))) })
        }
        for ((n, one) in listOf(at to listOf(b), at - 1 to listOf(b), at + 5 to emptyList(), at + 6 to listOf("no address", "https://a.example")).withIndex()) {
            said(n + 1, one.first, *one.second.toTypedArray())
            mac.synced()
            assertEquals(clock.nowMs() + n + 1.0, Js.num(Js.prop((mac.app.store.get("devices") as JsonObject)["dev-9"], "seen")), "it was read")
            assertEquals(all, mac.relays.relays, "$n")
        }
        said(9, at + 7, b, c)
        mac.synced()
        assertEquals(listOf(b, c), mac.relays.relays)
    }

    // ————— relays that lie —————

    @Test fun whatARelayMakesUpIsNotTaken() {
        val mac = Device().log("push-up").begun()
        val phone = Device("iPhone", "dev-2").joined(mac)
        mac.log("dip").synced()
        val real = net[a].held.values.toList()
        val author = Js.str(real[0]["pubkey"])
        val junk = listOf(
            "no JSON at all", "[]", "{}", "[1,2]", """["EVENT"]""", """["EVENT","exercises-1"]""", """["EVENT","exercises-1",null]""", """["EVENT","exercises-1",{}]""",
            """["EVENT","exercises-1",{"id":"x","pubkey":"$author","created_at":"soon","kind":30078,"tags":[["d","n"]],"content":"AAAA"}]""",
            """["EVENT","exercises-1",{"id":"x","pubkey":"$author","created_at":1e300,"kind":30078,"tags":[["d","n"]],"content":"AAAA"}]""",
            """["EVENT","exercises-1",{"id":"x","pubkey":"$author","created_at":1,"kind":30078,"tags":[["e","n"],[],7,null],"content":"AAAA"}]""",
            """["EVENT","exercises-1",{"id":"y","pubkey":"$author","created_at":1800000500,"kind":30078,"tags":[["d","made-up"]],"content":"not base 64!"}]""",
            """["EVENT","exercises-1",{"id":"z","pubkey":"$author","created_at":1800000500,"kind":30078,"tags":[["d","made-up"]],"content":"AQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"}]""",
            """["OK","exercises-1",true]""", """["EOSE","another"]""", """["CLOSED","another","error: no"]""",
        )
        // Under the name of one part it hands out another, and one with a letter changed.
        val swapped = real[0].with("content", real[1]["content"]!!).with("id", JsonString("swapped")).with("created_at", JsonNumber(clock.nowMs() / 1000 + 5))
        val changed = Js.str(real[1]["content"]).let { real[1].with("content", JsonString(it.take(40) + (if (it[40] == 'A') 'B' else 'A') + it.drop(41))) }.with("id", JsonString("changed")).with("created_at", JsonNumber(clock.nowMs() / 1000 + 5))
        net[a].instead = { said ->
            if (Js.strictEquals(said.items[0], "REQ")) {
                val name = Js.str(said.items[1])
                junk.map { it.replace("exercises-1", name) } + listOf(swapped, changed).map { """["EVENT","$name",${Json.stringify(it)}]""" } + """["EOSE","$name"]"""
            } else null
        }
        assertEquals(1, phone.synced(), "from the two others")
        assertEquals(listOf("push-up", "dip"), phone.logged)
        // It is left as if it held nothing: everything is offered to it.
        net[a].instead = null
        assertEquals(0, mac.synced())
        assertEquals(setOf("push-up", "dip"), setsAt(a, mac))
    }

    @Test fun anOldCopyThatARelayHandsOutIsNoStepBack() {
        val mac = Device().log("push-up").begun()
        val old = net[a].held.toMap()
        mac.app.store.deleteEntries(of("push-up"))
        mac.log("dip").synced()
        net[a].held.clear()
        net[a].held.putAll(old)
        val phone = Device("iPhone", "dev-2").joined(mac)
        assertEquals(listOf("dip"), phone.logged)
        for (relay in all) assertEquals(setOf("dip"), setsAt(relay, mac), relay)
    }

    @Test fun aDeviceWhoseClockIsBehindIsHeardAllTheSame() {
        val mac = Device().log("push-up").begun()
        val phone = Device("iPhone", "dev-2").joined(mac)
        phone.rig.clock.advance(-3 * Calendar.DAY_MS)
        phone.log("plank").synced()
        assertEquals(1, mac.synced())
        for (relay in all) assertEquals(setOf("push-up", "plank"), setsAt(relay, mac), relay)
        // And one whose clock is ahead writes from its own time, which a relay takes up to a point.
        val other = Device("Phone", "dev-3")
        other.rig.clock.advance(600_000)
        other.joined(mac).log("dip").synced()
        assertEquals(1, mac.synced())
        mac.log("pull-up")
        passAll(6000)
        for (relay in all) assertEquals(setOf("push-up", "plank", "dip", "pull-up"), setsAt(relay, mac), relay)
    }

    // ————— beside the gist —————

    @Test fun whatComesOneWayGoesOnTheOther() {
        val token = "ghp_notARealToken"
        val gitHub = FakeGitHub(token)
        // The Mac knows both ways, the phone only the relays, and the old phone only the gist.
        val mac = Device().log("push-up")
        val old = Device("Old", "dev-3")
        for (d in listOf(mac, old)) {
            d.rig.network = gitHub
            d.startAgain()
            d.app.sync.connect(token) {}
            gitHub.answerAll()
            assertTrue(d.app.sync.connected)
        }
        mac.begun()
        val phone = Device("iPhone", "dev-2").joined(mac)
        fun settle() = repeat(4) {
            passAll(6000)
            gitHub.answerAll()
        }
        settle()

        phone.log("plank")
        settle()
        mac.synced()
        settle()
        assertTrue("plank" in gitHub.gists.values.single()!!, "from the relays to the gist")
        old.log("dip")
        settle()
        mac.app.sync.syncNow {}
        gitHub.answerAll()
        settle()
        for (relay in all) assertEquals(setOf("push-up", "plank", "dip"), setsAt(relay, mac), "from the gist to the relays")
        // And then there is nothing more to say: neither calls the other where nothing has come.
        assertNull(mac.relays.dueAt.value)
        assertNull(mac.app.sync.dueAt.value)
        assertEquals(0, mac.synced())
        assertNull(mac.app.sync.dueAt.value)
        mac.app.sync.syncNow {}
        gitHub.answerAll()
        assertNull(mac.relays.dueAt.value)
        leave(a, mac, "log/2020-01", second) { put("log", JsonArray.EMPTY) }
        assertEquals(0, mac.synced())
        assertNull(mac.app.sync.dueAt.value, "nor where a part has come that has nothing in it")

        // What is no set goes on as well, whichever it is.
        val changes = listOf<(Device) -> Unit>(
            { it.app.store.setPref("dip", JsonObject.build { put("reps", 5) }) },
            { it.app.store.logWeightChange("goblet-squat", JsonNumber(12), JsonNumber(14)) },
            { it.app.store.deleteEntries(of("plank")) },
        )
        for ((n, change) in changes.withIndex()) {
            old.app.sync.syncNow {}
            gitHub.answerAll()
            settle()
            change(old)
            settle()
            assertNull(mac.relays.dueAt.value)
            mac.app.sync.syncNow {}
            gitHub.answerAll()
            assertEquals(clock.nowMs() + 6000, mac.relays.dueAt.value, "$n")
            settle()
        }
        for (relay in all) {
            val there = at(relay, mac)
            assertEquals(setOf("push-up", "dip"), setsAt(relay, mac), relay)
            assertEquals(1, there.sumOf { (it["wlog"] as? JsonArray)?.size ?: 0 }, relay)
            assertEquals(listOf("dip"), there.flatMap { (it["prefs"] as? JsonObject)?.keys.orEmpty() }, relay)
        }
    }

    @Test fun theListOfDevicesStaysForTheGistWhenTheRelaysAreLeft() {
        val token = "ghp_notARealToken"
        val gitHub = FakeGitHub(token)
        val mac = Device()
        mac.rig.network = gitHub
        mac.startAgain()
        mac.app.sync.connect(token) {}
        gitHub.answerAll()
        mac.begun()
        mac.relays.disconnect()
        assertNotNull(mac.rig.mine("devices"))
        assertTrue(mac.app.sync.connected)
    }
}
