package exercises.core

import exercises.core.fakes.FakeClipboard
import exercises.core.fakes.FakeClock
import exercises.core.fakes.FakeFiles
import exercises.core.fakes.FakeHistory
import exercises.core.fakes.FakeZone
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
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.sqrt

/**
 * Of the weights that a set of cases types, how many at least have to be typed by the keypad's own keys. The
 * generator has the keys make two answers of three. Three of five are asked, less five standard deviations of what
 * chance does with so many weights, because a run with another seed must not fail over it. So nothing is asked of
 * fewer than seventeen typed weights, one of seventeen, seven of the thirty-six in a quick run's sixty cases, and
 * half of the six hundred in a thousand cases.
 */
internal fun keyedAtLeast(typed: Int): Int = ceil(typed * 0.6 - 5 * sqrt(typed * 0.6 * 0.4)).toInt().coerceAtLeast(0)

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
 * said what the classic app said in its toast, message for message. While
 * the player is open, the core's page of it has to show what the classic
 * app's page shows: every word, every button, and what a screen reader is
 * told for each. The same goes for the Routine screen while its tab is the
 * chosen one, with every number that the classic app gives a bar or the
 * ring, for the History screen under its tab, with every square of its heat
 * map, and at every step for the bar at the foot of the screen.
 *
 * In a case on the image viewer the core's viewer also has to keep what the
 * classic app's keeps between two events, number for number, and while it
 * is open it has to show the figure where the classic app's page shows it.
 * Those numbers come out of a division and a square root, which two
 * machines may round differently in the last place, so they are compared as
 * numbers and have to agree within a millionth of a pixel.
 *
 * tools/diff/cases.mjs makes the cases and says what each step means.
 */
internal class DiffReplay(line: String) {
    /** The way to GitHub in the cases on sync. What the core asks waits until the case has the answer. */
    private class HeldNetwork : Network {
        /** Every request of the step. */
        val sent = ArrayList<Request>()

        /** What waits for an answer and who waits for it, the first one first. */
        val held = ArrayList<Pair<Request, (Answer?) -> Unit>>()

        /** What was answered last. */
        var last: Request? = null
            private set

        override fun send(request: Request, answered: (Answer?) -> Unit) {
            sent += request
            held += request to answered
        }

        fun answer(n: Int, answer: Answer?) {
            val (request, answered) = held.removeAt(n)
            last = request
            answered(answer)
        }

        /** A page that is opened again hears no answer to what the page before had asked. Returns whether there was one to come. */
        fun leave(): Boolean = held.isNotEmpty().also { held.clear() }
    }

    /** What is found to be otherwise while a step is made, and not after it: a disagreement like any other. */
    private class Disagreement(message: String) : Exception(message)

    private inline fun agree(holds: Boolean, what: () -> String) {
        if (!holds) throw Disagreement(what())
    }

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
    private lateinit var history: HistoryEngine
    private lateinit var settings: Settings
    private lateinit var screens: Screens

    /** What a backup is written to and read from, and what the setup code is copied to. */
    private val files = FakeFiles()
    private val clipboard = FakeClipboard()

    /** The classic app's position on a page is a number of pixels. */
    private lateinit var scroll: ScrollMemory<Double>
    private lateinit var grid: Grid
    private lateinit var theme: Theme

    /** What a delete of the data functions gave back, by step number, for a later restore. */
    private val removed = HashMap<Int, List<JsonValue>>()

    /** The Undo of the message that a delete ended with, by step number. */
    private val undos = HashMap<Int, () -> Unit>()

    /** What the Undo beside the last message of this step does. */
    private var undo: (() -> Unit)? = null

    /** The classic app has drawn the grid over its History screen, and the core has not. */
    private var covered = false

    /** The History screen's page that was last compared, and its text: it stays the same one from drawing to drawing, and most steps draw nothing. */
    private var written: Pair<HistoryPage, String>? = null

    /** The same for the sheet of an exercise. */
    private var drawn: Pair<ExerciseSheet, String>? = null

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

    /** At how many steps the Routine screen showed and was compared. */
    var routinePages = 0
        private set

    /** At how many steps the History screen showed and was compared. */
    var historyPages = 0
        private set

    /** What the last long press on the weight asked, for the step to answer with. */
    private var asked: KeypadState? = null

    /** What was last typed to connect with is another device's setup code, and no token. */
    private var withACode = false

    /**
     * The browser's trail under the page. The classic app has none of its
     * own doing, so no case says anything of it: it is here to be kept in
     * step by the core at every step of every case ([trailAgrees]). A page
     * that is opened again finds it as the page before left it.
     */
    private val trail = FakeHistory()
    private lateinit var wayBack: WayBack

    /**
     * In the cases on sync itself, which begin with N, the core syncs when it
     * means to: it hears of changes and of the page that comes and goes, and
     * what it asks of GitHub has to be what the classic app asked, request
     * for request and to the character. In all others a sync is a step of its
     * own that hands over the shared file.
     */
    private val syncCase = id.startsWith("N")
    private val network = HeldNetwork()
    private lateinit var gist: GistSync

    /** What has brought on the sync that is due. */
    private var dueAfter = ""

    /** The cases on the image viewer begin with V, and with W where they start from a real backup file. */
    private val viewerCase = id.startsWith("V") || id.startsWith("W")

    /** How large the window is. A phone held upright unless the case says otherwise. */
    private var windowW = 390.0
    private var windowH = 844.0

    /** At how many steps the viewer was open and what it shows was compared, and at how many of those the figure was zoomed. */
    var views = 0
        private set
    var zoomedViews = 0
        private set

    /**
     * What came about in this case at least once, of the things the viewer's
     * cases are bent towards: "zoomed", "at the most", "an edge at the
     * window's edge", "a double tap", "a pinch", "a pinch at the most",
     * "a drag", "three fingers", "no number", "closed by the wait",
     * "a wait that ended on a zoomed figure", "closed under a finger",
     * "Escape under a finger", "broke off", "another window".
     *
     * And of what the Routine screen's cases are bent towards, each said
     * where it is noted ([routineAgrees]): a série that is done, one to
     * carry on, every série done, the last série done and one done with
     * another to follow, the last hold, a rest, a pause, a side, fewer than
     * six holds to come, holds that do not add up, a bar whose width the
     * page did not take and one that is more than full, a clock that is no
     * time and one that the page did not take, a ring that begins late, a
     * série done weeks ago and one done at no time at all, the overview
     * over a série that is live, a série that runs under another screen,
     * and another screen drawn over the routine's.
     *
     * And what the History screen's cases are bent towards
     * ([noteWhatHistoryShows], [historyAgrees]), and those on sync
     * ([noteWhatWentToGitHub]).
     */
    val reached = HashSet<String>()

