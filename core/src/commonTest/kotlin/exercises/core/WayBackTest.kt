package exercises.core

import exercises.core.fakes.FakeClock
import exercises.core.fakes.FakeHistory
import exercises.core.json.Js
import exercises.core.json.JsonObject
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * Back. The classic app does nothing with the browser's trail, so there is
 * no page of its own to hold this to: what Back does is said here, on a
 * trail that behaves as a browser's does ([FakeHistory]): a new entry at
 * once, a walk only a moment after it was asked for. What a real browser
 * does with the same wishes is held in `tests/v2/platform.spec.cjs`.
 *
 * The generated cases hold one thing more, at every step of every case that
 * runs the whole app: once the browser has walked where it was asked to, it
 * stands on an entry as deep as the app, and its walking has closed nothing
 * (`trailAgrees` in DiffReplay.kt).
 */
class WayBackTest {
    private companion object {
        val gym = Catalog.byId("pec-deck")!!            // 40 kg: a weight to type
        val timed = Catalog.byId("thoracic-rotation")!! // a minute on each side: a countdown from the moment it comes on
    }

    /** The app on a device, with a browser's trail under it. */
    private class Bench {
        val rig = AppRig()
        var app = rig.start().also { it.viewer.window(390.0, 844.0) }
        val trail: FakeHistory get() = rig.history

        /** The player on the gym exercise, with its steppers showing. */
        fun player() {
            app.grid.open(gym.id)
            app.player.toggleEditing()
        }

        /** A tap on the player's figure: the figure full screen. */
        fun figure() {
            app.player.zoom()
            app.viewer.figure(768.0, 768.0)
        }

        /** A long press on the weight: the keypad. */
        fun keypad() = app.player.askForWeight()

        /** Keys of the keypad as a finger presses them: down, which types, and up, which is the touch that a browser counts. */
        fun type(keys: String) {
            for (key in keys) {
                app.keypad.key(key)
                app.keypad.touched()
            }
        }

        fun onTop(): List<String> = app.player.over().map { it.name }

        /** What was asked of the browser since the last look. */
        fun asked(): List<String> = trail.log.toList().also { trail.log.clear() }

        /** The page is opened again: a new app, on what the device kept and on the trail as the browser kept it. */
        fun again() {
            app = rig.start().also { it.viewer.window(390.0, 844.0) }
        }

        fun weight(): String? = Js.prop(app.store.pref(gym.id), "weight")?.let { Js.str(it) }
    }

    // ————— Back takes away what lies on top —————

    @Test fun withNothingOnTopTheBrowserIsAskedNothingAndBackIsItsOwn() {
        val bench = Bench()
        assertEquals(emptyList(), bench.asked(), "a start on an entry that says nothing writes nothing on it")
        assertEquals(listOf<Int?>(null), bench.trail.entries)
        // The tabs make no entries, and neither does a tick on a tile.
        bench.app.screens.show(Screens.HISTORY)
        bench.app.screens.show(Screens.EXERCISES)
        bench.app.grid.tick(gym.id)
        assertEquals(emptyList(), bench.asked())

        bench.trail.back()
        assertTrue(bench.trail.left, "with nothing on top, Back leaves the app as it does in the classic app")
    }

    @Test fun whatComesOnMakesAnEntryAndBackTakesItAwayFromTheTop() {
        val bench = Bench()
        bench.player()
        assertEquals(listOf("push 1"), bench.asked())
        bench.figure()
        assertEquals(listOf("push 2"), bench.asked())
        assertEquals(listOf("player", "figure"), bench.onTop())
        assertEquals(listOf<Int?>(null, 1, 2), bench.trail.entries)

        bench.trail.back()
        assertEquals(listOf("player"), bench.onTop(), "Back closes the figure and leaves the player")
        assertNull(bench.app.viewer.state.value)
        assertNotNull(bench.app.player.state.value)
        bench.trail.back()
        assertEquals(emptyList(), bench.onTop(), "and the next Back closes the player")
        assertNull(bench.app.player.state.value)
        assertEquals(emptyList(), bench.asked(), "the browser went there by itself: it is asked for nothing more")
        assertFalse(bench.trail.left)
        assertTrue(bench.app.quiet())

        bench.trail.back()
        assertTrue(bench.trail.left, "and the one after that is the browser's own")
    }

    @Test fun backOverTheKeypadIsCancel() {
        val bench = Bench()
        bench.player()
        bench.keypad()
        assertEquals(listOf("player", "keypad"), bench.onTop())
        assertEquals(listOf("push 1"), bench.asked(), "a long press is no tap to a browser, and the keypad makes no entry yet")
        assertTrue(bench.app.keypad.key('7'))
        assertEquals(emptyList(), bench.asked(), "and a finger that comes down on a key has not touched the page either")
        bench.app.keypad.touched()
        assertEquals(listOf("push 2"), bench.asked(), "the lift of that finger is the end of a tap, and makes it")
        bench.type("2")
        assertEquals("72", bench.app.keypad.state.value?.text)
        bench.rig.playerFx.take()

        bench.trail.back()
        assertEquals(listOf("player"), bench.onTop())
        assertNull(bench.app.keypad.state.value)
        assertNull(bench.weight(), "nothing was stored: Back is Cancel and not OK")
        assertNull(bench.app.toast.state.value)
        assertEquals(emptyList(), bench.rig.playerFx.take(), "and it is no key: the device does not tick")
        // The player is usable again, which it is not under a keypad.
        bench.app.player.moreWeight()
        assertEquals("41", bench.weight())
    }

