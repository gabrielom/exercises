package exercises.core

import exercises.core.json.Json
import exercises.core.json.JsonArray
import exercises.core.json.JsonBool
import exercises.core.json.JsonNumber
import exercises.core.json.JsonObject
import exercises.core.json.JsonString
import exercises.core.json.JsonValue
import java.io.File
import java.util.zip.GZIPInputStream
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * A replay that agrees says something only as long as it is able to
 * disagree. Here it is told something else than what the classic app did:
 * one thing that a step says of itself is altered, and the replay has to
 * stop at that very step. Whatever a step can say is altered once in every
 * family of cases, and the answer of a step once for every kind of step.
 *
 * So a replay that has stopped looking at something is noticed here, where
 * no rule of the app is wrong and every case goes on agreeing.
 */
class DiffReplayTest {
    private val families = listOf("store", "app", "grid", "player", "viewer", "routine", "history", "settings", "sync")

    /** Of a family the first cases are enough, and enough is few: every kind of step of any weight comes in them. */
    private val casesOfEach = 40

    @Test fun aReplayThatIsToldSomethingElseSaysSo() {
        val told = LinkedHashSet<String>()
        val missed = ArrayList<String>()
        for (family in families) {
            GZIPInputStream(File(DiffFiles.dir, "$family.jsonl.gz").inputStream()).bufferedReader(Charsets.UTF_8).useLines { lines ->
                for (line in lines.filter { it.isNotEmpty() }.take(casesOfEach)) {
                    val case = Json.parse(line) as JsonObject
                    val ops = (case["ops"] as JsonArray).items
                    ops.forEachIndexed { i, op ->
                        op as JsonObject
                        val kind = listOfNotNull(op["op"], op["act"]).joinToString(" ") { (it as JsonString).value } + if ("absent" in op) " absent" else if ("off" in op) " at work" else ""
                        for ((what, altered) in alterations(op, wholeApp = family != "store", viewer = family == "viewer", sync = family == "sync")) {
                            // The replay treats all steps alike, but for what a step answers.
                            val name = if (what.startsWith("the answer")) "$kind: $what" else "$family: $what"
                            if (!told.add(name)) continue
                            val before = ops.subList(0, i)
                            val problem = DiffReplay(Json.stringify(case.with("ops", JsonArray(before + altered)))).run()
                            val id = (case["id"] as JsonString).value
                            // Where it stops is not enough: a replay that breaks over what it was told has not looked at it either.
                            if (problem == null || !problem.startsWith("case $id, step $i: ") || problem.startsWith("case $id, step $i: the core threw")) {
                                missed += "$name (case $id, step $i): " + (problem?.take(200) ?: "it agrees")
                            }
                        }
                    }
                }
            }
        }
        println("a replay that was told something else: ${told.size} things altered, each in a step of its own")
        if (missed.isNotEmpty()) fail("${missed.size} of ${told.size} things that a step says can be altered, and the replay does not say so:\n" + missed.joinToString("\n"))
        // Everything that a step can say, in nine families, and the answers of all kinds of steps.
        assertTrue(told.size >= 300, "only ${told.size} things were altered")
    }

