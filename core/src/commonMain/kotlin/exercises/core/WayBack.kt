package exercises.core

/**
 * Something that lies over the screens of the app: the player, and over it
 * the keypad or the figure full screen.
 *
 * @param name what it is, in one word, for a test or a report.
 * @param tapped a tap of the user's brought it on, or has been made on it
 *   since. Only then does it get an entry of the browser's trail
 *   ([WayBack]). The player and the figure come on at a tap. The keypad
 *   comes on at a long press, and says no until a finger has lifted from
 *   one of its keys. A player that a link has opened says no until the page
 *   was touched at all.
 * @param close takes it away again, as its own button does: the cross, or
 *   Cancel.
 */
class Layer(val name: String, val tapped: Boolean = true, val close: () -> Unit) {
    override fun toString(): String = name
}

/**
 * Back, for an app that is one page: the browser's Back button, the gesture
 * a phone has for it, and the swipe from the edge of the screen take away
 * what lies on top, and with nothing on top they are the browser's own
 * again and leave the app. This is v2's own. The classic app does nothing at
 * all with the browser's trail, so its Back leaves the app from wherever it
 * is.
 *
 * A browser goes back along the entries of its trail ([PageHistory]), so the
 * trail is kept as deep as the app: an entry is added when something comes
 * on at a tap, and when the app takes something away by itself, with its own cross or
 * its OK, the browser is asked to go back over that entry, so that the next
 * Back does not land on it and do nothing. Where a browser can tell that
 * such a walk would end outside the page, it is not asked, and the entry is
 * written over instead. Every entry says how deep it is,
 * and that number is all there is to it. Whatever the browser does, a Back
 * that jumps over an entry, a Forward, an address typed by hand, the trail
 * that a page finds when it is opened again, it ends on an entry that says a
 * depth, and the two are brought together from there: the app closes down to
 * a Back that was the user's, and in every other case the trail follows the
 * app. What is on top is asked of the app each time and never kept here, so
 * the two cannot come apart over something that this has missed.
 *
 * An entry is made at a tap and at nothing else, because a browser's Back
 * jumps over the entry from which a page went on with no touch of the
 * user's: Chrome's, until the page is touched again, and Safari's for as long
 * as that entry lives. Whatever comes on at a tap says so then. The keypad
 * comes on at a long press and says so when a finger lifts from its first
 * key ([Keypad.touched]): to a browser a finger has touched the page when
 * it lifts, and not as it comes down. Until then the keypad is on top and
 * is not counted ([Layer.tapped]): the browser stands on the player's
 * entry, a Back closes the keypad and the player together, and nothing
 * that happens meanwhile, such as a walk that lands late, makes its entry.
 * It is the same with the player that a link opens, before anybody has
 * touched the page. It is counted from the first touch on
 * ([PlayerEngine.touched]), and a Back before that leaves the page.
 *
 * Tabs make no entries: Back does not walk through the screens. And the
 * address stays as it is. A link that is followed is taken out of it
 * ([Places.follow]), and where the app has gone from there it does not say.
 *
 * @param over what lies over the screens right now, from the bottom up.
 */
class WayBack(
    private val history: PageHistory,
    private val clock: Clock,
    private val over: () -> List<Layer>,
) {
    companion object {
        /**
         * How long a walk that was asked of the browser is waited for. A
         * browser goes back within a few milliseconds and says so, and a
         * busy one may let a tap through first. One that has not said so
         * after this long is taken to have dropped the wish, as a browser
         * may when the user went somewhere at the same moment.
         *
         * Until then the trail is left alone, and the first walk that the
         * browser reports is taken for the one that was asked for. If it
         * was the user's own Back instead, the walk that was asked for
         * comes after it and is taken for the user's, which closes the
         * same thing: the two come to the same in either order.
         */
        const val WALK_MS = 4000L

        private const val UNKNOWN = -1
    }

    /** How deep the browser's entry is, as far as is known here: [UNKNOWN] until the first look. */
    private var known = UNKNOWN

    /** When the browser was asked to go back, until it says that it has gone somewhere. */
    private var askedAt: Long? = null

    /** A Back is being answered: what closes under it is not news. */
    private var closing = false

    private fun waiting(): Boolean {
        val since = askedAt ?: return false
        val waited = clock.nowMs() - since
        return waited in 0 until WALK_MS
    }

    /**
     * Something came on or went, or may have: the trail is brought into
     * step with what is on top and has been tapped ([Layer.tapped]). Asked
     * for nothing, it does nothing, and it asks the browser nothing while
     * the app is as deep as the browser was last known to be.
     *
     * At the first look of a page that was opened again, the entry it
     * stands on can say that it is deeper than the app, which starts with
     * nothing on top. That entry is then written over and no walk is asked
     * for: nothing navigates at a start.
     */
    fun settle() {
        if (closing || waiting()) return
        // A walk that is no longer waited for is forgotten here, so that a clock which is set back cannot bring it back.
        askedAt = null
        // What no tap has been made on yet is on top of the rest, and gets its entry at its first tap.
        val want = over().count { it.tapped }
        if (want == known) return
        val first = known == UNKNOWN
        var at = history.depth()
        when {
            want > at -> while (at < want && history.push(at + 1)) at += 1
            // Not at a start, and not where the browser says that the entries behind this one are another page's:
            // then the entry is written over, and the app is never walked out of.
            want < at && !first && history.go(want - at) -> askedAt = clock.nowMs()
            want < at -> if (history.mark(want)) at = want
        }
        known = at
    }

    /**
     * The browser has gone to another entry of the trail: its Back or
     * Forward button was pressed, or it did what [settle] asked of it.
     *
     * A walk that was asked for is taken to be this one, and then nothing
     * closes. Otherwise it was the user's: where the entry is less deep than
     * the app, what lies above that depth is closed from the top, each thing
     * as its own button closes it. In every case the trail is then brought
     * into step again, so that a Forward onto an entry of something that is
     * gone is walked back at once.
     */
    fun went() {
        val ours = waiting()
        askedAt = null
        val at = history.depth()
        known = at
        if (!ours) closeDownTo(at)
        settle()
    }

    private fun closeDownTo(depth: Int) {
        closing = true
        try {
            while (true) {
                val open = over()
                if (open.size <= depth) break
                open.last().close()
                // Something that will not go stays, and the trail follows it.
                if (over().size >= open.size) break
            }
        } finally {
            closing = false
        }
    }
}