    @Test fun aBackBeforeTheKeypadsFirstKeyClosesThePlayerWithIt() {
        val bench = Bench()
        bench.player()
        bench.keypad()
        bench.asked()
        bench.trail.back()
        assertEquals(emptyList(), bench.onTop(), "the browser stood on the player's entry")
        assertNull(bench.app.keypad.state.value)
        assertNull(bench.app.player.state.value)
        assertFalse(bench.trail.left)
        assertEquals(emptyList(), bench.asked())

        // Answered before any key, the keypad never had an entry, and nothing is walked back over.
        bench.player()
        bench.keypad()
        bench.asked()
        bench.app.keypad.enter()
        assertEquals(listOf("player"), bench.onTop())
        bench.keypad()
        assertTrue(bench.app.keypad.cancel())
        assertEquals(emptyList(), bench.asked())
        assertEquals(1, bench.trail.at)

        // A key that the keypad does not take is a tap as well, once the finger has lifted. And so is a key of a
        // keyboard, as it goes down.
        bench.keypad()
        assertFalse(bench.app.keypad.key('x'))
        assertEquals(emptyList(), bench.asked())
        bench.app.keypad.touched()
        assertEquals(listOf("push 2"), bench.asked())
        assertTrue(bench.app.keypad.cancel())
        bench.trail.land()
        bench.keypad()
        bench.asked()
        assertTrue(bench.app.keyboard("Backspace", alone = true))
        assertEquals(listOf("push 2"), bench.asked())
        bench.trail.back()
        assertEquals(listOf("player"), bench.onTop())
        bench.keypad()
        assertTrue(bench.app.keyboard("5", alone = true))
        assertEquals(listOf("push 2"), bench.asked())
        bench.trail.back()
        assertEquals(listOf("player"), bench.onTop())
    }

    @Test fun aKeypadThatADigitOfAKeyboardHasOpenedIsCountedFromThatDigit() {
        val bench = Bench()
        bench.app.grid.open(gym.id)
        assertEquals(listOf("push 1"), bench.asked())
        assertTrue(bench.app.keyboard("1", alone = true))
        assertEquals(listOf("player", "keypad"), bench.onTop())
        assertEquals(listOf("push 2"), bench.asked(), "a key is a touch as it goes down")
        assertTrue(bench.app.keyboard("2", alone = true))
        assertEquals(emptyList(), bench.asked())
        bench.trail.back()
        assertEquals(listOf("player"), bench.onTop())
        assertNull(Js.prop(bench.app.store.pref(gym.id), "reps"), "Back is Cancel")
    }

    @Test fun backOverARunningCountdownClosesThePlayerAsItsCrossDoes() {
        val bench = Bench()
        bench.app.grid.open(timed.id)
        assertTrue(bench.app.running(), "the countdown of a timed exercise runs from the moment it comes on")
        assertEquals(listOf("wake"), bench.rig.playerFx.take())
        bench.rig.clock.advance(5_000)
        bench.app.tick()

        bench.trail.back()
        assertNull(bench.app.player.state.value)
        assertFalse(bench.app.running())
        assertEquals(listOf("sleep"), bench.rig.playerFx.take(), "the screen may switch off again, as after the cross")
        assertEquals("[]", bench.rig.mine("log") ?: "[]", "and nothing was logged")
        assertTrue(bench.app.quiet())
    }

    // ————— what the app closes by itself —————

    @Test fun whatTheAppClosesByItselfIsWalkedBackOverSoThatNoBackLandsOnIt() {
        // The figure's cross, Escape, and the wait after a single tap on the figure.
        val ways = listOf<Pair<String, (Bench) -> Unit>>(
            "the cross" to { it.app.viewer.close() },
            "Escape" to { assertTrue(it.app.keyboard("Escape", alone = true)) },
            "a single tap, 300 ms later" to {
                it.app.viewer.down(1, 100.0, 600.0)
                it.app.viewer.up(1, 100.0, 600.0)
                it.rig.clock.advance(300)
                it.app.tick()
            },
        )
        for ((name, close) in ways) {
            val bench = Bench()
            bench.player()
            bench.figure()
            bench.asked()
            close(bench)
            assertEquals(listOf("player"), bench.onTop(), name)
            assertEquals(listOf("go -1"), bench.asked(), "$name: the browser is asked to walk back over the figure's entry")
            assertEquals(2, bench.trail.at, "$name: which it does a moment later")
            assertEquals(1, bench.trail.land())
            assertEquals(1, bench.trail.at)
            assertEquals(listOf("player"), bench.onTop(), "$name: that walk is the app's own and closes nothing")
            assertEquals(emptyList(), bench.asked())

            bench.trail.back()
            assertEquals(emptyList(), bench.onTop(), "$name: the next Back closes the player, and is not lost on an entry of a figure that is gone")
            assertFalse(bench.trail.left)
        }
    }

