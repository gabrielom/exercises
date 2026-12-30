package exercises.core

import exercises.core.json.Js
import exercises.core.json.Json
import exercises.core.json.JsonArray
import exercises.core.json.JsonNumber
import exercises.core.json.JsonObject
import exercises.core.json.JsonString
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** What a visit to one relay makes of the habits that relays have. The round as a whole is in [RelaySyncTest]. */
class RelayVisitTest : RelayRig() {
    private fun Device.goesThrough(relay: String, why: String = "") = assertEquals(RelayReport.State.THROUGH, state(relay), "$why ${why(relay)}")

    // ————— how much is listened to —————

    @Test fun aFloodOfLettersIsStoppedAsOneOfLinesIs() {
        val mac = Device().log("push-up").begun(listOf(a, b))
        val long = """["NOTICE","${"x".repeat(1_000_000)}"]"""
        net[a].instead = { said -> if (Js.strictEquals(said.items[0], "REQ")) List(40) { long } else null }
        assertEquals(0, mac.synced())
        assertEquals("it sends too much", mac.why(a))
        mac.goesThrough(b)
    }

    @Test fun whatARelaySaysIsShownShort() {
        net[a].against = { "invalid: " + "no ".repeat(60) }
        net[b].against = { "x".repeat(80) }
        val mac = Device().log("push-up").begun()
        assertEquals(("invalid: " + "no ".repeat(60)).take(79) + "…", mac.why(a))
        assertEquals("x".repeat(80), mac.why(b))
        // One that says no and nothing else has refused all the same, be it one thing or everything.
        for (some in listOf(true, false)) {
            var offered = 0
            net[a].held.clear()
            net[a].against = { if (++offered == 1 || !some) "" else null }
            mac.log("dip").log("plank").synced()
            assertEquals("it refused", mac.why(a), "$some")
        }
    }

    // ————— who we are —————

    @Test fun aRelayThatAsksOnlyThoseWhoWriteIsTold() {
        for (slow in 0..3) {
            net[a].writersKnown = true
            net[a].slowToBelieve = slow
            val mac = Device("Mac", "dev-$slow").log("push-up").begun(listOf(a))
            mac.goesThrough(a, "slow to believe: $slow")
            assertEquals(1, net[a].words().count { it == "AUTH" })
            assertEquals(setOf("push-up"), setsAt(a, mac))
            // To one that only reads it says nothing of who it is.
            assertEquals(0, mac.synced())
            assertEquals(0, net[a].words().count { it == "AUTH" })
        }
    }

    @Test fun aRelayCanAskAgainInTheMiddle() {
        net[a].strangersOut = true
        for (slow in 0..3) {
            net[a].slowToBelieve = slow
            val mac = Device("Mac", "dev-$slow").log("push-up")
            mac.relays.start(listOf(a)) { mac.came += it }
            while ("EVENT" !in net[a].asked) net.arrive()
            net.lines.last().there!!.asksAgain()
            net.arriveAll()
            assertIs<SyncResult.Done>(mac.came.single(), "slow to believe: $slow")
            mac.goesThrough(a)
            assertEquals(2, net[a].words().count { it == "AUTH" })
            assertEquals(2, at(a, mac).size)
        }
    }

    @Test fun aRelayThatDoesNotBelieveTheFirstAnswerIsGivenAnother() {
        net[a].asksWho = true
        net[a].writersKnown = true
        net[a].doubts = 1
        val mac = Device().log("push-up").begun(listOf(a))
        mac.goesThrough(a)
        assertEquals("restricted: who are you", net[a].refusals.first())
        assertEquals(setOf("push-up"), setsAt(a, mac))
    }

    @Test fun aRelayThatLetsNobodyInAndDoesNotSayHowIsGivenUpWithItsOwnWords() {
        net[a].strangersOut = true
        net[a].asksNobody = true
        val mac = Device().log("push-up")
        mac.relays.start(listOf(a, b)) { mac.came += it }
        net.arriveAll()
        passAll(10_000)
        assertIs<SyncResult.Done>(mac.came.single())
        assertEquals("auth-required: only for those we know", mac.why(a))
    }

    @Test fun aRelayThatForgetsWhoAskedIsNotAskedForEver() {
        for (writing in listOf(false, true)) {
            net[a].strangersOut = !writing
            net[a].writersKnown = writing
            net[a].forgets = true
            val mac = Device("Mac", "dev-$writing").log("push-up").begun(listOf(a, b))
            assertEquals("auth-required: only for those we know", mac.why(a), "writing: $writing")
            mac.goesThrough(b)
        }
    }

