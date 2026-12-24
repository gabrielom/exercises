package exercises.core

import exercises.core.fakes.FakeClock
import exercises.core.json.JsonObject
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The image viewer in plain words. That it is the classic app's viewer is
 * what the generated cases are for (family V, DiffReplay): they compare
 * what it keeps and what it shows after every event of every finger. These
 * tests say what it does, so that a change to it is read here first, and
 * they hold what a case reaches rarely or never: a figure that has not
 * arrived, a window lower than the figure, a wait that outlives the viewer.
 *
 * The window of these tests is a phone held upright, 390 by 844. The figure
 * is 768 by 768 in its file, so it fits as 390 by 390 with its middle at
 * 195, 422.
 */
class ViewerTest {
    private class Rig(width: Double = 390.0, height: Double = 844.0) {
        val clock = FakeClock(1_800_000_000_000L)
        val viewer = Viewer(clock).also { it.window(width, height) }
        val exercise = Catalog.byId("pec-deck")!!

        /** Opens the viewer, and the picture arrives. */
        fun open() {
            viewer.open(exercise)
            viewer.figure(768.0, 768.0)
        }

        fun state(): ViewerState = viewer.state.value!!
        fun isOpen(): Boolean = viewer.state.value != null

        fun tap(x: Double, y: Double) {
            viewer.down(1, x, y)
            viewer.up(1, x, y)
        }

        /** Two taps, a tenth of a second apart. */
        fun doubleTap(x: Double, y: Double) {
            tap(x, y)
            clock.advance(100)
            tap(x, y)
        }

        /** Time passes, and the screen says so. */
        fun pass(ms: Long) {
            clock.advance(ms)
            viewer.tick()
        }

        /** Zoomed to two and a half times about the middle, with nothing waiting. */
        fun zoomedIn() {
            open()
            doubleTap(195.0, 422.0)
            clock.advance(1000)
        }

        /** Where the figure stands in a window of this size: left, top, right, bottom. */
        fun edges(windowWidth: Double = 390.0, windowHeight: Double = 844.0): List<Double> {
            val s = state()
            val left = windowWidth / 2 + s.x - s.width * s.scale / 2
            val top = windowHeight / 2 + s.y - s.height * s.scale / 2
            return listOf(left, top, left + s.width * s.scale, top + s.height * s.scale)
        }
    }

    // ————— opening and closing —————

    @Test fun itOpensWithTheFigureAsItFitsInTheMiddle() {
        val rig = Rig()
        assertNull(rig.viewer.state.value)
        rig.open()
        assertEquals(ViewerState(rig.exercise, 390.0, 390.0, scale = 1.0, x = 0.0, y = 0.0, zoomed = false, settlesAt = null), rig.state())
        assertEquals(listOf(0.0, 227.0, 390.0, 617.0), rig.edges())
        assertEquals("img/gen/pec-deck.webp", Catalog.imageFor(rig.state().exercise.id))
    }

    @Test fun aFigureSmallerThanTheWindowIsNotDrawnLarger() {
        val rig = Rig(1920.0, 1080.0)
        rig.open()
        assertEquals(listOf(768.0, 768.0), listOf(rig.state().width, rig.state().height))
        assertEquals(listOf(576.0, 156.0, 1344.0, 924.0), rig.edges(1920.0, 1080.0))
    }

    /**
     * Every figure of the app is square, so the generated cases say nothing
     * of one that is not. A wide one is as wide as the window, a tall one as
     * well while it fits, and one that is taller than that is as high as the
     * window (where the classic app would let it hang out below: see
     * [Viewer]).
     */
    @Test fun aFigureThatIsNotSquareKeepsItsShape() {
        val rig = Rig()
        rig.viewer.open(rig.exercise)
        rig.viewer.figure(1200.0, 600.0)
        assertEquals(listOf(390.0, 195.0), listOf(rig.state().width, rig.state().height))
        assertEquals(listOf(0.0, 324.5, 390.0, 519.5), rig.edges())

        rig.viewer.figure(600.0, 1200.0)
        assertEquals(listOf(390.0, 780.0), listOf(rig.state().width, rig.state().height))
        assertEquals(listOf(0.0, 32.0, 390.0, 812.0), rig.edges())

        rig.viewer.figure(500.0, 2110.0)
        assertEquals(listOf(200.0, 844.0), listOf(rig.state().width, rig.state().height))
        assertEquals(listOf(95.0, 0.0, 295.0, 844.0), rig.edges())
    }

