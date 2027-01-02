package exercises.app

import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.grid.LazyGridState
import androidx.compose.ui.Modifier
import androidx.compose.ui.node.ModifierNodeElement
import androidx.compose.ui.node.ObserverModifierNode
import androidx.compose.ui.node.SemanticsModifierNode
import androidx.compose.ui.node.invalidateSemantics
import androidx.compose.ui.node.observeReads
import androidx.compose.ui.semantics.SemanticsPropertyReceiver
import androidx.compose.ui.semantics.text
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.util.fastAny

/** Which things a grid or a list has on the screen, by what they are known by. */
internal sealed interface OnScreen {
    fun has(key: String): Boolean

    data class Grid(private val grid: LazyGridState) : OnScreen {
        override fun has(key: String) = grid.layoutInfo.visibleItemsInfo.fastAny { it.key == key }
    }

    data class List(private val list: LazyListState) : OnScreen {
        override fun has(key: String) = list.layoutInfo.visibleItemsInfo.fastAny { it.key == key }
    }
}

/**
 * A cell of a grid, or a line of a list, is told to a screen reader only
 * while the grid has it on the screen.
 *
 * A grid holds more cells than it shows: the row that comes next, made ready
 * ahead of the finger, and rows that have just left, in case they come back.
 * Compose 1.13 tells a screen reader of those as well, each where it or the
 * cell before it in its place last stood, which is anywhere (its
 * ComposeWebSemanticsListener asks only the root whether it has a place; 1.14
 * asks every cell). Until the app is built with 1.14 a cell asks the grid
 * itself, and says nothing while the grid does not count it among what it
 * shows. Nothing is composed anew for it: the grid's list is read where the
 * answer is used (docs/rewrite/M3.md, "What a screen reader is told of a grid").
 */
internal fun Modifier.toldOnScreen(onScreen: OnScreen, key: String): Modifier = this then ToldOnScreen(onScreen, key)

private data class ToldOnScreen(val onScreen: OnScreen, val key: String) : ModifierNodeElement<ToldOnScreenNode>() {
    override fun create() = ToldOnScreenNode(onScreen, key)
    override fun update(node: ToldOnScreenNode) {
        node.onScreen = onScreen
        node.key = key
        node.look()
    }
}

private class ToldOnScreenNode(var onScreen: OnScreen, var key: String) : Modifier.Node(), SemanticsModifierNode, ObserverModifierNode {
    private var shows = false

    // What stands after this in the cell's own row of modifiers, and everything inside the cell, is left out while this is true.
    override val shouldClearDescendantSemantics: Boolean get() = !shows

    // The words of a line that says nothing any more would stay in the page: Compose writes new words over old ones, and leaves the old ones alone where there are none.
    override fun SemanticsPropertyReceiver.applySemantics() { if (!shows) text = AnnotatedString("") }
    override fun onAttach() = look()
    override fun onObservedReadsChanged() = look()

    fun look() {
        var now = false
        observeReads { now = onScreen.has(key) }
        if (now != shows) {
            shows = now
            invalidateSemantics()
        }
    }
}
