@file:OptIn(ExperimentalWasmJsInterop::class)

package exercises.platform

import exercises.core.Answer
import exercises.core.Network
import exercises.core.Request
import kotlin.js.ExperimentalWasmJsInterop
import kotlin.js.JsArray
import kotlin.js.JsString
import kotlin.js.toJsArray
import kotlin.js.toJsString

/**
 * The network, through the browser's `fetch`, as the classic app's `gh` in
 * js/sync.js asks it. Two things are otherwise.
 *
 * - The browser is told to ask the server each time. GitHub lets it keep an
 *   answer for a minute, so without this a sync can read the shared file as
 *   it was up to a minute ago, without what another device has just sent.
 *   Where nothing has changed the server says only that, so it costs little.
 * - A request of which nothing is heard for a minute is given up. A browser
 *   waits for some minutes, or for as long as the app is open, and no other
 *   sync can begin meanwhile.
 *
 * Which addresses can be asked at all is for the page's policy to say
 * (`connect-src` in shell/index.html).
 */
object BrowserNetwork : Network {
    /** How long nothing may be heard. */
    private const val SILENCE_MS = 60_000

    /**
     * The page's policy names [address] among those that it lets the app ask
     * ("https://" and a name, as the policy writes one). An app that may not
     * ask is better told so than left to find out: it has no way to GitHub
     * then, and says that it does not sync.
     */
    fun mayAsk(address: String): Boolean = jsMayAsk(address)

    override fun send(request: Request, answered: (Answer?) -> Unit) {
        val headers = request.headers.flatMap { (name, value) -> listOf(name.toJsString(), value.toJsString()) }.toJsArray()
        jsSend(request.method, request.address, headers, request.body, SILENCE_MS) { status, text -> answered(if (status < 0) null else Answer(status, text)) }
    }
}

private fun jsMayAsk(address: String): Boolean = js(
    """(() => {
        const policy = globalThis.document.querySelector('meta[http-equiv="Content-Security-Policy"]');
        const asked = /(?:^|;)\s*connect-src\s([^;]*)/.exec(policy ? policy.content : '');
        return !!asked && asked[1].split(/\s+/).includes(address);
    })()"""
)

/**
 * Sends it and says what came of it, once: the status and the whole text, or
 * -1 where there is no answer or only a part of one.
 *
 * [headers] holds a name and its value in turn. The wait begins anew with
 * each piece of the answer, so an answer may take its time. How far a text on
 * its way out has got no browser says, so a long one is given more time from
 * the start: what a phone needs that sends no more than 4 kB a second.
 *
 * What `answered` does is its own affair. If it breaks, the page hears of
 * that as of any other error, and nothing is taken for a missing answer.
 */
private fun jsSend(method: String, address: String, headers: JsArray<JsString>, body: String?, silence: Int, answered: (Int, String) -> Unit): Unit = js(
    """void (async () => {
        const stop = new AbortController(), pairs = [], letters = new TextDecoder();
        let status = -1, text = '', limit;
        const wait = ms => { clearTimeout(limit); limit = setTimeout(() => { stop.abort(); }, ms); };
        try {
            for (let i = 0; i < headers.length; i += 2) pairs.push([headers[i], headers[i + 1]]);
            wait(silence + (body === null ? 0 : body.length / 4));
            const answer = await fetch(address, { method, headers: pairs, body, cache: 'no-cache', signal: stop.signal });
            const pieces = answer.body ? answer.body.getReader() : null;
            for (;;) {
                wait(silence);
                const { done, value } = pieces ? await pieces.read() : { done: true };
                if (done) break;
                text += letters.decode(value, { stream: true });
            }
            text += letters.decode();
            status = answer.status;
        } catch (none) {
            text = '';
        }
        clearTimeout(limit);
        answered(status, text);
    })()"""
)
