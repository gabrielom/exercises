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
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

/**
 * The small pictures of the grid.
 *
 * A thumbnail is 320 pixels square and 0.4 MB once it is decoded, so the app
 * decodes the ones that are on the screen and keeps a few screens of them.
 * Milestone 0 measured 250 MiB for all 122 figures at their full size, and a
 * phone ends a page that takes that much.
 *
 * Decoding is done on the one thread there is, so it is done one picture to
 * a frame: a row that scrolls into view gets its pictures over the next
 * frames, and the scrolling does not wait for them. The files themselves are
 * small and are kept as they came (0.8 MB for all of them), so a picture that
 * was let go is not fetched again.
 */
internal class Thumbs {
    private val base = Shell.thumbBase()
    private val small = Shell.thumbs()
    private val figureBase = Shell.figureBase()
    private val figures = Shell.figures()

    /** Decoded pictures by exercise. A tile reads its own entry and is drawn again when that changes. */
    private val pictures = mutableStateMapOf<String, ImageBitmap>()

    /** The files as they came, by exercise. */
    private val files = HashMap<String, ByteArray>()
    private val fetching = HashSet<String>()

    /** The exercises whose tiles are on the screen now, or about to be. */
    private val showing = HashSet<String>()

    /** Every exercise that was ever shown, the one shown last at the end. */
    private val order = LinkedHashSet<String>()
    private val wake = Channel<Unit>(Channel.CONFLATED)

    private var decoded = 0
    private var decodeMs = 0.0
    private var missing = 0
    private var reported = ""

    /** The picture of an exercise, or null while there is none to draw. */
    fun picture(exercise: String): ImageBitmap? = pictures[exercise]

    /** A tile of this exercise is on the screen, or the grid is getting it ready. */
    fun shows(exercise: String) {
        showing += exercise
        order.remove(exercise)
        order += exercise
        if (exercise !in pictures) wake.trySend(Unit)
    }

    /** The tile has left the screen. Its picture stays for a while, in case it comes back. */
    fun hides(exercise: String) {
        showing -= exercise
    }

    /** Where the picture of an exercise is, or null if this build has none. */
    private fun address(exercise: String): String? {
        val name = Catalog.imageFor(exercise).substringAfterLast('/')
        return when (name) {
            in small -> base + name
            // A release from before there were thumbnails: the figure itself.
            in figures -> figureBase + name
            else -> null
        }
    }

    /**
     * Fetches and decodes what the screen shows, for as long as it is left
     * running. The newest tiles come first: while the grid is flung, those
     * are the ones still in view when their turn comes.
     */
    suspend fun serve(): Unit = coroutineScope {
        while (true) {
            for (exercise in showing) {
                if (exercise in pictures || exercise in files || exercise in fetching) continue
                val address = address(exercise) ?: continue
                fetching += exercise
                launch {
                    val bytes = Files.bytes(address)
                    fetching -= exercise
                    if (bytes == null) missing++ else files[exercise] = bytes
                    // A file that could not be had is asked for again when its tile next comes into view.
                    if (bytes == null) showing -= exercise
                    wake.trySend(Unit)
                }
            }
            val next = order.lastOrNull { it in showing && it !in pictures && it in files }
            if (next == null) {
                if (fetching.isEmpty()) report()
                wake.receive()
                continue
            }
            decode(next)
            // One picture to a frame.
            withFrameNanos { }
        }
    }

    private fun decode(exercise: String) {
        val bytes = files[exercise] ?: return
        val before = Shell.sinceStartMs()
        try {
            pictures[exercise] = bytes.decodeToImageBitmap()
            decoded++
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            // Not a picture: without this the same bytes would be tried at every frame.
            files.remove(exercise)
            showing -= exercise
            missing++
        }
        decodeMs += Shell.sinceStartMs() - before
        letGo()
    }

    /** Lets go of the pictures that were shown longest ago, down to [KEPT], and of none that is on the screen. */
    private fun letGo() {
        if (pictures.size <= KEPT) return
        val oldest = order.iterator()
        while (pictures.size > KEPT && oldest.hasNext()) {
            val exercise = oldest.next()
            if (exercise !in showing) pictures.remove(exercise)
        }
    }

    /** For the Diagnostics screen: how many pictures were decoded, what that took, and what is held now. */
    fun report() {
        var bytes = 0L
        for (picture in pictures.values) bytes += picture.width.toLong() * picture.height * 4
        val now = "{\"listed\":${small.size},\"decoded\":$decoded,\"held\":${pictures.size},\"failed\":$missing," +
            "\"decodeMs\":${decodeMs.roundToInt()},\"decodedBytes\":$bytes}"
        if (now == reported) return
        reported = now
        Shell.report("figures", now)
    }

    companion object {
        /** How many decoded pictures are kept: a few screens of the widest grid, about 25 MB. */
        const val KEPT = 60
    }
}
