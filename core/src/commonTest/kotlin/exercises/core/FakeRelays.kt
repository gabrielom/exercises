package exercises.core

import exercises.core.json.Js
import exercises.core.json.Json
import exercises.core.json.JsonArray
import exercises.core.json.JsonBool
import exercises.core.json.JsonNumber
import exercises.core.json.JsonObject
import exercises.core.json.JsonString
import exercises.core.json.JsonValue
import exercises.core.fakes.FakeClock

/**
 * Cryptography for the tests, which run where there is no browser. It does
 * what is asked of it: only the key opens what was sealed with it, a change
 * is noticed, and a signature is one of the key and the hash. But anybody
 * could make such a signature, so it is fit for nothing else.
 */
internal class ToySecrets(private val name: String) : Secrets {
    private var asked = 0

    /** What the browser of this device cannot do. */
    var cannotSign = false
    var cannotSeal = false
    var cannotGuess = false

    /** Answers that are held back, for a test that wants them late. Null: everything is answered at once. */
    var late: ArrayDeque<() -> Unit>? = null

    private fun <T> answer(done: (T) -> Unit, what: T) {
        val waiting = late
        if (waiting == null) done(what) else waiting += { done(what) }
    }

    override fun random(count: Int): ByteArray? = if (cannotGuess) null else Sha256.of("$name ${asked++}".encodeToByteArray()).copyOf(count)

    private fun mix(bytes: ByteArray, key: ByteArray, once: ByteArray): ByteArray {
        val out = bytes.copyOf()
        var pad = ByteArray(0)
        for (i in out.indices) {
            if (i % Sha256.SIZE == 0) pad = Sha256.hmac(key, once + "${i / Sha256.SIZE}".encodeToByteArray())
            out[i] = (out[i].toInt() xor pad[i % Sha256.SIZE].toInt()).toByte()
        }
        return out
    }

    private fun mark(mixed: ByteArray, key: ByteArray, once: ByteArray, about: ByteArray) = Sha256.hmac(key, Sha256.of(once) + Sha256.of(about) + mixed).copyOf(16)

    override fun seal(plain: ByteArray, key: ByteArray, once: ByteArray, about: ByteArray, done: (ByteArray?) -> Unit) =
        answer(done, if (cannotSeal) null else mix(plain, key, once).let { it + mark(it, key, once, about) })

    override fun open(sealed: ByteArray, key: ByteArray, once: ByteArray, about: ByteArray, done: (ByteArray?) -> Unit) {
        val mixed = if (sealed.size < 16) null else sealed.copyOf(sealed.size - 16)
        val whole = mixed != null && mark(mixed, key, once, about).contentEquals(sealed.copyOfRange(sealed.size - 16, sealed.size))
        answer(done, if (whole) mix(mixed, key, once) else null)
    }

    override fun publicKey(key: ByteArray, done: (ByteArray?) -> Unit) = answer(done, if (cannotSign) null else public(key))
    override fun sign(hash: ByteArray, key: ByteArray, done: (ByteArray?) -> Unit) = answer(done, if (cannotSign) null else signature(hash, public(key)))

    companion object {
        private fun public(key: ByteArray) = Sha256.of("public ".encodeToByteArray() + key)
        fun signature(hash: ByteArray, public: ByteArray) = Sha256.hmac(public, hash).let { it + Sha256.of(it) }
    }
}

/**
 * A relay, as strict as real ones are: it looks at the hash and at the
 * signature of what it is sent, keeps the newest under each name, and hands
 * out so many at a time.
 */
internal class FakeRelay(val address: String, private val clock: FakeClock) {
    /** What it holds, by whose it is and by its name. */
    val held = LinkedHashMap<String, JsonObject>()

    /** Everything that was ever sent to it, letter by letter: what whoever runs it can read. */
    val seen = ArrayList<String>()

    /** It is not there: a call is never answered. */
    var gone = false

    /** It is there and turns every call down. */
    var closed = false

    /** It takes the call and says nothing after it. */
    var silent = false

    /** It hands out this many at a time and does not say so. */
    var atMost = 500

    /** It asks who calls, and serves only those who have answered. */
    var strangersOut = false

    /** It asks who calls, and serves everybody. */
    var asksWho = false

    /** It hands out to everybody, and takes something only from those whom it knows. It asks who they are when they leave something. */
    var writersKnown = false

