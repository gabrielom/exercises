package exercises.core

import exercises.core.fakes.FakeClock
import exercises.core.fakes.FakeDevice
import exercises.core.fakes.FakeZone
import exercises.core.fakes.MemoryStorage
import exercises.core.fakes.RecordingEffects
import exercises.core.json.Json
import exercises.core.json.JsonArray
import exercises.core.json.JsonObject
import exercises.core.json.JsonValue

/**
 * The History screen with a log that a test writes day by day. It is Friday,
 * 15 January 2027, five in the morning, three hours west of Greenwich.
 */
internal class HistoryRig(zone: FakeZone? = null) {
    val clock = FakeClock(1_800_000_000_000L, offsetMinutes = -180, zone = zone)
    val fx = RecordingEffects()
    val store = Store(MemoryStorage(), clock, FakeDevice("Mac", listOf("dev-1")))
    val toast = Toast()
    val history = HistoryEngine(store, clock, English, fx, toast)
    val routine = RoutineEngine(store, clock, fx.effects, toast)
    val screens = Screens(routine, history)

    private val log = ArrayList<JsonValue>()
    private val weights = ArrayList<JsonValue>()
    private var n = 0L

    /** A moment of a day: that many minutes after its midnight, and each time a millisecond later. */
    private fun at(day: String, minutes: Int = 12 * 60): Long = clock.midnight(Calendar.day(day)!!) + minutes * 60_000L + n++

    /** Sets of an exercise, one for each value, logged at noon or at another time of the day ("9:05"). */
    fun sets(day: String, ex: String, vararg values: Int, w: Double? = null, mode: String = "reps", time: String = "12:00") = apply {
        val (hours, minutes) = time.split(':').map { it.toInt() }
        for (v in values) log += JsonObject.build {
            put("t", at(day, hours * 60 + minutes)); put("d", day); put("ex", ex); put("mode", mode); put("v", v)
            if (w != null) put("w", w)
        }
        store.set("log", JsonArray(log))
    }

    /** A weight that was edited. */
    fun weight(day: String, ex: String, from: Double, to: Double) = apply {
        weights += JsonObject.build { put("t", at(day)); put("d", day); put("ex", ex); put("from", from); put("to", to) }
        store.set("wlog", JsonArray(weights))
    }

    fun stored(key: String, text: String) = apply { store.set(key, Json.parse(text)) }

    /** The History tab is tapped. */
    fun shown() = apply { screens.show(Screens.HISTORY) }

    val page: HistoryPage? get() = history.page.value
    val drawn: LogPage get() = page as LogPage
    val days: List<DayRow> get() = (drawn.list as RecentDays).days
    fun day(day: String): DayRow = days.single { it.day == day }
    val changes: List<ChangeRow> get() = (drawn.list as WeightChanges).months.flatMap { it.changes }

    /** The heat map in short: a digit for each colour, and a point for a day to come. */
    fun heat(): List<String> = drawn.weeks.map { week -> (week.label ?: "") + ":" + week.days.joinToString("") { if (it.future) "." else it.level.toString() } }
}
