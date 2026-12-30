@file:OptIn(ExperimentalWasmJsInterop::class)

package exercises.platform

import kotlin.js.ExperimentalWasmJsInterop
import kotlin.js.JsAny

/**
 * The shell, as the app sees it. The shell (shell/boot.js) puts one object on
 * the page, `__exv2`, and the app talks to the shell through that object and
 * through nothing else: where the figures and the font are, when the first
 * frame is up, what the Diagnostics screen should know, whether a newer build
 * may start.
 *
 * On a page without that object (a test page) every question gets the answer
 * of a shell that has nothing to say, and nothing is thrown.
 */
object Shell {
    /** The first frame is on the screen: the shell takes its splash away and stops its clock. */
    fun ready(): Unit = jsReady()

    /**
     * One value for the Diagnostics report, under a name. [json] is a JSON
     * value as text: a number, a text in quotes, an object. What is not JSON
     * is kept as the text it is.
     */
    fun report(key: String, json: String): Unit = jsReport(key, json)

    /** File names of the figures, as the release lists them: "pull-up.webp". */
    fun figures(): Set<String> = names(jsNames("figures"))

    /** Where the figures are, relative to the page. */
    fun figureBase(): String = jsText("figureBase", "../img/gen/")

    /**
     * File names of the thumbnails. A thumbnail has the name of its figure.
     * A release from before there were thumbnails lists none.
     */
    fun thumbs(): Set<String> = names(jsNames("thumbs"))

    /** Where the thumbnails are, relative to the page. */
    fun thumbBase(): String = jsText("thumbBase", "../img/thumb/")

    /** The address of the bundled font of a weight (400 or 600), or an empty text. */
    fun fontUrl(weight: Int): String = jsFontUrl(weight)

    /**
     * Hands the shell the question it asks before it starts a newer build
     * under this one: is nothing running? Until the app has answered here,
     * the shell takes the answer to be no and never reloads the page by
     * itself. A function that throws is taken as a no as well.
     */
    fun quiet(isQuiet: () -> Boolean): Unit = jsQuiet(isQuiet)

    /**
     * Asks the browser to keep this site's storage when the device runs
     * short of space. The app asks once there is something to lose.
     */
    fun persist(): Unit = jsPersist()

    /**
     * Something the Diagnostics screen may ask the app to do, by its name:
     * the scroll test of the gate, for one. A tap on the screen's button for
     * it calls [run]. Offered again under the same name, the new one takes
     * the old one's place.
     *
     * @param ask a question the screen puts to the person first, where what
     *   is offered cannot be taken back. Empty for none.
     * @param restart the shell starts the page anew once [run] has returned,
     *   where what was done leaves the running app behind what is stored.
     *   Such a thing is done only while the app says that nothing is running.
     */
    fun offer(name: String, ask: String = "", restart: Boolean = false, run: () -> Unit): Unit = jsOffer(name, ask, restart, run)

    /**
     * The theme chosen in the app, for what the shell draws itself: its bar
     * above the app, and the splash of the next start. "light" and "dark"
     * are choices, and any other word leaves it to the device. The app says
     * it at its start and whenever the choice changes.
     */
    fun look(theme: String): Unit = jsLook(theme)

    /**
     * Milliseconds since the page began to load, with parts of one. The
     * shell's own marks are on this clock ("import", "ready"), so what the
     * app measures of its start can be laid beside them.
     */
    fun sinceStartMs(): Double = jsSinceStart()

    /**
     * The public half of a key that signs, and a signature ([BrowserSecrets]).
     * No browser has the curve that they are made on, so the shell brings a
     * library along for it (shell/sign.js) and loads it when it is first asked
     * for. Null where that cannot be had, and for a key that is none.
     */
    internal fun publicKey(key: ByteArray, done: (ByteArray?) -> Unit): Unit = jsSigning("publicKey", key.toJs(), null) { done(it?.toBytes()) }

    internal fun sign(hash: ByteArray, key: ByteArray, done: (ByteArray?) -> Unit): Unit = jsSigning("sign", hash.toJs(), key.toJs()) { done(it?.toBytes()) }

    private fun names(joined: String): Set<String> = joined.split('|').filterTo(LinkedHashSet()) { it.isNotEmpty() }
}

private fun jsReady(): Unit =
    js("void (globalThis.__exv2 && typeof globalThis.__exv2.ready === 'function' && globalThis.__exv2.ready())")

private fun jsReport(key: String, json: String): Unit =
    js("void (globalThis.__exv2 && typeof globalThis.__exv2.report === 'function' && globalThis.__exv2.report(key, json))")

/** A list of file names of the shell's, joined with "|", which no file name holds. */
private fun jsNames(list: String): String = js(
    """(() => {
        const names = globalThis.__exv2 && globalThis.__exv2[list];
        return Array.isArray(names) ? names.map(String).join('|') : '';
    })()"""
)

private fun jsText(name: String, otherwise: String): String = js(
    """(() => {
        const text = globalThis.__exv2 && globalThis.__exv2[name];
        return typeof text === 'string' && text ? text : otherwise;
    })()"""
)

private fun jsFontUrl(weight: Int): String = js(
    """(() => {
        const fonts = globalThis.__exv2 && globalThis.__exv2.fonts;
        const url = fonts && fonts[weight];
        return typeof url === 'string' ? url : '';
    })()"""
)

private fun jsQuiet(isQuiet: () -> Boolean): Unit =
    js("void (globalThis.__exv2 && (globalThis.__exv2.quiet = () => isQuiet() === true))")

private fun jsPersist(): Unit =
    js("void (globalThis.__exv2 && typeof globalThis.__exv2.persist === 'function' && globalThis.__exv2.persist())")

private fun jsOffer(name: String, ask: String, restart: Boolean, run: () -> Unit): Unit = js(
    """void (globalThis.__exv2 && ((globalThis.__exv2.offers = globalThis.__exv2.offers || {})[name] = Object.assign(() => { run(); }, { ask: ask, restart: restart === true }),
        typeof globalThis.__exv2.changed === 'function' && globalThis.__exv2.changed()))"""
)

private fun jsLook(theme: String): Unit =
    js("void (globalThis.__exv2 && typeof globalThis.__exv2.look === 'function' && globalThis.__exv2.look(theme))")

/** One of the two functions of shell/sign.js, with what it takes. The answer is bytes ([toBytes]) or null, and what `done` does with it is its own affair. */
private fun jsSigning(what: String, a: JsAny, b: JsAny?, done: (JsAny?) -> Unit): Unit = js(
    """void (async () => {
        let bytes = null;
        try {
            const signing = await globalThis.__exv2.signing();
            bytes = Int8Array.from(await signing[what](a, b));
        } catch (none) { /* there are none then */ }
        done(bytes);
    })()"""
)

private fun jsSinceStart(): Double = js("performance.now()")