    /** Null if every step agreed with the classic app, else what differed first. */
    fun run(): String? {
        for ((key, value) in (case["initial"] as JsonObject).entries) storage.map[key] = (value as JsonString).value
        clock.zone = zone(text(case, "zone"))
        device.name = text(case, "deviceName")
        (case["window"] as? JsonArray)?.let {
            windowW = (it.items[0] as JsonNumber).value
            windowH = (it.items[1] as JsonNumber).value
            // Not a phone held upright: where a figure is narrower than the window, or as high as it.
            reached += "another window"
        }
        for ((i, op) in (case["ops"] as JsonArray).items.withIndex()) {
            val problem = try {
                step(i, op as JsonObject)
            } catch (e: Disagreement) {
                e.message
            } catch (e: Throwable) {
                "the core threw $e"
            }
            if (problem != null) return "case $id, step $i: $problem\n  the step: ${Json.stringify(op).take(700)}"
            steps++
            op as JsonObject
            val kind = text(op, "op") + (op["act"]?.let { " " + (it as JsonString).value } ?: "") + (if (op["absent"] != null) " absent" else if (op["off"] != null) " at work" else "")
            kinds[kind] = (kinds[kind] ?: 0) + 1
            // Where the classic app's listener ended with an error, and the core has to have stopped at the same place.
            if (op["broke"] != null) reached += "broke off"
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
        undo = null
        asked = null
        val wasOpen = viewerCase && ::player.isInitialized && name != "load" && player.viewer.state.value != null
        val tapBefore = if (viewerCase && ::player.isInitialized && name != "load") player.viewer.kept().lastTap else 0L

        // The ticks of the clock that fell before this step, in the order they came.
        (op["ticks"] as? JsonString)?.let { ticks(op, it.value) }
        trail.land()
        clock.now = number(op, "at").toLong()

        var answer: String? = null
        var error: String? = null
        try {
            answer = act(i, name, op)
        } catch (e: JsonParseException) {
            error = "SyntaxError"
        } catch (e: ImportException) {
            error = e.message
        }

        val wantError = (op["err"] as? JsonString)?.value
        if (error != wantError) return "the classic app ${wantError?.let { "threw $it" } ?: "did not throw"}, the core ${error?.let { "threw $it" } ?: "did not"}"

        val want = op["k"] as? JsonObject ?: JsonObject.EMPTY
        for (key in before.keys + storage.map.keys + want.entries.map { it.key }) {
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
        val classicEffects = (op["fx"] as? JsonArray)?.items?.map { (it as JsonString).value } ?: emptyList()
        val wantEffects = withTheNoteAtDone(classicEffects)
        if (effects != wantEffects) return "effects $effects, and the classic app's were $classicEffects" + (if (wantEffects == classicEffects) "" else ", which with v2's note at Done makes $wantEffects")

        val wantAnswer = (op["ret"] as? JsonString)?.value
        if (answer != wantAnswer) return "the answer is $answer, and the classic app's was $wantAnswer"

        // What is wrong with a file that is no JSON, a browser says in its own words. v2 says of it what it says of any file that is no backup.
        // The same of GitHub: that no answer came, or one that says something else than the app reads it for.
        val wantSaid = (op["say"] as? JsonArray)?.items?.map { said ->
            val words = (said as JsonString).value
            if (words == NO_JSON) "Import failed: Not an Exercises backup file"
            else words.replace(NO_ANSWER, "no connection to GitHub").replace(NOT_READ, "GitHub's answer could not be read")
        } ?: emptyList()
        if (NO_JSON in (op["say"] as? JsonArray)?.items.orEmpty().map { (it as JsonString).value }) reached += "a file that is no JSON"
        val nowSaid = said.map(DiffText::short)
        if (nowSaid != wantSaid) return "the core said $nowSaid, and the classic app said $wantSaid"

        if (syncCase) networkAgrees(op)?.let { return it }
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
            val bar = Json.stringify(barOnThePage())
            if (DiffText.short(bar) != text(op, "tb")) return "the bar at the foot holds $bar\n  and the classic app's (the same text, or its fingerprint) ${text(op, "tb")}"
            val held = if (screens.bar() is TransportBar) "the bar compared with the routine's buttons in it" else "the bar compared with the tabs in it"
            kinds[held] = (kinds[held] ?: 0) + 1
            routineAgrees(op)?.let { return it }
            historyAgrees(op)?.let { return it }
            sheetAgrees(op)?.let { return it }
            rowAgrees(op)?.let { return it }
            if (viewerCase) viewerAgrees(name, op, wasOpen, tapBefore)?.let { return it }
            trailAgrees()?.let { return it }
        }
        return null
    }

    /**
     * What went to GitHub in a step, in what order and with what in it, how
     * many requests wait for an answer after it, when the next sync begins by
     * itself, and which button of Settings is at work.
     */
    private fun networkAgrees(op: JsonObject): String? {
        val sent = network.sent.takeIf { it.isNotEmpty() }?.let { all ->
            Json.stringify(JsonArray(all.map { r ->
                JsonArray(listOf(
                    JsonString(r.method), JsonString(r.address),
                    JsonArray(r.headers.map { (name, value) -> JsonArray(listOf(JsonString(name), JsonString(value))) }),
                    r.body?.let(::JsonString) ?: JsonNull,
                ))
            }))
        }
        val wantSent = (op["net"] as? JsonString)?.value
        if (sent?.let(DiffText::short) != wantSent) return "GitHub is asked ${sent ?: "nothing"}\n  and by the classic app (the same text, or its fingerprint) ${wantSent ?: "nothing"}"
        val requests = network.sent.toList()
        network.sent.clear()
        val held = (op["held"] as? JsonNumber)?.value?.toInt() ?: 0
        if (network.held.size != held) return "${network.held.size} requests wait for an answer, and the classic app's are $held"
        val due = gist.dueAt.value?.let { it - clock.now }
        val wantDue = (op["due"] as? JsonNumber)?.value?.toLong()
        if (due != wantDue) return "the next sync begins by itself ${due?.let { "in $it ms" } ?: "never"}, and in the classic app ${wantDue?.let { "in $it ms" } ?: "never"}"
        val work = when (settings.work.value) {
            null -> null
            SyncWork.CONNECTING -> "sync-connect" to SettingsWords.CONNECTING
            SyncWork.JOINING -> "join" to SettingsWords.JOINING
            SyncWork.SYNCING -> "sync-now" to SettingsWords.SYNCING
            // Its row says nothing of it. The message does.
            SyncWork.CLEARING -> "reset-weights" to ""
        }
        val wantWork = (op["work"] as? JsonArray)?.items?.let { (it[0] as JsonString).value to (it[1] as JsonString).value }
        if (work != wantWork) return "at work is ${work ?: "no button of Settings"}, and in the classic app $wantWork"
        if (requests.isNotEmpty()) kinds["a request compared"] = (kinds["a request compared"] ?: 0) + requests.size
        noteWhatWentToGitHub(op, requests)
        return null
    }

    /** What came about between the app and GitHub, of the things the cases on sync are bent towards ([reached]). */
    private fun noteWhatWentToGitHub(op: JsonObject, sent: List<Request>) {
        fun note(what: String, holds: Boolean) { if (holds) reached += what }
        val name = text(op, "op")
        val said = (op["say"] as? JsonArray)?.items?.map { (it as JsonString).value }.orEmpty()
        val written = (op["k"] as? JsonObject)?.entries.orEmpty().filter { it.value !== JsonNull }.map { it.key }
        val changed = ((op["ev"] as? JsonNumber)?.value ?: 0.0) > 0
        note("a sync as the page went", name == "vis" && text(op, "state") == "hidden" && sent.isNotEmpty())
        note("a gist looked for", sent.any { it.address.endsWith("/gists?per_page=100") })
        note("a gist made", sent.any { it.method == "POST" })
        note("a shared file written", sent.any { it.method == "PATCH" })
        note("a file cut short", sent.any { it.address.startsWith("https://gist.githubusercontent.com/") })
        // Only a device that has disconnected writes the file while it is not connected.
        note("a device taken off the list in the gist", sent.any { it.method == "PATCH" } && !gist.connected)
        if (name == "answer") {
            note("no answer", op["status"] == null)
            note("an answer out of turn", op["n"] != null)
            // The round ends with the shared file read, and notes that it went through.
            note("a sync with nothing to write back", network.last?.method == "GET" && sent.isEmpty() && "exercises.sync" in written && gist.connected)
            note("a log that another device has added to", "exercises.log" in written)
            note("weight changes cleared in the gist too", said.any { it.startsWith("Cleared ") && "here" !in it })
        }
        note("an answer that the app cannot read", said.any { it.endsWith(NOT_READ) })
        note("a token that was refused", said.any { "token rejected" in it })
        note("a gist that is not there", said.any { "gist not found" in it })
        note("GitHub with an error of its own", said.any { "GitHub error" in it })
        note("a setup code that is damaged", said.any { "that setup code is damaged" in it })
        note("nothing typed", said.any { "paste a token or setup code first" in it })
        note("a device that was connected", said.any { it.startsWith("Sync connected") })
        note("a device that was connected with a setup code", withACode && said.any { it.startsWith("Sync connected") })
        note("sets that came in with it", said.any { it.startsWith("Sync connected ·") })
        note("a sync that was asked for", said.any { it == "Synced ✓" })
        note("sets that came in", said.any { it.startsWith("Synced ·") })
        note("a single set that came in", said.any { it.endsWith("1 new set pulled") || it.endsWith("1 set pulled") })
        note("a device that was disconnected", said.any { it == "Sync disconnected" })
        note("weight changes cleared here alone", said.any { it.startsWith("Cleared here, but the gist did not update") })
        note("a button that is at work tapped", op["off"] != null)
        note("two requests that wait", network.held.size > 1)
        note("something logged while GitHub is asked", network.held.isNotEmpty() && changed)
        note("another screen while GitHub is asked", network.held.isNotEmpty() && settings.work.value != null && history.page.value !is SettingsPage)
        note("a change on a device that does not sync by itself", gist.connected && gist.dueAt.value == null && changed)
    }

    /**
     * The Routine screen after a step: what the core's page of it shows
     * against what stands on the classic app's, while the Routine tab is the
     * chosen one. And what came about meanwhile, of the things the routine's
     * cases are bent towards ([reached]).
     */
    private fun routineAgrees(op: JsonObject): String? {
        val page = routine.page.value
        val shown = page?.let { Json.stringify(routinePage(it)) }
        val wanted = (op["rp"] as? JsonString)?.value
        if (op["ro"] != null) {
            // The classic app has drawn another screen over the routine's, which it can (tools/diff/cases.mjs, routinePage). Its tab is still the chosen one.
            if (page == null) return "the classic app's Routine tab is the chosen one, with another screen drawn over it, and the core has no page of the routine"
            reached += "another screen drawn over the routine's"
            return null
        }
        if (shown?.let(DiffText::short) != wanted) {
            return "the Routine screen shows ${shown ?: "nothing, another screen is on"}\n  and the classic app's (the same text, or its fingerprint) ${wanted ?: "nothing, another screen is on"}"
        }
        val live = routine.state.value
        when (page) {
            null -> if (live != null) reached += "a série that runs under another screen"
            is OverviewPage -> {
                kinds["the overview compared"] = (kinds["the overview compared"] ?: 0) + 1
                if (live != null) reached += "the overview over a série that is live"
                if (page.cards.any { it.finished }) reached += "a série that is done"
                if (page.cards.any { it.resumes }) reached += "a série to carry on"
                if (page.cards.all { it.finished }) reached += "every série done"
                if (page.cycleHolds.toIntOrNull() == null || page.cycleHolds.length > 1 && page.cycleHolds.startsWith("0")) reached += "holds that do not add up"
                if ((page.segments + page.cards.map { it.bar }).any { it == null }) reached += "a bar whose width the page did not take"
                if (page.cards.any { (it.bar ?: 0.0) > 100 }) reached += "a bar that is more than full"
                if (page.cards.any { it.status.endsWith("mo ago") || it.status.endsWith("w ago") }) reached += "a série done weeks ago"
                if (page.cards.any { it.status.contains("NaN") }) reached += "a série done at no time at all"
            }
            is SeriesPage -> {
                kinds["a série's page compared"] = (kinds["a série's page compared"] ?: 0) + 1
                if (live == null) reached += "a série's page with no série live"
                else {
                    if (!live.running) reached += "a paused série"
                    if (page.resting) reached += "a rest"
                    if (live.slotIndex == live.series.slots.size - 1) reached += "the last hold"
                    if (page.rail.size < 6) reached += "fewer than six to come"
                }
                if (page.side != null) reached += "a side"
                if (page.ring == null || page.bar == null) reached += "a clock the page did not take"
                page.ring?.let { if (it < 0) reached += "a ring that begins late" }
                if (page.left.contains("NaN") || page.clock.contains("NaN")) reached += "a clock that is no time"
            }
            is DonePage -> {
                kinds["the page after a série compared"] = (kinds["the page after a série compared"] ?: 0) + 1
                reached += if (page.next == null) "the last série done" else "a série done with one to follow"
            }
        }
        if (page != null) routinePages++
        return null
    }

    /**
     * The History screen after a step: what the core's page of it shows
     * against what stands on the classic app's, while the History tab is
     * the chosen one.
     */
    private fun historyAgrees(op: JsonObject): String? {
        val page = history.page.value
        covered = op["ho"] != null
        if (covered) {
            // A tick, called as a function under the History tab, draws the grid there (tools/diff/cases.mjs, historyPage).
            if (page == null) return "the classic app's History tab is the chosen one, with the grid drawn over it, and the core has no page of the screen"
            reached += "the grid drawn over the History screen"
            return null
        }
        val before = written?.first
        if (page !== before) {
            written = page?.let { it to Json.stringify(historyPage(it)) }
            if (page != null) noteWhatHistoryShows(page)
            // What the screen is drawn at, apart from a tap on it.
            if (page != null && text(op, "op") == "p" && player.state.value == null) reached += "the player closed over the History screen"
            if (page != null && text(op, "op") == "undo") {
                reached += "an Undo that brought something back on the History screen"
                if (openDayOf(before) == null && openDayOf(page) != null) reached += "an Undo that brought the open day back"
            }
            val was = openDayOf(before)
            if (was != null && openDayOf(page).let { it != null && it.day != was.day }) reached += "a day opened while another was open"
            if (before is LogPage && page is EmptyHistory) reached += "the screen emptied by a delete"
        }
        if (page == null && text(op, "op") == "undo") reached += "an Undo under another tab"
        val shown = written?.second
        val wanted = (op["hp"] as? JsonString)?.value
        if (shown?.let(DiffText::short) != wanted) {
            return "the History screen shows ${shown ?: "nothing, another screen is on"}\n  and the classic app's (the same text, or its fingerprint) ${wanted ?: "nothing, another screen is on"}"
        }
        if (page != null) historyPages++
        return null
    }

    /** The sheet of an exercise after a step, against the classic app's. It lies over whatever screen shows. */
    private fun sheetAgrees(op: JsonObject): String? {
        val sheet = history.sheet.value
        if (sheet !== drawn?.first) {
            drawn = sheet?.let { it to Json.stringify(sheetPage(it)) }
            if (sheet != null) noteWhatTheSheetShows(sheet)
        }
        val shown = drawn?.second
        val wanted = (op["hs"] as? JsonString)?.value
        if (shown?.let(DiffText::short) != wanted) {
            return "the sheet of an exercise shows ${shown ?: "nothing, there is none"}\n  and the classic app's (the same text, or its fingerprint) ${wanted ?: "nothing, there is none"}"
        }
        if (sheet != null) kinds["a sheet compared"] = (kinds["a sheet compared"] ?: 0) + 1
        return null
    }

    /** The row of the History screen that lies aside after a step, against the classic app's. */
    private fun rowAgrees(op: JsonObject): String? {
        // Drawn over by the grid, the classic app's rows are gone.
        if (covered) return null
        val shown = history.swipe.state.value?.let { Json.stringify(rowAside(it)) }
        val wanted = (op["hr"] as? JsonString)?.value
        if (shown != wanted) return "aside lies the row ${shown ?: "of nothing"}, and in the classic app ${wanted ?: "none does"}"
        if (shown != null) kinds["a row that lies aside compared"] = (kinds["a row that lies aside compared"] ?: 0) + 1
        return null
    }

    /** As the stand-in page of the classic app has it (historyRows in tools/diff/classic.mjs). */
    private fun rowAside(row: RowAside, by: Double = row.by): JsonArray = JsonArray(listOf(
        JsonString(address(row.id.target)), JsonNumber(row.id.nth.toDouble()), JsonNumber(by), JsonBool.of(row.held),
    ))

    private fun address(target: HistoryTarget): String = when (target) {
        is HistoryTarget.Day -> "day:${target.day}"
        is HistoryTarget.OneExercise -> "ex:${target.day}:${target.exercise}"
        is HistoryTarget.WeightChange -> "wc:${target.day}:${target.exercise}"
    }

    /**
     * A finger or a mouse pulls at a row (pullRow in tools/diff/cases.mjs).
     * The answer says which row lay aside, and how far, after the press,
     * after every move and after the lift.
     *
     * While a row is pulled that lay aside before, the two do not agree and
     * are not meant to: here it goes on from where it rested, and the
     * classic app's jumps back under the finger. So the place it should have
     * here is worked out, and the answer holds the classic app's.
     */
    private fun pull(op: JsonObject): String {
        fun place(at: JsonValue): Pair<Double, Double> = (at as JsonArray).items.map { (it as JsonNumber).value }.let { (x, y) -> x to y }
        val swipe = history.swipe
        val id = RowId(target(text(op, "target")), number(op, "nth").toInt())
        val (fromX, fromY) = place(op["from"]!!)
        val before = swipe.state.value
        val layAside = before?.id == id
        val stood = ArrayList<JsonValue>()
        var way = 0.0
        fun note() {
            val now = swipe.state.value
            if (now != null && now.held && layAside) {
                agree(now.by == (Swipe.OPEN + way).coerceIn(0.0, Swipe.MOST)) { "a row that lay aside and was pulled by $way stands at ${now.by}" }
                stood += rowAside(now, by = way.coerceIn(0.0, Swipe.MOST))
            } else stood += now?.let(::rowAside) ?: JsonNull
        }
        swipe.down(id, fromX, fromY)
        note()
        var had = false
        for (point in (op["path"] as JsonArray).items) {
            if (point is JsonString) {
                history.redraw()
                if (had) reached += "the screen drawn again under a pull"
            } else {
                val (x, y) = place(point)
                way = x - fromX
                had = swipe.move(x, y)
                // A finger that has the row has it until it lifts, also when the screen is drawn again.
                agree(had || swipe.state.value?.held != true) { "a row is pulled by a finger that does not have it" }
            }
            note()
        }
        swipe.up()
        note()
        val now = swipe.state.value
        val whose = if (layAside) " that lay aside" else ""
        reached += when {
            !had -> "a pull that never got the row$whose"
            now?.id == id -> "a row$whose pulled and left aside"
            else -> "a row$whose pulled and gone back"
        }
        if (had && before != null && !layAside) reached += "a pull that put another row back"
        return Json.stringify(JsonArray(stood))
    }

    /** What the sheets show, of the things that are rare or that a rule of theirs turns on ([reached]). Asked of each sheet once, as it opens. */
    private fun noteWhatTheSheetShows(sheet: ExerciseSheet) {
        fun note(what: String, isSo: Boolean = true) { if (isSo) reached += "a sheet with $what" }
        note("reps", sheet.reps)
        note("times", !sheet.reps)
        note("a volume", sheet.totals.any { it.label == "kg total" })
        note("a weight and no volume", sheet.totals.any { it.label == "kg" })
        note("neither", sheet.totals.size == 2)
        note("sets that weighed differently", sheet.weight?.contains('–') == true)
        note("several times", sheet.times.contains(", "))
        note("no bars", sheet.bars.isEmpty())
        note("bars of one height", sheet.bars.count { !it.none } > 1 && sheet.bars.all { it.none || it.height == 100.0 })
        note("a climb", sheet.bars.any { it.height != null && it.height!! < 100 })
        note("a pair of months with no weight after one with", sheet.bars.isNotEmpty() && !sheet.bars.last().now)
        note("a name in Portuguese", Catalog.byId(sheet.exercise)?.pt != null)
        note("an exercise that is not in the catalog", !sheet.known)
        note("a time that is none", sheet.times.contains("NaN"))
        note("a bar whose height the page did not take", sheet.bars.any { !it.none && it.height == null })
    }

    /** Everything on the sheet, as readSheet of tools/diff/cases.mjs reads it from the classic app's. */
    private fun sheetPage(sheet: ExerciseSheet): JsonArray {
        val w = HistoryWords
        return JsonArray(
            listOf(thing("card", sheet.name, sheet.chip, "img/gen/${sheet.exercise}.webp", sheet.about, w.SAY_CLOSE_SHEET)) +
                sheet.totals.map { thing("total", it.value, it.label) } +
                thing("sets", w.LOGGED, sheet.sets, if (sheet.reps) w.REPS else "", sheet.weight.orEmpty(), sheet.times) +
                sheet.bars.map { thing("bar", it.month, it.value, if (it.none) "none" else it.height, it.now, it.title) } +
                thing("acts", w.OPEN_EXERCISE, w.SAY_DELETE_SETS),
        )
    }

    /** What lies over the screens, as the app counts it (App.kt). */
    private fun over(): List<Layer> = history.over() + player.over() + settings.questions.over()

    private fun openDayOf(page: HistoryPage?): DayRow? = ((page as? LogPage)?.list as? RecentDays)?.days?.firstOrNull { it.open != null }

    /**
     * A tap on a button of Settings, and what the case says came of it: the
     * question's answer, the file that was chosen, what the clipboard did.
     * Gives back what left the app, as tapSettings of tools/diff/cases.mjs
     * does.
     */
    private fun tapSettings(act: String, op: JsonObject): String? {
        files.out.clear()
        clipboard.holds = null
        clipboard.takes = (op["board"] as? JsonString)?.value != "refuses"
        val work = settings.work.value
        when (act) {
            "export" -> settings.export()
            "import" -> settings.import()
            "reset-weights" -> settings.resetWeights()
            "reset" -> settings.reset()
            "theme-set" -> settings.choose(text(op, "to"))
            "sync-code" -> settings.toggleCode()
            "sync-code-copy" -> settings.copyCode()
            "sync-connect" -> {
                if (op["absent"] == null && op["off"] == null) withACode = "exsync1:" in text(op, "typed")
                settings.connect(text(op, "typed"))
            }
            "sync-now" -> settings.syncNow()
            else -> settings.disconnect()
        }
        val question = settings.questions.state.value
        // A button that is not on the page, or that is at work already. The tap is made here all the same, and nothing may come of it.
        if (op["absent"] != null || op["off"] != null) {
            agree(files.out.isEmpty() && !files.open && question == null && clipboard.holds == null && network.sent.isEmpty() && settings.work.value == work) {
                "a tap on \"$act\", which ${if (op["off"] != null) "is at work" else "is not on the page"}, did something"
            }
            return null
        }
        agree(files.open == (act == "import")) { "a tap on \"$act\" " + if (files.open) "opened the list of files" else "opened no list of files" }
        agree((question != null) == ("yes" in op)) { "a tap on \"$act\" " + if (question != null) "asked \"${question.text}\"" else "asked nothing" }
        agree(question == null || settings.busy && over().last().name == "question") { "the question does not lie on top" }
        if (act == "import") {
            agree(settings.busy) { "a new build could start while a file is chosen" }
            val file = op["file"]
            val before = LinkedHashMap(storage.map)
            if (file is JsonString) files.choose(file.value) else files.chooseNone()
            if (said.lastOrNull()?.startsWith("Backup imported") == true) noteTheImport((file as JsonString).value, before)
        }
        if (question != null) if (op["yes"] == JsonBool.TRUE) settings.questions.yes() else settings.questions.no()
        // For as long as GitHub is asked for something that a tap has begun, and no longer. A new build waits for that.
        agree(settings.busy == (op["work"] != null)) { "Settings ${if (settings.busy) "stay busy" else "are not busy"} after \"$act\"" }
        noteWhatCameOfIt(act, op)
        return when (act) {
            "export" -> files.out.single().let { (name, text) -> DiffText.short(Json.stringify(JsonArray(listOf(JsonString(name), JsonString(text))))) }
            "sync-code", "sync-code-copy" -> clipboard.holds ?: "nothing"
            else -> question?.text
        }
    }

    /** What the classic app said came of a tap in Settings, for the count of what the cases reach ([reached]). */
    private fun noteWhatCameOfIt(act: String, op: JsonObject) {
        val said = (op["say"] as? JsonArray)?.items?.map { (it as JsonString).value }.orEmpty()
        fun note(what: String, holds: Boolean) { if (holds) reached += what }
        note("a backup that brought sets", said.any { it.startsWith("Backup imported") && !it.endsWith("no new sets") })
        note("a backup that brought one set", "Backup imported · 1 new set" in said)
        note("a backup that brought no set", "Backup imported · no new sets" in said)
        note("a damaged backup", "Import failed: This backup file is damaged" in said)
        note("a file that is no backup", "Import failed: Not an Exercises backup file" in said)
        note("a list of files that was closed", act == "import" && op["file"] !is JsonString)
        note("weight changes that were cleared", said.any { it.startsWith("Cleared ") })
        note("no weight change to clear", "Nothing to clear" in said)
        note("all data reset", "Data reset" in said)
        note("a question answered no", op["yes"] == JsonBool.FALSE)
        note("a setup code that was copied", said.any { it.startsWith("Setup code copied") })
        note("a setup code that could not be copied", said.any { it.startsWith("Clipboard unavailable") })
    }

    /**
     * Which of the rules of an import ([Store.importData]) a file met that
     * was taken in, for the count of what the cases reach ([reached]).
     */
    private fun noteTheImport(file: String, before: Map<String, String>) {
        fun note(what: String, holds: Boolean) { if (holds) reached += "an import with $what" }
        val data = Json.parse(file) as JsonObject
        fun mine(k: String): JsonValue? = before["exercises.$k"]?.let { try { Json.parse(it) } catch (e: JsonParseException) { null } }?.takeIf { it !== JsonNull }
        fun items(v: JsonValue?): List<JsonValue> = (v as? JsonArray)?.items.orEmpty()

        val here = items(mine("log")).map(Store::logKey).toSet()
        val there = items(data["log"]).map(Store::logKey).toSet()
        val goneHere = items(mine("deleted")).map { Js.str(it) }.toSet()
        val goneThere = items(data["deleted"]).map { Js.str(it) }.toSet()
        note("a set that both have", here.any { it in there })
        note("a set that is here and was deleted there", here.any { it in goneThere })
        note("a set that was deleted here", there.any { it !in here && it in goneHere && it !in goneThere })
        note("a set that the file itself has deleted", there.any { it !in here && it !in goneHere && it in goneThere })
        note("a deletion that comes along", goneThere.any { it !in here && it !in goneHere })
        // Whose file it is.
        note("a file that was made a while ago", (data["exported"] as? JsonString)?.let { it.value < Calendar.isoString(clock.now - 60_000) } == true)
        note("a file that shares no set with what is here", here.isNotEmpty() && there.isNotEmpty() && here.none { it in there })
        note("a file that leaves a part out", listOf("prefs", "log", "routine", "settings", "deleted", "wlog").any { it !in data })

        val changes = items(mine("wlog")).associateBy(Store::weightKey)
        for (e in items(data["wlog"])) {
            val ours = changes[Store.weightKey(e)] ?: continue
            val newer = Js.num(Js.prop(e, "t")).compareTo(Js.num(Js.prop(ours, "t")))
            fun kind(v: JsonValue) = if (Js.truthy(Js.prop(v, "deleted"))) "deletion" else "weight change"
            note((if (newer > 0) "a newer " else if (newer < 0) "an older " else "an equally old ") + kind(e) + " for a " + kind(ours), true)
        }
        for ((id, p) in Js.entries(data["prefs"]?.takeIf { it !== JsonNull } ?: JsonObject.EMPTY)) {
            val ours = (mine("prefs") as? JsonObject)?.get(id) ?: continue
            val newer = Js.num(Js.or(Js.prop(p, "_ts"), JsonNumber(0))).compareTo(Js.num(Js.or(Js.prop(ours, "_ts"), JsonNumber(0))))
            note((if (newer > 0) "newer" else if (newer < 0) "older" else "equally old") + " preferences", true)
        }
        for ((k, what) in listOf("settings" to "a theme", "routine" to "a place in the routine")) {
            if (data[k] is JsonObject) note(what + if (mine(k) == null) " for a gap" else " that is here already", true)
        }
    }

    /** The same as [noteWhatHistoryShows], for Settings. */
    private fun noteWhatSettingsShow(page: SettingsPage, note: (String, Boolean) -> Unit) {
        note("Settings", true)
        note("Settings with a single set logged", page.sets == "1 set")
        note("Settings with no set logged", page.sets == "0 sets")
        note("Settings with a mark in the number of sets", "," in page.sets)
        note("a theme that is none of the three", page.theme == null)
        when (val card = page.sync) {
            is NoSync -> error("Settings say that this build cannot sync, and it was handed a network")
            is SyncSetup -> note("Settings of a device that does not sync", true)
            is SyncStatus -> {
                note("Settings of a device that syncs", true)
                note("the setup code", card.code != null)
                note("a device that syncs with no other", card.devices.size == 1)
                note("no list of devices", card.devices.isEmpty())
                note("three devices and more", card.devices.size > 2)
                note("two devices of one name", card.devices.any { it.name.endsWith(" 2") })
                note("a list of devices without this one", card.devices.isNotEmpty() && card.devices.none { it.self })
                val agos = listOf(card.synced) + card.devices.map { it.seen }
                for (ago in listOf("never", "just now", " min ago", " h ago")) note("synced or seen: ${ago.trim()}", agos.any { it.endsWith(ago) })
                note("synced or seen on a day in figures", agos.any { '/' in it })
            }
        }
    }

    /** What came about on the History screen, of the things its cases are bent towards ([reached]). Asked of each page once, when it is drawn. */
    private fun noteWhatHistoryShows(page: HistoryPage) {
        fun note(what: String, there: Boolean = true) { if (there) reached += what }
        val log = when (page) {
            is EmptyHistory -> return note("nothing logged at all")
            is SettingsPage -> return noteWhatSettingsShow(page, ::note)
            is LogPage -> page
        }
        note("a weight total that is no number", log.added == "NaN")
        note("a weight total below zero", log.added.startsWith("-"))
        note("no streak", log.streak == 0)
        note("a streak of three days and more", log.streak >= 3)
        val today = clock.localDay(clock.now)
        val squares = log.weeks.flatMap { it.days }
        val counts = squares.filter { it.count > 0 }.map { it.day }
        note("a streak up to yesterday", !log.showsWeights && log.streak > 0 && today !in counts)
        note("no week at all", log.weeks.isEmpty())
        note("more than five weeks", log.weeks.size > 5)
        note("more than a year of weeks", log.weeks.size > 53)
        val counted = if (log.showsWeights) "weight changes" else "sets"
        note("the second colour for $counted", squares.any { it.level == 2 })
        note("the strongest colour for $counted", squares.any { it.level == 3 })
        note("something on a day to come", squares.any { it.future && it.count > 0 })
        note("a day that the heat map has twice or passes over", squares.zipWithNext().any { (a, b) -> Calendar.day(b.day) != next(a.day) })
        when (val list = log.list) {
            is RecentDays -> {
                note("a weight changed and no set logged", list.days.isEmpty())
                note("thirty days", list.days.size == HistoryEngine.MOST_DAYS)
                note("the first day beyond the list", list.days.isNotEmpty() && log.since != null && squares.any { it.count > 0 && it.day < list.days.last().day })
                note("Today", list.days.any { it.label == "Today" })
                note("Yesterday", list.days.any { it.label == "Yesterday" })
                note("a day that is no day", list.days.any { it.label == "Invalid Date" })
                note("a day with a volume", list.days.any { it.meta.endsWith(" kg") })
                note("a day with neither reps nor a volume", list.days.any { " · " !in it.meta })
                note("several séries on a day", list.days.any { it.chips.firstOrNull()?.startsWith("Séries ") == true })
                note("two chips and more on a closed day", list.days.any { it.open == null && it.chips.size > 1 })
                note("a day with no chip", list.days.any { it.chips.isEmpty() })
                note("reps that do not add up", list.days.any { day -> " reps" in day.meta && day.meta.substringAfter("· ").substringBefore(" reps").let { it != it.toDoubleOrNull()?.let(Js::str) } })
                val open = openDayOf(page) ?: return
                val sections = open.open!!
                val rows = sections.flatMap { it.exercises }
                note("an open day")
                note("an open day with a name above each group", sections.size > 1)
                note("an open day of one group with several exercises", sections.size == 1 && rows.size > 1)
                note("a range of reps", rows.any { "–" in it.detail.substringBefore(" reps") && " reps" in it.detail })
                note("a range of times", rows.any { "–" in it.detail && ":" in it.detail })
                note("reps and times of one exercise", rows.any { " reps" in it.detail && ":" in it.detail })
                note("an exercise that is not in the catalog", rows.any { Catalog.byId(it.exercise) == null })
                note("three bars and more of one exercise", rows.any { row -> row.bars.count { it.weight != null } >= 3 })
                note("a bar that is lower than another", rows.any { row -> row.bars.mapNotNull { it.height }.toSet().size > 1 })
                note("a bar at the least height", rows.any { row -> row.bars.any { it.height == 12.0 } })
                note("a bar whose height the page did not take", rows.any { row -> row.bars.any { it.weight != null && it.height == null } })
                note("an open day that is no day", open.label == "Invalid Date")
            }
            is WeightChanges -> {
                val rows = list.months.flatMap { it.changes }
                note("no weight change", rows.isEmpty())
                note("weight changes")
                note("weight changes of several months", list.months.size > 1)
                note("a weight that went down", rows.any { it.way == Way.DOWN })
                note("a weight that went nowhere", rows.any { it.way == Way.FLAT })
                note("a change that was edited", rows.any { it.id.target is HistoryTarget.WeightChange })
                note("a change that is read off the sets", rows.any { it.id.target is HistoryTarget.OneExercise })
                note("two changes with one address", rows.any { it.id.nth > 0 })
                for (ago in listOf("Today", "yesterday", "d ago", "w ago", "mo ago")) note("a change: $ago", rows.any { it.line.substringBefore(" · ").endsWith(ago) })
                note("a change on a day that is no day", rows.any { it.line.startsWith("NaN") } || list.months.any { it.title == "Invalid Date" })
            }
        }
    }

    private fun next(day: String): CalendarDay? = Calendar.day(day)?.let { Calendar.day(it.year.toDouble(), it.month - 1.0, it.day + 1.0) }

    /**
     * The viewer after a step: what it keeps between two events against the
     * classic app's `vw`, and what it shows against the classic app's page.
     */
    private fun viewerAgrees(name: String, op: JsonObject, wasOpen: Boolean, tapBefore: Long): String? {
        val viewer = player.viewer
        val kept = viewer.kept()
        val keeps = JsonArray(listOf(
            num(kept.s), num(kept.x), num(kept.y),
            JsonArray(kept.fingers.map { JsonArray(listOf(num(it.first), num(it.second))) }),
            kept.pinch?.let { JsonArray(it.map(::num)) } ?: JsonNull,
            kept.drag?.let { JsonArray(it.map(::num)) } ?: JsonNull,
            JsonNumber(kept.lastTap.toDouble()), flag(kept.moved),
        ))
        val wantKept = Json.parse(text(op, "vs"))
        if (!near(keeps, wantKept)) return "the viewer keeps ${Json.stringify(keeps)}\n  and the classic app's ${Json.stringify(wantKept)}"

        val state = viewer.state.value
        val shows = state?.let {
            JsonArray(listOf(
                JsonArray(listOf(JsonString("close"), JsonString(ViewerWords.SAY_CLOSE))),
                JsonArray(listOf(JsonString("figure"), JsonString(Catalog.imageFor(it.exercise.id)), JsonString(it.exercise.name))),
                JsonArray(listOf(JsonString("box"), num(it.width), num(it.height))),
                JsonArray(listOf(JsonString("at"), num(it.x), num(it.y), num(it.scale))),
                JsonArray(listOf(JsonString("zoomed"), flag(it.zoomed))),
                // Where that puts the figure in the window: left, top, width, height.
                JsonArray(listOf(
                    JsonString("rect"),
                    num(windowW / 2 + it.x - it.width * it.scale / 2), num(windowH / 2 + it.y - it.height * it.scale / 2),
                    num(it.width * it.scale), num(it.height * it.scale),
                )),
            ))
        }
        val wantShown = (op["vv"] as? JsonString)?.let { Json.parse(it.value) }
        if (shows == null || wantShown == null) {
            if (shows != null || wantShown != null) {
                return "the viewer shows ${shows?.let(Json::stringify) ?: "nothing, it is closed"}\n  and the classic app's ${wantShown?.let(Json::stringify) ?: "nothing, it is closed"}"
            }
        } else if (!near(shows, wantShown)) {
            return "the viewer shows ${Json.stringify(shows)}\n  and the classic app's ${Json.stringify(wantShown)}"
        }

        if (state != null) {
            views++
            if (state.zoomed) {
                zoomedViews++
                reached += "zoomed"
                if (state.scale >= Viewer.MAX_ZOOM - 1e-9) reached += "at the most"
                // The figure has been pushed as far as it goes: its edge stands on the window's.
                val left = windowW / 2 + state.x - state.width * state.scale / 2
                val top = windowH / 2 + state.y - state.height * state.scale / 2
                if (state.width * state.scale > windowW + 1 && (abs(left) < 1e-6 || abs(left + state.width * state.scale - windowW) < 1e-6)) reached += "an edge at the window's edge"
                if (state.height * state.scale > windowH + 1 && (abs(top) < 1e-6 || abs(top + state.height * state.scale - windowH) < 1e-6)) reached += "an edge at the window's edge"
            }
        }
        if (kept.fingers.size >= 3) reached += "three fingers"
        if (kept.s.isNaN() || kept.x.isNaN()) reached += "no number"
        // What the fingers did. A double tap is the one thing that makes the viewer forget its last tap.
        if (name == "v" && tapBefore != 0L && kept.lastTap == 0L) reached += "a double tap"
        if (name == "v" && text(op, "act") == "move" && state != null) {
            if (kept.fingers.size == 2 && kept.pinch != null) {
                reached += "a pinch"
                if (kept.s == Viewer.MAX_ZOOM) reached += "a pinch at the most"
            }
            if (kept.fingers.size == 1 && kept.drag != null && state.zoomed) reached += "a drag"
        }
        if (wasOpen && state == null) {
            // Closed with a finger still down, which goes on sending what it does.
            if (kept.fingers.isNotEmpty()) reached += "closed under a finger"
            if (kept.fingers.isNotEmpty() && name == "key") reached += "Escape under a finger"
            // Closed by nothing but time: the wait after a single tap ran out before this step.
            val byItself = name != "key" && !(name == "v" && text(op, "act") == "close") && name != "load"
            if (byItself) reached += "closed by the wait"
        }
        return null
    }

    /** A number as the cases write it: one that is none by its name. */
    private fun num(n: Double): JsonValue = if (n.isFinite()) JsonNumber(n) else JsonString(Js.str(n))

    /** The same, where numbers may differ by a millionth: see the top of this class. */
    private fun near(a: JsonValue, b: JsonValue): Boolean = when {
        a is JsonNumber && b is JsonNumber -> a.value == b.value || abs(a.value - b.value) <= 1e-6
        a is JsonString && b is JsonString -> a.value == b.value
        a is JsonArray && b is JsonArray -> a.items.size == b.items.size && a.items.indices.all { near(a.items[it], b.items[it]) }
        else -> a === JsonNull && b === JsonNull
    }

    /**
     * A page is opened. For a case on the whole app that is the app itself,
     * as it is after the cutover: on the classic app's own keys, and with
     * everything put together as it is there.
     */
    private fun load() {
        if (!wholeApp) {
            store = Store(storage, clock, device)
            store.init()
            sync = Sync(store, clock)
            return
        }
        // A page that is opened again says nothing of what the page before had to say, and hears no answer to what that page has asked.
        if (network.leave()) reached += "a page opened again while GitHub is asked"
        val app = App(storage, clock, device, fx.effects, fx.effects, trail, files = files, clipboard = clipboard, network = network, stage = Stage.LIVE)
        app.toast.heard = { said += it.text; undo = it.undo }
        store = app.store
        sync = Sync(store, clock)
        rules = app.rules
        player = app.player
        player.viewer.window(windowW, windowH)
        routine = app.routine
        theme = app.theme
        gist = app.sync
        settings = app.settings
        history = app.history
        screens = app.screens
        scroll = ScrollMemory(screens, 0.0)
        grid = app.grid
        wayBack = app.wayBack
        trail.went = { wayBack.went() }
        if (syncCase) {
            val changed = store.onChange
            store.onChange = {
                changed()
                dueAfter = "a change"
            }
            dueAfter = "a start"
        }
    }

    /**
     * Back is v2's own, and the classic app has nothing to hold it to. What
     * has to be true after every step all the same: once the browser has
     * walked where it was asked to, it stands on an entry that is as deep
     * as the app, and its walking has closed nothing and left the app
     * nowhere. A browser walks within a moment, so here it has walked before
     * the next thing happens ([ticks], [step]); a walk that is still to come
     * when something else happens is held by WayBackTest.
     */
    private fun trailAgrees(): String? {
        val open = over().map { it.name }
        trail.land()
        val after = over().map { it.name }
        if (after != open) return "the browser's walk back closed something: on top were $open, and now $after"
        if (trail.left) return "the browser was walked back past the entry the page began on"
        if (trail.depth() != open.size) return "the browser stands on an entry that says ${trail.depth()}, and on top are $open"
        for (asked in trail.log) {
            val kind = when (asked.substringBefore(' ')) {
                "push" -> "an entry for what came on"
                "go" -> "a walk back over what went"
                else -> "an entry written over at a start"
            }
            kinds[kind] = (kinds[kind] ?: 0) + 1
        }
        trail.log.clear()
        return null
    }

    /**
     * What the classic app did, with the one sound that is v2's own put in
     * where it belongs: Done was taken and the list goes on. Done is the one
     * thing in the classic app that vibrates for 30 ms, and after the last
     * exercise of a list its chime follows at once. So every step of every
     * case holds the note to sounding there, and nowhere else.
     */
    private fun withTheNoteAtDone(classic: List<String>): List<String> {
        val whole = "chime " + PlayerEngine.LIST_DONE.joinToString(" ")
        return classic.flatMapIndexed { i, effect ->
            if (effect == "vibrate 30" && classic.getOrNull(i + 1) != whole) listOf(effect, "chime " + PlayerEngine.DONE.joinToString(" ")) else listOf(effect)
        }
    }

    private fun ticks(op: JsonObject, list: String) {
        val from = number(op, "t0").toLong()
        for (tick in list.split(',')) {
            trail.land()
            clock.now = from + tick.substring(1).toLong()
            when (tick[0]) {
                'r' -> routine.tick()
                'p' -> player.tick()
                // A sync that nobody asked for begins. It was due by now, or it would not begin.
                's' -> {
                    agree(gist.dueAt.value != null) { "a sync begins by itself in the classic app, and in the core none is due" }
                    gist.tick()
                    agree(gist.dueAt.value == null) { "a sync that is due did not begin" }
                    reached += "a sync after $dueAfter"
                }
                // 300 ms after a tap on the viewer: the classic app's timer, which looks whether that tap was a single one.
                'v' -> {
                    val waited = player.viewer.state.value?.settlesAt != null
                    player.viewer.tick()
                    // The tap was a single one and the viewer stays all the same: the figure is zoomed.
                    if (waited && player.viewer.state.value != null) reached += "a wait that ended on a zoomed figure"
                }
                // The long press on the weight ran out. The device buzzes and the keypad opens, and is answered as the case
                // answered the browser's question.
                't' -> {
                    player.askForWeight()
                    asked = player.keypad.state.value
                    asked?.let { answer(it, (op["input"] as? JsonString)?.value) }
                }
                else -> error("no tick called $tick")
            }
        }
    }

    /**
     * Answers the keypad with what the case typed into the browser's
     * question, and by the keypad's own keys wherever they can make that
     * text: then what OK stores has to be what the classic app stored. A
     * text that no key makes ("1e3", " 72.5kg", four digits) is handed over
     * as it is, as the classic app took it from the browser.
     *
     * The keypad may write a number in its own way: "0.5" where ".5" was
     * typed, "7" for "07". The classic app has to read the same number from
     * what was typed, or the case fails here. One text is left out by the
     * generator for that reason, a point with nothing around it: the keypad
     * shows "0." for it and stores 0, and the classic app takes "." for no
     * number.
     */
    private fun answer(asked: KeypadState, input: String?) {
        val keypad = player.keypad
        val kind = when {
            input == null -> {
                keypad.cancel()
                "waved away"
            }
            // OK at once: the answer is the text that the question started from.
            input == asked.text -> {
                keypad.enter()
                "OK at once"
            }
            input.isEmpty() -> {
                itsOwnTicks(1) { keypad.erase() }
                keypad.touched()
                keypad.enter()
                "all erased"
            }
            input.fold<String?>("") { typed, key -> typed?.let { Keypad.after(it, key) } } != null -> {
                // Each key as a finger presses it: down, which types, and up, which is the touch that a browser counts.
                itsOwnTicks(input.length) {
                    input.forEach {
                        agree(keypad.key(it)) { "the keypad did not take '$it' of \"$input\"" }
                        keypad.touched()
                    }
                }
                keypad.enter()
                "key by key"
            }
            else -> {
                keypad.answer(input)
                "as a text that no key makes"
            }
        }
        agree(keypad.state.value == null) { "the keypad is still open after its answer" }
        kinds["typed $kind"] = (kinds["typed $kind"] ?: 0) + 1
    }

    /** The keypad's keys tick, each once. The classic app's question has no keys, so those ticks are no part of what the two are compared by. */
    private fun itsOwnTicks(keys: Int, type: () -> Unit) {
        val before = fx.log.size
        type()
        val ticks = fx.log.subList(before, fx.log.size)
        agree(ticks == List(keys) { "vibrate 8" }) { "$keys keys of the keypad made the device do $ticks" }
        ticks.clear()
    }

    /** Does the step. Returns what the step answers, as the text the case holds for it. */
    private fun act(i: Int, name: String, op: JsonObject): String? {
        when (name) {
            "load" -> load()

            // ————— the data functions —————
            "logSets" -> store.logSets(op["entry"] as JsonObject, number(op, "n"))
            "deleteEntries" -> {
                val gone = store.deleteEntries(matching(op["d"], op["ex"]))
                removed[i] = gone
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
                removed[i] = gone
                return DiffText.short(Json.stringify(JsonArray(gone)))
            }
            "clearWeightChanges" -> return store.clearWeightChanges().toString()
            "restoreWeightChanges" -> store.restoreWeightChanges(listOf(op))
            "getPref" -> return DiffText.short(Json.stringify(store.pref(text(op, "ex"))))
            "setPref" -> store.setPref(text(op, "ex"), op["patch"] as JsonObject)
            "device" -> return Json.stringify(store.device())
            "export" -> return DiffText.short(store.exportData())
            "import" -> {
                val before = LinkedHashMap(storage.map)
                return store.importData(text(op, "text")).toString().also { noteTheImport(text(op, "text"), before) }
            }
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
            "zone" -> clock.zone = zone(text(op, "zone"))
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
                "zoom" -> {
                    player.zoom()
                    // How large the picture is by itself, which a screen learns when the picture has arrived.
                    (op["nat"] as? JsonArray)?.let { player.viewer.figure((it.items[0] as JsonNumber).value, (it.items[1] as JsonNumber).value) }
                }
                else -> error("the player has no button called $act")
            }
            // ————— the image viewer —————
            // A step marked "absent" came when the viewer had closed by itself a moment before. It is made here all the same, and nothing may come of it.
            "v" -> {
                val viewer = player.viewer
                val x = number(op, "x")
                val y = number(op, "y")
                when (val act = text(op, "act")) {
                    "down" -> viewer.down(number(op, "f").toLong(), x, y)
                    "move" -> viewer.move(number(op, "f").toLong(), x, y)
                    // A finger that lifts and one that the device takes away are the same to the viewer.
                    "up", "cancel" -> viewer.up(number(op, "f").toLong(), x, y)
                    "wheel" -> viewer.wheel(number(op, "ctrl") == 1.0, number(op, "dy"), x, y)
                    // A tap on the cross. A screen sends the viewer nothing else of that finger.
                    "close" -> viewer.close()
                    else -> error("the viewer hears of nothing called $act")
                }
            }
            "key" -> {
                check(text(op, "key") == "Escape") { "the only key of the cases is Escape" }
                // As the app does it (App.kt).
                player.viewer.escape() || history.closeSheet()
            }
            "resize" -> {
                windowW = number(op, "w")
                windowH = number(op, "h")
                player.viewer.window(windowW, windowH)
            }
            // A step marked "absent" is a tap on a button that had gone by the time the finger came: the last hold of a
            // série had ended a moment before. It is not made here. The engine's functions are the classic app's one
            // function behind its buttons, which takes a call whatever the page shows, and the cases that call it
            // with no button hold them to that.
            "r" -> if (op["absent"] == null) when (val act = text(op, "act")) {
                "start" -> routine.start(text(op, "s"))
                "resume" -> routine.resume(text(op, "s"))
                "playpause" -> routine.playPause()
                "skip" -> routine.skip()
                "back" -> routine.back()
                "exit" -> routine.exit()
                "overview" -> routine.overview()
                else -> error("the routine has no button called $act")
            }
            // As the app does it (App.kt).
            "vis" -> if (text(op, "state") == "hidden") {
                if (syncCase) gist.away()
                routine.background()
            } else {
                if (syncCase) {
                    val before = gist.dueAt.value
                    gist.back()
                    if (gist.dueAt.value != before) dueAfter = "a return"
                }
                routine.foreground()
            }
            // An answer from GitHub, or that none comes.
            "answer" -> network.answer((op["n"] as? JsonNumber)?.value?.toInt() ?: 0, op["status"]?.let { Answer((it as JsonNumber).value.toInt(), text(op, "text")) })
            "pagehide" -> routine.background()

            // ————— the History screen —————
            // A step marked "absent" is a tap on what the classic app was not showing. It is made here all the same, and nothing may
            // come of it, unless the core shows more than the classic app does ([covered]). A delete that is absent is not made: the
            // function behind the button takes a call whatever the screen shows, as the classic app's does.
            "h" -> when (val act = text(op, "act")) {
                "day" -> if (op["absent"] == null || !covered) history.toggleDay(text(op, "d"))
                "weights" -> if (op["absent"] == null || !covered) history.toggleWeights()
                // The screen puts the page to its top, where the classic app does.
                "gear" -> if ((op["absent"] == null || !covered) && history.openSettings()) scroll.scrolled(0.0)
                "back" -> if ((op["absent"] == null || !covered) && history.closeSettings()) scroll.scrolled(0.0)
                "row" -> if (op["absent"] == null || !covered) text(op, "r").let { history.openSheet(it.substringBefore('|'), it.substringAfter('|')) }
                "del" -> if (op["absent"] == null) delete(i, op)
                // On nothing, or on a row that opens nothing.
                "beside" -> if (op["absent"] == null) history.swipe.tap(op["target"]?.let { target((it as JsonString).value) })
                "swipe" -> if (op["absent"] == null) return pull(op)
                // The tap that the classic app swallows after a finger's pull. Nothing here swallows one, so there is none to make.
                "lost" -> reached += "a tap that the classic app swallowed"
                // The buttons of Settings.
                "export", "import", "reset-weights", "reset", "theme-set", "sync-code", "sync-code-copy", "sync-connect", "sync-now", "sync-off" ->
                    if (op["absent"] == null || !covered) return tapSettings(act, op)
                // The sheet of an exercise: its cross and a tap beside its card, which are one to the core, a tap on the card itself, its two buttons.
                "sclose", "sbeside" -> history.closeSheet()
                "scard" -> {}
                "sopen" -> {
                    history.openExercise()
                    return player.state.value?.let { DiffText.short(Json.stringify(JsonArray(it.list.map(::JsonString)))) + "@" + it.index }
                }
                "sdel" -> {
                    history.deleteSheet()
                    undo?.let { undos[i] = it }
                }
                else -> error("the History screen has nothing called $act")
            }
            "del" -> delete(i, op)
            "undo" -> undos.getValue(number(op, "from").toInt())()

            // ————— the screens —————
            // A step marked "absent" is a tap on what the classic app was not showing. It is made here all the same, and nothing may come of it.
            "tab" -> screens.show(text(op, "name"))
            "scroll" -> {
                scroll.scrolled(number(op, "y"))
                history.swipe.scrolled()
            }
            "theme" -> when (val to = op["to"]) {
                // The button. The classic app's toast says "undefined" where it found no theme to go on to.
                null -> {
                    history.swipe.tap(null)
                    return theme.next() ?: "undefined"
                }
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

    /** The delete button of a row. */
    private fun delete(i: Int, op: JsonObject) {
        history.delete(target(text(op, "target")))
        undo?.let { undos[i] = it }
    }

    /** What a row is about, by the address that the classic app gives it: "day:<day>", "ex:<day>:<exercise>", or "wc:<day>:<exercise>" for a weight change. */
    private fun target(address: String): HistoryTarget {
        val (kind, day) = address.split(':')
        val exercise = address.split(':').getOrNull(2)
        return when (kind) {
            "day" -> HistoryTarget.Day(day)
            "ex" -> HistoryTarget.OneExercise(day, exercise!!)
            "wc" -> HistoryTarget.WeightChange(day, exercise!!)
            else -> error("nothing on the History screen has an address like $address")
        }
    }

    /** `e => e.d === d && e.ex === ex`, or the day alone. */
    private fun matching(d: JsonValue?, ex: JsonValue?): (JsonValue) -> Boolean = { e ->
        Js.strictEquals(Js.prop(e, "d"), d) && (ex == null || Js.strictEquals(Js.prop(e, "ex"), ex))
    }

    /** The list a restore is given: what an earlier delete returned, a list written out, or nothing. */
    private fun listOf(op: JsonObject): List<JsonValue>? {
        (op["from"] as? JsonNumber)?.let { return removed.getValue(it.value.toInt()) }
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

    /** A short list of a thing on a page: text as it is, yes and no as 1 and 0, a number, and null for none. */
    private fun thing(vararg parts: Any?): JsonArray = JsonArray(parts.map {
        when (it) {
            null -> JsonNull
            is String -> JsonString(it)
            is Boolean -> flag(it)
            is Int -> JsonNumber(it.toDouble())
            is Double -> JsonNumber(it)
            else -> error("a page holds no $it")
        }
    })

    /**
     * Everything on the Routine screen in the order it stands there, as
     * readRoutine of tools/diff/cases.mjs reads it from the classic app's
     * page.
     */
    private fun routinePage(page: RoutinePage): JsonArray {
        val things = ArrayList<JsonValue>()
        val w = RoutineWords
        when (page) {
            is OverviewPage -> {
                things += thing("head", page.name, page.total)
                things += thing("tagline", page.tagline)
                things += thing("cycle", page.cycleHolds, page.cycleOf, page.cycleLeft)
                for (width in page.segments) things += thing("seg", width)
                for (card in page.cards) {
                    things += thing("card", card.series.id, card.title, card.blocks, card.meta, card.finished)
                    things += thing("bar", card.bar)
                    things += thing("status", card.status, card.finished)
                    things += thing("act", if (card.resumes) "resume" else "start", card.series.id, card.action, card.finished)
                }
                things += thing("src", w.SOURCE)
            }
            is SeriesPage -> {
                things += thing("slot", page.slot)
                things += thing("left", page.left)
                things += thing("figure", Catalog.imageFor(page.exercise.id))
                things += thing("bar", page.bar)
                things += thing("name", page.exercise.name)
                page.side?.let { things += thing("side", it) }
                things += thing("cue", page.exercise.cue.orEmpty())
                // The classic app moves the ring's dash along by a length, on a circle of radius 78.
                things += thing("ring", page.ring?.let { RING * it })
                things += thing("clock", page.clock)
                things += thing("phase", page.phase, page.resting)
                things += thing("next", w.UP_NEXT, page.holdsLeft)
                for (item in page.rail) things += thing("rail", Catalog.imageFor(item.exercise.id), item.label, item.side.orEmpty(), item.now)
            }
            is DonePage -> {
                things += thing("title", w.DONE)
                things += thing("line", page.line)
                page.next?.let { things += thing("act", "start", it.id, page.nextWord, false) }
                things += thing("act", "overview", "", w.BACK_TO_OVERVIEW, page.next != null)
            }
        }
        return JsonArray(things)
    }

    /**
     * Everything on the History screen in the order it stands there, as
     * readHistory of tools/diff/cases.mjs reads it from the classic app's
     * page.
     */
    private fun historyPage(page: HistoryPage): JsonArray {
        val things = ArrayList<JsonValue>()
        val w = HistoryWords
        if (page is SettingsPage) return settingsPage(page)
        things += thing("head", w.TITLE, w.SAY_THEME, w.SAY_SETTINGS)
        if (page !is LogPage) return JsonArray(things + thing("nothing", w.NOTHING, w.NOTHING_TAP, w.DONE, w.NOTHING_OR))

        things += thing("tile", page.added, w.WEIGHTS_TILE, page.showsWeights)
        things += thing("tile", page.streak.toString(), w.STREAK_TILE)
        things += thing("tile", page.sessions.toString(), w.SESSIONS_TILE)
        things += thing("heat", page.since?.let { w.SINCE + it } ?: w.LAST_WEEKS, w.LESS, w.MORE, *w.WEEKDAYS.toTypedArray())
        for (week in page.weeks) things += JsonArray(listOf<JsonValue>(JsonString("week"), JsonString(week.label.orEmpty())) + week.days.map { thing(it.level, it.future, it.title) })
        when (val list = page.list) {
            is RecentDays -> {
                things += thing("lab", w.RECENT)
                for (day in list.days) {
                    things += JsonArray(listOf(
                        JsonString("day"), JsonString(day.day), JsonString(day.label), JsonString(day.meta), JsonArray(day.chips.map(::JsonString)), flag(day.open != null),
                    ))
                    for (section in day.open.orEmpty()) {
                        section.label?.let { things += thing("xhead", it) }
                        for (e in section.exercises) {
                            things += JsonArray(listOf(
                                JsonString("ex"), JsonString(e.day), JsonString(e.exercise), JsonString(e.name), JsonString(e.detail),
                                JsonArray(e.bars.map { thing(if (it.weight == null) "none" else it.height, it.title) }), JsonString(e.weight.orEmpty()),
                            ))
                        }
                    }
                }
                if (list.days.isEmpty()) things += thing("none", w.NO_SETS_TAP, w.DONE, w.NO_SETS_TO_START)
            }
            is WeightChanges -> {
                things += thing("lab", w.WEIGHT_CHANGES)
                for (month in list.months) {
                    things += thing("month", month.title)
                    for (c in month.changes) {
                        val (kind, day, exercise) = when (val t = c.id.target) {
                            is HistoryTarget.Day -> error("a weight change that would delete a day")
                            is HistoryTarget.OneExercise -> Triple("ex", t.day, t.exercise)
                            is HistoryTarget.WeightChange -> Triple("wc", t.day, t.exercise)
                        }
                        things += thing("change", kind, day, exercise, c.name, c.line, c.change, c.way.name.lowercase(), c.delta)
                    }
                }
                if (list.months.isEmpty()) things += thing("none", w.NO_CHANGES)
            }
        }
        return JsonArray(things)
    }

    /**
     * Everything in Settings, as readSettings of tools/diff/cases.mjs reads
     * it from the classic app's page. What stands under "About" is not among
     * it, but for that name: there each app speaks of itself.
     */
    private fun settingsPage(page: SettingsPage): JsonArray {
        val w = SettingsWords
        val things = ArrayList<JsonValue>()
        fun button(act: String, text: String) = thing("button", act, text)
        things += thing("settings", w.SAY_BACK, w.TITLE)
        things += thing("lab", w.SYNC)
        when (val card = page.sync) {
            is NoSync -> things += thing("no sync")
            is SyncSetup -> {
                // The classic app has no such thing: it never lies beside another.
                if (card.classicSyncs) things += button("join", w.JOIN)
                w.STEPS.forEachIndexed { i, pieces -> things += JsonArray(listOf(JsonString("step"), JsonString("${i + 1}")) + pieces.map(::JsonString)) }
                things += thing("field", w.ASKS_FOR)
                things += button("sync-connect", w.CONNECT)
                things += thing("fine", w.WHERE_IT_GOES)
            }
            is SyncStatus -> {
                things += thing("synced", w.SYNCED + card.synced)
                if (card.devices.isNotEmpty()) things += thing("devices", card.devices.joinToString(" · ") { it.name }, card.devices.joinToString("\n") { it.title })
                things += thing("note", w.GIST, card.gist, w.GIST_HOLDS)
                things += button("sync-now", w.SYNC_NOW)
                things += thing("button", "sync-code", if (card.code != null) w.HIDE_CODE else w.SHOW_CODE, card.code != null)
                things += button("sync-off", w.DISCONNECT)
                card.code?.let {
                    things += thing("code", w.CODE_HELP, it)
                    things += button("sync-code-copy", w.COPY)
                }
                things += thing("fine", w.CODE_CARE)
            }
        }
        things += thing("lab", w.YOUR_DATA)
        for ((act, row) in listOf("export" to w.EXPORT, "import" to w.IMPORT, "reset-weights" to w.RESET_WEIGHTS, "reset" to w.RESET)) {
            things += thing("row", act, row.title, row.help, if (act == "export") page.sets else "", row.danger)
        }
        things += thing("lab", w.APPEARANCE)
        things += JsonArray(listOf<JsonValue>(JsonString("themes"), JsonString(w.SAY_THEMES)) + w.THEMES.map { (theme, name) -> thing(theme, name, theme == page.theme) })
        things += thing("lab", w.ABOUT)
        return JsonArray(things)
    }

    /** How long the classic app's ring is: a circle of radius 78. */
    private val RING = 2 * PI * 78

    /** The bar at the foot of the screen, as readBar of tools/diff/cases.mjs reads it from the classic app's page. */
    private fun barOnThePage(): JsonArray {
        val w = RoutineWords
        return when (val bar = screens.bar()) {
            is TabsBar -> JsonArray(listOf<JsonValue>(JsonString("tabs"), JsonString(bar.says)) + bar.tabs.map { thing(it.id, it.label, it.on) })
            is TransportBar -> JsonArray(listOf(
                JsonString("transport"), JsonString(bar.says),
                thing("back", w.SAY_PREVIOUS), thing("playpause", bar.playPause, bar.running), thing("skip", w.SAY_SKIP), thing("exit", w.END),
            ))
        }
    }

    /** The tab, the category and sub-group, where the view on screen stands, and what is remembered of other views and categories. */
    private fun screensSummary(): String {
        val s = screens.state.value
        val scrolled = scroll.remembered.entries.filter { it.value != 0.0 }.sortedBy { it.key }.joinToString(",") { it.key + "=" + Js.str(it.value) }
        val groups = screens.remembered.entries.filter { it.value != Screens.ALL }.sortedBy { it.key }.joinToString(",") { it.key + "=" + it.value }
        return listOf(s.tab, s.category, s.group, Js.str(scroll.position), DiffText.short(scrolled), groups).joinToString("|")
    }

    /** A time zone of the cases, with every turn of its clocks. The generator writes them down, because not every target has a calendar of the world's zones. */
    private fun zone(name: String): FakeZone = zones[name] ?: error("the fixture holds no time zone called $name")

    private companion object {
        /** What tools/diff/cases.mjs writes for the message about a file that is no JSON. */
        const val NO_JSON = "Import failed: (the browser's own words)"
        // tools/diff/classic.mjs
        const val NO_ANSWER = "(the browser's own words: no answer)"
        const val NOT_READ = "(the browser's own words: it cannot read the answer)"

        val zones: Map<String, FakeZone> by lazy { DiffFixture.zones.associate(FakeZone::read) }
    }

    private fun text(o: JsonObject, key: String): String = (o[key] as? JsonString)?.value ?: error("the case has no text \"$key\" here")
    private fun number(o: JsonObject, key: String): Double = (o[key] as? JsonNumber)?.value ?: error("the case has no number \"$key\" here")
}
