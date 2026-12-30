package exercises.core

import exercises.core.json.Js

/**
 * The ports: everything the core needs from the outside world. The core knows
 * these interfaces and nothing behind them. Each platform implements them
 * (the browser ones live in `platform/`), and tests use the ones in `fakes`.
 */

/** Where data is kept, as text under a key. On the web this is localStorage. */
interface Storage {
    fun read(key: String): String?

    /** Throws [StorageException] if the value cannot be kept, for example because storage is full. */
    fun write(key: String, value: String)

    fun remove(key: String)

    /** Every key that holds something, also those of other apps on the same origin. */
    fun keys(): List<String>
}

class StorageException(message: String, cause: Throwable? = null) : Exception(message, cause)

/** The only source of time. Nothing in the core reads a system clock. */
interface Clock {
    /** Milliseconds since 1 January 1970 UTC, like `Date.now()`. */
    fun nowMs(): Long

    /** The local calendar day of a moment, as the classic app writes it: 2026-12-17. */
    fun localDay(ms: Long): String

    /** What a clock on the wall reads at a moment, as the classic app writes it: 9:05, 21:30. */
    fun localTime(ms: Long): String

    /**
     * The moment at which a local day begins, `new Date(year, month - 1, day)`
     * in JavaScript: when the clocks here read midnight. Where they were put
     * forward over that midnight, it is what they would have called midnight
     * had they stayed as they were. Where they were put back and read it
     * twice, it is the first time.
     */
    fun midnight(day: CalendarDay): Long
}

/**
 * Days and numbers in the words of the device's language. The classic app
 * has the browser write them (`toLocaleDateString`, `toLocaleString`) and
 * names no language, so they come out in the browser's own.
 */
interface Language {
    /** The day of the week, the month and the day, in short: "Fri, Dec 25". */
    fun weekdayAndDay(day: CalendarDay): String

    /** The month that a day lies in, in short: "Dec". */
    fun month(day: CalendarDay): String

    /** The same with its year: "Dec 2026". */
    fun monthAndYear(day: CalendarDay): String

    /** The same with the month in full: "December 2026". */
    fun wholeMonthAndYear(day: CalendarDay): String

    /** The whole day in figures: "12/25/2026". */
    fun date(day: CalendarDay): String

    /** A number with its thousands set apart and at most three places behind the point: "2,700". */
    fun number(n: Double): String
}

/** What this device calls itself in the list of synced devices. */
interface DeviceIdentity {
    /** A fresh id. The classic app uses the time in base 36 followed by six random characters. */
    fun newId(): String

    /** A name guessed from the device, such as "iPhone" or "Mac". */
    fun guessName(): String
}

/**
 * One tone of a chime: a pitch and how long it sounds.
 *
 * @param loudness how far it swells, beside the one loudness that every tone
 *   of the classic app has. That is 1.
 */
class Note(val hertz: Double, val seconds: Double, val loudness: Double = 1.0) {
    override fun toString(): String = Js.str(hertz) + "/" + Js.str(seconds) + (if (loudness == 1.0) "" else "x" + Js.str(loudness))
}

interface Sound {
    fun chime(notes: List<Note>)
}

interface Haptics {
    /** Milliseconds of vibration and pause in turn, as for `navigator.vibrate`. */
    fun vibrate(pattern: List<Int>)
}

/**
 * Keeps the screen on while a timer runs.
 *
 * The core says when it wants the screen kept on and when it no longer does,
 * at the moments the classic app asks the browser. Holding on to the lock is
 * the platform's job: a browser takes the lock away whenever the page goes to
 * the background, and the implementation asks for it again when the page is
 * back, for as long as the last word from the core was [acquire].
 */
interface WakeLock {
    /** The screen should stay on from now. Asking again while it is on changes nothing. */
    fun acquire()

    /** The screen may switch off again. */
    fun release()
}

class Effects(val sound: Sound, val haptics: Haptics, val wakeLock: WakeLock)

/**
 * The user's own files: a backup goes out as one and comes back in as one.
 *
 * Both are asked for within the tap that wants them. A browser opens its
 * list of files, and lets a page hand one out, only while it answers a touch
 * of the user's.
 */
interface UserFiles {
    /**
     * Hands a text out as a file.
     *
     * @param saved it is out. [saved] is told where, if the device says so,
     *   and null where a browser took it for a download, which it puts where
     *   the user has told it to.
     * @param failed it is not, with the reason in a few words.
     */
    fun save(name: String, text: String, saved: (path: String?) -> Unit, failed: (why: String) -> Unit)

