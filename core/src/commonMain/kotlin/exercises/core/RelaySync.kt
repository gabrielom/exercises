package exercises.core

import exercises.core.json.Js
import exercises.core.json.JsTypeError
import exercises.core.json.Json
import exercises.core.json.JsonArray
import exercises.core.json.JsonBool
import exercises.core.json.JsonNumber
import exercises.core.json.JsonObject
import exercises.core.json.JsonString
import exercises.core.json.JsonValue
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlin.coroutines.Continuation
import kotlin.coroutines.EmptyCoroutineContext
import kotlin.coroutines.startCoroutine
import kotlin.coroutines.suspendCoroutine

/** What is known of one relay since the app was started. */
class RelayReport(
    val address: String,
    val state: State,
    /** Why it did not go through, in a few words: the relay's own, if it said any. */
    val why: String? = null,
    /** How many parts of what this device has it still lacks, where it takes only a few at a time ([State.PAUSED]). 0: that is not known. */
    val lacks: Int = 0,
    /** It will be a while until it takes more, and not a minute or two. */
    val long: Boolean = false,
) {
    enum class State {
        /** It has not been asked yet. */
        UNASKED,

        /** It is being asked. */
        ASKED,

        /** It holds all that this device has. */
        THROUGH,

        /** It takes only a few messages at a time. What it lacks it gets later, by itself. */
        PAUSED,

        /** It could not be reached, was silent, or did not take what it was sent. */
        FAILED,
    }
}

/**
 * Sync through relays, with no account anywhere: the devices of a user share
 * a secret, and leave the data for each other at a few public relays, which
 * keep it and hand it out (Nostr, NIP-01 and NIP-78). A relay sees when
 * something is left there and how long it is, and nothing of what it says
 * ([RelaySeal]).
 *
 * Each relay holds everything, and every device asks all of them in each
 * round. So any one of them can be gone, silent or full: what a device has
 * left at the others is found there, and is brought to the one that lacks it.
 * What two devices log at the same time is joined by the rules of the shared
 * file ([Merge]), which is still there for those who sync through a gist
 * ([GistSync]). A device can do both.
 *
 * A round is one [Visit] to each relay, all at the same time. A visit reads
 * what is new at its relay, merges it, and leaves what the relay lacks. What
 * one visit brings the others leave at theirs before the round is over.
 *
 * Nothing in here waits by itself. A visit goes on when its relay has said
 * something, and [dueAt] says until when that is waited for, and when the
 * next round is to begin.
 */
class RelaySync(private val store: Store, private val clock: Clock, private val sockets: Sockets = NoSockets, private val secrets: Secrets = NoSecrets) {
    companion object {
        /**
         * The key that holds what this device needs to sync through relays:
         * `{ secret, relays, relaysAt, lastSync, leaving, known, pace }`. No
         * backup carries it, and it goes when all data are deleted.
         *
         * "relays" is the list, and "relaysAt" when it was last changed on
         * any device: the newest list is everybody's. "leaving" are those
         * that were taken off it here and have not been told, with the
         * moment. "known" says of each relay "at", when the newest was made
         * that it held, in seconds, "full", when all of it was read last, and
         * "holds", the mark of each part as this device had it when the relay
         * was seen to hold it ([RelayContent.mark]). "pace" says how much a
         * relay takes, of those that have asked for a pause ([Pace]).
         */
        const val KEY = "relays"

        /** The relays that are proposed for a start. */
        val PROPOSED = listOf("wss://relay.damus.io", "wss://nos.lol", "wss://relay.primal.net")

        /** How long a relay may take until the line is open. */
        const val OPENING_MS = 8000L

        /** And how long once the round is through with another one: one relay that is gone holds nobody up. */
        const val OPENING_LATE_MS = 3000L

        /** How long an open line may be silent while an answer is waited for. */
        const val ANSWER_MS = 10_000L

        /** And how long a visit may take in all. What it has done by then is not done again by the next one. */
        const val VISIT_MS = 180_000L

        /** All that a relay holds is read again after this time, in case it has lost something. */
        const val FULL_AFTER_MS = 7 * Calendar.DAY_MS

        /**
         * A relay that asks for a pause gets this one, and is then not sent
         * more within any such time than half of what it took before it asked:
         * two devices at home are one address to it. Relays count by the
         * minute. The rest is for two clocks that do not run alike.
         */
        const val PAUSE_MS = 70_000L

        /** One that turns the device away altogether gets this one. */
        const val LONG_PAUSE_MS = 3_600_000L

        /** Each time that it asks again in a row the pause is twice as long, up to this. */
        const val LONGEST_PAUSE_MS = Calendar.DAY_MS

        /** A pause of which more than this is left is called a long one. */
        private const val A_WHILE_MS = 600_000L

        /**
         * How many messages within [PAUSE_MS] a relay gets from one device
         * though it has not asked for a pause yet, of those that are proposed.
         * That one took six from an address in the network, asked for a pause,
         * and turned away whoever went on (docs/rewrite/M10.md, "What the
         * three relays did").
         */
        private val AT_MOST = mapOf("wss://relay.damus.io" to 3)

        /** A relay that was taken off the list and cannot be told is forgotten after this time. */
        const val LEAVING_MS = 30 * Calendar.DAY_MS

        /** More than this no visit listens to. */
        const val MOST_LINES = 5000
        const val MOST_TEXT = 32_000_000

        /** After so many parts that a relay did not take no other is offered to it. */
        private const val MOST_REFUSALS = 3

        /** What is read again before the newest that was seen: clocks differ, and two devices can write at the same time. */
        private const val OVERLAP_S = 86_400L

        /** What a sync writes on this device. */
        private val WRITTEN = listOf("log", "prefs", "deleted", "wlog", "devices")

        // What went wrong, in few words.
        private const val NO_LINE = "no connection"
        private const val NO_ANSWER = "no answer"
        private const val HUNG_UP = "it hung up"
        private const val TOO_MUCH = "it sends too much"
        private const val NONE_REACHED = "no relay could be reached"
        private const val NOT_STORED = "this device could not store it"
        private const val NOT_READ = "the data could not be read"
        private const val CANNOT = "this browser cannot encrypt or sign"
        private const val REFUSED = "it refused"
        private const val PAUSE = "the relay wants a pause"
        /** What a relay that turns somebody away says first. The word is not among those of the papers, and one of them says it. */
        private const val TURNED_AWAY = "banned:"

        internal const val DAMAGED = "that setup code is damaged — copy it again"
        internal const val NO_CODE = "that is no setup code"

        /** One of the first kind was pasted into the field for one of these. */
        internal const val FOR_GITHUB = "that setup code is for GitHub, not for relays"

        /** What a relay says of itself, short and with nothing in it that the app cannot write. */
        internal fun words(said: String?): String = said.orEmpty().filter { it in ' '..'~' }.trim().let { if (it.length > 80) it.take(79) + "…" else it }

        private fun word(line: List<JsonValue>, i: Int): String? = (line.getOrNull(i) as? JsonString)?.value
    }

