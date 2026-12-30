@file:OptIn(ExperimentalWasmJsInterop::class)

package exercises.platform

import exercises.core.Secrets
import kotlin.js.ExperimentalWasmJsInterop
import kotlin.js.JsAny

/**
 * What the sync through relays needs of cryptography. Random numbers, the
 * packing (`CompressionStream`) and the encryption (`crypto.subtle`) are the
 * browser's own. The signatures are not, and come from the shell
 * ([Shell.sign]).
 *
 * Nothing of it is thrown at the app. A browser gives a page no `crypto.subtle`
 * that came over an unprotected connection, except from the device itself. Every
 * question is answered with null then.
 */
object BrowserSecrets : Secrets {
    override fun random(count: Int): ByteArray? = jsRandom(count)?.toBytes()

    override fun seal(plain: ByteArray, key: ByteArray, once: ByteArray, about: ByteArray, done: (ByteArray?) -> Unit): Unit =
        jsSeal(plain.toJs(), key.toJs(), once.toJs(), about.toJs()) { done(it?.toBytes()) }

    override fun open(sealed: ByteArray, key: ByteArray, once: ByteArray, about: ByteArray, done: (ByteArray?) -> Unit): Unit =
        jsOpen(sealed.toJs(), key.toJs(), once.toJs(), about.toJs()) { done(it?.toBytes()) }

    override fun publicKey(key: ByteArray, done: (ByteArray?) -> Unit): Unit = Shell.publicKey(key, done)

    override fun sign(hash: ByteArray, key: ByteArray, done: (ByteArray?) -> Unit): Unit = Shell.sign(hash, key, done)
}

private fun jsRandom(count: Int): JsAny? = js(
    """(() => {
        try { return globalThis.crypto.getRandomValues(new Int8Array(count)); } catch (none) { return null; }
    })()"""
)

/** Packs first and encrypts then: what is encrypted cannot be packed any more. */
private fun jsSeal(plain: JsAny, key: JsAny, once: JsAny, about: JsAny, done: (JsAny?) -> Unit): Unit = js(
    """void (async () => {
        let sealed = null;
        try {
            const packed = await new Response(new Blob([plain]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer();
            const aes = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']);
            sealed = new Int8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: once, additionalData: about }, aes, packed));
        } catch (none) { /* there is none then */ }
        done(sealed);
    })()"""
)

/** The way back. What was changed, or sealed with another key, does not get past the decryption, and so nothing of a stranger's is ever unpacked. */
private fun jsOpen(sealed: JsAny, key: JsAny, once: JsAny, about: JsAny, done: (JsAny?) -> Unit): Unit = js(
    """void (async () => {
        let plain = null;
        try {
            const aes = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['decrypt']);
            const packed = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: once, additionalData: about }, aes, sealed);
            plain = new Int8Array(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
        } catch (none) { /* there is none then */ }
        done(plain);
    })()"""
)
