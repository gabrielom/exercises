package exercises.core

import exercises.core.fakes.FakeClock
import exercises.core.fakes.MemoryStorage
import exercises.core.fakes.RecordingEffects
import exercises.core.json.Js
import exercises.core.json.Json
import exercises.core.json.JsonArray
import exercises.core.json.JsonBool
import exercises.core.json.JsonNull
import exercises.core.json.JsonNumber
import exercises.core.json.JsonObject
import exercises.core.json.JsonParseException
import exercises.core.json.JsonString
import exercises.core.json.JsonValue

/** The fingerprints that tools/diff/cases.mjs writes instead of long texts. */
internal object DiffText {
    fun hash(text: String): String {
        var a = 0x811c9dc5.toInt()
        var b = 0x9747b28c.toInt()
        for (ch in text) {
            val c = ch.code
            a = (a xor c) * 0x01000193
            b = (b + c) * 0x5bd1e995
            b = b xor (b ushr 15)
        }
        return hex(a) + hex(b) + "/" + text.length
    }

    private fun hex(n: Int): String = (n.toLong() and 0xffffffffL).toString(16).padStart(8, '0')

    /** A short text as it is, a long one as its fingerprint. */
    fun short(text: String): String = if (text.length <= 160) text else "#" + hash(text)
}

/**
 * Replays one differential case: a stored state and a list of steps that the
 * classic app's JavaScript was put through, with what came of each step. The
 * Kotlin core is put through the same steps here and has to agree at every
 * one: the same keys changed to the same text, the same number of change
 * events, the same chimes and vibrations, the same answers. In a case on the
 * whole app it also has to stand where the classic app stands after every
 * step: the player, the routine, and the screens (tab, category, sub-group,
 * how far the page is scrolled, what is remembered of both). It has to have
 * said what the classic app said in its toast, message for message. And
 * while the player is open, the core's page of it has to show what the
 * classic app's page shows: every word, every button, and what a screen
 * reader is told for each.
 *
 * tools/diff/cases.mjs makes the cases and says what each step means.
 */
internal class DiffReplay(line: String) {
    private val case = Json.parse(line) as JsonObject
    val id: String = text(case, "id")

    /** Cases on the data functions alone begin with S. The others run the whole app. */
    private val wholeApp = !id.startsWith("S") && case["app"] != JsonBool.FALSE
    private val storage = MemoryStorage()
    private val clock = FakeClock()
    private val fx = RecordingEffects()

    /** Gives a new device the id the classic app gave it at the same step, and fails if the classic app made none there. */
    private val device = object : DeviceIdentity {
        var name = ""
        var nextId: String? = null
        override fun newId(): String = nextId ?: error("the core made a new device, and the classic app did not")
        override fun guessName(): String = name
    }

    private lateinit var store: Store
    private lateinit var sync: Sync

    /** What the core said in this step, every message in the order it came. */
    private val said = ArrayList<String>()
    private lateinit var rules: Rules
    private lateinit var player: PlayerEngine
    private lateinit var routine: RoutineEngine
    private lateinit var screens: Screens

    /** The classic app's position on a page is a number of pixels. */
    private lateinit var scroll: ScrollMemory<Double>
    private lateinit var grid: Grid
    private lateinit var theme: Theme

    private class Removed(val weights: Boolean, val list: List<JsonValue>)

    /** What a delete gave back, by step number, for a later undo. */
    private val removed = HashMap<Int, Removed>()

    var steps = 0
        private set

    /**
     * How many steps of each kind agreed: "tab", "scroll", and for the
     * Exercises screen "g cat", "g tick" and so on. A tap on what is not
     * there counts apart, as "g cat absent".
     */
    val kinds = HashMap<String, Int>()

    /** At how many steps the player was open and its page was compared, and at how many of those it was the page after the last exercise. */
    var pages = 0
        private set
    var closingPages = 0
        private set

    /** What the last long press on the weight asked, for the step to answer with. */
    private var asked: WeightQuestion? = null

