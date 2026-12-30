package exercises.core

import kotlin.test.Test
import kotlin.test.assertEquals

/** The hash and what is made of it, against what the standards say comes out. */
class Sha256Test {
    private fun hash(text: String) = Sha256.of(text.encodeToByteArray()).toHexString()

    @Test fun theStandardsOwnExamples() {
        assertEquals("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", hash(""))
        assertEquals("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", hash("abc"))
        assertEquals("248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1", hash("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"))
        assertEquals("cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0", hash("a".repeat(1_000_000)))
    }

    /** Every length from nothing to more than three blocks, so that the last block is as full as it can be in every way. What comes out was said by Python's hashlib. */
    @Test fun textsOfEveryLength() {
        var all = ByteArray(0)
        for (n in 0 until 200) all += Sha256.of(ByteArray(n) { (it % 251).toByte() })
        assertEquals("ba7b0fcea7d10c06b855b43d2b4dce1e3e842fff6be0acefb0faf4f2dd05bb47", Sha256.of(all).toHexString())
    }

    /** A key for one use, as Python's cryptography package works it out (HKDF with SHA-256, no salt, 32 bytes). */
    @Test fun aKeyForOneUse() {
        val secret = ByteArray(32) { it.toByte() }
        assertEquals("5a9eb46daaedd81ccb7b815ff885ee47de9ddfe6ff6a37a061c241eb6cc2be4d", Sha256.key(secret, "exercises relays 1: sign").toHexString())
    }

    /** RFC 4231, cases 1, 2, 3 and 6: a key shorter than a hash, one of four bytes, one of 20, and one that is longer than a block. */
    @Test fun whatOnlyTheHolderOfAKeyCanSay() {
        fun of(key: ByteArray, text: String) = Sha256.hmac(key, text.encodeToByteArray()).toHexString()
        assertEquals("b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7", of(ByteArray(20) { 0x0b }, "Hi There"))
        assertEquals("5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843", of("Jefe".encodeToByteArray(), "what do ya want for nothing?"))
        assertEquals("773ea91e36800e46854db8ebd09181a72959098b3ef8c122d9635514ced565fe", Sha256.hmac(ByteArray(20) { 0xaa.toByte() }, ByteArray(50) { 0xdd.toByte() }).toHexString())
        assertEquals("60e431591ee0b67f0d8a26aacbf5b77f8e0bc6213728c5140546040f0ee37f54", of(ByteArray(131) { 0xaa.toByte() }, "Test Using Larger Than Block-Size Key - Hash Key First"))
    }
}
