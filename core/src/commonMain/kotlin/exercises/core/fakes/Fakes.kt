package exercises.core.fakes

import exercises.core.Answer
import exercises.core.Calendar
import exercises.core.CalendarDay
import exercises.core.Clipboard
import exercises.core.Clock
import exercises.core.DeviceIdentity
import exercises.core.Effects
import exercises.core.GistSync
import exercises.core.Haptics
import exercises.core.Host
import exercises.core.Look
import exercises.core.Network
import exercises.core.Note
import exercises.core.PageHistory
import exercises.core.Request
import exercises.core.Sound
import exercises.core.Storage
import exercises.core.StorageException
import exercises.core.UserFiles
import exercises.core.WakeLock
import exercises.core.json.Js
import exercises.core.json.Json
import exercises.core.json.JsonArray
import exercises.core.json.JsonObject

/**
 * Stand-ins for the ports, for tests of the core and of anything built on it.
 * They are part of the core so that every module tests against the same ones.
 * A release build drops them, because nothing in the app refers to them.
 */

/**
 * A clock that stands still until it is told the time. Its days are those of
 * a fixed offset from UTC, or of a [zone] whose clocks are put forward and
 * back.
 */
class FakeClock(var now: Long = 0, var offsetMinutes: Int = 0, var zone: FakeZone? = null) : Clock {
    override fun nowMs(): Long = now

    override fun localDay(ms: Long): String = Calendar.dayString((ms + eastAt(ms)).floorDiv(Calendar.DAY_MS))

    override fun localTime(ms: Long): String {
        val minutes = (ms + eastAt(ms)).mod(Calendar.DAY_MS) / 60_000
        return "${minutes / 60}:${(minutes % 60).toString().padStart(2, '0')}"
    }

    override fun midnight(day: CalendarDay): Long {
        val local = Calendar.dayOfDate(day.year.toLong(), day.month, day.day.toLong()) * Calendar.DAY_MS
        return zone?.momentOf(local) ?: (local - offsetMinutes * 60_000L)
    }

    private fun eastAt(ms: Long): Long = zone?.eastAt(ms) ?: (offsetMinutes * 60_000L)

    fun advance(ms: Long) {
        now += ms
    }
}

/**
 * A time zone: how many milliseconds its clocks are ahead of UTC, at first
 * and from each moment on at which that changed.
 */
class FakeZone(private val first: Long, private val turns: List<Pair<Long, Long>>) {
    fun eastAt(ms: Long): Long = turns.lastOrNull { it.first <= ms }?.second ?: first

    /**
     * The moment at which the clocks read this, in milliseconds as if they
     * were UTC's. JavaScript's rule, where they read it twice or never: it
     * is what the clocks as they were before the turn make of it.
     */
    fun momentOf(local: Long): Long {
        var east = first
        for ((at, next) in turns) {
            // Read before this turn, or passed over by it.
            if (local - east < at || local - next < at) return local - east
            east = next
        }
        return local - east
    }

