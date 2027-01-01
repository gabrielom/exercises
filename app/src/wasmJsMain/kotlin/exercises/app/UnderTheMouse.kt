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
    override fun onPointerEvent(pointerEvent: PointerEvent, pass: PointerEventPass, bounds: IntSize) {
        if (pass != PointerEventPass.Main) return
        val mouse = pointerEvent.changes.fastFirstOrNull { it.type == PointerType.Mouse } ?: return
        say(if (pointerEvent.type == PointerEventType.Exit) null else requireDensity().words(mouse.position))
    }

    override fun onCancelPointerInput() = say(null)

    // What has gone says nothing any more, also when the mouse has not moved since.
    override fun onDetach() = say(null)

    private fun say(now: String?) {
        // The thing that the mouse has come to may have had its say before this one hears that it has left.
        if (now == null && saying !== this) return
        saying = if (now == null) null else this
        BrowserPage.says(now)
    }

    private companion object {
        /** Whose words they are at the moment. */
        var saying: SaysToAMouseNode? = null
    }
}
