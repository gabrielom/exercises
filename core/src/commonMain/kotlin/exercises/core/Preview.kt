package exercises.core

import exercises.core.json.Js
import exercises.core.json.JsTypeError
import exercises.core.json.Json
import exercises.core.json.JsonArray
import exercises.core.json.JsonNumber
import exercises.core.json.JsonObject
import exercises.core.json.JsonParseException
import exercises.core.json.JsonString
import exercises.core.json.JsonValue

/**
 * The device, as the preview is one more of the user's: to a gist the two
 * apps on one phone are two devices. The classic app is "iPhone" in the list
 * of those that sync, and the preview beside it "iPhone v2", so that nobody
 * has to guess which of two iPhones is which.
 */
internal class PreviewDevice(private val device: DeviceIdentity) : DeviceIdentity by device {
    override fun guessName(): String = device.guessName() + " v2"
}

/**
 * The preview's own copy of the data, and how it keeps up with the classic
 * app's.
 *
 * Until the cutover v2 is a preview beside the classic app. It keeps its data
 * under "exv2.data." and writes nothing under "exercises.", so a mistake in
 * the preview cannot reach the real history. A copy that is made once shows
 * old data from the next day on, so at every start the preview takes in what
 * the classic app holds now, the way a second device does at a sync:
 *
 * - Sets, deletions, weight changes and preferences are merged by the rules
 *   of sync ([Merge]). What was logged in the preview stays, what the classic
 *   app has logged since arrives, a set deleted in either is gone here, and
 *   the newer preference wins.
 * - The theme and where the routine stands are what sync leaves to each
 *   device. They are copied as they are for as long as the preview has not
 *   changed them, and from then on they are the preview's own.
 *
 * Nothing goes the other way: what is logged in the preview stays in the
 * preview, unless the user has it sync ([GistSync]). Then it goes to the
 * gist, and reaches the classic app as it does from any other device.
 *
 * What was taken in is noted among the preview's own keys ([NOTE]), so that
 * a start at which the classic app's data stands as before costs one look at
 * each text and no merge. Nothing depends on the note for being right.
 * Without it, or with one that this code cannot read, everything is merged
 * once more, and merging the same thing twice changes nothing. And the note
 * lies with the data it speaks of: whatever empties the data, keeps a copy
 * of it or puts a copy back does the same with the note, so a note never
 * says more than the data beside it holds.
 *
 * @param storage read for the classic app's keys, and never written
 * @param store the preview's own, and never the classic app's. Every write
 *   of the preview goes through it.
 */
class Preview(private val storage: Storage, private val store: Store, private val clock: Clock) {
    companion object {
        /** What every key of the preview's own data starts with. */
        const val DATA_PREFIX = "exv2.data."

        /**
         * The key, among the preview's own, under which it notes what it has
         * taken in. No key of the classic app has this name.
         */
        const val NOTE = "preview"

        const val FORMAT = 1

        /**
         * What is said before all of the preview's data are deleted: the note
         * goes with them, and so the next start takes the classic app's in
         * again.
         */
        const val ON_RESET = "This empties the preview only. The classic app keeps its data, and v2 takes that in again the next time it opens."

        /** Merged into the preview's own. */
        val MERGED = listOf("log", "deleted", "prefs", "wlog")

        /** Copied as they are, until the preview changes them. */
        val COPIED = listOf("settings", "routine", "routineDone")

        private const val FNV_OFFSET = -0x340d631b7bdddcdbL    // cbf29ce484222325
        private const val FNV_PRIME = 0x100000001b3L

        /**
         * A mark that two texts share only if they are the same text, as far
         * as anyone can tell: 64-bit FNV-1a over the text's UTF-16 code
         * units, the low byte of each first, in sixteen hexadecimal digits.
         */
        internal fun fingerprint(text: String): String {
            var h = FNV_OFFSET
            for (c in text) {
                h = (h xor (c.code and 0xff).toLong()) * FNV_PRIME
                h = (h xor (c.code ushr 8).toLong()) * FNV_PRIME
            }
            return h.toULong().toString(16).padStart(16, '0')
        }
    }

    init {
        require(!store.prefix.startsWith(Store.CLASSIC_PREFIX)) { "the preview keeps its own data and never writes the classic app's" }
    }

    /** What a text of the classic app was when it was last taken in: its length and its [fingerprint]. */
    private data class Print(val length: Int, val mark: String)

    private fun printOf(text: String): Print = Print(text.length, fingerprint(text))

