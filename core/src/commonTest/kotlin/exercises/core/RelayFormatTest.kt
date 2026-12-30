package exercises.core

import exercises.core.json.Js
import exercises.core.json.Json
import exercises.core.json.JsonObject
import kotlin.io.encoding.Base64
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * How devices that sync through relays understand each other. All of it is a
 * format, and a device with today's build has to understand every later one,
 * so what is expected here is written down and never changed. The answers are
 * those of other people's programs: Python's hashlib and hmac, the packages
 * cryptography and coincurve, and aionostr for the messages.
 */
class RelayFormatTest {
    private val secret = ByteArray(32) { it.toByte() }
    private val keys = RelayKeys(secret)
    private val seal = RelaySeal(ToySecrets("a"), keys)

    // ————— keys, names and messages —————

    @Test fun theKeysComeOutOfTheSecret() {
        assertEquals("5a9eb46daaedd81ccb7b815ff885ee47de9ddfe6ff6a37a061c241eb6cc2be4d", keys.signing.toHexString())
        assertEquals("709fd43dbcba484278ea2252ec0bbf4c7b0e072c4f16ab18aa0c77655679d906", keys.sealing.toHexString())
        assertEquals("bb5f8884cb2903abd44f9f26b173a7aa", keys.nameOf("log/2026-12"))
        assertEquals("4478f5cd88959e64baeb2732ae0e6606", keys.nameOf("prefs"))
    }

    @Test fun aMessageIsKnownByTheHashThatRelaysWorkOut() {
        val author = "92f933e951a31368f7679e7e12b0b3f69534a28701dae080502d63e3df15dce9"
        val part = RelayEvent(author, 1_800_000_000, RelayEvent.DATA, listOf(listOf("d", "bb5f8884cb2903abd44f9f26b173a7aa")), "AQIDBA==")
        assertEquals("d42d4fa5a558e4330397313c89e8ea7a34aa3f28b98a09b54ce03f6eb2a36a5b", part.id)
        val riddle = RelayEvent(author, 1_800_000_000, RelayEvent.SIGN_IN, listOf(listOf("relay", "wss://a.example"), listOf("challenge", "a \"riddle\"\n\\ é")), "")
        assertEquals("ec421a5d1f0b00ac0f81d2202f94ef666efeae955b7c9f461837005225237781", riddle.id)
        assertEquals(
            """{"id":"${part.id}","pubkey":"$author","created_at":1800000000,"kind":30078,"tags":[["d","bb5f8884cb2903abd44f9f26b173a7aa"]],"content":"AQIDBA==","sig":"${"07".repeat(64)}"}""",
            Json.stringify(part.signed(ByteArray(64) { 7 })),
        )
    }

    // ————— what is sealed —————

    private fun sealed(name: String, content: JsonObject): String {
        var out: String? = null
        seal.seal(name, content) { out = it }
        return assertNotNull(out)
    }

    private fun opened(name: String, text: String, with: RelaySeal = seal): String? {
        var out: JsonObject? = null
        var times = 0
        with.open(name, text) {
            out = it
            times++
        }
        assertEquals(1, times, "it answers once")
        return out?.let(Json::stringify)
    }

    private val content = RelayContent.build { put("deleted", Json.parse("""["1|push-up|","2|dip|L"]""")) }

    @Test fun whatIsSealedOpensUnderItsNameAndWithItsSecretAndNotOtherwise() {
        val name = keys.nameOf("log/2026-12")
        val text = sealed(name, content)
        assertEquals("""{"app":"exercises","v":1,"deleted":["1|push-up|","2|dip|L"]}""", opened(name, text))
        assertNull(opened(keys.nameOf("log/2026-11"), text), "it is bound to its name")
        assertNull(opened(name, text, RelaySeal(ToySecrets("a"), RelayKeys(ByteArray(32) { 1 }))), "another secret")
        assertTrue(sealed(name, content) != text, "the same thing twice is not seen to be the same")

        val bytes = Base64.decode(text)
        assertEquals(1, bytes[0], "the way it was done stands first")
        for (i in bytes.indices) assertNull(opened(name, Base64.encode(bytes.copyOf().also { it[i] = (it[i] + 1).toByte() })), "byte $i was changed")
        for (short in 0..29) assertNull(opened(name, Base64.encode(bytes.copyOf(short))), "$short bytes")
        for (none in listOf("", "%", "AQ", "a b")) assertNull(opened(name, none), none)
    }

