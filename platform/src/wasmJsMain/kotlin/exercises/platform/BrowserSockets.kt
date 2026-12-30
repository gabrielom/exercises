@file:OptIn(ExperimentalWasmJsInterop::class)

package exercises.platform

import exercises.core.Socket
import exercises.core.Sockets
import kotlin.js.ExperimentalWasmJsInterop
import kotlin.js.JsAny

/**
 * Lines to servers that stay open, through the browser's `WebSocket`: the way
 * to the relays. Which of them can be called is for the page's policy to say
 * (`connect-src` in shell/index.html). It has to name `wss:` as a whole,
 * because the user can put any relay on the list.
 */
object BrowserSockets : Sockets {
    /**
     * The page's policy lets the app call a relay. An app that may not is
     * better told so than left to find out: it has no way to the relays then
     * and says nothing of them.
     */
    fun mayCall(): Boolean = jsMayCall()

    override fun open(address: String, opened: () -> Unit, heard: (text: String) -> Unit, closed: (why: String) -> Unit): Socket {
        val line = jsLine(address, opened, heard, closed)
        return object : Socket {
            override fun send(text: String) = jsSay(line, text)
            override fun close() = jsHangUp(line)
        }
    }
}

private fun jsMayCall(): Boolean = js(
    """(() => {
        const policy = globalThis.document.querySelector('meta[http-equiv="Content-Security-Policy"]');
        const asked = /(?:^|;)\s*connect-src\s([^;]*)/.exec(policy ? policy.content : '');
        return !!asked && asked[1].split(/\s+/).includes('wss:');
    })()"""
)

/**
 * Calls the server. `over` is set once the end was told, or once the app has
 * closed the line itself and wants to hear no more of it. From then on a
 * browser hands on nothing that is still on its way.
 *
 * An error is always the end of a line, and has no reason to give. Where the
 * browser will not call an address at all, each has its own way to say so: it
 * throws, or it closes the line at once, or it reports an error and no end, as
 * Chromium does with an address that the page's policy does not name. All of
 * it is told as a line that was closed, and never while this function is still
 * running.
 */
private fun jsLine(address: String, opened: () -> Unit, heard: (String) -> Unit, closed: (String) -> Unit): JsAny = js(
    """(() => {
        const line = { socket: null, over: false };
        const end = why => { if (!line.over) { line.over = true; closed(why); } };
        try {
            const socket = line.socket = new WebSocket(address);
            socket.onopen = () => { opened(); };
            socket.onmessage = event => { if (typeof event.data === 'string') heard(event.data); };
            socket.onerror = () => { end(''); };
            socket.onclose = event => { end(event.reason); };
        } catch (refused) {
            setTimeout(() => { end(''); });
        }
        return line;
    })()"""
)

/** A text for a line that is not open yet, or not any more, goes nowhere. */
private fun jsSay(line: JsAny, text: String): Unit =
    js("void (line.socket?.readyState === WebSocket.OPEN && line.socket.send(text))")

private fun jsHangUp(line: JsAny): Unit = js("void (line.over = true, line.socket?.close())")