    @Test fun whatIsSaidWhileTheBrowserIsAtWorkIsHeardAfterIt() {
        // Every answer of the browser's comes when everything that a relay has to say has been said.
        net[a].strangersOut = true
        net[b].writersKnown = true
        net[c].asksWho = true
        val mac = Device().log("push-up")
        val late = ArrayDeque<() -> Unit>()
        mac.secrets.late = late
        mac.relays.start(all) { mac.came += it }
        var steps = 0
        while (net.waiting > 0 || late.isNotEmpty()) {
            net.arriveAll()
            late.removeFirstOrNull()?.invoke()
            assertTrue(++steps < 200)
        }
        mac.secrets.late = null
        assertIs<SyncResult.Done>(mac.came.single())
        for (relay in all) {
            mac.goesThrough(relay, relay)
            assertEquals(setOf("push-up"), setsAt(relay, mac), relay)
        }
    }

    @Test fun aLineThatBreaksAsSomethingIsSaidOnItIsOver() {
        net[a].strangersOut = true
        for (word in listOf("AUTH", "REQ", "CLOSE", "EVENT")) {
            net[a].breaksAt = word
            val mac = Device("Mac", "dev-$word").log("push-up")
            mac.relays.start(listOf(a, b)) { mac.came += it }
            net.arriveAll()
            assertIs<SyncResult.Done>(mac.came.single(), word)
            assertEquals("it hung up", mac.why(a), word)
            assertNull(mac.relays.dueAt.value, "$word: nothing is waited for")
        }
    }

    // ————— what is ours —————

    @Test fun whatIsNotOursIsPassedOver() {
        net[a].handsOutAnything = true
        val mac = Device().log("push-up").begun(listOf(a))
        val ours = net[a].held.toMap()
        // Under the name of this month, and it says that it is newer: an old copy that somebody else has put there again,
        // one of another kind, and some that were made at no time.
        val made = listOf<Pair<String, () -> Unit>>(
            "somebody else's" to { leave(a, mac, MONTH, second + 5, author = "ab".repeat(32)) {} },
            "another kind" to { leave(a, mac, MONTH, second + 5, kind = 30079) {} },
        ) + listOf<Double>(1e300, 1e10, -5.0).map { t ->
            "made at $t" to {
                val some = leave(a, mac, MONTH, second + 5, beside = true) {}
                net[a].held[net[a].held.keys.last()] = some.with("created_at", JsonNumber(t))
            }
        }
        for ((n, one) in made.withIndex()) {
            net[a].held.clear()
            net[a].held.putAll(ours)
            one.second()
            assertEquals(3, net[a].held.size, one.first)
            val phone = Device("iPhone", "dev-2-$n")
            net[a].questions.clear()
            phone.relays.join(mac.relays.setupCode()!!) { phone.came += it }
            net.arriveAll()
            assertEquals(1, assertIs<SyncResult.Done>(phone.came.single()).pulled, one.first)
            assertEquals(listOf("push-up"), phone.logged, one.first)
        }
    }

    @Test fun aLaterVersionCanSayMoreInItsTags() {
        val mac = Device().begun(listOf(a))
        leave(a, mac, MONTH, second + 1, before = listOf(listOf("client", "exercises"), listOf("-"))) { put("log", sets(clock.nowMs(), "push-up")) }
        assertEquals(1, mac.synced())
        assertEquals(listOf("push-up"), mac.logged)
    }

    @Test fun ofTwoUnderOneNameTheLaterCountsInWhateverOrderTheyCome() {
        // A relay keeps only the newest. One that keeps both must not bring an old state back.
        for (oldestFirst in listOf(false, true)) {
            net[a].oldestFirst = oldestFirst
            val mac = Device("Mac", "dev-1-$oldestFirst").begun(listOf(a))
            leave(a, mac, MONTH, second - 10) { put("log", sets(clock.nowMs(), "push-up")) }
            leave(a, mac, MONTH, second - 20, beside = true) { put("log", sets(clock.nowMs(), "dip")) }
            assertEquals(1, mac.synced())
            assertEquals(listOf("push-up"), mac.logged, "the oldest first: $oldestFirst")
            // Of two that were made in one second it is the one that every relay would have kept.
            val other = Device("Mac", "dev-2-$oldestFirst").begun(listOf(a))
            val two = listOf("push-up", "dip").map { ex -> ex to Js.str(leave(a, other, MONTH, second - 10, beside = true) { put("log", sets(clock.nowMs(), ex)) }["id"]) }
            assertEquals(1, other.synced())
            assertEquals(listOf(two.minBy { it.second }.first), other.logged, "the oldest first: $oldestFirst")
        }
    }

