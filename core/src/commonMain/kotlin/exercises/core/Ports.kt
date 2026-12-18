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
}

/** What this device calls itself in the list of synced devices. */
interface DeviceIdentity {
    /** A fresh id. The classic app uses the time in base 36 followed by six random characters. */
    fun newId(): String

    /** A name guessed from the device, such as "iPhone" or "Mac". */
    fun guessName(): String
}

/** One tone of a chime: a pitch and how long it sounds. */
class Note(val hertz: Double, val seconds: Double) {
    override fun toString(): String = Js.str(hertz) + "/" + Js.str(seconds)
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
 * The shared file that devices sync through: one text, read and replaced as a
 * whole. Today that is a file in a private gist.
 */
interface SyncTransport {
    /** The file's text, or null if there is no file yet. */
    suspend fun pull(): String?

    suspend fun push(content: String)
}
