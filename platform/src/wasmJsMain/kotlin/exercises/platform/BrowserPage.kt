@file:OptIn(ExperimentalWasmJsInterop::class)

package exercises.platform

import exercises.core.KeyPress
import kotlin.js.ExperimentalWasmJsInterop

/**
 * The page's coming and going, for the parts of the app that have to act on
 * it. The routine writes down where it stands when the page leaves the screen
 * or is closed, and wants the screen kept on when the page is back.
 *
 * A phone gives a page no other notice: it stops a page that is out of view
 * without a word, and may end it there.
 *
 * And what only the page as a whole can say: which keys of a keyboard were
 * pressed on it, how much of its edges the device keeps, how fine its screen
 * is, and whether the person wants motion kept down.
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

    /**
     * How much of the bottom edge the device keeps for itself, in CSS pixels:
     * the bar under a phone's screen that takes it home. The app's page
     * reaches that edge, so what floats above it has to keep clear by this
     * much. It changes when the device is turned.
     *
     * A page cannot read that number. It can give an element that height and
     * measure the element, which is how the classic app does it.
     */
    fun safeBottom(): Int = jsSafeBottom()

    /**
     * How much of the right edge the device keeps for itself, in CSS pixels:
     * the round corners and the camera of a phone that lies on its side. What
     * stands at that edge, the cross of the image viewer, keeps clear by this
     * much. It is measured as [safeBottom] is, and changes with it when the
     * device is turned.
     */
    fun safeRight(): Int = jsSafeRight()

    /**
     * Calls [block] for every key of a keyboard that is pressed on the page,
     * with the browser's own name for the key ("Escape", "Enter", "Backspace",
     * "5", ","), and again and again while the key is held down, which each
     * of those says of itself ([KeyPress.held]).
     *
     * The classic app listens on the window, and so does this: a key is heard
     * wherever on the page it was pressed. Compose hears a key only while its
     * own canvas has the keyboard, and a finger's tap does not give it that.
     * A click of the mouse does, and it leaves the keyboard with the button
     * that was clicked: from then on Compose presses that button once more at
     * every Space and Enter, and shows nobody that it will. So a key that is
     * pressed on the canvas is offered to the app first. One that the app
     * takes, Compose hears nothing of, not of its lift either. One that it
     * does not take is Compose's as before.
     *
     * Where [block] says that the key was the app's, the browser does nothing
     * of its own with it any more: the space bar scrolls no page, "/" and
     * Ctrl with K open no search of the browser's, and an Escape that closes
     * something in the app leaves Safari's window as large as it was. What
     * the app does not take does what it always does.
     *
     * [KeyPress.alone] says that the key is nobody else's. It was pressed without
     * Ctrl, Alt or the command key, which make a shortcut of a key. No link,
     * button or field of the page has the keyboard: those act on a key by
     * themselves. And nothing on the page has said that it dealt with it. The
     * classic app asks none of this of the one key it listens for, so a key
     * is handed on either way and the core says what becomes of it.
     */
    fun onKey(block: (KeyPress) -> Boolean): Unit =
        jsOnKey { key, alone, command, held -> block(KeyPress(key, alone, command, held)) }

    /**
     * How many of the screen's own pixels make one CSS pixel: 2 or 3 on a
     * phone, 1 on a plain monitor, and something between where the page is
     * zoomed.
     */
    fun pixelRatio(): Double = jsPixelRatio()

    /**
     * True where the person has asked the device to keep motion down. What
     * moves on a screen for its own sake is then left out. It is asked each
     * time: the setting can change while the page is open.
     */
    fun reducedMotion(): Boolean = jsReducedMotion()

    /**
     * The words that the browser brings up beside a mouse that rests, and that
     * it draws by itself, as it does for a `title` of the classic app. Null for
     * none.
     *
     * All of the app is one canvas to a browser. It looks for such words after
     * the page has heard of a move of the mouse, on what lies under the mouse
     * and on everything around that. So whoever hears of the mouse says them
     * at once, and they are kept where nothing lies outside of.
     */
    fun says(words: String?): Unit = jsSays(words ?: "")
}

/**
 * Runs [block] once the keys the browser has already delivered are in their
 * field.
 *
 * Compose for the web (1.13) does not put a typed key into its field when the
 * key arrives. It gathers the keys and puts them in at the next animation
 * frame, in a frame callback of its own, and it handles a tap the moment the
 * tap arrives. A tap that follows the keys before that frame reads the field
 * as it was before them. Nobody types and taps within a sixtieth of a second,
 * but a page that stalls for a moment hands over both at once.
 *
 * A browser runs its frame callbacks in the order they were asked for. This
 * one is asked for now, so it runs after the one that holds the keys.
 */
