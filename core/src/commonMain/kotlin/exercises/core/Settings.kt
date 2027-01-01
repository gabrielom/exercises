package exercises.core

import exercises.core.json.Js
import exercises.core.json.JsTypeError
import exercises.core.json.JsonNull
import exercises.core.json.JsonNumber
import exercises.core.json.JsonParseException
import exercises.core.json.JsonValue
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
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
    private val sync: GistSync = GistSync(store, clock),
    /** What has to be said besides the classic app's words before all data are deleted ([reset]), or null. */
    private val resetNote: String? = null,
    /** The same before the weight changes are cleared on a device that does not sync ([resetWeights]), or null. */
    private val weightsNote: String? = null,
    /** The preview's side of the classic app's data, or null after the cutover: the setup code of the classic app on this device, and what was done in the preview alone. */
    private val preview: Preview? = null,
    private val host: Host = NoHost,
    /** Nothing is going on that a new start would take away ([App.quiet]). */
    private val quiet: () -> Boolean = { true },
    private val relaySync: RelaySync = RelaySync(store, clock),
) {
    /** What is being asked before something is taken away. It lies over everything else. */
    val questions = Questions()

    /** Sync through relays: its card, which stands under the one for the gist, and what its buttons do. */
    val relays = RelaySettings(relaySync, ::devices, ::ago, toast, clipboard, questions, host.address, ::first) { page() != null }

    /** The setup code is on the page, until it is hidden again or another page of the History screen is drawn ([left]). */
    private var codeShown = false

    /** A list of files is open, as far as is known here. */
    private var choosing = false

    /** The page as it stands on the screen, or null while another one shows. */
    internal var shown: () -> SettingsPage? = { null }

    /** Draws the screen again. */
    internal var redraw: () -> Unit = {}

    private val working = MutableStateFlow<SyncWork?>(null)

    /**
     * What a tap has begun that GitHub has to answer, or null. Its button
     * says so and cannot be tapped until then, and of the three that ask
     * GitHub ([connect], [syncNow], [resetWeights]) none is taken.
     */
    val work: StateFlow<SyncWork?> get() = working

    /** Something is under way that a new start of the app would take away: a question is open, a file is being chosen, or GitHub is being asked. */
    val busy: Boolean get() = questions.state.value != null || choosing || working.value != null || relays.busy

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
     * "Import": a file is chosen, and what it holds is added to what is
     * stored here ([Store.importData]). Nothing of a file that is no backup,
     * or a damaged one, is taken. Of a file that is no JSON the classic app
     * says what the browser found wrong with it. Here it is told what it is
     * not.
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
                refuse(why)
            },
        )
    }

    private fun take(text: String) {
        val added = try {
            store.importData(text)
        } catch (e: JsonParseException) {
            return refuse(NO_BACKUP)
        } catch (e: ImportException) {
            return refuse(e.message!!)
        } catch (e: StoreFormatException) {
            // What is stored here is not what it should be, and nothing can be added to it. The classic app says what the browser makes of that.
            return refuse(NOT_READABLE)
        } catch (e: JsTypeError) {
            return refuse(NOT_READABLE)
        }
        toast.say("Backup imported · " + (if (added == 0) "no" else added.toString()) + " new " + (if (added == 1) "set" else "sets"))
        redraw()
    }

    private fun refuse(why: String) = toast.say("Import failed: $why")

    /**
     * "Reset weight changes", which asks first. Every record that a weight
     * was changed goes. What was logged stays, and with it the changes that
     * can be read from it.
     *
     * On a device that syncs the gist is asked before it, so that the
     * records that only another device has go as well, and told after it. The
     * same goes for the relays.
     */
    fun resetWeights() {
        if (page() == null || working.value != null) return
        val note = if (relaySync.connected) RELAYS_TOO else weightsNote.takeUnless { sync.connected }
        questions.ask(Question(CLEAR_WEIGHTS, yes = "Clear", note = note) {
            toast.say("Clearing…")
            if (sync.connected || relaySync.connected) {
                working.value = SyncWork.CLEARING
                // Whatever comes of the first sync, what is here is cleared. The second one sends the deletions.
                syncAll {
                    val n = store.clearWeightChanges()
                    syncAll { why ->
                        working.value = null
                        cleared(n, why)
                    }
                }
            } else {
                cleared(store.clearWeightChanges())
            }
        })
    }

    /** Syncs through the gist and then through the relays, or through the one that this device syncs with. What went wrong first is said, with where it did. */
    private fun syncAll(done: (why: String?) -> Unit) {
        fun why(what: String, came: SyncResult) = (came as? SyncResult.Failed)?.let { "$what did not update: ${it.why}" }
        fun relays(before: String?) = if (relaySync.connected) relaySync.syncNow { done(before ?: why("the relays", it)) } else done(before)
        if (sync.connected) sync.syncNow { relays(why("the gist", it)) } else relays(null)
    }

    private fun cleared(n: Int, why: String? = null) {
        toast.say(
            when {
                why != null -> "Cleared here, but $why"
                n > 0 -> "Cleared $n recorded weight change" + if (n == 1) "" else "s"
                else -> "Nothing to clear"
            },
        )
        redraw()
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

    // ————— sync —————

    /**
     * "Connect" and "Join", with what was typed or pasted into the field: a
     * token, or another device's setup code ([GistSync.connect]). A code for
     * the relays goes to them ([RelaySync.join]), whichever field it was
     * pasted into.
     */
    fun connect(text: String) {
        if (relays.takes(text)) relays.join(text)
        else if (page()?.sync is SyncSetup && working.value == null) connect(text, SyncWork.CONNECTING)
    }

    /**
     * "Join its sync", where the classic app on this device syncs
     * ([SyncSetup.classicSyncs]): v2 joins that gist, as another device does
     * that is given its setup code. The classic app and what it stores stay
     * as they are.
     */
    fun join() {
        if ((page()?.sync as? SyncSetup)?.classicSyncs != true || working.value != null) return
        val code = preview?.setupCode()
        if (code == null) {
            // It was disconnected since the page was drawn.
            toast.say(CLASSIC_LEFT)
            redraw()
        } else {
            connect(code, SyncWork.JOINING)
        }
    }

    /**
     * Before the preview syncs for the first time: whatever it holds is every
     * device's from then on, and so far the app has said that it is the
     * preview's alone. So where it holds something of its own that is asked
     * about, and goes along or is left out. What was deleted there comes back
     * either way ([GistSync.first]).
     */
    private fun first(go: () -> Unit) {
        // Whoever syncs already, one way or the other, has nothing for itself any more.
        val own = preview?.takeUnless { sync.synced || relaySync.synced }?.own()
        if (own?.any != true) return go()
        questions.ask(Question(
            TAKE_ALONG + "\n\n" + holds(own) + "\n\n" + TAKEN_OR_LEFT,
            yes = "Take along",
            note = if (own.deleted) COMES_BACK else null,
            other = "Leave out",
            takesAway = false,
            orElse = { if (preview!!.leaveOut()) go() else toast.say("Sync failed: " + NOT_LEFT_OUT) },
        ) { go() })
    }

    /** What the preview holds alone, in a sentence. */
    private fun holds(own: Preview.Own): String {
        val sets = if (own.sets > 0) "${language.number(own.sets.toDouble())} ${if (own.sets == 1) "set" else "sets"} that the classic app does not have" else null
        val exercises = if (own.exercises > 0) "changed weights or reps for ${own.exercises} ${if (own.exercises == 1) "exercise" else "exercises"}" else null
        return "v2 holds " + listOfNotNull(sets, exercises).joinToString(", and ") + "."
    }

    private fun connect(text: String, work: SyncWork) {
        // What GitHub is not even asked about is said at once.
        if (sync.refuses(text) == null) first { begin(text, work) } else begin(text, work)
    }

    private fun begin(text: String, work: SyncWork) {
        working.value = work
        sync.connect(text) { came ->
            working.value = null
            when (came) {
                is SyncResult.Done -> {
                    toast.say("Sync connected" + if (came.pulled > 0) " · ${sets(came.pulled)} pulled" else "")
                    redraw()
                }
                // What was typed stays in the field, to be tried again.
                is SyncResult.Failed -> toast.say("Sync failed: ${came.why}")
                SyncResult.Dropped -> {}
            }
        }
    }

    /** "Sync now". */
    fun syncNow() {
        if (page()?.sync !is SyncStatus || working.value != null) return
        working.value = SyncWork.SYNCING
        sync.syncNow { came ->
            working.value = null
            when (came) {
                is SyncResult.Done -> toast.say(if (came.pulled > 0) "Synced · ${came.pulled} new ${if (came.pulled == 1) "set" else "sets"} pulled" else "Synced ✓")
                is SyncResult.Failed -> toast.say("Sync failed: ${came.why}")
                // It was disconnected meanwhile, and that has been said.
                SyncResult.Dropped -> {}
            }
            redraw()
        }
    }

    /** "Disconnect", which asks first. The gist and the other devices keep what they have. */
    fun disconnect() {
        if (page()?.sync !is SyncStatus) return
        questions.ask(Question(DISCONNECT, yes = "Disconnect") {
            sync.disconnect()
            toast.say("Sync disconnected")
            redraw()
        })
    }

    private fun sets(n: Int): String = if (n == 1) "1 set" else "$n sets"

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

    // ————— about —————

    /** A look for a newer build that a tap has begun is under way. */
    private var looking = false

    private val itself = MutableStateFlow(aboutNow())

    /** What stands under "About". */
    val about: StateFlow<About> get() = itself

    init {
        host.listen(::tellAbout)
    }

    private fun tellAbout() {
        itself.value = aboutNow()
    }

    private fun aboutNow(): About {
        val ready = host.ready()
        val coming = host.coming()
        val checked = host.lookedAt()?.let { " · checked " + clock.localTime(it) } ?: ""
        return About(
            version = host.version.ifEmpty { "…" },
            says = when {
                ready != null -> "Build ${short(ready)} is ready" + checked
                coming != null -> "Downloading build ${short(coming)}…"
                looking -> CHECKING
                else -> "Preview · build ${short(host.build)}" + when (host.looked()) {
                    Look.CURRENT -> " · up to date$checked"
                    Look.CUT_SHORT -> " · a newer one did not come whole"
                    Look.NO_ANSWER, Look.READY, null -> ""
                }
            },
            ready = ready != null,
            looking = looking,
            opensFirst = host.opensFirst,
        )
    }

    /** Enough of a build's name to know it by. */
    private fun short(build: String) = build.take(7)

    /**
     * "Check": looks for a newer build. One that is found is fetched and
     * then started at once, as in the classic app, because the user has
     * asked for it. "Update" starts the one that lies ready. Neither is done
     * while something is going on that would end with it. The classic app
     * starts anew whatever is going on.
     */
    fun check() {
        if (page() == null || looking) return
        if (host.ready() != null) {
            update()
            return
        }
        looking = true
        toast.say(CHECKING)
        tellAbout()
        host.look { came ->
            looking = false
            when (came) {
                Look.CURRENT -> toast.say("Up to date · ${host.version}")
                Look.READY -> update()
                Look.NO_ANSWER -> toast.say("Could not check — no connection?")
                Look.CUT_SHORT -> toast.say("The download did not finish")
            }
            tellAbout()
        }
    }

    private fun update() {
        if (quiet()) {
            toast.say("Updating…")
            host.startReady()
        } else {
            toast.say("Update ready — it starts when nothing is running")
        }
    }

    /** "Open the classic version". */
    fun openClassic() {
        if (page() != null) host.openClassic()
    }

    /** The switch "Open v2 when the app starts". */
    fun openFirst(on: Boolean) {
        if (page() == null) return
        host.opensFirst = on
        tellAbout()
    }

    /** "Diagnostics". */
    fun openDiagnostics() {
        if (page() != null) host.openDiagnostics()
    }

    // ————— the page —————

    /** The History screen draws another page. The setup code never waits on this one behind the user's back. */
    internal fun left() {
        codeShown = false
        relays.left()
    }

    internal fun draw(): SettingsPage {
        val sets = store.log().size
        val chosen = theme.current()
        relays.tell()
        return SettingsPage(
            sync = card(),
            sets = language.number(sets.toDouble()) + if (sets == 1) " set" else " sets",
            theme = SettingsWords.THEMES.firstOrNull { Js.strictEquals(chosen, it.first) }?.first,
        )
    }

    private fun card(): SyncCard {
        if (!sync.possible) return NoSync
        // What the classic app can leave behind where a device is disconnected in the middle of a sync is no connection. It stops at that itself.
        if (!sync.connected) return SyncSetup(classicSyncs = preview?.setupCode() != null)
        return SyncStatus(
            synced = ago(sync.lastSync()),
            devices = devices(),
            gist = Js.str(sync.gist()).take(7),
            code = if (codeShown) sync.setupCode() else null,
        )
    }

    private fun devices(): List<SyncedDevice> = sync.devices().map { d -> SyncedDevice(Js.str(d["label"]), ago(d["seen"]), self = Js.truthy(d["self"])) }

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
        const val NOT_READABLE = "What is stored on this device cannot be read"
        const val CLEAR_WEIGHTS = "Clear every recorded weight change, on this device and in the gist?\n\nLogged sets are kept, so changes visible from your training history stay."
        const val DELETE_ALL = "Delete all logged sets and preferences on this device?"
        const val DISCONNECT = "Disconnect sync on this device? The gist and other devices keep their data."
        const val RELAYS_TOO = "The devices that sync through the relays clear theirs with it."
        const val CLASSIC_LEFT = "The classic app does not sync any more"

        // Before the preview syncs for the first time. The classic app has nothing of the kind.
        const val TAKE_ALONG = "Take along what you did in v2 so far?"
        const val TAKEN_OR_LEFT = "Take it along, and every device that syncs gets it. Leave it out, and it is deleted here."
        const val COMES_BACK = "What you deleted in v2 alone comes back."
        const val NOT_LEFT_OUT = "what v2 holds could not be deleted"
        const val CHECKING = "Checking…"
    }
}
