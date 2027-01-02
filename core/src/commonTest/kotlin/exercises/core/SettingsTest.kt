package exercises.core

import exercises.core.AppRig.Companion.set
import exercises.core.fakes.FakeClipboard
import exercises.core.fakes.FakeClock
import exercises.core.fakes.FakeDevice
import exercises.core.fakes.FakeFiles
import exercises.core.fakes.FakeGitHub
import exercises.core.fakes.MemoryStorage
import exercises.core.fakes.RecordingEffects
import exercises.core.json.Js
import exercises.core.json.Json
import exercises.core.json.JsonNumber
import kotlin.io.encoding.Base64
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNotNull
import kotlin.test.assertNotSame
import kotlin.test.assertNull
import kotlin.test.assertSame
import kotlin.test.assertTrue

/**
 * Settings, in plain words. That the page and its buttons are the classic
 * app's is what the generated cases hold (family D, `settingsPage` and
 * `tapSettings` in DiffReplay.kt). What stands here is what they cannot
 * show: a question and a list of files that stay open, a device that says no
 * or names a place, and what v2 does otherwise.
 */
class SettingsTest {
    /** A device that is offline. What sync does with GitHub's answers is GistSyncTest's. */
    private object Offline : Network {
        override fun send(request: Request, answered: (Answer?) -> Unit) = answered(null)
    }

    /** Settings on a store that a test fills. It is Friday, 15 January 2027, five in the morning. */
    private class Rig {
        val clock = FakeClock(1_800_000_000_000L, offsetMinutes = -180)
        val storage = MemoryStorage()
        val store = Store(storage, clock, FakeDevice("Mac", listOf("dev-1")))
        val toast = Toast()
        val files = FakeFiles()
        val clipboard = FakeClipboard()
        val theme = Theme(store, toast)
        val settings = Settings(store, clock, English, toast, theme, files, clipboard, GistSync(store, clock, Offline))
        val history = HistoryEngine(store, clock, English, RecordingEffects(), toast, settings)
        val screens = Screens(history = history)

        /** Every message, in the order it came. */
        val said = ArrayList<String>().also { said -> toast.heard = { said += it.text } }

        val page: SettingsPage get() = history.page.value as SettingsPage
        val question: Question? get() = settings.questions.state.value

        /** The History tab, and the gear on it. */
        fun shown() = apply {
            screens.show(Screens.HISTORY)
            if (history.page.value !is SettingsPage) assertTrue(history.openSettings())
        }

        fun stored(key: String, text: String) = apply { store.set(key, Json.parse(text)) }

        fun connected(lastSync: Long = clock.now - 20 * 3_600_000) =
            stored("sync", """{"token":"ghp_notARealToken","gistId":"0123456789abcdef","auto":true,"lastSync":$lastSync}""")

        fun log(vararg reps: Int) = stored("log", reps.withIndex().joinToString(",", "[", "]") { (i, v) -> """{"t":${clock.now - 1000 + i},"d":"2027-01-15","ex":"push-up","mode":"reps","v":$v}""" })

        fun take(): List<String> = said.toList().also { said.clear() }
    }

    private val backup = """{"app":"exercises","v":1,"log":[{"t":1,"d":"2026-01-01","ex":"push-up","mode":"reps","v":9}],"settings":{"theme":"dark"}}"""

    // ————— a file goes out —————

    @Test fun anExportIsAFileOfTheDayWithAllThatIsStored() {
        val rig = Rig().log(10, 12).shown()
        assertEquals("2 sets", rig.page.sets)
        rig.settings.export()
        val (name, text) = rig.files.out.single()
        assertEquals("exercises-backup-2027-01-15.json", name)
        assertEquals(rig.store.exportData(), text)
        assertEquals(listOf("Backup downloaded"), rig.take())

        // Read in again it is the same data.
        val other = Rig().shown()
        other.settings.import()
        other.files.choose(text)
        assertEquals(rig.store.log().map(Json::stringify), other.store.log().map(Json::stringify))
        assertEquals("2 sets", other.page.sets)
    }