    /**
     * Lets the user choose a file. One of the three is called, once, whenever
     * that is: [chosen] with what it holds, [none] if the list of files was
     * closed again, [failed] with the reason why it cannot be read. If the
     * user is asked anew meanwhile, only that counts.
     */
    fun choose(chosen: (text: String) -> Unit, none: () -> Unit, failed: (why: String) -> Unit)
}

/** For an app that was handed no way to the user's files. */
object NoUserFiles : UserFiles {
    private const val WHY = "this build cannot reach your files"
    override fun save(name: String, text: String, saved: (path: String?) -> Unit, failed: (why: String) -> Unit) = failed(WHY)
    override fun choose(chosen: (text: String) -> Unit, none: () -> Unit, failed: (why: String) -> Unit) = failed(WHY)
}

/** The device's clipboard, to be asked within a tap like [UserFiles]. */
interface Clipboard {
    /** Puts a text on it and says whether it is there. */
    fun copy(text: String, done: (copied: Boolean) -> Unit)
}

object NoClipboard : Clipboard {
    override fun copy(text: String, done: (copied: Boolean) -> Unit) = done(false)
}

/**
 * The network, as far as the app uses it: one request to one address, and the
 * whole answer as text. Which addresses a page may ask is the shell's to say
 * (its content security policy).
 */
interface Network {
    /**
     * Sends a request.
     *
     * @param answered called once, with the answer, whatever its status is,
     *   or with null where none came: there is no network, the page may not
     *   ask that address, the request cannot be sent as it is, or nothing
     *   was heard for a minute.
     */
    fun send(request: Request, answered: (Answer?) -> Unit)
}

/** What is sent, to a whole address with its "https://". */
class Request(val method: String, val address: String, val headers: List<Pair<String, String>> = emptyList(), val body: String? = null)

/** What came back. */
class Answer(val status: Int, val text: String) {
    /** The status says that it went well. */
    val ok: Boolean get() = status in 200..299
}

/** For an app that was handed no network. */
object NoNetwork : Network {
    override fun send(request: Request, answered: (Answer?) -> Unit) = answered(null)
}

/**
 * Lines to servers that stay open, over which texts go both ways: WebSockets.
 * Relays are spoken to over one ([RelaySync]). Which servers a page may call
 * is the shell's to say, as for the [Network].
 */
interface Sockets {
    /**
     * Calls a server. What comes of it is told later, and never while this
     * is still being asked: that the line is open, each text that is heard,
     * and that it is closed, with the reason in a few words. After that, or
     * after [Socket.close], nothing more is told.
     *
     * No time limit is kept here. Whoever calls knows what it waits for.
     */
    fun open(address: String, opened: () -> Unit, heard: (text: String) -> Unit, closed: (why: String) -> Unit): Socket
}

/** One line that was asked for. */
interface Socket {
    /** Sends a text, once the line is open. */
    fun send(text: String)

    /** Hangs up, whatever state the line is in. */
    fun close()
}

/** For an app that was handed no such lines. */
object NoSockets : Sockets {
    override fun open(address: String, opened: () -> Unit, heard: (text: String) -> Unit, closed: (why: String) -> Unit): Socket = object : Socket {
        override fun send(text: String) {}
        override fun close() {}
    }
}

/**
 * What sync through relays needs of cryptography, but for the hashes, which
 * the core works out itself ([Sha256]). Each answer can come later, and is
 * null where the device cannot do what it was asked.
 */
interface Secrets {
    /** So many bytes that nobody can guess. */
    fun random(count: Int): ByteArray?

    /**
     * Packs bytes (DEFLATE without a header, RFC 1951) and encrypts them
     * (AES in GCM mode, with a key of 32 bytes and the mark of 16 bytes at
     * the end by which a change is found out).
     *
     * @param once twelve bytes that this key has never been used with before
     * @param about what the result is bound to: it opens with the same and with nothing else
     */
    fun seal(plain: ByteArray, key: ByteArray, once: ByteArray, about: ByteArray, done: (ByteArray?) -> Unit)

    /** The way back. Null as well for what was not sealed with this key, was changed, or is bound to something else. */
    fun open(sealed: ByteArray, key: ByteArray, once: ByteArray, about: ByteArray, done: (ByteArray?) -> Unit)

    /** The public half of a key that signs: 32 bytes (BIP-340). */
    fun publicKey(key: ByteArray, done: (ByteArray?) -> Unit)

    /** The signature of a hash: 64 bytes (BIP-340). */
    fun sign(hash: ByteArray, key: ByteArray, done: (ByteArray?) -> Unit)
}

