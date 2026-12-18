package exercises.core.json

/**
 * A JSON value, held the way JavaScript holds one after JSON.parse.
 *
 * The classic app keeps its data as JSON text in localStorage and rewrites a
 * whole key after every change. The rewrite has to produce the same text from
 * the same actions, so it uses the same model: every number is a double, an
 * object keeps JavaScript's property order, and a field nobody knows stays
 * where it was. Values never change once built.
 *
 * In this package a Kotlin `null` stands for JavaScript's `undefined`: a
 * property that is not there. [JsonNull] is the JSON value `null`.
 */
sealed interface JsonValue

data object JsonNull : JsonValue {
    override fun toString(): String = "null"
}

class JsonBool private constructor(val value: Boolean) : JsonValue {
    override fun toString(): String = Json.stringify(this)

    companion object {
        val TRUE = JsonBool(true)
        val FALSE = JsonBool(false)
        fun of(value: Boolean): JsonBool = if (value) TRUE else FALSE
    }
}

class JsonNumber(val value: Double) : JsonValue {
    constructor(value: Long) : this(value.toDouble())
    constructor(value: Int) : this(value.toDouble())

    override fun toString(): String = Json.stringify(this)
}

class JsonString(val value: String) : JsonValue {
    override fun toString(): String = Json.stringify(this)
}

class JsonArray(val items: List<JsonValue>) : JsonValue {
    val size: Int get() = items.size

    override fun toString(): String = Json.stringify(this)

    companion object {
        val EMPTY = JsonArray(emptyList())
    }
}

/**
 * An object whose keys come back in JavaScript's order: keys that are array
 * indices first, in ascending order, then every other key in the order it was
 * first set. Setting a key that exists keeps its place.
 */
class JsonObject private constructor(private val map: Map<String, JsonValue>) : JsonValue {
    /**
     * This object as JSON.stringify writes it, if it is short: set when [Json]
     * first writes the object, or when it read the object from a text that
     * was written that way.
     */
    internal var compactText: String? = null

    val size: Int get() = map.size
    val keys: Collection<String> get() = map.keys
    val values: Collection<JsonValue> get() = map.values
    val entries: Collection<Map.Entry<String, JsonValue>> get() = map.entries

    /** The value of a property, or null where JavaScript would give `undefined`. */
    operator fun get(key: String): JsonValue? = map[key]

    operator fun contains(key: String): Boolean = map.containsKey(key)

    /** A copy with one property set, like `{ ...this, [key]: value }`. */
    fun with(key: String, value: JsonValue): JsonObject = edit { put(key, value) }

    /** A copy without one property, like `delete copy[key]`. */
    fun without(key: String): JsonObject = if (key in map) edit { remove(key) } else this

    /** A changed copy. The builder starts with this object's properties. */
    inline fun edit(change: Builder.() -> Unit): JsonObject = Builder().apply { putAll(this@JsonObject) }.apply(change).build()

    override fun toString(): String = Json.stringify(this)

    class Builder {
        private val map = LinkedHashMap<String, JsonValue>()
        private var indices = false
        private var built = false

        operator fun contains(key: String): Boolean = map.containsKey(key)

        fun put(key: String, value: JsonValue): Builder {
            check(!built) { "this builder has already made its object" }
            if (!indices && key !in map && isArrayIndex(key)) indices = true
            map[key] = value
            return this
        }

        fun put(key: String, value: String): Builder = put(key, JsonString(value))
        fun put(key: String, value: Double): Builder = put(key, JsonNumber(value))
        fun put(key: String, value: Long): Builder = put(key, JsonNumber(value))
        fun put(key: String, value: Int): Builder = put(key, JsonNumber(value))
        fun put(key: String, value: Boolean): Builder = put(key, JsonBool.of(value))

        /** Sets the property unless the value is `undefined`, which JSON never writes. */
        fun putDefined(key: String, value: JsonValue?): Builder {
            if (value != null) put(key, value)
            return this
        }

        /** Like the spread `...other`. */
        fun putAll(other: JsonObject): Builder {
            for ((key, value) in other.entries) put(key, value)
            return this
        }

        fun remove(key: String): Builder {
            check(!built) { "this builder has already made its object" }
            map.remove(key)
            return this
        }

        fun build(): JsonObject {
            built = true
            if (!indices) return JsonObject(map)
            val ordered = LinkedHashMap<String, JsonValue>()
            for (key in map.keys.filter(::isArrayIndex).sortedBy { it.toLong() }) ordered[key] = map.getValue(key)
            for ((key, value) in map) if (key !in ordered) ordered[key] = value
            return JsonObject(ordered)
        }
    }

    companion object {
        val EMPTY = JsonObject(emptyMap())

        inline fun build(fill: Builder.() -> Unit): JsonObject = Builder().apply(fill).build()

        /** A canonical whole number from 0 to 2^32 - 2: what JavaScript sorts first in an object. */
        internal fun isArrayIndex(key: String): Boolean {
            if (key.isEmpty() || key.length > 10) return false
            if (key.length > 1 && key[0] == '0') return false
            for (c in key) if (c !in '0'..'9') return false
            return key.toLong() <= 4294967294L
        }
    }
}
