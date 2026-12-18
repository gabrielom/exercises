package exercises.core

import exercises.core.json.Json
import exercises.core.json.JsonArray
import exercises.core.json.JsonObject
import exercises.core.json.JsonValue
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * A small object remembers its own JSON text, so that writing the whole log
 * after one new set does not format thousands of old sets again. The value
 * vectors check against JavaScript that what comes out is right. These tests
 * look inside: that the text is remembered where it may be, so the speed is
 * really there, and that it is not where the text was spelled another way.
 */
class RememberedTextTest {
    /** The same value built anew, with nothing remembered anywhere in it. */
    private fun rebuilt(value: JsonValue): JsonValue = when (value) {
        is JsonObject -> JsonObject.build { for ((key, item) in value.entries) put(key, rebuilt(item)) }
        is JsonArray -> JsonArray(value.items.map(::rebuilt))
        else -> value
    }

    private fun objectsIn(value: JsonValue, into: MutableList<JsonObject> = ArrayList()): List<JsonObject> {
        when (value) {
            is JsonObject -> { into.add(value); value.values.forEach { objectsIn(it, into) } }
            is JsonArray -> value.items.forEach { objectsIn(it, into) }
            else -> {}
        }
        return into
    }

    private fun entry(text: String, index: Int = 0): JsonObject = (Json.parse(text) as JsonArray).items[index] as JsonObject

    @Test fun aLogReadFromStorageIsNotFormattedAgain() {
        val log = """[{"t":1735689600000,"d":"2024-12-31","ex":"pec-deck","mode":"time","v":45,"w":42.5,"side":"L","routine":true},""" +
            """{"t":1735692600001,"d":"2025-01-01","ex":"chest-press","mode":"reps","v":12,"w":0},""" +
            """{"t":1735695600002,"d":"2025-01-01","ex":"pull-up","mode":"reps","v":8,"note":"ação 日本","extra":{"a":[1,2.5,{"b":null}],"list":[]}}]"""
        val parsed = Json.parse(log) as JsonArray
        for ((i, item) in parsed.items.withIndex()) {
            val remembered = assertNotNull((item as JsonObject).compactText, "set $i remembers nothing")
            assertEquals(Json.stringify(rebuilt(item)), remembered)
        }
        assertEquals(log, Json.stringify(parsed))
        // A set that is added is the only one still to format.
        val added = JsonObject.build { put("t", 1735695600003L); put("d", "2025-01-01"); put("ex", "pull-up"); put("mode", "reps"); put("v", 8) }
        assertNull(added.compactText)
        assertEquals(log.dropLast(1) + """,{"t":1735695600003,"d":"2025-01-01","ex":"pull-up","mode":"reps","v":8}]""", Json.stringify(JsonArray(parsed.items + added)))
        assertNotNull(added.compactText)
    }

    @Test fun anObjectSpelledAnotherWayIsFormattedAfresh() {
        val spellings = listOf(
            """[{"a":1.0}]""", """[{"a":1.50}]""", """[{"a":-0}]""", """[{"a":0.0}]""", """[{"a":1e2}]""", """[{"a":1E2}]""",
            """[{"a":0.0000001}]""", """[{"a":1234567890123456}]""", """[{"a":12345678901234567890}]""", """[{"a":0.1234567890123456}]""",
            """[{ "a":1}]""", """[{"a" :1}]""", """[{"a": 1}]""", """[{"a":1 }]""", """[{"a":[1, 2]}]""", """[{"a":[ ]}]""", """[{"a":{ }}]""",
            """[{"a":"\u0041"}]""", """[{"a":"\/"}]""", """[{"a":"x\"y"}]""", """[{"\u0061":1}]""", "[{\"a\":\"\ud83d\"}]", "[{\"a\":\"\ud83d\udcaa\"}]",
            """[{"1":1,"0":2}]""", """[{"b":1,"1":2}]""", """[{"a":1,"a":2}]""", """[{"a":{"b":1.0}}]""", """[{"a":[{"b":1 }]}]""",
        )
        for (text in spellings) {
            val item = entry(text)
            assertNull(item.compactText, "$text was taken as written the usual way")
            assertEquals(Json.stringify(rebuilt(item)), Json.stringify(item), text)
        }
    }

    @Test fun whatIsWrittenTheUsualWayIsRemembered() {
        val usual = listOf(
            """[{"a":1}]""", """[{"a":-1}]""", """[{"a":0}]""", """[{"a":0.5}]""", """[{"a":-0.5}]""", """[{"a":4.35}]""", """[{"a":0.001}]""",
            """[{"a":123456789012345}]""", """[{"a":0.12345678901234}]""", """[{"a":"ação 日本"}]""", """[{"a":""}]""", """[{"a":[]}]""", """[{"a":{}}]""",
            """[{"a":[1,2,{"b":null}]}]""", """[{"a":true,"b":false,"c":null}]""", """[{"__proto__":1}]""", "[{\"a\":\"\u2028\u007f\"}]",
        )
        for (text in usual) {
            val item = entry(text)
            assertEquals(text.substring(1, text.length - 1), item.compactText, text)
            assertEquals(Json.stringify(rebuilt(item)), Json.stringify(item), text)
        }
    }

