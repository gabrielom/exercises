package exercises.app

import androidx.compose.foundation.IndicationNodeFactory
import androidx.compose.foundation.interaction.InteractionSource
import androidx.compose.foundation.interaction.PressInteraction
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.ContentDrawScope
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.node.DelegatableNode
import androidx.compose.ui.node.DrawModifierNode
import androidx.compose.ui.node.invalidateDraw
import kotlinx.coroutines.launch

/**
 * How a button is drawn while a finger rests on it: what the classic app
 * writes as `:active`. It is there at the touch and gone at the lift, with
 * nothing in between.
 *
 * Given to a `clickable` as its indication, it costs a button nothing until
 * the button is first touched: nothing is composed for it, and the look is a
 * matter of drawing alone.
 */
internal class Pressed(private val draw: ContentDrawScope.() -> Unit) : IndicationNodeFactory {
    override fun create(interactionSource: InteractionSource): DelegatableNode = PressedNode(interactionSource, draw)
    override fun equals(other: Any?): Boolean = other is Pressed && other.draw === draw
    override fun hashCode(): Int = draw.hashCode()

    companion object {
        /** The whole button a little smaller, about its middle. */
        fun shrunkTo(share: Float) = Pressed {
            val button = this
            scale(share) { button.drawContent() }
        }

        /** A round field behind what the button shows. */
        fun onRound(field: Color) = Pressed {
            drawField(field, size.minDimension)
            drawContent()
        }
    }
}

private class PressedNode(
    private val source: InteractionSource,
    private val drawPressed: ContentDrawScope.() -> Unit,
) : Modifier.Node(), DrawModifierNode {
    private var presses = 0

    override fun onAttach() {
        coroutineScope.launch {
            source.interactions.collect { interaction ->
                when (interaction) {
                    is PressInteraction.Press -> presses++
                    is PressInteraction.Release, is PressInteraction.Cancel -> if (presses > 0) presses--
                }
                invalidateDraw()
            }
        }
    }

    override fun ContentDrawScope.draw() {
        if (presses > 0) drawPressed() else drawContent()
    }
}