    @Test fun aSingleTapClosesItOnceNoSecondOneHasFollowed() {
        val rig = Rig()
        rig.open()
        val at = rig.clock.now
        rig.tap(100.0, 600.0)
        assertEquals(at + 300, rig.state().settlesAt, "the screen is told when to look again")
        rig.pass(299)
        assertTrue(rig.isOpen(), "closed before the wait was over")
        rig.pass(1)
        assertFalse(rig.isOpen())
    }

    @Test fun theCrossAndEscapeCloseItAtOnceAndEscapeIsForSomethingElseWhileItIsClosed() {
        val rig = Rig()
        assertFalse(rig.viewer.escape(), "Escape with no viewer open is not the viewer's")
        rig.open()
        assertTrue(rig.viewer.escape())
        assertFalse(rig.isOpen())

        rig.zoomedIn()
        rig.viewer.close()
        assertFalse(rig.isOpen())
        // Whatever it was zoomed to, the next figure starts as it fits.
        rig.open()
        assertEquals(listOf(1.0, 0.0, 0.0), listOf(rig.state().scale, rig.state().x, rig.state().y))
    }

    @Test fun aViewerThatIsClosedIsUnderNoFinger() {
        val rig = Rig()
        rig.viewer.down(1, 100.0, 400.0)
        rig.viewer.wheel(true, -90.0, 100.0, 400.0)
        rig.viewer.close()
        rig.viewer.tick()
        assertTrue(rig.viewer.kept().fingers.isEmpty(), "a press on a viewer that is not there was kept")
        assertEquals(1.0, rig.viewer.kept().s)
        assertNull(rig.viewer.state.value)
    }

    // ————— the double tap —————

    @Test fun aSecondTapInTimeZoomsInOnWhatIsUnderTheFingerAndTheNextPairZoomsOut() {
        val rig = Rig()
        rig.open()
        rig.tap(100.0, 400.0)
        rig.clock.advance(299)
        rig.tap(100.0, 400.0)
        // The spot under the finger was 95 left of the middle and 22 above it. It is still under the finger:
        // 195 + 142.5 - 95 * 2.5 = 100, and 422 + 33 - 22 * 2.5 = 400.
        assertEquals(ViewerState(rig.exercise, 390.0, 390.0, scale = 2.5, x = 142.5, y = 33.0, zoomed = true, settlesAt = null), rig.state())

        // The wait of the first tap finds nothing to do.
        rig.pass(1000)
        assertTrue(rig.isOpen())

        rig.doubleTap(300.0, 700.0)
        assertEquals(ViewerState(rig.exercise, 390.0, 390.0, scale = 1.0, x = 0.0, y = 0.0, zoomed = false, settlesAt = null), rig.state())
    }

    @Test fun aThirdTapInARowIsASingleOneAndTheFourthZoomsOut() {
        val rig = Rig()
        rig.open()
        rig.doubleTap(195.0, 422.0)
        // The second tap was used up. The third is the first of a new pair, and a single tap leaves a zoomed figure alone.
        rig.clock.advance(100)
        val third = rig.clock.now
        rig.tap(195.0, 422.0)
        assertEquals(2.5, rig.state().scale, "the third tap was taken for the second of two again")
        assertEquals(third + 300, rig.state().settlesAt)
        rig.clock.advance(100)
        rig.tap(195.0, 422.0)
        assertEquals(1.0, rig.state().scale)
    }

    @Test fun aTapThatComesAMillisecondTooLateFindsTheViewerClosed() {
        val rig = Rig()
        rig.open()
        rig.tap(100.0, 400.0)
        // No tick in between: the screen's own timer is late, and the finger is first. The wait is looked at all the same.
        rig.clock.advance(300)
        rig.viewer.down(1, 100.0, 400.0)
        assertFalse(rig.isOpen(), "the wait had run out before the finger came down")
        assertTrue(rig.viewer.kept().fingers.isEmpty())
        rig.viewer.up(1, 100.0, 400.0)
        assertFalse(rig.isOpen())
    }

    // ————— a wait that is over before the screen has said so —————
    // The classic app's timer comes before the next event. A screen's tick can be late, so that
    // something else reaches the viewer first: whatever it is looks at the wait before it does
    // anything. The generated cases never show this, because they tick at the timer's own moment.

    @Test fun aFingerThatMovesAfterTheWaitFindsTheViewerClosed() {
        val rig = Rig()
        rig.open()
        rig.tap(100.0, 400.0)
        rig.clock.advance(200)
        rig.viewer.down(1, 100.0, 400.0)
        assertTrue(rig.isOpen())
        rig.clock.advance(100)
        rig.viewer.move(1, 110.0, 400.0)
        assertFalse(rig.isOpen(), "the wait had run out before the finger moved")
    }

