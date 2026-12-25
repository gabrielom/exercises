package exercises.core

import exercises.core.fakes.FakeClock
import exercises.core.fakes.FakeDevice
import exercises.core.fakes.MemoryStorage
import exercises.core.fakes.RecordingEffects
import exercises.core.json.Js
import exercises.core.json.Json
import exercises.core.json.JsonObject
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The moment a countdown ends. That is v2's own: the classic app looks at
 * its clock four times a second and ends a hold at the first look that finds
 * its time up, so its chime comes up to a quarter of a second after the
 * boundary, and every phase of a série begins that much late. The core's
 * engines end a countdown the same way, at a tick, whenever that tick comes,
 * which is what the generated cases hold them to. Beside it they say when
 * the first tick would be that ends it, so that a screen can ask for one
 * tick more, at that moment. These tests say what that moment is: the first
 * reading of the clock at which a tick ends the countdown, and none before.
 */
class MomentsTest {
    private class Routine(stored: String? = null) {
        val clock = FakeClock(1_800_000_000_000L, offsetMinutes = -180)
        val fx = RecordingEffects()
        val store = Store(MemoryStorage(), clock, FakeDevice("Mac", listOf("dev-1"))).also {
            if (stored != null) it.set("routine", Json.parse(stored))
        }
        val engine = RoutineEngine(store, clock, fx.effects, Toast())

        fun state(): RoutineState = engine.state.value!!
        fun where(): Pair<Int, String> = state().slotIndex to state().phase

        /** The clock reads [moment], and the page's timer comes round. */
        fun tickAt(moment: Long) {
            clock.now = moment
            engine.tick()
        }

        fun chimes(): List<String> = fx.take().filter { it.startsWith("chime") }
    }

    private class Player {
        val clock = FakeClock(1_800_000_000_000L, offsetMinutes = -180)
        val fx = RecordingEffects()
        val store = Store(MemoryStorage(), clock, FakeDevice("Mac", listOf("dev-1")))
        val toast = Toast()
        val engine = PlayerEngine(store, Rules(store, fx, toast), clock, fx.effects, toast)

        fun timer(): PlayerTimer? = engine.state.value?.timer

        fun tickAt(moment: Long) {
            clock.now = moment
            engine.tick()
        }
    }

    private val feet = Catalog.routine.seriesById("feet")!!
    private val timed = Catalog.byId("thoracic-rotation")!! // a minute on each side
    private val gym = Catalog.byId("pec-deck")!!            // counted in reps

    private val rest = "chime " + RoutineEngine.CHIME_REST.joinToString(" ")
    private val go = "chime " + RoutineEngine.CHIME_GO.joinToString(" ")
    private val complete = "chime " + RoutineEngine.CHIME_COMPLETE.joinToString(" ")

    // ————— the routine —————

    @Test fun aHoldSaysTheMomentItEndsAndATickAtThatMomentEndsIt() {
        val rig = Routine()
        val began = rig.clock.now
        rig.engine.start("feet")
        assertEquals(began + 60_000, rig.state().endsAt)

        // The regular ticks move the clock on the page and leave the moment where it is.
        rig.tickAt(began + 250)
        rig.tickAt(began + 59_750)
        assertEquals(began + 60_000, rig.state().endsAt)
        // A millisecond before it the hold still runs, and nothing sounds.
        rig.fx.take()
        rig.tickAt(began + 59_999)
        assertEquals(0 to "hold", rig.where())
        assertEquals(emptyList(), rig.chimes())
        // At the moment it is over: the chime, the rest, and the rest's own moment, half a minute on.
        rig.tickAt(began + 60_000)
        assertEquals(0 to "rest", rig.where())
        assertEquals(listOf(rest), rig.chimes())
        assertEquals(began + 90_000, rig.state().endsAt)
        // And so for the rest: the next hold begins on the moment.
        rig.tickAt(began + 89_999)
        assertEquals(0 to "rest", rig.where())
        rig.tickAt(began + 90_000)
        assertEquals(1 to "hold", rig.where())
        assertEquals(listOf(go), rig.chimes())
        assertEquals(began + 150_000, rig.state().endsAt)
    }

