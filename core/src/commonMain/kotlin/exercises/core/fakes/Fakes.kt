package exercises.core.fakes

import exercises.core.Calendar
import exercises.core.Clock
import exercises.core.DeviceIdentity
import exercises.core.Effects
import exercises.core.Haptics
import exercises.core.Note
import exercises.core.Sound
import exercises.core.Storage
import exercises.core.StorageException
import exercises.core.WakeLock

/**
 * Stand-ins for the ports, for tests of the core and of anything built on it.
 * They are part of the core so that every module tests against the same ones.
 * A release build drops them, because nothing in the app refers to them.
 */

/** A clock that stands still until it is told the time. Its days are those of a fixed offset from UTC. */
class FakeClock(var now: Long = 0, var offsetMinutes: Int = 0) : Clock {
    override fun nowMs(): Long = now

    override fun localDay(ms: Long): String = Calendar.dayString((ms + offsetMinutes * 60_000L).floorDiv(Calendar.DAY_MS))

    fun advance(ms: Long) {
        now += ms
    }
}

/**
 * Storage in memory. With a `quota`, a write fails once the characters of all
 * keys and values would pass it, the way a full localStorage does.
 */
class MemoryStorage(var quota: Int? = null) : Storage {
    val map = LinkedHashMap<String, String>()

    override fun read(key: String): String? = map[key]

    override fun write(key: String, value: String) {
        val limit = quota
        if (limit != null) {
            val after = map.entries.sumOf { (k, v) -> if (k == key) 0 else k.length + v.length } + key.length + value.length
            if (after > limit) throw StorageException("the quota of $limit characters would be passed")
        }
        map[key] = value
    }

    override fun remove(key: String) {
        map.remove(key)
    }

    override fun keys(): List<String> = map.keys.toList()
}

/** Hands out the ids it was given, then numbered ones. */
class FakeDevice(var name: String = "Test device", ids: List<String> = emptyList()) : DeviceIdentity {
    private val ids = ArrayDeque(ids)
    private var made = 0

    fun willUse(id: String) {
        ids.addLast(id)
    }

    override fun newId(): String = ids.removeFirstOrNull() ?: "fake-device-${++made}"

    override fun guessName(): String = name
}

/** Writes down every chime, vibration and wake lock request, in order. */
class RecordingEffects : Sound, Haptics, WakeLock {
    val log = ArrayList<String>()

    val effects = Effects(this, this, this)

    override fun chime(notes: List<Note>) {
        log.add("chime " + notes.joinToString(" "))
    }

    override fun vibrate(pattern: List<Int>) {
        log.add("vibrate " + pattern.joinToString(","))
    }

    override fun acquire() {
        log.add("wake")
    }

    override fun release() {
        log.add("sleep")
    }

    /** What was recorded since the last call. */
    fun take(): List<String> = log.toList().also { log.clear() }
}