    @Test fun aFingerThatLiftsAfterTheWaitFindsTheViewerClosedAndIsATapOfItsOwn() {
        val rig = Rig()
        rig.open()
        val at = rig.clock.now
        rig.tap(100.0, 400.0)
        rig.clock.advance(200)
        rig.viewer.down(1, 100.0, 400.0)
        rig.clock.advance(100)
        rig.viewer.up(1, 100.0, 400.0)
        assertFalse(rig.isOpen(), "the wait of the first tap had run out while the finger was down")
        // As in the classic app, the lift is counted as a tap all the same, on a viewer that is gone.
        assertEquals(at + 300, rig.viewer.kept().lastTap)
    }

    @Test fun theWheelThatTurnsAfterTheWaitZoomsNothing() {
        val rig = Rig()
        rig.open()
        rig.tap(100.0, 400.0)
        rig.clock.advance(300)
        rig.viewer.wheel(true, -90.0, 195.0, 422.0)
        assertFalse(rig.isOpen(), "the wheel zoomed a viewer that the wait had closed")
        assertEquals(1.0, rig.viewer.kept().s)
    }

    @Test fun escapeAfterTheWaitIsForSomethingElse() {
        val rig = Rig()
        rig.open()
        rig.tap(100.0, 400.0)
        rig.clock.advance(300)
        // In the classic app the key now closes the player: the viewer was closed a moment before.
        assertFalse(rig.viewer.escape(), "Escape closed a viewer that the wait had closed already")
        assertFalse(rig.isOpen())
    }

    @Test fun aViewerThatIsOpenedAfterTheWaitOfTheOneBeforeStaysOpen() {
        val rig = Rig()
        rig.open()
        rig.tap(100.0, 400.0)
        rig.clock.advance(100)
        rig.viewer.close()
        // The wait runs out on a viewer that is closed, and has nothing to do. Then the figure is tapped again.
        rig.clock.advance(200)
        rig.open()
        assertNull(rig.state().settlesAt, "a wait that was over before the viewer opened is still said to be on")
        rig.viewer.tick()
        assertTrue(rig.isOpen(), "the wait of a tap on the viewer before closed the new one, though it was over before that opened")
    }

    // ————— two fingers —————

    @Test fun twoFingersZoomAboutThePointBetweenThem() {
        val rig = Rig()
        rig.open()
        // A hand's width apart, either side of the figure's middle.
        rig.viewer.down(1, 145.0, 422.0)
        rig.viewer.down(2, 245.0, 422.0)
        // One finger goes to twice the distance. The middle of the figure was between the fingers, and still is: 245.
        rig.viewer.move(2, 345.0, 422.0)
        assertEquals(listOf(2.0, 50.0, 0.0), listOf(rig.state().scale, rig.state().x, rig.state().y))
        assertTrue(rig.state().zoomed)
        // The other goes as far the other way: three times, and the middle is back at 195.
        rig.viewer.move(1, 45.0, 422.0)
        assertEquals(listOf(3.0, 0.0, 0.0), listOf(rig.state().scale, rig.state().x, rig.state().y))

        // No further than five times, and no smaller than it fits.
        rig.viewer.move(2, 2000.0, 422.0)
        assertEquals(5.0, rig.state().scale)
        rig.viewer.move(2, 46.0, 422.0)
        assertEquals(1.0, rig.state().scale)
        assertFalse(rig.state().zoomed)

        // Fingers that have pinched have not tapped.
        rig.viewer.up(1, 45.0, 422.0)
        rig.viewer.up(2, 46.0, 422.0)
        assertNull(rig.state().settlesAt)
        rig.pass(1000)
        assertTrue(rig.isOpen())
    }

    @Test fun aPinchGoesOnFromTheScaleTheFigureHas() {
        val rig = Rig()
        rig.zoomedIn()
        rig.viewer.down(1, 145.0, 422.0)
        rig.viewer.down(2, 245.0, 422.0)
        // A fifth further apart: from two and a half times to three.
        rig.viewer.move(2, 265.0, 422.0)
        assertEquals(3.0, rig.state().scale)
    }