fun afterPendingInput(block: () -> Unit): Unit = jsAtNextFrame(block)

private fun jsAtNextFrame(block: () -> Unit): Unit = js("void requestAnimationFrame(() => { block(); })")

private fun jsSafeBottom(): Int = js(
    """(() => {
        const probe = globalThis.document.createElement('div');
        probe.style.cssText = 'position:fixed;left:0;bottom:0;width:0;visibility:hidden;height:env(safe-area-inset-bottom,0px)';
        globalThis.document.body.appendChild(probe);
        const height = probe.offsetHeight;
        probe.remove();
        return height | 0;
    })()"""
)

private fun jsSafeRight(): Int = js(
    """(() => {
        const probe = globalThis.document.createElement('div');
        probe.style.cssText = 'position:fixed;top:0;right:0;height:0;visibility:hidden;width:env(safe-area-inset-right,0px)';
        globalThis.document.body.appendChild(probe);
        const width = probe.offsetWidth;
        probe.remove();
        return width | 0;
    })()"""
)

/**
 * Every key that goes down on the page. A keydown without a name is not a
 * key: a browser that fills a field in by itself sends such a one. Where the
 * key was pressed is asked of the event's own path, which also sees into what
 * Compose keeps apart from the page for a screen reader.
 *
 * The command key or Ctrl makes a command of a key, and the two together make
 * one of the system's: on a Mac they lock the screen and leave the full
 * screen.
 *
 * There are two listeners, and a key is handed on by one of them. The first
 * hears of a key on its way down to where it was pressed and looks for a
 * canvas there, before that canvas has heard of the key. The second hears of
 * every other key on its way back up, as the classic app does, when whatever
 * it was pressed on has had its say.
 *
 * A key belongs to whoever took it as it went down, until it lifts. The app
 * is told again and again of one that is held, and may have no more use for
 * it: the Enter that closes the player is still down when the grid is all
 * there is. Handed on from there, it would press what was clicked last on the
 * grid, and an Escape would take Safari's window out of its full screen. So
 * once the app has taken a key, the browser and the canvas get nothing of it
 * before it goes down anew. It is known by its place on the keyboard, because
 * its name changes when Shift is let go in between. A Mac does not tell of
 * the lift of a key that is let go while the command key is down, and so it is
 * not the lift that ends it but the next time that it goes down.
 */
private fun jsOnKey(block: (key: String, alone: Boolean, command: Boolean, held: Boolean) -> Boolean): Unit = js(
    """void (() => {
        const ours = new Set();
        const where = e => {
            const path = e && typeof e.composedPath === 'function' ? e.composedPath() : [];
            return path.length ? path[0] : e && e.target;
        };
        const place = e => e.code || e.key;
        const onCanvas = e => { const on = where(e); return !!on && on.tagName === 'CANVAS'; };
        const taken = e => {
            if (!e || typeof e.key !== 'string' || !e.key) return false;
            const on = where(e);
            const theirs = !!(on && typeof on.closest === 'function'
                && on.closest('a[href],button,input,select,textarea,summary,[contenteditable]:not([contenteditable="false"])'));
            const alone = !(e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented || theirs);
            const command = e.ctrlKey !== e.metaKey && !(e.altKey || e.shiftKey || e.defaultPrevented);
            const held = e.repeat === true;
            if (!held) ours.delete(place(e));
            if (block(e.key, alone, command, held)) ours.add(place(e));
            if (!ours.has(place(e))) return false;
            e.preventDefault();
            return true;
        };
        globalThis.addEventListener('keydown', e => { if (onCanvas(e) && taken(e)) e.stopPropagation(); }, true);
        globalThis.addEventListener('keyup', e => { if (e && ours.delete(place(e))) e.stopPropagation(); }, true);
        globalThis.addEventListener('keydown', e => { if (!onCanvas(e)) taken(e); });
    })()"""
)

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

private fun jsPixelRatio(): Double = js(
    """(() => {
        const ratio = Number(globalThis.devicePixelRatio);
        return ratio > 0 ? ratio : 1;
    })()"""
)

private fun jsSays(words: String): Unit = js(
    """void (() => {
        const page = globalThis.document.body;
        if (page.title === words) return;
        if (words) page.title = words;
        else page.removeAttribute('title');
    })()"""
)

private fun jsReducedMotion(): Boolean = js(
    """(() => {
        try {
            return globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches === true;
        } catch (e) {
            return false;
        }
    })()"""
)