    @Test fun okOnTheKeypadAndThePlayersCrossAreWalkedBackOverTheSameWay() {
        val bench = Bench()
        bench.player()
        bench.keypad()
        bench.asked()
        bench.type("72")
        bench.app.keypad.enter()
        assertEquals("72", bench.weight())
        assertEquals(listOf("push 2", "go -1"), bench.asked())
        bench.trail.land()
        assertEquals(listOf("player"), bench.onTop())
        assertEquals("72", bench.weight())

        // Cancel, by its button.
        bench.keypad()
        bench.type("5")
        assertEquals(listOf("push 2"), bench.asked())
        assertTrue(bench.app.keypad.cancel())
        assertEquals(listOf("go -1"), bench.asked())
        bench.trail.land()
        assertEquals("72", bench.weight())

        // The player's cross.
        bench.app.player.close()
        assertEquals(listOf("go -1"), bench.asked())
        bench.trail.land()
        assertEquals(0, bench.trail.at)
        assertEquals(emptyList(), bench.onTop())
        assertEquals(emptyList(), bench.asked())
        bench.trail.back()
        assertTrue(bench.trail.left, "with the player closed by its cross, Back is the browser's own again at once")
    }

    @Test fun aPlayerThatClosesUnderItsFigureLeavesTheFigureToBack() {
        val bench = Bench()
        bench.player()
        bench.figure()
        bench.asked()
        // No screen sends this, because the figure covers the player's cross. The core takes it, so the trail has to follow.
        bench.app.player.close()
        assertEquals(listOf("figure"), bench.onTop())
        assertEquals(listOf("go -1"), bench.asked())
        bench.trail.land()
        bench.trail.back()
        assertEquals(emptyList(), bench.onTop())
        assertNull(bench.app.viewer.state.value)
        assertFalse(bench.trail.left)
    }

    @Test fun nothingIsAskedOfTheBrowserWhileNothingComesOnOrGoes() {
        val bench = Bench()
        bench.player()
        bench.figure()
        bench.asked()
        // The figure is moved and zoomed, and time passes over it.
        bench.app.viewer.down(1, 100.0, 400.0); bench.app.viewer.down(2, 200.0, 400.0)
        bench.app.viewer.move(2, 300.0, 400.0)
        bench.app.viewer.up(2, 300.0, 400.0); bench.app.viewer.up(1, 100.0, 400.0)
        bench.app.viewer.wheel(true, -120.0, 195.0, 422.0)
        bench.rig.clock.advance(1_000); bench.app.tick()
        assertEquals(listOf("player", "figure"), bench.onTop())
        bench.app.viewer.close()
        bench.trail.land()
        assertEquals(listOf("go -1"), bench.asked())

        // The steppers, the next exercise and the one before, a countdown that runs out and brings the next one on.
        val p = bench.app.player
        p.moreReps(); p.fewerSets(); p.lessWeight(); p.weightHint(); p.setMode("time"); p.setMode("reps"); p.toggleEditing()
        p.done(); p.done(); p.previous()
        bench.app.grid.open(timed.id)
        repeat(300) { bench.rig.clock.advance(250); bench.app.tick() }
        assertNotNull(p.state.value)
        assertEquals(listOf("player"), bench.onTop())
        assertEquals(emptyList(), bench.asked(), "one entry for the player, whatever it shows")
        assertEquals(1, bench.trail.at)

        // And the keys of the keypad after its first: the lift from each is a tap that says so, and the browser is
        // not even asked where it stands, because the app is as deep as it was last known to be.
        bench.player()
        bench.keypad()
        bench.type("7")
        assertEquals(listOf("push 2"), bench.asked())
        val looks = bench.trail.looks
        bench.type("25.5")
        bench.app.keypad.erase(); bench.app.keypad.touched()
        bench.type("x5")
        assertEquals("725.5", bench.app.keypad.state.value?.text)
        assertEquals(emptyList(), bench.asked())
        assertEquals(looks, bench.trail.looks, "the browser's entry is not read at every key")
    }

