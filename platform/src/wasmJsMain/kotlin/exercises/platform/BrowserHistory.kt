@file:OptIn(ExperimentalWasmJsInterop::class)

package exercises.platform

import exercises.core.PageHistory
import kotlin.js.ExperimentalWasmJsInterop

/**
 * The browser's trail of entries for the page, which its Back button and the
 * gesture a phone has for it walk. The core keeps the trail as deep as the
 * app ([exercises.core.WayBack]) and asks for nothing but this.
 *
 * What an entry says is kept by the browser with the entry, also over a page
 * that is loaded again and a browser that is closed and opened: so it is a
 * format, and a build reads what any earlier build wrote. An entry says
 * `{ exv2: { depth: 2 } }`. Whatever else stands beside those two names is
 * left as it is, and an entry that says anything else is as deep as nothing.
 *
 * The address is never changed: an entry is made and written on under the
 * address the page has.
 *
 * Nothing here throws. A browser refuses an entry to a page that asks too
 * often (Safari after a hundred in half a minute), and then [push] and
 * [mark] say false.
 */
object BrowserHistory : PageHistory {
    /** The deepest an entry may say it is. Nothing of the app lies a hundred deep, so a larger number is not the app's. */
    const val DEEPEST = 99

    override fun depth(): Int = jsDepth(DEEPEST)

    override fun push(depth: Int): Boolean = depth in 1..DEEPEST && jsPush(depth)

    override fun mark(depth: Int): Boolean = depth in 0..DEEPEST && jsMark(depth)

    /**
     * Only back. `history.go(0)` loads the page again, which nothing in the
     * app may do by itself, and a walk forward is nobody's wish.
     *
     * And only within the page, where the browser can say what that is: one
     * that lists its entries (`navigation.entries()`) is not asked for a
     * walk that would end on another page's entry or before the first. No
     * entry of the app's own making lies there, so the core never asks for
     * such a walk while its count is right. This is for when it is not: an
     * app that is walked out of has ended whatever ran in it.
     */
    override fun go(by: Int): Boolean = by < 0 && jsGo(by)

    /**
     * Calls [block] every time the browser has walked its trail within the
     * page: by its own Back and Forward, by a walk that [go] asked for, and
     * when the address was changed by hand to another place on the page.
     * The entry it then stands on is there to be asked ([depth]).
     */
    fun onWent(block: () -> Unit): Unit = jsOnPop(block)
}

private fun jsDepth(deepest: Int): Int = js(
    """(() => {
        try {
            const says = globalThis.history.state;
            const ours = says && typeof says === 'object' ? says.exv2 : null;
            const depth = ours && typeof ours === 'object' ? ours.depth : 0;
            return Number.isInteger(depth) && depth > 0 && depth <= deepest ? depth : 0;
        } catch (e) {
            return 0;
        }
    })()"""
)

/** Asks the entry afterwards what it says: a browser that is asked too often may throw, or do nothing and say nothing. */
private fun jsPush(depth: Int): Boolean = js(
    """(() => {
        try {
            globalThis.history.pushState({ exv2: { depth: depth } }, '');
            const says = globalThis.history.state;
            return !!(says && says.exv2 && says.exv2.depth === depth);
        } catch (e) {
            return false;
        }
    })()"""
)

private fun jsMark(depth: Int): Boolean = js(
    """(() => {
        try {
            const was = globalThis.history.state;
            const says = was && typeof was === 'object' && !Array.isArray(was) ? Object.assign({}, was) : {};
            says.exv2 = Object.assign({}, says.exv2 && typeof says.exv2 === 'object' ? says.exv2 : null, { depth: depth });
            globalThis.history.replaceState(says, '');
            const now = globalThis.history.state;
            return !!(now && now.exv2 && now.exv2.depth === depth);
        } catch (e) {
            return false;
        }
    })()"""
)

private fun jsGo(by: Int): Boolean = js(
    """(() => {
        try {
            const list = globalThis.navigation;
            if (list && list.currentEntry && typeof list.entries === 'function') {
                const to = list.entries()[list.currentEntry.index + by];
                if (!to || to.sameDocument !== true) return false;
            }
            globalThis.history.go(by);
            return true;
        } catch (e) {
            return false;
        }
    })()"""
)

private fun jsOnPop(block: () -> Unit): Unit = js("void globalThis.addEventListener('popstate', () => { block(); })")
