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
import exercises.core.json.JsonValue
import kotlin.io.encoding.Base64

/**
 * How two copies of the data become one. These are the merge rules of the
 * classic app's js/sync.js, rule for rule. They need no network and no clock
 * of their own, and merging the same thing twice changes nothing.
 */
object Merge {
    private val ZERO = JsonNumber(0)

    /** The union of two logs by identity. The first copy of a set wins. Ordered by time. */
    fun logs(a: List<JsonValue>, b: List<JsonValue>): List<JsonValue> {
        val seen = LinkedHashMap<String, JsonValue>()
        for (e in a + b) {
            val key = Store.logKey(e)
            if (key !in seen) seen[key] = e
        }
        return Js.sortedByNumber(seen.values.toList(), Store::time)
    }

    /** One weight record per exercise and day: the newest, whether it sets a value or deletes one. */
    fun weights(a: List<JsonValue>, b: List<JsonValue>): List<JsonValue> {
        val best = LinkedHashMap<String, JsonValue>()
        for (e in a + b) {
            val key = Store.weightKey(e)
            val current = best[key]
            if (current == null || !Js.truthy(current) || Js.greaterThan(Js.or(Js.prop(e, "t"), ZERO), Js.or(Js.prop(current, "t"), ZERO))) best[key] = e
        }
        return Js.sortedByNumber(best.values.toList(), Store::time)
    }

    /** Preferences per exercise: the newer stamp wins, and this device wins a tie. */
    fun prefs(local: JsonValue, remote: JsonValue): JsonObject {
        val out = LinkedHashMap<String, JsonValue>()
        for ((id, p) in Js.entries(remote.orEmptyObject())) out[id] = p
        for ((id, p) in Js.entries(local)) {
            val theirs = out[id]
            if (theirs == null || !Js.truthy(theirs) || Js.atLeast(Js.or(Js.prop(p, "_ts"), ZERO), Js.or(Js.prop(theirs, "_ts"), ZERO))) out[id] = p
        }
        return JsonObject.build { for ((id, p) in out) put(id, p) }
    }

    const val STALE_DAYS = 90

    /**
     * The devices that sync, by id: the record seen last wins, and a device
     * that has been silent for [STALE_DAYS] drops off the list.
     */
    fun devices(local: JsonValue?, remote: JsonValue?, nowMs: Long): JsonObject {
        val out = LinkedHashMap<String, JsonValue>()
        val cutoff = JsonNumber(nowMs - STALE_DAYS * Calendar.DAY_MS)
        for (d in Js.values(Js.or(remote, JsonObject.EMPTY)) + Js.values(Js.or(local, JsonObject.EMPTY))) {
            val id = if (d === JsonNull) null else Js.prop(d, "id")
            if (!Js.truthy(id)) continue
            val key = Js.str(id)
            val current = out[key]
            if (current == null || !Js.truthy(current) || Js.greaterThan(Js.or(Js.prop(d, "seen"), ZERO), Js.or(Js.prop(current, "seen"), ZERO))) out[key] = d
        }
        return JsonObject.build {
            for ((id, d) in out) if (!Js.lessThan(Js.or(Js.prop(d, "seen"), ZERO), cutoff)) put(id, d)
        }
    }

    private fun JsonValue.orEmptyObject(): JsonValue = if (this === JsonNull) JsonObject.EMPTY else this
}

/** What one sync did here, and what it wants written to the shared file. */
class SyncOutcome(
    /** How many sets this device did not have before. */
    val pulled: Int,
    /** The new text of the shared file, or null if the file already says the same. */
    val push: String?,
)

/**
 * One round of sync, as the classic app's syncNow() does it between reading
 * the shared file and writing it back. Fetching and sending the file is the
 * transport's job, and this class does not know how that happens.
 */
