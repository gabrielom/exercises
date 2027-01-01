package exercises.core

import exercises.core.json.Js
import exercises.core.json.JsonNumber
import exercises.core.json.JsonObject
import exercises.core.json.JsonValue

/** Whose data the app works on, and so what it is to the classic app. */
enum class Stage {
    /** Beside the classic app, on data of its own that it brings up to the classic app's ([Preview]). */
    PREVIEW,

    /** In the classic app's place and on its data. What was logged in the preview is taken in ([Takeover]). */
    LIVE,
}

/**
 * The end of the preview. From the cutover on v2 works on the classic app's
 * own data, under "exercises.", so what is logged in either of the two is
 * there in the other. What the preview still holds under "exv2.data." is
 * taken in at the start of the app, one piece after another:
 *
 * - The sets that were logged in the preview are added. Nothing that the
 *   classic app has is lost by it: a set or a weight change that was deleted
 *   in the preview alone, perhaps only to see what happens, stays. Where the
 *   preview shared the gist, or synced through relays, a deletion was one for
 *   every device, and is one here.
 * - Of the preferences and of the weight changes the newer ones stay, as in
 *   a sync ([Merge]).
 * - The theme, and where the routine stands, are as they were in the
 *   preview if they were ever changed there: v2 goes on as it was. Where the
 *   classic app's routine has gone on as well, the one that finished a série
 *   last says where it stands.
 * - The app syncs with the gist that the classic app syncs with, or else
 *   with the preview's, and through the relays that the preview did. The
 *   classic app knows of none. The preview's name stays on the list of devices
 *   there until it has been silent for [Merge.STALE_DAYS] days, like that of
 *   any device that is gone. Taken off now, the next sync of another device
 *   would put it back: each keeps the list, and the lists are joined.
 *
 * A piece is deleted from the preview's data once it is stored in its new
 * place, and not before. So what lies there is what has not been taken in
 * yet, and no note of it has to be kept: a piece that did not go through is
 * tried again at the next start, and if an older build of the preview is
 * opened once more, what it logs is taken in as well.
 *
 * @param store the classic app's data
 */
internal class Takeover(private val storage: Storage, private val store: Store, clock: Clock, device: DeviceIdentity) {
    private companion object {
        /** The two keys that say where the routine stands. They go together. */
        val ROUTINE = listOf("routine", "routineDone")
    }

    init {
        require(store.prefix == Store.CLASSIC_PREFIX) { "the preview's data goes to the classic app's keys and nowhere else" }
    }

    private val old = Store(storage, clock, device, Preview.DATA_PREFIX)
    private val preview = Preview(storage, old, clock)
    private val intake = Intake(store, "the preview's", "the app's")
    private val troubles get() = intake.troubles

    /** What kept the last [run] from taking everything in, in a few words, or null. */
    val trouble: String? get() = troubles.joinToString("; ").ifEmpty { null }

    /** Takes in what is there. It comes before anything reads the data. */
    fun run() {
        troubles.clear()
        val shared = shared()
        piece("log", "deleted") { intake.log(old.text("log"), if (shared) old.text("deleted") else null) }
        piece("prefs") { intake.prefs(old.text("prefs")) }
        piece("wlog") { intake.weights(old.text("wlog"), deletions = shared) }
        piece("settings") { !preview.ownWay(listOf("settings")) || put("settings") }
        piece("routine", "routineDone") { !goesOn() || ROUTINE.all(::put) }
        // The connections say whether the preview's deletions were everybody's, so they go after all of these.
        if ((Preview.MERGED + Preview.COPIED).any { old.text(it) != null }) return
        if (listOf(::gist to "sync", ::secret to RelaySync.KEY).all { (of, key) -> of(store) != null || of(old) == null || put(key) }) forget()
    }

    /** What is under some of the preview's keys goes once it has been taken in. */
    private inline fun piece(vararg keys: String, take: () -> Boolean) {
        if (keys.all { old.text(it) == null } || !take()) return
        for (k in keys) if (!old.putText(k, null)) troubles += "the preview's \"$k\" could not be removed"
    }

    /** The preview's text under a key in place of the app's, to the character. */
    private fun put(k: String): Boolean = store.putText(k, old.text(k)).also { if (!it) troubles += "the app's \"$k\" could not be stored" }

    /** The routine goes on from where it stood in the preview. */
    private fun goesOn(): Boolean = preview.ownWay(ROUTINE) && (!preview.theirsMoved(ROUTINE) || finished(old) >= finished(store))

    /** When the last série was finished, as far as a copy of the data knows. */
    private fun finished(store: Store): Double =
        (store.get("routineDone") as? JsonObject)?.entries.orEmpty().maxOfOrNull { (_, at) -> (at as? JsonNumber)?.value ?: 0.0 } ?: 0.0

    /** The gist that a copy of the data syncs with, or null. */
    private fun gist(store: Store): JsonValue? =
        store.get("sync")?.takeIf(Js::truthy)?.takeIf { Js.truthy(Js.prop(it, "token")) }?.let { Js.prop(it, "gistId") }?.takeIf(Js::truthy)

    /** What stands for the relays that a copy of the data syncs through, or null. */
    private fun secret(store: Store): JsonValue? = (store.get(RelaySync.KEY) as? JsonObject)?.get("secret")?.takeIf(Js::truthy)

    /**
     * What was deleted in the preview was deleted on every device: it has
     * synced with those that the app syncs with from now on. Before its first
     * sync a deletion was still the preview's alone ([GistSync.first]).
     */
    private fun shared(): Boolean = listOf("sync" to ::gist, RelaySync.KEY to ::secret).any { (key, of) ->
        val theirs = of(old)?.takeIf { Js.truthy(Js.prop(old.get(key)!!, "lastSync")) }
        theirs != null && of(store).let { ours -> ours == null || Js.strictEquals(theirs, ours) }
    }

    /** Deletes whatever is left of the preview's data: once every piece has gone, and when all the app's data are deleted. */
    fun forget() {
        try {
            for (key in storage.keys()) if (key.startsWith(Preview.DATA_PREFIX)) storage.remove(key)
        } catch (e: StorageException) {
            troubles += "what the preview had left could not be removed"
        }
    }
}
