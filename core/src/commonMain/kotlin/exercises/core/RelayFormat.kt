package exercises.core

import exercises.core.json.Js
import exercises.core.json.Json
import exercises.core.json.JsonArray
import exercises.core.json.JsonNumber
import exercises.core.json.JsonObject
import exercises.core.json.JsonParseException
import exercises.core.json.JsonString
import exercises.core.json.JsonValue
import kotlin.io.encoding.Base64

// How devices that sync through relays understand each other: the keys, the
// messages, the encryption, the setup code. Every device has to do all of it
// alike, today's builds and those to come, so everything in this file is a
// format. Something new gets a new number where there is one ("1" below).

/**
 * The keys that come out of the one secret that the devices of a user share.
 *
 * The secret is 32 bytes that nobody can guess. It is made on the first
 * device, goes to the others in the setup code ([RelayCode]) and to nobody
 * else. Three keys are worked out from it, each for one use, so that what is
 * learned of one says nothing of the others.
 */
internal class RelayKeys(val secret: ByteArray) {
    /** Signs what goes to a relay. Its public half is all that a relay knows of the user. */
    val signing = Sha256.key(secret, "exercises relays 1: sign")

    /** Encrypts what goes to a relay. */
    val sealing = Sha256.key(secret, "exercises relays 1: seal")

    private val naming = Sha256.key(secret, "exercises relays 1: name")

    /**
     * What a part of the data ([RelayPart]) is called where others can read
     * it. A relay needs a name to put the newer one in the older one's
     * place. This one is the same on every device of the user, and says
     * nothing to anybody else.
     */
    fun nameOf(part: String): String = Sha256.hmac(naming, part.encodeToByteArray()).copyOf(16).toHexString()
}

/**
 * A message as relays take it (Nostr, NIP-01). Relays know it by the hash of
 * all that it says.
 *
 * @param at when it was made, in seconds since 1970. Of two that have the
 *   same name a relay keeps the one that says it is newer.
 */
internal class RelayEvent(val author: String, val at: Long, val kind: Int, tags: List<List<String>>, val content: String) {
    companion object {
        /** Data of an app's own, of which a relay keeps the newest under each name (NIP-78). */
        const val DATA = 30078

        /** The answer to a relay that wants to know who asks (NIP-42). */
        const val SIGN_IN = 22242
    }

    private val tags = JsonArray(tags.map { tag -> JsonArray(tag.map(::JsonString)) })

    val hash: ByteArray =
        Sha256.of(Json.stringify(JsonArray(listOf(JsonNumber(0), JsonString(author), JsonNumber(at), JsonNumber(kind), this.tags, JsonString(content)))).encodeToByteArray())

    val id: String get() = hash.toHexString()

    fun signed(signature: ByteArray): JsonObject = JsonObject.build {
        put("id", id)
        put("pubkey", author)
        put("created_at", at)
        put("kind", kind)
        put("tags", tags)
        put("content", content)
        put("sig", signature.toHexString())
    }
}

/**
 * What goes to a relay is packed and encrypted, and comes back the same way.
 * It is written as Base64 of one byte that says how this was done, which is
 * 1, twelve bytes that are used once, and what the encryption made of the
 * packed text ([Secrets.seal]). The name it goes under is bound to it, so a
 * relay that hands out one part under the name of another is found out.
 */
internal class RelaySeal(private val secrets: Secrets, private val keys: RelayKeys) {
    private companion object {
        const val WAY: Byte = 1
        const val ONCE = 12
        fun about(name: String) = "exercises relays 1: $name".encodeToByteArray()
    }

    /** Null: this device cannot do it. */
    fun seal(name: String, content: JsonObject, done: (String?) -> Unit) {
        val once = secrets.random(ONCE) ?: return done(null)
        secrets.seal(Json.stringify(content).encodeToByteArray(), keys.sealing, once, about(name)) { sealed ->
            done(sealed?.let { Base64.encode(byteArrayOf(WAY) + once + it) })
        }
    }

    /** Null: nobody who has the secret has made this, not under this name, or it was made in a way that this build does not know. */
    fun open(name: String, text: String, done: (JsonObject?) -> Unit) {
        val bytes = try { Base64.decode(text) } catch (e: IllegalArgumentException) { return done(null) }
        if (bytes.size <= 1 + ONCE || bytes[0] != WAY) return done(null)
        secrets.open(bytes.copyOfRange(1 + ONCE, bytes.size), keys.sealing, bytes.copyOfRange(1, 1 + ONCE), about(name)) { plain ->
            done(plain?.let(::read))
        }
    }

