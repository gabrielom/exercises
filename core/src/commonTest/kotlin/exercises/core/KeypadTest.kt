package exercises.core

import exercises.core.fakes.FakeClock
import exercises.core.fakes.FakeDevice
import exercises.core.fakes.MemoryStorage
import exercises.core.fakes.RecordingEffects
import exercises.core.json.Js
import exercises.core.json.Json
import exercises.core.json.JsonArray
import exercises.core.json.JsonObject
import exercises.core.json.JsonValue
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertSame
import kotlin.test.assertTrue

/**
 * The keypad for a weight that is typed in full. The classic app has the
 * browser ask instead, so there is no page of its own to hold the keys to:
 * what they do is said here. What the classic app does decide is held by
 * the generated cases (family P, DiffReplay): what the question reads, what
 * text it starts from, and what OK stores for every text that was typed,
 * key by key wherever the keypad's keys can make that text.
 */
class KeypadTest {
    private class Rig {
        val storage = MemoryStorage()
        val clock = FakeClock(1_800_000_000_000L, offsetMinutes = -180)
        val fx = RecordingEffects()
        val store = Store(storage, clock, FakeDevice("Mac", listOf("dev-1")))
        val toast = Toast()
        val rules = Rules(store, fx, toast)
        val player = PlayerEngine(store, rules, clock, fx.effects, toast)
        val keypad = player.keypad

        init {
            player.viewer.window(390.0, 844.0)
        }

        /** The player on the gym exercise with its steppers showing, and the keypad over it. Nothing of that is in what [fx] holds after. */
        fun ask(): Rig {
            if (player.state.value == null) {
                player.open(listOf(gym.id, timed.id), 0)
                player.toggleEditing()
            }
            player.askForWeight()
            assertNotNull(keypad.state.value, "the keypad did not open")
            fx.take()
            return this
        }

        fun type(keys: String): Rig {
            for (key in keys) assertTrue(keypad.key(key), "the key $key was not taken after \"${text()}\"")
            return this
        }

        fun text(): String = keypad.state.value!!.text
        /** The weight that is stored for the gym exercise, as it is stored. Null where none is. */
        fun weight(): String? = stored(Js.prop(store.pref(gym.id), "weight"))
        fun page(): ExercisePage = player.state.value!!.page as ExercisePage
        fun says(): String? = toast.state.value?.text
        fun set(exercise: String, build: JsonObject.Builder.() -> Unit) = store.setPref(exercise, JsonObject.build(build))

        /** What stands in the keypad after these keys, typed after a long press on a weight of 40. */
        fun after(keys: String): String = ask().type(keys).text().also { keypad.cancel() }
    }

    private companion object {
        fun stored(value: JsonValue?): String? = value?.let { Json.stringify(it) }

        // The exercises these tests stand on, as PlayerPageTest has them, which says so first if the programme changes.
        val gym = Catalog.byId("pec-deck")!!            // 40 kg, 3 sets of 30 reps
        val timed = Catalog.byId("thoracic-rotation")!! // a minute on each side, no weight
    }

    // ————— what it opens on —————

    @Test fun itOpensOnTheClassicAppsQuestionAndOnTheStoredWeightAsAWhole() {
        val rig = Rig()
        rig.player.open(listOf(gym.id, timed.id), 0)
        rig.player.toggleEditing()
        rig.fx.take()
        assertNull(rig.keypad.state.value)

        rig.player.askForWeight()
        val state = rig.keypad.state.value!!
        assertEquals(KeypadState("Weight for Pec Deck Fly (kg)", "40", whole = true), state)
        // Every key would be taken: any digit or the point takes the place of the 40, and the key that erases takes it away.
        assertTrue(state.takesDigits && state.takesPoint && state.erases)
        // The long press buzzes, as in the classic app.
        assertEquals(listOf("vibrate 20"), rig.fx.take())
    }

    @Test fun anEmptyStoredTextIsNothingToSelect() {
        val rig = Rig()
        rig.set(gym.id) { put("weight", "") }
        val state = rig.ask().keypad.state.value!!
        assertEquals(KeypadState("Weight for Pec Deck Fly (kg)", "", whole = false), state)
        assertTrue(state.takesDigits && state.takesPoint)
        assertFalse(state.erases)
        assertFalse(rig.keypad.erase())
        assertEquals(emptyList(), rig.fx.take())
        assertEquals("5", rig.type("5").text())
    }

    @Test fun whileTheStoredWeightStandsAsAWholeEveryKeyIsTakenHoweverLongItIs() {
        val rig = Rig()
        // Three digits, to which a fourth could not be added, and two behind a point, which takes no third and no second point.
        for (stored in listOf<JsonObject.Builder.() -> Unit>({ put("weight", 999) }, { put("weight", 72.25) }, { put("weight", "999.99") })) {
            rig.set(gym.id, stored)
            val state = rig.ask().keypad.state.value!!
            assertTrue(state.whole)
            assertTrue(state.takesDigits && state.takesPoint && state.erases, "over the stored ${state.text}")
            assertEquals("5", rig.type("5").text())
            rig.keypad.cancel()
            assertEquals("0.", rig.ask().type(".").text())
            rig.keypad.cancel()
        }
    }