    /** It did not go through, with what is said of it. */
    private class Trouble(message: String) : Exception(message)

    /** The relay gets no more for now, and still lacks so many parts. */
    private class Paused(val lacks: Int) : Exception()

    /** What has come cannot be taken in on this device. That is not the relay's fault, and the sync has failed however many others are through. */
    private class NotTaken(message: String) : Exception(message)

    /** This device was disconnected meanwhile, or everything on it was deleted. */
    private class Left : Exception()

    private val sync = Sync(store, clock)
    private val cut = RelayParts(store, clock)

    /** There is a way to relays at all. A build that was handed none does not sync through them, whatever is stored. */
    val possible: Boolean get() = sockets !== NoSockets && secrets !== NoSecrets

    // ————— what is stored —————

    private fun stored(): JsonObject? = (store.get(KEY) as? JsonObject)?.takeIf { secretOf(it) != null }

    private fun secretOf(c: JsonObject): String? = (c["secret"] as? JsonString)?.value?.takeIf { RelayCode.secret(it) != null }

    private fun addresses(v: JsonValue?): List<String> =
        RelayContent.items(v).mapNotNull { (it as? JsonString)?.value?.let(RelayAddress::read) }.distinct().take(RelayAddress.MOST)

    private fun number(v: JsonValue?): Double = (v as? JsonNumber)?.value ?: 0.0

    /** This device syncs through relays. */
    val connected: Boolean get() = stored() != null

    /** The relays that the devices meet at. */
    val relays: List<String> get() = stored()?.let { addresses(it["relays"]) }.orEmpty()

    /** When a round last went through, as it is stored. */
    internal fun lastSync(): JsonValue? = stored()?.get("lastSync")

    /** A first round has gone through, so what is here is at the relays as well. */
    internal val synced: Boolean get() = Js.truthy(lastSync())

    /**
     * Called before anything that is stored here meets what the relays hold,
     * on a device that has not synced through them yet. False if nothing may
     * go out ([GistSync.first]).
     */
    internal var first: () -> Boolean = { true }

    /** How many sets are stored here. */
    private fun sets(): Int = (store.get("log") as? JsonArray)?.size ?: 0

    /** What another device needs to join, or null where this one does not sync. It is as much of a secret as the data are. */
    fun setupCode(): String? = stored()?.let { RelayCode.write(RelayCode.secret(secretOf(it)!!)!!, addresses(it["relays"])) }

    private fun keep(c: JsonObject) {
        store.set(KEY, c)
    }

    private fun jsonOf(relays: List<String>): JsonArray = JsonArray(relays.map(::JsonString))

    // ————— which relays —————

    /** Another relay. Every device meets there from its next round on. False: it is on the list already, or that is full. */
    internal fun add(address: String): Boolean {
        val c = stored() ?: return false
        val list = addresses(c["relays"])
        if (address in list || list.size >= RelayAddress.MOST) return false
        change(c, list + address)
        return true
    }

    /** One relay less. The last one stays. What it holds stays there, until it deletes it. */
    internal fun remove(address: String): Boolean {
        val c = stored() ?: return false
        val list = addresses(c["relays"])
        if (address !in list || list.size == 1) return false
        change(c, list - address)
        return true
    }

    /**
     * The new list goes to the relays on it, and once more to one that was
     * taken off: a device that has not synced for a while may know none but
     * that one.
     */
    private fun change(c: JsonObject, list: List<String>) {
        val now = clock.nowMs()
        val leaving = leaving(c) + addresses(c["relays"]).filter { it !in list }.associateWith { now.toDouble() } - list.toSet()
        keep(c.edit {
            put("relays", jsonOf(list))
            put("relaysAt", maxOf(now.toDouble(), number(c["relaysAt"]) + 1))
            put("leaving", JsonObject.build { for ((address, at) in leaving) put(address, at) })
        })
        changed()
        tell()
    }