    /** Null if every step agreed with the classic app, else what differed first. */
    fun run(): String? {
        for ((key, value) in (case["initial"] as JsonObject).entries) storage.map[key] = (value as JsonString).value
        clock.offsetMinutes = number(case, "offset").toInt()
        device.name = text(case, "deviceName")
        for ((i, op) in (case["ops"] as JsonArray).items.withIndex()) {
            val problem = try {
                step(i, op as JsonObject)
            } catch (e: Throwable) {
                "the core threw $e"
            }
            if (problem != null) return "case $id, step $i: $problem\n  the step: ${Json.stringify(op).take(700)}"
            steps++
            op as JsonObject
            val kind = text(op, "op") + (op["act"]?.let { " " + (it as JsonString).value } ?: "") + (if (op["absent"] != null) " absent" else "")
            kinds[kind] = (kinds[kind] ?: 0) + 1
        }
        // The whole-routine cases carry the log the classic app ended with, in full.
        (case["log"] as? JsonString)?.let { log ->
            if (storage.map["exercises.log"] != log.value) return "case $id: the log at the end is not the classic app's:\n  ${storage.map["exercises.log"]}"
        }
        return null
    }

    private fun step(i: Int, op: JsonObject): String? {
        val name = text(op, "op")
        val before = LinkedHashMap(storage.map)
        val oldStore = if (::store.isInitialized) store else null
        val revision = oldStore?.revision?.value ?: 0

        device.nextId = (op["newId"] as? JsonString)?.value
        said.clear()
        asked = null

        // The ticks of the clock that fell before this step, in the order they came.
        (op["ticks"] as? JsonString)?.let { ticks(op, it.value) }
        clock.now = number(op, "at").toLong()

        var answer: String? = null
        var error: String? = null
        try {
            answer = act(i, name, op)
        } catch (e: JsonParseException) {
            error = "SyntaxError"
        } catch (e: ImportException) {
            error = "Error"
        }

        val wantError = (op["err"] as? JsonString)?.value
        if (error != wantError) return "the classic app ${wantError?.let { "threw $it" } ?: "did not throw"}, the core ${error?.let { "threw $it" } ?: "did not"}"

        val want = op["k"] as? JsonObject ?: JsonObject.EMPTY
        for (key in before.keys + storage.map.keys) {
            val now = storage.map[key]
            if (now == before[key]) {
                if (key in want) return "\"$key\" did not change, and in the classic app it did"
                continue
            }
            val wanted = want[key] ?: return "\"$key\" changed, and in the classic app it did not. It now holds: ${now?.take(1500)}"
            val same = if (now == null) wanted === JsonNull else wanted is JsonString && wanted.value == DiffText.hash(now)
            if (!same) return "\"$key\" should have the fingerprint ${Json.stringify(wanted)} and has ${now?.let(DiffText::hash)}. It holds: ${now?.take(1500)}"
        }

        val events = (oldStore?.let { it.revision.value - revision } ?: 0) + (if (store !== oldStore) store.revision.value else 0)
        val wantEvents = (op["ev"] as? JsonNumber)?.value?.toInt() ?: 0
        if (events != wantEvents) return "$events change events, and the classic app sent $wantEvents"

        val effects = fx.take()
        val wantEffects = (op["fx"] as? JsonArray)?.items?.map { (it as JsonString).value } ?: emptyList()
        if (effects != wantEffects) return "effects $effects, and the classic app's were $wantEffects"

        val wantAnswer = (op["ret"] as? JsonString)?.value
        if (answer != wantAnswer) return "the answer is $answer, and the classic app's was $wantAnswer"

        var wantSaid = (op["say"] as? JsonArray)?.items?.map { (it as JsonString).value } ?: emptyList()
        // History's swipe to delete is made here by hand (see "del" below), and so is what History says of it.
        if (name == "del") wantSaid = wantSaid.filterNot { it.startsWith("Deleted · ") }
        val nowSaid = said.map(DiffText::short)
        if (nowSaid != wantSaid) return "the core said $nowSaid, and the classic app said $wantSaid"

        if (wholeApp) {
            val p = playerSummary()
            if (p != text(op, "ps")) return "the player stands at $p, the classic app's at ${text(op, "ps")}"
            val r = routineSummary()
            if (r != text(op, "rs")) return "the routine stands at $r, the classic app's at ${text(op, "rs")}"
            val s = screensSummary()
            if (s != text(op, "gs")) return "the screens stand at $s, the classic app's at ${text(op, "gs")}"
            val shown = player.state.value?.let { Json.stringify(playerPage(it.page)) }
            val wanted = (op["pp"] as? JsonString)?.value
            if (shown?.let(DiffText::short) != wanted) {
                return "the player's page shows ${shown ?: "nothing, the player is closed"}\n  and the classic app's (the same text, or its fingerprint) ${wanted ?: "nothing, its player is closed"}"
            }
            if (shown != null) {
                pages++
                if (player.state.value?.page is ClosingPage) closingPages++
            }
        }
        return null
    }