    // ————— the keys —————

    @Test fun theFirstKeyTakesThePlaceOfTheStoredWeightAndTheNextOnesFollowIt() {
        val rig = Rig().ask()
        assertTrue(rig.keypad.key('7'))
        assertEquals(KeypadState("Weight for Pec Deck Fly (kg)", "7", whole = false), rig.keypad.state.value)
        // A key that is taken ticks, as the player's steppers do.
        assertEquals(listOf("vibrate 8"), rig.fx.take())

        assertEquals("72", rig.type("2").text())
        assertEquals("72.", rig.type(".").text())
        assertEquals("72.5", rig.type("5").text())
        assertEquals(listOf("vibrate 8", "vibrate 8", "vibrate 8"), rig.fx.take())
        // Nothing is stored and nothing is said before OK.
        assertNull(rig.weight())
        assertNull(rig.says())
        assertEquals(PlayerWeight("40", steppers = true), rig.page().weight)
    }

    @Test fun thePointTakesThePlaceOfTheStoredWeightAsWellAndStandsBehindAZero() {
        val rig = Rig()
        assertEquals("0.", rig.after("."))
        assertEquals("0.", rig.after(","))
        assertEquals("0.5", rig.after(".5"))
        // After everything was erased it is the same.
        rig.ask()
        assertTrue(rig.keypad.erase())
        assertEquals("0.", rig.type(".").text())
    }

    @Test fun aCommaIsThePointAndTheNumberIsWrittenWithAPoint() {
        val rig = Rig()
        assertEquals("72.5", rig.after("72,5"))
        assertEquals("72.", rig.after("72,"))
    }

    @Test fun aSecondPointIsNotTaken() {
        val rig = Rig().ask().type("1.")
        rig.fx.take()
        val before = rig.keypad.state.value
        assertFalse(before!!.takesPoint)
        assertTrue(before.takesDigits)
        assertFalse(rig.keypad.key('.'))
        assertFalse(rig.keypad.key(','))
        assertSame(before, rig.keypad.state.value)
        // A key that is not taken does not tick.
        assertEquals(emptyList(), rig.fx.take())
        assertEquals("1.2", rig.type("2").text())
        assertFalse(rig.keypad.key('.'))
    }

    @Test fun threeDigitsInFrontOfThePointAndTwoBehindItAreAllItTakes() {
        val rig = Rig().ask().type("999")
        rig.fx.take()
        var state = rig.keypad.state.value!!
        assertFalse(state.takesDigits)
        assertTrue(state.takesPoint)
        for (digit in '0'..'9') assertFalse(rig.keypad.key(digit), "a fourth digit, $digit")
        assertSame(state, rig.keypad.state.value)
        assertEquals(emptyList(), rig.fx.take())

        // The point makes room for two more.
        assertEquals("999.", rig.type(".").text())
        assertTrue(rig.keypad.state.value!!.takesDigits)
        assertEquals("999.9", rig.type("9").text())
        assertTrue(rig.keypad.state.value!!.takesDigits)
        assertEquals("999.99", rig.type("9").text())
        state = rig.keypad.state.value!!
        assertFalse(state.takesDigits || state.takesPoint)
        assertTrue(state.erases)
        rig.fx.take()
        for (digit in '0'..'9') assertFalse(rig.keypad.key(digit), "a third digit behind the point, $digit")
        assertSame(state, rig.keypad.state.value)
        assertEquals(emptyList(), rig.fx.take())

        // Two digits in front leave room for one, and one behind the point for another.
        assertTrue(Rig().ask().type("12").keypad.state.value!!.takesDigits)
        assertTrue(Rig().ask().type("1.2").keypad.state.value!!.takesDigits)
    }

    @Test fun aZeroInFrontGivesWayToTheNextDigit() {
        val rig = Rig()
        assertEquals("0", rig.after("0"))
        assertEquals("0", rig.after("00"))
        assertEquals("7", rig.after("07"))
        assertEquals("75", rig.after("0075"))
        assertEquals("0.05", rig.after("0.05"))
        assertEquals("0.05", rig.after("00.05"))
        // Behind another digit a zero is a digit like any other, and so it is behind the point.
        assertEquals("100", rig.after("100"))
        assertEquals("10.0", rig.after("10.0"))
        assertEquals("0.00", rig.after("0.00"))
        // The 0 that takes the place of a 0 is a key that was taken: it ticks, and the stored weight is a whole no more.
        rig.set(gym.id) { put("weight", 0) }
        rig.ask()
        assertEquals(KeypadState("Weight for Pec Deck Fly (kg)", "0", whole = true), rig.keypad.state.value)
        assertTrue(rig.keypad.key('0'))
        assertEquals(KeypadState("Weight for Pec Deck Fly (kg)", "0", whole = false), rig.keypad.state.value)
        assertTrue(rig.keypad.key('0'))
        assertEquals(listOf("vibrate 8", "vibrate 8"), rig.fx.take())
    }