    @Test fun whereADeviceSaysWhereTheFileIsTheMessageNamesTheLastFolder() {
        val rig = Rig().shown()
        rig.files.folder = "/Users/somebody/Downloads"
        rig.settings.export()
        assertEquals(listOf("Saved to Downloads/exercises-backup-2027-01-15.json"), rig.take())
        rig.files.refuses = "the disk is full"
        rig.settings.export()
        assertEquals(listOf("Export failed: the disk is full"), rig.take())
        assertEquals(1, rig.files.out.size)
    }

    // ————— a file comes in —————

    @Test fun aFileThatIsChosenIsAddedToWhatIsStored() {
        val rig = Rig().log(10, 12).shown()
        val before = rig.page
        rig.settings.import()
        assertTrue(rig.files.open)
        assertTrue(rig.settings.busy, "a new build would start while the list of files is open, and the file would come to nothing")
        rig.files.choose(backup)
        assertFalse(rig.settings.busy)
        assertEquals(listOf("Backup imported · 1 new set"), rig.take())
        assertNotSame(before, rig.page)
        assertEquals(listOf("3 sets", Theme.DARK), listOf(rig.page.sets, rig.page.theme))
        assertEquals("dark", Js.str(rig.theme.current()), "no theme was chosen here, so the file's is worn, and at once")

        // The theme that is chosen here stays.
        rig.settings.choose(Theme.LIGHT)
        rig.settings.import()
        rig.files.choose(backup)
        assertEquals(listOf("Backup imported · no new sets"), rig.take())
        assertEquals(listOf("3 sets", Theme.LIGHT), listOf(rig.page.sets, rig.page.theme))
        rig.settings.import()
        rig.files.choose(backup.replace("\"log\":[", """"log":[{"t":2,"d":"2026-01-01","ex":"push-up"},{"t":3,"d":"2026-01-01","ex":"push-up"},"""))
        assertEquals(listOf("Backup imported · 2 new sets"), rig.take())
        assertEquals("5 sets", rig.page.sets)
    }

    @Test fun whereNothingCanBeAddedTheMessageSaysWhy() {
        val rig = Rig().log(10, 12).shown()
        val page = rig.page
        fun choose(text: String) = rig.settings.import().also { rig.files.choose(text) }
        choose(backup.replace("\"t\":1", "\"t\":null"))
        assertEquals(listOf("Import failed: This backup file is damaged"), rig.take())
        rig.storage.quota = 0
        choose(backup)
        assertEquals(listOf("Import failed: No room left on this device"), rig.take())
        rig.storage.quota = null
        // Something else has written here what is no log.
        for (text in listOf("{}", "[null]")) {
            rig.storage.map["exercises.log"] = text
            choose(backup)
            assertEquals(listOf("Import failed: What is stored on this device cannot be read"), rig.take(), text)
            assertEquals(text, rig.storage.map["exercises.log"])
        }
        assertFalse(rig.settings.busy)
        assertSame(page, rig.page, "nothing was added, so nothing is drawn")
    }

    @Test fun noFileAndAFileThatIsNoBackupChangeNothing() {
        val rig = Rig().log(10, 12).shown()
        val before = Json.stringify(rig.store.get("log")!!)
        val page = rig.page
        rig.settings.import()
        rig.files.chooseNone()
        assertFalse(rig.settings.busy)
        assertEquals(emptyList(), rig.take())
        // What is no JSON, what is no backup, and what a device cannot read.
        for ((file, why) in listOf("{" to "Not an Exercises backup file", "" to "Not an Exercises backup file", """{"app":"other","log":[]}""" to "Not an Exercises backup file", "null" to "Not an Exercises backup file")) {
            rig.settings.import()
            rig.files.choose(file)
            assertEquals(listOf("Import failed: $why"), rig.take(), file)
            assertFalse(rig.settings.busy, file)
        }
        rig.settings.import()
        rig.files.chooseUnreadable("the file has gone")
        assertEquals(listOf("Import failed: the file has gone"), rig.take())
        assertFalse(rig.settings.busy)
        assertEquals(before, Json.stringify(rig.store.get("log")!!))
        assertSame(page, rig.page, "nothing has changed, so nothing is drawn")
    }

    @Test fun aFileThatComesWhenAnotherScreenShowsIsTakenAndDrawsNothing() {
        val rig = Rig().shown()
        rig.settings.import()
        rig.screens.show(Screens.EXERCISES)
        rig.files.choose(backup)
        assertEquals(listOf("Backup imported · 1 new set"), rig.take())
        assertEquals(1, rig.store.log().size)
        assertNull(rig.history.page.value)
    }