    @Test fun aSérieThatStandsNamesNoMomentAndOneThatIsCarriedOnNamesANewOne() {
        val rig = Routine()
        val began = rig.clock.now
        rig.engine.start("feet")
        rig.clock.now = began + 12_345
        rig.engine.playPause()
        assertEquals(false, rig.state().running)
        assertNull(rig.state().endsAt, "nothing ends by itself while the série stands")
        // However long it stands.
        rig.tickAt(began + 600_000)
        assertNull(rig.state().endsAt)
        assertEquals(0 to "hold", rig.where())

        // Carried on, the hold has what was left of it when it was stopped: 47.655 seconds from now.
        rig.engine.playPause()
        val carriedOn = rig.clock.now
        assertEquals(carriedOn + 47_655, rig.state().endsAt)
        rig.tickAt(carriedOn + 47_654)
        assertEquals(0 to "hold", rig.where())
        rig.tickAt(carriedOn + 47_655)
        assertEquals(0 to "rest", rig.where())

        // Skip and Back begin a hold afresh, and End leaves nothing to end.
        rig.clock.advance(1_000)
        rig.engine.skip()
        assertEquals(rig.clock.now + 60_000, rig.state().endsAt)
        rig.clock.advance(1_000)
        rig.engine.back()
        assertEquals(rig.clock.now + 60_000, rig.state().endsAt)
        rig.engine.exit()
        assertNull(rig.engine.state.value)
    }

    @Test fun theMomentIsTheFirstAtWhichATickEndsThePhaseWhateverIsStoredForIt() {
        // What is stored as the time left of a hold, and how far from now its moment lies. Nothing: the phase never ends.
        val stored = listOf(
            "40" to 40_000L,
            "0.4" to 400L,
            "\"45\"" to 45_000L,           // a text that reads like a number is one
            "12.3456" to 12_346L,          // the clock reads whole milliseconds: at 12,345 a little is left
            "0.0001" to 1L,
            "0" to 0L,                     // over at once
            "-5" to -5_000L,               // over for five seconds
            "true" to 1_000L,
            "[]" to 0L,
            "7200" to 7_200_000L,          // two hours: longer than a hold ever is, and counted down all the same
            "\"soon\"" to null,            // no number at all: it counts down to nothing for good
            "{}" to null,
            "1e300" to null,               // further off than the clock can say
        )
        for ((text, away) in stored) {
            val rig = Routine("""{"feet":{"i":3,"phase":"hold","remaining":$text}}""")
            val now = rig.clock.now
            rig.engine.resume("feet")
            assertEquals(3 to "hold", rig.where(), text)
            assertEquals(away?.let { now + it }, rig.state().endsAt, "what is left is stored as $text")
            val moment = rig.state().endsAt
            if (moment == null) {
                // No tick ends it, today or in a year.
                rig.tickAt(now + 250)
                rig.tickAt(now + 365L * 86_400_000)
                assertEquals(3 to "hold", rig.where(), text)
                assertNull(rig.state().endsAt, text)
            } else {
                if (moment > now) {
                    rig.tickAt(moment - 1)
                    assertEquals(3 to "hold", rig.where(), "a millisecond before the moment, with $text stored")
                    assertEquals(moment, rig.state().endsAt, text)
                }
                rig.tickAt(maxOf(moment, now))
                assertEquals(3 to "rest", rig.where(), "at the moment, with $text stored")
            }
        }
    }

    @Test fun aSérieThatIsTickedAtItsMomentsTakesExactlyItsTimeAndLogsEveryHoldAtItsEnd() {
        val rig = Routine()
        val began = rig.clock.now
        rig.engine.start("feet")
        val chimes = ArrayList<Pair<Long, String>>()
        var ticks = 0
        while (rig.engine.state.value != null) {
            val moment = assertNotNull(rig.state().endsAt)
            rig.tickAt(moment)
            for (chime in rig.chimes()) chimes.add(moment - began to chime)
            ticks++
            assertTrue(ticks < 100, "the série does not end")
        }
        // 21 holds of a minute with 20 rests of half a minute between them, and not a millisecond more.
        val holds = feet.slots.size
        assertEquals(21, holds)
        assertEquals(2 * holds - 1, ticks)
        assertEquals(began + (holds * 60_000L + (holds - 1) * 30_000L), rig.clock.now)
        // Each hold is logged at the moment it ends, a minute and a half after the one before.
        val log = rig.store.log().map { it as JsonObject }
        assertEquals(List(holds) { began + it * 90_000L + 60_000L }, log.map { Js.num(it["t"]).toLong() })
        assertEquals(feet.slots.map { it.ex }, log.map { Js.str(it["ex"]) })
        // And each chime sounds on its boundary: the rest's, the next hold's, and at the last hold's end the série's.
        val expected = ArrayList<Pair<Long, String>>()
        for (k in 0 until holds) {
            expected.add(k * 90_000L + 60_000L to if (k == holds - 1) complete else rest)
            if (k < holds - 1) expected.add((k + 1) * 90_000L to go)
        }
        assertEquals(expected, chimes)
    }

    @Test fun aLookThatComesLateEndsThePhaseThenAndTheNextOneCountsFromThere() {
        // What the classic app does at every boundary, and what a device does that was asleep: the phase ends at the tick that
        // finds its time up, and the next one is counted from that tick. So the moment is named afresh, from the late tick.
        val rig = Routine()
        val began = rig.clock.now
        rig.engine.start("feet")
        rig.tickAt(began + 60_180)
        assertEquals(0 to "rest", rig.where())
        assertEquals(began + 60_180 + 30_000, rig.state().endsAt)
    }

