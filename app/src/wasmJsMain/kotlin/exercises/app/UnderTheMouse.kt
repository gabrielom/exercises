package exercises.app

import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.PointerEvent
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.PointerType
import androidx.compose.ui.node.ModifierNodeElement
import androidx.compose.ui.node.PointerInputModifierNode
import androidx.compose.ui.node.requireDensity
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.util.fastFirstOrNull
import exercises.platform.BrowserPage

/**
 * Words that come up beside a mouse that rests on this for a moment, where
 * the classic app has a `title`. The browser brings them up and draws them,
 * and here it is only told which they are ([BrowserPage.says]). A finger gets
 * none, as in the classic app.
 *
 * @param words what they are at a place within this, or null where there are none
 */
internal fun Modifier.saysToAMouse(words: Density.(Offset) -> String?): Modifier = this then SaysToAMouse(words)

private data class SaysToAMouse(val words: Density.(Offset) -> String?) : ModifierNodeElement<SaysToAMouseNode>() {
    override fun create() = SaysToAMouseNode(words)
    override fun update(node: SaysToAMouseNode) {
        node.words = words
    }
}

private class SaysToAMouseNode(var words: Density.(Offset) -> String?) : Modifier.Node(), PointerInputModifierNode {
    // Compose tells what the mouse has left before it tells what it has come to, so the last word is that of the thing under it.
    override fun onPointerEvent(pointerEvent: PointerEvent, pass: PointerEventPass, bounds: IntSize) {
        if (pass != PointerEventPass.Main) return
        val mouse = pointerEvent.changes.fastFirstOrNull { it.type == PointerType.Mouse } ?: return
        BrowserPage.says(if (pointerEvent.type == PointerEventType.Exit) null else requireDensity().words(mouse.position))
    }

    // Heard when something else has taken the mouse, and when this goes from under one that nobody has moved.
    override fun onCancelPointerInput() = BrowserPage.says(null)
}