    /** It serves only those whom it knows, and never asks who calls. */
    var asksNobody = false

    /** It takes nobody's answer to that. */
    var believesNobody = false

    /** It says that it believes the answer, and serves nobody all the same. */
    var forgets = false

    /** So many answers it does not believe, and asks once more each time. */
    var doubts = 0

    /** It looks at an answer only some moments after it has come, and hears meanwhile what else is said. */
    var slowToBelieve = 0

    /** With each question that it is asked it says once more that the one before is at its end. */
    var repeatsItself = false

    /** Called once, when it is offered a message and before it looks at it: what another device can have done a moment ago. */
    var whenOffered: (() -> Unit)? = null

    /** It does not know what "until" is, and hands out the newest ones again and again. */
    var knowsNoUntil = false

    /** It hands out messages of any kind and of anybody, whatever it is asked for. */
    var handsOutAnything = false

    /** It hands out the oldest first. */
    var oldestFirst = false

    /** How it says that it has something newer under that name. */
    var saysReplaced = "replaced: have newer event"

    /** After so many messages it asks for a pause, for as long as the test likes. */
    var patience = Int.MAX_VALUE

    /**
     * It takes so many messages within a minute, whoever they come from, and
     * asks for a pause then. Whoever goes on a third time it turns away for
     * an hour, with everybody else at that address. So does one of the big
     * ones (docs/rewrite/M10.md, "What the three relays did").
     */
    var aMinute = Int.MAX_VALUE
    private val takenAt = ArrayDeque<Long>()
    private val tooMuchAt = ArrayDeque<Long>()
    private var awayUntil = 0L

    private fun tooMuch(): String? {
        val now = clock.nowMs()
        if (now < awayUntil) return "banned: too many rate-limit violations, try again later"
        takenAt.removeAll { now - it >= 60_000 }
        tooMuchAt.removeAll { now - it >= 600_000 }
        if (takenAt.size < aMinute) {
            takenAt += now
            return null
        }
        tooMuchAt += now
        if (tooMuchAt.size < 3) return "rate-limited: you are noting too much"
        awayUntil = now + 3_600_000
        return tooMuch()
    }

    /**
     * It hands out so many letters within a minute, whoever asks, and closes
     * the next question. What it says then begins with a word of its own. So
     * does the same one of the big ones.
     */
    var lettersAMinute = Int.MAX_VALUE
    private val handedOut = ArrayDeque<Pair<Long, Int>>()

    /** How many letters it has handed out within the last minute. */
    fun lettersLately(): Int {
        handedOut.removeAll { clock.nowMs() - it.first >= 60_000 }
        return handedOut.sumOf { it.second }
    }

    /** Why it does not take a message, or null: it does. */
    var against: (JsonObject) -> String? = { null }

    /** The line to it breaks in the very moment in which this word is said on it. */
    var breaksAt: String? = null

    /** What it says in place of its own answer. */
    var instead: ((JsonArray) -> List<String>?)? = null

    /** So many calls came. */
    var calls = 0

    /** What it was asked, by the first word of it: "REQ", "EVENT". */
    val asked = ArrayList<String>()

    /** The questions as they came. */
    val questions = ArrayList<JsonObject>()

    /** Why it did not take something, each time. */
    val refusals = ArrayList<String>()

    fun words(): List<String> = asked.toList().also { asked.clear() }