    private fun leaving(c: JsonObject): Map<String, Double> {
        val now = clock.nowMs()
        return (c["leaving"] as? JsonObject)?.entries.orEmpty().associate { (address, at) -> address to number(at) }.filterValues { now - it < LEAVING_MS }
    }

    /** What the devices tell each other of the relays. One object for as long as it says the same. */
    private var word = JsonObject.EMPTY

    private fun toTell(c: JsonObject): JsonObject {
        val now = JsonObject.build {
            put("t", number(c["relaysAt"]))
            put("list", jsonOf(addresses(c["relays"])))
        }
        if (Json.stringify(now) != Json.stringify(word)) word = now
        return word
    }

    /** Another device has told of the relays. The newest list counts. */
    private fun adopt(said: JsonObject) {
        val c = stored() ?: return
        val list = addresses(said["list"])
        if (list.isEmpty() || number(said["t"]) <= number(c["relaysAt"])) return
        keep(c.edit {
            put("relays", jsonOf(list))
            put("relaysAt", number(said["t"]))
        })
    }

    // ————— what is known of a relay —————

    private class Known(val at: Long, val full: Double, val holds: Map<String, String>)

    private fun known(address: String): Known? = ((stored()?.get("known") as? JsonObject)?.get(address) as? JsonObject)?.let { k ->
        Known(number(k["at"]).toLong(), number(k["full"]), (k["holds"] as? JsonObject)?.entries.orEmpty().associate { (part, mark) -> part to Js.str(mark) })
    }

    /** Keeps what a visit has found out. Of a relay that is not on the list any more nothing is kept. */
    private fun note(address: String, known: Known) {
        val c = stored() ?: return
        val list = addresses(c["relays"])
        val all = (c["known"] as? JsonObject ?: JsonObject.EMPTY).edit {
            for (other in (c["known"] as? JsonObject)?.keys.orEmpty()) if (other !in list) remove(other)
            if (address in list) {
                put(address, JsonObject.build {
                    put("at", known.at)
                    put("full", known.full)
                    put("holds", JsonObject.build { for ((part, mark) in known.holds) put(part, mark) })
                })
            }
        }
        keep(c.with("known", all))
    }

    // ————— how much a relay takes —————
    // A relay that is for everybody takes only so much from each. Some count by the minute, ask for a pause when it is too much, and turn away
    // for a long time whoever goes on. So such a relay is left alone until the pause is over, and is then sent less at a time than it has taken.

    /** What a relay has said of how much it takes. */
    private class Pace(
        /** How many messages it gets within [PAUSE_MS], or 0: that is not known. */
        val most: Int,
        /** How often in a row it has asked for one. */
        val times: Int,
        /** When it last did. */
        val asked: Double,
        /** When it gets more, because it still lacks something, or 0: it lacks nothing that it will not get anyway. */
        val until: Long,
    )

    private fun pace(address: String): Pace? = ((stored()?.get("pace") as? JsonObject)?.get(address) as? JsonObject)?.let { p ->
        Pace(number(p["most"]).toInt(), number(p["times"]).toInt(), number(p["asked"]), number(p["until"]).toLong())
    }

    private fun keepPace(address: String, pace: Pace) {
        val c = stored() ?: return
        val visited = addresses(c["relays"]) + leaving(c).keys
        keep(c.with("pace", (c["pace"] as? JsonObject ?: JsonObject.EMPTY).edit {
            for (other in (c["pace"] as? JsonObject)?.keys.orEmpty()) if (other !in visited) remove(other)
            if (address in visited) {
                put(address, JsonObject.build {
                    put("most", pace.most)
                    put("times", pace.times)
                    put("asked", pace.asked)
                    put("until", pace.until)
                })
            }
        }))
    }

    /** When something was sent to a relay last. What is older than [PAUSE_MS] is dropped by whoever looks. */
    private val sent = HashMap<String, ArrayDeque<Long>>()

    private fun sentLately(address: String): ArrayDeque<Long> = sent.getOrPut(address) { ArrayDeque() }.also { all ->
        val now = clock.nowMs()
        all.removeAll { now - it !in 0 until PAUSE_MS }
    }

    /** The moment of which a pause speaks, if it is still to come. One that is further away than any pause was noted by a clock that went wrong. */
    private fun Pace.ahead(now: Long): Long? = until.takeIf { it - now in 1..LONGEST_PAUSE_MS }

    /** From when on a relay takes another message from this device, or null: it does now. */
    private fun from(address: String): Long? {
        val now = clock.nowMs()
        val pace = pace(address)
        pace?.ahead(now)?.let { return it }
        // What it once said counts for as long as what was seen there.
        val most = pace?.most?.takeIf { it > 0 && now - pace.asked in 0.0..FULL_AFTER_MS.toDouble() } ?: AT_MOST[address] ?: return null
        val lately = sentLately(address)
        return if (lately.size < most) null else lately[lately.size - most] + PAUSE_MS
    }