    // ————— what asks first —————

    @Test fun aResetAsksFirstAndDoesNothingOnANo() {
        val rig = Rig().log(10).stored("wlog", """[{"t":5,"d":"2026-12-01","ex":"push-up","from":1,"to":2}]""").shown()
        val before = rig.store.exportData()
        val told = ArrayList<List<String>>()
        rig.settings.questions.comeOrGone = { told += rig.settings.questions.over().map { it.name } }

        rig.settings.reset()
        val asked = assertNotNull(rig.question)
        assertEquals(listOf("Delete all logged sets and preferences on this device?"), asked.paragraphs)
        assertEquals(listOf("Delete", "Cancel"), listOf(asked.yes, asked.no))
        assertTrue(rig.settings.busy)
        assertEquals(listOf(listOf("question")), told)
        assertTrue(rig.settings.questions.no())
        assertNull(rig.question)
        assertFalse(rig.settings.busy)
        assertEquals(listOf(listOf("question"), listOf()), told)
        assertFalse(rig.settings.questions.no(), "there was nothing left to say no to")

        rig.settings.resetWeights()
        assertEquals(
            listOf("Clear every recorded weight change, on this device and in the gist?", "Logged sets are kept, so changes visible from your training history stay."),
            rig.question!!.paragraphs,
        )
        assertEquals("Clear", rig.question!!.yes)
        // Back does what "Cancel" does.
        rig.settings.questions.over().single().close()
        assertNull(rig.question)
        assertEquals(before, rig.store.exportData())
        assertEquals(emptyList(), rig.take())
        rig.settings.questions.yes()
        assertEquals(before, rig.store.exportData(), "a yes to no question did something")
    }

    @Test fun onAYesTheQuestionGoesAndThenItIsDone() {
        val rig = Rig().log(10).stored("wlog", """[{"t":5,"d":"2026-12-01","ex":"push-up","from":1,"to":2},{"t":6,"d":"2026-12-02","ex":"push-up","deleted":true}]""").shown()
        val left = ArrayList<Int>()
        rig.settings.questions.comeOrGone = { if (rig.question == null) left += rig.store.liveWeightLog().size }
        rig.settings.resetWeights()
        rig.settings.questions.yes()
        assertEquals(listOf(1), left, "the question goes first, and once")
        assertEquals(listOf("Clearing…", "Cleared 1 recorded weight change"), rig.take())
        assertEquals(1, rig.store.log().size, "what was logged stays")
        // They are records that say so, for the other devices, and not gone without a word.
        assertEquals(listOf(true, true), rig.store.weightLog().map { Js.truthy(Js.prop(it, "deleted")) })
        rig.settings.resetWeights()
        rig.settings.questions.yes()
        assertEquals(listOf("Clearing…", "Nothing to clear"), rig.take())

        rig.connected().stored("settings", """{"theme":"dark"}""")
        rig.settings.reset()
        rig.settings.questions.yes()
        assertEquals(listOf("Data reset"), rig.take())
        assertEquals(listOf("0 sets", Theme.AUTO), listOf(rig.page.sets, rig.page.theme), "Settings stay on the screen and show that nothing is left")
        assertIs<SyncSetup>(rig.page.sync)
        assertEquals(0, rig.store.weightLog().size)
    }

    @Test fun clearingTheWeightChangesDrawsThePageAgain() {
        val rig = Rig().connected().shown()
        fun synced() = (rig.page.sync as SyncStatus).synced
        rig.clock.advance(2 * 3_600_000)
        rig.settings.resetWeights()
        assertEquals("20 h ago", synced(), "between two drawings the page stays as it is")
        rig.settings.questions.yes()
        assertEquals("22 h ago", synced())
    }

