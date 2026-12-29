package exercises.app

import androidx.compose.foundation.layout.Spacer
import androidx.compose.runtime.Composable
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asComposeImageBitmap
import androidx.compose.ui.layout.onSizeChanged
import exercises.core.Catalog
import exercises.platform.Files
import exercises.platform.Shell
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import org.jetbrains.skia.Bitmap
import org.jetbrains.skia.Codec
import org.jetbrains.skia.ColorAlphaType
import org.jetbrains.skia.ColorSpace
import org.jetbrains.skia.ColorType
import org.jetbrains.skia.Data
import org.jetbrains.skia.ImageInfo
import org.jetbrains.skia.impl.use
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * The small pictures of the grid, of the row of what comes next, and of the
 * list to find things in.
 *
 * Each is decoded exactly as large as its place on the screen. So a pixel of
 * the picture is a pixel of the screen, and none is passed over or stretched
 * (docs/rewrite/M4.md, "A figure made smaller"). The files hold 480 pixels a
 * side (tools/thumbnails.mjs), as many as a tile of a large phone has.
 *
 * The app decodes the ones that are on the screen and keeps a few screens of
 * them. Milestone 0 measured 250 MiB for all 122 figures at their full size,
 * and a phone ends a page that takes that much.
 *
 * Decoding is done on the one thread there is, so it is done one picture to
 * a frame: a row that scrolls into view gets its pictures over the next
 * frames, and the scrolling does not wait for them. The files themselves are
 * small and are kept as they came (0.8 MB for all of them), so a picture that
 * was let go is not fetched again.
 *
 * A picture goes by the name of its exercise. One that is on the screen a
 * second time and much smaller, in the list that lies over the grid, is a
 * picture of its own, by the name that [inAList] gives it.
 */
internal class Thumbs {
    private val base = Shell.thumbBase()
    private val small = Shell.thumbs()
    private val figureBase = Shell.figureBase()
    private val figures = Shell.figures()

    /** Decoded pictures by their names. A tile reads its own entry and is drawn again when that changes. */
    private val pictures = mutableStateMapOf<String, ImageBitmap>()

    /** The files as they came, by exercise. */
    private val files = HashMap<String, ByteArray>()
    private val fetching = HashSet<String>()

    /** How large the file of an exercise holds its picture, for those that were decoded. */
    private val whole = HashMap<String, Int>()

    /** The pictures that are on the screen now, or about to be, each with how large it is drawn: pixels a side. */
    private val showing = HashMap<String, Int>()

    /** Every picture that was ever shown, the one shown last at the end. */
    private val order = LinkedHashSet<String>()
    private val wake = Channel<Unit>(Channel.CONFLATED)

    private var decoded = 0
    private var decodeMs = 0.0
    private var missing = 0
    private var reported = ""

    /** The picture of this name, or null while there is none to draw. It can be of another size for a moment, when the tile has just changed its own. */
    fun picture(name: String): ImageBitmap? = pictures[name]

    /** A tile with this picture is on the screen, or the grid is getting it ready, and it is to be [side] pixels large there. */
    fun shows(name: String, side: Int) {
        if (side <= 0) return
        showing[name] = side
        order.remove(name)
        order += name
        if (!fits(name)) wake.trySend(Unit)
    }

    /** Whether the picture that is held is the one to draw: as large as its place, or as large as the file has it. */
    private fun fits(name: String): Boolean {
        val held = pictures[name]?.width ?: return false
        val side = showing[name] ?: return true
        return held == side || held < side && held == whole[exerciseOf(name)]
    }

    /** The tile has left the screen. Its picture stays for a while, in case it comes back. */
    fun hides(name: String) {
        showing -= name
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
            for (name in showing.keys) {
                val exercise = exerciseOf(name)
                if (exercise in files || exercise in fetching) continue
                val address = address(exercise) ?: continue
                fetching += exercise
                launch {
                    val bytes = Files.bytes(address)
                    fetching -= exercise
                    if (bytes == null) missing++ else files[exercise] = bytes
                    // A file that could not be had is asked for again when its tile next comes into view.
                    if (bytes == null) showing.keys.removeAll { exerciseOf(it) == exercise }
                    wake.trySend(Unit)
                }
            }
            val next = order.lastOrNull { it in showing && exerciseOf(it) in files && !fits(it) }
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

    private fun decode(name: String) {
        val exercise = exerciseOf(name)
        val bytes = files[exercise] ?: return
        val side = showing[name] ?: return
        val before = Shell.sinceStartMs()
        try {
            pictures[name] = Data.makeFromBytes(bytes).use { data ->
                Codec.makeFromData(data).use { file ->
                    whole[exercise] = file.size.x
                    file.square(min(side, file.size.x))
                }
            }
            decoded++
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            // Not a picture: without this the same bytes would be tried at every frame.
            files.remove(exercise)
            showing -= name
            missing++
        }
        decodeMs += Shell.sinceStartMs() - before
        letGo()
    }

    /**
     * The picture as a square of so many pixels a side. A file of this kind can
     * be read at any smaller size, and each pixel is then the mean of all that it covers.
     */
    private fun Codec.square(side: Int): ImageBitmap {
        val picture = Bitmap()
        check(picture.allocPixels(ImageInfo(side, side, ColorType.N32, ColorAlphaType.PREMUL, ColorSpace.sRGB))) { "no room for $side × $side pixels" }
        readPixels(picture)
        // A picture that may still change is handed to the graphics card again at every frame.
        picture.setImmutable()
        return picture.asComposeImageBitmap()
    }

    /** Lets go of the pictures that were shown longest ago, down to [MOST_PIXELS] together, and of none that is on the screen. */
    private fun letGo() {
        var pixels = pictures.values.sumOf { it.width * it.height }
        val oldest = order.iterator()
        while (pixels > MOST_PIXELS && oldest.hasNext()) {
            val name = oldest.next()
            if (name !in showing) pictures.remove(name)?.let { pixels -= it.width * it.height }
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
        /** 32 MB of decoded pictures are kept: five screens of a phone, three of a tablet. */
        const val MOST_PIXELS = 8_000_000

        /** No exercise is called that. */
        private const val LISTED = " listed"

        fun inAList(exercise: String): String = exercise + LISTED
        private fun exerciseOf(name: String): String = name.removeSuffix(LISTED)
    }
}

/**
 * The small picture of an exercise, as large as fits. Its size is what it is
 * decoded for. Whoever shows it says when it has gone ([Thumbs.hides]). It
 * says nothing that the name under it does not say, so a screen reader is not
 * told of it.
 *
 * @param name the exercise, or what [Thumbs.inAList] makes of it
 */
@Composable
internal fun Thumb(name: String, thumbs: Thumbs, modifier: Modifier) {
    Spacer(
        modifier
            .onSizeChanged { thumbs.shows(name, min(it.width, it.height)) }
            .drawBehind { thumbs.picture(name)?.let { drawPicture(it) } },
    )
}
