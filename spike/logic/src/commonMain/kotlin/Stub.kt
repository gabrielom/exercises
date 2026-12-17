package spike.logic

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long

// A stand-in for the real core: the same kinds of work (JSON in and out with
// unknown fields kept, a merge that only grows, a small aggregate, state in a
// StateFlow) so that its size says something about option B.

data class Summary(val entries: Int, val days: Int, val lastDay: String?)

class LogStore {
    private val json = Json { ignoreUnknownKeys = true }
    private val _state = MutableStateFlow<List<JsonObject>>(emptyList())
    val state: StateFlow<List<JsonObject>> = _state

    fun load(text: String) {
        _state.value = json.parseToJsonElement(text).let { it as JsonArray }.map { it.jsonObject }
    }

    /** Union by id. An entry present on both sides keeps the one with the later `t`. */
    fun merge(remoteText: String) {
        val remote = (json.parseToJsonElement(remoteText) as JsonArray).map { it.jsonObject }
        val byId = LinkedHashMap<String, JsonObject>()
        for (e in _state.value + remote) {
            val id = e["id"]?.jsonPrimitive?.content ?: continue
            val old = byId[id]
            if (old == null || t(e) > t(old)) byId[id] = e
        }
        _state.value = byId.values.sortedBy { t(it) }
    }

    fun add(id: String, exercise: String, reps: Int, at: Long) {
        _state.value = _state.value + buildJsonObject {
            put("id", JsonPrimitive(id))
            put("ex", JsonPrimitive(exercise))
            put("reps", JsonPrimitive(reps))
            put("t", JsonPrimitive(at))
        }
    }

    fun export(): String = json.encodeToString(JsonArray.serializer(), buildJsonArray { _state.value.forEach { add(it) } })

    fun summary(): Summary {
        val days = _state.value.map { dayOf(t(it)) }.distinct().sorted()
        return Summary(_state.value.size, days.size, days.lastOrNull())
    }

    private fun t(e: JsonObject): Long = e["t"]?.jsonPrimitive?.long ?: 0L
}

/** Days since the epoch as an ISO date, without a date library (UTC is enough for a stub). */
fun dayOf(epochMs: Long): String {
    val z = epochMs.floorDiv(86_400_000L) + 719_468L
    val era = z.floorDiv(146_097L)
    val doe = z - era * 146_097L
    val yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365
    val doy = doe - (365 * yoe + yoe / 4 - yoe / 100)
    val mp = (5 * doy + 2) / 153
    val d = doy - (153 * mp + 2) / 5 + 1
    val m = if (mp < 10) mp + 3 else mp - 9
    val y = yoe + era * 400 + if (m <= 2) 1 else 0
    return "$y-${m.toString().padStart(2, '0')}-${d.toString().padStart(2, '0')}"
}
