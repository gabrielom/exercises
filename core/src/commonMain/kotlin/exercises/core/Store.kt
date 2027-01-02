package exercises.core

import exercises.core.json.Js
import exercises.core.json.Json
import exercises.core.json.JsonArray
import exercises.core.json.JsonNull
import exercises.core.json.JsonNumber
import exercises.core.json.JsonObject
import exercises.core.json.JsonParseException
import exercises.core.json.JsonString
import exercises.core.json.JsonValue
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlin.math.abs

/** A key holds something of the wrong shape, for example text where the log should be a list. Nothing was written. */
class StoreFormatException(val key: String, message: String) : Exception(message)

/** A file that was not taken in, or not all of it. The message is for the user. */
class ImportException(message: String) : Exception(message)

/**
 * Everything the app keeps: the log of sets, deletions, weight changes and
 * preferences. This is the classic app's js/store.js, function for function.
 *
 * The classic app is the specification for stored data, so the functions here
 * do what theirs do, in the same order, down to the order of the fields they
 * write. Like the classic app, every function reads the key again before it
 * changes it: the stored text is the truth, and another tab or the classic
 * app itself may have written since. Records stay the JSON objects they
 * arrived as, so a field this code does not know survives every rewrite.
 *
 * @param prefix what every key starts with. The classic app's data is under
 *   "exercises."; the preview keeps its own until cutover.
 */
