@file:OptIn(ExperimentalWasmJsInterop::class)

package exercises.platform

import exercises.core.Host
import exercises.core.Look
import kotlin.js.ExperimentalWasmJsInterop

/**
 * What the app runs in, in a browser: the shell (shell/boot.js), which has
 * fetched the running build and fetches the next one beside it. It is the
 * same object on the page that [Shell] talks to, `__exv2`, and the part of it
 * that the app's own Settings ask for.
 *
 * On a page without that object there is no build to speak of, nobody can be
 * asked for a newer one, and the ways out lead nowhere. Where the page is, the
 * browser knows by itself.
 */
object BrowserHost : Host {
    override val version: String get() = jsBuild("release", "version")
    override val build: String get() = jsBuild("release", "id")
    override val address: String get() = jsAddress()

    override fun looked(): Look? = came(jsLooked())
    override fun lookedAt(): Long? = jsLookedAt().takeIf { it > 0 }?.toLong()
    override fun coming(): String? = jsBuild("coming", "id").ifEmpty { null }
    override fun ready(): String? = jsBuild("waiting", "id").ifEmpty { null }

    override fun look(done: (Look) -> Unit): Unit = jsLook { word -> done(came(word) ?: Look.NO_ANSWER) }

    override fun startReady(): Unit = jsDo("startNewer")
    override fun openClassic(): Unit = jsDo("openClassic")
    override fun openDiagnostics(): Unit = jsDo("openDiagnostics")

    override var opensFirst: Boolean
        get() = jsOpensFirst()
        set(on) = jsOpenFirst(on)

    override fun listen(heard: () -> Unit): Unit = jsListen(heard)

    /** The shell's word for what came of a look (`lookForUpdate`), or null for one that says nothing of a build. */
    private fun came(word: String): Look? = when (word) {
        // "older": the server has a build that is behind the running one, which happens while the site is being renewed.
        "current", "older" -> Look.CURRENT
        "waiting" -> Look.READY
        "unreachable", "offline" -> Look.NO_ANSWER
        "failed" -> Look.CUT_SHORT
        else -> null
    }
}

/** A text of one of the shell's builds: "release" is the running one, "coming" and "waiting" are newer. Empty where there is none. */
private fun jsBuild(which: String, what: String): String = js(
    """(() => {
        const build = globalThis.__exv2 && globalThis.__exv2[which];
        const text = build && build[what];
        return typeof text === 'string' ? text : '';
    })()"""
)

/** Where the page is, without what was asked of it and without what stands behind a #. */
private fun jsAddress(): String = js("globalThis.location.origin + globalThis.location.pathname")

private fun jsLooked(): String =
    js("(globalThis.__exv2 && globalThis.__exv2.update ? String(globalThis.__exv2.update.result) : '')")

private fun jsLookedAt(): Double =
    js("(globalThis.__exv2 && globalThis.__exv2.update && Number(globalThis.__exv2.update.at) || 0)")

/** Whatever happens, the answer is one word. What `done` does is its own affair, and is not taken for a missing answer. */
private fun jsLook(done: (String) -> Unit): Unit = js(
    """void new Promise(resolve => { resolve(globalThis.__exv2 && typeof globalThis.__exv2.newer === 'function' ? globalThis.__exv2.newer() : ''); })
        .then(word => { done(String(word)); }, () => { done(''); })"""
)

private fun jsDo(what: String): Unit =
    js("void (globalThis.__exv2 && typeof globalThis.__exv2[what] === 'function' && globalThis.__exv2[what]())")

private fun jsOpensFirst(): Boolean = js("(!!globalThis.__exv2 && globalThis.__exv2.opensFirst === true)")

private fun jsOpenFirst(on: Boolean): Unit = js("void (globalThis.__exv2 && (globalThis.__exv2.opensFirst = on === true))")

private fun jsListen(heard: () -> Unit): Unit =
    js("void (globalThis.__exv2 && globalThis.__exv2.listeners && globalThis.__exv2.listeners.add(() => { heard(); }))")