    /** It was too much for a relay: the last message that it was sent, or a question, which says nothing of how many messages it takes. */
    private fun tooMuch(address: String, said: String, message: Boolean) {
        val now = clock.nowMs()
        val was = pace(address)
        // All of the last messages but the last one were taken.
        val most = if (message) maxOf(1, (sentLately(address).size - 1) / 2) else was?.most ?: 0
        val times = (was?.times ?: 0) + 1
        val first = if (said.startsWith(TURNED_AWAY)) LONG_PAUSE_MS else PAUSE_MS
        val pause = minOf(LONGEST_PAUSE_MS, first shl minOf(times - 1, 12))
        keepPace(address, Pace(most, times, now.toDouble(), now + pause))
    }

    /** The relays that still lack something and are left alone until they take it, with the moment. */
    private fun pausing(): Map<String, Long> {
        val c = stored() ?: return emptyMap()
        if (c["pace"] == null) return emptyMap()
        return (addresses(c["relays"]) + leaving(c).keys).mapNotNull { address -> pace(address)?.until?.takeIf { it > 0 }?.let { address to it } }.toMap()
    }

    // ————— beginning and ending —————

    /**
     * Begins on the first device, with a new secret, and syncs for the first
     * time. The others join with this one's [setupCode].
     */
    fun start(relays: List<String>, done: (SyncResult) -> Unit) {
        val secret = secrets.random(Sha256.SIZE) ?: return done(SyncResult.Failed(CANNOT))
        connect(RelayInvite(secret, relays), clock.nowMs(), done)
    }

    /**
     * Joins the devices that a setup code speaks for, and syncs for the
     * first time: what they have logged comes here, and what this one has
     * goes there.
     */
    fun join(code: String, done: (SyncResult) -> Unit) {
        refuses(code)?.let { return done(SyncResult.Failed(it)) }
        // The others know better which relays there are by now, so whatever they say of them counts.
        connect(RelayCode.read(code)!!, 0, done)
    }

    /** Why this is refused before a relay is asked, or null: it is a setup code. */
    internal fun refuses(code: String): String? = try {
        if (RelayCode.read(code) != null) null else if (Sync.PAIR in code) FOR_GITHUB else NO_CODE
    } catch (e: RelayCode.DamagedException) {
        DAMAGED
    }

    private fun connect(invite: RelayInvite, relaysAt: Long, done: (SyncResult) -> Unit) {
        val secret = RelayCode.letters(invite.secret)
        keep(JsonObject.build {
            put("secret", secret)
            put("relays", jsonOf(invite.relays))
            put("relaysAt", relaysAt)
            put("lastSync", 0)
        })
        if (KEY in store.failedWrites.value) return done(SyncResult.Failed(NOT_STORED))
        round(thorough = true) { came ->
            // A device is never left half connected.
            if (came is SyncResult.Failed) forget()
            done(came)
        }
    }

    /**
     * Disconnects this device. The relays keep what is there, for the other
     * devices. This one stays on their list until it has been silent for
     * [Merge.STALE_DAYS] days.
     */
    fun disconnect() {
        forget()
        // The list of devices is the gist's as well.
        if (!Js.truthy(store.get("sync"))) store.remove("devices")
        tell()
    }

    /** Nothing is left of the connection, and what is under way ends with nothing more read or written. */
    private fun forget() {
        store.remove(KEY)
        next = null
        under?.let { round -> for (visit in round.visits.toList()) visit.end(Left()) }
        reports.clear()
        plan()
    }

    private fun still(secret: String): Boolean = Js.strictEquals((store.get(KEY) as? JsonObject)?.get("secret"), secret)

    // ————— one round —————

    private var under: Round? = null

    private fun current(): Round? = under?.takeIf { still(it.secret) }

    /**
     * Syncs now, and reads all that the relays hold. If a round is under way
     * already, this is the answer to that one.
     */
    fun syncNow(done: (SyncResult) -> Unit) {
        val now = current()
        if (now != null) now.asked += done else round(thorough = true, done = done)
    }

    /** @param only these relays and no others, for as long as they have nothing new. */
    private fun round(thorough: Boolean, only: Set<String>? = null, done: (SyncResult) -> Unit) {
        val c = stored() ?: return done(SyncResult.Dropped)
        if (only == null) next = null
        val round = Round(secretOf(c)!!, thorough, only)
        round.asked += done
        under = round
        round.begin()
        tell()
    }