    @Test fun whatOpensAndIsNotOursIsNotTaken() {
        val name = keys.nameOf("prefs")
        fun with(plain: ByteArray): String {
            val once = ByteArray(12) { 5 }
            var out: ByteArray? = null
            ToySecrets("a").seal(plain, keys.sealing, once, "exercises relays 1: $name".encodeToByteArray()) { out = it }
            return Base64.encode(byteArrayOf(1) + once + out!!)
        }
        assertNotNull(opened(name, with("""{"app":"exercises"}""".encodeToByteArray())))
        for (other in listOf("", "null", "[]", "7", "{", """{"app":"other"}""", """{"v":1}""")) assertNull(opened(name, with(other.encodeToByteArray())), other)
        assertNull(opened(name, with(byteArrayOf(0x22, 0xC3.toByte(), 0x28, 0x22))), "no text at all")
        // One broken letter, in what is fit for JSON and ours but for that.
        val broken = """{"app":"exercises","x":"?"}""".encodeToByteArray().also { it[it.lastIndexOf('?'.code.toByte())] = 0xC3.toByte() }
        assertNull(opened(name, with(broken)))
    }

    @Test fun whatIsUsedOnceIsNeverMadeUp() {
        var answers = 0
        RelaySeal(ToySecrets("a").also { it.cannotGuess = true }, keys).seal("name", content) {
            assertNull(it)
            answers++
        }
        assertEquals(1, answers)
    }

    // ————— addresses —————

    @Test fun anAddressIsWrittenInOneWay() {
        for ((typed, kept) in listOf(
            "relay.example" to "wss://relay.example",
            " wss://Relay.Example/ \n" to "wss://relay.example",
            "WSS://relay.example:7447" to "wss://relay.example:7447",
            "relay.example/Some/Path/" to "wss://relay.example/Some/Path",
            "wss://1.2.3.4" to "wss://1.2.3.4",
            "ws://localhost:7447" to "ws://localhost:7447",
            "ws://127.0.0.1" to "ws://127.0.0.1",
            "WS://LocalHost:1" to "ws://localhost:1",
            "ws://[::1]:80/x" to "ws://[::1]:80/x",
        )) {
            assertEquals(kept, RelayAddress.read(typed), typed)
            assertEquals(kept, RelayAddress.read(kept), "what is kept is read as itself")
            assertEquals(kept, RelayAddress.read(RelayAddress.short(kept)), "and so is what is shown")
        }
        for (none in listOf("", " ", "/", "https://relay.example", "ws://relay.example", "ws://", "wss://", "relay example", "relay.example?a=b", "relay.example#a", "relay.example,other", "relay.example/a,b", "relay.example/a?b", "relay.example/a#b", "relay.example/a b", "relay.example/é", "user@relay.example", "-a", "a-", "a//b", "relay.example:", "relay.example:123456", "relé.example", "javascript:alert(1)")) {
            assertNull(RelayAddress.read(none), none)
        }
    }

    // ————— the setup code —————

    private val code = "exsync2:xbkzGAAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8.a.example,b.example/x,ws://localhost:7447"
    private val relays = listOf("wss://a.example", "wss://b.example/x", "ws://localhost:7447")