    companion object {
        /** From a line of the table that tools/diff-gen.mjs writes for its cases: a name, the first offset, and "moment:offset" for each turn. */
        fun read(line: String): Pair<String, FakeZone> {
            val fields = line.split('\t')
            return fields[0] to FakeZone(fields[1].toLong(), fields.drop(2).map { it.substringBefore(':').toLong() to it.substringAfter(':').toLong() })
        }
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

/** The user's files: what went out is kept, and the list to choose from stays open until a test chooses. */
class FakeFiles : UserFiles {
    /** Every file that went out, each as its name and its text. */
    val out = ArrayList<Pair<String, String>>()

    /** The folder in which the device says it puts a file. Null for a browser, which does not say. */
    var folder: String? = null

    /** Why nothing goes out, or null: it does. */
    var refuses: String? = null

    private class Asked(val chosen: (String) -> Unit, val none: () -> Unit, val failed: (String) -> Unit)

    private var asked: Asked? = null

    /** The list of files is open. */
    val open: Boolean get() = asked != null

    override fun save(name: String, text: String, saved: (path: String?) -> Unit, failed: (why: String) -> Unit) {
        refuses?.let { return failed(it) }
        out += name to text
        saved(folder?.let { "$it/$name" })
    }

    override fun choose(chosen: (text: String) -> Unit, none: () -> Unit, failed: (why: String) -> Unit) {
        asked = Asked(chosen, none, failed)
    }

    private fun answered(): Asked = (asked ?: error("no list of files is open")).also { asked = null }

    /** The user chooses a file that holds this. */
    fun choose(text: String) = answered().chosen(text)

    /** The user closes the list, and has chosen none. */
    fun chooseNone() = answered().none()

    /** The user chooses a file that cannot be read. */
    fun chooseUnreadable(why: String) = answered().failed(why)
}

class FakeClipboard : Clipboard {
    /** What lies on it. */
    var holds: String? = null

    /** Whether it takes what it is given. */
    var takes = true

    override fun copy(text: String, done: (copied: Boolean) -> Unit) {
        if (takes) holds = text
        done(takes)
    }
}

/**
 * GitHub, as far as sync knows it: the gists of one account. A request waits
 * until a test has it answered, as GitHub would ([answer]) or otherwise
 * ([say], [lose]). Several devices can ask the same one.
 */
class FakeGitHub(private val token: String = "ghp_notARealToken") : Network {
    private class Asked(val request: Request, val answered: (Answer?) -> Unit)

    private val asked = ArrayList<Asked>()
    private var made = 0

    /** The text of the shared file in each gist, by the gist's name. Null for a gist that holds another file. */
    val gists = LinkedHashMap<String, String?>()

    /** Of a longer file GitHub's answer holds only how it begins. */
    var longest = 1_000_000

    /** Every request that came, in order: "GET /gists/g1". */
    val log = ArrayList<String>()

    /** What came last, whole. */
    var last: Request? = null
        private set

    /** How many requests wait for an answer. */
    val waiting: Int get() = asked.size

    override fun send(request: Request, answered: (Answer?) -> Unit) {
        log += request.method + " " + request.address.removePrefix(GistSync.API)
        last = request
        asked += Asked(request, answered)
    }

    /** The requests since the last call. */
    fun take(): List<String> = log.toList().also { log.clear() }

    private fun next(): Asked = if (asked.isEmpty()) error("nobody has asked GitHub for anything") else asked.removeAt(0)

    /** GitHub answers the request that has waited longest. */
    fun answer() = next().let { it.answered(answerTo(it.request)) }

    /** It answers every request, and those that are sent on its answers. */
    fun answerAll() {
        while (asked.isNotEmpty()) answer()
    }

    /** The request that has waited longest is answered with this. */
    fun say(status: Int, text: String = "{}") = next().answered(Answer(status, text))

    /** The request that has waited longest is never answered. */
    fun lose() = next().answered(null)

    /** Whoever has asked is gone, as a page is that was closed: nobody hears of what still waits. */
    fun forget() = asked.clear()

    private fun answerTo(request: Request): Answer {
        if (request.address.startsWith(RAW)) return gists[request.address.removePrefix(RAW)]?.let { Answer(200, it) } ?: Answer(404, "404: Not Found")
        if (request.headers.none { it.first == "Authorization" && it.second == "Bearer $token" }) return Answer(401, """{"message":"Bad credentials"}""")
        val path = request.address.removePrefix(GistSync.API)
        val name = path.removePrefix("/gists/")
        return when {
            request.method == "GET" && path == "/gists?per_page=100" -> Answer(200, Json.stringify(JsonArray(gists.keys.map { about(it, whole = false) })))
            request.method == "POST" && path == "/gists" -> "made-${++made}".let {
                gists[it] = textIn(request)
                Answer(201, Json.stringify(about(it)))
            }
            name !in gists -> Answer(404, """{"message":"Not Found"}""")
            request.method == "GET" -> Answer(200, Json.stringify(about(name)))
            request.method == "PATCH" -> {
                gists[name] = textIn(request)
                Answer(200, Json.stringify(about(name)))
            }
            else -> Answer(405, "{}")
        }
    }

    private fun textIn(request: Request): String =
        Js.str(Js.prop(Js.prop(Js.prop(Json.parse(request.body!!), "files"), GistSync.FILE), "content"))

    /** What GitHub says of a gist. In a list of gists it says of a file only that it is there. */
    private fun about(name: String, whole: Boolean = true): JsonObject = JsonObject.build {
        val text = gists[name]
        put("id", name)
        put("public", false)
        put("files", JsonObject.build {
            if (text == null) put("notes.md", JsonObject.build { put("filename", "notes.md") })
            else put(GistSync.FILE, JsonObject.build {
                put("filename", GistSync.FILE)
                put("raw_url", RAW + name)
                put("size", text.length)
                if (whole) {
                    put("truncated", text.length > longest)
                    put("content", text.take(longest))
                }
            })
        })
    }

    companion object {
        /** Where a whole file is to be had, without a token. */
        const val RAW = "https://gist.githubusercontent.com/somebody/raw/"
    }
}

/**
 * A browser's trail for one page, as a browser keeps it: entries in a row,
 * and the page stands on one of them. What the page asks for is done as a
 * browser does it: a new entry and a word on an entry at once, a walk only
 * when [land] is called, because a browser walks a moment after it was
 * asked. [back] and [forward] are the user's own buttons, and [typed] is an
 * address that was changed by hand.
 *
 * A test of something that is opened again starts it anew on the same trail:
 * a browser keeps the trail of a page that is loaded again.
 */
class FakeHistory : PageHistory {
    /** What each entry says of its depth, from the first: null where it was told nothing. */
    val entries = ArrayList<Int?>().apply { add(null) }

    /** Which entry the page stands on. */
    var at = 0
        private set

    /** The page was left: a walk went back past its first entry. Nothing happens on this trail after that. */
    var left = false
        private set

    /** How many of the next entries the browser refuses to make or to write on. */
    var refuses = 0

    /**
     * Whether the user's hand is on the page, as a browser sees it: a tap
     * was made within the last moments. A test of something that comes on
     * with no tap, as after a long press, says false while it does.
     */
    var touched = true

    /**
     * Safari's manner, and Chrome's in what matters here: an entry from
     * which the page went on to a new one while it was not [touched] is
     * jumped over by the browser's own Back and Forward, for as long as that
     * entry is there. Off, every entry is walked onto, as in Firefox.
     */
    var jumps = false

    /** How many pages lie before this one in the browser's list. None in an app that was opened from the Home Screen. */
    var before = 0

    /** The browser can say which entries are this page's, and is not asked for a walk that would end before them. Chrome can. */
    var knowsItsPage = false

    private val jumped = HashSet<Int>()

    /** Told every time the browser has walked, as a page is. */
    var went: () -> Unit = {}

    /** What was asked of the browser, in order: "push 1", "mark 0", "go -1". */
    val log = ArrayList<String>()

    private val walks = ArrayDeque<Int>()

    /** How many walks were asked for and have not happened yet. */
    val asked: Int get() = walks.size

    /** How often the page asked how deep the entry is that it stands on. */
    var looks = 0
        private set

    override fun depth(): Int {
        looks += 1
        return entries[at] ?: 0
    }

    override fun push(depth: Int): Boolean {
        log += "push $depth"
        if (left || refuses > 0) {
            if (refuses > 0) refuses -= 1
            return false
        }
        if (jumps && !touched) jumped += at
        while (entries.size > at + 1) {
            jumped -= entries.size - 1
            entries.removeAt(entries.size - 1)
        }
        entries += depth
        at += 1
        return true
    }

    /** Whether the browser's own Back jumps over the entry at this place. */
    fun jumpsOver(entry: Int): Boolean = entry in jumped

    override fun mark(depth: Int): Boolean {
        log += "mark $depth"
        if (left || refuses > 0) {
            if (refuses > 0) refuses -= 1
            return false
        }
        entries[at] = depth
        return true
    }

    override fun go(by: Int): Boolean {
        log += "go $by"
        if (by >= 0 || (knowsItsPage && at + by < 0)) return false
        walks.addLast(by)
        return true
    }

    /**
     * The browser does what it was asked: every walk in turn, and after
     * each the page hears of it. A walk that the page asks for while it
     * hears of one is done too. Says how many were done.
     */
    fun land(): Int {
        var done = 0
        while (walks.isNotEmpty() && !left) {
            walk(walks.removeFirst(), own = false)
            done += 1
        }
        return done
    }

    /** The first walk that was asked for is forgotten, as by a browser that was busy with another. */
    fun drop() {
        walks.removeFirst()
    }

    /** The user's Back button, or the gesture a device has for it. */
    fun back() = walk(-1, own = true)

    /** The user's Forward button. Does nothing on the last entry. */
    fun forward() = walk(1, own = true)

    /** An address changed by hand, or a link to another place on the page: a new entry that says nothing. */
    fun typed() {
        if (left) return
        while (entries.size > at + 1) {
            jumped -= entries.size - 1
            entries.removeAt(entries.size - 1)
        }
        entries += null
        at += 1
        went()
    }

    private fun walk(by: Int, own: Boolean) {
        if (left) return
        var to = at + by
        // Only the browser's own buttons jump. A walk that the page asked for counts every entry.
        if (own) {
            while (to in entries.indices && to in jumped) to += if (by < 0) -1 else 1
            // Nothing to land on that way: Safari then lands on the neighbour all the same, if this page is all there is.
            if (to !in entries.indices && before == 0 && at + by in entries.indices) to = at + by
        }
        if (to < 0) {
            left = true
            return
        }
        if (to > entries.lastIndex) return
        at = to
        went()
    }
}

/**
 * What the app runs in, for tests. A look for a newer build ends when the
 * test says so ([end]), and what the app has it do is written down ([done]).
 */
class FakeHost(override val version: String = "2.0.0", override val build: String = "c2abc9bddfe7") : Host {
    private var last: Pair<Look, Long>? = null
    private var fetched: String? = null
    private var there: String? = null
    private var heard: () -> Unit = {}
    private val looking = ArrayList<(Look) -> Unit>()

    /** What the app has had it do, in order: "look", "start", "classic", "diagnostics". */
    val done = ArrayList<String>()

    override fun looked(): Look? = last?.first
    override fun lookedAt(): Long? = last?.second
    override fun coming(): String? = fetched
    override fun ready(): String? = there

    override fun look(done: (Look) -> Unit) {
        this.done += "look"
        looking += done
    }

    /** There is a newer build, and it is on its way. */
    fun fetch(build: String) {
        fetched = build
        heard()
    }

    /** A look has ended at this moment, one that the app asked for or one of its own. */
    fun end(came: Look, at: Long, build: String? = null) {
        last = came to at
        fetched = null
        if (build != null) there = build
        heard()
        val waited = looking.toList()
        looking.clear()
        for (done in waited) done(came)
    }

    /** Nobody could be asked, and no look was made. */
    fun refuse() {
        val waited = looking.toList()
        looking.clear()
        for (done in waited) done(Look.NO_ANSWER)
    }

    override fun startReady() { done += "start" }
    override fun openClassic() { done += "classic" }
    override fun openDiagnostics() { done += "diagnostics" }
    override var opensFirst = false

    override fun listen(heard: () -> Unit) { this.heard = heard }
}