    @Test fun aFingerThatComesDownOnAKeyMakesNoEntryAndItsLiftDoes() {
        val bench = Bench()
        bench.player()
        bench.keypad()
        bench.asked()
        // The finger that pressed long lifts over the keypad. That is no touch of a key, and the keypad is not counted for it.
        bench.app.keypad.touched()
        assertEquals(emptyList(), bench.asked())
        // Two thumbs: a second key comes down before the first finger lifts. Both are typed, and the browser is asked nothing.
        assertTrue(bench.app.keypad.key('7') && bench.app.keypad.key('2'))
        assertEquals("72", bench.app.keypad.state.value?.text)
        assertEquals(emptyList(), bench.asked())
        assertEquals(1, bench.trail.at)
        // The first lift makes the entry, and the second finds it made.
        bench.app.keypad.touched()
        assertEquals(listOf("push 2"), bench.asked())
        bench.app.keypad.touched()
        assertEquals(emptyList(), bench.asked())
        bench.trail.back()
        assertEquals(listOf("player"), bench.onTop())

        // A Back between a first key's coming down and its lift finds the browser on the player's entry, and closes both.
        val early = Bench()
        early.player()
        early.keypad()
        early.asked()
        assertTrue(early.app.keypad.key('7'))
        early.trail.back()
        assertEquals(emptyList(), early.onTop())
        // The finger lifts over what is left, and nothing is there to count.
        early.app.keypad.touched()
        assertEquals(emptyList(), early.asked())
        assertEquals(0, early.trail.at)

        // The key that erases is a key like the others, and so is one that is not taken.
        for (press in listOf<(Keypad) -> Unit>({ it.erase() }, { it.key('x') })) {
            val other = Bench()
            other.player()
            other.keypad()
            other.asked()
            press(other.app.keypad)
            assertEquals(emptyList(), other.asked())
            other.app.keypad.touched()
            assertEquals(listOf("push 2"), other.asked())
        }
        // And so is the key that erases where nothing is left to erase.
        val empty = Bench()
        empty.app.store.setPref(gym.id, JsonObject.build { put("weight", "") })
        empty.player()
        empty.keypad()
        assertEquals("", empty.app.keypad.state.value?.text)
        empty.asked()
        assertFalse(empty.app.keypad.erase())
        empty.app.keypad.touched()
        assertEquals(listOf("push 2"), empty.asked())

        // A keypad that comes on again starts anew. A finger came down on a key, OK was tapped with another before it
        // lifted, and the weight was pressed long again: the lift of that first finger is no touch of the new keypad.
        val again = Bench()
        again.player()
        again.keypad()
        assertTrue(again.app.keypad.key('7'))
        again.app.keypad.enter()
        assertEquals("7", again.weight())
        again.keypad()
        again.asked()
        again.app.keypad.touched()
        assertEquals(emptyList(), again.asked())
        assertEquals(1, again.trail.at)
        // Its own first key counts as any first key does.
        again.type("5")
        assertEquals(listOf("push 2"), again.asked())
    }

    // ————— a walk that has not happened yet —————

    @Test fun somethingThatComesOnBeforeTheWalkHasHappenedGetsItsEntryAfterIt() {
        val bench = Bench()
        bench.player()
        bench.figure()
        bench.asked()
        bench.app.viewer.close()
        // The browser has not walked yet, and the weight is pressed long and a digit tapped.
        bench.keypad()
        bench.type("5")
        assertEquals(listOf("player", "keypad"), bench.onTop())
        assertEquals(listOf("go -1"), bench.asked(), "no entry is made while the browser still has a walk to do: it would land in the wrong place")
        bench.trail.land()
        assertEquals(listOf("push 2"), bench.asked(), "it is made when the walk has happened")
        assertEquals(listOf<Int?>(null, 1, 2), bench.trail.entries)
        assertEquals(listOf("player", "keypad"), bench.onTop())
        bench.trail.back()
        assertEquals(listOf("player"), bench.onTop())
    }

    @Test fun moreThatGoesBeforeTheWalkHasHappenedIsWalkedBackOverAfterIt() {
        val bench = Bench()
        bench.player()
        bench.figure()
        bench.asked()
        bench.app.viewer.close()
        bench.app.player.close()
        assertEquals(listOf("go -1"), bench.asked(), "one walk at a time: a second one on top of the first could leave the app")
        // The first walk happens, the app hears of it and asks for the rest, and that happens too.
        assertEquals(2, bench.trail.land())
        assertEquals(listOf("go -1"), bench.asked())
        assertEquals(0, bench.trail.at)
        assertFalse(bench.trail.left)
        assertEquals(emptyList(), bench.onTop())
    }

    @Test fun aBackOfTheUsersAndAWalkOfTheAppsComeToTheSameInEitherOrder() {
        for (usersFirst in listOf(true, false)) {
            val bench = Bench()
            bench.player()
            bench.figure()
            bench.app.viewer.close()
            // The figure closed by its cross, and at that moment Back was pressed as well.
            if (usersFirst) {
                bench.trail.back()
                assertEquals(listOf("player"), bench.onTop(), "the first walk the browser reports is taken for the one that was asked for")
                bench.trail.land()
            } else {
                bench.trail.land()
                bench.trail.back()
            }
            assertEquals(emptyList(), bench.onTop(), "the user's first: $usersFirst")
            assertEquals(0, bench.trail.at)
            assertFalse(bench.trail.left)
        }
    }

