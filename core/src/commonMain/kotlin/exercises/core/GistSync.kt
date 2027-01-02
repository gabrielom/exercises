package exercises.core

import exercises.core.json.Js
import exercises.core.json.JsTypeError
import exercises.core.json.Json
import exercises.core.json.JsonArray
import exercises.core.json.JsonBool
import exercises.core.json.JsonNull
import exercises.core.json.JsonNumber
import exercises.core.json.JsonObject
import exercises.core.json.JsonParseException
import exercises.core.json.JsonString
import exercises.core.json.JsonValue
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlin.coroutines.Continuation
import kotlin.coroutines.EmptyCoroutineContext
import kotlin.coroutines.resume
import kotlin.coroutines.startCoroutine
import kotlin.coroutines.suspendCoroutine

/** What came of a sync, or of an attempt to connect. */
sealed interface SyncResult {
    /** It went through, and brought this many sets that the device did not have. */
    class Done(val pulled: Int) : SyncResult

    /** It did not, and this is why, in the few words that a message has room for. */
    class Failed(val why: String) : SyncResult

    /** It came to nothing: this device was disconnected meanwhile, or everything on it was deleted. */
    data object Dropped : SyncResult
}

/**
 * Sync through a gist: the classic app's js/sync.js around the merge
 * ([Sync]). It asks GitHub for the shared file and sends back what the merge
 * wants written, connects this device and disconnects it, and knows when to
 * sync without being asked.
 *
 * What it asks of GitHub is the classic app's to the character: the same
 * requests in the same order, with the same headers and the same bodies.
 * Where the classic app would lose something on the way, this does
 * otherwise, and says so at the place.
 *
 * Nothing in here waits by itself. A round goes on when the [network] has an
 * answer, and [dueAt] says when the next one is to begin.
 */
class GistSync(private val store: Store, private val clock: Clock, private val network: Network = NoNetwork) {
    companion object {
        const val API = "https://api.github.com"

        /** The one file of the gist, by which the gist is known among others. */
        const val FILE = "exercises-sync.json"

        /** A change is synced when this much time has gone by without another. */
        const val AFTER_A_CHANGE_MS = 6000L

        /** This long after a start, what the other devices have logged is fetched. */
        const val AFTER_A_START_MS = 1500L

        /** And this long after the app has come back into view, unless it has synced within the last minute. */
        const val AFTER_A_RETURN_MS = 1200L
        const val FRESH_MS = 60_000L

        /** What a sync is about. */
        private val CONTENT = listOf("log", "prefs", "deleted", "wlog")

        /** What it writes on this device. */
        private val WRITTEN = CONTENT + "devices"

        private const val DESCRIPTION = "Exercises app sync — managed by the app, do not edit"

        // What went wrong, where the classic app hands on what the browser says of it.
        private const val NO_ANSWER = "no connection to GitHub"
        private const val UNREADABLE = "GitHub's answer could not be read"
        private const val NOT_STORED = "this device could not store it"
    }

    /** It did not go through, with what is said of it. */
    private class SyncException(message: String) : Exception(message)

    private val sync = Sync(store, clock)

    /** There is a way to GitHub at all. A build that was handed none does not sync, whatever is stored. */
    val possible: Boolean get() = network !== NoNetwork

    // ————— the connection —————
    // { token, gistId, lastSync, auto } under "sync". No backup carries it.

    private fun connection(): JsonValue? = store.get("sync").takeIf(Js::truthy)

    private fun stored(what: String): JsonValue? = connection()?.let { Js.prop(it, what) }

    /** This device syncs with a gist. */
    val connected: Boolean get() = Js.truthy(stored("token")) && Js.truthy(stored("gistId"))

    /** When the last sync went through, as it is stored. */
    internal fun lastSync(): JsonValue? = stored("lastSync")

    /** A first sync has gone through, so what is here is at the gist as well. */
    internal val synced: Boolean get() = Js.truthy(lastSync())

    /** The gist's name, as it is stored. */
    internal fun gist(): JsonValue? = stored("gistId")

    /** What another device needs to join, or null ([Sync.setupCode]). */
    fun setupCode(): String? = sync.setupCode()

    /** All devices that sync through the gist ([Sync.devices]). */
    internal fun devices(): List<JsonObject> = sync.devices()