    private fun load() {
        store = Store(storage, clock, device)
        store.init()
        sync = Sync(store, clock)
        if (wholeApp) {
            // A page that is opened again says nothing of what the page before had to say.
            val toast = Toast()
            toast.heard = { said += it.text }
            rules = Rules(store, fx, toast)
            player = PlayerEngine(store, rules, clock, fx.effects, toast)
            routine = RoutineEngine(store, clock, fx.effects, toast)
            // A page that is opened again remembers nothing of where it was.
            screens = Screens()
            scroll = ScrollMemory(screens, 0.0)
            grid = Grid(screens, store, rules, player)
            theme = Theme(store, toast)
        }
    }

    private fun ticks(op: JsonObject, list: String) {
        val from = number(op, "t0").toLong()
        for (tick in list.split(',')) {
            clock.now = from + tick.substring(1).toLong()
            when (tick[0]) {
                'r' -> routine.tick()
                'p' -> player.tick()
                // The long press on the weight ran out. The device buzzes and the screen asks for a number, and what was typed goes to the player.
                't' -> {
                    asked = player.askForWeight()
                    (op["input"] as? JsonString)?.let { player.typeWeight(it.value) }
                }
                else -> error("no tick called $tick")
            }
        }
    }

    /** Does the step. Returns what the step answers, as the text the case holds for it. */
    private fun act(i: Int, name: String, op: JsonObject): String? {
        when (name) {
            "load" -> load()

            // ————— the data functions —————
            "logSets" -> store.logSets(op["entry"] as JsonObject, number(op, "n"))
            "deleteEntries" -> {
                val gone = store.deleteEntries(matching(op["d"], op["ex"]))
                removed[i] = Removed(false, gone)
                return DiffText.short(Json.stringify(JsonArray(gone)))
            }
            "restoreEntries" -> store.restoreEntries(listOf(op))
            "todayFor" -> return DiffText.short(Json.stringify(JsonArray(store.todayFor(text(op, "ex")))))
            "read" -> return DiffText.short(Json.stringify(JsonArray(when (text(op, "what")) {
                "log" -> store.log()
                "wlog" -> store.weightLog()
                else -> store.liveWeightLog()
            })))
            "logWeightChange" -> store.logWeightChange(text(op, "ex"), op["a"], op["b"])
            "deleteWeightChanges" -> {
                val gone = store.deleteWeightChanges(matching(op["d"], op["ex"]))
                removed[i] = Removed(true, gone)
                return DiffText.short(Json.stringify(JsonArray(gone)))
            }
            "clearWeightChanges" -> return store.clearWeightChanges().toString()
            "restoreWeightChanges" -> store.restoreWeightChanges(listOf(op))
            "getPref" -> return DiffText.short(Json.stringify(store.pref(text(op, "ex"))))
            "setPref" -> store.setPref(text(op, "ex"), op["patch"] as JsonObject)
            "device" -> return Json.stringify(store.device())
            "export" -> return DiffText.short(store.exportData())
            "import" -> store.importData(text(op, "text"))
            "resetAll" -> store.resetAll()
            "sync" -> {
                val out = sync.merge((op["remote"] as? JsonString)?.value)
                // The shared file refused the write: the sync did not finish.
                val refused = (op["fail"] as JsonBool).value && out.push != null
                if (!refused) sync.finished()
                return (if (refused) "fail" else out.pulled.toString()) + "|" + (out.push?.let(DiffText::hash) ?: "")
            }
            "devices" -> return DiffText.short(Json.stringify(JsonArray(sync.devices())))
            "get" -> return DiffText.short(Json.stringify(store.get(text(op, "key")) ?: JsonNull))
            "set" -> store.set(text(op, "key"), op["v"]!!)
            "remove" -> store.remove(text(op, "key"))
            "guessName" -> return DeviceNames.guess(text(op, "ua"), number(op, "touch").toInt())

            // ————— the world around —————
            "quota" -> storage.quota = (op["quota"] as? JsonNumber)?.value?.toInt()
            "outside" -> when (val t = op["text"]) {
                is JsonString -> storage.map[text(op, "key")] = t.value
                else -> storage.map.remove(text(op, "key"))
            }
            "zone" -> clock.offsetMinutes = number(op, "offset").toInt()
            "advance", "sleep" -> Unit   // time passed in the ticks above
            // The long press was among those ticks. The step answers what it asked: the question, and the text to start from.
            "type" -> return Json.stringify(asked?.let { JsonArray(listOf(JsonString(it.title), JsonString(it.text))) } ?: JsonNull)

            // ————— the whole app —————
            "rules" -> {
                val ex = exercise(op)
                return DiffText.short(Json.stringify(JsonObject.build {
                    put("mode", rules.modeFor(ex))
                    put("sets", rules.setsFor(ex))
                    putDefined("weight", rules.weightFor(ex))
                    put("time", rules.timeFor(ex))
                    put("has", rules.hasWeight(ex))
                    put("done", rules.doneToday(ex.id))
                }))
            }
            "quickLog" -> rules.quickLog(exercise(op))
            "setWeight" -> rules.setWeight(exercise(op), op["w"])
            "setTime" -> rules.setTime(exercise(op), op["t"])
            "open" -> player.open((op["list"] as JsonArray).items.map { (it as JsonString).value }, number(op, "idx").toInt())
            "p" -> when (val act = text(op, "act")) {
                "close" -> player.close()
                "prev" -> player.previous()
                "plus" -> player.moreReps()
                "minus" -> player.fewerReps()
                "pausetime" -> player.pauseOrResume()
                "edit" -> player.toggleEditing()
                "wplus" -> player.moreWeight()
                "wminus" -> player.lessWeight()
                "splus" -> player.moreSets()
                "sminus" -> player.fewerSets()
                "tplus" -> player.longerTimer()
                "tminus" -> player.shorterTimer()
                "mode" -> player.setMode(text(op, "mode"))
                "done" -> player.done()
                "wtype" -> player.weightHint()
                // The dimmed edge around the player.
                "backdrop" -> player.close()
                else -> error("the player has no button called $act")
            }
            "r" -> when (val act = text(op, "act")) {
                "start" -> routine.start(text(op, "s"))
                "resume" -> routine.resume(text(op, "s"))
                "playpause" -> routine.playPause()
                "skip" -> routine.skip()
                "back" -> routine.back()
                "exit" -> routine.exit()
                "overview" -> Unit
                else -> error("the routine has no button called $act")
            }
            "vis" -> if (text(op, "state") == "hidden") routine.background() else routine.foreground()
            "pagehide" -> routine.background()
            "del" -> {
                // History's swipe to delete: "day:<day>", "ex:<day>:<exercise>" or "wc:<day>:<exercise>" for a weight change.
                val parts = text(op, "target").split(':')
                val day = JsonString(parts[1])
                val weights = parts[0] == "wc"
                val gone = when (parts[0]) {
                    "wc" -> store.deleteWeightChanges(matching(day, JsonString(parts[2])))
                    "day" -> store.deleteEntries(matching(day, null))
                    else -> store.deleteEntries(matching(day, JsonString(parts[2])))
                }
                removed[i] = Removed(weights, gone)
                if (gone.isNotEmpty()) fx.vibrate(listOf(14))   // the screen's own buzz
            }
            "undo" -> {
                val kept = removed.getValue(number(op, "from").toInt())
                if (kept.weights) store.restoreWeightChanges(kept.list) else store.restoreEntries(kept.list)
            }

            // ————— the screens —————
            // A step marked "absent" is a tap on what the classic app was not showing. It is made here all the same, and nothing may come of it.
            "tab" -> screens.show(text(op, "name"))
            "scroll" -> scroll.scrolled(number(op, "y"))
            "theme" -> when (val to = op["to"]) {
                // The button. The classic app's toast says "undefined" where it found no theme to go on to.
                null -> return theme.next() ?: "undefined"
                else -> theme.set((to as JsonString).value)
            }
            "g" -> when (val act = text(op, "act")) {
                "cat" -> screens.chooseCategory(text(op, "id"))
                "group" -> screens.chooseGroup(text(op, "id"))
                "card" -> {
                    grid.open(text(op, "ex"))
                    if (op["absent"] != null) return null
                    // The list the player was given, and where in it the player stands.
                    return player.state.value?.let { DiffText.short(Json.stringify(JsonArray(it.list.map(::JsonString)))) + "@" + it.index }
                }
                "tick" -> return when (grid.tick(text(op, "ex"))) {
                    true -> "logged"
                    false -> "removed"
                    null -> null
                }
                "look" -> return DiffText.short(Json.stringify(look()))
                else -> error("the Exercises screen has nothing called $act")
            }
            else -> error("no step called $name")
        }
        return null
    }