    private inner class Round(val secret: String, val thorough: Boolean, private var only: Set<String>?) {
        val keys = RelayKeys(RelayCode.secret(secret)!!)
        val seal = RelaySeal(secrets, keys)
        val visits = ArrayList<Visit>()

        /** Who wants to know what comes of it. */
        val asked = ArrayList<(SyncResult) -> Unit>()

        /** Another one was due meanwhile. */
        var again = false

        /** Why this device could not take in what a relay had for it. */
        var failed: String? = null
        var over = false

        /** How many more sets there are here than there were. */
        private var pulled = 0
        private val first = !synced
        private var new = first

        fun begin() {
            sync.present()
            visitAll()
            check()
        }

        /** What is stored here is about to meet what a relay holds. */
        fun meet() {
            if (!new) return
            val had = sets()
            if (!this@RelaySync.first()) throw NotTaken(NOT_STORED)
            new = false
            pulled += sets() - had
        }

        /**
         * Every relay on the list is asked, and one that was taken off it is
         * told. Those that were asked already are left alone. One that has
         * asked for a pause is asked only if somebody has tapped for it, and
         * gets nothing before its time even then.
         */
        private fun visitAll() {
            val c = stored() ?: return
            val list = addresses(c["relays"])
            for (address in list + leaving(c).keys) {
                if (visits.any { it.address == address } || only.let { it != null && address !in it } || !thorough && pace(address)?.ahead(clock.nowMs()) != null) continue
                Visit(this, address, leaving = address !in list).also { visits += it }.begin()
            }
        }

        fun parts(): List<RelayPart> = cut.now(toTell(stored() ?: throw Left()))

        /** Something has come that this device did not have. */
        fun take(news: List<RelayContent>) {
            val had = sets()
            // The merge can work with nothing but lists where lists should be.
            try {
                sync.take(RelayContent.together(news, clock.nowMs()))
            } catch (e: StoreFormatException) {
                throw NotTaken(NOT_READ)
            } catch (e: JsTypeError) {
                throw NotTaken(NOT_READ)
            }
            // Then nothing must be left at a relay in the place of what it holds: the other devices' sets would be missing in it.
            if (store.failedWrites.value.any { it in WRITTEN }) throw NotTaken(NOT_STORED)
            pulled += sets() - had
            for (one in news) (one.content[RelayContent.RELAYS] as? JsonObject)?.let(::adopt)
            brought()
            only = null
            visitAll()
            for (visit in visits) visit.wake(true)
        }

        /** One relay is through. The others are not waited for as long from now on. */
        fun oneIsThrough() {
            for (visit in visits) visit.hurry()
        }

        /** The round is over once every relay has all there is, or has been given up. */
        fun check() {
            if (over || visits.any { it.busy }) return
            over = true
            for (visit in visits) visit.wake(false)
            if (under === this) under = null
            val came = result()
            if (came is SyncResult.Done) stored()?.let { keep(it.with("lastSync", JsonNumber(clock.nowMs()))) }
            plan()
            for (done in asked) done(came)
            tell()
            if (again && still(secret)) byItself()
        }

        private fun result(): SyncResult {
            if (!still(secret)) return SyncResult.Dropped
            failed?.let { return SyncResult.Failed(it) }
            val list = visits.filter { !it.leaving }
            // A first sync has nothing to wait for where a relay has handed out all it has and takes the rest a few at a time.
            if (list.any { it.through || first && it.paused && it.read }) return SyncResult.Done(maxOf(0, pulled))
            // What a relay has said tells more than that others were not there.
            return SyncResult.Failed(list.firstOrNull { it.open }?.why ?: NONE_REACHED)
        }
    }

    // ————— one relay in one round —————

    /** One of our own messages, as a relay hands it out. */
    private class Message(val id: String, val at: Long, val name: String, val content: String)

