package exercises.core

import exercises.core.json.Js
import exercises.core.json.Json
import exercises.core.json.JsonArray
import exercises.core.json.JsonNull
import exercises.core.json.JsonNumber
import exercises.core.json.JsonObject
import exercises.core.json.JsonValue
import kotlin.math.abs
import kotlin.math.floor

/**
 * Some of the data, small enough for one message to a relay ([RelayParts]).
 * It has the shape of the file in the gist, with only some of its fields
 * ([Sync.payload]). So whatever comes back from a relay is merged by the
 * rules that merge that file ([Merge]), and there are no others.
 *
 * Every thing in the data goes one way only: a set is logged and can then be
 * deleted, and of a weight, a preference and a device the newer one counts.
 * So each thing has a number that never goes down. To see whether one copy
 * of the data has anything that another lacks is to compare these numbers.
 */
internal class RelayContent(val content: JsonObject, nowMs: Long) {
    companion object {
        /** The field, beside the devices, for the relays: when the list was changed last, and what is on it. */
        const val RELAYS = "relays"

        /** Behind everything: what is not there. */
        private const val NOWHERE = Double.NEGATIVE_INFINITY
        private const val LOGGED = 1.0
        private const val DELETED = 2.0

        /** A time as a number that can be compared. What is none is as old as can be. */
        private fun stamp(t: JsonValue?): Double = Js.num(Js.or(t, JsonNumber(0))).let { if (it.isNaN()) 0.0 else it }

        /** What is in a list, but for what no list should hold. */
        fun items(v: JsonValue?): List<JsonValue> = (v as? JsonArray)?.items?.let { all -> if (all.any { it === JsonNull }) all.filter { it !== JsonNull } else all }.orEmpty()

        private fun fields(v: JsonValue?): List<Map.Entry<String, JsonValue>> = (v as? JsonObject)?.entries.orEmpty().filter { it.value !== JsonNull }

        fun build(fill: JsonObject.Builder.() -> Unit): JsonObject = JsonObject.build {
            put("app", "exercises")
            put("v", 1)
            fill()
        }

        /** Several as one, as if it had been one file. What two of them say, the merge takes once. */
        fun together(all: List<RelayContent>, nowMs: Long): JsonObject = build {
            for (k in listOf("log", "deleted", "wlog")) put(k, JsonArray(all.flatMap { items(it.content[k]) }))
            put("prefs", all.fold(JsonObject.EMPTY) { joined, one -> Merge.prefs(joined, one.content["prefs"] as? JsonObject ?: JsonObject.EMPTY) })
            put("devices", all.fold(JsonObject.EMPTY) { joined, one -> Merge.devices(joined, one.content["devices"] as? JsonObject, nowMs) })
        }
    }

    /**
     * How far each thing in it has come. A device that has been silent for
     * so long that every device drops it from the list is not counted
     * ([Merge.devices]).
     */
    private val stamps: Map<String, Double> = HashMap<String, Double>().also { out ->
        fun say(thing: String, stamp: Double) { if (stamp > (out[thing] ?: NOWHERE)) out[thing] = stamp }
        for (e in items(content["log"])) say("s|" + Store.logKey(e), LOGGED)
        for (k in items(content["deleted"])) say("s|" + Js.str(k), DELETED)
        for (e in items(content["wlog"])) say("w|" + Store.weightKey(e), stamp(Js.prop(e, "t")))
        for ((id, p) in fields(content["prefs"])) say("p|$id", stamp(Js.prop(p, "_ts")))
        for ((id, d) in fields(content["devices"])) stamp(Js.prop(d, "seen")).let { if (it >= nowMs - Merge.STALE_DAYS * Calendar.DAY_MS) say("d|$id", it) }
        (content[RELAYS] as? JsonObject)?.let { say("r", stamp(it["t"])) }
    }

    /** There is nothing in it. */
    val empty: Boolean get() = stamps.isEmpty()

    /**
     * A mark that two share if they hold the same things and each has come
     * as far, whatever the order. It is a sum, so that nothing has to be
     * sorted for it.
     */
    val mark: String by lazy(LazyThreadSafetyMode.NONE) {
        stamps.entries.fold(stamps.size.toLong()) { sum, (thing, stamp) -> sum + Preview.hash("$thing ${stamp.toBits()}") }.toULong().toString(16)
    }

    /** Whether all that is in [other] is in here, each thing at least as new. */
    fun covers(other: RelayContent): Boolean = other.stamps.all { (thing, stamp) -> (stamps[thing] ?: NOWHERE) >= stamp }
}