    /** `e => e.d === d && e.ex === ex`, or the day alone. */
    private fun matching(d: JsonValue?, ex: JsonValue?): (JsonValue) -> Boolean = { e ->
        Js.strictEquals(Js.prop(e, "d"), d) && (ex == null || Js.strictEquals(Js.prop(e, "ex"), ex))
    }

    /** The list a restore is given: what an earlier delete returned, a list written out, or nothing. */
    private fun listOf(op: JsonObject): List<JsonValue>? {
        (op["from"] as? JsonNumber)?.let { return removed.getValue(it.value.toInt()).list }
        (op["list"] as? JsonArray)?.let { return it.items }
        return if (text(op, "none") == "null") null else emptyList()
    }

    private fun exercise(op: JsonObject): Exercise = Catalog.byId(text(op, "ex")) ?: error("${text(op, "ex")} is not in the catalog")

    private fun playerSummary(): String {
        val s = player.state.value ?: return "-"
        val timer = s.timer?.let { Js.str(it.remaining) + ":" + (if (it.running) 1 else 0) } ?: ""
        return listOf(s.index.toString(), Js.str(s.reps), if (s.editing) "1" else "0", if (s.finished) "fin${s.doneToday}" else "", timer).joinToString("|")
    }

    private fun routineSummary(): String {
        val s = routine.state.value
        val live = if (s == null) "-" else listOf(s.series.id, s.slotIndex.toString(), s.phase, Js.str(s.remaining), if (s.running) "1" else "0").joinToString("|")
        // What the overview is drawn from: saved position, finished at, holds done.
        val rows = JsonArray(Catalog.routine.series.map {
            JsonArray(listOf(routine.saved(it) ?: JsonNull, routine.finishedAt(it) ?: JsonNull, JsonNumber(routine.holdsDone(it))))
        })
        return live + "|" + DiffText.short(Json.stringify(rows))
    }