    @Test fun whatIsNoKeyOfTheKeypadIsNotTakenAndTheStoredWeightStaysAWhole() {
        val rig = Rig().ask()
        val before = rig.keypad.state.value
        for (key in "e-+ xE\n\u0000/:٣") assertFalse(rig.keypad.key(key), "the key U+${key.code.toString(16)}")
        assertSame(before, rig.keypad.state.value)
        assertEquals(emptyList(), rig.fx.take())
        // The characters just beside the digits in the alphabet of a computer are none either.
        assertFalse(rig.keypad.key('0' - 1) || rig.keypad.key('9' + 1))
    }

    @Test fun theKeyThatErasesTakesAllOfTheStoredWeightAndThenOneCharacterAtATime() {
        val rig = Rig()
        rig.set(gym.id) { put("weight", 72.5) }
        rig.ask()
        assertEquals("72.5", rig.text())

        assertTrue(rig.keypad.erase())
        var state = rig.keypad.state.value!!
        assertEquals(KeypadState("Weight for Pec Deck Fly (kg)", "", whole = false), state)
        assertFalse(state.erases)
        assertTrue(state.takesDigits && state.takesPoint)
        assertEquals(listOf("vibrate 8"), rig.fx.take())
        // Nothing is left to erase, and nothing ticks.
        assertFalse(rig.keypad.erase())
        assertSame(state, rig.keypad.state.value)
        assertEquals(emptyList(), rig.fx.take())

        rig.type("12.5")
        rig.fx.take()
        for (left in listOf("12.", "12", "1", "")) {
            assertTrue(rig.keypad.erase())
            assertEquals(left, rig.text())
            assertFalse(rig.keypad.state.value!!.whole)
        }
        assertEquals(List(4) { "vibrate 8" }, rig.fx.take())
        assertFalse(rig.keypad.erase())

        // What it leaves is typed on from where it stands: a point that went makes room for another, and a 0 that is left gives way.
        assertEquals("12.7", rig.type("12.5").also { it.keypad.erase() }.type("7").text())
        rig.keypad.cancel()
        rig.ask().type("1.5")
        rig.keypad.erase()
        rig.keypad.erase()
        assertEquals("1", rig.text())
        assertEquals("1.", rig.type(".").text())
        rig.keypad.cancel()
        rig.ask().type("0.")
        rig.keypad.erase()
        assertEquals("0", rig.text())
        assertEquals("8", rig.type("8").text())
        state = rig.keypad.state.value!!
        assertTrue(state.erases && state.takesDigits && state.takesPoint)
    }

    /**
     * Every text the keys can leave behind, however they are pressed: it is
     * nothing, or a number from 0 to 999.99 written the one way a number is
     * written. And the classic app's way of reading an answer
     * (`parseFloat`) reads that same number from it.
     */
    @Test fun whateverTheKeysMakeIsNothingOrANumberWrittenOneWay() {
        val number = Regex("(0|[1-9][0-9]{0,2})(\\.[0-9]{0,2})?")
        val seen = HashSet<String>()
        val next = ArrayDeque(listOf(""))
        while (next.isNotEmpty()) {
            val text = next.removeFirst()
            if (!seen.add(text)) continue
            for (key in "0123456789.,") Keypad.after(text, key)?.let(next::addLast)
            // The key that erases, away from the stored text.
            if (text.isNotEmpty()) next.addLast(text.dropLast(1))
        }
        // Nothing, the thousand numbers without a point, and each of those with a point and nothing, one digit or two behind it.
        assertEquals(1 + 1000 + 1000 * 111, seen.size)
        for (text in seen) {
            if (text.isEmpty()) continue
            assertTrue(number.matches(text), "the keys made \"$text\"")
            val read = Js.parseFloat(text)
            assertEquals(text.removeSuffix(".").toDouble(), read, "\"$text\" as the classic app reads it")
            assertTrue(read in 0.0..999.99)
        }
        // And the comma leads nowhere that the point does not.
        for (text in seen) assertEquals(Keypad.after(text, '.'), Keypad.after(text, ','), "after \"$text\"")
        assertTrue(Js.parseFloat("").isNaN())
    }

    // ————— OK and Cancel —————