    /** One line to it. [who] is whom it knows the caller as. What it does [later] it does after what is on its way already. */
    inner class Line(private val say: (String) -> Unit, private val later: (() -> Unit) -> Unit) {
        private var riddle = "riddle-${++calls}"
        private var who: String? = null
        private var last: String? = null

        /** The questions that were asked over it and have not been ended. */
        val open = HashSet<String>()

        fun opened() {
            if ((strangersOut || asksWho) && !asksNobody) ask()
        }

        private fun ask() = say("""["AUTH","$riddle"]""")

        /** It asks once more who is there, and knows nobody until the answer has come. */
        fun asksAgain() {
            who = null
            riddle += "-again"
            ask()
        }

        fun hear(text: String) {
            seen += text
            val said = Json.parse(text) as JsonArray
            val word = (said.items[0] as JsonString).value
            asked += word
            if (silent) return
            instead?.invoke(said)?.let { return it.forEach(say) }
            when (word) {
                "AUTH" -> signIn(said.items[1] as JsonObject, slowToBelieve)
                "EVENT" -> take(said.items[1] as JsonObject)
                "REQ" -> {
                    open += (said.items[1] as JsonString).value
                    hand((said.items[1] as JsonString).value, said.items[2] as JsonObject)
                }
                "CLOSE" -> open -= (said.items[1] as JsonString).value
                else -> say("""["NOTICE","unknown word"]""")
            }
        }

        private fun ok(event: JsonObject, taken: Boolean, why: String = "") {
            if (!taken) refusals += why
            say(Json.stringify(JsonArray(listOf(JsonString("OK"), event["id"]!!, JsonBool.of(taken), JsonString(why)))))
        }

        /** The hash and the signature are right. */
        private fun genuine(e: JsonObject): Boolean {
            val tags = (e["tags"] as JsonArray).items.map { tag -> (tag as JsonArray).items.map { (it as JsonString).value } }
            val event = RelayEvent((e["pubkey"] as JsonString).value, number(e["created_at"]).toLong(), number(e["kind"]).toInt(), tags, (e["content"] as JsonString).value)
            return event.id == (e["id"] as JsonString).value && ToySecrets.signature(event.hash, event.author.hexToByteArray()).toHexString() == (e["sig"] as JsonString).value
        }

        private fun signIn(e: JsonObject, moments: Int) {
            if (moments > 0) return later { signIn(e, moments - 1) }
            val tags = (e["tags"] as JsonArray).items.associate { tag -> (tag as JsonArray).items.let { (it[0] as JsonString).value to (it[1] as JsonString).value } }
            val right = !believesNobody && genuine(e) && number(e["kind"]) == 22242.0 && tags == mapOf("relay" to address, "challenge" to riddle) && number(e["created_at"]) == (clock.nowMs() / 1000).toDouble()
            if (right && doubts == 0) {
                if (!forgets) who = (e["pubkey"] as JsonString).value
                ok(e, true)
            } else {
                ok(e, false, "restricted: who are you")
                if (right) {
                    doubts--
                    asksAgain()
                }
            }
        }

        private fun take(e: JsonObject) {
            whenOffered?.let { whenOffered = null; it() }
            val who = this.who
            val name = "${Js.str(e["kind"])} ${Js.str(e["pubkey"])} " + (e["tags"] as JsonArray).items.map { (it as JsonArray).items }.first { Js.strictEquals(it[0], "d") }[1].let(Js::str)
            val there = held[name]
            tooMuch()?.let { return ok(e, false, it) }
            when {
                --patience < 0 -> ok(e, false, "rate-limited: slow down")
                (strangersOut || writersKnown) && who != Js.str(e["pubkey"]) -> {
                    if (!strangersOut) ask()
                    ok(e, false, "auth-required: only for those we know")
                }
                !genuine(e) -> ok(e, false, "invalid: bad signature")
                number(e["created_at"]) > clock.nowMs() / 1000 + 900 -> ok(e, false, "invalid: created too far in the future")
                there != null && Js.str(there["id"]) == Js.str(e["id"]) -> ok(e, true, "duplicate: have it")
                there != null && !newer(e, there) -> ok(e, false, saysReplaced)
                else -> against(e)?.let { ok(e, false, it) } ?: run {
                    held[name] = e
                    ok(e, true)
                }
            }
        }

        private fun hand(question: String, wants: JsonObject) {
            questions += wants
            if (repeatsItself) last?.let { say("""["EOSE","$it"]""") }
            last = question
            val authors = (wants["authors"] as JsonArray).items.map(Js::str)
            if (lettersLately() >= lettersAMinute) {
                open -= question
                say("""["CLOSED","$question","ERROR: rate-limited: read bandwidth budget exhausted ($lettersAMinute bytes/min per IP) (retry in 3315ms)"]""")
                return
            }
            if (strangersOut && who !in authors) {
                open -= question
                say("""["CLOSED","$question","auth-required: only for those we know"]""")
                return
            }
            val found = held.values.filter { e ->
                (handsOutAnything || Js.str(e["pubkey"]) in authors && (wants["kinds"] as JsonArray).items.any { Js.strictEquals(it, e["kind"]) }) &&
                    (wants["since"]?.let { number(e["created_at"]) >= number(it) } ?: true) && (wants["until"]?.takeUnless { knowsNoUntil }?.let { number(e["created_at"]) <= number(it) } ?: true)
            }.sortedWith { a, b -> if (newer(a, b) != oldestFirst) -1 else 1 }
            for (e in found.take(minOf(atMost, number(wants["limit"]).toInt()))) {
                val text = Json.stringify(JsonArray(listOf(JsonString("EVENT"), JsonString(question), e)))
                handedOut += clock.nowMs() to text.length
                say(text)
            }
            say("""["EOSE","$question"]""")
        }
    }