    @Test fun aWalkThatTheBrowserDroppedIsGivenUpAfterAWhile() {
        // Nothing else happens: the entry of the figure stays, and one Back is lost on it.
        var bench = Bench()
        bench.player(); bench.figure()
        bench.app.viewer.close()
        bench.trail.drop()
        bench.rig.clock.advance(WayBack.WALK_MS)
        bench.trail.back()
        assertEquals(listOf("player"), bench.onTop(), "a Back that lands on the figure's old entry closes nothing")
        bench.trail.back()
        assertEquals(emptyList(), bench.onTop(), "and the next one closes the player")
        assertFalse(bench.trail.left)

        // The figure is opened again after that while: its old entry serves it, and Back closes it.
        bench = Bench()
        bench.player(); bench.figure()
        bench.app.viewer.close()
        bench.trail.drop()
        bench.rig.clock.advance(WayBack.WALK_MS)
        bench.asked()
        bench.figure()
        assertEquals(emptyList(), bench.asked(), "the browser stands on an entry as deep as the app: nothing to ask")
        // The wish that was given up is forgotten with that look. A clock that is set back to the moment after it
        // was made does not bring it back: the Back that follows is the user's, and closes the figure.
        bench.rig.clock.advance(-WayBack.WALK_MS + 1)
        bench.trail.back()
        assertEquals(listOf("player"), bench.onTop())

        // Opened again before that while is over: the trail is left alone, the first Back is taken for the walk
        // that was asked for and closes nothing, and the figure gets its entry then. The second Back closes it.
        bench = Bench()
        bench.player(); bench.figure()
        bench.app.viewer.close()
        bench.trail.drop()
        bench.rig.clock.advance(WayBack.WALK_MS - 1)
        bench.asked()
        bench.figure()
        assertEquals(emptyList(), bench.asked())
        bench.trail.back()
        assertEquals(listOf("player", "figure"), bench.onTop())
        assertEquals(listOf("push 2"), bench.asked())
        bench.trail.back()
        assertEquals(listOf("player"), bench.onTop())
    }

    @Test fun aWalkThatHappensAfterItWasGivenUpIsTakenForTheUsers() {
        // With nothing new on top that changes nothing.
        var bench = Bench()
        bench.player(); bench.figure()
        bench.app.viewer.close()
        bench.rig.clock.advance(WayBack.WALK_MS)
        bench.trail.land()
        assertEquals(listOf("player"), bench.onTop())
        assertEquals(1, bench.trail.at)

        // With a keypad opened meanwhile, it closes the keypad: the price of not waiting for ever. A browser that
        // takes four seconds over one step back has stood still for as long, and the keypad's Cancel was all it cost.
        bench = Bench()
        bench.player(); bench.figure()
        bench.app.viewer.close()
        bench.rig.clock.advance(WayBack.WALK_MS)
        bench.keypad()
        assertEquals(listOf("player", "keypad"), bench.onTop())
        bench.trail.land()
        assertEquals(listOf("player"), bench.onTop())
        assertEquals(1, bench.trail.at)
    }

    @Test fun aClockThatIsSetBackDoesNotLeaveTheTrailWaitingForEver() {
        val bench = Bench()
        bench.player(); bench.figure()
        bench.app.viewer.close()
        bench.trail.drop()
        bench.rig.clock.advance(-3_600_000)
        bench.app.player.close()
        assertEquals(listOf("push 1", "push 2", "go -1", "go -2"), bench.asked(), "the walk asked for an hour from now is not waited for")
        bench.trail.land()
        assertEquals(0, bench.trail.at)
        assertFalse(bench.trail.left)
    }

    // ————— what else a browser does —————

    @Test fun forwardOntoAnEntryOfSomethingThatIsGoneIsWalkedBackAtOnce() {
        val bench = Bench()
        bench.player()
        bench.trail.back()
        bench.asked()
        bench.trail.forward()
        assertEquals(emptyList(), bench.onTop(), "Forward opens nothing: what the player showed is not kept")
        assertEquals(listOf("go -1"), bench.asked())
        bench.trail.land()
        assertEquals(0, bench.trail.at)
        // And the entry is used again when the player comes on.
        bench.player()
        assertEquals(listOf("push 1"), bench.asked())
        assertEquals(listOf<Int?>(null, 1), bench.trail.entries)
    }

    @Test fun aPageThatIsOpenedAgainWritesOverTheEntryItStandsOnAndWalksNowhere() {
        val bench = Bench()
        bench.player()
        bench.figure()
        bench.asked()
        // Loaded again with the figure showing. The browser keeps the trail, and the app starts with nothing on top.
        bench.again()
        assertEquals(emptyList(), bench.onTop())
        assertEquals(listOf("mark 0"), bench.asked(), "nothing navigates at a start")
        assertEquals(0, bench.trail.asked)
        assertEquals(listOf<Int?>(null, 1, 0), bench.trail.entries)

        bench.player()
        assertEquals(listOf("push 1"), bench.asked())
        bench.trail.back()
        assertEquals(emptyList(), bench.onTop(), "Back closes the player of this visit")
        // Behind it lies the trail of the visit before. One Back is lost there, and the app walks on to where the trail began.
        bench.trail.back()
        assertEquals(listOf("go -1"), bench.asked())
        bench.trail.land()
        assertEquals(0, bench.trail.at)
        assertFalse(bench.trail.left)
        bench.trail.back()
        assertTrue(bench.trail.left)
    }

    @Test fun afterAStartOnADeeperEntryWhatComesOnGetsAnEntryOfItsOwn() {
        // Loaded again with the player showing, and the player is opened again: the app is as deep as the entry
        // said before the start wrote over it. What counts is what the entry says now.
        val bench = Bench()
        bench.player()
        bench.asked()
        bench.again()
        assertEquals(listOf("mark 0"), bench.asked())
        bench.player()
        assertEquals(listOf("push 1"), bench.asked())
        assertEquals(listOf<Int?>(null, 0, 1), bench.trail.entries)
        bench.trail.back()
        assertEquals(emptyList(), bench.onTop())
        assertEquals(1, bench.trail.at)
    }