    // ————— reading —————

    /** Sets of some months, each left at the relay a in a second of its own choosing. */
    private fun months(of: Device, vararg made: Long) = made.forEachIndexed { i, at ->
        val month = (i + 1).toString().padStart(2, '0')
        leave(a, of, "log/2026-$month", at) { put("log", sets(Calendar.DAY_MS * Calendar.dayOfDate(2026, i + 1, 10), "ex-$i")) }
    }

    @Test fun whatWasMadeInOneSecondCanBeCutInTwo() {
        for (few in 2..4) {
            net[a].atMost = few
            val mac = Device("Mac $few", "dev-$few").begun(listOf(a))
            val t = second - 100
            months(mac, t, t, t - 1, t - 1, t - 2)
            net[a].atMost = few
            assertEquals(5, mac.synced(), "$few at a time")
        }
    }

    @Test fun aRelayThatRepeatsItselfDoesNotCutAnAnswerShort() {
        val mac = Device().begun(listOf(a))
        months(mac, *LongArray(7) { second - 10L * it - 10 })
        net[a].atMost = 2
        net[a].repeatsItself = true
        assertEquals(7, mac.synced())
    }

    @Test fun aRelayThatHandsOutTheSameAgainAndAgainIsNotAskedForEver() {
        val mac = Device().begun(listOf(a, b))
        months(mac, *LongArray(7) { second - 10L * it - 10 })
        net[a].atMost = 3
        net[a].knowsNoUntil = true
        assertEquals(2, mac.synced(), "the newest three, of which one is the list of devices")
        mac.goesThrough(a)
    }

    @Test fun everyQuestionIsBroughtToItsEnd() {
        // A relay counts them, and hangs up on whoever has too many.
        net[b].strangersOut = true
        val mac = Device().log("push-up").begun()
        months(mac, *LongArray(7) { second - 10L * it - 10 })
        net[a].atMost = 2
        assertEquals(7, mac.synced())
        assertTrue(net[a].questions.size > 5)
        for (line in net.lines) assertEquals(emptySet(), line.there!!.open, line.address)
    }

    @Test fun aRelayThatHasTakenNothingIsAskedFromTheVeryBeginning() {
        net[b].against = { "blocked: no" }
        val mac = Device().log("push-up").begun(listOf(a, b))
        net[b].questions.clear()
        mac.log("dip")
        passAll(6000)
        assertEquals(0.0, Js.num(net[b].questions.first()["since"]), "and no moment before 1970, which many relays take for a mistake")
    }

    @Test fun anOldCopyThatWasPutOverOursIsPutRight() {
        val mac = Device().log("push-up").begun()
        // A device with an old state and a clock that is ahead. Only what is new there is read, and this is.
        leave(a, mac, MONTH, second + 60) { put("log", JsonArray.EMPTY) }
        pass(120_000)
        mac.app.back()
        passAll(1200)
        assertNotNull(net[a].questions.last()["since"])
        assertEquals(setOf("push-up"), setsAt(a, mac))
    }

    @Test fun allIsReadAgainOnceAWeekAlsoByWhoeverSyncsEveryDay() {
        val mac = Device().log("push-up").begun(listOf(a))
        val days = ArrayList<Boolean>()
        repeat(16) {
            net[a].questions.clear()
            passAll(Calendar.DAY_MS)
            mac.log("dip")
            passAll(6000)
            days += net[a].questions.first()["since"] == null
        }
        assertEquals(listOf(6, 13), days.withIndex().filter { it.value }.map { it.index }, "a little more than seven days after the last time")
    }

    // ————— writing —————

    @Test fun nothingIsDatedLaterThanItIsSent() {
        val mac = Device()
        mac.app.store.set("log", JsonArray((0 until 12).flatMap { sets(clock.nowMs() - 31L * it * Calendar.DAY_MS, "ex-$it").items }))
        mac.begun(listOf(a))
        assertEquals(13, net[a].held.size)
        val made = net[a].held.values.map { Js.num(it["created_at"]) }
        assertEquals(second.toDouble(), made.max())
        assertEquals(13, made.toSet().size, "one second each")
        assertEquals(second - 12.0, made.min())
    }