    /**
     * Between as it fits and 1.01 times that, the figure does not count as
     * zoomed: a pinch that ends almost where it began leaves a figure that
     * one finger does not drag and a single tap closes. Only a pinch gets
     * there. The wheel and the double tap go back to exactly 1 from there.
     */
    @Test fun aPinchThatEndsAlmostWhereItBeganLeavesAFigureThatDoesNotCountAsZoomed() {
        val rig = Rig()
        rig.open()
        rig.viewer.down(1, 95.0, 422.0)
        rig.viewer.down(2, 295.0, 422.0)
        rig.viewer.move(2, 296.0, 422.0)
        assertEquals(1.005, rig.state().scale)
        assertFalse(rig.state().zoomed)
        rig.viewer.up(1, 95.0, 422.0)
        rig.viewer.up(2, 296.0, 422.0)

        rig.viewer.down(1, 200.0, 400.0)
        rig.viewer.move(1, 300.0, 400.0)
        assertEquals(0.5, rig.state().x, "one finger dragged a figure that does not count as zoomed")
        rig.viewer.up(1, 300.0, 400.0)
        // The swipe was a tap, as on any figure that fits, and it closes the viewer.
        rig.pass(300)
        assertFalse(rig.isOpen())
    }

    /** A drag begins with a finger that comes down alone. The finger that is left of two or three drags nothing. */
    @Test fun theFingerThatIsLeftOfSeveralDragsNothing() {
        val rig = Rig()
        rig.zoomedIn()
        rig.viewer.down(1, 145.0, 422.0)
        rig.viewer.down(2, 245.0, 422.0)
        rig.viewer.up(2, 245.0, 422.0)
        rig.viewer.move(1, 300.0, 500.0)
        assertEquals(listOf(2.5, 0.0, 0.0), listOf(rig.state().scale, rig.state().x, rig.state().y), "the finger that was left of two dragged the figure")
        rig.viewer.up(1, 300.0, 500.0)

        rig.viewer.down(1, 145.0, 422.0)
        rig.viewer.down(2, 245.0, 422.0)
        rig.viewer.down(3, 200.0, 600.0)
        rig.viewer.up(1, 145.0, 422.0)
        rig.viewer.up(2, 245.0, 422.0)
        rig.viewer.move(3, 300.0, 700.0)
        assertEquals(listOf(2.5, 0.0, 0.0), listOf(rig.state().scale, rig.state().x, rig.state().y), "the finger that was left of three dragged the figure")
    }

    @Test fun aThirdFingerStopsThePinchAndWhenOneLiftsItGoesOnFromTheOldDistance() {
        val rig = Rig()
        rig.open()
        rig.viewer.down(1, 145.0, 422.0)
        rig.viewer.down(2, 245.0, 422.0)
        rig.viewer.down(3, 300.0, 600.0)
        rig.viewer.move(2, 345.0, 422.0)
        assertEquals(1.0, rig.state().scale, "three fingers zoomed")
        // The classic app goes on with the two that are left, from the distance of the two that began: a jump.
        rig.viewer.up(1, 145.0, 422.0)
        rig.viewer.move(3, 300.0, 601.0)
        assertTrue(rig.state().scale > 1.8 && rig.state().scale < 1.9, "the scale is ${rig.state().scale}")
    }

    /**
     * No hand does this: two fingers on the very same spot, and an event
     * that moves neither. They are no distance apart, the classic app
     * divides by that distance, and from there on it has no number for the
     * scale. What its page then does is what happens here.
     */
    @Test fun twoFingersOnOneSpotLeaveNoNumberAndTheFigureWhereItWasDrawnLast() {
        val rig = Rig()
        rig.open()
        rig.viewer.down(1, 100.0, 400.0)
        rig.viewer.down(2, 100.0, 400.0)
        rig.viewer.move(2, 100.0, 400.0)
        assertTrue(rig.viewer.kept().s.isNaN())
        assertEquals(listOf(1.0, 0.0, 0.0), listOf(rig.state().scale, rig.state().x, rig.state().y), "the page keeps the last transform it could read")
        assertFalse(rig.state().zoomed)
        rig.viewer.up(1, 100.0, 400.0)
        rig.viewer.up(2, 100.0, 400.0)

        // A single tap no longer closes it. The cross and Escape still do.
        rig.tap(100.0, 400.0)
        rig.pass(300)
        assertTrue(rig.isOpen())

        // Two double taps put it right: the first has a scale again and no place for it, the second goes back to the start.
        rig.clock.advance(1000)
        rig.doubleTap(100.0, 400.0)
        assertEquals(2.5, rig.viewer.kept().s)
        assertTrue(rig.viewer.kept().x.isNaN())
        assertEquals(1.0, rig.state().scale)
        assertTrue(rig.state().zoomed, "the pointer shows a hand, as on the classic app's page")
        // A finger drags from where the figure is kept, and that is nowhere: the figure does not move.
        rig.viewer.down(1, 100.0, 400.0)
        rig.viewer.move(1, 150.0, 400.0)
        rig.viewer.up(1, 150.0, 400.0)
        assertTrue(rig.viewer.kept().x.isNaN())
        assertEquals(listOf(1.0, 0.0, 0.0), listOf(rig.state().scale, rig.state().x, rig.state().y))
        rig.clock.advance(1000)
        rig.doubleTap(100.0, 400.0)
        assertEquals(listOf(1.0, 0.0, 0.0), listOf(rig.viewer.kept().s, rig.viewer.kept().x, rig.viewer.kept().y))
        assertEquals(ViewerState(rig.exercise, 390.0, 390.0, scale = 1.0, x = 0.0, y = 0.0, zoomed = false, settlesAt = null), rig.state())

        // And a viewer that is closed without a number and opened again starts with all three.
        val again = Rig()
        again.open()
        again.viewer.down(1, 100.0, 400.0)
        again.viewer.down(2, 100.0, 400.0)
        again.viewer.move(2, 100.0, 400.0)
        again.viewer.up(1, 100.0, 400.0)
        again.viewer.up(2, 100.0, 400.0)
        assertTrue(again.viewer.kept().x.isNaN())
        again.viewer.close()
        again.open()
        assertEquals(listOf(1.0, 0.0, 0.0), listOf(again.viewer.kept().s, again.viewer.kept().x, again.viewer.kept().y))
        assertEquals(ViewerState(again.exercise, 390.0, 390.0, scale = 1.0, x = 0.0, y = 0.0, zoomed = false, settlesAt = null), again.state())
    }