    @Test fun aCodeOnceWrittenDownLetsADeviceJoinForever() {
        assertEquals(code, RelayCode.write(secret, relays))
        for (text in listOf(
            code, " $code\n", code.chunked(20).joinToString("\r\n  "),
            "https://gabrielom.github.io/exercises/v2/#$code", "http://localhost:8765/exercises/v2/?x=1#$code",
        )) {
            val invite = assertNotNull(RelayCode.read(text), text)
            assertContentEquals(secret, invite.secret)
            assertEquals(relays, invite.relays)
        }
        assertEquals(MANY, RelayCode.read(RelayCode.write(secret, MANY + "wss://ninth.example"))!!.relays, "eight at the most")
        assertEquals(listOf("wss://a.example"), RelayCode.read(RelayCode.write(secret, listOf("wss://a.example", "wss://a.example")))!!.relays)
        // The two letters that are written otherwise where they stand in an address.
        val other = ByteArray(32) { i -> if (i > 29) -1 else byteArrayOf(-5, -17, -66)[i % 3] }
        assertEquals("exsync2:dUHNF----------------------------------------__8.a.example", RelayCode.write(other, listOf("wss://a.example")))
    }

    @Test fun aDamagedCodeIsFoundOut() {
        for (i in "exsync2:".length until code.length) {
            for (other in listOf('A', 'b', '.')) if (code[i] != other) assertFailsWith<RelayCode.DamagedException>("letter $i") { RelayCode.read(code.replaceRange(i, i + 1, other.toString())) }
            assertFailsWith<RelayCode.DamagedException>("the first $i letters") { RelayCode.read(code.take(i)) }
        }
        // What is whole and makes no sense.
        for (rest in listOf("", "x", RelayCode.letters(secret), RelayCode.letters(secret) + ".", RelayCode.letters(secret) + ".no address", RelayCode.letters(secret) + ".a.example,", "!".repeat(43) + ".a.example")) {
            val check = Base64.UrlSafe.encode(Sha256.of(rest.encodeToByteArray())).take(5)
            assertFailsWith<RelayCode.DamagedException>(rest) { RelayCode.read("exsync2:$check$rest") }
        }
        // Nor what a later build may write in some other form.
        val letters = RelayCode.letters(secret)
        for (rest in listOf("$letters,a.example", "$letters;.a.example", "${letters}A.a.example")) {
            assertFailsWith<RelayCode.DamagedException>(rest) { RelayCode.read("exsync2:" + Base64.UrlSafe.encode(Sha256.of(rest.encodeToByteArray())).take(5) + rest) }
        }
        for (short in listOf("", "AAAA", letters.dropLast(4), letters + "AAAA", "?")) assertNull(RelayCode.secret(short), short)
        for (none in listOf("", "exsync1:abc", "ghp_notARealToken", "exsync2", "https://example.org/#settings", "#ex-pigeon")) assertNull(RelayCode.read(none), none)
    }

    @Test fun aCodeIsShortEnoughForAPictureThatACameraReads() {
        val usual = RelayCode.write(secret, RelaySync.PROPOSED)
        assertEquals("exsync2:JqmgxAAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8.relay.damus.io,nos.lol,relay.primal.net".length, usual.length)
        val picture = assertNotNull(QrCode.of("https://gabrielom.github.io/exercises/v2/#$usual"))
        assertTrue(picture.size <= 57, "${picture.size} squares")
        assertNotNull(QrCode.of("https://gabrielom.github.io/exercises/v2/#" + RelayCode.write(secret, MANY)))
    }

    // ————— what a relay says —————

    @Test fun aLineIsAListThatBeginsWithAWord() {
        assertEquals("EOSE", Js.str(readRelayLine("""["EOSE","a"]""")!![0]))
        for (none in listOf("", "null", "[]", "[1]", "{}", "[\"a\"", "text")) assertNull(readRelayLine(none), none)
    }

    private companion object {
        val MANY = (1..8).map { "wss://relay-number-$it.example.org/some/path" }
    }
}