    @Test fun anAddressTypedByHandIsAnEntryThatSaysNothingAndTheAppClosesDownToIt() {
        val bench = Bench()
        bench.player()
        bench.asked()
        bench.trail.typed()
        assertEquals(emptyList(), bench.onTop())
        assertEquals(emptyList(), bench.asked())
        // Back from there lands on the player's old entry, and is walked on.
        bench.trail.back()
        assertEquals(listOf("go -1"), bench.asked())
        bench.trail.land()
        assertEquals(0, bench.trail.at)
    }

    @Test fun aBackThatJumpsOverAnEntryClosesEverythingAboveWhereItLands() {
        // Safari's Back jumps over an entry from which the page went on with no touch of the user's, and so does
        // Chrome's. No screen opens the figure by itself. If one did, the player's entry would be such a one:
        val bench = Bench()
        bench.trail.jumps = true
        bench.player()
        bench.trail.touched = false
        bench.figure()
        bench.trail.touched = true
        assertTrue(bench.trail.jumpsOver(1))
        bench.trail.back()
        assertEquals(emptyList(), bench.onTop(), "nothing is left hanging: the app closes down to where the browser landed")
        assertEquals(0, bench.trail.at)
        assertEquals(0, bench.trail.asked)

        // And it stays one for as long as it is there: a figure opened at a tap afterwards is closed with its player too.
        val poisoned = Bench()
        poisoned.trail.jumps = true
        poisoned.player()
        poisoned.trail.touched = false
        poisoned.figure()
        poisoned.trail.touched = true
        poisoned.app.viewer.close()
        poisoned.trail.land()
        poisoned.figure()
        poisoned.trail.back()
        assertEquals(emptyList(), poisoned.onTop())
        // Until the player is closed and opened again, which makes its entry anew.
        poisoned.player()
        poisoned.figure()
        assertFalse(poisoned.trail.jumpsOver(1))
        poisoned.trail.back()
        assertEquals(listOf("player"), poisoned.onTop())
    }

    @Test fun aWalkThatLandsUnderAKeypadThatNoFingerHasLiftedFromMakesNoEntryForIt() {
        val bench = Bench()
        bench.trail.jumps = true
        bench.player()
        bench.figure()
        bench.asked()
        // The figure's cross is tapped, and the browser takes its time over the walk back.
        bench.app.viewer.close()
        assertEquals(listOf("go -1"), bench.asked())
        // Meanwhile the weight is pressed long. The finger is down and has touched nothing yet, as a browser sees it.
        bench.trail.touched = false
        bench.keypad()
        assertEquals(listOf("player", "keypad"), bench.onTop())
        // The walk lands. That is no tap of the user's, and the keypad gets no entry for it.
        bench.trail.land()
        assertEquals(emptyList(), bench.asked(), "an entry made now would be one the browser does not trust")
        assertEquals(1, bench.trail.at)
        assertEquals(listOf("player", "keypad"), bench.onTop())
        // And nothing else that brings the trail into step makes it either.
        bench.app.wayBack.settle()
        bench.rig.clock.advance(WayBack.WALK_MS + 1)
        bench.app.wayBack.settle()
        assertEquals(emptyList(), bench.asked())
        // A key, as its finger lifts.
        bench.trail.touched = true
        bench.type("5")
        assertEquals(listOf("push 2"), bench.asked())
        assertFalse(bench.trail.jumpsOver(1), "the player's entry is one the browser walks onto")

        // The same after a keypad that was typed on: OK, and the weight is pressed long again before the browser has
        // walked back from the first one's entry. The second one has not been tapped, whatever the first one was.
        bench.app.keypad.enter()
        assertEquals(listOf("go -1"), bench.asked())
        bench.trail.touched = false
        bench.keypad()
        bench.trail.land()
        assertEquals(emptyList(), bench.asked())
        assertEquals(1, bench.trail.at)
        bench.trail.touched = true
        bench.type("6")
        assertEquals(listOf("push 2"), bench.asked())
        bench.trail.back()
        assertEquals(listOf("player"), bench.onTop())
    }

    @Test fun theKeypadMakesItsEntryAtATapSoThatNoBackJumpsOverThePlayer() {
        val bench = Bench()
        bench.trail.jumps = true
        bench.player()
        // The long press: the finger is down and has not been a tap, and the last tap is a while ago.
        bench.trail.touched = false
        bench.keypad()
        assertEquals(listOf("push 1"), bench.asked())
        // A finger comes down on a digit, which types it. To a browser that finger has not touched the page yet:
        // an entry made now would have the player's jumped over.
        assertTrue(bench.app.keypad.key('7'))
        assertEquals("7", bench.app.keypad.state.value?.text)
        assertEquals(emptyList(), bench.asked())
        // It lifts, which is the touch, and the keypad is told.
        bench.trail.touched = true
        bench.app.keypad.touched()
        assertEquals(listOf("push 2"), bench.asked())
        assertFalse(bench.trail.jumpsOver(1), "the player's entry is one the browser walks onto")
        bench.trail.back()
        assertEquals(listOf("player"), bench.onTop())
        // And the figure afterwards closes by itself as well.
        bench.figure()
        bench.trail.back()
        assertEquals(listOf("player"), bench.onTop())
    }