    // ————— one finger —————

    @Test fun zoomedOneFingerDragsTheFigureAndNoFurtherThanItsEdge() {
        val rig = Rig()
        rig.zoomedIn()
        rig.viewer.down(1, 200.0, 400.0)
        rig.viewer.move(1, 250.0, 420.0)
        assertEquals(listOf(50.0, 20.0), listOf(rig.state().x, rig.state().y))
        // The figure is as far from where it stood as the finger is from where it came down, however many moves it took.
        rig.viewer.move(1, 260.0, 425.0)
        assertEquals(listOf(60.0, 25.0), listOf(rig.state().x, rig.state().y))
        // Far beyond: the figure's left and upper edges stop at the window's.
        rig.viewer.move(1, 1000.0, 1000.0)
        assertEquals(listOf(292.5, 65.5), listOf(rig.state().x, rig.state().y))
        assertEquals(listOf(0.0, 0.0, 975.0, 975.0), rig.edges())
        // And the other way, its right and lower edges.
        rig.viewer.move(1, -1000.0, -1000.0)
        assertEquals(listOf(-585.0, -131.0, 390.0, 844.0), rig.edges())

        // A finger that has dragged has not tapped.
        rig.viewer.up(1, -1000.0, -1000.0)
        assertNull(rig.state().settlesAt)
    }

    @Test fun aDragOfFourPixelsIsStillATapAndOneOfMoreIsNot() {
        val rig = Rig()
        rig.zoomedIn()
        rig.viewer.down(1, 200.0, 400.0)
        rig.viewer.move(1, 204.0, 396.0)
        assertEquals(listOf(4.0, -4.0), listOf(rig.state().x, rig.state().y), "the figure follows the finger all the same")
        rig.viewer.up(1, 204.0, 396.0)
        assertEquals(rig.clock.now + 300, rig.state().settlesAt)
        // A single tap closes nothing while the figure is zoomed.
        rig.pass(300)
        assertTrue(rig.isOpen())
        assertNull(rig.state().settlesAt)

        rig.viewer.down(1, 200.0, 400.0)
        rig.viewer.move(1, 204.5, 400.0)
        rig.viewer.up(1, 204.5, 400.0)
        assertNull(rig.state().settlesAt, "half a pixel more, and it is a drag")
    }

    @Test fun whileTheFigureFitsOneFingerMovesNothingAndItsLiftIsATap() {
        val rig = Rig()
        rig.open()
        rig.viewer.down(1, 100.0, 100.0)
        rig.viewer.move(1, 300.0, 700.0)
        assertEquals(listOf(1.0, 0.0, 0.0), listOf(rig.state().scale, rig.state().x, rig.state().y))
        rig.viewer.up(1, 300.0, 700.0)
        rig.pass(300)
        assertFalse(rig.isOpen(), "a swipe over a figure that fits is a tap to the classic app, and closes it")
    }

    @Test fun aPointerThatDidNotGoDownOnTheViewerIsNotFollowed() {
        val rig = Rig()
        rig.zoomedIn()
        rig.viewer.move(9, 300.0, 700.0)
        rig.viewer.up(9, 300.0, 700.0)
        assertEquals(listOf(2.5, 0.0, 0.0), listOf(rig.state().scale, rig.state().x, rig.state().y))
        assertNull(rig.state().settlesAt, "a mouse that passes over the viewer tapped it")
    }