    @Test fun whileAQuestionIsOpenNothingUnderItIsTaken() {
        val rig = Rig().log(10).connected().shown()
        rig.settings.reset()
        val asked = rig.question
        val page = rig.page
        rig.settings.resetWeights()
        assertSame(asked, rig.question, "one question was asked over another")
        rig.settings.export()
        rig.settings.import()
        rig.settings.choose(Theme.DARK)
        rig.settings.toggleCode()
        assertEquals(emptyList(), rig.files.out)
        assertFalse(rig.files.open)
        assertNull(rig.clipboard.holds)
        assertSame(page, rig.page)
        assertEquals(emptyList(), rig.take())
        rig.settings.questions.no()
        rig.settings.choose(Theme.DARK)
        assertEquals(Theme.DARK, rig.page.theme)
    }

    @Test fun aQuestionThatIsOpenStaysWhateverElseIsAsked() {
        val questions = Questions()
        val done = ArrayList<String>()
        questions.ask(Question("First?", yes = "Yes") { done += "the first" })
        questions.ask(Question("Second?", yes = "Yes") { done += "the second" })
        assertEquals("First?", questions.state.value?.text)
        questions.yes()
        assertNull(questions.state.value, "the second waited behind the first")
        assertEquals(listOf("the first"), done)
    }

    // ————— the theme, and what is not on the page —————

    @Test fun oneOfTheThreeThemesIsChosenAndNoOther() {
        val rig = Rig().stored("settings", """{"theme":"sepia","more":1}""").shown()
        assertNull(rig.page.theme, "none of the three is marked for a theme that is none of them")
        rig.settings.choose("blue")
        assertEquals("""{"theme":"sepia","more":1}""", Json.stringify(rig.store.get("settings")!!))
        for (theme in listOf(Theme.LIGHT, Theme.AUTO, Theme.DARK)) {
            rig.settings.choose(theme)
            assertEquals(theme, rig.page.theme)
        }
        assertEquals("""{"theme":"dark","more":1}""", Json.stringify(rig.store.get("settings")!!), "whatever else is in the settings stays")
        assertEquals(emptyList(), rig.take(), "this is seen, and nothing is said of it")
        // A list with a theme in it is written like that theme and is none, as JavaScript compares the two.
        rig.stored("settings", """{"theme":["dark"]}""").screens.show(Screens.EXERCISES)
        assertNull(rig.shown().page.theme)
    }

    @Test fun aButtonThatIsNotOnThePageDoesNothing() {
        val rig = Rig().log(10).connected()
        val before = rig.store.exportData()
        fun all() {
            with(rig.settings) {
                export(); import(); resetWeights(); questions.no(); reset(); questions.no(); choose(Theme.DARK); toggleCode(); copyCode()
            }
        }
        all()
        rig.screens.show(Screens.HISTORY)
        all()
        assertEquals(before, rig.store.exportData())
        assertEquals(emptyList(), rig.files.out)
        assertFalse(rig.files.open)
        assertFalse(rig.settings.busy)
        assertNull(rig.clipboard.holds)
        assertEquals(emptyList(), rig.take())
    }

    // ————— sync, as far as the page speaks of it —————

    @Test fun theSetupCodeIsShownAndCopiedAtOnceAndNeverWaitsOnThePage() {
        val rig = Rig().connected().shown()
        fun status() = rig.page.sync as SyncStatus
        assertEquals(listOf("20 h ago", "0123456", null), status().let { listOf(it.synced, it.gist, it.code) })
        rig.settings.copyCode()
        assertNull(rig.clipboard.holds, "there is no code on the page to copy")

        rig.settings.toggleCode()
        val code = assertNotNull(status().code)
        assertTrue(code.startsWith("exsync1:"))
        assertEquals("""{"t":"ghp_notARealToken","g":"0123456789abcdef"}""", Base64.decode(code.removePrefix("exsync1:")).decodeToString())
        assertEquals(code, rig.clipboard.holds)
        assertEquals(listOf("Setup code copied — paste it on the other device"), rig.take())
        rig.clipboard.takes = false
        rig.settings.copyCode()
        assertEquals(listOf("Clipboard unavailable — select the code below and copy it"), rig.take())
        rig.settings.toggleCode()
        assertNull(status().code)
        assertEquals(emptyList(), rig.take(), "hiding it copies nothing")

        // Left on the page it is gone when Settings come on again, whichever way they were left.
        rig.settings.toggleCode()
        rig.history.closeSettings()
        rig.shown()
        assertNull(status().code)
        rig.settings.toggleCode()
        rig.screens.show(Screens.EXERCISES)
        rig.shown()
        assertNull(status().code)

        // Another tab of the app has ended the sync meanwhile, and this page still says otherwise.
        rig.settings.toggleCode()
        rig.take()
        rig.stored("sync", "null")
        rig.settings.copyCode()
        assertEquals(listOf("Nothing to copy — this device is not connected"), rig.take())
        rig.settings.toggleCode()
        assertIs<SyncSetup>(rig.page.sync)
    }