    @Test fun aTileThatWasPressedSoLongThatItWasNoTapStillClosesOnBackInAnAppFromTheHomeScreen() {
        // The entry the page was opened on is the one jumped over then. With no page before it in the browser's list,
        // Safari lands on it all the same.
        val bench = Bench()
        bench.trail.jumps = true
        bench.trail.touched = false
        bench.player()
        bench.trail.touched = true
        assertTrue(bench.trail.jumpsOver(0))
        bench.trail.back()
        assertEquals(emptyList(), bench.onTop())
        assertFalse(bench.trail.left)

        // In a browser's tab that came from another page, that Back leaves the app, as it does with no entry at all.
        val tab = Bench()
        tab.trail.jumps = true
        tab.trail.before = 1
        tab.trail.touched = false
        tab.player()
        tab.trail.back()
        assertTrue(tab.trail.left)
    }

    @Test fun aBrowserThatRefusesAnEntryIsAskedAgainWhenTheNextThingComesOn() {
        val bench = Bench()
        bench.trail.refuses = 1
        bench.player()
        assertNotNull(bench.app.player.state.value, "the player opens all the same")
        assertEquals(listOf("push 1"), bench.asked())
        assertEquals(listOf<Int?>(null), bench.trail.entries)
        bench.figure()
        assertEquals(listOf("push 1", "push 2"), bench.asked(), "both entries are made when the figure comes on")
        bench.trail.back()
        bench.trail.back()
        assertEquals(emptyList(), bench.onTop())
        assertFalse(bench.trail.left)

        // An entry that could not be written over at a start: the trail is walked back when something comes on.
        bench.player(); bench.figure()
        bench.trail.refuses = 1
        bench.asked()
        bench.again()
        assertEquals(listOf("mark 0"), bench.asked())
        assertEquals(2, bench.trail.depth())
        bench.player()
        assertEquals(listOf("go -1"), bench.asked())
        bench.trail.land()
        assertEquals(listOf("player"), bench.onTop())
        assertEquals(1, bench.trail.at)
        bench.trail.back()
        assertEquals(emptyList(), bench.onTop())
    }

    @Test fun whereTheBrowserKnowsThatAWalkWouldEndOutsideThePageTheEntryIsWrittenOver() {
        // An entry that says it is two deep, with nothing of this page behind it: what a browser may leave of a trail
        // that it cut short. The start could not write over it, and the browser can say which entries are the page's.
        val bench = Bench()
        bench.trail.knowsItsPage = true
        bench.trail.entries[0] = 2
        bench.trail.refuses = 1
        bench.again()
        assertEquals(listOf("mark 0"), bench.asked())
        assertEquals(2, bench.trail.depth())
        bench.player()
        assertEquals(listOf("go -1", "mark 1"), bench.asked(), "a walk back from here would leave the app: it is not asked for")
        assertEquals(0, bench.trail.asked)
        assertEquals(listOf<Int?>(1), bench.trail.entries)
        // The player is open on an entry that says so, and with nothing behind it Back is the browser's own.
        bench.app.player.close()
        assertEquals(listOf("go -1", "mark 0"), bench.asked())
        assertFalse(bench.trail.left)
    }

    @Test fun anAppWithNoTrailWorksAsItDidAndIsAskedNothing() {
        val rig = AppRig()
        val app = App(rig.storage, rig.clock, rig.device, rig.playerFx.effects, rig.routineFx.effects)
        app.viewer.window(390.0, 844.0)
        app.grid.open(gym.id)
        app.player.toggleEditing()
        app.player.zoom()
        app.viewer.close()
        app.player.askForWeight()
        assertTrue(app.keypad.cancel())
        app.player.close()
        assertTrue(app.quiet())
        assertEquals(emptyList(), rig.history.log)
    }

    // ————— the rule by itself, over things that are not the app's —————

    /** Things that lie over one another by name, and a trail under them. */
    private class Layers {
        val trail = FakeHistory()
        val clock = FakeClock(1_000_000)
        val open = ArrayList<String>()
        val stuck = HashSet<String>()
        val closed = ArrayList<String>()

        /** What came on with no tap of the user's, and has not been tapped since. */
        val untapped = HashSet<String>()
        val way: WayBack = WayBack(trail, clock) {
            open.map { name -> Layer(name, tapped = name !in untapped) { if (name !in stuck) off(name, itself = false) } }
        }

        init {
            trail.went = { way.went() }
            way.settle()
        }

        fun on(name: String) {
            open += name
            way.settle()
        }

        fun off(name: String, itself: Boolean = true) {
            open.remove(name)
            if (!itself) closed += name
            way.settle()
        }
    }

    @Test fun aBackThatLandsSeveralEntriesDownClosesFromTheTop() {
        val layers = Layers()
        for (name in listOf("a", "b", "c")) layers.on(name)
        assertEquals(listOf<Int?>(null, 1, 2, 3), layers.trail.entries)
        layers.trail.log.clear()
        layers.trail.typed()
        assertEquals(listOf("c", "b", "a"), layers.closed)
        assertEquals(emptyList(), layers.trail.log, "and nothing is asked of the browser while they close")
    }