    private inner class Visit(val round: Round, val address: String, val leaving: Boolean) {
        private var line: Socket? = null
        var open = false
            private set
        var over = false
            private set

        /** The relay holds all that there was when it was last looked at. */
        var through = false
            private set

        /** It gets no more for now, and lacks so many parts. */
        var paused = false
            private set
        private var lacks = 0
        var why: String? = null
            private set
        private var resting: ((Boolean) -> Unit)? = null
        val busy: Boolean get() = !over && resting == null

        fun begin() {
            // What is known of it from the last round stands until this one is over.
            if (address !in reports) reports[address] = RelayReport(address, RelayReport.State.ASKED)
            // Its pause is over, and whether there is another one is seen now.
            pace(address)?.let { if (it.until > 0 && it.ahead(began) == null) keepPace(address, Pace(it.most, it.times, it.asked, 0)) }
            suspend { talk() }.startCoroutine(Continuation(EmptyCoroutineContext) { end ->
                over = true
                limit = null
                resting = null
                line?.close()
                end.exceptionOrNull()?.let { why = wordsFor(it) }
                if (still(round.secret)) {
                    if (leaving) forgotten() else if (read) note(address, Known(newest, full, holds))
                    if (leaving) reports.remove(address) else reports[address] = when {
                        through -> RelayReport(address, RelayReport.State.THROUGH)
                        paused -> pausedReport(address, lacks)
                        else -> RelayReport(address, RelayReport.State.FAILED, why)
                    }
                }
                tell()
                round.check()
            })
        }

        private fun wordsFor(e: Throwable): String = when (e) {
            is Trouble -> e.message!!
            is Paused -> { paused = true; lacks = e.lacks; PAUSE }
            is NotTaken -> { round.failed = e.message; e.message!! }
            is Left -> ""
            else -> throw e
        }

        /** A relay that was taken off the list is told only which relays there are now. Then it is forgotten. */
        private fun forgotten() {
            if (through) stored()?.let { c ->
                keep(c.edit {
                    put("leaving", JsonObject.build { for ((other, at) in leaving(c)) if (other != address) put(other, at) })
                    (c["pace"] as? JsonObject)?.let { put("pace", it.edit { remove(address) }) }
                })
            }
        }

        // ————— waiting —————

        private var began = clock.nowMs()
        private var since = began
        private var limit: Long? = null
        private var giveUp: ((Exception) -> Unit)? = null
        private var ended: Exception? = null

        /** Waits for an answer, but for no longer than [ms]. */
        private suspend fun <T> wait(ms: Long?, ask: (answer: (T) -> Unit) -> Unit): T {
            go()
            since = clock.nowMs()
            limit = ms
            until()?.let(::planBy)
            val answer = suspendCoroutine { waiting ->
                var answered = false
                fun once(result: Result<T>) {
                    if (answered) return
                    answered = true
                    giveUp = null
                    limit = null
                    waiting.resumeWith(result)
                }
                giveUp = { once(Result.failure(it)) }
                ask { once(Result.success(it)) }
            }
            go()
            return answer
        }

        /** Goes on, unless there is nothing to go on with. */
        private fun go() {
            ended?.let { throw it }
            if (!still(round.secret)) throw Left()
        }

        /** It ends here, wherever it stands. */
        fun end(why: Exception) {
            if (over || ended != null) return
            ended = why
            giveUp?.invoke(why)
        }

        /** Until when is waited for the relay, or null. */
        fun until(): Long? = limit?.let { minOf(since + it, began + VISIT_MS) }

        fun tick(now: Long) {
            // A clock that was set back would have it wait for that much longer.
            if (now < since) since = now
            if (now < began) began = now
            if (until().let { it != null && now >= it }) end(Trouble(if (open) notice ?: NO_ANSWER else NO_LINE))
        }

        fun hurry() {
            if (open || over) return
            limit = minOf(limit ?: return, clock.nowMs() - since + OPENING_LATE_MS)
            until()?.let(::planBy)
        }

        // ————— the line —————

        private val heard = ArrayDeque<List<JsonValue>>()
        private var hearing: ((List<JsonValue>) -> Unit)? = null
        private var lines = 0
        private var letters = 0

        /** What the relay has said to nobody in particular, which can be why it says nothing more. */
        private var notice: String? = null

        private suspend fun call() {
            wait<Unit>(OPENING_MS) { opened ->
                line = sockets.open(
                    address,
                    opened = {
                        open = true
                        opened(Unit)
                    },
                    heard = ::hear,
                    closed = { said -> end(Trouble(if (open) words(said).ifEmpty { HUNG_UP } else NO_LINE)) },
                )
            }
        }

        private fun hear(text: String) {
            lines++
            letters += text.length
            if (lines > MOST_LINES || letters > MOST_TEXT) return end(Trouble(TOO_MUCH))
            val said = readRelayLine(text) ?: return
            val listening = hearing
            if (listening == null) heard += said else {
                hearing = null
                listening(said)
            }
        }

        private fun say(vararg words: JsonValue): Unit = line!!.send(Json.stringify(JsonArray(words.asList())))

        /** The next thing that the relay says. What it says of who we are is seen to on the way. */
        private suspend fun next(): List<JsonValue> {
            val said = heard.removeFirstOrNull() ?: wait(ANSWER_MS) { hearing = it }
            when (word(said, 0)) {
                "NOTICE" -> notice = words(word(said, 1)).ifEmpty { null }
                "AUTH" -> word(said, 1)?.let { signIn(it) }
                "OK" -> if (word(said, 1) == signingIn) {
                    if (said.getOrNull(2) === JsonBool.TRUE) signedIn = true else notSignedIn = words(word(said, 3)).ifEmpty { NO_ANSWER }
                }
            }
            return said
        }

        // ————— who we are —————
        // A relay can want to know who asks (NIP-42). It sends a riddle, and what is signed with the key that the data is kept under answers it.

        private var me = ""
        private var signingIn: String? = null
        private var signedIn = false
        private var notSignedIn: String? = null

        private suspend fun signIn(riddle: String) {
            val answer = RelayEvent(me, clock.nowMs() / 1000, RelayEvent.SIGN_IN, listOf(listOf("relay", address), listOf("challenge", riddle)), "")
            signingIn = answer.id
            signedIn = false
            notSignedIn = null
            say(JsonString("AUTH"), signed(answer))
        }

        /** The relay goes on only with those that it knows. */
        private suspend fun beSignedIn(said: String) {
            while (!signedIn) {
                notSignedIn?.let { throw Trouble(it) }
                try {
                    next()
                } catch (e: Trouble) {
                    throw if (signingIn == null) Trouble(words(said)) else e
                }
            }
        }

        private suspend fun signed(event: RelayEvent): JsonObject =
            event.signed(wait<ByteArray?>(ANSWER_MS) { secrets.sign(event.hash, round.keys.signing, it) } ?: throw Trouble(CANNOT))

        /** Why a relay says no: one of a few words that say what is the matter, a colon, and the rest. One of them puts another word in front of it. */
        private fun reason(said: String?): String = said.orEmpty().removePrefix("ERROR: ")

        private fun refusal(said: String): Exception = Trouble(words(said).ifEmpty { REFUSED })

        private fun wantsAPause(said: String) = said.startsWith("rate-limited:") || said.startsWith(TURNED_AWAY)

        // ————— reading —————

        /** What a relay hands out, if it is one of ours. Whether it is indeed is seen when it is opened. */
        private fun message(v: JsonValue?): Message? {
            val e = v as? JsonObject ?: return null
            val at = (e["created_at"] as? JsonNumber)?.value ?: return null
            if (!Js.strictEquals(e["pubkey"], me) || !Js.strictEquals(e["kind"], RelayEvent.DATA.toDouble()) || at !in 0.0..9_999_999_999.0) return null
            val name = RelayContent.items(e["tags"]).firstNotNullOfOrNull { tag -> (tag as? JsonArray)?.items?.takeIf { word(it, 0) == "d" }?.let { word(it, 1) } }
            return Message((e["id"] as? JsonString)?.value ?: return null, at.toLong(), name ?: return null, (e["content"] as? JsonString)?.value ?: return null)
        }

        private var questions = 0

        /** Asks for what is ours and was made from one second to another, and gets as much of it as the relay gives at a time, the newest first. */
        private suspend fun ask(since: Long?, until: Long?): List<Message> {
            var signedInFor = false
            while (true) {
                val name = "exercises-${++questions}"
                say(JsonString("REQ"), JsonString(name), JsonObject.build {
                    put("kinds", JsonArray(listOf(JsonNumber(RelayEvent.DATA))))
                    put("authors", JsonArray(listOf(JsonString(me))))
                    since?.let { put("since", it) }
                    until?.let { put("until", it) }
                    put("limit", 500)
                })
                val got = ArrayList<Message>()
                while (true) {
                    val said = next()
                    if (word(said, 1) != name) continue
                    when (word(said, 0)) {
                        "EVENT" -> message(said.getOrNull(2))?.let { got += it }
                        "EOSE" -> {
                            say(JsonString("CLOSE"), JsonString(name))
                            return got
                        }
                        "CLOSED" -> {
                            val why = reason(word(said, 2))
                            if (wantsAPause(why)) {
                                tooMuch(address, why, message = false)
                                throw Paused(0)
                            }
                            if (!why.startsWith("auth-required:") || signedInFor) throw refusal(why)
                            signedInFor = true
                            beSignedIn(why)
                            break
                        }
                    }
                }
            }
        }

        /** All that it has for this device was read. */
        var read = false
            private set
        private var newest = 0L
        private var full = 0.0
        private var holds = HashMap<String, String>()

        /** Reads what the relay holds, or what is new there since the last time, and merges it. */
        private suspend fun read() {
            val now = clock.nowMs().toDouble()
            val known = if (read) Known(newest, full, holds) else known(address)
            val all = known == null || round.thorough && !read || now - known.full !in 0.0..FULL_AFTER_MS.toDouble()
            val since = if (all) null else maxOf(0, known!!.at - OVERLAP_S)

            val found = HashMap<String, Message>()
            val seen = HashSet<String>()
            var until: Long? = null
            // A relay gives only so many at a time, and does not say so. There is no more once an answer brings nothing new.
            do {
                var news = false
                val some = ask(since, until)
                // The next question begins with the second that this answer has ended in, which can have been cut in two.
                // An answer that is all of one second would only come again.
                if (some.isNotEmpty()) until = some.minOf { it.at }.let { if (it == some.maxOf { m -> m.at }) it - 1 else it }
                for (m in some) {
                    if (!seen.add(m.id)) continue
                    news = true
                    newest = maxOf(newest, m.at)
                    if (found[m.name].let { it == null || m.at > it.at || m.at == it.at && m.id < it.id }) found[m.name] = m
                }
            } while (news)

            val theirs = HashMap<String, RelayContent>()
            for ((name, m) in found) wait<JsonObject?>(ANSWER_MS) { round.seal.open(name, m.content, it) }?.let { theirs[name] = RelayContent(it, clock.nowMs()) }
            round.meet()
            val mine = round.parts().associateBy { round.keys.nameOf(it.name) }
            val news = theirs.filter { (name, one) -> !(mine[name]?.holds?.covers(one) ?: one.empty) }.values.toList()
            if (news.isNotEmpty()) round.take(news)

            holds = if (all) HashMap() else HashMap(known!!.holds)
            for (part in round.parts()) {
                val name = round.keys.nameOf(part.name)
                if (name !in found) continue
                if (theirs[name]?.covers(part.holds) == true) holds[part.name] = part.holds.mark else holds.remove(part.name)
            }
            full = if (all) now else known!!.full
            read = true
        }

        // ————— leaving what the relay lacks —————

        private val refused = HashSet<String>()

        /** Why it did not take the last of them. */
        private var no: Exception? = null

        private suspend fun write() {
            var readAgain = false
            while (true) {
                // The newest first: a relay that takes only a few at a time then has what another device is most likely to lack.
                val lacks = round.parts().filter { holds[it.name] != it.holds.mark && it.holds.mark !in refused && (!leaving || it.name == RelayParts.DEVICES) }.asReversed()
                if (lacks.isEmpty()) break
                // One second each: a relay that hands out a few at a time is asked for the next ones by when they were made.
                var at = maxOf(clock.nowMs() / 1000 - lacks.size, newest)
                for ((i, part) in lacks.withIndex()) {
                    from(address)?.let { later ->
                        val pace = pace(address)
                        if (pace?.until != later) keepPace(address, Pace(pace?.most ?: 0, pace?.times ?: 0, pace?.asked ?: 0.0, later))
                        throw Paused(lacks.size - i)
                    }
                    val said = send(part, ++at)
                    when {
                        said == null -> {
                            newest = maxOf(newest, at)
                            holds[part.name] = part.holds.mark
                            // It takes what it gets again, so the next pause is a short one.
                            pace(address)?.let { if (it.times > 0) keepPace(address, Pace(it.most, 0, it.asked, it.until)) }
                        }
                        // Another device has left something in the same place a moment ago.
                        said.startsWith("replaced:") || "newer" in said -> {
                            if (readAgain) throw refusal(said)
                            readAgain = true
                            read()
                            break
                        }
                        wantsAPause(said) -> {
                            tooMuch(address, said, message = true)
                            throw Paused(lacks.size - i)
                        }
                        else -> {
                            no = refusal(said)
                            refused += part.holds.mark
                            if (refused.size >= MOST_REFUSALS) throw refusal(said)
                        }
                    }
                }
            }
            no?.let { throw it }
        }

        /** Leaves one part at the relay. Null: it has taken it. Otherwise what it says against it. */
        private suspend fun send(part: RelayPart, at: Long): String? {
            val name = round.keys.nameOf(part.name)
            val text = wait<String?>(ANSWER_MS) { round.seal.seal(name, part.holds.content, it) } ?: throw Trouble(CANNOT)
            val event = RelayEvent(me, at, RelayEvent.DATA, listOf(listOf("d", name)), text)
            val signed = signed(event)
            var signedInFor = false
            while (true) {
                sentLately(address) += clock.nowMs()
                store.deletionsGoOut()
                say(JsonString("EVENT"), signed)
                var said: List<JsonValue>
                do said = next() while (word(said, 0) != "OK" || word(said, 1) != event.id)
                val why = reason(word(said, 3))
                if (said.getOrNull(2) === JsonBool.TRUE || why.startsWith("duplicate:")) return null
                if (!why.startsWith("auth-required:") || signedInFor) return why
                signedInFor = true
                beSignedIn(why)
            }
        }

        // ————— all of it —————

        private suspend fun talk() {
            call()
            me = authors[round.secret] ?: wait<ByteArray?>(ANSWER_MS) { secrets.publicKey(round.keys.signing, it) }?.toHexString()?.also { authors[round.secret] = it } ?: throw Trouble(CANNOT)
            read()
            do {
                write()
                through = true
                round.oneIsThrough()
            } while (rest())
        }

        /** The relay has all there is. False: nobody brings anything more, and the round is over. */
        private suspend fun rest(): Boolean = wait(null) { woken ->
            resting = woken
            round.check()
        }

        fun wake(more: Boolean) {
            val woken = resting ?: return
            resting = null
            if (more) through = false
            woken(more)
        }
    }