    /**
     * The note.
     *
     * @param at when something was last taken in
     * @param seen the classic app's text under each merged key, as it was when it was last merged
     * @param given the text under each copied key that the preview was last given
     */
    private class Note(val at: Long?, val seen: Map<String, Print>, val given: Map<String, String>)

    private val troubles = ArrayList<String>()

    /** What kept the last [follow] from taking everything in, in a few words, or null. */
    val trouble: String? get() = troubles.joinToString("; ").ifEmpty { null }

    /** When the classic app's data was last taken in, in milliseconds since 1970, or null if nothing ever was. */
    fun followedAt(): Long? = readNote().at

    /**
     * Takes in what the classic app holds now. True if there was something
     * new to take.
     *
     * At a start this comes before anything reads the data. Later, when the
     * app comes back into view, it runs with `routineToo` false: the
     * routine's engine keeps in mind where each série stands, so its two
     * keys are followed at a start only.
     */
    fun follow(routineToo: Boolean = true): Boolean {
        troubles.clear()
        val note = readNote()
        val seen = HashMap(note.seen)
        val given = HashMap(note.given)
        var brought = false

        val theirs = MERGED.associateWith(::classic)
        val now = theirs.mapValues { (_, text) -> text?.let(::printOf) }
        fun moved(vararg keys: String): Boolean = keys.any { now[it] != seen[it] }
        fun took(vararg keys: String) {
            for (k in keys) now[k].let { if (it == null) seen.remove(k) else seen[k] = it }
            brought = true
        }
        // A deletion says which sets are gone, so the two are one piece of work.
        if (moved("log", "deleted") && part { mergeLog(theirs["log"], theirs["deleted"]) }) took("log", "deleted")
        if (moved("prefs") && part { mergePrefs(theirs["prefs"]) }) took("prefs")
        if (moved("wlog") && part { mergeWeights(theirs["wlog"]) }) took("wlog")

        if (copy(listOf("settings"), given)) brought = true
        if (routineToo && copy(listOf("routine", "routineDone"), given)) brought = true

        writeNote(Note(if (brought) clock.nowMs() else note.at, seen, given), note)
        return brought
    }

    /**
     * What another device needs to join the gist that the classic app on
     * this one syncs through, or null where it does not sync. Settings offer
     * to join it ([Settings.join]), and nothing of it is taken before that:
     * [follow] leaves the connection alone.
     */
    fun setupCode(): String? = Sync.setupCode(theirs(classic("sync")))

    /**
     * The button: the classic app's data in place of the preview's. Whatever
     * was logged, deleted or set in the preview alone is gone after it. True
     * if all of it went through.
     *
     * Start the app again after it. The routine's engine has read where each
     * série stands, and would write that back.
     */
    fun replace(): Boolean {
        // The note goes first, and the data only after it: with the data gone and the note still there, nothing would be taken in again.
        var removed = store.putText(NOTE, null)
        if (removed) for (k in MERGED + COPIED) if (!store.putText(k, null)) removed = false
        follow()
        if (!removed) troubles += "the preview's data could not be removed first"
        return troubles.isEmpty()
    }

    // ————— the classic app's side: read, and never written —————

    private fun classic(k: String): String? = try { storage.read(Store.CLASSIC_PREFIX + k) } catch (e: StorageException) { null }

    /** A text of the classic app as a value. One that is not JSON counts as none, as it does in the classic app. */
    private fun theirs(text: String?): JsonValue? = if (text == null) null else try { Json.parse(text) } catch (e: JsonParseException) { null }

    /** The classic app's list under a key, empty if there is none. Null, with the trouble noted, if what is there is no list. */
    private fun theirList(k: String, text: String?): List<JsonValue>? = when (val v = theirs(text)) {
        null -> emptyList()
        is JsonArray -> v.items
        else -> null.also { troubles += "the classic app's \"$k\" is not a list" }
    }

    // ————— the preview's side —————

    private fun mine(k: String): List<JsonValue> = when (val v = store.get(k)) {
        null -> emptyList()
        is JsonArray -> v.items
        else -> throw StoreFormatException(k, "the preview's \"$k\" is not a list")
    }

    /**
     * One piece of the merge. Where a key holds what the merge cannot work
     * with, nothing of that piece is written, and it is tried again at the
     * next start.
     */
    private inline fun part(merge: () -> Boolean): Boolean = try {
        merge()
    } catch (e: StoreFormatException) {
        troubles += e.message ?: "the preview's \"${e.key}\" is not what it should be"
        false
    } catch (e: JsTypeError) {
        // A list that holds something which is no record, such as null. The classic app stops at the same place.
        troubles += "a record could not be read: " + (e.message ?: "no reason given")
        false
    }