    /** This device is still connected as it was when a round began. */
    private fun still(c: JsonValue): Boolean {
        val now = connection()
        return now != null && listOf("token", "gistId").all { Js.strictEquals(Js.prop(now, it), Js.prop(c, it)) }
    }

    /**
     * Connects this device, and syncs for the first time. [text] is what
     * another device's Settings show as its setup code, which names the
     * gist, or a token of GitHub's. With a token the gist is looked for
     * among the account's, and made if there is none.
     */
    fun connect(text: String, done: (SyncResult) -> Unit) = ask(done) { connect(text) }

    /** Why this is refused before GitHub is asked about it, or null: it is a setup code or can be a token. */
    internal fun refuses(text: String): String? = try {
        typed(text)
        null
    } catch (e: SyncException) {
        e.message
    }

    /** What was typed: the token, and the whole of the connection where it is a setup code. */
    private fun typed(text: String): Pair<String, JsonObject?> {
        val token = Js.trim(text)
        if (token.isEmpty()) throw SyncException("paste a token or setup code first")
        val paired = readSetupCode(token)
        // No request can carry these, so this one would look as if there were no network.
        if (paired == null && token.any { it.code > 0xff || it == '\n' || it == '\r' || it.code == 0 }) throw SyncException("that is no token and no setup code")
        return token to paired
    }

    /**
     * Called before anything that is stored here goes into a gist that this
     * device has not synced with yet, or meets what is there. False if
     * nothing may go out.
     *
     * To the preview what was deleted there so far was its own affair
     * ([Preview.comeBack]).
     */
    internal var first: () -> Boolean = { true }

    /** Returns how many sets came back with it. */
    private fun begin(): Int {
        val had = sets()
        if (!first()) throw SyncException(NOT_STORED)
        return sets() - had
    }

    /** How many sets are stored here. */
    private fun sets(): Int = (store.get("log") as? JsonArray)?.size ?: 0

    private suspend fun connect(text: String): Int? {
        val (token, paired) = typed(text)
        if (paired != null) {
            keep(paired)
            try {
                return round()
            } catch (e: Exception) {
                // A device is never left half connected.
                if (still(paired)) store.remove("sync")
                throw e
            }
        }

        val gists = gitHub("GET", "/gists?per_page=100", JsonString(token))
        val there = readable { Js.iterate(gists).firstOrNull { Js.truthy(fileOf(it)) } }
        val back = if (there == null) begin() else 0
        val gist = there ?: gitHub("POST", "/gists", JsonString(token), JsonObject.build {
            put("description", DESCRIPTION)
            put("public", JsonBool.FALSE)
            put("files", fileWith(Json.stringify(sync.payload())))
            store.deletionsGoOut()
        })
        keep(connectionTo(JsonString(token), readable { Js.prop(gist, "id") }))
        return round(back)
    }

    private fun connectionTo(token: JsonValue, gist: JsonValue?): JsonObject = JsonObject.build {
        put("token", token)
        putDefined("gistId", gist)
        put("lastSync", 0)
        put("auto", JsonBool.TRUE)
    }

    private fun keep(connection: JsonObject) {
        store.set("sync", connection)
        if ("sync" in store.failedWrites.value) throw SyncException(NOT_STORED)
    }

    /**
     * The connection that a setup code describes, or null for a text that is
     * none. A code that names no token or no gist counts as none as well:
     * the classic app takes it for a token then, and GitHub refuses it.
     */
    private fun readSetupCode(text: String): JsonObject? {
        if (!text.startsWith(Sync.PAIR)) return null
        val said = try {
            Js.atob(text.substring(Sync.PAIR.length))?.let(Json::parse)
        } catch (e: JsonParseException) {
            null
        }
        if (said == null || said === JsonNull) throw SyncException("that setup code is damaged — copy it again")
        val token = Js.prop(said, "t")
        val gist = Js.prop(said, "g")
        return if (Js.truthy(token) && Js.truthy(gist)) connectionTo(token!!, gist) else null
    }