    /** What the relays know the user by, for each secret, once it was worked out. */
    private val authors = HashMap<String, String>()

    // ————— what can be seen of it —————

    private val reports = HashMap<String, RelayReport>()

    /** How it stands with each relay on the list. */
    fun reports(): List<RelayReport> = relays.map { reports[it] ?: if (pace(it)?.ahead(clock.nowMs()) != null) pausedReport(it, 0) else RelayReport(it, RelayReport.State.UNASKED) }

    private fun pausedReport(address: String, lacks: Int) =
        RelayReport(address, RelayReport.State.PAUSED, lacks = lacks, long = pace(address)?.ahead(clock.nowMs()).let { it != null && it - clock.nowMs() > A_WHILE_MS })

    /** Called when something of what can be seen here has become otherwise. */
    internal var onChange: () -> Unit = {}

    private fun tell() = onChange()

    /** Called when something came that this device did not have, for the other way of syncing ([GistSync.changed]). */
    internal var brought: () -> Unit = {}

    // ————— by itself —————

    private var next: Long? = null
    private val due = MutableStateFlow<Long?>(null)

    /**
     * The moment at which the next round begins by itself, or at which a
     * relay that says nothing is given up, in milliseconds since 1970. Null:
     * nothing is waited for. It wants a [tick] then.
     */
    val dueAt: StateFlow<Long?> get() = due

