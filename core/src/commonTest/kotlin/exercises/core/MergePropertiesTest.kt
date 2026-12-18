package exercises.core

import exercises.core.fakes.FakeClock
import exercises.core.fakes.FakeDevice
import exercises.core.fakes.MemoryStorage
import exercises.core.json.Js
import exercises.core.json.Json
import exercises.core.json.JsonArray
import exercises.core.json.JsonObject
import exercises.core.json.JsonString
import exercises.core.json.JsonValue
import kotlin.random.Random
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * What has to hold for any two copies of the data, whatever is in them:
 * merging again changes nothing, and which copy is merged into which does not
 * change the set of things that come out.
 *
 * The differential tests show that the merge does what the classic app's
 * does. These show that what it does is safe to repeat and safe to do in any
 * order, which is what sync between devices rests on. The copies are made up
 * from small pools of times, days and exercises, so that the same set, the
 * same day's weight and the same exercise's preferences turn up on both sides
 * with different content.
 *
 * Stamps and times are numbers here, as the app writes them. For a stamp that
 * is text, JavaScript's comparison is no order at all, and no merge by "the
 * newer wins" can then be the same in both directions.
 */
class MergePropertiesTest {
    private companion object {
        const val CASES = 400
        const val NOW = 1_800_000_000_000L
        const val DAY = 86_400_000L
        val EXERCISES = listOf("pull-up", "lat-machine", "couch-stretch", "old-move", "7")
        val DAYS = listOf("2027-01-14", "2027-01-15", "2027-01-16")
        val SERIES = listOf("feet", "psoas")
    }

    /** Makes up data. The same seed gives the same data, on the JVM and as WebAssembly. */
    private class Maker(seed: Int) {
        val r = Random(seed)

        fun <T> pick(list: List<T>): T = list[r.nextInt(list.size)]
        fun chance(p: Double): Boolean = r.nextDouble() < p

        fun set(): JsonObject = JsonObject.build {
            put("t", NOW - r.nextInt(30))
            put("d", pick(DAYS))
            put("ex", pick(EXERCISES))
            put("mode", pick(listOf("reps", "time")))
            put("v", r.nextInt(1, 40))
            if (chance(0.3)) put("side", pick(listOf("L", "R", "")))
            if (chance(0.3)) put("w", r.nextInt(0, 200) * 0.5)
            if (chance(0.1)) put("note", "n" + r.nextInt(5))
        }

        fun log(): List<JsonValue> = List(r.nextInt(14)) { set() }.sortedBy { Store.time(it) }

        fun weight(): JsonObject = JsonObject.build {
            put("t", NOW - r.nextInt(30))
            put("d", pick(DAYS))
            put("ex", pick(EXERCISES))
            if (chance(0.25)) put("deleted", true) else { put("from", r.nextInt(0, 80) * 0.5); put("to", r.nextInt(0, 80) * 0.5) }
        }

        fun weights(): List<JsonValue> = List(r.nextInt(8)) { weight() }.sortedBy { Store.time(it) }

        fun pref(): JsonObject = JsonObject.build {
            if (chance(0.5)) put("reps", r.nextInt(1, 30))
            if (chance(0.5)) put("weight", r.nextInt(0, 200) * 0.5)
            if (chance(0.3)) put("mode", pick(listOf("reps", "time")))
            if (chance(0.9)) put("_ts", NOW - r.nextInt(4))
        }

        fun prefs(): JsonObject = JsonObject.build { repeat(r.nextInt(5)) { put(pick(EXERCISES), pref()) } }

        fun device(id: String): JsonObject = JsonObject.build {
            put("id", id)
            put("name", pick(listOf("iPhone", "iPad", "Mac")))
            // Seen just now, a while ago, on either side of the 90 days after which a device is dropped, and never.
            val ago = pick(listOf(0L, 60_000L, 31 * 60_000L, 5 * DAY, 90 * DAY - 1, 90 * DAY, 90 * DAY + 1, 200 * DAY))
            if (chance(0.9)) put("seen", NOW - ago)
        }

        fun devices(): JsonObject = JsonObject.build {
            repeat(r.nextInt(5)) {
                val id = "d" + r.nextInt(6)
                put(if (chance(0.9)) id else "other-$id", device(id))
            }
        }

        fun deleted(log: List<JsonValue>): List<JsonValue> =
            log.filter { chance(0.2) }.map { JsonString(Store.logKey(it)) } + List(r.nextInt(3)) { JsonString(Store.logKey(set())) }