    @Test fun whatTheRelayHasAlreadyIsNoRefusal() {
        val mac = Device().log("push-up").begun()
        net[a].held.clear()
        net[a].against = { "duplicate: have it" }
        mac.synced()
        mac.goesThrough(a)
    }

    @Test fun whereAnotherDeviceWasQuickerItIsReadAndBothAreLeftThere() {
        for ((n, words) in listOf("replaced: have newer event", "invalid: a newer version is there").withIndex()) for (how in listOf("begins", "by hand", "by itself")) {
            net[a].saysReplaced = words
            val mac = Device("Mac", "dev-1-$n-$how").log("push-up")
            if (how != "begins") mac.begun(listOf(a))
            mac.log("dip")
            mac.app.store.setPref("dip", JsonObject.build { put("reps", 9) })
            net[a].refusals.clear()
            net[a].questions.clear()
            net[a].whenOffered = {
                leave(a, mac, MONTH, second + 3) { put("log", sets(clock.nowMs() - 5000, "plank")) }
                leave(a, mac, "prefs", second + 3) { put("prefs", JsonObject.build { put("plank", JsonObject.build { put("reps", 40); put("_ts", clock.nowMs()) }) }) }
            }
            when (how) {
                "begins" -> mac.relays.start(listOf(a)) { mac.came += it }
                "by hand" -> mac.relays.syncNow { mac.came += it }
                else -> pass(6000)
            }
            net.arriveAll()
            mac.goesThrough(a, words)
            if (how != "by itself") assertEquals(1, assertIs<SyncResult.Done>(mac.came.single()).pulled)
            assertEquals(listOf(words), net[a].refusals, "once")
            assertEquals(setOf("push-up", "dip", "plank"), setsAt(a, mac))
            assertEquals(setOf("push-up", "dip", "plank"), mac.logged.toSet())
            assertEquals(setOf("dip", "plank"), at(a, mac).flatMap { (it["prefs"] as? JsonObject)?.keys.orEmpty() }.toSet())
            // The second time only what is new is read, whatever the first one was.
            assertEquals(how != "by itself", net[a].questions.first()["since"] == null)
            assertNotNull(net[a].questions.last()["since"])
        }
    }

    @Test fun aRelayThatAlwaysHasSomethingNewerIsLeftAlone() {
        val mac = Device().log("push-up").begun(listOf(a, b))
        mac.log("dip")
        net[a].instead = { said -> if (Js.strictEquals(said.items[0], "EVENT")) listOf("""["OK","${Js.str(Js.prop(said.items[1], "id"))}",false,"replaced: have newer event"]""") else null }
        net[a].words()
        assertEquals(0, mac.synced())
        assertEquals("replaced: have newer event", mac.why(a))
        assertEquals(2, net[a].words().count { it == "EVENT" })
        mac.goesThrough(b)
    }

    @Test fun twoDaysLaterOnlyWhatIsNewGoesThere() {
        val mac = Device()
        mac.app.store.set("log", JsonArray((1..4).flatMap { sets(clock.nowMs() - 40L * it * Calendar.DAY_MS, "ex-$it").items }))
        mac.log("push-up").begun()
        assertEquals(6, net[a].held.size)
        passAll(2 * Calendar.DAY_MS)
        // One relay is not there the first time, and the app is started again before the second.
        net[b].closed = true
        mac.log("dip")
        for (relay in all) net[relay].words()
        passAll(6000)
        assertEquals(2, net[a].words().count { it == "EVENT" }, "this month, and that the device was here")
        assertEquals(RelayReport.State.FAILED, mac.state(b))
        assertEquals(listOf(a, b, c), mac.known, "what was known of it is not forgotten")
        net[b].closed = false
        passAll(2 * Calendar.DAY_MS)
        mac.startAgain()
        for (relay in all) {
            net[relay].questions.clear()
            net[relay].words()
        }
        mac.log("plank")
        passAll(6000)
        for (relay in all) {
            assertEquals(2, net[relay].words().count { it == "EVENT" }, relay)
            assertNotNull(net[relay].questions.first()["since"], relay)
            assertEquals(setOf("ex-1", "ex-2", "ex-3", "ex-4", "push-up", "dip", "plank"), setsAt(relay, mac), relay)
        }
    }

