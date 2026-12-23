package exercises.app

import exercises.core.Clock
import exercises.core.DeviceIdentity
import exercises.core.Effects
import exercises.core.Grid
import exercises.core.PlayerEngine
import exercises.core.Rules
import exercises.core.Screens
import exercises.core.Storage
import exercises.core.Store
import exercises.core.Theme
import exercises.core.Toast
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

// A few lines of wiring that stand in for the core's own `App` until it is
// there: one object that makes the store, the rules and what each screen asks.
// The shape is the one the core's will have, so that taking this file out is
// all it takes to change over.

/** Counts what is written, which the core's store will do by itself (`Store.writes`). */
private class Counted(private val inner: Storage) : Storage {
    val writes = MutableStateFlow(0)

    override fun read(key: String): String? = inner.read(key)

    override fun write(key: String, value: String) {
        inner.write(key, value)
        writes.value += 1
    }

    override fun remove(key: String) {
        inner.remove(key)
        writes.value += 1
    }

    override fun keys(): List<String> = inner.keys()
}

internal class App(storage: Storage, clock: Clock, device: DeviceIdentity, playerEffects: Effects, @Suppress("UNUSED_PARAMETER") routineEffects: Effects) {
    private val counted = Counted(storage)

    val toast = Toast()

    /** The preview's own data. It writes nothing under the classic app's keys. */
    val store = Store(counted, clock, device, "exv2.data.")
    val rules = Rules(store, playerEffects.haptics, toast)
    val player = PlayerEngine(store, rules, clock, playerEffects, toast)
    val screens = Screens()
    val grid = Grid(screens, store, rules, player)
    val theme = Theme(store, toast)

    /** Up by one at every write and removal. */
    val writes: StateFlow<Int> get() = counted.writes

    /** Once, before the first frame. */
    fun start() {
        store.init()
    }

    /** Nothing is running that a reload would take along. */
    fun quiet(): Boolean = player.state.value == null

    /** Lets time pass in whatever is running. */
    fun tick() {
        player.tick()
    }
}
