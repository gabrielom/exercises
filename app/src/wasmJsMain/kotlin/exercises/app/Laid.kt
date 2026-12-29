package exercises.app

import androidx.compose.foundation.layout.Spacer
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.toSize
import exercises.platform.OverTheCanvas

/** The element of the page that the app draws in, by its name. */
internal const val PAGE = "app"

/**
 * Keeps the place of an element of the page that lies over the canvas, and
 * keeps the element there while the page is scrolled. The element is the
 * browser's own and knows nothing of what the app draws over it. It goes when
 * this does.
 *
 * @param hidden something lies over the whole of it, and it is not there
 * @param covers what is drawn over a part of it, in the pixels of the canvas. It is cut out there
 * @param onThere it is on the page for the first time
 */
@Composable
internal fun Laid(element: OverTheCanvas, modifier: Modifier, hidden: Boolean = false, covers: List<Rect> = emptyList(), onThere: () -> Unit = {}) {
    val density = LocalDensity.current.density
    val place = remember(element) { Place(element, onThere) }
    SideEffect { place.put(hidden, covers, density) }
    DisposableEffect(element) { onDispose { element.remove() } }
    // Told in the frame that moves it, so that the element moves with what is drawn around it.
    Spacer(modifier.onGloballyPositioned { place.moved(Rect(it.positionInRoot(), it.size.toSize())) })
}

private class Place(private val element: OverTheCanvas, private val onThere: () -> Unit) {
    private var at: Rect? = null
    private var hidden = false
    private var covers = emptyList<Rect>()
    private var density = 1f
    private var there = false

    fun put(hidden: Boolean, covers: List<Rect>, density: Float) {
        this.hidden = hidden
        this.covers = covers
        this.density = density
        put()
    }

    fun moved(to: Rect) {
        at = to
        put()
    }

    private fun put() {
        val at = at
        if (at == null || hidden) return element.hide()
        fun points(pixels: Float) = pixels / density.toDouble()
        element.place(
            points(at.left), points(at.top), points(at.width), points(at.height),
            covers.map { OverTheCanvas.Cover(points(it.left), points(it.top), points(it.right), points(it.bottom)) },
        )
        if (!there) {
            there = true
            onThere()
        }
    }
}