/** For an app that was handed none. */
object NoSecrets : Secrets {
    override fun random(count: Int): ByteArray? = null
    override fun seal(plain: ByteArray, key: ByteArray, once: ByteArray, about: ByteArray, done: (ByteArray?) -> Unit) = done(null)
    override fun open(sealed: ByteArray, key: ByteArray, once: ByteArray, about: ByteArray, done: (ByteArray?) -> Unit) = done(null)
    override fun publicKey(key: ByteArray, done: (ByteArray?) -> Unit) = done(null)
    override fun sign(hash: ByteArray, key: ByteArray, done: (ByteArray?) -> Unit) = done(null)
}

/**
 * The trail of entries that a browser keeps for a page, and that its Back
 * button walks. Each entry can be told how deep the app was when the entry
 * was made: how many things lay over its screens. An entry that was told
 * nothing, such as the one a page is opened on, is as deep as nothing: 0.
 *
 * Only [go] takes time. A browser walks its trail a moment after it was
 * asked to, and says that it has by [WayBack.went], as it does when its own
 * buttons were pressed.
 */
interface PageHistory {
    /** What the entry that the page stands on says. Never less than 0. */
    fun depth(): Int

    /**
     * A new entry after the one the page stands on, which takes the place
     * of any that came after it. True if the page now stands on it. A
     * browser may refuse: one that is asked too often does.
     *
     * To be asked for at a tap of the user's, or within moments of one. An
     * entry that a page makes by itself is one that Safari and Chrome do
     * not trust, and their Back then jumps over the entry it was made from.
     */
    fun push(depth: Int): Boolean

    /** Tells the entry that the page stands on how deep it is. True if it now says so. */
    fun mark(depth: Int): Boolean

    /**
     * Asks the browser to walk back: -1 is one entry. True if it was asked.
     * False if it was not, because that walk would end outside the page, as
     * far as the browser can tell, or because [by] is not less than 0: no
     * walk follows then.
     */
    fun go(by: Int): Boolean
}

/** No trail at all, as for an app that no browser holds: nothing is kept, and Back is not the app's. */
object NoPageHistory : PageHistory {
    override fun depth(): Int = 0
    override fun push(depth: Int): Boolean = false
    override fun mark(depth: Int): Boolean = false
    override fun go(by: Int): Boolean = false
}

/** What came of a look for a newer build ([Host.look]). */
enum class Look {
    /** There is none: the running one is the newest. */
    CURRENT,

    /** There is one, and it lies ready on the device. */
    READY,

    /** Nobody could be asked. */
    NO_ANSWER,

    /** There is one, and it did not come whole. The next look goes on from what has come. */
    CUT_SHORT,
}

/**
 * What the app runs in. On the web that is the page around it, the shell: it
 * knows which build runs, fetches a newer one beside it and starts that, and
 * it leads to the classic app and to the Diagnostics screen.
 *
 * It looks for a newer build by itself as well, after each start. Whoever
 * shows what it knows hears of a change by [listen].
 */
interface Host {
    /** What the running release is called: "2.0.0". Empty where nobody says so. */
    val version: String

    /** What tells the running build from every other: "c2abc9bddfe7". Empty where nobody says so. */
    val build: String

    /** Where the app is, without what stands behind a #: "https://example.org/exercises/v2/". Empty where nobody says so. A link into the app begins with it ([Places]). */
    val address: String get() = ""

    /** What came of the last look for a newer build, or null: there was none since the start. */
    fun looked(): Look?

    /** When that was, in milliseconds since 1970, or null. */
    fun lookedAt(): Long?

    /** The newer build that is being fetched, or null. */
    fun coming(): String?

    /** The newer build that lies ready on the device, or null. */
    fun ready(): String?

    /** Looks for a newer build, and fetches it if there is one. [done] is called once. */
    fun look(done: (Look) -> Unit)

    /** Starts the build that lies ready, in the place of the running one. Whatever is going on in the app ends. */
    fun startReady()

    /** Opens the classic app in the place of this one. */
    fun openClassic()

    /** Opens the Diagnostics screen over the app. */
    fun openDiagnostics()

    /** Whether v2 opens when the app is started, and not the classic app. */
    var opensFirst: Boolean

    /** [heard] is called whenever something of the above may have become otherwise. There is one listener. */
    fun listen(heard: () -> Unit)
}

/** For an app that runs in nothing that it knows of, such as a test. */
object NoHost : Host {
    override val version = ""
    override val build = ""
    override fun looked(): Look? = null
    override fun lookedAt(): Long? = null
    override fun coming(): String? = null
    override fun ready(): String? = null
    override fun look(done: (Look) -> Unit) = done(Look.NO_ANSWER)
    override fun startReady() {}
    override fun openClassic() {}
    override fun openDiagnostics() {}
    override var opensFirst: Boolean
        get() = false
        set(_) {}
    override fun listen(heard: () -> Unit) {}
}