class Sync(private val store: Store, private val clock: Clock) {
    companion object {
        /** How stale this device's own "seen" may get before a sync refreshes it. Without this every sync would rewrite the file. */
        const val TOUCH_AFTER_MS = 30 * 60_000L

        /** What every setup code starts with, by which it is told apart from a token. */
        const val PAIR = "exsync1:"

        private val ZERO = JsonNumber(0)

        /**
         * What another device needs to sync through the same gist, in one
         * text, or null where [connection] is none: what is stored under
         * "sync". It holds the token, so it is as much of a secret as the
         * token is. It is made when it is wanted and kept nowhere.
         */
        fun setupCode(connection: JsonValue?): String? {
            if (connection == null || connection === JsonNull) return null
            val token = Js.prop(connection, "token")
            val gist = Js.prop(connection, "gistId")
            if (!Js.truthy(token) || !Js.truthy(gist)) return null
            val text = Json.stringify(JsonObject.build { put("t", token!!); put("g", gist!!) })
            // JavaScript's btoa takes a text of bytes and stops at any other character. No token and no gist's name has one.
            if (text.any { it.code > 0xff }) return null
            return PAIR + Base64.encode(ByteArray(text.length) { text[it].code.toByte() })
        }
    }

    /**
     * Merges the shared file into this device's data and says what to send
     * back. `remoteText` is the file's text, or null if there is no file.
     * A file that cannot be read counts as empty and is rewritten.
     */
    fun merge(remoteText: String?): SyncOutcome {
        var remote: JsonValue = JsonObject.build { put("log", JsonArray.EMPTY); put("prefs", JsonObject.EMPTY) }
        if (remoteText != null) {
            try {
                val parsed = Json.parse(remoteText)
                if (Js.strictEquals(Js.prop(parsed, "app"), "exercises")) remote = parsed
            } catch (e: JsonParseException) {
                // An unreadable file is rewritten from the merge below.
            } catch (e: JsTypeError) {
                // The file holds `null`: the same.
            }
        }
        fun remote(key: String, fallback: JsonValue): JsonValue = Js.or(Js.prop(remote, key), fallback)

        val now = join(remote)
        val changed = now.log.size != Js.length(remote("log", JsonArray.EMPTY)) ||
            now.deleted.size != Js.length(remote("deleted", JsonArray.EMPTY)) ||
            Json.stringify(now.wlog) != Json.stringify(remote("wlog", JsonArray.EMPTY)) ||
            Json.stringify(now.prefs) != Json.stringify(remote("prefs", JsonObject.EMPTY)) ||
            Json.stringify(now.devices) != Json.stringify(remote("devices", JsonObject.EMPTY))
        return SyncOutcome(maxOf(0, now.pulled), if (changed) Json.stringify(payload(now.devices)) else null)
    }

    /**
     * Merges what has come from other devices in some other way than in the
     * shared file. It has the shape of that file, and can lack some of its
     * fields. Returns how many sets this device did not have before.
     */
    internal fun take(content: JsonObject): Int = maxOf(0, join(content).pulled)

    /** What is stored here after a merge. */
    private class Joined(val log: JsonArray, val prefs: JsonObject, val deleted: JsonArray, val wlog: JsonArray, val devices: JsonObject, val pulled: Int)

    private fun join(remote: JsonValue): Joined {
        fun remote(key: String, fallback: JsonValue): JsonValue = Js.or(Js.prop(remote, key), fallback)

        val localLog = list("log")
        // Deletions win over the union: a set deleted on any device stays gone.
        val deletedSet = LinkedHashMap<Any?, JsonValue>()
        for (key in list("deleted") + Js.iterate(remote("deleted", JsonArray.EMPTY))) Js.identity(key).let { if (it !in deletedSet) deletedSet[it] = key }
        val log = Merge.logs(localLog, Js.iterate(remote("log", JsonArray.EMPTY))).filter { Store.logKey(it) !in deletedSet }
        val now = Joined(
            log = JsonArray(log),
            prefs = Merge.prefs(store.get("prefs") ?: JsonObject.EMPTY, remote("prefs", JsonObject.EMPTY)),
            deleted = JsonArray(deletedSet.values.toList()),
            wlog = JsonArray(Merge.weights(list("wlog"), Js.iterate(remote("wlog", JsonArray.EMPTY)))),
            devices = touchSelf(Merge.devices(store.get("devices") ?: JsonObject.EMPTY, Js.prop(remote, "devices"), clock.nowMs())),
            pulled = log.size - localLog.size,
        )
        store.set("log", now.log)
        store.set("prefs", now.prefs)
        store.set("deleted", now.deleted)
        store.set("wlog", now.wlog)
        store.set("devices", now.devices)
        return now
    }