    /** Everything the Exercises screen shows, as tools/diff/cases.mjs reads it from the classic app's HTML. */
    private fun look(): JsonObject = JsonObject.build {
        put("cats", JsonArray(grid.categories().map { JsonArray(listOf(JsonString(it.id), JsonString(it.label))) }))
        put("groups", JsonArray(grid.groups().map { JsonArray(listOf(JsonString(it.id), JsonString(it.label), flag(it.on))) }))
        put("cells", JsonArray(grid.cells().map { cell ->
            when (cell) {
                is GroupHead -> JsonString(cell.label)
                is Tile -> JsonArray(listOf(
                    JsonString(cell.exercise.id), flag(cell.logged), cell.weight?.let(::JsonString) ?: JsonNull,
                    JsonString(cell.prescription), JsonString(cell.exercise.name),
                ))
            }
        }))
    }

    private fun flag(on: Boolean): JsonNumber = JsonNumber(if (on) 1.0 else 0.0)

    /**
     * Everything on the player's page in the order it stands there, as
     * readPlayer of tools/diff/cases.mjs reads it from the classic app's
     * page: each thing a short list that begins with what it is.
     */
    private fun playerPage(page: PlayerPage): JsonArray {
        val things = ArrayList<JsonValue>()
        fun thing(vararg parts: Any) {
            things += JsonArray(parts.map { if (it is String) JsonString(it) else if (it is Boolean) flag(it) else JsonNumber((it as Int).toDouble()) })
        }
        val w = PlayerWords
        when (page) {
            is ClosingPage -> {
                thing("close", w.SAY_CLOSE)
                thing("count", "")
                thing("title", w.CLOSING_TITLE)
                thing("line", page.line)
                thing("back", w.BACK)
            }
            is ExercisePage -> {
                val ex = page.exercise
                thing("close", w.SAY_CLOSE)
                thing("count", page.count)
                thing("prev", w.SAY_PREVIOUS, page.previous)
                thing("marks", page.marksLit, page.marks, page.marksClose)
                thing("body", page.slide)
                thing("zoom", w.SAY_FIGURE, Catalog.imageFor(ex.id))
                thing("name", ex.name)
                if (!ex.pt.isNullOrEmpty()) thing("pt", ex.pt)
                if (!ex.cue.isNullOrEmpty()) thing("cue", ex.cue)
                page.weight?.let {
                    if (it.steppers) {
                        thing("wminus", w.SAY_LESS_WEIGHT)
                        thing("wtype", w.SAY_WEIGHT, it.text, " " + w.KG)
                        thing("wplus", w.SAY_MORE_WEIGHT)
                    } else {
                        thing("kg", it.text, " " + w.KG)
                    }
                }
                page.sets?.let {
                    if (it.steppers) {
                        thing("sminus", w.SAY_FEWER_SETS)
                        thing("sets", it.text, " " + it.word)
                        thing("splus", w.SAY_MORE_SETS)
                    } else {
                        thing("badge", it.text + " " + it.word)
                    }
                }
                if (ex.side) thing("badge", w.PER_SIDE)
                if (page.editing) thing("edit", w.SAY_FINISH_EDITING, w.OK, true) else thing("edit", w.SAY_EDIT, w.EDIT, false)
                thing("seg", w.SAY_COUNTING)
                thing("mode", "reps", w.REPS, page.counting == "reps")
                thing("mode", "time", w.TIMER, page.counting == "time")
                when (val c = page.counter) {
                    is RepsCounter -> {
                        if (c.steppers) thing("minus", w.SAY_FEWER_REPS)
                        thing("reps", c.text, c.label)
                        if (c.steppers) thing("plus", w.SAY_MORE_REPS)
                    }
                    is TimerLength -> {
                        thing("tminus", w.SAY_SHORTER_TIMER)
                        thing("length", c.text, c.label)
                        thing("tplus", w.SAY_LONGER_TIMER)
                    }
                    is Countdown -> thing("pausetime", w.SAY_PAUSE, c.text, c.label, c.paused)
                }
                thing("done", page.done)
                val next = page.next
                if (next != null) thing("next", w.NEXT, next) else thing("next", w.LAST)
            }
        }
        return JsonArray(things)
    }

    /** The tab, the category and sub-group, where the view on screen stands, and what is remembered of other views and categories. */
    private fun screensSummary(): String {
        val s = screens.state.value
        val scrolled = scroll.remembered.entries.filter { it.value != 0.0 }.sortedBy { it.key }.joinToString(",") { it.key + "=" + Js.str(it.value) }
        val groups = screens.remembered.entries.filter { it.value != Screens.ALL }.sortedBy { it.key }.joinToString(",") { it.key + "=" + it.value }
        return listOf(s.tab, s.category, s.group, Js.str(scroll.position), DiffText.short(scrolled), groups).joinToString("|")
    }

    private fun text(o: JsonObject, key: String): String = (o[key] as? JsonString)?.value ?: error("the case has no text \"$key\" here")
    private fun number(o: JsonObject, key: String): Double = (o[key] as? JsonNumber)?.value ?: error("the case has no number \"$key\" here")
}