    @Test fun okStoresWhatStandsThereAndSaysSo() {
        val rig = Rig().ask().type("72.5")
        rig.fx.take()
        rig.keypad.enter()
        assertNull(rig.keypad.state.value)
        assertEquals("72.5", rig.weight())
        assertEquals(PlayerWeight("72.5", steppers = true), rig.page().weight)
        assertEquals("Weight · 72.5 kg", rig.says())
        // The change is in the record of weights, from what it was.
        assertEquals("""[{"t":1800000000000,"d":"2027-01-15","ex":"pec-deck","from":40,"to":72.5}]""", Json.stringify(JsonArray(rig.store.weightLog())))
        // OK does not tick, as the browser's does not.
        assertEquals(emptyList(), rig.fx.take())
        // The player is there again, with its steppers.
        rig.player.moreWeight()
        assertEquals("73.5", rig.weight())
    }

    @Test fun okKeepsTheWeightToTheHalfKilogramAsTheClassicAppDoes() {
        val rig = Rig()
        for ((typed, kept) in listOf("72.25" to 72.5, "72.24" to 72.0, "72.75" to 73.0, "0.2" to 0.0, "0.25" to 0.5, "999.99" to 999.0, "5." to 5.0, "0." to 0.0, "007" to 7.0)) {
            rig.ask().type(typed).keypad.enter()
            assertEquals(Js.str(kept), rig.weight(), "typed $typed")
            assertEquals("Weight · ${Js.str(kept)} kg", rig.says())
        }
    }

    @Test fun okAtOnceStoresTheWeightThatWasThere() {
        val rig = Rig().ask()
        // The programme's 40 kg, which nothing was stored for until now.
        assertNull(rig.weight())
        rig.keypad.enter()
        assertNull(rig.keypad.state.value)
        assertEquals("40", rig.weight())
        assertEquals("Weight · 40 kg", rig.says())
        // No change, so none on record.
        assertEquals(emptyList(), rig.store.weightLog())

        // A weight that is stored as text is read as the number it starts with, and is a number from then on.
        rig.set(gym.id) { put("weight", "55.0kg") }
        rig.ask()
        assertEquals(KeypadState("Weight for Pec Deck Fly (kg)", "55.0kg", whole = true), rig.keypad.state.value)
        rig.keypad.enter()
        assertEquals("55", rig.weight())
        assertEquals("Weight · 55 kg", rig.says())
    }

    @Test fun okOnNothingAndOnAStoredTextThatIsNoNumberChangesNothing() {
        val rig = Rig().ask()
        val page = rig.page()
        val stored = HashMap(rig.storage.map)
        assertTrue(rig.keypad.erase())
        rig.fx.take()
        rig.keypad.enter()
        assertNull(rig.keypad.state.value)
        assertEquals(stored, rig.storage.map)
        assertSame(page, rig.page())
        assertNull(rig.says())
        assertEquals(emptyList(), rig.fx.take())

        rig.set(gym.id) { put("weight", "heavy") }
        val then = HashMap(rig.storage.map)
        rig.ask()
        assertEquals(KeypadState("Weight for Pec Deck Fly (kg)", "heavy", whole = true), rig.keypad.state.value)
        rig.keypad.enter()
        assertNull(rig.keypad.state.value)
        assertEquals(then, rig.storage.map)
        assertNull(rig.says())
        // And its first key takes the place of all of it, as of any stored text.
        assertEquals("6", rig.ask().type("6").text())
    }

    @Test fun cancelChangesNothing() {
        val rig = Rig().ask().type("99")
        val page = rig.page()
        val stored = HashMap(rig.storage.map)
        rig.fx.take()
        assertTrue(rig.keypad.cancel())
        assertNull(rig.keypad.state.value)
        assertEquals(stored, rig.storage.map)
        assertSame(page, rig.page())
        assertNull(rig.says())
        assertEquals(emptyList(), rig.fx.take())
        // Nothing is open to cancel, to type into, or to answer.
        assertFalse(rig.keypad.cancel() || rig.keypad.key('5') || rig.keypad.erase() || rig.keypad.answer("50"))
        rig.keypad.enter()
        assertEquals(stored, rig.storage.map)
        assertEquals(emptyList(), rig.fx.take())
        // What was typed is forgotten: the next long press starts from the stored weight again.
        assertEquals(KeypadState("Weight for Pec Deck Fly (kg)", "40", whole = true), rig.ask().keypad.state.value)
    }

    @Test fun okWritesOverAWeightThatWasStoredUnderTheKeypadAndCountsFromIt() {
        val rig = Rig().ask().type("60")
        // Another device's weight arrives while the number is typed. The page is not drawn again, and the keypad keeps its text.
        rig.set(gym.id) { put("weight", 55) }
        assertEquals("60", rig.text())
        rig.keypad.enter()
        assertEquals("60", rig.weight())
        val change = rig.store.weightLog().single() as JsonObject
        assertEquals("from 55 to 60", "from ${stored(change["from"])} to ${stored(change["to"])}")
    }

