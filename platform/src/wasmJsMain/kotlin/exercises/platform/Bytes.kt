@file:OptIn(ExperimentalWasmJsInterop::class)

package exercises.platform

import kotlin.js.ExperimentalWasmJsInterop
import kotlin.js.JsAny

// Bytes on their way between Kotlin and the browser. The two keep them in
// memories of their own, so each byte crosses by itself.

/** The same bytes as the browser has them, in a `Uint8Array`. */
internal fun ByteArray.toJs(): JsAny {
    val there = jsBytes(size)
    for (i in indices) jsPut(there, i, this[i])
    return there
}

/** The bytes of an `Int8Array`, which counts them from -128 to 127 as Kotlin does. */
internal fun JsAny.toBytes(): ByteArray = ByteArray(jsLength(this)) { jsByteAt(this, it) }

private fun jsBytes(size: Int): JsAny = js("new Uint8Array(size)")

private fun jsPut(bytes: JsAny, i: Int, value: Byte): Unit = js("void (bytes[i] = value)")

private fun jsLength(bytes: JsAny): Int = js("bytes.length")

private fun jsByteAt(bytes: JsAny, i: Int): Byte = js("bytes[i]")