    /**
     * Disconnects this device: first here, so that no network that hangs can
     * leave it connected, and then, as a courtesy, in the list of devices in
     * the shared file. If that does not go through, its entry is dropped by
     * the others after [Merge.STALE_DAYS]. The gist stays, with all that is
     * in it.
     */
    fun disconnect() {
        val c = connection()
        val me = store.get("device").takeIf(Js::truthy)?.let { Js.prop(it, "id") }
        store.remove("sync")
        store.remove("devices")
        if (c == null || !Js.truthy(Js.prop(c, "token")) || !Js.truthy(me)) return
        ask({}) {
            takeOffTheList(c, Js.str(me))
            null
        }
    }

    private suspend fun takeOffTheList(c: JsonValue, me: String) {
        val text = sharedText(c) ?: return
        val shared = readable { Json.parse(text) } as? JsonObject ?: return
        val devices = shared["devices"] as? JsonObject ?: return
        if (!Js.strictEquals(shared["app"], "exercises") || !Js.truthy(devices[me])) return
        write(c, Json.stringify(shared.with("devices", devices.without(me))))
    }

    // ————— one round —————

    /** The round that is under way. */
    private class Round(
        /** The connection it began with. */
        val with: JsonValue,
    ) {
        /** Who else has asked for a sync and gets this one's. */
        val others = ArrayList<(SyncResult) -> Unit>()

        /** Another one was due meanwhile. */
        var again = false
    }

    private var under: Round? = null

    /** The round that is under way with the gist that this device is connected to now, if there is one. */
    private fun current(): Round? = under?.takeIf { still(it.with) }

    /**
     * Syncs now: what the other devices have logged comes in, and what this
     * one has goes out. If a sync is under way already, this is the answer to
     * that one. (The classic app says "Synced" at once then, whatever comes
     * of it.)
     */
    fun syncNow(done: (SyncResult) -> Unit) {
        val now = current()
        if (now != null) now.others += done else ask(done) { round() }
    }

    /**
     * Returns how many sets came in, or null: there was no gist to sync with,
     * or there is none any more. Those that came [back] before its gist was
     * made are counted with them.
     */
    private suspend fun round(back: Int = 0): Int? {
        val c = connection() ?: return null
        val mine = Round(c)
        under = mine
        var result: SyncResult = SyncResult.Dropped
        try {
            val shared = sharedText(c)
            // The device was disconnected while GitHub answered, or all its data were deleted. The classic app would bring everything back.
            if (!still(c)) return null
            val before = CONTENT.map(store::text)
            val had = sets() - back
            // The connection is new until a first sync has gone through, whatever became of the page in between.
            if (!Js.truthy(Js.prop(c, "lastSync"))) begin()
            val out = sync.merge(shared)
            // What came back a moment ago counts as well, unless it went again at once: another device has deleted it.
            val pulled = maxOf(0, sets() - had)
            // Then the file must not be written from what is stored here: the other devices' sets would be missing in it. The classic app does so.
            if (store.failedWrites.value.any { it in WRITTEN }) throw SyncException(NOT_STORED)
            if (CONTENT.map(store::text) != before) brought()
            if (out.push != null) {
                store.deletionsGoOut()
                write(c, out.push)
            }
            // Nothing is noted of a connection that has gone. The classic app would leave half of one behind.
            if (still(c)) sync.finished()
            result = SyncResult.Done(pulled)
            return pulled
        } catch (e: Exception) {
            result = failure(e)
            throw e
        } finally {
            if (under === mine) under = null
            for (done in mine.others) done(result)
            if (mine.again) byItself()
        }
    }

    /**
     * The text of the shared file, or null where the gist has no such file
     * or none with a text. Of a file over a megabyte GitHub says only how it
     * begins, and where the whole of it is.
     */
    private suspend fun sharedText(c: JsonValue): String? {
        val file = fileOf(gitHub("GET", pathOf(c), Js.prop(c, "token")))
        if (!Js.truthy(file)) return null
        if (!Js.truthy(Js.prop(file, "truncated"))) return (Js.prop(file, "content") as? JsonString)?.value
        // Where the whole of it does not come, the sync ends here. The classic app takes the file for an empty one and writes over it.
        return said(send(Request("GET", Js.str(Js.prop(file, "raw_url")))))
    }

    private suspend fun write(c: JsonValue, text: String) {
        gitHub("PATCH", pathOf(c), Js.prop(c, "token"), JsonObject.build { put("files", fileWith(text)) })
    }