    @Test fun onADeviceThatKeepsNothingMoreOkSaysTheWeightThatIsStillThere() {
        val rig = Rig().ask().type("60")
        rig.storage.quota = 0
        rig.keypad.enter()
        assertNull(rig.keypad.state.value)
        assertNull(rig.weight())
        assertEquals(PlayerWeight("40", steppers = true), rig.page().weight)
        assertEquals("Weight · 40 kg", rig.says())
    }

    @Test fun anAnswerOfAnyKindIsTakenAsTheClassicAppTakesItFromTheBrowser() {
        val rig = Rig()
        for ((answer, kept) in listOf(" 72,5kg" to 72.5, "1e2" to 100.0, "1000" to 999.0, "-4" to 0.0, ".5" to 0.5, ",5x" to 0.5, "1,5,7" to 1.5)) {
            rig.ask()
            assertTrue(rig.keypad.answer(answer), "the answer \"$answer\"")
            assertNull(rig.keypad.state.value)
            assertEquals(Js.str(kept), rig.weight(), "the answer \"$answer\"")
        }
        for (answer in listOf("", "abc", ".", ",", "e5", "kg 5")) {
            rig.ask()
            val stored = HashMap(rig.storage.map)
            assertFalse(rig.keypad.answer(answer), "the answer \"$answer\"")
            assertNull(rig.keypad.state.value)
            assertEquals(stored, rig.storage.map)
        }
    }

    // ————— the player under it —————

    @Test fun whileItIsOpenThePlayerTakesNothingElse() {
        val rig = Rig()
        rig.set(gym.id) { put("mode", "time") }
        rig.ask().type("65")
        val state = rig.player.state.value
        val typed = rig.keypad.state.value
        val stored = HashMap(rig.storage.map)
        rig.fx.take()

        val player = rig.player
        val taps = listOf<Pair<String, () -> Unit>>(
            "the cross" to { player.close() }, "the arrow back" to { player.previous() }, "the figure" to { player.zoom() },
            "the arrow on, which is a keyboard's" to { player.next() },
            "more reps" to { player.moreReps() }, "fewer reps" to { player.fewerReps() }, "the countdown" to { player.pauseOrResume() },
            "OK of the steppers" to { player.toggleEditing() }, "more weight" to { player.moreWeight() }, "less weight" to { player.lessWeight() },
            "the weight" to { player.weightHint() }, "the weight, held" to { player.askForWeight() },
            "more sets" to { player.moreSets() }, "fewer sets" to { player.fewerSets() },
            "a longer timer" to { player.longerTimer() }, "a shorter timer" to { player.shorterTimer() },
            "Reps" to { player.setMode("reps") }, "Timer" to { player.setMode("time") }, "Done" to { player.done() },
            "another exercise" to { player.open(listOf(timed.id), 0) }, "the same exercise" to { player.open(listOf(gym.id, timed.id), 0) },
            "time" to { rig.clock.advance(3_600_000); player.tick() },
        )
        for ((name, tap) in taps) {
            tap()
            assertSame(state, rig.player.state.value, "after $name the player is another")
            assertSame(typed, rig.keypad.state.value, "after $name the keypad is another")
            assertEquals(stored, rig.storage.map, "$name stored something")
            assertEquals(emptyList(), rig.fx.take(), "after $name")
            assertNull(rig.says(), "after $name")
            assertNull(rig.player.viewer.state.value, "after $name")
        }
        // A list that is none is refused as loudly as ever.
        assertFailsWith<IllegalArgumentException> { player.open(listOf("no-such-exercise"), 0) }
        assertFailsWith<IllegalArgumentException> { player.open(listOf(gym.id), 1) }

        // With the keypad gone, each of them is taken again.
        assertTrue(rig.keypad.cancel())
        player.moreSets()
        assertEquals("4", stored(Js.prop(rig.store.pref(gym.id), "sets")))
        player.weightHint()
        assertEquals("Long-press to type a weight", rig.says())
        player.close()
        assertNull(rig.player.state.value)
    }

    @Test fun itOpensOnlyOverTheSteppersOfAnExerciseWithAWeight() {
        val rig = Rig()
        // Nothing is open.
        rig.player.askForWeight()
        assertNull(rig.keypad.state.value)
        // No steppers.
        rig.player.open(listOf(gym.id, timed.id), 1)
        rig.player.previous()
        rig.player.askForWeight()
        assertNull(rig.keypad.state.value)
        // No weight.
        rig.player.open(listOf(timed.id), 0)
        rig.player.toggleEditing()
        rig.player.askForWeight()
        assertNull(rig.keypad.state.value)
        // The page after the last exercise.
        rig.player.open(listOf(gym.id), 0)
        rig.player.toggleEditing()
        rig.player.done()
        assertTrue(rig.player.state.value!!.finished)
        rig.fx.take()
        rig.player.askForWeight()
        assertNull(rig.keypad.state.value)
        assertEquals(emptyList(), rig.fx.take())
        assertFalse(rig.keypad.key('5') || rig.keypad.erase() || rig.keypad.cancel())
    }