    private fun put(k: String, value: JsonValue): Boolean {
        store.set(k, value)
        if (k !in store.failedWrites.value) return true
        troubles += "the preview's \"$k\" could not be stored"
        return false
    }

    /** The union of the two logs, without what either side has deleted: what a sync does. */
    private fun mergeLog(logText: String?, deletedText: String?): Boolean {
        val theirLog = theirList("log", logText) ?: return false
        val theirDeleted = theirList("deleted", deletedText) ?: return false
        if (theirLog.isEmpty() && theirDeleted.isEmpty()) return true
        val deleted = LinkedHashMap<Any?, JsonValue>()
        for (key in mine("deleted") + theirDeleted) Js.identity(key).let { if (it !in deleted) deleted[it] = key }
        val log = Merge.logs(mine("log"), theirLog).filter { Store.logKey(it) !in deleted }
        return put("log", JsonArray(log)) && put("deleted", JsonArray(deleted.values.toList()))
    }

    private fun mergePrefs(text: String?): Boolean {
        val their = when (val v = theirs(text)) {
            null -> return true
            is JsonObject -> v
            else -> { troubles += "the classic app's \"prefs\" is not an object"; return false }
        }
        val mine = when (val v = store.get("prefs")) {
            null -> JsonObject.EMPTY
            is JsonObject -> v
            else -> throw StoreFormatException("prefs", "the preview's \"prefs\" is not an object")
        }
        return put("prefs", Merge.prefs(mine, their))
    }

    private fun mergeWeights(text: String?): Boolean {
        val their = theirList("wlog", text) ?: return false
        if (their.isEmpty()) return true
        return put("wlog", JsonArray(Merge.weights(mine("wlog"), their)))
    }

    /**
     * Keys that go together, taken over to the character, for as long as the
     * preview holds what it was given under each of them. A key that already
     * holds the classic app's text counts as given, so a copy that was cut
     * short is finished at the next start. True if anything was written.
     */
    private fun copy(keys: List<String>, given: HashMap<String, String>): Boolean {
        val theirs = keys.associateWith(::classic)
        val mine = keys.associateWith(store::text)
        if (keys.any { mine[it] != theirs[it] && mine[it] != given[it] }) return false
        var wrote = false
        for (k in keys) {
            val text = theirs[k]
            if (mine[k] != text) {
                if (!store.putText(k, text)) {
                    troubles += "the preview's \"$k\" could not be stored"
                    continue
                }
                wrote = true
            }
            if (text == null) given.remove(k) else given[k] = text
        }
        return wrote
    }

    // ————— the note —————

    private fun readNote(): Note {
        val none = Note(null, emptyMap(), emptyMap())
        val text = store.text(NOTE) ?: return none
        val note = try { Json.parse(text) } catch (e: JsonParseException) { return none }
        if (note !is JsonObject || !Js.strictEquals(note["format"], FORMAT.toDouble())) return none
        val seen = HashMap<String, Print>()
        for ((k, v) in (note["seen"] as? JsonObject)?.entries.orEmpty()) {
            val pair = (v as? JsonArray)?.items ?: continue
            val length = pair.getOrNull(0) as? JsonNumber ?: continue
            val mark = pair.getOrNull(1) as? JsonString ?: continue
            seen[k] = Print(length.value.toInt(), mark.value)
        }
        val given = HashMap<String, String>()
        for ((k, v) in (note["given"] as? JsonObject)?.entries.orEmpty()) if (v is JsonString) given[k] = v.value
        return Note((note["at"] as? JsonNumber)?.value?.toLong(), seen, given)
    }

    private fun asText(note: Note): String = Json.stringify(
        JsonObject.build {
            put("format", FORMAT)
            note.at?.let { put("at", it) }
            put("seen", JsonObject.build { for (k in MERGED) note.seen[k]?.let { put(k, JsonArray(listOf(JsonNumber(it.length), JsonString(it.mark)))) } })
            put("given", JsonObject.build { for (k in COPIED) note.given[k]?.let { put(k, it) } })
        },
    )

    private fun writeNote(note: Note, was: Note) {
        // Nothing taken in and nothing noted before: a device without the classic app keeps no note.
        if (note.at == null && note.seen.isEmpty() && note.given.isEmpty()) return
        val text = asText(note)
        if (text == asText(was)) return
        if (!store.putText(NOTE, text)) troubles += "what was taken in could not be noted"
    }
}
