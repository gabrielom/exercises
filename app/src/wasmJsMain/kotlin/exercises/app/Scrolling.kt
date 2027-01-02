package exercises.app

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.MutatePriority
import androidx.compose.foundation.gestures.BringIntoViewSpec
import androidx.compose.foundation.gestures.LocalBringIntoViewSpec
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.ScrollScope
import androidx.compose.foundation.gestures.ScrollableState
import androidx.compose.foundation.gestures.scrollable
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.input.InputMode
import androidx.compose.ui.platform.LocalInputModeManager

// What scrolls a page besides a finger and the wheel on the page itself: they
// do it from a bar as well, and the app does where it has to show something.
// That a thing was touched is no reason.

/**
 * The scroll of whichever screen shows, for the bars that stand above it and
 * over it. In the classic app they are part of the page: a finger that goes
 * up or down on one of them scrolls it, and so does the wheel. On a canvas a
 * bar hears what lands on it, and the screen beside it nothing of that.
 */
internal class PageScroll : ScrollableState {
    /** The screen's own, while one shows that can be scrolled. */
    var of: ScrollableState? = null

    override suspend fun scroll(scrollPriority: MutatePriority, block: suspend ScrollScope.() -> Unit) {
        of?.scroll(scrollPriority, block)
    }

    override fun dispatchRawDelta(delta: Float): Float = of?.dispatchRawDelta(delta) ?: 0f

    /**
     * Never said to a bar. What can be scrolled takes a finger for itself from
     * its press on while this is true, and a tap on a tab is to count while the
     * screen still glides.
     */
    override val isScrollInProgress: Boolean get() = false

    override val canScrollForward: Boolean get() = of?.canScrollForward == true
    override val canScrollBackward: Boolean get() = of?.canScrollBackward == true
}

/** A screen says what it is scrolled by, for as long as it shows. */
@Composable
internal fun Scrolls(page: PageScroll, by: ScrollableState) {
    DisposableEffect(by) {
        page.of = by
        onDispose { page.of = null }
    }
}

/** A bar that scrolls the screen under it: the content goes with the finger, as it does on the screen itself. */
internal fun Modifier.scrollsThePage(page: PageScroll): Modifier = scrollable(page, Orientation.Vertical, reverseDirection = true)

/**
 * What a page is scrolled for with no finger and no wheel: for what the app
 * asks for, and for what the Tab key has walked to.
 *
 * Compose does it for more than that. On the web it gives the keyboard to
 * whatever is pressed, and a list or a row of words moves until what has just
 * got it stands there whole. So the grid moved under a finger that came down
 * on a tile at the edge, and whoever came back from the player found it
 * somewhere else. A browser leaves a page where it is.
 */
internal class Sight : BringIntoViewSpec {
    private var asked = 0

    /** Whether the keyboard was the last to do something here, and neither a finger nor the mouse since. */
    var walked: () -> Boolean = { false }

    /** Scrolls whatever [place] stands on until [part] of it is in sight. */
    suspend fun bring(place: BringIntoViewRequester, part: Rect) {
        asked++
        try {
            place.bringIntoView(part)
        } finally {
            asked--
        }
    }

    override fun calculateScrollDistance(offset: Float, size: Float, containerSize: Float): Float =
        if (asked > 0 || walked()) super.calculateScrollDistance(offset, size, containerSize) else 0f
}

/** Everything in [content] is scrolled for what [sight] says, and for nothing else. */
@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun ScrolledFor(sight: Sight, content: @Composable () -> Unit) {
    val input = LocalInputModeManager.current
    SideEffect { sight.walked = { input.inputMode == InputMode.Keyboard } }
    CompositionLocalProvider(LocalBringIntoViewSpec provides sight, content = content)
}