        /** Fills a device's storage. */
        fun stored(storage: MemoryStorage) {
            fun put(key: String, value: JsonValue) { storage.map["exercises.$key"] = Json.stringify(value) }
            val log = log()
            if (chance(0.9)) put("log", JsonArray(log))
            if (chance(0.7)) put("deleted", JsonArray(deleted(log)))
            if (chance(0.7)) put("wlog", JsonArray(weights()))
            if (chance(0.7)) put("prefs", prefs())
            if (chance(0.5)) put("devices", devices())
            if (chance(0.3)) put("routine", JsonObject.build { put(pick(SERIES), JsonObject.build { put("i", 2); put("phase", "hold"); put("remaining", 40) }) })
        }
    }

    private fun text(list: List<JsonValue>): String = Json.stringify(JsonArray(list))
    private fun logKeys(list: List<JsonValue>): Set<String> = list.map(Store::logKey).toSet()
    private fun weightKeys(list: List<JsonValue>): Set<String> = list.map(Store::weightKey).toSet()
    private fun inOrderOfTime(list: List<JsonValue>): Boolean = list.zipWithNext().all { (a, b) -> Store.time(a) <= Store.time(b) }

    // ————— the four merges on their own —————

    @Test fun mergingLogsAgainChangesNothingAndTheOrderDoesNotChangeTheSets() = repeat(CASES) { seed ->
        val make = Maker(seed)
        val a = make.log()
        val b = make.log()
        val merged = Merge.logs(a, b)
        assertEquals(text(merged), text(Merge.logs(merged, b)), "seed $seed: merging b in again")
        assertEquals(text(merged), text(Merge.logs(merged, a)), "seed $seed: merging a in again")
        assertEquals(text(merged), text(Merge.logs(merged, merged)), "seed $seed: merging with itself")
        assertEquals(logKeys(merged), logKeys(Merge.logs(b, a)), "seed $seed: the other way round")
        assertEquals(logKeys(a + b), logKeys(merged), "seed $seed: nothing lost and nothing made up")
        assertEquals(merged.size, logKeys(merged).size, "seed $seed: every set once")
        assertTrue(inOrderOfTime(merged), "seed $seed: in order of time")
    }

    @Test fun mergingWeightChangesAgainChangesNothingAndTheOrderDoesNotChangeTheDays() = repeat(CASES) { seed ->
        val make = Maker(seed)
        val a = make.weights()
        val b = make.weights()
        val merged = Merge.weights(a, b)
        assertEquals(text(merged), text(Merge.weights(merged, b)), "seed $seed: merging b in again")
        assertEquals(text(merged), text(Merge.weights(merged, a)), "seed $seed: merging a in again")
        assertEquals(text(merged), text(Merge.weights(merged, merged)), "seed $seed: merging with itself")
        assertEquals(weightKeys(merged), weightKeys(Merge.weights(b, a)), "seed $seed: the other way round")
        assertEquals(weightKeys(a + b), weightKeys(merged), "seed $seed: nothing lost and nothing made up")
        assertEquals(merged.size, weightKeys(merged).size, "seed $seed: one record for an exercise and day")
        assertTrue(inOrderOfTime(merged), "seed $seed: in order of time")
        // The record that is kept is as new as any that was offered for that exercise and day.
        for (kept in merged) {
            val newest = (a + b).filter { Store.weightKey(it) == Store.weightKey(kept) }.maxOf { Store.time(it) }
            assertEquals(newest, Store.time(kept), "seed $seed: ${Store.weightKey(kept)}")
        }
    }

    @Test fun mergingPreferencesAgainChangesNothingAndTheOrderDoesNotChangeTheExercises() = repeat(CASES) { seed ->
        val make = Maker(seed)
        val mine = make.prefs()
        val theirs = make.prefs()
        val merged = Merge.prefs(mine, theirs)
        assertEquals(Json.stringify(merged), Json.stringify(Merge.prefs(merged, theirs)), "seed $seed: merging the file in again")
        assertEquals(Json.stringify(merged), Json.stringify(Merge.prefs(merged, merged)), "seed $seed: merging with itself")
        // Merged into the other side instead, every exercise ends with the same preferences. Only their order in the file may differ.
        val back = Merge.prefs(merged, mine)
        assertEquals(merged.keys.toSet(), back.keys.toSet(), "seed $seed")
        for (id in merged.keys) assertEquals(Json.stringify(merged[id]!!), Json.stringify(back[id]!!), "seed $seed: $id")
        assertEquals(merged.keys.toSet(), Merge.prefs(theirs, mine).keys.toSet(), "seed $seed: the other way round")
        assertEquals(mine.keys.toSet() + theirs.keys.toSet(), merged.keys.toSet(), "seed $seed: nothing lost and nothing made up")
    }