    @Test fun oneOddObjectDoesNotSpoilItsNeighbours() {
        val items = (Json.parse("""[{"a":1.0},{"b":2},{"c":{"d":1 }},{"e":5},{"f":{"g":1},"h": 2},{"i":9}]""") as JsonArray).items.map { it as JsonObject }
        assertNull(items[0].compactText)
        assertEquals("""{"b":2}""", items[1].compactText)
        assertNull(items[2].compactText)
        assertNull((items[2]["c"] as JsonObject).compactText)
        assertEquals("""{"e":5}""", items[3].compactText)
        // The inner object is fine by itself. The one around it has a space.
        assertNull(items[4].compactText)
        assertEquals("""{"g":1}""", (items[4]["f"] as JsonObject).compactText)
        assertEquals("""{"i":9}""", items[5].compactText)
        assertEquals("""[{"a":1},{"b":2},{"c":{"d":1}},{"e":5},{"f":{"g":1},"h":2},{"i":9}]""", Json.stringify(JsonArray(items)))
    }

    @Test fun aChangedCopyIsFormattedAfresh() {
        val item = entry("""[{"t":5,"ex":"pull-up","v":8}]""")
        assertNotNull(item.compactText)
        val changed = item.with("v", exercises.core.json.JsonNumber(9))
        assertNull(changed.compactText)
        assertEquals("""{"t":5,"ex":"pull-up","v":9}""", Json.stringify(changed))
        assertEquals("""{"t":5,"ex":"pull-up"}""", Json.stringify(item.without("v")))
        assertEquals("""{"t":5,"ex":"pull-up","v":8}""", Json.stringify(item))
    }

    @Test fun theIndentedFormNeitherUsesNorSetsWhatIsRemembered() {
        val fresh = JsonObject.build { put("a", 1); put("b", JsonObject.build { put("c", 2) }) }
        val indented = "{\n  \"a\": 1,\n  \"b\": {\n    \"c\": 2\n  }\n}"
        assertEquals(indented, Json.stringifyPretty(fresh))
        assertNull(fresh.compactText)
        assertEquals("""{"a":1,"b":{"c":2}}""", Json.stringify(fresh))
        assertNotNull(fresh.compactText)
        assertEquals(indented, Json.stringifyPretty(fresh))
        // Read from text, where both objects remember theirs.
        val read = Json.parse("""{"a":1,"b":{"c":2}}""")
        assertEquals(indented, Json.stringifyPretty(read))
    }

    @Test fun aLongObjectIsPutTogetherFromItsParts() {
        val many = JsonObject.build { for (i in 0 until 40) put("k$i", JsonObject.build { put("n", i) }) }
        val text = Json.stringify(many)
        assertNull(many.compactText, "an object of 40 properties remembered its text")
        assertTrue(objectsIn(many).drop(1).all { it.compactText != null })
        assertEquals(text, Json.stringify(many))
        assertEquals(text, Json.stringify(Json.parse(text)))
        assertNull((Json.parse(text) as JsonObject).compactText)

        val long = JsonObject.build { put("note", "x".repeat(2000)); put("small", JsonObject.build { put("n", 1) }) }
        val longText = Json.stringify(long)
        assertNull(long.compactText, "an object of 2,000 characters remembered its text")
        assertEquals(longText, Json.stringify(Json.parse(longText)))
        assertNull((Json.parse(longText) as JsonObject).compactText)
    }

    @Test fun whateverIsRememberedIsWhatWouldBeWritten() {
        val texts = listOf(
            """{"exercises":[{"t":1,"w":2.50},{"t":2,"w":2.5},{"t":3,"w":-0},{"t":4,"w":0}],"prefs":{"pull-up":{"reps":8,"_ts":17},"7":{"x":1}}}""",
            "[\n  {\n    \"t\": 1,\n    \"ex\": \"a\"\n  },\n  {\n    \"t\": 2,\n    \"ex\": \"b\"\n  }\n]",
            """[{"a":{"b":{"c":{"d":1.0}}},"e":{"f":2}},{"g":[{"h":"\n"},{"i":"plain"}]},{"j":1e21},{"k":1e-7},{"l":0.000001}]""",
            """{"a":"💪","b":{"c":"é"},"d":[{"e":"\ud83d"}]}""".replace("\\ud83d", "\ud83d"),
        )
        for (text in texts) {
            val parsed = Json.parse(text)
            val reference = Json.stringify(rebuilt(parsed))
            for (o in objectsIn(parsed)) o.compactText?.let { assertEquals(Json.stringify(rebuilt(o)), it, "in $text") }
            assertEquals(reference, Json.stringify(parsed), text)
            // And once more, now that writing has filled in the rest.
            for (o in objectsIn(parsed)) o.compactText?.let { assertEquals(Json.stringify(rebuilt(o)), it, "in $text") }
            assertEquals(reference, Json.stringify(parsed), text)
        }
    }
}
