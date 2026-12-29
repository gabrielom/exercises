@file:OptIn(ExperimentalWasmJsInterop::class)

package exercises.platform

import exercises.core.Effects
import exercises.core.Haptics
import exercises.core.Note
import exercises.core.Sound
import exercises.core.WakeLock
import kotlin.js.ExperimentalWasmJsInterop
import kotlin.js.JsAny

/** Sound, vibration and the screen staying on, as this browser has them. */
class BrowserEffects {
    val sound = BrowserSound()
    val haptics = BrowserHaptics()
    val screen = BrowserWakeLock()

    /**
     * What one engine of the core is handed. Sound and vibration are the
     * page's, and every engine gets the same. The wish for the screen to stay
     * on is the engine's own: the routine keeps running while the player is
     * opened and closed, and the player letting go must not let the screen
     * switch off under the routine.
     */
    fun forOneEngine(): Effects = Effects(sound, haptics, screen.holder())
}

// ————— sound —————

/**
 * Chimes: sine tones through Web Audio, with the loudness, the fades and the
 * pauses of the classic app's `chime`.
 *
 * A browser lets a page make sound only once its user has touched it, and
 * some start the sound only inside a touch. A phone also takes the sound
 * away whenever the page leaves the screen, and does not always give it back
 * whole. So there are four parts to this:
 *
 * - [prime] gets the sound ready. Called inside a tap, it works everywhere.
 *   The app calls it where a tap starts something that will chime later.
 * - Once sound has been asked for, it is woken again whenever the browser
 *   has put it to sleep meanwhile: at every later touch or key, and when the
 *   page comes back into view.
 * - A chime that cannot sound within a second is dropped. Sound that is
 *   asleep keeps what it was given and would play it at the next touch,
 *   minutes after the moment it marked.
 * - Sound that says it is running while no time passes in it is stopped and
 *   started again, and the chime is played once more if that helped. Safari
 *   on a phone can come back from the background like that (WebKit bug
 *   263627), and what it was given would sound whenever its clock moved on.
 *
 * Nothing here throws: a device without sound keeps silent.
 */
class BrowserSound : Sound {
    private var context: JsAny? = null
    private var listening = false

    /** For the Diagnostics screen: the chimes asked for since the page started. */
    var chimes = 0
        private set

    /** How many of them were given up because the sound could not play them in time. */
    var dropped = 0
        private set

    /** How often the sound said it was running while its clock stood still. */
    var stuck = 0
        private set

    /** Gets sound ready. True if it is running now. */
    fun prime(): Boolean {
        val ctx = context ?: jsNewContext()?.also { context = it } ?: return false
        if (!listening) {
            listening = true
            jsOnEveryGesture { context?.let(::jsWake) }
            jsOnBackInView { context?.let(::jsWake) }
        }
        jsWake(ctx)
        return jsState(ctx) == "running"
    }

    override fun chime(notes: List<Note>) {
        prime()
        val ctx = context ?: return
        chimes++
        play(ctx, notes, again = false)
    }

    private fun play(ctx: JsAny, notes: List<Note>, again: Boolean) {
        val asked = jsTime(ctx)
        if (asked < 0) return
        var at = asked + 0.02
        val tones = ArrayList<JsAny>(notes.size)
        for (note in notes) {
            jsTone(ctx, note.hertz, note.seconds, PEAK * note.loudness, at)?.let(tones::add)
            at += note.seconds + 0.12
        }
        if (tones.isEmpty()) return
        if (jsState(ctx) != "running") {
            // Not running yet. Most browsers start within a moment of being asked.
            // One that waits for a touch would play these tones at that touch.
            jsLater(GIVE_UP_MS) {
                if (jsState(ctx) != "running") {
                    tones.forEach(::jsSilence)
                    dropped++
                }
            }
            return
        }
        // Running, by its own account. Its clock says whether that is so.
        jsLater(LOOK_AGAIN_MS) {
            if (jsTime(ctx) > asked) return@jsLater
            stuck++
            tones.forEach(::jsSilence)
            jsRestart(ctx)
            if (again) {
                dropped++
                return@jsLater
            }
            jsLater(RESTART_MS) {
                if (jsState(ctx) == "running" && jsTime(ctx) > asked) play(ctx, notes, again = true) else dropped++
            }
        }
    }

