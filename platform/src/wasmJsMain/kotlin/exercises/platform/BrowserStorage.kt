@file:OptIn(ExperimentalWasmJsInterop::class)

package exercises.platform

import exercises.core.Storage
import exercises.core.StorageException
import kotlin.js.ExperimentalWasmJsInterop

/**
 * The browser's localStorage, which is where the classic app keeps its data.
 *
 * A browser can refuse any of these calls. With a site's data blocked, even
 * looking at localStorage throws, and a store that is full refuses a write.
 * Whatever is refused comes out as a [StorageException] with the browser's
 * own words in it, and nothing here throws anything else.
 *
 * All sites on one address share one localStorage, so [keys] lists what other
 * apps keep there as well. Which keys are this app's is the core's business:
 * it puts its prefix in front of every key it asks for.
 */
class BrowserStorage : Storage {
    override fun read(key: String): String? {
        val answer = jsRead(key)
        return when {
            answer.isEmpty() -> null
            answer[0] == '=' -> answer.substring(1)
            else -> throw refused("read", key, answer)
        }
    }

    override fun write(key: String, value: String) {
        val answer = jsWrite(key, value)
        if (answer.isNotEmpty()) throw refused("write", key, answer)
    }

    override fun remove(key: String) {
        val answer = jsRemove(key)
        if (answer.isNotEmpty()) throw refused("remove", key, answer)
    }

    override fun keys(): List<String> {
        val count = jsCount()
        if (count < 0) throw StorageException("The browser refused to list what is stored: " + jsWhyNot())
        val keys = ArrayList<String>(count)
        for (i in 0 until count) {
            val answer = jsKeyAt(i)
            // Nothing at this place any more: another tab removed a key meanwhile.
            if (answer.isEmpty()) continue
            if (answer[0] != '=') throw StorageException("The browser refused to list what is stored: " + answer.substring(1))
            keys.add(answer.substring(1))
        }
        return keys
    }

    /**
     * Why this browser keeps nothing for the site, in its own words, or null
     * if it does. To be asked once at the start: an app that cannot read what
     * it stored should say so and not show an empty log.
     */
    fun refusal(): String? = if (jsCount() < 0) jsWhyNot() else null

    private fun refused(what: String, key: String, answer: String) =
        StorageException("The browser refused to $what \"$key\": " + answer.substring(1))
}

// Each answer says in its first character how the call went: "=" and the
// value, nothing at all where there is no value, "!" and the browser's words
// where it refused. A value may be any text, an empty one too, and this way
// none of them is mistaken for a refusal.

private fun jsRead(key: String): String = js(
    """(() => {
        try {
            const value = globalThis.localStorage.getItem(key);
            return value === null ? '' : '=' + value;
        } catch (e) { return '!' + ((e && e.name) || 'Error') + ': ' + ((e && e.message) || e); }
    })()"""
)

private fun jsWrite(key: String, value: String): String = js(
    """(() => {
        try {
            globalThis.localStorage.setItem(key, value);
            return '';
        } catch (e) { return '!' + ((e && e.name) || 'Error') + ': ' + ((e && e.message) || e); }
    })()"""
)

private fun jsRemove(key: String): String = js(
    """(() => {
        try {
            globalThis.localStorage.removeItem(key);
            return '';
        } catch (e) { return '!' + ((e && e.name) || 'Error') + ': ' + ((e && e.message) || e); }
    })()"""
)

/** How many keys there are, or -1 if the browser will not say. */
private fun jsCount(): Int = js(
    """(() => {
        try { return globalThis.localStorage.length | 0; } catch (e) { return -1; }
    })()"""
)

private fun jsKeyAt(index: Int): String = js(
    """(() => {
        try {
            const key = globalThis.localStorage.key(index);
            return key === null ? '' : '=' + key;
        } catch (e) { return '!' + ((e && e.name) || 'Error') + ': ' + ((e && e.message) || e); }
    })()"""
)

private fun jsWhyNot(): String = js(
    """(() => {
        try {
            void globalThis.localStorage.length;
            return 'no reason given';
        } catch (e) { return ((e && e.name) || 'Error') + ': ' + ((e && e.message) || e); }
    })()"""
)
