package exercises.core

import exercises.core.AppRig.Companion.exercises
import exercises.core.AppRig.Companion.set
import exercises.core.fakes.FakeClock
import exercises.core.json.Js
import exercises.core.json.Json
import exercises.core.json.JsonArray
import exercises.core.json.JsonNumber
import exercises.core.json.JsonObject
import exercises.core.json.JsonString
import kotlin.test.assertIs
import kotlin.test.assertNotNull

/** Some devices with the app started on them, three relays between them, and a clock that all of them have. */
abstract class RelayRig {
    internal val clock = FakeClock(1_800_000_000_000L)
    internal val a = "wss://a.example"
    internal val b = "wss://b.example"
    internal val c = "wss://c.example/of/ours"
    internal val all = listOf(a, b, c)
    internal val net = FakeRelays(clock, a, b, c)
    internal val devices = ArrayList<Device>()

    /** One device with the app started on it. */
    internal inner class Device(val name: String = "Mac", id: String = "dev-1") {
        val secrets = ToySecrets(id)
        val rig = AppRig(name, id).also {
            it.sockets = net
            it.secrets = secrets
            it.clock.advance(clock.nowMs() - it.clock.nowMs())
        }
        var app = rig.start()
        val relays get() = app.relays
        val logged get() = exercises(app.store)
        val came = ArrayList<SyncResult>()

        init {
            devices += this
        }

        fun startAgain() = apply { app = rig.start() }

        fun log(exercise: String) = apply { app.store.logSet(set(exercise)) }

        /** A set in each of so many months, "ex-1" in the first of them. Each month is a part, and the devices are one more. */
        fun trained(months: Int) = apply {
            app.store.set("log", JsonArray((1..months).map { i ->
                JsonObject.build { put("t", clock.nowMs() - (months.toLong() - i) * 31 * Calendar.DAY_MS); put("d", "x"); put("ex", "ex-$i"); put("mode", "reps"); put("v", 5) }
            }))
        }

        /** The first device of all. */
        fun begun(at: List<String> = all) = apply {
            relays.start(at) { came += it }
            net.arriveAll()
            assertIs<SyncResult.Done>(came.removeLast())
        }

        fun joined(other: Device) = apply {
            relays.join(other.relays.setupCode()!!) { came += it }
            net.arriveAll()
            assertIs<SyncResult.Done>(came.removeLast())
        }

        /** Syncs by hand, and says how many sets came. */
        fun synced(): Int {
            relays.syncNow { came += it }
            net.arriveAll()
            return assertIs<SyncResult.Done>(came.removeLast(), "it went through").pulled
        }

        fun state(address: String) = relays.reports().first { it.address == address }.state
        fun why(address: String) = relays.reports().first { it.address == address }.why

        /** What it keeps to sync through relays. */
        val stored get() = Json.parse(rig.mine("relays")!!) as JsonObject

        /** Those of the relays of which it keeps something, and those that are still to be told that they are off the list. */
        val known get() = (stored["known"] as? JsonObject)?.keys.orEmpty().toList()
        val leaving get() = (stored["leaving"] as? JsonObject)?.keys.orEmpty().toList()

        val keys get() = RelayKeys(RelayCode.secret((stored["secret"] as JsonString).value)!!)

        /** Whom the relays know it as. */
        val author: String get() {
            var found = ""
            secrets.publicKey(keys.signing) { found = it!!.toHexString() }
            return found
        }
    }

    /** Time passes, for every device and for the relays. */
    internal fun pass(ms: Long) {
        clock.advance(ms)
        for (d in devices) {
            d.rig.clock.advance(ms)
            d.app.tick()
        }
    }

    /** Time passes and all that comes of it arrives. */
    internal fun passAll(ms: Long) {
        pass(ms)
        net.arriveAll()
    }

    /** What a device that has the secret finds at a relay, part by part, as the merge would take it. */
    internal fun at(relay: String, of: Device): List<JsonObject> {
        val out = ArrayList<JsonObject>()
        val author = of.author
        for (e in net[relay].held.values.filter { Js.strictEquals(it["pubkey"], author) }) {
            val name = Js.str((e["tags"] as JsonArray).items.map { (it as JsonArray).items }.first { Js.strictEquals(it[0], "d") }[1])
            RelaySeal(ToySecrets("test"), of.keys).open(name, Js.str(e["content"])) { out += assertNotNull(it, "it opens") }
        }
        return out
    }

    internal fun setsAt(relay: String, of: Device): Set<String> = at(relay, of).flatMap { Js.iterate(it["log"] ?: JsonArray.EMPTY) }.map { Js.str(Js.prop(it, "ex")) }.toSet()

    private var left = 0

    /**
     * Something lies at a relay that none of the devices here has left there:
     * another one that has the secret, a later version of the app, or
     * somebody else altogether.
     *
     * @param second when it says that it was made.
     * @param before what stands in its tags before the name.
     * @param beside it does not take the place of what is there under that name.
     */
    internal fun leave(
        relay: String, of: Device, part: String, second: Long,
        author: String = of.author, kind: Int = RelayEvent.DATA, before: List<List<String>> = emptyList(), beside: Boolean = false,
        content: JsonObject.Builder.() -> Unit,
    ): JsonObject {
        val secrets = ToySecrets("left ${left++}")
        val name = of.keys.nameOf(part)
        var text = ""
        RelaySeal(secrets, of.keys).seal(name, RelayContent.build(content)) { text = it!! }
        val event = RelayEvent(author, second, kind, before + listOf(listOf("d", name)), text)
        val signed = event.signed(ToySecrets.signature(event.hash, author.hexToByteArray()))
        net[relay].held["$kind $author $name" + if (beside) " $left" else ""] = signed
        return signed
    }

    /** This second, by the clock that all of them have. */
    internal val second get() = clock.nowMs() / 1000

    internal companion object {
        /** The part that holds what is logged now. */
        const val MONTH = "log/2027-01"

        /** A list of sets that were logged at some moment, as it is stored. */
        fun sets(at: Long, vararg exercises: String) = JsonArray(exercises.mapIndexed { i, ex -> set(ex).with("t", JsonNumber(at + i)).with("d", JsonString("2027-01-15")) })
    }
}