class Store(
    private val storage: Storage,
    private val clock: Clock,
    private val device: DeviceIdentity,
    val prefix: String = CLASSIC_PREFIX,
) {
    companion object {
        const val CLASSIC_PREFIX = "exercises."
        const val VERSION = 1

        /** The keys a backup carries, in the order the export file lists them. */
        val BACKUP_KEYS = listOf("v", "prefs", "log", "routine", "settings", "deleted", "wlog")

        /** What an import takes of them: everything but the version of the format, which is this device's own. */
        private val IMPORTED = BACKUP_KEYS - "v"

        /** More sets than this in one go is a damaged preference, not a prescription. */
        const val MOST_SETS_AT_ONCE = 10_000

        /** The identity of a set, also what a deletion records. */
        fun logKey(e: JsonValue): String {
            val side = Js.prop(e, "side")
            return Js.str(Js.prop(e, "t")) + "|" + Js.str(Js.prop(e, "ex")) + "|" + (if (Js.truthy(side)) Js.str(side) else "")
        }

        /** One weight record per exercise and day. */
        fun weightKey(e: JsonValue): String = Js.str(Js.prop(e, "ex")) + "|" + Js.str(Js.prop(e, "d"))

        internal fun time(e: JsonValue): Double = Js.num(Js.prop(e, "t"))
    }

    private val changes = MutableStateFlow(0)

    /**
     * Goes up by one each time the data changes in a way worth syncing: where
     * the classic app sends its `exercises:changed` event.
     */
    val revision: StateFlow<Int> get() = changes

    private val failures = MutableStateFlow<List<String>>(emptyList())

    /**
     * The keys whose last write failed, oldest first. The classic app only
     * notes a failed write in the console; here it is state a screen can show.
     */
    val failedWrites: StateFlow<List<String>> get() = failures

    private val written = MutableStateFlow(0)

    /**
     * Goes up each time a key is written or removed, whatever the key and
     * whoever asked. [revision] leaves out what the classic app does not
     * sync, such as the theme, and a merge that brought something in. A
     * screen that shows what is stored asks again on this one.
     */
    val writes: StateFlow<Int> get() = written

    /** Called when [revision] has gone up, for the sync that follows a change ([GistSync.changed]). */
    internal var onChange: () -> Unit = {}

    /** Called when everything has been deleted, for what belongs to it and lies elsewhere ([Takeover.forget]). */
    internal var onReset: () -> Unit = {}

    private fun changed() {
        changes.value += 1
        onChange()
    }

    // ————— keys —————

    private class Read(val text: String, val value: JsonValue)

    private val lastRead = HashMap<String, Read>()

    /** The text under every key that was read or written here, as it was then, and null where there was none. */
    private val known = HashMap<String, String?>()

    /** Something was read that is not what was [known], and nobody has been told yet. */
    private var news = false

    /**
     * The value under a key, or null if the key is empty or does not hold
     * JSON. A stored `null` comes back as [JsonNull], which is not the same.
     */
    fun get(k: String): JsonValue? {
        val text = text(k) ?: return null
        // Reading the same text again gives the same value, and values never change.
        lastRead[k]?.let { if (it.text == text) return it.value }
        val value = try { Json.parse(text) } catch (e: JsonParseException) { return null }
        lastRead[k] = Read(text, value)
        return value
    }

    fun set(k: String, value: JsonValue) {
        val text = Json.stringify(value)
        try {
            storage.write(prefix + k, text)
        } catch (e: StorageException) {
            failures.value = failures.value - k + k
            return
        }
        if (k in failures.value) failures.value = failures.value - k
        if (Json.losesOnTheWay(value)) lastRead.remove(k) else lastRead[k] = Read(text, value)
        known[k] = text
        written.value += 1
    }

    fun remove(k: String) {
        lastRead.remove(k)
        storage.remove(prefix + k)
        known[k] = null
        written.value += 1
    }

    /** The text under a key as it is stored, or null if there is none or it cannot be read. */
    internal fun text(k: String): String? {
        val text = try { storage.read(prefix + k) } catch (e: StorageException) { return null }
        if (k in known && known[k] != text) news = true
        known[k] = text
        return text
    }

    /**
     * Whether something else has written this data since this was last asked:
     * another page of the site, which after the cutover can be the classic
     * app. Whoever shows what is stored hears of it ([writes]). It is news
     * also when a tap or a sync has read it here in between.
     */
    internal fun changedOutside(): Boolean {
        // Each is read again, and one that storage does not hand out just now is as it was.
        for (k in known.keys.toList()) text(k)
        if (!news) return false
        news = false
        written.value += 1
        return true
    }

    /**
     * Stores a text as it is, and for null removes the key. This is for the
     * preview, which takes some of the classic app's keys over to the
     * character and keeps a note of its own among them. True if storage took
     * it. A text that was refused is noted like any failed write.
     */
    internal fun putText(k: String, text: String?): Boolean {
        try {
            if (text == null) storage.remove(prefix + k) else storage.write(prefix + k, text)
        } catch (e: StorageException) {
            failures.value = failures.value - k + k
            return false
        }
        if (k in failures.value) failures.value = failures.value - k
        known[k] = text
        written.value += 1
        return true
    }

    /** A key that holds a list, empty if the key is. */
    private fun list(k: String): List<JsonValue> = when (val v = get(k)) {
        null -> emptyList()
        is JsonArray -> v.items
        else -> throw StoreFormatException(k, "\"$k\" should hold a list")
    }

    fun init() {
        val v = get("v")
        if (v == null || v === JsonNull) set("v", JsonNumber(VERSION))
        // An older build kept weight deletions under this key. The classic app drops it at every start.
        remove("wdeleted")
    }

    // ————— the log of sets —————
    // A set: { t: ms since 1970, d: local day, ex: id, mode: "reps" or "time", v, w?, side?, routine? }

    /** Today, as the log writes it. */
    fun today(): String = clock.localDay(clock.nowMs())

    /**
     * Logs the same set `n` times: a prescription of 3 × 30 in one go. The
     * times differ by a millisecond each, because the time is part of a set's
     * identity and sync folds equal identities into one.
     */
    fun logSets(entry: JsonObject, n: Double = 1.0) {
        val log = list("log").toMutableList()
        val t = clock.nowMs()
        val d = clock.localDay(t)
        var i = 0
        while (i < n) {
            if (i >= MOST_SETS_AT_ONCE) throw IllegalArgumentException("$n sets at once")
            log.add(JsonObject.build { put("t", t + i); put("d", d); putAll(entry) })
            i++
        }
        set("log", JsonArray(log))
        changed()
    }

    fun logSet(entry: JsonObject) = logSets(entry, 1.0)

    /**
     * Deletes every set that matches, and records each one's identity under
     * "deleted" so that the next sync does not bring it back. Returns what
     * was removed, which [restoreEntries] can put back.
     */
    fun deleteEntries(matches: (JsonValue) -> Boolean): List<JsonValue> {
        val keep = ArrayList<JsonValue>()
        val removed = ArrayList<JsonValue>()
        for (e in list("log")) (if (matches(e)) removed else keep).add(e)
        if (removed.isEmpty()) return emptyList()
        val deleted = list("deleted").toMutableList()
        for (e in removed) deleted.add(JsonString(logKey(e)))
        set("deleted", JsonArray(deleted))
        set("log", JsonArray(keep))
        changed()
        return removed
    }

    /**
     * Puts deleted sets back and forgets that they were deleted. Those whose
     * deletion has gone out to other devices come back under a new time
     * ([again]).
     */
    fun restoreEntries(entries: List<JsonValue>?) {
        if (entries.isNullOrEmpty()) return
        val log = list("log").toMutableList()
        // A JavaScript Set: each value once, in the order it first appeared.
        val deleted = LinkedHashMap<Any?, JsonValue>()
        for (key in list("deleted")) Js.identity(key).let { if (it !in deleted) deleted[it] = key }
        val out = (gone as? JsonArray)?.items.orEmpty().mapTo(HashSet(), Js::identity)
        val (late, here) = entries.partition { logKey(it) in out && hasTime(it) }
        for (e in here) {
            log.add(e)
            deleted.remove(logKey(e))
        }
        if (late.isNotEmpty()) log.addAll(again(late, log.mapTo(HashSet<Any?>(), ::logKey) + deleted.keys))
        set("log", JsonArray(Js.sortedByNumber(log, ::time)))
        set("deleted", JsonArray(deleted.values.toList()))
        changed()
    }

    /**
     * The "Undo" of a deletion: [removed] is what it took away. What has come
     * back by itself since then is there, and is not put there a second time.
     * In the classic app nothing does. The preview takes back, at its first
     * sync, what was deleted in it alone ([Preview.comeBack]).
     */
    internal fun undelete(removed: List<JsonValue>) {
        val keys = removed.mapTo(HashSet(), ::logKey)
        val here = list("log").filter { logKey(it) in keys }.mapTo(HashSet(), Json::stringify)
        restoreEntries(removed.filter { Json.stringify(it) !in here })
    }

    /**
     * What stood under "deleted" when a sync last took it along. By the rules
     * of the shared file a deletion that has gone out counts everywhere and
     * for good. A set that only came back here would be taken away again at
     * the next sync, and the classic app lets that happen.
     */
    private var gone: JsonValue? = null

    /** A sync takes the deletions along as they stand now. */
    internal fun deletionsGoOut() {
        gone = get("deleted")
    }

    /**
     * The same sets as new ones, a few milliseconds later, and all by as many.
     * The time is part of what a set is known by, so under the first at which
     * none of them is known or deleted they are sets that every device takes
     * in. Their day stays, and so does the deletion of the old ones.
     */
    private fun again(sets: List<JsonValue>, taken: Set<Any?>): List<JsonValue> {
        var later = 1
        while (true) {
            val moved = sets.map { e -> JsonObject.build { Js.spread(this, e); put("t", time(e) + later) } }
            if (moved.none { logKey(it) in taken }) return moved
            later++
        }
    }

    /** A time that can be moved by a millisecond. What is stored can hold anything. */
    private fun hasTime(e: JsonValue): Boolean = abs(time(e)) <= 8.64e15

    fun log(): List<JsonValue> = list("log")

    /** Today's sets of one exercise. */
    fun todayFor(exId: String): List<JsonValue> {
        val today = today()
        return list("log").filter { Js.strictEquals(Js.prop(it, "ex"), exId) && Js.strictEquals(Js.prop(it, "d"), today) }
    }

    // ————— weight changes —————
    // One record per exercise and day: { t, d, ex, from, to }. A deletion is a
    // record too, { t, d, ex, deleted: true }, so that the newest write for a
    // day wins on every device, whether it sets a value or removes one.

    fun weightLog(): List<JsonValue> = list("wlog")

    fun liveWeightLog(): List<JsonValue> = list("wlog").filter { !Js.truthy(Js.prop(it, "deleted")) }

    private fun putWeight(record: JsonObject) {
        val key = weightKey(record)
        val wlog = list("wlog").filter { weightKey(it) != key }.toMutableList()
        wlog.add(record)
        set("wlog", JsonArray(Js.sortedByNumber(wlog, ::time)))
        changed()
    }

    /** Records that an exercise's weight went from one value to another today. */
    fun logWeightChange(exId: String, from: JsonValue?, to: JsonValue?) {
        if (Js.strictEquals(from, to) || from == null || from === JsonNull || to == null || to === JsonNull) return
        val d = today()
        val current = liveWeightLog().firstOrNull { Js.strictEquals(Js.prop(it, "ex"), exId) && Js.strictEquals(Js.prop(it, "d"), d) }
        val t = clock.nowMs()
        when {
            current == null || !Js.truthy(current) ->
                putWeight(JsonObject.build { put("t", t); put("d", d); put("ex", exId); put("from", from); put("to", to) })
            // Back where the day started: the day has no change after all.
            Js.strictEquals(Js.prop(current, "from"), to) ->
                putWeight(JsonObject.build { put("t", t); put("d", d); put("ex", exId); put("deleted", true) })
            else ->
                putWeight(JsonObject.build { Js.spread(this, current); put("t", t); put("to", to) })
        }
    }

    fun deleteWeightChanges(matches: (JsonValue) -> Boolean): List<JsonValue> {
        val wlog = list("wlog")
        val removed = wlog.filter { !Js.truthy(Js.prop(it, "deleted")) && matches(it) }
        if (removed.isEmpty()) return emptyList()
        val gone = removed.map(::weightKey).toSet()
        val t = clock.nowMs()
        val next = wlog.filter { weightKey(it) !in gone }.toMutableList()
        for (e in removed) next.add(deletion(t, e))
        set("wlog", JsonArray(Js.sortedByNumber(next, ::time)))
        changed()
        return removed
    }

    /**
     * Wipes every weight change. Each becomes a fresh deletion instead of
     * vanishing, so that the wipe reaches the other devices. Returns how many
     * were live.
     */
    fun clearWeightChanges(): Int {
        val wlog = list("wlog")
        if (wlog.isEmpty()) return 0
        val t = clock.nowMs()
        val live = wlog.count { !Js.truthy(Js.prop(it, "deleted")) }
        set("wlog", JsonArray(wlog.map { deletion(t, it) }))
        changed()
        return live
    }

    private fun deletion(t: Long, e: JsonValue): JsonObject = JsonObject.build {
        put("t", t)
        putDefined("d", Js.prop(e, "d"))
        putDefined("ex", Js.prop(e, "ex"))
        put("deleted", true)
    }

    /** Puts weight changes back, stamped now so that they are newer than their deletion. */
    fun restoreWeightChanges(entries: List<JsonValue>?) {
        for (e in entries.orEmpty()) putWeight(JsonObject.build { Js.spread(this, e); put("t", clock.nowMs()) })
    }

    // ————— preferences, one object per exercise —————
    // { mode, weight, time, reps, sets, _ts }

    /** An exercise's preferences. Empty if there are none. */
    fun pref(exId: String): JsonValue = Js.or(Js.prop(get("prefs") ?: JsonObject.EMPTY, exId), JsonObject.EMPTY)

    /** Changes some of an exercise's preferences and stamps them with the time, which decides who wins in sync. */
    fun setPref(exId: String, patch: JsonObject) {
        val prefs = when (val v = get("prefs")) {
            null -> JsonObject.EMPTY
            is JsonObject -> v
            else -> throw StoreFormatException("prefs", "\"prefs\" should hold an object")
        }
        val merged = JsonObject.build {
            Js.spread(this, Js.or(prefs[exId], JsonObject.EMPTY))
            putAll(patch)
            put("_ts", clock.nowMs())
        }
        set("prefs", prefs.with(exId, merged))
        changed()
    }

    // ————— this device —————
    // Not in backups and not merged by sync: a backup from another phone must
    // not make this one claim to be that phone.

    fun device(): JsonValue {
        val d = get("device")
        val id = if (d == null || d === JsonNull) null else Js.prop(d, "id")
        if (Js.truthy(id)) return d!!
        val made = JsonObject.build { put("id", device.newId()); put("name", device.guessName()) }
        set("device", made)
        return made
    }

    // ————— backup —————

    /** The export file: every backup key as it is stored, with the time of the export. */
    fun exportData(): String = Json.stringifyPretty(
        JsonObject.build {
            put("app", "exercises")
            put("exported", Calendar.isoString(clock.nowMs()))
            for (k in BACKUP_KEYS) put(k, get(k) ?: JsonNull)
        },
    )

    /**
     * Adds a backup to what is here, and returns how many sets that brought.
     *
     * It takes nothing away. A set that is here stays, also where the file
     * says it was deleted, and a set that was deleted here stays deleted. Of
     * an exercise's preferences, and of one day's weight changes, the newer
     * ones count, as in a sync ([Merge]), except that a deletion in the file
     * leaves a change that is here alone. The theme and the routine's place
     * only fill a gap. To go back to exactly what a file holds, everything is
     * reset first ([resetAll]).
     *
     * Throws [JsonParseException] if the text is not JSON, and
     * [ImportException] if it is not a backup or a damaged one. Nothing is
     * written then. It throws one as well when storage had no room for all of
     * it: what did fit is there, and another try adds the rest.
     */
    fun importData(json: String): Int {
        val data = Json.parse(json)
        if (!Js.truthy(data) || !Js.strictEquals(Js.prop(data, "app"), "exercises")) throw ImportException("Not an Exercises backup file")
        val file = HashMap<String, JsonValue>()
        for (k in IMPORTED) {
            val v = Js.prop(data, k)
            if (v == null || v === JsonNull) continue
            if (!isBackupPart(k, v)) throw ImportException("This backup file is damaged")
            file[k] = v
        }
        fun theirs(k: String): List<JsonValue> = (file[k] as JsonArray?)?.items.orEmpty()
        val news = LinkedHashMap<String, JsonValue>()

        val log = list("log")
        val deleted = list("deleted")
        val here = log.mapTo(HashSet(), ::logKey)
        val gone = deleted.mapTo(HashSet(), Js::identity)
        val theirGone = theirs("deleted").mapTo(LinkedHashSet()) { Js.str(it) }
        val added = theirs("log").filter { e -> logKey(e).let { it !in here && it !in gone && it !in theirGone && here.add(it) } }
        if (added.isNotEmpty()) news["log"] = JsonArray(Js.sortedByNumber(log + added, ::time))
        val alsoGone = theirGone.filter { it !in gone && it !in here }
        if (alsoGone.isNotEmpty()) news["deleted"] = JsonArray(deleted + alsoGone.map(::JsonString))

        val changes = LinkedHashMap<String, JsonValue>()
        for (e in list("wlog")) changes[weightKey(e)] = e
        val newChanges = theirs("wlog").count { e ->
            val mine = changes[weightKey(e)]
            val counts = !Js.truthy(mine) || newer(e, mine, "t") && (Js.truthy(Js.prop(mine, "deleted")) || !Js.truthy(Js.prop(e, "deleted")))
            if (counts) changes[weightKey(e)] = e
            counts
        }
        if (newChanges > 0) news["wlog"] = JsonArray(Js.sortedByNumber(changes.values.toList(), ::time))

        val prefs = LinkedHashMap<String, JsonValue>()
        for ((id, p) in Js.entries(get("prefs") ?: JsonObject.EMPTY)) prefs[id] = p
        val newPrefs = Js.entries(file["prefs"] ?: JsonObject.EMPTY).count { (id, p) ->
            val counts = !Js.truthy(prefs[id]) || newer(p, prefs[id], "_ts")
            if (counts) prefs[id] = p
            counts
        }
        if (newPrefs > 0) news["prefs"] = JsonObject.build { for ((id, p) in prefs) put(id, p) }

        for (k in listOf("routine", "settings")) {
            val mine = get(k)
            if (mine == null || mine === JsonNull) file[k]?.let { news[k] = it }
        }

        // Each is written even if one before it did not fit.
        for ((k, v) in news) set(k, v)
        if (news.isNotEmpty()) changed()
        if (news.keys.any { it in failures.value }) throw ImportException("No room left on this device")
        return added.size
    }

    /** One record's stamp is later than another's. One without a stamp is older than any. */
    private fun newer(e: JsonValue, than: JsonValue?, stamp: String): Boolean =
        Js.greaterThan(Js.or(Js.prop(e, stamp), JsonNumber(0)), Js.or(Js.prop(than, stamp), JsonNumber(0)))

    /** What a part of a backup looks like, if it is there at all. */
    private fun isBackupPart(k: String, v: JsonValue): Boolean = when (k) {
        "log", "wlog" -> v is JsonArray && v.items.all(::isRecord)
        "deleted" -> v is JsonArray && v.items.all { it is JsonString }
        "prefs" -> v is JsonObject && v.values.all { it is JsonObject }
        else -> v is JsonObject
    }

    /** Every set and every weight change has a time, a day and an exercise. */
    private fun isRecord(e: JsonValue): Boolean =
        e is JsonObject && (e["t"] as? JsonNumber)?.value?.isFinite() == true && (e["d"] as? JsonString)?.value?.let(::isDay) == true && e["ex"] is JsonString

    private fun isDay(d: String): Boolean = d.length == 10 && d.indices.all { if (it == 4 || it == 7) d[it] == '-' else d[it] in '0'..'9' }

    /** Removes every key of this app, and no key of any other. */
    fun resetAll() {
        for (key in storage.keys()) {
            if (key.startsWith(prefix)) storage.remove(key)
        }
        lastRead.clear()
        known.clear()
        news = false
        onReset()
        // What starts the store again removes a key, so [writes] goes up here as well.
        init()
    }
}