    // ————— the wheel —————

    @Test fun theWheelZoomsWithCtrlAboutThePointerAndDoesNothingWithout() {
        val rig = Rig()
        rig.open()
        rig.viewer.wheel(false, -90.0, 100.0, 400.0)
        assertEquals(1.0, rig.state().scale)
        // Half as large again. The figure is still lower than the window, so it stays in the middle from top to bottom.
        rig.viewer.wheel(true, -90.0, 100.0, 400.0)
        assertEquals(ViewerState(rig.exercise, 390.0, 390.0, scale = 1.5, x = 47.5, y = 0.0, zoomed = true, settlesAt = null), rig.state())
        // All the way back in one turn: as it fits, in the middle.
        rig.viewer.wheel(true, 180.0, 300.0, 300.0)
        assertEquals(ViewerState(rig.exercise, 390.0, 390.0, scale = 1.0, x = 0.0, y = 0.0, zoomed = false, settlesAt = null), rig.state())
    }

    /**
     * A figure that is lower than the window stays in the middle from top to
     * bottom: its shift is held between minus nothing and nothing, and of
     * those two JavaScript keeps minus nothing for a figure that would go
     * up. On the classic app's page that is written "0px". A screen is told
     * nothing as well, with no sign to it, so that two states that look the
     * same are the same.
     */
    @Test fun aShiftOfMinusNothingIsShownAsNothing() {
        val rig = Rig()
        rig.open()
        // Zoomed about a spot below the middle, the figure would go up.
        rig.viewer.wheel(true, -90.0, 100.0, 500.0)
        assertEquals(Double.NEGATIVE_INFINITY, 1 / rig.viewer.kept().y, "kept as the classic app keeps it")
        assertEquals(Double.POSITIVE_INFINITY, 1 / rig.state().y, "minus nothing was given to the screen")
        assertEquals(ViewerState(rig.exercise, 390.0, 390.0, scale = 1.5, x = 47.5, y = 0.0, zoomed = true, settlesAt = null), rig.state())

        // And sideways, in a window that is wider than the figure: zoomed about a spot right of the middle, it would go left.
        val wide = Rig(1920.0, 1080.0)
        wide.open()
        wide.viewer.wheel(true, -90.0, 1100.0, 540.0)
        assertEquals(Double.NEGATIVE_INFINITY, 1 / wide.viewer.kept().x, "kept as the classic app keeps it")
        assertEquals(Double.POSITIVE_INFINITY, 1 / wide.state().x, "minus nothing was given to the screen")
        assertEquals(ViewerState(wide.exercise, 768.0, 768.0, scale = 1.5, x = 0.0, y = 0.0, zoomed = true, settlesAt = null), wide.state())
    }

    // ————— the window —————

    /**
     * The one thing that is not the classic app's: see [Viewer]. A phone
     * held sideways is 844 by 390. The classic app lays the figure out 768
     * high in it, and the lower part cannot be brought into view at any
     * zoom. Here it fits as 390 by 390, and every edge can be reached.
     */
    @Test fun inAWindowLowerThanTheFigureItFitsAndAllOfItCanBeReached() {
        val rig = Rig(844.0, 390.0)
        rig.open()
        assertEquals(listOf(390.0, 390.0), listOf(rig.state().width, rig.state().height))
        assertEquals(listOf(227.0, 0.0, 617.0, 390.0), rig.edges(844.0, 390.0))

        rig.doubleTap(422.0, 195.0)
        rig.clock.advance(1000)
        rig.viewer.down(1, 400.0, 200.0)
        rig.viewer.move(1, 400.0, 2000.0)
        assertEquals(0.0, rig.edges(844.0, 390.0)[1], "the upper edge of the figure at the upper edge of the window")
        rig.viewer.move(1, 400.0, -2000.0)
        assertEquals(390.0, rig.edges(844.0, 390.0)[3], "the lower edge of the figure at the lower edge of the window")
    }

    @Test fun aWindowThatChangesFitsTheFigureAnewAndLeavesItWhereItStoodUntilTheNextFinger() {
        val rig = Rig()
        rig.zoomedIn()
        rig.viewer.down(1, 200.0, 400.0)
        rig.viewer.move(1, 1000.0, 400.0)
        rig.viewer.up(1, 1000.0, 400.0)
        assertEquals(292.5, rig.state().x)

        // A smaller window. The figure fits as 320 by 320 now, and the classic app does not look at where it stands.
        rig.viewer.window(320.0, 568.0)
        assertEquals(ViewerState(rig.exercise, 320.0, 320.0, scale = 2.5, x = 292.5, y = 0.0, zoomed = true, settlesAt = null), rig.state())
        // The next finger that moves it brings it back to its edge: (320 * 2.5 - 320) / 2.
        rig.viewer.down(1, 200.0, 400.0)
        rig.viewer.move(1, 201.0, 400.0)
        assertEquals(240.0, rig.state().x)
    }