    // ————— the player's countdown —————

    @Test fun aCountdownSaysTheMomentItEndsAndATickAtThatMomentLogsTheSet() {
        val rig = Player()
        val began = rig.clock.now
        rig.engine.open(listOf(timed.id, gym.id), 0)
        assertEquals(began + 60_000, rig.timer()!!.endsAt)
        rig.tickAt(began + 250)
        assertEquals(began + 60_000, rig.timer()!!.endsAt)

        rig.fx.take()
        rig.tickAt(began + 59_999)
        assertEquals(timed, rig.engine.state.value!!.exercise)
        assertEquals(emptyList(), rig.store.log())
        assertEquals(emptyList(), rig.fx.take().filter { it.startsWith("chime") })
        // At the moment: the chime, the set in the log with that moment on it, and the next exercise, which has no countdown.
        rig.tickAt(began + 60_000)
        assertEquals(listOf("chime " + PlayerEngine.TIMER_END.joinToString(" ")), rig.fx.take().filter { it.startsWith("chime") })
        assertEquals(listOf(began + 60_000), rig.store.log().map { Js.num((it as JsonObject)["t"]).toLong() })
        assertEquals(gym, rig.engine.state.value!!.exercise)
        assertNull(rig.timer())
    }

    @Test fun aCountdownThatStandsNamesNoMomentAndOneThatIsCarriedOnNamesANewOne() {
        val rig = Player()
        val began = rig.clock.now
        rig.engine.open(listOf(timed.id), 0)
        rig.clock.now = began + 20_500
        rig.engine.pauseOrResume()
        assertEquals(false, rig.timer()!!.running)
        assertNull(rig.timer()!!.endsAt)
        rig.tickAt(began + 300_000)
        assertNull(rig.timer()!!.endsAt)

        // 39.5 seconds were left, and are left from the moment it is carried on.
        rig.engine.pauseOrResume()
        val carriedOn = rig.clock.now
        assertEquals(carriedOn + 39_500, rig.timer()!!.endsAt)
        rig.tickAt(carriedOn + 39_499)
        assertEquals(emptyList(), rig.store.log())
        rig.tickAt(carriedOn + 39_500)
        assertEquals(1, rig.store.log().size)
    }

    @Test fun aCountdownOfAStoredLengthEndsAtItsOwnMomentAndOneThatIsNoTimeAtNone() {
        // What is stored as the length of the countdown, and how far from its start its moment lies.
        val stored = listOf<Pair<JsonObject, Long?>>(
            JsonObject.build { put("time", 45) } to 45_000L,
            JsonObject.build { put("time", "90") } to 90_000L,
            JsonObject.build { put("time", 12.3456) } to 12_346L,
            JsonObject.build { put("time", "soon") } to null,
        )
        for ((pref, away) in stored) {
            val rig = Player()
            rig.store.setPref(timed.id, pref)
            val began = rig.clock.now
            rig.engine.open(listOf(timed.id), 0)
            val what = Json.stringify(rig.store.pref(timed.id))
            assertEquals(away?.let { began + it }, rig.timer()!!.endsAt, what)
            val moment = rig.timer()!!.endsAt
            if (moment == null) {
                rig.tickAt(began + 365L * 86_400_000)
                assertEquals(emptyList(), rig.store.log(), what)
                assertNull(rig.timer()!!.endsAt, what)
            } else {
                rig.tickAt(moment - 1)
                assertEquals(emptyList(), rig.store.log(), "a millisecond before the moment, with $what stored")
                rig.tickAt(moment)
                assertEquals(1, rig.store.log().size, "at the moment, with $what stored")
            }
        }
    }

    // ————— the rule itself —————

    @Test fun theFirstWholeMillisecondAtOrAfterTheEnd() {
        assertEquals(1_000L, firstMomentOver(1_000.0))
        assertEquals(1_001L, firstMomentOver(1_000.000_5))
        assertEquals(1_001L, firstMomentOver(1_000.999_5))
        assertEquals(-4L, firstMomentOver(-4.5))
        assertEquals(0L, firstMomentOver(-0.0))
        assertEquals(Long.MIN_VALUE, firstMomentOver(Double.NEGATIVE_INFINITY))
        assertNull(firstMomentOver(Double.NaN))
        assertNull(firstMomentOver(Double.POSITIVE_INFINITY))
        assertNull(firstMomentOver(1e300))
        // The clock of these years, to the millisecond: no rounding of a large number moves the moment.
        assertEquals(1_800_000_012_346L, firstMomentOver(1_800_000_000_000L + 12.3456 * 1000))
        assertEquals(1_800_000_047_655L, firstMomentOver(1_800_000_000_000L + 47.655 * 1000))
    }
}