    /** Called when something came that this device did not have, for the other way of syncing ([RelaySync.changed]). */
    internal var brought: () -> Unit = {}

    // ————— by itself —————

    private val due = MutableStateFlow<Long?>(null)

    /**
     * The moment at which the next sync begins by itself, in milliseconds
     * since 1970, or null: none is wanted. It wants a [tick] then.
     */
    val dueAt: StateFlow<Long?> get() = due

    /** Something has changed: it is synced in a moment, together with what else changes until then. */
    internal fun changed() = soon(AFTER_A_CHANGE_MS)

    /** The app has started. */
    internal fun started() {
        if (connected) soon(AFTER_A_START_MS)
    }

    /** Time has passed. */
    internal fun tick() {
        val at = due.value
        if (at != null && clock.nowMs() >= at) byItself()
    }

    /** The page goes out of view. A phone stops the page's clocks then, so what waits for its moment goes at once, before the other device is picked up. */
    internal fun away() {
        if (due.value != null) byItself()
    }

    /** The page is in view again. */
    internal fun back() {
        if (clock.nowMs() - Js.num(Js.or(lastSync(), JsonNumber(0))) > FRESH_MS) soon(AFTER_A_RETURN_MS)
    }

    private fun soon(ms: Long) {
        if (Js.truthy(stored("auto"))) due.value = clock.nowMs() + ms
    }

    /**
     * A sync that nobody has asked for. Nothing is said of it, whatever
     * comes of it. If one is under way, that one may have read the data
     * before they changed, and another follows it. (The classic app leaves
     * the change to the next occasion.)
     */
    private fun byItself() {
        due.value = null
        val now = current()
        if (now != null) now.again = true else ask({}) { round() }
    }

    // ————— GitHub —————

    private fun pathOf(c: JsonValue): String = "/gists/" + Js.str(Js.prop(c, "gistId"))

    /** The shared file, in what GitHub says of a gist. */
    private fun fileOf(gist: JsonValue): JsonValue? = readable { Js.prop(gist, "files").takeIf(Js::truthy)?.let { Js.prop(it, FILE) } }

    private fun fileWith(content: String): JsonObject = JsonObject.build { put(FILE, JsonObject.build { put("content", content) }) }

    private suspend fun gitHub(method: String, path: String, token: JsonValue?, body: JsonValue? = null): JsonValue {
        val headers = arrayListOf("Accept" to "application/vnd.github+json", "Authorization" to "Bearer " + Js.str(token))
        if (body != null) headers += "Content-Type" to "application/json"
        val text = said(send(Request(method, API + path, headers, body?.let(Json::stringify))))
        return readable { Json.parse(text) }
    }

    private suspend fun send(request: Request): Answer? = suspendCoroutine { waiting -> network.send(request) { waiting.resume(it) } }

    /** What GitHub said, if it did what it was asked to. */
    private fun said(answer: Answer?): String = when {
        answer == null -> throw SyncException(NO_ANSWER)
        answer.ok -> answer.text
        answer.status == 401 -> throw SyncException("token rejected — check it has the gist scope")
        answer.status == 404 -> throw SyncException("gist not found")
        else -> throw SyncException("GitHub error ${answer.status}")
    }

    /** Reads something of an answer, which may not be what it should be. */
    private inline fun <T> readable(read: () -> T): T = try {
        read()
    } catch (e: JsonParseException) {
        throw SyncException(UNREADABLE)
    } catch (e: JsTypeError) {
        throw SyncException(UNREADABLE)
    }

    /** Begins something that waits for answers, and says at its end what came of it. */
    private fun ask(done: (SyncResult) -> Unit, what: suspend () -> Int?) {
        what.startCoroutine(Continuation(EmptyCoroutineContext) { end ->
            done(end.fold({ if (it == null) SyncResult.Dropped else SyncResult.Done(it) }, ::failure))
        })
    }

    private fun failure(e: Throwable): SyncResult = when (e) {
        is SyncException -> SyncResult.Failed(e.message!!)
        // The merge cannot work with what is stored here, or with what came. The classic app stops there too, and says it in the browser's words.
        is StoreFormatException, is JsTypeError -> SyncResult.Failed("the data could not be read")
        else -> throw e
    }
}