    private fun plan() {
        val round = current()
        due.value = (round?.visits.orEmpty().mapNotNull { it.until() } + listOfNotNull(next) + if (round == null) pausing().values else emptyList()).minOrNull()
    }

    /** A tick is wanted by then. One that comes too early finds nothing to do, and plans the next. */
    private fun planBy(at: Long) {
        if (due.value.let { it == null || it > at }) due.value = at
    }

    /** Something has changed: it is synced in a moment, together with what else changes until then. */
    internal fun changed() = soon(GistSync.AFTER_A_CHANGE_MS)

    /** The app has started. */
    internal fun started() = soon(GistSync.AFTER_A_START_MS)

    /** Time has passed. */
    internal fun tick() {
        if (due.value == null) return
        val now = clock.nowMs()
        for (visit in under?.visits?.toList().orEmpty()) visit.tick(now)
        if (next.let { it != null && now >= it }) byItself()
        // A relay that was given a pause gets the rest, and the others are left alone meanwhile.
        else if (current() == null) pausing().filterValues { now >= it }.keys.let { if (it.isNotEmpty()) round(thorough = false, only = it) {} }
        plan()
    }

    /** The page goes out of view: what waits for its moment goes at once. */
    internal fun away() {
        if (next != null) byItself()
    }

    /** The page is in view again. */
    internal fun back() {
        if (clock.nowMs() - number(lastSync()) > GistSync.FRESH_MS) soon(GistSync.AFTER_A_RETURN_MS)
    }

    private fun soon(ms: Long) {
        if (!possible || !connected) return
        next = clock.nowMs() + ms
        plan()
    }

    /** A round that nobody has asked for. Nothing is said of it, whatever comes of it. If one is under way another follows it. */
    private fun byItself() {
        next = null
        val now = current()
        if (now != null) now.again = true else round(thorough = false) {}
    }
}