    @Test fun mergingDevicesAgainChangesNothingAndTheOrderDoesNotChangeTheList() = repeat(CASES) { seed ->
        val make = Maker(seed)
        val mine = make.devices()
        val theirs = make.devices()
        val merged = Merge.devices(mine, theirs, NOW)
        assertEquals(Json.stringify(merged), Json.stringify(Merge.devices(merged, theirs, NOW)), "seed $seed: merging the file in again")
        assertEquals(Json.stringify(merged), Json.stringify(Merge.devices(merged, merged, NOW)), "seed $seed: merging with itself")
        assertEquals(merged.keys.toSet(), Merge.devices(theirs, mine, NOW).keys.toSet(), "seed $seed: the other way round")
        // Every device is listed under its own id, and none that was silent for more than 90 days.
        for ((key, d) in merged.entries) {
            assertEquals(key, Js.str(Js.prop(d, "id")), "seed $seed")
            assertTrue(Js.num(Js.prop(d, "seen")) >= NOW - 90 * DAY, "seed $seed: $key was seen too long ago")
        }
        val offered = (mine.values + theirs.values).map { Js.str(Js.prop(it, "id")) }.toSet()
        assertTrue(offered.containsAll(merged.keys), "seed $seed: no device made up")
    }

    // ————— whole syncs —————

    private class Device(val id: String, make: Maker) {
        val storage = MemoryStorage().also(make::stored)
        val clock = FakeClock(NOW, offsetMinutes = -180)
        val store = Store(storage, clock, FakeDevice("Mac", listOf(id))).also { it.init() }
        val sync = Sync(store, clock)

        /** Syncs against the shared file and returns the file as it is afterwards. */
        fun syncWith(file: String?): String? = sync.merge(file).push ?: file
    }

    /** A shared file as the app writes one: another device's data after its own first sync. */
    private fun fileFrom(make: Maker): String? = if (make.chance(0.15)) null else Device("dev-c", make).syncWith(null)

    @Test fun aSecondSyncAgainstTheSameFileChangesNothing() = repeat(CASES) { seed ->
        val make = Maker(seed)
        val device = Device("dev-a", make)
        val file = fileFrom(make)

        val first = device.sync.merge(file)
        val after = device.storage.map.toMap()

        val again = device.sync.merge(file)
        assertEquals(after, device.storage.map.toMap(), "seed $seed: the same file again")
        assertEquals(0, again.pulled, "seed $seed")
        assertEquals(first.push, again.push, "seed $seed: it wants the same written back")

        // And against what it wrote: nothing to take in and nothing to write.
        if (first.push != null) {
            val settled = device.sync.merge(first.push)
            assertEquals(after, device.storage.map.toMap(), "seed $seed: its own file")
            assertEquals(0, settled.pulled, "seed $seed")
            assertEquals(null, settled.push, "seed $seed: the file already says the same")
        }
    }

    private class Holdings(val log: Set<String>, val deleted: Set<String>, val weights: Set<String>, val prefs: Set<String>, val devices: Set<String>) {
        override fun equals(other: Any?): Boolean = other is Holdings && toString() == other.toString()
        override fun hashCode(): Int = toString().hashCode()
        override fun toString(): String =
            "sets ${log.sorted()}, deleted ${deleted.sorted()}, weight days ${weights.sorted()}, preferences ${prefs.sorted()}, devices ${devices.sorted()}"
    }

    private fun holdings(read: (String) -> JsonValue?): Holdings = Holdings(
        log = logKeys(Js.iterate(read("log") ?: JsonArray.EMPTY)),
        deleted = Js.iterate(read("deleted") ?: JsonArray.EMPTY).map { Js.str(it) }.toSet(),
        weights = weightKeys(Js.iterate(read("wlog") ?: JsonArray.EMPTY)),
        prefs = (read("prefs") as? JsonObject ?: JsonObject.EMPTY).keys.toSet(),
        devices = (read("devices") as? JsonObject ?: JsonObject.EMPTY).keys.toSet(),
    )

    @Test fun twoDevicesEndUpWithTheSameThingsWhicheverSyncsFirst() = repeat(CASES) { seed ->
        fun round(order: String): Holdings {
            // The same seed, so both rounds start from the same two devices and the same file.
            val make = Maker(seed)
            val a = Device("dev-a", make)
            val b = Device("dev-b", make)
            var file = fileFrom(make)
            for (who in order) file = (if (who == 'A') a else b).syncWith(file)

            val onA = holdings(a.store::get)
            val onB = holdings(b.store::get)
            val shared = Json.parse(file!!)
            val inFile = holdings { key -> Js.prop(shared, key) }
            assertEquals(onA, onB, "seed $seed, order $order: the two devices")
            assertEquals(onA, inFile, "seed $seed, order $order: the device and the file")
            // No set that somebody deleted is back.
            assertTrue(onA.log.none { it in onA.deleted }, "seed $seed, order $order: a deleted set came back")
            return onA
        }
        assertEquals(round("ABA"), round("BAB"), "seed $seed: A first, and B first")
    }
}