    // ————— time —————

    @Test fun aLineHasEightSecondsInAllWhateverTheOthersDo() {
        net[c].gone = true
        net.afar += a
        val mac = Device().log("push-up")
        mac.relays.start(listOf(a, c)) { mac.came += it }
        net.arriveAll()
        pass(7000)
        net.arriveFromEverywhere()
        assertEquals(setOf("push-up"), setsAt(a, mac))
        assertEquals(clock.nowMs() + 1000, mac.relays.dueAt.value)
        passAll(999)
        assertEquals(emptyList(), mac.came)
        passAll(1)
        assertIs<SyncResult.Done>(mac.came.single())
    }

    @Test fun theSoonestOfWhatIsWaitedForCounts() {
        net[c].gone = true
        net.afar += b
        val mac = Device().log("push-up")
        mac.relays.start(all) { mac.came += it }
        net.arriveAll()
        assertEquals(clock.nowMs() + 3000, mac.relays.dueAt.value)
        // The second one opens and has ten seconds for its answer. The third has three as before.
        net.arriveFromAfar()
        assertEquals(clock.nowMs() + 3000, mac.relays.dueAt.value)
        passAll(3000)
        assertEquals("no connection", mac.why(c))
        assertEquals(clock.nowMs() + 7000, mac.relays.dueAt.value)
        net.arriveFromEverywhere()
        assertIs<SyncResult.Done>(mac.came.single())
        assertNull(mac.relays.dueAt.value)
    }

    @Test fun aRelayThatHasRestedHasTheWholeTimeAgain() {
        val mac = Device().log("push-up").begun()
        leave(c, mac, MONTH, second + 1) { put("log", sets(clock.nowMs() + 1, "plank")) }
        net.afar += c
        mac.relays.syncNow { mac.came += it }
        net.arriveAll()
        pass(2900)
        net.arriveFromAfar()
        pass(6600)
        // Two are through for nine seconds and a half when the third one brings something. From now on the first is slow as well.
        net.arriveFromAfar()
        net.afar += a
        while (net.waitingAfar > 0 && setsAt(b, mac) == setOf("push-up")) {
            net.arriveFromAfar()
            net.arriveAll()
        }
        pass(1000)
        net.arriveFromEverywhere()
        assertEquals(1, assertIs<SyncResult.Done>(mac.came.single()).pulled)
        mac.goesThrough(a)
        for (relay in all) assertEquals(setOf("push-up", "plank"), setsAt(relay, mac), relay)
    }

    @Test fun aClockThatIsSetBackHoldsNothingUp() {
        val mac = Device().log("push-up").begun(listOf(a, b))
        net[a].silent = true
        mac.relays.syncNow { mac.came += it }
        net.arriveAll()
        pass(4000)
        mac.rig.clock.advance(-3_600_000)
        mac.app.tick()
        assertEquals(mac.rig.clock.nowMs() + 10_000, mac.relays.dueAt.value)
        passAll(10_000)
        assertIs<SyncResult.Done>(mac.came.removeLast())
        assertEquals("no answer", mac.why(a))
        // Nor does one that keeps talking gain an hour by it.
        net[a].silent = false
        net[a].instead = { emptyList() }
        mac.relays.syncNow { mac.came += it }
        net.arriveAll()
        val line = net.lines.last { it.address == a }
        mac.rig.clock.advance(-3_600_000)
        mac.app.tick()
        var times = 0
        while (mac.came.isEmpty()) {
            passAll(9000)
            if (!line.over) line.says("""["NOTICE","still here"]""")
            assertTrue(++times < 30, "it ends")
        }
        assertEquals(20, times, "three minutes")
    }

    @Test fun afterAClockWasSetBackAllIsRead() {
        val mac = Device().log("push-up").begun(listOf(a))
        net[a].questions.clear()
        mac.rig.clock.advance(-3 * Calendar.DAY_MS)
        mac.log("dip")
        passAll(6000)
        assertNull(net[a].questions.first()["since"], "when it was read last is not known any more")
    }

    @Test fun afterALookTheNextOneIsPlanned() {
        val mac = Device().begun()
        mac.log("push-up")
        pass(6000)
        assertEquals(clock.nowMs() + 8000, mac.relays.dueAt.value, "until then the relays have time to answer the call")
        net.arriveAll()
        assertNull(mac.relays.dueAt.value)
    }
}
