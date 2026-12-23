package exercises.app

import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.window.ComposeViewport
import exercises.platform.BrowserClock
import exercises.platform.BrowserDevice
import exercises.platform.BrowserEffects
import exercises.platform.BrowserPage
import exercises.platform.BrowserStorage
import exercises.platform.Shell
import exercises.platform.every

@OptIn(ExperimentalComposeUiApi::class)
fun main() {
    Shell.report("app.mainMs", Shell.sinceStartMs().toString())

    val effects = BrowserEffects()
    val app = App(BrowserStorage(), BrowserClock(), BrowserDevice(), effects.forOneEngine(), effects.forOneEngine())
    app.start()
    val session = Session(app)

    // The shell starts a newer build under this one only while this says yes.
    Shell.quiet { session.quiet() }

    // A tick on a tile is about today, and a page can stay open past midnight
    // or come back from the background on another day.
    every(30_000) { session.lookAtTheDay() }
    BrowserPage.onAwayAndBack(away = { }, back = { session.lookAtTheDay() })
    every(250) { if (!app.quiet()) app.tick() }

    // The shell owns the page. Compose gets the one element the shell keeps
    // for the app, by its name, and asks the browser for nothing itself.
    ComposeViewport(
        "app",
        configure = {
            // Compose would otherwise fetch a font from fonts.gstatic.com for any
            // letter it cannot draw. The app carries its own font and asks nobody.
            fontFallbackUrl = null
        },
    ) {
        Root(session)
    }
}