    /** "running", "suspended", "interrupted", "closed", or "none" before sound was first asked for or where there is none. */
    fun state(): String = context?.let(::jsState) ?: "none"

    private companion object {
        /** How far a tone of the classic app swells, 1 being as loud as the device goes. A tone of v2's own is softer by its [Note.loudness]. */
        const val PEAK = 0.18

        /** How long a chime may wait for sound that is asleep. */
        const val GIVE_UP_MS = 1000

        /** When to look whether time has passed in sound that says it is running. */
        const val LOOK_AGAIN_MS = 300

        /** How long a stop and start may take. With the look before it, a chime played again starts 0.7 s late. */
        const val RESTART_MS = 400
    }
}

private fun jsNewContext(): JsAny? = js(
    """(() => {
        try {
            const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
            return AC ? new AC() : null;
        } catch (e) { return null; }
    })()"""
)

/**
 * Asks for sound that is not running to run. "suspended" is what every
 * browser calls sound that waits for a touch. "interrupted" is what Safari,
 * and newer Chromium, call sound that the device took away. Chromium refuses
 * the asking for as long as the interruption lasts, and the refusal is taken
 * in silence here. The classic app asks only when it reads "suspended".
 */
private fun jsWake(ctx: JsAny): Unit = js(
    """(() => {
        try {
            if (ctx.state !== 'running' && ctx.state !== 'closed') { const woken = ctx.resume(); if (woken && woken.catch) woken.catch(() => {}); }
        } catch (e) { /* no sound */ }
    })()"""
)

/** Stops the sound and starts it again, which sets a clock that stood still going. */
private fun jsRestart(ctx: JsAny): Unit = js(
    """(() => {
        const start = () => {
            try { const woken = ctx.resume(); if (woken && woken.catch) woken.catch(() => {}); } catch (e) { /* no sound */ }
        };
        try {
            const stopped = ctx.suspend();
            if (stopped && stopped.then) stopped.then(start, start); else start();
        } catch (e) { start(); }
    })()"""
)

private fun jsState(ctx: JsAny): String = js("String(ctx.state || 'none')")

/** The context's own time in seconds, or -1 if it cannot be read. */
private fun jsTime(ctx: JsAny): Double = js(
    """(() => {
        try { const t = ctx.currentTime; return typeof t === 'number' && t >= 0 ? t : -1; } catch (e) { return -1; }
    })()"""
)

/** One tone, as the classic app shapes it. Returns what [jsSilence] needs to take it back. */
private fun jsTone(ctx: JsAny, hertz: Double, seconds: Double, peak: Double, at: Double): JsAny? = js(
    """(() => {
        try {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.frequency.value = hertz;
            osc.type = 'sine';
            gain.gain.setValueAtTime(0.0001, at);
            gain.gain.exponentialRampToValueAtTime(peak, at + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
            osc.connect(gain).connect(ctx.destination);
            osc.start(at);
            osc.stop(at + seconds + 0.02);
            return { osc, gain };
        } catch (e) { return null; }
    })()"""
)

private fun jsSilence(tone: JsAny): Unit = js(
    """(() => {
        try { tone.gain.disconnect(); } catch (e) { /* gone already */ }
        try { tone.osc.stop(); } catch (e) { /* gone already */ }
        try { tone.osc.disconnect(); } catch (e) { /* gone already */ }
    })()"""
)

/**
 * Every touch and every key from now on, before the page itself sees it.
 * These are the events inside which a browser lets a page start sound: a
 * mouse button going down, a finger or a pen coming up, a key.
 */
private fun jsOnEveryGesture(block: () -> Unit): Unit = js(
    """(() => {
        for (const kind of ['pointerdown', 'pointerup', 'touchend', 'keydown']) {
            globalThis.addEventListener(kind, () => { block(); }, { capture: true, passive: true });
        }
    })()"""
)

private fun jsLater(ms: Int, block: () -> Unit): Unit = js("void setTimeout(() => { block(); }, ms)")

// ————— vibration —————

/** Vibration where the device has it. An iPhone has none for a web page, and nothing happens there. */
class BrowserHaptics : Haptics {
    override fun vibrate(pattern: List<Int>) {
        if (pattern.isEmpty()) return
        jsVibrate(pattern.joinToString(","))
    }
}