    @Test fun severalThingsThatGoAtOnceAreOneWalk() {
        val layers = Layers()
        for (name in listOf("a", "b", "c")) layers.on(name)
        layers.trail.log.clear()
        layers.open.clear()
        layers.way.settle()
        assertEquals(listOf("go -3"), layers.trail.log)
        layers.trail.land()
        assertEquals(0, layers.trail.at)
        assertFalse(layers.trail.left)
    }

    @Test fun somethingThatWillNotCloseStaysAndTheTrailFollowsIt() {
        val layers = Layers()
        layers.on("a"); layers.on("b")
        layers.stuck += "b"
        layers.trail.log.clear()
        layers.trail.back()
        assertEquals(listOf("a", "b"), layers.open)
        assertEquals(listOf("push 2"), layers.trail.log, "the entry is made again, once")
        assertEquals(2, layers.trail.depth())
        // What lies under something that will not close is not closed either: a Back that jumps to the bottom leaves both.
        layers.trail.log.clear()
        layers.trail.typed()
        assertEquals(listOf("a", "b"), layers.open)
        assertEquals(emptyList(), layers.closed)
        assertEquals(2, layers.trail.depth())
    }

    @Test fun whatNoTapHasBeenMadeOnIsOnTopWithoutAnEntryUntilItsFirstTap() {
        val layers = Layers()
        layers.trail.jumps = true
        layers.on("a")
        layers.trail.log.clear()
        // "b" comes on with no tap of the user's. Whatever brings the trail into step meanwhile makes no entry for it.
        layers.trail.touched = false
        layers.untapped += "b"
        layers.on("b")
        layers.way.settle()
        assertEquals(emptyList(), layers.trail.log)
        assertEquals(1, layers.trail.at)
        assertEquals(1, layers.trail.depth())
        // Its first tap, and it says so.
        layers.trail.touched = true
        layers.untapped -= "b"
        layers.way.settle()
        assertEquals(listOf("push 2"), layers.trail.log)
        assertFalse(layers.trail.jumpsOver(1))
        // From here on a Back closes it alone.
        layers.trail.back()
        assertEquals(listOf("a"), layers.open)
        assertEquals(listOf("b"), layers.closed)
    }

    @Test fun aBackUnderSomethingThatHasNoEntryYetClosesItWithWhatLiesUnderIt() {
        val layers = Layers()
        layers.on("a")
        layers.untapped += "b"
        layers.on("b")
        layers.trail.log.clear()
        layers.trail.back()
        assertEquals(emptyList(), layers.open)
        assertEquals(listOf("b", "a"), layers.closed, "from the top, each as its own button closes it")
        assertEquals(emptyList(), layers.trail.log)
        assertFalse(layers.trail.left)
    }

    @Test fun onAnEntryThatIsDeeperThanWhatHasBeenTappedTheBrowserIsWalkedBack() {
        val layers = Layers()
        layers.on("a"); layers.on("b")
        layers.off("b")
        layers.trail.land()
        assertEquals(1, layers.trail.at)
        layers.trail.log.clear()
        // "b" comes on again with no tap, and the user goes Forward, onto the entry that the "b" before left ahead.
        layers.untapped += "b"
        layers.on("b")
        layers.trail.forward()
        assertEquals(2, layers.trail.at)
        assertEquals(listOf("a", "b"), layers.open, "nothing closes: the entry is as deep as what is on top")
        assertEquals(listOf("go -1"), layers.trail.log, "and the browser is walked back to the entry of what has been tapped")
        layers.trail.land()
        assertEquals(1, layers.trail.at)
        assertEquals(listOf("a", "b"), layers.open)
        // A Back from that entry instead closes what is on top, and only that.
        val other = Layers()
        other.on("a"); other.on("b")
        other.off("b")
        other.trail.land()
        other.untapped += "b"
        other.on("b")
        other.trail.forward()
        other.trail.drop()
        other.clock.advance(WayBack.WALK_MS + 1)
        other.trail.log.clear()
        other.trail.back()
        assertEquals(listOf("a"), other.open)
        assertEquals(listOf("b"), other.closed)
        assertEquals(emptyList(), other.trail.log)
    }

    @Test fun whatIsOnTopAtAStartGetsItsEntries() {
        // Nothing of the app is on top at a start yet. A routine that is taken up again will be.
        val trail = FakeHistory()
        val way = WayBack(trail, FakeClock()) { listOf(Layer("a") {}, Layer("b") {}) }
        way.settle()
        assertEquals(listOf("push 1", "push 2"), trail.log)
        // And on an entry of the visit before that is deeper still, the entry is written over.
        val deep = FakeHistory()
        repeat(3) { deep.push(it + 1) }
        deep.log.clear()
        WayBack(deep, FakeClock()) { listOf(Layer("a") {}) }.settle()
        assertEquals(listOf("mark 1"), deep.log)
        assertEquals(0, deep.asked)
    }
}
