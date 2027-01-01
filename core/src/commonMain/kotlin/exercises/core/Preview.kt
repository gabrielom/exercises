package exercises.core

import exercises.core.json.Js
import exercises.core.json.JsTypeError
import exercises.core.json.Json
import exercises.core.json.JsonArray
import exercises.core.json.JsonNull
import exercises.core.json.JsonNumber
import exercises.core.json.JsonObject
import exercises.core.json.JsonParseException
import exercises.core.json.JsonString
import exercises.core.json.JsonValue
import kotlin.math.abs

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
 * gist, and reaches the classic app as it does from any other device. (Of
 * relays, [RelaySync], the classic app knows nothing.)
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

        /**
         * What is said before the preview's weight changes are cleared while
         * it shares no gist. The classic app's words speak of one, and what
         * is cleared here stays cleared here alone.
         */
        const val ON_CLEARING_WEIGHTS = "This clears them in the preview only. The classic app keeps its own."

        /** Merged into the preview's own. */
        val MERGED = listOf("log", "deleted", "prefs", "wlog")

        /** Copied as they are, until the preview changes them. */
        val COPIED = listOf("settings", "routine", "routineDone")

        private const val NOT_REMOVED = "the preview's data could not be removed first"

        private const val FNV_OFFSET = -0x340d631b7bdddcdbL    // cbf29ce484222325
        private const val FNV_PRIME = 0x100000001b3L

        /**
         * A mark that two texts share only if they are the same text, as far
         * as anyone can tell: 64-bit FNV-1a over the text's UTF-16 code
         * units, the low byte of each first, in sixteen hexadecimal digits.
         */
        internal fun fingerprint(text: String): String = hash(text).toULong().toString(16).padStart(16, '0')

        /** The same as a number. */
        internal fun hash(text: String): Long {
            var h = FNV_OFFSET
            for (c in text) {
                h = (h xor (c.code and 0xff).toLong()) * FNV_PRIME
                h = (h xor (c.code ushr 8).toLong()) * FNV_PRIME
            }
            return h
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

    private val intake = Intake(store, "the classic app's", "the preview's")
    private val troubles get() = intake.troubles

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
        if (moved("log", "deleted") && intake.log(theirs["log"], theirs["deleted"])) took("log", "deleted")
        if (moved("prefs") && intake.prefs(theirs["prefs"])) took("prefs")
        if (moved("wlog") && intake.weights(theirs["wlog"])) took("wlog")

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
    fun setupCode(): String? = Sync.setupCode(Intake.read(classic("sync")))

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
        val removed = store.putText(NOTE, null) && remove(MERGED + COPIED)
        follow()
        if (!removed) troubles += NOT_REMOVED
        return troubles.isEmpty()
    }

    // ————— what the preview holds alone —————
    // Until it syncs, the preview is a place to try things out in, and it says
    // so. From the first sync on, whatever it holds is every device's. So this
    // comes before that one ([Settings.connect], [GistSync.first]).

    /** What the preview holds beside what the classic app does. */
    class Own internal constructor(
        /** Sets that the classic app does not have. */
        val sets: Int,
        /** Exercises whose weight, reps or the like were changed here since the classic app's were, or that have a weight change in the log that the classic app does not have. */
        val exercises: Int,
        /** Something that the classic app has was deleted here, a set or a weight change. */
        val deleted: Boolean,
    ) {
        /** There is something that would go to the other devices. */
        val any: Boolean get() = sets > 0 || exercises > 0
    }

    /** What the preview holds alone, as things stand. */
    fun own(): Own {
        val sets = theirs("log").mapTo(HashSet(), Store::logKey)
        val weights = theirs("wlog").associateBy(Store::weightKey)
        val prefs = Intake.read(classic("prefs")) as? JsonObject
        val (goneSets, _) = deletedSets()
        val (goneWeights, _) = deletedWeights()
        val chosen = (store.get("prefs") as? JsonObject)?.entries.orEmpty().filter { (id, mine) -> isNewer(id, mine, prefs?.get(id)) }.map { it.key }
        val changed = mine("wlog").filter { !isDeletion(it) && isAnother(it, weights[Store.weightKey(it)]) }.map { Js.str(Js.prop(it, "ex")) }
        return Own(
            sets = mine("log").count { Store.logKey(it) !in sets },
            exercises = (chosen + changed).distinct().size,
            deleted = goneSets.any { Js.str(it) in sets } || goneWeights.any { Store.weightKey(it) in weights.keys },
        )
    }

    /**
     * Nothing of it goes along: the classic app's sets, preferences and
     * weight changes in the place of the preview's. The theme and the
     * routine, which no sync carries, stay as they are. True if the
     * preview's could be taken away.
     */
    fun leaveOut(): Boolean {
        val removed = seeAnew() && remove(MERGED)
        follow(routineToo = false)
        if (!removed) troubles += NOT_REMOVED
        return removed
    }

    /**
     * What was deleted in the preview alone comes back: whoever tried out
     * there what a button does had no other device in mind, and to those a
     * deletion is one for good. False if the deletions could not be taken
     * back, and then nothing may go out.
     */
    fun comeBack(): Boolean {
        val (goneSets, sets) = deletedSets()
        val (goneWeights, weights) = deletedWeights()
        if (goneSets.isEmpty() && goneWeights.isEmpty()) return true
        if (!seeAnew()) return false
        if (goneSets.isNotEmpty() && !store.putText("deleted", Json.stringify(JsonArray(sets)))) return false
        if (goneWeights.isNotEmpty() && !store.putText("wlog", Json.stringify(JsonArray(weights)))) return false
        follow(routineToo = false)
        return true
    }

    /** The preview's marks of deleted sets: those that the classic app does not have, and the others. */
    private fun deletedSets(): Pair<List<JsonValue>, List<JsonValue>> {
        val theirs = theirs("deleted").mapTo(HashSet(), Js::identity)
        return mine("deleted").partition { Js.identity(it) !in theirs }
    }

    /** The preview's weight changes, among which a deletion is a record like any other: the deletions that the classic app does not have, and the others. */
    private fun deletedWeights(): Pair<List<JsonValue>, List<JsonValue>> {
        val theirs = theirs("wlog").associateBy(Store::weightKey)
        return mine("wlog").partition { mine ->
            val change = theirs[Store.weightKey(mine)]
            isDeletion(mine) && (change == null || !isDeletion(change) && !isBack(change))
        }
    }

    private fun isDeletion(record: JsonValue): Boolean = Js.truthy(Js.prop(record, "deleted"))

    /**
     * The weight was last set on the day of this change of the classic app's,
     * to what it was before it. The log has no change on such a day
     * ([Store.logWeightChange]), and nobody has deleted one.
     */
    private fun isBack(change: JsonValue): Boolean {
        val chosen = (store.get("prefs") as? JsonObject)?.get(Js.str(Js.prop(change, "ex"))) as? JsonObject ?: return false
        val at = Js.num(chosen["_ts"])
        return Js.strictEquals(chosen["weight"], Js.prop(change, "from")) && abs(at) <= 8.64e15 && clock.localDay(at.toLong()) == Js.str(Js.prop(change, "d"))
    }

    /** A weight change that the classic app does not have, or has as an older one that says something else. */
    private fun isAnother(mine: JsonValue, theirs: JsonValue?): Boolean =
        theirs == null || Store.time(mine) > Store.time(theirs) && !Js.strictEquals(Js.prop(mine, "to"), Js.prop(theirs, "to"))

    /**
     * What was chosen here for an exercise would take the place of what was
     * chosen in the classic app ([Merge.prefs]), and is something else. The
     * player writes the repetitions down with every set, so most of what
     * is written there is what the programme says or what both have.
     */
    private fun isNewer(id: String, mine: JsonValue, theirs: JsonValue?): Boolean {
        fun at(prefs: JsonValue?): Double = Js.num(Js.or((prefs as? JsonObject)?.get("_ts"), JsonNumber(0)))
        fun holds(prefs: JsonValue?): Map<String, String> {
            val chosen = (prefs as? JsonObject)?.entries.orEmpty().filter { it.key != "_ts" && it.value !== JsonNull }.associate { it.key to it.value }
            return (Catalog.byId(id)?.let(Rules::programme).orEmpty() + chosen).mapValues { Json.stringify(it.value) }
        }
        return at(mine) >= at(theirs) && holds(mine) != holds(theirs)
    }

    /** The next [follow] takes in all that the classic app holds, and not only what has changed since the last. */
    private fun seeAnew(): Boolean = readNote().let { it.seen.isEmpty() || store.putText(NOTE, asText(Note(it.at, emptyMap(), it.given))) }

    private fun remove(keys: List<String>): Boolean = keys.map { store.putText(it, null) }.all { it }

    /** A list of one of the two, without what is no record. None where there is no list. */
    private fun mine(k: String): List<JsonValue> = records(store.get(k))
    private fun theirs(k: String): List<JsonValue> = records(Intake.read(classic(k)))
    private fun records(list: JsonValue?): List<JsonValue> = (list as? JsonArray)?.items.orEmpty().filter { it !== JsonNull }

    // ————— the classic app's side: read, and never written —————

    private fun classic(k: String): String? = try { storage.read(Store.CLASSIC_PREFIX + k) } catch (e: StorageException) { null }

    // ————— the preview's side —————

    /**
     * Keys that go together, taken over to the character, for as long as the
     * preview holds what it was given under each of them. A key that already
     * holds the classic app's text counts as given, so a copy that was cut
     * short is finished at the next start. True if anything was written.
     */
    private fun copy(keys: List<String>, given: HashMap<String, String>): Boolean {
        val theirs = keys.associateWith(::classic)
        val mine = keys.associateWith(store::text)
        if (ownWay(keys, given)) return false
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

    /** Under one of these keys the preview holds something else than the classic app does and than it was last given: it was changed here. */
    private fun ownWay(keys: List<String>, given: Map<String, String>): Boolean =
        keys.any { k -> store.text(k).let { it != classic(k) && it != given[k] } }

    /** The same for whoever ends the preview ([Takeover]). */
    internal fun ownWay(keys: List<String>): Boolean = ownWay(keys, readNote().given)

    /** Under one of these keys the classic app holds something else than the preview was last given. */
    internal fun theirsMoved(keys: List<String>): Boolean = readNote().given.let { given -> keys.any { classic(it) != given[it] } }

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