    /** The step with one thing altered in it, in every way that there is for this step, each with its name. */
    private fun alterations(op: JsonObject, wholeApp: Boolean, viewer: Boolean, sync: Boolean): List<Pair<String, JsonObject>> {
        val out = ArrayList<Pair<String, JsonObject>>()
        fun with(what: String, key: String, value: JsonValue) { out += what to op.with(key, value) }

        val changed = op["k"] as? JsonObject
        if (changed != null) {
            val (key, text) = changed.entries.first()
            with("a key that holds something else", "k", changed.with(key, JsonString("0" + ((text as? JsonString)?.value ?: ""))))
            with("a key that changed here alone", "k", changed.without(key))
        }
        with("a key that changed in the classic app alone", "k", (changed ?: JsonObject.EMPTY).with("exercises.other", JsonString("0123456789abcdef/2")))
        with("a change that the core is not told of", "ev", JsonNumber(((op["ev"] as? JsonNumber)?.value ?: 0.0) + 1))
        for ((key, name) in listOf("fx" to "a sound or a vibration", "say" to "a message")) {
            val list = (op[key] as? JsonArray)?.items.orEmpty()
            with("$name more", key, JsonArray(list + JsonString("something")))
            if (list.isNotEmpty()) with("$name less", key, JsonArray(list.drop(1)))
        }
        when (val error = (op["err"] as? JsonString)?.value) {
            null -> with("an error in the classic app alone", "err", JsonString("Error"))
            else -> {
                out += "an error here alone" to op.without("err")
                with("an error of other words", "err", JsonString("$error."))
            }
        }
        when (val answer = op["ret"] as? JsonString) {
            null -> with("the answer, where there is none", "ret", JsonString("something"))
            else -> with("the answer", "ret", JsonString(answer.value + " "))
        }
        if (!wholeApp) return out

        for ((key, name) in listOf("ps" to "where the player stands", "rs" to "where the routine stands", "gs" to "where the screens stand", "tb" to "the bar at the foot")) {
            with(name, key, JsonString((op[key] as JsonString).value + " "))
        }
        val pages = listOf("pp" to "the player's page", "rp" to "the Routine screen", "hp" to "the History screen", "hs" to "the sheet", "hr" to "the row that lies aside")
        // Where the classic app has drawn another screen over one of the two, nothing of that screen is compared, and that is all that a step says of it.
        val unseen = (if ("ro" in op) setOf("rp") else emptySet()) + (if ("ho" in op) setOf("hp", "hr") else emptySet())
        for ((key, name) in pages) when (val page = op[key] as? JsonString) {
            null -> if (key !in unseen) with("$name, where there is none", key, JsonString("[]"))
            else -> {
                with(name, key, JsonString(page.value + " "))
                out += "$name, gone" to op.without(key)
            }
        }
        for ((key, name) in listOf("ro" to "the Routine screen", "ho" to "the History screen")) if (key in op) out += "$name, drawn over" to op.without(key)
        if (viewer) for ((key, name) in listOf("vs" to "what the viewer keeps", "vv" to "what stands in the viewer")) {
            (op[key] as? JsonString)?.let { with(name, key, JsonString(Json.stringify(moved(Json.parse(it.value))))) }
        }
        if (sync) {
            when (val sent = op["net"] as? JsonString) {
                null -> with("a request, where there is none", "net", JsonString("[]"))
                else -> {
                    with("a request", "net", JsonString(sent.value + " "))
                    out += "a request of the core alone" to op.without("net")
                    // Such a tap has asked GitHub for something, so its button was there and not at work.
                    if (op["act"] != null) for (key in listOf("absent", "off")) with("a tap that is said to do nothing ($key)", key, JsonBool.TRUE)
                }
            }
            with("how many requests wait", "held", JsonNumber(((op["held"] as? JsonNumber)?.value ?: 0.0) + 1))
            with("when the next sync begins", "due", JsonNumber(((op["due"] as? JsonNumber)?.value ?: 0.0) + 1))
            if ("due" in op) out += "a sync that is due in the core alone" to op.without("due")
            when (val work = op["work"] as? JsonArray) {
                null -> with("a button at work, where there is none", "work", JsonArray(listOf(JsonString("sync-now"), JsonString("Syncing…"), JsonNumber(1))))
                else -> {
                    with("which button is at work", "work", JsonArray(listOf(JsonString("reset"), work.items[1], work.items[2])))
                    with("what the button at work says", "work", JsonArray(listOf(work.items[0], JsonString("Wait…"), work.items[2])))
                    out += "a button at work in the core alone" to op.without("work")
                }
            }
        }
        return out
    }

    /** The first number in a list of lists is another one: the viewer's numbers may differ by a millionth, and this one differs by more. */
    private fun moved(value: JsonValue): JsonValue {
        var done = false
        fun go(v: JsonValue): JsonValue = when {
            done -> v
            v is JsonNumber -> JsonNumber(v.value + 1e-5).also { done = true }
            v is JsonArray -> JsonArray(v.items.map(::go))
            else -> v
        }
        return go(value).also { check(done) { "no number in $value" } }
    }
}
