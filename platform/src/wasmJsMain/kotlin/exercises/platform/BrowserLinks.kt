@file:OptIn(ExperimentalWasmJsInterop::class)

package exercises.platform

import kotlin.js.ExperimentalWasmJsInterop

/**
 * Links into the app: what stands behind the # of the page's address, as in
 * `…/v2/#ex-pigeon`. What each of them leads to is the core's to say
 * ([exercises.core.Places.follow]).
 */
object BrowserLinks {
    /**
     * Hands [follow] what stands there now, if anything does, and whatever
     * comes to stand there later: an address that is changed by hand, or a
     * link that the device hands to the page that is open already.
     *
     * Where it says that it has followed, the address is written again
     * without the link, on the same entry of the browser's trail. The app
     * goes on from there and the address does not go with it, so a link that
     * stayed would open its exercise once more whenever the page is loaded
     * again, and could not be followed a second time: a browser says nothing
     * of a link that stands there already. One that was not followed stays,
     * and is looked at when the page is next opened.
     */
    fun onLink(follow: (String) -> Boolean): Unit = jsOnLink(follow)
}

private fun jsOnLink(follow: (String) -> Boolean): Unit = js(
    """(() => {
        const look = () => {
            const link = globalThis.location.hash.slice(1);
            if (!link || !follow(link)) return;
            try {
                globalThis.history.replaceState(globalThis.history.state, '', globalThis.location.pathname + globalThis.location.search);
            } catch (e) { /* a browser that refuses leaves the link where it is */ }
        };
        globalThis.addEventListener('hashchange', look);
        look();
    })()"""
)