    companion object {
        private fun number(v: JsonValue?): Double = (v as JsonNumber).value

        /** Of two under one name the later one counts, and of two of one second the one whose hash is lower. */
        fun newer(a: JsonObject, b: JsonObject): Boolean =
            number(a["created_at"]).compareTo(number(b["created_at"])).let { if (it != 0) it > 0 else Js.str(a["id"]) < Js.str(b["id"]) }
    }
}

/** The way to some relays. Nothing gets anywhere by itself: a test says when what is on its way arrives ([arrive], [arriveAll]). */
internal class FakeRelays(private val clock: FakeClock, vararg addresses: String) : Sockets {
    val relays = addresses.associateWith { FakeRelay(it, clock) }.toMutableMap()
    private val onTheWay = ArrayDeque<() -> Unit>()

    /** Relays far away: what is on its way there or back arrives only once a test has it do so ([arriveFromAfar]). */
    val afar = HashSet<String>()
    private val far = ArrayDeque<() -> Unit>()

    private fun send(address: String, what: () -> Unit) {
        (if (address in afar) far else onTheWay) += what
    }

    val waitingAfar: Int get() = far.size

    fun arriveFromAfar() = far.removeFirst()()

    /** Everything arrives, from near and from afar. */
    fun arriveFromEverywhere() {
        arriveAll()
        while (far.isNotEmpty()) {
            arriveFromAfar()
            arriveAll()
        }
    }

    /** There is no network at all. */
    var offline = false

    /** Every line that was asked for, and whether it is still open. */
    val lines = ArrayList<Line>()

    /** Everything that was said to a relay, whether it has arrived there or not. */
    val sent = ArrayList<String>()

    operator fun get(address: String): FakeRelay = relays.getValue(address)

    inner class Line(val address: String, private val opened: () -> Unit, private val heard: (String) -> Unit, private val closed: (String) -> Unit) : Socket {
        var over = false
            private set
        private var relay: FakeRelay? = null
        var there: FakeRelay.Line? = null
            private set

        fun call() {
            if (over) return
            val found = relays[address]
            when {
                offline || found == null || found.closed -> hangUp("")
                found.gone -> {}
                else -> {
                    relay = found
                    there = found.Line({ text -> send(address) { if (!over) heard(text) } }, { what -> send(address, what) })
                    opened()
                    there!!.opened()
                }
            }
        }

        /** The other side ends the call. */
        fun hangUp(why: String) {
            if (over) return
            over = true
            closed(why)
        }

        /** The relay says something of its own accord. */
        fun says(text: String) = heard(text)

        override fun send(text: String) {
            check(!over) { "nobody is there any more" }
            val there = there ?: error("the line is not open yet")
            sent += text
            if (relay!!.breaksAt?.let { text.startsWith("[\"$it\"") } == true) return hangUp("")
            send(address) { if (!over) there.hear(text) }
        }

        override fun close() {
            over = true
        }
    }

    override fun open(address: String, opened: () -> Unit, heard: (text: String) -> Unit, closed: (why: String) -> Unit): Socket =
        Line(address, opened, heard, closed).also {
            lines += it
            send(address, it::call)
        }

    val waiting: Int get() = onTheWay.size

    fun arrive() = onTheWay.removeFirst()()

    /** Whoever has called is gone, as a page is that was closed: what was on its way arrives nowhere any more. */
    fun forget() {
        for (line in lines) line.close()
        onTheWay.clear()
        far.clear()
    }

    /** Everything arrives, and whatever is said on it. */
    fun arriveAll() {
        var most = 200_000
        while (onTheWay.isNotEmpty()) {
            check(--most > 0) { "they never stop talking" }
            arrive()
        }
    }
}