    @Test fun aFigureThatHasNotArrivedIsNothingByNothingAndTakesNoHarm() {
        val rig = Rig()
        rig.viewer.open(rig.exercise)
        assertEquals(ViewerState(rig.exercise, 0.0, 0.0, scale = 1.0, x = 0.0, y = 0.0, zoomed = false, settlesAt = null), rig.state())
        // Nothing has edges to stop at, so it stays in the middle whatever a finger does.
        rig.doubleTap(100.0, 400.0)
        assertEquals(ViewerState(rig.exercise, 0.0, 0.0, scale = 2.5, x = 0.0, y = 0.0, zoomed = true, settlesAt = null), rig.state())
        rig.viewer.figure(768.0, 768.0)
        assertEquals(ViewerState(rig.exercise, 390.0, 390.0, scale = 2.5, x = 0.0, y = 0.0, zoomed = true, settlesAt = null), rig.state())
    }

    @Test fun theNextPictureIsNothingByNothingAgainUntilItHasArrived() {
        val rig = Rig()
        rig.open()
        assertEquals(390.0, rig.state().width)
        rig.viewer.close()
        val next = Catalog.byId("chest-press")!!
        rig.viewer.open(next)
        assertEquals(ViewerState(next, 0.0, 0.0, scale = 1.0, x = 0.0, y = 0.0, zoomed = false, settlesAt = null), rig.state(), "the picture before was taken for this one")
    }

    // ————— what outlives the viewer —————

    /**
     * The classic app's wait after a tap asks about the viewer as it is 300
     * ms later. A viewer that was closed another way meanwhile and opened
     * again is closed by it.
     */
    @Test fun aWaitOutlivesTheViewerAndClosesTheOneThatWasOpenedAgain() {
        val rig = Rig()
        rig.open()
        val at = rig.clock.now
        rig.tap(100.0, 400.0)
        rig.clock.advance(50)
        assertTrue(rig.viewer.escape())
        rig.clock.advance(50)
        rig.open()
        assertEquals(at + 300, rig.state().settlesAt, "the screen is told of the wait that is still on")
        rig.pass(199)
        assertTrue(rig.isOpen())
        rig.pass(1)
        assertFalse(rig.isOpen())
    }

    @Test fun aTapOnTheViewerThatWasOpenedAgainInTimeIsTakenForTheSecondOfTwo() {
        val rig = Rig()
        rig.open()
        rig.tap(100.0, 400.0)
        rig.clock.advance(50)
        rig.viewer.close()
        rig.clock.advance(50)
        rig.open()
        rig.clock.advance(100)
        rig.tap(195.0, 422.0)
        assertEquals(ViewerState(rig.exercise, 390.0, 390.0, scale = 2.5, x = 0.0, y = 0.0, zoomed = true, settlesAt = null), rig.state())
    }

    /**
     * In a browser the viewer holds on to a finger that went down on it, and
     * hears of it after it has closed. The classic app goes on counting with
     * it, and nothing of that shows: the next figure starts as it fits.
     */
    @Test fun aFingerThatIsStillDownWhenTheViewerClosesIsFollowedToItsEnd() {
        val rig = Rig()
        rig.zoomedIn()
        rig.viewer.down(1, 200.0, 400.0)
        assertTrue(rig.viewer.escape())
        rig.viewer.move(1, 1000.0, 400.0)
        assertEquals(800.0, rig.viewer.kept().x, "with no figure there is no edge to stop at")
        assertNull(rig.viewer.state.value)
        rig.viewer.up(1, 1000.0, 400.0)
        assertTrue(rig.viewer.kept().fingers.isEmpty())
        assertNull(rig.viewer.state.value)

        rig.open()
        assertEquals(ViewerState(rig.exercise, 390.0, 390.0, scale = 1.0, x = 0.0, y = 0.0, zoomed = false, settlesAt = null), rig.state())
    }