/** One part of this device's data, and what it is called. */
internal class RelayPart(val name: String, val holds: RelayContent)

/**
 * This device's data in parts. The log and the deletions of sets are cut by
 * the month of the set, the weight changes by year, and the preferences and
 * the list of devices are one part each. So a set that is logged today sends
 * this month again and nothing else.
 *
 * The cut is a format. Every device has to make the same one, or two of them
 * would keep one thing in two places. So a month is one in UTC, wherever the
 * device is, and what says no time or no year is in a part of its own.
 */
internal class RelayParts(private val store: Store, private val clock: Clock) {
    companion object {
        /** The devices that sync, and with them the relays they meet at. */
        const val DEVICES = "devices"
        private const val LOG = "log/"
        private const val WEIGHTS = "weights/"
        private const val PREFS = "prefs"
        private const val NONE = "0"
        private val STORED = listOf("log", "deleted", "wlog", "prefs", "devices")
        private val YEAR = Regex("\\d{4}-.*")
    }

    /** The month that a day is in, for the last one that was asked for: a log says the same one again and again. */
    private var lastDay = Long.MIN_VALUE
    private var lastMonth = NONE

    private fun month(t: Double): String {
        // JavaScript's calendar ends there.
        if (!(abs(t) <= 8.64e15)) return NONE
        val day = floor(t / Calendar.DAY_MS).toLong()
        if (day != lastDay) {
            lastDay = day
            lastMonth = Calendar.dayString(day).substringBeforeLast('-')
        }
        return lastMonth
    }

    private fun monthOf(set: JsonValue): String = month(when (val t = Js.prop(set, "t")) {
        is JsonNumber -> t.value
        // As the identity of the set has it, which is all that is left of it once it is deleted.
        else -> Js.stringToNumber(Js.str(t))
    })

    /** The month of a set that was deleted, by its identity ([Store.logKey]). */
    private fun monthOf(key: String): String = month(Js.stringToNumber(key.substringBefore('|')))

    private fun year(change: JsonValue): String = Js.str(Js.prop(change, "d")).let { if (YEAR.matches(it)) it.take(4) else NONE }

    private var from: List<JsonValue?> = emptyList()
    private var parts: List<RelayPart> = emptyList()

    /**
     * The parts as the data stands now, the oldest months first and the
     * devices last. A part in which nothing has changed is the same object as
     * the last time.
     *
     * @param relays what the devices are told of the relays. The same object for as long as it says the same.
     */
    fun now(relays: JsonObject): List<RelayPart> {
        val stored = STORED.map(store::get) + relays
        if (from.size == stored.size && stored.indices.all { from[it] === stored[it] }) return parts
        from = stored

        val sets = group(store.get("log")) { LOG + monthOf(it) }
        val gone = group(store.get("deleted")) { LOG + monthOf(Js.str(it)) }
        val changes = group(store.get("wlog")) { WEIGHTS + year(it) }
        val last = parts.associateBy { it.name }
        fun part(name: String, vararg fields: Pair<String, JsonValue?>): RelayPart {
            last[name]?.takeIf { was -> fields.all { (k, v) -> same(was.holds.content[k], v) } }?.let { return it }
            return RelayPart(name, RelayContent(RelayContent.build { for ((k, v) in fields) putDefined(k, v) }, clock.nowMs()))
        }
        parts = buildList {
            for (name in (sets.keys + gone.keys).sorted()) add(part(name, "log" to sets[name], "deleted" to gone[name]))
            for (name in changes.keys.sorted()) add(part(name, "wlog" to changes[name]))
            add(part(PREFS, "prefs" to store.get("prefs")))
            add(part(DEVICES, "devices" to store.get("devices"), RelayContent.RELAYS to relays))
        }.filterNot { it.holds.empty }
        return parts
    }

    private inline fun group(list: JsonValue?, nameOf: (JsonValue) -> String): Map<String, JsonArray> {
        val out = HashMap<String, ArrayList<JsonValue>>()
        for (e in RelayContent.items(list)) out.getOrPut(nameOf(e)) { ArrayList() } += e
        return out.mapValues { JsonArray(it.value) }
    }

    /** Two values are the same one, or two lists of the very same things in the same order. */
    private fun same(a: JsonValue?, b: JsonValue?): Boolean =
        a === b || a is JsonArray && b is JsonArray && a.size == b.size && a.items.indices.all { a.items[it] === b.items[it] || Json.stringify(a.items[it]) == Json.stringify(b.items[it]) }
}
