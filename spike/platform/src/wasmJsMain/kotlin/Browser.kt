@file:OptIn(ExperimentalWasmJsInterop::class)

package spike.platform

import kotlinx.browser.window
import kotlinx.coroutines.await
import org.khronos.webgl.ArrayBuffer
import org.khronos.webgl.Int8Array
import org.khronos.webgl.toByteArray
import org.w3c.fetch.Response
import kotlin.js.ExperimentalWasmJsInterop
import kotlin.js.JsString
import kotlin.js.Promise

// Everything the spike asks of the browser. The shell (boot.js) puts one object
// on the page, `__exv2`, and the app talks to the shell through it and nothing else.

// ————— the shell —————

/** The first frame is on screen: the shell takes the splash away and stops its clock. */
fun shellReady(): Unit =
    js("globalThis.__exv2 && globalThis.__exv2.ready && globalThis.__exv2.ready()")

/** One measured value for the shell's report. `json` is a JSON value: a number, a string in quotes, an object. */
fun shellReport(key: String, json: String): Unit =
    js("globalThis.__exv2 && globalThis.__exv2.report && globalThis.__exv2.report(key, json)")

private fun jsFigureNames(): String =
    js("((globalThis.__exv2 && globalThis.__exv2.figures) || []).join('|')")

private fun jsFigureBase(): String =
    js("(globalThis.__exv2 && globalThis.__exv2.figureBase) || '../img/gen/'")

private fun jsThumbNames(): String =
    js("((globalThis.__exv2 && globalThis.__exv2.thumbs) || []).join('|')")

private fun jsThumbBase(): String =
    js("(globalThis.__exv2 && globalThis.__exv2.thumbBase) || '../img/thumb/'")

private fun jsFontUrl(weight: Int): String =
    js("((globalThis.__exv2 && globalThis.__exv2.fonts) || {})[weight] || ''")

/** File names of the figures, as release.json lists them. */
fun figureNames(): List<String> = jsFigureNames().split('|').filter { it.isNotEmpty() }

/** Where the figures are, relative to the page. */
fun figureBase(): String = jsFigureBase()

/**
 * File names of the thumbnails, as release.json lists them. A thumbnail has the
 * name of its figure. A release made before there were thumbnails lists none.
 */
fun thumbNames(): Set<String> = jsThumbNames().split('|').filter { it.isNotEmpty() }.toSet()

/** Where the thumbnails are, relative to the page. */
fun thumbBase(): String = jsThumbBase()

/** Address of the bundled font for a weight (400 or 600), or an empty string. */
fun fontUrl(weight: Int): String = jsFontUrl(weight)

/**
 * Hands the shell the question it asks before it starts a newer build under
 * this one: is nothing running? Until the app has answered here, the shell
 * takes the answer to be no and never reloads the page by itself.
 */
fun shellQuiet(isQuiet: () -> Boolean): Unit =
    js("void (globalThis.__exv2 && (globalThis.__exv2.quiet = isQuiet))")

/**
 * Asks the browser to keep this site's storage when the device runs short of
 * space. The app calls it when the first set is logged: from then on there is
 * something to lose.
 */
fun shellPersist(): Unit =
    js("void (globalThis.__exv2 && globalThis.__exv2.persist && globalThis.__exv2.persist())")

// ————— files —————

/** Bytes of a file. Inside the installed app the service worker answers from its own store. */
suspend fun fetchBytes(url: String): ByteArray {
    val response = window.fetch(url).await<Response>()
    if (!response.ok) error("HTTP ${response.status} for $url")
    return Int8Array(response.arrayBuffer().await<ArrayBuffer>()).toByteArray()
}

// ————— input —————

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
fun afterPendingInput(block: () -> Unit): Unit =
    js("void requestAnimationFrame(() => { block(); })")

// ————— time —————

/** Milliseconds since the page started loading, with sub-millisecond steps. */
fun nowMs(): Double = js("performance.now()")

// ————— sound —————

/**
 * Creates or wakes the audio context. Browsers only allow this inside a tap,
 * so the timer calls it when it is started, not when it ends.
 */
fun primeAudio(): Boolean = js(
    """(() => {
        try {
            const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
            if (!AC) return false;
            const ctx = globalThis.__exv2audio || (globalThis.__exv2audio = new AC());
            if (ctx.state === 'suspended') ctx.resume();
            return true;
        } catch (e) { return false; }
    })()"""
)

/** Two short rising tones, like the classic app's end-of-hold chime. */
fun chime(): Boolean = js(
    """(() => {
        try {
            const ctx = globalThis.__exv2audio;
            if (!ctx) return false;
            const t = ctx.currentTime;
            for (const [freq, at] of [[880, 0], [1320, 0.18]]) {
                const osc = ctx.createOscillator(), gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.value = freq;
                gain.gain.setValueAtTime(0.0001, t + at);
                gain.gain.exponentialRampToValueAtTime(0.25, t + at + 0.02);
                gain.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.5);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(t + at);
                osc.stop(t + at + 0.55);
            }
            return ctx.state === 'running';
        } catch (e) { return false; }
    })()"""
)

// ————— screen wake lock —————

private fun jsRequestWakeLock(): Promise<JsString> = js(
    """(async () => {
        try {
            if (!('wakeLock' in navigator)) return 'unsupported';
            globalThis.__exv2lock = await navigator.wakeLock.request('screen');
            return 'held';
        } catch (e) { return 'refused (' + ((e && e.name) || 'error') + ')'; }
    })()"""
)

/** Asks the screen to stay on. Returns "held", "unsupported" or "refused (…)". */
suspend fun requestWakeLock(): String = jsRequestWakeLock().await<JsString>().toString()

fun releaseWakeLock(): Unit = js(
    """(() => {
        const lock = globalThis.__exv2lock;
        globalThis.__exv2lock = null;
        if (lock) lock.release().catch(() => {});
    })()"""
)

// ————— the device —————

/** Physical pixels per CSS pixel. */
fun pixelRatio(): Double = js("globalThis.devicePixelRatio || 1")
