package exercises.app

import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.window.ComposeViewport
import exercises.core.App
import exercises.core.GistSync
import exercises.core.NoNetwork
import exercises.core.json.Js
import exercises.core.orEnglish
import exercises.platform.BrowserClipboard
import exercises.platform.BrowserClock
import exercises.platform.BrowserDevice
import exercises.platform.BrowserEffects
import exercises.platform.BrowserHistory
import exercises.platform.BrowserHost
import exercises.platform.BrowserLanguage
import exercises.platform.BrowserLinks
import exercises.platform.BrowserNetwork
import exercises.platform.BrowserPage
import exercises.platform.BrowserStorage
import exercises.platform.BrowserUserFiles
import exercises.platform.Shell
import exercises.platform.every
import kotlinx.coroutines.MainScope
import kotlin.math.roundToInt

@OptIn(ExperimentalComposeUiApi::class)
fun main() {
    val began = Shell.sinceStartMs()
    Shell.report("app.mainMs", began.roundToInt().toString())

    // Making the app is its start: what the classic app holds is taken into
    // the preview's own data before anything reads it.
    val effects = BrowserEffects()
    val clock = BrowserClock()
    val app = App(
        BrowserStorage(), clock, BrowserDevice(), effects.forOneEngine(), effects.forOneEngine(), history = BrowserHistory,
        // Days and numbers in the device's own words, where the app's font has the letters for them.
        // It is asked at the first of them, which is on the History screen, long after the font is in.
        language = BrowserLanguage.orEnglish(Letters::has),
        // Settings: a backup goes out as a file and comes in as one, and the shell knows of builds and leads out of the app.
        files = BrowserUserFiles, clipboard = BrowserClipboard, host = BrowserHost,
        // Which addresses the app may ask is for the page's policy to say (shell/index.html). Where it does not name GitHub, the app has no way to sync and says so.
        network = if (BrowserNetwork.mayAsk(GistSync.API)) BrowserNetwork else NoNetwork,
    )
    Shell.report("app.dataMs", (Shell.sinceStartMs() - began).roundToInt().toString())
    val session = Session(app, effects, clock)
    session.reportData()

    // The shell's own bar wears the theme that is chosen here, from before the first frame.
    Shell.look(Js.str(app.theme.current()))

    // The shell starts a newer build under this one only while this says yes.
    Shell.quiet { session.quiet() }

    // A key of a keyboard, wherever on the page it was pressed. What it is for
    // is the core's to say.
    BrowserPage.onKey { press -> session.key(press) }

    // The browser's Back, the gesture a phone has for it and the swipe from the
    // edge of a screen: the browser has walked along its trail, and the core
    // takes away what lies on top of the entry it now stands on.
    BrowserHistory.onWent { app.wayBack.went() }

    // A link into the app: the page was opened with one, or is handed one now.
    // Before the first frame, so that the first thing to be seen is what it leads to.
    BrowserLinks.onLink { app.places.follow(it) }

    // A tick on a tile is about today, and a page can stay open past midnight
    // or come back from the background on another day.
    every(30_000) { session.lookAtTheDay() }
    val countdowns = Countdowns(app, clock)
    BrowserPage.onAwayAndBack(
        away = { app.away() },
        back = {
            // Time that passed is caught up on, and what the classic app logged meanwhile is taken in.
            countdowns.back { app.back() }
            session.lookAtTheDay()
            session.reportData()
        },
    )
    countdowns.start(MainScope())
    every(1000) { session.lookAtEffects() }

    // The one way to be rid of what was logged in the preview alone. The
    // routine's engine has read where each série stands and would write that
    // back, so the page starts anew after it, which the shell sees to.
    Shell.offer(
        "Replace v2's data with the classic app's",
        ask = "Everything that was logged or changed in v2 alone is removed. v2 then starts again with the classic app's data as it is now.",
        restart = true,
    ) { app.preview?.replace() }

    // The shell owns the page. Compose gets the one element the shell keeps
    // for the app, by its name, and asks the browser for nothing itself.
    ComposeViewport(
        PAGE,
        configure = {
            // Compose would otherwise fetch a font from fonts.gstatic.com for any
            // letter it cannot draw. The app carries its own font and asks nobody.
            fontFallbackUrl = null
        },
    ) {
        ScrolledFor(session.sight) { Root(session) }
    }
}