    @Test fun noCountdownRunsUnderIt() {
        val rig = Rig()
        // A gym exercise that is counted by time: its countdown runs until the steppers show, and they are where the weight is.
        rig.set(gym.id) { put("mode", "time"); put("time", 30) }
        rig.player.open(listOf(gym.id, timed.id), 0)
        assertTrue(rig.player.state.value!!.timer!!.running)
        rig.player.askForWeight()
        assertNull(rig.keypad.state.value)
        rig.player.toggleEditing()
        assertNull(rig.player.state.value!!.timer)

        rig.ask().type("45")
        val state = rig.player.state.value
        // However long the number takes, nothing is logged and nothing moves on.
        rig.clock.advance(600_000)
        rig.player.tick()
        assertSame(state, rig.player.state.value)
        assertEquals(emptyList(), rig.store.log())
        rig.keypad.enter()
        assertEquals("45", rig.weight())
        // Its countdown starts from the top when the steppers are put away.
        rig.player.toggleEditing()
        assertEquals(30.0, rig.player.state.value!!.timer!!.remaining)
    }

    @Test fun aLongPressUnderTheFigureShownFullScreenAsksNothing() {
        val rig = Rig()
        rig.player.open(listOf(gym.id), 0)
        rig.player.toggleEditing()
        rig.player.zoom()
        assertNotNull(rig.player.viewer.state.value)
        rig.fx.take()
        rig.player.askForWeight()
        assertNull(rig.keypad.state.value)
        assertEquals(emptyList(), rig.fx.take())
        assertNotNull(rig.player.viewer.state.value)
        // With the figure gone the weight can be pressed again.
        rig.player.viewer.close()
        rig.player.askForWeight()
        assertNotNull(rig.keypad.state.value)
    }

    @Test fun aLongPressThatRunsOutAfterTheViewersWaitFindsTheWeightFree() {
        val rig = Rig()
        rig.player.open(listOf(gym.id), 0)
        rig.player.toggleEditing()
        rig.player.zoom()
        val viewer = rig.player.viewer
        viewer.figure(768.0, 768.0)
        // A single tap on the figure: the viewer goes 300 ms later, when its wait is looked at.
        viewer.down(1, 100.0, 400.0)
        viewer.up(1, 100.0, 400.0)
        val goes = viewer.state.value!!.settlesAt!!
        assertEquals(rig.clock.nowMs() + 300, goes)

        // A moment before, it is still there, and the weight is under it.
        rig.clock.advance(299)
        rig.player.askForWeight()
        assertNull(rig.keypad.state.value)
        assertNotNull(viewer.state.value)
        // At that moment it is gone, whether or not a screen has said that time has passed.
        rig.clock.advance(1)
        rig.player.askForWeight()
        assertNull(viewer.state.value)
        assertEquals(KeypadState("Weight for Pec Deck Fly (kg)", "40", whole = true), rig.keypad.state.value)
    }

    // ————— the count of reps, which is v2's own —————

    /** The player on the gym exercise, and the keypad that a digit of a keyboard has opened over it. */
    private fun reps(first: Char): Rig {
        val rig = Rig()
        rig.player.open(listOf(gym.id, timed.id), 0)
        rig.fx.take()
        assertTrue(rig.player.typeReps(first))
        return rig
    }

    private fun Rig.reps(): String? = stored(Js.prop(store.pref(gym.id), "reps"))

    @Test fun aCountOfRepsHasTwoDigitsAndNoPoint() {
        val rig = reps('1')
        assertEquals(KeypadState("Reps for Pec Deck Fly", "1", whole = false, Asked.REPS), rig.keypad.state.value)
        assertEquals(listOf("kg", "reps"), Asked.entries.map { it.unit }, "the word behind the number")
        assertEquals(listOf("vibrate 8"), rig.fx.take(), "the digit ticks as a key does, and nothing says that it was pressed long")
        assertTrue(rig.keypad.state.value!!.takesDigits)
        assertFalse(rig.keypad.state.value!!.takesPoint)
        assertFalse(rig.keypad.key('.') || rig.keypad.key(','))
        assertEquals("15", rig.type("5").text())
        assertFalse(rig.keypad.state.value!!.takesDigits)
        assertFalse(rig.keypad.key('0'))
        assertTrue(rig.keypad.erase())
        assertEquals("18", rig.type("8").text())
        rig.keypad.enter()
        assertEquals("18", rig.reps())
        assertEquals("18", rig.page().counter.text)
        assertNull(rig.says(), "the page says it, and nothing else does, as after a tap on the buttons beside it")
        // A weight still has three digits and a point after that.
        assertEquals("999.99", rig.apply { player.toggleEditing() }.after("999.99"))
    }