    @Test fun whenSomethingWasIsSaidRoundedToWhatMatters() {
        val rig = Rig()
        val minute = 60_000L
        fun synced(ago: Long): String {
            rig.connected(rig.clock.now - ago)
            rig.screens.show(Screens.EXERCISES)
            return (rig.shown().page.sync as SyncStatus).synced
        }
        assertEquals(
            listOf("just now", "just now", "1 min ago", "59 min ago", "1 h ago", "2 h ago", "24 h ago", "1/14/2027", "12/31/2026", "just now"),
            listOf(0, 29_999, 30_000, 59 * minute, 60 * minute, 90 * minute, 24 * 60 * minute - 30_001, 24 * 60 * minute, 15 * 24 * 60 * minute, -5 * minute).map { synced(it) },
        )
        fun stored(connection: String): String {
            rig.stored("sync", connection).screens.show(Screens.EXERCISES)
            return (rig.shown().page.sync as SyncStatus).synced
        }
        assertEquals("never", stored("""{"token":"a","gistId":"b"}"""))
        // What is no moment, and one before JavaScript's calendar begins.
        for (none in listOf("\"soon\"", "[]", "-9000000000000000")) assertEquals("Invalid Date", stored("""{"token":"a","gistId":"b","lastSync":$none}"""), none)
        // JavaScript drops what is behind the point: half a millisecond before 1970 is 1970.
        rig.clock.offsetMinutes = 0
        assertEquals("1/1/1970", stored("""{"token":"a","gistId":"b","lastSync":-0.5}"""))
    }

    @Test fun aSetupCodeIsMadeOfATokenAndAGistAndOfNothingLess() {
        val rig = Rig()
        fun code(connection: String): String? = Sync(rig.stored("sync", connection).store, rig.clock).setupCode()
        for (half in listOf("null", "{}", """{"token":"a"}""", """{"gistId":"b"}""", """{"token":"","gistId":"b"}""", """{"token":"a","gistId":""}""")) assertNull(code(half), half)
        // One byte for each character, as the classic app's btoa writes it, and nothing for a character that is more than a byte.
        assertEquals("exsync1:eyJ0Ijoi6SIsImciOiJiIn0=", code("""{"token":"é","gistId":"b"}"""))
        assertNull(code("""{"token":"ł","gistId":"b"}"""))
    }

    @Test fun theDevicesAreNamedWithThisOneFirst() {
        val rig = Rig().connected().stored("device", """{"id":"me","name":"Mac"}""")
        val now = rig.clock.now
        rig.stored("devices", """{"a":{"id":"a","name":"iPhone","seen":${now - 3_600_000}},"b":{"id":"b","name":"iPhone","seen":${now - 60_000}},"me":{"id":"me","name":"Mac","seen":${now - 7_200_000}},"c":{"id":"c","name":"iPad"}}""")
        val devices = (rig.shown().page.sync as SyncStatus).devices
        assertEquals(listOf("Mac", "iPhone", "iPhone 2", "iPad"), devices.map { it.name })
        assertEquals(listOf("Mac · 2 h ago · this device", "iPhone · 1 min ago", "iPhone 2 · 1 h ago", "iPad · never"), devices.map { it.title })
    }

    // ————— in the app —————

    @Test fun inTheAppTheQuestionLiesOnTopAndEscapeAndBackAreANo() {
        val rig = AppRig()
        rig.classic.logSet(set("push-up"))
        val app = rig.start()
        app.screens.show(Screens.HISTORY)
        app.history.openSettings()
        assertTrue(app.quiet())
        fun question() = app.settings.questions.state.value

        app.settings.reset()
        assertFalse(app.quiet(), "a waiting build would take the question away")
        assertEquals(listOf("push 1"), rig.history.log.toList())
        assertFalse(app.keyboard("Enter", alone = true), "a key said yes")
        assertNotNull(question())
        assertTrue(app.keyboard("Escape", alone = false))
        assertNull(question())
        rig.history.land()
        assertTrue(app.quiet())

        app.settings.reset()
        rig.history.back()
        assertNull(question())
        assertFalse(rig.history.left)
        assertEquals(1, app.store.log().size)
        assertTrue(app.history.page.value is SettingsPage)
    }

