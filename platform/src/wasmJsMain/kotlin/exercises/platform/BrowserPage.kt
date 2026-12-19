@file:OptIn(ExperimentalWasmJsInterop::class)

package exercises.platform

import kotlin.js.ExperimentalWasmJsInterop

/**
 * The page's coming and going, for the parts of the app that have to act on
 * it. The routine writes down where it stands when the page leaves the screen
 * or is closed, and wants the screen kept on when the page is back.
 *
 * A phone gives a page no other notice: it stops a page that is out of view
 * without a word, and may end it there.
 */
object BrowserPage {
    /** True while the page is on the screen. */
    fun inView(): Boolean = jsInView()

    /**
     * Calls [away] when the page leaves the screen and when it is closed or
     * left for another page, and [back] when it is on the screen again.
     *
     * The classic app listens for both ways of leaving, and so does this. A
     * page that is closed while it is out of view is told twice, and one that
     * the browser brings back whole may be told twice that it is back: both
     * functions have to bear being called again.
     */
    fun onAwayAndBack(away: () -> Unit, back: () -> Unit) {
        jsOnAway(away)
        jsOnBackInView(back)
    }
}

internal fun jsInView(): Boolean = js("globalThis.document.visibilityState === 'visible'")

/**
 * Whenever the page is on the screen again: it was hidden and is shown, or
 * the browser brought it back as it had left it (from its back and forward
 * cache), which some browsers do without saying that it is visible again.
 */
internal fun jsOnBackInView(block: () -> Unit): Unit = js(
    """(() => {
        const look = () => { if (globalThis.document.visibilityState === 'visible') block(); };
        globalThis.document.addEventListener('visibilitychange', look);
        globalThis.addEventListener('pageshow', e => { if (e && e.persisted) look(); });
    })()"""
)

/** Whenever the page leaves the screen, and whenever it is closed or left for another page. */
private fun jsOnAway(block: () -> Unit): Unit = js(
    """(() => {
        globalThis.document.addEventListener('visibilitychange', () => {
            if (globalThis.document.visibilityState !== 'visible') block();
        });
        globalThis.addEventListener('pagehide', () => { block(); });
    })()"""
)