    @Test fun whatCannotBeACountChangesNothing() {
        for (keys in listOf("0", "")) {
            val rig = reps('0')
            assertEquals("0", rig.text())
            if (keys.isEmpty()) assertTrue(rig.keypad.erase())
            rig.keypad.enter()
            assertNull(rig.keypad.state.value)
            assertNull(rig.reps(), "nothing is stored for \"$keys\"")
            assertEquals("30", rig.page().counter.text)
        }
        // A 0 gives way to the digit after it, as in a weight.
        val rig = reps('0').type("7")
        assertEquals("7", rig.text())
        assertTrue(rig.keypad.cancel())
        assertNull(rig.reps())
        // From the smallest to the largest.
        for (n in listOf(1, 9, 10, 99)) {
            val typed = reps(n.toString().first()).type(n.toString().drop(1))
            typed.keypad.enter()
            assertEquals("$n", typed.reps())
        }
    }

    @Test fun aDigitOpensItOnlyOverACountOfReps() {
        val rig = Rig()
        assertFalse(rig.player.typeReps('5'), "no player")
        rig.player.open(listOf(timed.id, gym.id), 0)
        assertFalse(rig.player.typeReps('5'), "a countdown")
        rig.player.done()
        for (key in listOf('.', ',', 'x', ' ', '-', '٣')) assertFalse(rig.player.typeReps(key), "the key $key")
        assertNull(rig.keypad.state.value)

        // Under the figure there is no page to type on, and a figure that has had its single tap is gone in time.
        rig.player.zoom()
        val viewer = rig.player.viewer
        assertFalse(rig.player.typeReps('5'))
        viewer.figure(768.0, 768.0)
        viewer.down(1, 100.0, 400.0)
        viewer.up(1, 100.0, 400.0)
        rig.clock.advance(299)
        assertFalse(rig.player.typeReps('5'))
        rig.clock.advance(1)
        assertTrue(rig.player.typeReps('5'))
        assertNull(viewer.state.value)
        assertFalse(rig.player.typeReps('6'), "it is open, and its keys are its own")
        assertEquals("5", rig.text())

        // While it is open the player takes nothing else, as under a weight.
        val state = rig.player.state.value
        with(rig.player) { done(); next(); previous(); moreReps(); toggleEditing(); setMode("time"); zoom(); close(); askForWeight() }
        assertSame(state, rig.player.state.value)
        assertEquals("Reps for Pec Deck Fly", rig.keypad.state.value!!.title)
        rig.keypad.enter()
        rig.player.done()
        assertEquals(listOf("1", "5", "5", "5"), rig.store.log().map { Js.str(Js.prop(it, "v")) }, "the timed one that was done at once, and three sets of five")
        assertFalse(rig.player.typeReps('5'), "the page after the last")
    }

    // ————— the app around it —————

    @Test fun aKeyboardsKeysAreTheKeypadsWhileItIsOpen() {
        val rig = AppRig()
        val app = rig.start()
        assertSame(app.player.keypad, app.keypad)
        app.grid.open(gym.id)
        app.player.toggleEditing()
        // No keypad: there is nothing to erase and no number for a point. (What a digit does then, and Enter, is in KeyboardTest.)
        for (key in listOf(".", ",", "Backspace", "Delete", "Escape")) assertFalse(app.keyboard(key, alone = true), "the key $key")
        assertNull(app.keypad.state.value)

        app.player.askForWeight()
        for (key in listOf("7", "2", ",", "5")) assertTrue(app.keyboard(key, alone = true), "the key $key")
        assertEquals("72.5", app.keypad.state.value!!.text)
        assertTrue(app.keyboard("Backspace", alone = true))
        assertEquals("72.", app.keypad.state.value!!.text)
        assertTrue(app.keyboard("Delete", alone = true))
        assertEquals("72", app.keypad.state.value!!.text)
        // A key that finds nothing to do says so: Backspace on nothing, a point behind a point.
        assertTrue(app.keyboard("Backspace", alone = true) && app.keyboard("Backspace", alone = true))
        assertEquals("", app.keypad.state.value!!.text)
        assertFalse(app.keyboard("Backspace", alone = true) || app.keyboard("Delete", alone = true))
        for (key in listOf("7", "2", ".")) assertTrue(app.keyboard(key, alone = true))
        assertFalse(app.keyboard(".", alone = true) || app.keyboard(",", alone = true))
        assertTrue(app.keyboard("Backspace", alone = true))
        // Keys that are none of the keypad's, by one character or by name.
        val typed = app.keypad.state.value
        for (key in listOf("x", "-", " ", "", "Shift", "Tab", "ArrowLeft", "F5", "10", "Dead", "Unidentified")) assertFalse(app.keyboard(key, alone = true), "the key \"$key\"")
        assertSame(typed, app.keypad.state.value)
        // A waiting build does not start over a number that is half typed.
        assertFalse(app.quiet())

        assertTrue(app.keyboard("Enter", alone = true))
        assertNull(app.keypad.state.value)
        assertEquals("72", stored(Js.prop(app.store.pref(gym.id), "weight")))
        assertEquals("Weight · 72 kg", app.toast.state.value?.text)
        // That Enter was the keypad's and no other's: nothing is logged, and the exercise stays.
        assertEquals(emptyList(), app.store.log())
        assertEquals(gym.id, app.player.state.value!!.exercise.id)
    }

