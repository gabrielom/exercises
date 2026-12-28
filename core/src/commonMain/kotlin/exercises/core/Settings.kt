package exercises.core

import exercises.core.json.Js
import exercises.core.json.JsonNull
import exercises.core.json.JsonNumber
import exercises.core.json.JsonParseException
import exercises.core.json.JsonValue
import kotlin.math.abs
import kotlin.math.truncate

/**
 * Settings: what stands on the page, and what its buttons do. This is the
 * part of the classic app's js/app.js behind them, with its words for every
 * message and every question. The page itself is one of the History screen's
 * ([HistoryEngine.openSettings]), which draws it.
 *
 * A button that is not on the page does nothing, and while a question is
 * open none does.
 *
 * What leaves the app and comes into it goes through [UserFiles] and
 * [Clipboard]. Both are asked within the tap: a browser opens a list of files
 * and writes to the clipboard only for as long as it is answering one.
 */
class Settings(
    private val store: Store,
    private val clock: Clock,
    private val language: Language,
    private val toast: Toast,
    private val theme: Theme,
    private val files: UserFiles = NoUserFiles,
    private val clipboard: Clipboard = NoClipboard,
    /** What has to be said besides the classic app's words before all data are deleted ([reset]), or null. */
    private val resetNote: String? = null,
) {
    /** What is being asked before something is taken away. It lies over everything else. */
    val questions = Questions()

    private val sync = Sync(store, clock)

    /** The setup code is on the page, until it is hidden again or another page of the History screen is drawn ([left]). */
    private var codeShown = false

    /** A list of files is open, as far as is known here. */
    private var choosing = false

    /** The page as it stands on the screen, or null while another one shows. */
    internal var shown: () -> SettingsPage? = { null }

    /** Draws the screen again. */
    internal var redraw: () -> Unit = {}

    /** Something is under way that a new start of the app would take away: a question is open, or a file is being chosen. */
    val busy: Boolean get() = questions.state.value != null || choosing

    /** What a tap can reach: the page, unless a question lies over it. */
    private fun page(): SettingsPage? = if (questions.state.value == null) shown() else null

    // ————— your data —————

    /** "Export": every set, hold and weight change goes out as a file. Where it went is said in a message. */
    fun export() {
        if (page() == null) return
        files.save(
            name = "exercises-backup-${store.today()}.json",
            text = store.exportData(),
            saved = { path -> toast.say(if (path == null) "Backup downloaded" else "Saved to " + path.split('/').takeLast(2).joinToString("/")) },
            failed = { why -> toast.say("Export failed: $why") },
        )
    }

    /**
     * "Import": a file is chosen, and what it holds takes the place of what
     * is stored here. Nothing of a file that is no backup is taken. The
     * classic app says what the browser found wrong with such a file. Here
     * it is told what it is not.
     */
    fun import() {
        if (page() == null) return
        choosing = true
        files.choose(
            chosen = { text ->
                choosing = false
                take(text)
            },
            none = { choosing = false },
            failed = { why ->
                choosing = false
                toast.say("Import failed: $why")
            },
        )
    }

    private fun take(text: String) {
        try {
            store.importData(text)
        } catch (e: JsonParseException) {
            toast.say("Import failed: $NO_BACKUP")
            return
        } catch (e: ImportException) {
            toast.say("Import failed: ${e.message}")
            return
        }
        toast.say("Backup imported")
        redraw()
    }

    /** "Reset weight changes", which asks first. Every record that a weight was changed goes. What was logged stays, and with it the changes that can be read from it. */
    fun resetWeights() {
        if (page() == null) return
        questions.ask(Question(CLEAR_WEIGHTS, yes = "Clear") {
            toast.say("Clearing…")
            val n = store.clearWeightChanges()
            toast.say(if (n > 0) "Cleared $n recorded weight change" + (if (n == 1) "" else "s") else "Nothing to clear")
            redraw()
        })
    }

    /** "Reset all data", which asks first. Everything that this app keeps on the device goes, sync's token with it. */
    fun reset() {
        if (page() == null) return
        questions.ask(Question(DELETE_ALL, yes = "Delete", note = resetNote) {
            store.resetAll()
            toast.say("Data reset")
            redraw()
        })
    }

    // ————— the theme —————

    /** One of the three themes ([SettingsWords.THEMES]) is chosen. */
    fun choose(theme: String) {
        if (page() == null || SettingsWords.THEMES.none { it.first == theme }) return
        this.theme.set(theme)
        redraw()
    }

    // ————— the setup code —————

    /** "Setup code" and "Hide setup code". It is copied as it comes on, so that one tap is enough. */
    fun toggleCode() {
        if (page()?.sync !is SyncStatus) return
        codeShown = !codeShown
        redraw()
        if (codeShown) copy()
    }

    /** "Copy", under the setup code. */
    fun copyCode() {
        if ((page()?.sync as? SyncStatus)?.code != null) copy()
    }

    private fun copy() {
        val code = sync.setupCode()
        if (code == null) {
            toast.say("Nothing to copy — this device is not connected")
            return
        }
        clipboard.copy(code) { copied ->
            toast.say(if (copied) "Setup code copied — paste it on the other device" else "Clipboard unavailable — select the code below and copy it")
        }
    }

    // ————— the page —————

    /** The History screen draws another page. The setup code never waits on this one behind the user's back. */
    internal fun left() {
        codeShown = false
    }

    internal fun draw(): SettingsPage {
        val sets = store.log().size
        val chosen = theme.current()
        return SettingsPage(
            sync = card(),
            sets = language.number(sets.toDouble()) + if (sets == 1) " set" else " sets",
            theme = SettingsWords.THEMES.firstOrNull { Js.strictEquals(chosen, it.first) }?.first,
        )
    }

    private fun card(): SyncCard {
        val c = store.get("sync")
        if (c == null || !Js.truthy(c)) return SyncSetup
        return SyncStatus(
            synced = ago(Js.prop(c, "lastSync")),
            devices = sync.devices().map { d -> SyncedDevice(Js.str(d["label"]), ago(d["seen"]), self = Js.truthy(d["self"])) },
            gist = Js.str(Js.prop(c, "gistId")).take(7),
            code = if (codeShown) sync.setupCode() else null,
        )
    }

    /** How long ago a moment was: "never", "just now", "3 min ago", "20 h ago", and from a day on which day it was. The classic app's agoLabel. */
    private fun ago(then: JsonValue?): String {
        if (!Js.truthy(then)) return "never"
        val minutes = Js.round((clock.nowMs() - Js.num(then)) / 60_000.0)
        return when {
            minutes < 1 -> "just now"
            minutes < 60 -> Js.str(minutes) + " min ago"
            minutes < 24 * 60 -> Js.str(Js.round(minutes / 60)) + " h ago"
            else -> dayOf(then) ?: "Invalid Date"
        }
    }

    /** The day of a moment in figures, or null for what is no moment. */
    private fun dayOf(then: JsonValue?): String? {
        val ms = truncate((then as? JsonNumber)?.value ?: return null)
        // JavaScript's calendar ends there.
        return if (abs(ms) <= 8.64e15) Calendar.day(clock.localDay(ms.toLong()))?.let(language::date) else null
    }

    internal companion object {
        const val NO_BACKUP = "Not an Exercises backup file"
        const val CLEAR_WEIGHTS = "Clear every recorded weight change, on this device and in the gist?\n\nLogged sets are kept, so changes visible from your training history stay."
        const val DELETE_ALL = "Delete all logged sets and preferences on this device?"
    }
}