    /** Sees to it that this device is on the list of those that sync, under its name and as one that was seen of late. */
    internal fun present() {
        val devices = store.get("devices") as? JsonObject
        touchSelf(devices ?: JsonObject.EMPTY).let { if (it !== devices) store.set("devices", it) }
    }

    /** Notes when the last sync finished. Call it once the shared file is written, or needed no writing. */
    fun finished() {
        store.set("sync", JsonObject.build { Js.spread(this, store.get("sync")); put("lastSync", clock.nowMs()) })
    }

    /** What another device needs to join this one, or null where this one does not sync. */
    fun setupCode(): String? = setupCode(store.get("sync"))

    /** The shared file: this device's data as stored, with the list of devices. */
    fun payload(devices: JsonValue? = null): JsonObject = JsonObject.build {
        put("app", "exercises")
        put("v", 1)
        put("log", store.get("log") ?: JsonArray.EMPTY)
        put("prefs", store.get("prefs") ?: JsonObject.EMPTY)
        put("deleted", store.get("deleted") ?: JsonArray.EMPTY)
        put("wlog", store.get("wlog") ?: JsonArray.EMPTY)
        put("devices", if (Js.truthy(devices)) devices!! else store.get("devices") ?: JsonObject.EMPTY)
    }

    /** This device's entry in the list, refreshed only when it is missing, renamed or stale. */
    private fun touchSelf(devices: JsonObject): JsonObject {
        val me = store.device()
        val id = Js.str(Js.prop(me, "id"))
        val name = Js.prop(me, "name")
        val current = devices[id]
        val now = clock.nowMs()
        if (Js.truthy(current) && Js.strictEquals(Js.prop(current, "name"), name) && now - Js.num(Js.or(Js.prop(current, "seen"), ZERO)) < TOUCH_AFTER_MS) return devices
        val mine = JsonObject.build { putDefined("id", Js.prop(me, "id")); putDefined("name", name); put("seen", now) }
        return devices.with(id, mine)
    }

    /**
     * Every device that has synced, for the settings screen: this one first,
     * then the most recently seen. Devices of the same kind share a name, so
     * the repeats are numbered ("iPhone", "iPhone 2").
     */
    fun devices(): List<JsonObject> {
        val self = store.get("device")
        val myId = if (self == null || self === JsonNull) null else Js.prop(self, "id")
        fun isMe(d: JsonValue): Double = if (Js.strictEquals(Js.prop(d, "id"), myId)) 1.0 else 0.0
        fun seen(d: JsonValue): Double = Js.num(Js.or(Js.prop(d, "seen"), ZERO))
        val all = Js.sorted(Js.values(store.get("devices") ?: JsonObject.EMPTY)) { a, b ->
            val first = isMe(b) - isMe(a)
            if (first != 0.0) first else seen(b) - seen(a)
        }
        val counts = HashMap<Any?, Int>()
        return all.map { d ->
            val name = Js.prop(d, "name")
            val n = (counts[Js.identity(name)] ?: 0) + 1
            counts[Js.identity(name)] = n
            JsonObject.build {
                Js.spread(this, d)
                if (n > 1) put("label", Js.str(name) + " " + n) else putDefined("label", name)
                put("self", JsonBool.of(isMe(d) == 1.0))
            }
        }
    }

    private fun list(k: String): List<JsonValue> = when (val v = store.get(k)) {
        null -> emptyList()
        is JsonArray -> v.items
        else -> throw StoreFormatException(k, "\"$k\" should hold a list")
    }
}