    @Test fun escapeCancelsTheKeypadAndOtherwiseClosesTheFigureAndNeverThePlayer() {
        val app = AppRig().start()
        app.viewer.window(390.0, 844.0)
        app.grid.open(gym.id)
        app.player.toggleEditing()
        app.player.askForWeight()
        app.keyboard("9", alone = true)
        assertTrue(app.keyboard("Escape", alone = true))
        assertNull(app.keypad.state.value)
        assertNull(Js.prop(app.store.pref(gym.id), "weight"))
        assertNotNull(app.player.state.value)

        // Nothing is over the player: Escape is for nothing, and the player stays, as in the classic app.
        assertFalse(app.keyboard("Escape", alone = true))
        assertNotNull(app.player.state.value)

        app.player.zoom()
        assertNotNull(app.viewer.state.value)
        // No other key closes the figure, and none types anywhere.
        for (key in listOf("Enter", "7", ".", "Backspace", "Delete", " ", "Esc")) assertFalse(app.keyboard(key, alone = true), "the key \"$key\"")
        assertNotNull(app.viewer.state.value)
        assertNull(app.keypad.state.value)
        assertTrue(app.keyboard("Escape", alone = true))
        assertNull(app.viewer.state.value)
        assertNotNull(app.player.state.value)
        assertFalse(app.keyboard("Escape", alone = true))
    }

    @Test fun aKeyThatIsSomebodyElsesIsNotTheKeypadsAndEscapeIsTakenHoweverItWasPressed() {
        val app = AppRig().start()
        app.viewer.window(390.0, 844.0)
        app.grid.open(gym.id)
        app.player.toggleEditing()
        // With no keypad a key that is somebody else's is nobody's here, as any other.
        for (key in listOf("7", "Enter", "Backspace")) assertFalse(app.keyboard(key, alone = false), "the key $key")

        app.player.askForWeight()
        assertTrue(app.keyboard("7", alone = true))
        val typed = app.keypad.state.value
        // Ctrl and 0 set the browser's zoom back, the command key and a digit go to another tab, Enter on a
        // button of the page presses that button: none of it types here, erases or is an OK.
        for (key in listOf("0", "5", ".", ",", "Backspace", "Delete", "Enter", "x")) assertFalse(app.keyboard(key, alone = false), "the key $key")
        assertSame(typed, app.keypad.state.value)
        assertNull(Js.prop(app.store.pref(gym.id), "weight"))
        assertNull(app.toast.state.value)

        // Escape waves the question away whatever is held with it and wherever it is pressed.
        assertTrue(app.keyboard("Escape", alone = false))
        assertNull(app.keypad.state.value)
        assertNull(Js.prop(app.store.pref(gym.id), "weight"))
        assertFalse(app.keyboard("Escape", alone = false))
        assertNotNull(app.player.state.value)

        // And it closes the figure that way, as the classic app's one key does.
        app.player.zoom()
        assertNotNull(app.viewer.state.value)
        for (key in listOf("Enter", "7", " ")) assertFalse(app.keyboard(key, alone = false), "the key \"$key\"")
        assertNotNull(app.viewer.state.value)
        assertTrue(app.keyboard("Escape", alone = false))
        assertNull(app.viewer.state.value)
        assertNotNull(app.player.state.value)
    }

    @Test fun theRoutineGoesOnUnderTheKeypad() {
        val rig = AppRig()
        val app = rig.start()
        app.routine.start("feet")
        val began = app.routine.state.value
        app.grid.open(gym.id)
        app.player.toggleEditing()
        app.player.askForWeight()
        app.keyboard("5", alone = true)
        rig.routineFx.take()

        // Time passes while the number is typed. The classic app's page stands still under the browser's question and
        // chimes late. A chime marks a moment, so here the série keeps its time.
        rig.clock.advance(600_000)
        app.tick()
        assertTrue(app.routine.state.value !== began, "the série stood still under the keypad")
        assertTrue(rig.routineFx.take().any { it.startsWith("chime") }, "no chime under the keypad")
        assertEquals("5", app.keypad.state.value!!.text)
        app.keypad.enter()
        assertEquals("5", stored(Js.prop(app.store.pref(gym.id), "weight")))
    }
}
