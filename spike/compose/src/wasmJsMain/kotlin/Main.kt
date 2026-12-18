package spike.compose

import androidx.compose.ui.window.ComposeViewport
import kotlinx.browser.document
import spike.platform.nowMs
import spike.platform.shellReport

fun main() {
    shellReport("app.mainMs", nowMs().toString())
    // The shell owns the page. Compose gets one element and empties it.
    val root = document.getElementById("app") ?: return
    ComposeViewport(
        root,
        configure = {
            // Compose would otherwise fetch fallback fonts from fonts.gstatic.com for
            // any glyph it cannot draw. The app carries its own font and asks nobody.
            fontFallbackUrl = null
        },
    ) {
        Spike()
    }
}