    @Test fun inThePreviewAResetSaysThatTheClassicAppsDataComeBack() {
        val rig = AppRig()
        rig.classic.logSet(set("push-up"))
        val theirs = rig.theirs()
        val app = rig.start()
        app.store.logSet(set("pull-up"))
        app.screens.show(Screens.HISTORY)
        app.history.openSettings()
        app.settings.reset()
        assertEquals(Preview.ON_RESET, app.settings.questions.state.value!!.paragraphs.last())
        app.settings.questions.yes()
        assertEquals(0, app.store.log().size)
        assertEquals(theirs, rig.theirs(), "the classic app's data were touched")
        // The next start is a first one: what the classic app holds, and nothing of what was logged here.
        assertEquals(listOf("push-up"), AppRig.exercises(rig.start().store))
    }

    @Test fun inThePreviewClearingTheWeightChangesSaysThatTheClassicAppKeepsItsOwn() {
        val rig = AppRig()
        Rules(rig.classic, rig.playerFx, Toast()).setWeight(Catalog.byId("pec-deck")!!, JsonNumber(35))
        val theirs = rig.theirs()
        val gitHub = FakeGitHub()
        rig.network = gitHub
        fun asked(app: App): List<String> {
            app.screens.show(Screens.HISTORY)
            app.history.openSettings()
            app.settings.resetWeights()
            return app.settings.questions.state.value!!.paragraphs
        }

        val app = rig.start()
        assertEquals(1, app.store.liveWeightLog().size, "taken in from the classic app")
        val words = asked(app)
        assertEquals(Preview.ON_CLEARING_WEIGHTS, words.last())
        app.settings.questions.yes()
        assertEquals(0, app.store.liveWeightLog().size)
        assertEquals(theirs, rig.theirs(), "the classic app's data were touched")
        assertEquals(0, rig.start().store.liveWeightLog().size, "and they do not come back from there, as after a reset of everything")

        // With a gist the two share what is cleared, and the classic app's words are right.
        app.settings.connect("ghp_notARealToken")
        gitHub.answerAll()
        assertTrue(app.sync.connected)
        assertEquals(words.dropLast(1), asked(app))
        app.settings.questions.no()

        // After the cutover there is no preview to speak of.
        assertEquals(words.dropLast(1), asked(AppRig().live()))
    }

    @Test fun theAppHandsItsFilesAndItsClipboardToSettings() {
        val rig = AppRig()
        val files = FakeFiles()
        val clipboard = FakeClipboard()
        val app = App(rig.storage, rig.clock, rig.device, rig.playerFx.effects, rig.routineFx.effects, files = files, clipboard = clipboard, network = Offline)
        app.screens.show(Screens.HISTORY)
        app.history.openSettings()
        app.settings.export()
        assertEquals(1, files.out.size)
        app.settings.import()
        assertFalse(app.quiet())
        files.chooseNone()
        assertTrue(app.quiet())
        app.store.set("sync", Json.parse("""{"token":"a","gistId":"b"}"""))
        app.screens.show(Screens.HISTORY)
        app.settings.toggleCode()
        assertNotNull(clipboard.holds)
        // The theme button of the other screens and the three of Settings are one theme.
        app.settings.choose(Theme.DARK)
        assertEquals("auto", app.theme.next())
    }

    @Test fun anAppThatWasHandedNeitherSaysSo() {
        val rig = AppRig()
        val app = rig.start()
        val said = ArrayList<String>()
        app.toast.heard = { said += it.text }
        app.screens.show(Screens.HISTORY)
        app.history.openSettings()
        app.settings.export()
        app.settings.import()
        assertEquals(listOf("Export failed: this build cannot reach your files", "Import failed: this build cannot reach your files"), said)
        assertTrue(app.quiet())
    }
}
