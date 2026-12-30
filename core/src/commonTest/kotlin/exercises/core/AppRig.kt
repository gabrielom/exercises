package exercises.core

import exercises.core.fakes.FakeClock
import exercises.core.fakes.FakeDevice
import exercises.core.fakes.FakeHistory
import exercises.core.fakes.MemoryStorage
import exercises.core.fakes.RecordingEffects
import exercises.core.json.Js
import exercises.core.json.Json
import exercises.core.json.JsonObject

/**
 * Storage in which the classic app's keys can be read and nothing else: a
 * write or a removal under "exercises." fails the test at once, wherever in
 * the app it came from.
 */
internal class Guarded(val under: MemoryStorage) : Storage {
    /** Every key written ("+key") or removed ("-key"), in order. */
    val changes = ArrayList<String>()

    /** The keys storage has no room for. */
    var full: (String) -> Boolean = { false }

    /** The keys storage will not remove. */
    var stuck: (String) -> Boolean = { false }

    /** Storage answers nothing at all, as with a browser that keeps a site from it. */
    var refusing = false

    private fun guard(key: String, what: String) {
        if (key.startsWith(Store.CLASSIC_PREFIX)) throw AssertionError("the preview $what the classic app's $key")
        if (refusing) throw StorageException("no access")
    }

    override fun read(key: String): String? {
        if (refusing) throw StorageException("no access")
        return under.read(key)
    }

    override fun write(key: String, value: String) {
        guard(key, "wrote")
        if (full(key)) throw StorageException("no room for $key")
        changes += "+$key"
        under.write(key, value)
    }

    override fun remove(key: String) {
        guard(key, "removed")
        if (stuck(key)) throw StorageException("$key cannot be removed")
        changes += "-$key"
        under.remove(key)
    }

    override fun keys(): List<String> {
        if (refusing) throw StorageException("no access")
        return under.keys()
    }
}

/** Storage as the app has it after the cutover, when all of the keys are its own: it can have no room for some, refuse to remove some, and answer nothing at all. */
internal class Roomy(private val under: MemoryStorage) : Storage {
    /** Every key written ("+key") or removed ("-key"), in order. */
    val changes = ArrayList<String>()
    var full: (String) -> Boolean = { false }
    var stuck: (String) -> Boolean = { false }
    var refusing = false

    private fun asked() {
        if (refusing) throw StorageException("no access")
    }

    override fun read(key: String): String? {
        asked()
        return under.read(key)
    }

    override fun write(key: String, value: String) {
        asked()
        if (full(key)) throw StorageException("no room for $key")
        changes += "+$key"
        under.write(key, value)
    }

    override fun remove(key: String) {
        asked()
        if (stuck(key)) throw StorageException("$key cannot be removed")
        changes += "-$key"
        under.remove(key)
    }

    override fun keys(): List<String> {
        asked()
        return under.keys()
    }
}

/** A key of a keyboard that is pressed once, by itself or with something else held, for a test that has no more to say of it. */
internal fun App.keyboard(key: String, alone: Boolean = true): Boolean = keyboard(KeyPress(key, alone))

/**
 * One device with the classic app's data on it, and the preview started on
 * it as often as a test likes. Every start is a new [App] on what the last
 * one left stored, as a page that is opened again.
 */
internal class AppRig(name: String = "Mac", id: String = "dev-1") {
    val under = MemoryStorage()
    val storage = Guarded(under)
    val roomy = Roomy(under)
    val clock = FakeClock(1_800_000_000_000L, offsetMinutes = -180)
    val device = FakeDevice(name, listOf(id))
    val playerFx = RecordingEffects()
    val routineFx = RecordingEffects()

    /** The browser's trail for the page. It outlives a start, as a browser keeps the trail of a page that is loaded again. */
    var history = FakeHistory()

    /** The way to GitHub. */
    var network: Network = NoNetwork

    /** The way to relays, and what sync through them needs of cryptography. */
    var sockets: Sockets = NoSockets
    var secrets: Secrets = NoSecrets
    var clipboard: Clipboard = NoClipboard

    /** What the app runs in. */
    var host: Host = NoHost

    /** The classic app's own store on this device: how its data comes to be what it is. */
    val classic = Store(under, clock, device).also { it.init() }

    fun start(): App = App(storage, clock, device, playerFx.effects, routineFx.effects, history, clipboard = clipboard, network = network, host = host, sockets = sockets, secrets = secrets).also { app ->
        // As a page does: the browser's word that it has walked goes to the app that is running now.
        history.went = { app.wayBack.went() }
    }

    /** The app of after the cutover, started on what lies on the device ([Stage.LIVE]). */
    fun live(): App = App(roomy, clock, device, playerFx.effects, routineFx.effects, history, clipboard = clipboard, network = network, host = host, stage = Stage.LIVE, sockets = sockets, secrets = secrets).also { app ->
        history.went = { app.wayBack.went() }
    }

    /** The text under one of the classic app's keys, and under one of the preview's. */
    fun theirs(key: String): String? = under.map[Store.CLASSIC_PREFIX + key]
    fun mine(key: String): String? = under.map[Preview.DATA_PREFIX + key]

    /** Everything the classic app holds, to see afterwards that it is as it was. */
    fun theirs(): Map<String, String> = under.map.filterKeys { it.startsWith(Store.CLASSIC_PREFIX) }

    fun classicHas(key: String, text: String?) {
        if (text == null) under.map.remove(Store.CLASSIC_PREFIX + key) else under.map[Store.CLASSIC_PREFIX + key] = text
    }

    fun theirTheme(theme: String) = classicHas("settings", "{\"theme\":\"$theme\"}")

    /** Where the classic app's routine stands: a place in "feet", and the séries it has finished. */
    fun theirRoutine(at: Int, done: String?) {
        classicHas("routine", "{\"feet\":{\"i\":$at,\"phase\":\"hold\",\"remaining\":40}}")
        classicHas("routineDone", done)
    }

    fun note(): JsonObject = Json.parse(under.map.getValue(NOTE_KEY)) as JsonObject

    /** The preview's own keys with their texts: what a copy of its data holds. */
    fun mine(): Map<String, String> = under.map.filterKeys { it.startsWith(Preview.DATA_PREFIX) }

    companion object {
        /** Where the preview's note lies in storage. */
        const val NOTE_KEY = Preview.DATA_PREFIX + Preview.NOTE

        fun set(exercise: String, reps: Int = 8): JsonObject = JsonObject.build { put("ex", exercise); put("mode", "reps"); put("v", reps) }

        /** The exercises of a log, in its order. */
        fun exercises(store: Store): List<String> = store.log().map { Js.str(Js.prop(it, "ex")) }

        fun reps(store: Store, exercise: String): Double = Js.num(Js.prop(store.pref(exercise), "reps"))

        fun of(exercise: String): (exercises.core.json.JsonValue) -> Boolean = { Js.strictEquals(Js.prop(it, "ex"), exercise) }
    }
}
