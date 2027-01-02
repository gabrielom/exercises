package exercises.core

import exercises.core.json.Js
import exercises.core.json.JsTypeError
import exercises.core.json.Json
import exercises.core.json.JsonArray
import exercises.core.json.JsonObject
import exercises.core.json.JsonParseException
import exercises.core.json.JsonValue

/**
 * Takes what another copy of the data on this device holds into a store, by
 * the rules of sync ([Merge]). Until the cutover the classic app and the
 * preview keep their data beside each other, and each is to the other what a
 * second device is: the preview takes in what the classic app has logged
 * ([Preview]), and at the cutover the classic app's data takes in what was
 * logged in the preview ([Takeover]).
 *
 * Each of the three pieces is taken in whole or not at all, and says which
 * it was. Taking the same thing in twice changes nothing.
 *
 * @param store where it goes
 * @param theirs what the other copy is called in what is said of it, such as "the classic app's"
 * @param ours the same for what lies in [store]
 */
internal class Intake(private val store: Store, private val theirs: String, private val ours: String) {
    companion object {
        /** A stored text as a value. One that is not JSON counts as none, as it does in the classic app. */
        fun read(text: String?): JsonValue? = if (text == null) null else try { Json.parse(text) } catch (e: JsonParseException) { null }
    }

    /** What stood in the way, in a few words each. Whoever begins a new round empties it. */
    val troubles = ArrayList<String>()

    /** The union of the two logs, without what either side has deleted: what a sync does. */
    fun log(logText: String?, deletedText: String?): Boolean = piece {
        val theirLog = theirList("log", logText) ?: return@piece false
        val theirDeleted = theirList("deleted", deletedText) ?: return@piece false
        if (theirLog.isEmpty() && theirDeleted.isEmpty()) return@piece true
        val deleted = LinkedHashMap<Any?, JsonValue>()
        for (key in mine("deleted") + theirDeleted) Js.identity(key).let { if (it !in deleted) deleted[it] = key }
        val log = Merge.logs(mine("log"), theirLog).filter { Store.logKey(it) !in deleted }
        put("log", JsonArray(log)) && put("deleted", JsonArray(deleted.values.toList()))
    }

    /** The preferences of both, and for an exercise that both have some for the newer ones. */
    fun prefs(text: String?): Boolean = piece {
        val their = when (val v = read(text)) {
            null -> return@piece true
            is JsonObject -> v
            else -> { troubles += "$theirs \"prefs\" is not an object"; return@piece false }
        }
        val mine = when (val v = store.get("prefs")) {
            null -> JsonObject.EMPTY
            is JsonObject -> v
            else -> throw StoreFormatException("prefs", "$ours \"prefs\" is not an object")
        }
        put("prefs", Merge.prefs(mine, their))
    }

    /**
     * The weight changes of both, and for an exercise that both changed on
     * one day the newer change. A deletion is such a change as well. Without
     * [deletions] those of the other copy are left out.
     */
    fun weights(text: String?, deletions: Boolean = true): Boolean = piece {
        val their = (theirList("wlog", text) ?: return@piece false).filter { deletions || !Js.truthy(Js.prop(it, "deleted")) }
        if (their.isEmpty()) return@piece true
        put("wlog", JsonArray(Merge.weights(mine("wlog"), their)))
    }

    /** The other copy's list under a key, empty if there is none. Null, with the trouble noted, if what is there is no list. */
    private fun theirList(k: String, text: String?): List<JsonValue>? = when (val v = read(text)) {
        null -> emptyList()
        is JsonArray -> v.items
        else -> null.also { troubles += "$theirs \"$k\" is not a list" }
    }

    private fun mine(k: String): List<JsonValue> = when (val v = store.get(k)) {
        null -> emptyList()
        is JsonArray -> v.items
        else -> throw StoreFormatException(k, "$ours \"$k\" is not a list")
    }

    private fun put(k: String, value: JsonValue): Boolean {
        store.set(k, value)
        if (k !in store.failedWrites.value) return true
        troubles += "$ours \"$k\" could not be stored"
        return false
    }

    /** One piece. Where a key holds what the merge cannot work with, nothing of the piece is written. */
    private inline fun piece(merge: () -> Boolean): Boolean = try {
        merge()
    } catch (e: StoreFormatException) {
        troubles += e.message ?: "$ours \"${e.key}\" is not what it should be"
        false
    } catch (e: JsTypeError) {
        // A list that holds something which is no record, such as null. The classic app stops at the same place.
        troubles += "a record could not be read: " + (e.message ?: "no reason given")
        false
    }
}