private fun jsVibrate(pattern: String): Unit = js(
    """(() => {
        try {
            if (globalThis.navigator.vibrate) globalThis.navigator.vibrate(pattern.split(',').map(Number));
        } catch (e) { /* not allowed here */ }
    })()"""
)

// ————— the screen staying on —————

/**
 * Keeps the screen on for as long as some part of the app wants it on.
 *
 * The player and the routine each say when they want the screen on and when
 * they no longer do, and each gets a [holder] of its own for saying it. The
 * screen stays on until the last of them has let go. (The classic app keeps
 * a lock for each of the two, to the same end.)
 *
 * A browser takes its wake lock back whenever the page leaves the screen,
 * and does not hand it out to a page that is not on the screen. So this
 * holds on to the wish and not to the lock: it asks when a holder says so,
 * asks again when the page is back in view or the browser has taken the lock
 * away, and gives the lock back when nobody wants it any more, also if the
 * browser grants it only after that. A lock that the browser has taken back
 * without saying so is found out the next time one is asked for, which is at
 * the latest when the page comes back into view.
 */
class BrowserWakeLock {
    private var wishes = 0
    private val wanted: Boolean get() = wishes > 0
    private var lock: JsAny? = null
    private var grants = 0
    private var asking = false
    private var refusal: String? = null

    init {
        jsOnBackInView { if (wanted) ask() }
    }

    /** One part of the app's own say in whether the screen stays on. */
    fun holder(): WakeLock = Holder()

    private inner class Holder : WakeLock {
        private var wants = false

        override fun acquire() {
            if (!wants) {
                wants = true
                wishes++
            }
            ask()
        }

        override fun release() {
            if (!wants) return
            wants = false
            wishes--
            if (wanted) return
            val held = lock ?: return
            lock = null
            jsGiveBack(held)
        }
    }

    /**
     * For the Diagnostics screen: "held", "off", "unsupported", "asking",
     * "waiting" while the page is out of view, "taken back" where the
     * browser took the lock and did not say so, or "refused (…)" with the
     * browser's word for why.
     */
    fun state(): String {
        val held = lock
        return when {
            !wanted -> "off"
            held != null && !jsReleased(held) -> "held"
            !jsSupported() -> "unsupported"
            asking -> "asking"
            !jsInView() -> "waiting"
            held != null -> "taken back"
            else -> "refused (" + (refusal ?: "no reason given") + ")"
        }
    }

    private fun ask() {
        // A lock that says it has been released is none, whether or not the browser said so when it took it.
        lock?.let { if (jsReleased(it)) lock = null }
        if (lock != null || asking || !jsSupported() || !jsInView()) return
        asking = true
        jsAsk(
            { granted ->
                asking = false
                if (!wanted) {
                    jsGiveBack(granted)
                } else {
                    val mine = ++grants
                    lock = granted
                    refusal = null
                    // The browser took it back: the page left the screen, or the battery is low.
                    jsOnTakenBack(granted) {
                        if (grants == mine && lock != null) {
                            lock = null
                            if (wanted) ask()
                        }
                    }
                }
            },
            { why ->
                asking = false
                refusal = why
            },
        )
    }
}

private fun jsSupported(): Boolean = js("!!(globalThis.navigator.wakeLock && globalThis.navigator.wakeLock.request)")

private fun jsAsk(granted: (JsAny) -> Unit, refused: (String) -> Unit): Unit = js(
    """(() => {
        try {
            globalThis.navigator.wakeLock.request('screen').then(
                lock => { granted(lock); },
                e => { refused(String((e && e.name) || e)); },
            );
        } catch (e) { refused(String((e && e.name) || e)); }
    })()"""
)

private fun jsGiveBack(lock: JsAny): Unit = js(
    """(() => {
        try { const gone = lock.release(); if (gone && gone.catch) gone.catch(() => {}); } catch (e) { /* gone already */ }
    })()"""
)

private fun jsReleased(lock: JsAny): Boolean = js("lock.released === true")

private fun jsOnTakenBack(lock: JsAny, block: () -> Unit): Unit = js(
    """(() => {
        try { lock.addEventListener('release', () => { block(); }, { once: true }); } catch (e) { /* no such event here */ }
    })()"""
)