    @Test fun twoFingersThatAreStillDownWhenTheViewerClosesZoomNothing() {
        val rig = Rig()
        rig.open()
        rig.viewer.down(1, 145.0, 422.0)
        rig.viewer.down(2, 245.0, 422.0)
        assertTrue(rig.viewer.escape())
        // The classic app's listener ends here with an error, having noted that the fingers moved.
        rig.viewer.move(2, 345.0, 422.0)
        assertEquals(1.0, rig.viewer.kept().s)
        assertTrue(rig.viewer.kept().moved)
        rig.viewer.up(1, 145.0, 422.0)
        rig.viewer.up(2, 345.0, 422.0)
        assertEquals(0L, rig.viewer.kept().lastTap, "fingers that moved tapped")
    }

    /**
     * A keyboard closes the viewer under two fingers, and a mouse opens it
     * again while they are still down. (Fingers alone do not get there: a
     * browser gives no click to a second finger, so no generated case does
     * either.) The classic app's new viewer knows none of the fingers of the
     * one before, and neither a pinch nor a drag.
     */
    @Test fun aViewerThatIsOpenedAgainKnowsNothingOfTheFingersOfTheOneBefore() {
        val rig = Rig()
        rig.zoomedIn()
        rig.viewer.down(1, 145.0, 422.0)
        rig.viewer.down(2, 245.0, 422.0)
        assertTrue(rig.viewer.escape())
        rig.open()
        assertTrue(rig.viewer.kept().fingers.isEmpty(), "the fingers of the viewer before are still kept")
        assertNull(rig.viewer.kept().pinch, "the pinch of the viewer before is still kept")
        // What the two still do is nothing to the new viewer: they zoom nothing, and their lifting is no tap.
        rig.viewer.move(2, 345.0, 422.0)
        rig.viewer.up(2, 345.0, 422.0)
        rig.viewer.up(1, 145.0, 422.0)
        assertEquals(ViewerState(rig.exercise, 390.0, 390.0, scale = 1.0, x = 0.0, y = 0.0, zoomed = false, settlesAt = null), rig.state())

        // The same with one finger, which was dragging.
        val one = Rig()
        one.zoomedIn()
        one.viewer.down(1, 200.0, 400.0)
        assertTrue(one.viewer.escape())
        one.open()
        assertTrue(one.viewer.kept().fingers.isEmpty(), "the finger of the viewer before is still kept")
        assertNull(one.viewer.kept().drag, "the drag of the viewer before is still kept")
        one.viewer.up(1, 200.0, 400.0)
        assertNull(one.state().settlesAt, "the lift of a finger of the viewer before was taken for a tap")
    }

    // ————— in the app —————

    @Test fun aTapOnThePlayersFigureOpensItAndTheAppIsNotQuietMeanwhile() {
        val app = AppRig().start()
        app.viewer.window(390.0, 844.0)
        val (first, second) = Catalog.exercises
        app.player.zoom()
        assertNull(app.viewer.state.value, "the viewer opened with no player to open it from")

        app.player.open(listOf(first.id, second.id), 0)
        app.player.zoom()
        assertEquals(first, app.viewer.state.value?.exercise)
        assertFalse(app.quiet())
        // Whatever becomes of the player under it, a figure that is being looked at is not to be taken away by a new start.
        app.player.close()
        assertFalse(app.quiet(), "quiet with a figure in the viewer")
        app.viewer.close()
        assertTrue(app.quiet())
    }

    @Test fun thePlayerGoesOnUnderTheViewerWhichKeepsTheFigureItWasOpenedWith() {
        val rig = AppRig()
        val app = rig.start()
        app.viewer.window(390.0, 844.0)
        val (first, second) = Catalog.exercises
        app.store.setPref(first.id, JsonObject.build { put("mode", "time"); put("time", 5); put("sets", 1) })
        app.player.open(listOf(first.id, second.id), 0)
        app.player.zoom()
        // The countdown runs out under the viewer, and the player moves on to the next exercise.
        rig.clock.advance(6000)
        app.tick()
        assertEquals(second, app.player.state.value?.exercise)
        assertEquals(first, app.viewer.state.value?.exercise)

        // After the last exercise there is no figure to tap.
        app.viewer.close()
        app.player.done()
        assertTrue(app.player.state.value!!.finished)
        app.player.zoom()
        assertNull(app.viewer.state.value)
    }

    @Test fun theAppsTickLetsTheWaitAfterATapRunOut() {
        val rig = AppRig()
        val app = rig.start()
        app.viewer.window(390.0, 844.0)
        app.player.open(listOf(Catalog.exercises.first().id), 0)
        app.player.zoom()
        app.viewer.down(1, 100.0, 400.0)
        app.viewer.up(1, 100.0, 400.0)
        rig.clock.advance(300)
        app.tick()
        assertNull(app.viewer.state.value)
    }
}
