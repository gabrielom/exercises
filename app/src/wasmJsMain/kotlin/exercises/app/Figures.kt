package exercises.app

import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.decodeToImageBitmap
import exercises.core.Catalog
import exercises.platform.Files
import exercises.platform.Shell
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.math.roundToInt

/**
 * The figures at their full size, for the player and for the figure on its
 * own screen.
 *
 * A figure is 768 pixels square and 2.4 MB once it is decoded, so the app
 * holds the one the player shows, the one that comes after it and the one
 * before it, and no more. The grid has the small pictures ([Thumbs]): the
 * player shows one of those until the figure itself is there. Where a figure
 * cannot be had, the file of its small picture takes its place.
 *
 * Decoding is done on the one thread there is and takes a frame or more. So
 * the figure that shows is decoded at once, and the ones around it a moment
 * later, when the exercise has come to rest on the screen: "Done" then finds
 * the next figure ready.
 */
internal class Figures {
    private val base = Shell.figureBase()
    private val listed = Shell.figures()
    private val smallBase = Shell.thumbBase()
    private val small = Shell.thumbs()

    /** Decoded figures by exercise. The player reads its own entry and is drawn again when that changes. */
    private val pictures = mutableStateMapOf<String, ImageBitmap>()

    /** The exercises whose figures are wanted, the one that shows first. */
    private var wanted: List<String> = emptyList()

    /** The figure could not be had: not asked for again while the page lives. */
    private val missing = HashSet<String>()

    /** Neither the figure nor its small picture could be had, or what came is no picture. */
    private val failed = HashSet<String>()
    private val wake = Channel<Unit>(Channel.CONFLATED)

    private var decoded = 0
    private var decodeMs = 0.0
    private var slowestMs = 0.0
    private var reported = ""

    /** The figure of an exercise, or null while it is not decoded. */
    fun picture(exercise: String): ImageBitmap? = pictures[exercise]

    /**
     * The first of these is on the screen, and the others may be next.
     * Everything else is let go, and with none wanted nothing is held.
     */
    fun wants(exercises: List<String>) {
        wanted = exercises
        for (held in pictures.keys.toList()) if (held !in exercises) pictures.remove(held)
        wake.trySend(Unit)
    }

    /** Fetches and decodes what is wanted, for as long as it is left running. */
    suspend fun serve() {
        while (true) {
            val next = wanted.firstOrNull { it !in pictures && it !in failed }
            if (next == null) {
                report()
                wake.receive()
                continue
            }
            // The one that shows is wanted now. The others wait until it has come to
            // rest, and if another exercise comes on meanwhile, that one is looked at first.
            if (next != wanted.firstOrNull() && withTimeoutOrNull(AFTER_MS) { wake.receive() } != null) continue
            val bytes = file(next)
            if (bytes == null) {
                failed += next
                continue
            }
            // What is wanted may have changed while the file was on its way.
            if (next !in wanted) continue
            withFrameNanos { }
            decode(next, bytes)
        }
    }

    /** The file of a figure, or that of its small picture where the figure cannot be had. */
    private suspend fun file(exercise: String): ByteArray? {
        val name = Catalog.imageFor(exercise).substringAfterLast('/')
        if (exercise !in missing) {
            if (name in listed) Files.bytes(base + name)?.let { return it }
            missing += exercise
        }
        return if (name in small) Files.bytes(smallBase + name) else null
    }

    private fun decode(exercise: String, bytes: ByteArray) {
        val before = Shell.sinceStartMs()
        try {
            pictures[exercise] = bytes.decodeToImageBitmap()
            decoded++
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            failed += exercise
        }
        val took = Shell.sinceStartMs() - before
        decodeMs += took
        if (took > slowestMs) slowestMs = took
    }

    /** For the Diagnostics screen: how many figures were decoded at their full size, and what that took. */
    private fun report() {
        val gone = (missing + failed).size
        if (decoded == 0 && gone == 0) return
        val now = "{\"decoded\":$decoded,\"held\":${pictures.size},\"failed\":$gone," +
            "\"decodeMs\":${decodeMs.roundToInt()},\"slowestMs\":${slowestMs.roundToInt()}}"
        if (now == reported) return
        reported = now
        Shell.report("playerFigures", now)
    }

    private companion object {
        /** How long an exercise has been on the screen before the figures around it are decoded: longer than it takes to slide in. */
        const val AFTER_MS = 400L
    }
}