    private fun read(plain: ByteArray): JsonObject? = try {
        (Json.parse(plain.decodeToString(throwOnInvalidSequence = true)) as? JsonObject)?.takeIf { Js.strictEquals(it["app"], "exercises") }
    } catch (e: JsonParseException) {
        null
    } catch (e: CharacterCodingException) {
        null
    }
}

/** Where a relay is: an address that begins with "wss://". */
object RelayAddress {
    /** As many as can be on the list. */
    const val MOST = 8

    private const val SAFE = "wss://"
    private val HOST = Regex("[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[0-9]{1,5})?")
    private val PATH = Regex("(/[A-Za-z0-9._~%-]+)*")

    /** A page that came over https may speak without encryption to its own device and to nobody else. */
    private val HERE = Regex("(localhost|127\\.0\\.0\\.1|\\[::1])(:[0-9]{1,5})?")

    /**
     * An address as it is kept, or null for a text that is none. What a
     * person types can leave out how it begins. The host is written small,
     * and no slash stands at the end, so that one relay has one address.
     */
    fun read(typed: String): String? {
        val text = Js.trim(typed)
        val open = text.startsWith("ws://", ignoreCase = true)
        val rest = if (open) text.substring(5) else if (text.startsWith(SAFE, ignoreCase = true)) text.substring(SAFE.length) else text
        val host = rest.substringBefore('/').lowercase()
        val path = rest.substring(host.length).trimEnd('/')
        if (!PATH.matches(path) || !(if (open) HERE else HOST).matches(host)) return null
        return (if (open) "ws://" else SAFE) + host + path
    }

    /** As it is shown, and as a setup code has it: without what all of them begin with. */
    fun short(address: String): String = address.removePrefix(SAFE)
}

/** What another device needs to join: the secret, and the relays where the devices meet. */
internal class RelayInvite(val secret: ByteArray, val relays: List<String>)

/**
 * The setup code of the second kind. The first one ([Sync.PAIR]) carries a
 * token of GitHub's and the name of a gist, and stays what it is.
 *
 * It is "exsync2:", five characters that tell a damaged code from a whole
 * one, the secret in 43, a point, and the relays with a comma between them.
 * All of it can stand behind the # of an address, so a link can carry it as
 * well ([Places]). Whoever has it can read and change what the devices share.
 */
internal object RelayCode {
    const val BEGINS = "exsync2:"

    /** What [read] says of a text that begins like one and is not whole. */
    class DamagedException : Exception()

    private const val CHECK = 5
    private const val SECRET = 43
    private val LETTERS = Base64.UrlSafe.withPadding(Base64.PaddingOption.ABSENT)

    private fun check(rest: String) = LETTERS.encode(Sha256.of(rest.encodeToByteArray())).take(CHECK)

    /** The secret in letters, as it is kept on the device as well. */
    fun letters(secret: ByteArray): String = LETTERS.encode(secret)

    /** The secret that letters stand for, or null for what is none. */
    fun secret(letters: String): ByteArray? = try {
        LETTERS.decode(letters).takeIf { it.size == Sha256.SIZE }
    } catch (e: IllegalArgumentException) {
        null
    }

    fun write(secret: ByteArray, relays: List<String>): String {
        val rest = letters(secret) + "." + relays.joinToString(",", transform = RelayAddress::short)
        return BEGINS + check(rest) + rest
    }

    /** What a code says, or null for a text that is none. The link that carries one counts as one. */
    fun read(text: String): RelayInvite? {
        // A text that was sent somewhere can have come back with a line break in it.
        val code = text.filterNot { it.isWhitespace() }.let { if ("#$BEGINS" in it) it.substringAfter('#') else it }
        if (!code.startsWith(BEGINS)) return null
        val check = code.drop(BEGINS.length).take(CHECK)
        val rest = code.drop(BEGINS.length + CHECK)
        if (check != check(rest) || rest.getOrNull(SECRET) != '.') throw DamagedException()
        val secret = secret(rest.take(SECRET)) ?: throw DamagedException()
        val relays = rest.drop(SECRET + 1).split(',').map { RelayAddress.read(it) ?: throw DamagedException() }.distinct()
        return RelayInvite(secret, relays.take(RelayAddress.MOST))
    }
}

/** One line of what a relay says: a list whose first item is a word for what it is. Null for what is none. */
internal fun readRelayLine(text: String): List<JsonValue>? = try {
    (Json.parse(text) as? JsonArray)?.items?.takeIf { it.firstOrNull() is JsonString }
} catch (e: JsonParseException) {
    null
}
