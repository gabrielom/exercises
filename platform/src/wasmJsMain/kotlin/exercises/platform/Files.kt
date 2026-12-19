@file:OptIn(ExperimentalWasmJsInterop::class)

package exercises.platform

import kotlinx.coroutines.await
import kotlin.js.ExperimentalWasmJsInterop
import kotlin.js.JsAny
import kotlin.js.Promise

/**
 * The files the app shows: a figure, a thumbnail, a font. They are files of
 * the build, at addresses relative to the page ([Shell.figureBase] and the
 * others), and inside the installed app the worker answers for them from the
 * device.
 *
 * A file that cannot be had is no reason to stop: a tile without its picture
 * still logs a set. So nothing is thrown, and what went wrong is kept to be
 * asked for.
 */
object Files {
    /** How many files could not be had since the page started. */
    var failed: Int = 0
        private set

    /** What the last of them failed with: "HTTP 404 for ../img/thumb/x.webp", or the browser's own words. */
    var lastFailure: String? = null
        private set

    /** The bytes of the file at [url], or null where the server has none or could not be reached. */
    suspend fun bytes(url: String): ByteArray? {
        val got = jsFetch(url).await<JsAny?>()
        if (got == null || jsIsText(got)) {
            failed += 1
            lastFailure = (if (got == null) "nothing" else jsText(got)) + " for " + url
            return null
        }
        return ByteArray(jsLength(got)) { jsByteAt(got, it) }
    }
}

/** The file's bytes, each from -128 to 127 as Kotlin counts them, or a text that says why there are none. */
private fun jsFetch(url: String): Promise<JsAny?> = js(
    """(async () => {
        try {
            const response = await fetch(url);
            if (!response.ok) return 'HTTP ' + response.status;
            return new Int8Array(await response.arrayBuffer());
        } catch (e) {
            return String((e && e.message) || e) || 'no answer';
        }
    })()"""
)

private fun jsIsText(value: JsAny): Boolean = js("typeof value === 'string'")

private fun jsText(value: JsAny): String = js("String(value)")

private fun jsLength(bytes: JsAny): Int = js("bytes.length")

private fun jsByteAt(bytes: JsAny, i: Int): Byte = js("bytes[i]")
