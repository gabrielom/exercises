@file:OptIn(ExperimentalWasmJsInterop::class)

package exercises.platform.probe

import exercises.core.App
import exercises.core.CalendarDay
import exercises.core.Chips
import exercises.core.Drawn
import exercises.core.GistSync
import exercises.core.HistoryTarget
import exercises.core.KeyPress
import exercises.core.Layer
import exercises.core.Message
import exercises.core.Note
import exercises.core.PlayerEngine
import exercises.core.RelaySetup
import exercises.core.RelayStatus
import exercises.core.Request
import exercises.core.Screens
import exercises.core.SettingsPage
import exercises.core.Socket
import exercises.core.StorageException
import exercises.core.Stage
import exercises.core.Store
import exercises.core.SyncResult
import exercises.core.SyncSetup
import exercises.core.SyncStatus
import exercises.core.WayBack
import exercises.core.json.Json
import exercises.core.json.JsonArray
import exercises.core.json.JsonObject
import exercises.core.json.JsonString
import exercises.core.json.JsonValue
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
import exercises.platform.BrowserSecrets
import exercises.platform.BrowserSockets
import exercises.platform.BrowserStorage
import exercises.platform.BrowserUserFiles
import exercises.platform.Files
import exercises.platform.Shell
import exercises.platform.afterPendingInput
import exercises.platform.every
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch
import kotlin.js.ExperimentalWasmJsInterop
import kotlin.math.abs

// For the tests only. It puts one function on the page, `__probe.run`, which
// takes the name of a call and up to two texts and answers with a text. That
// is all a browser test needs to try each port of the platform module against
// the real browser: the test changes the browser around it and asks again.
//
// An answer that starts with "!" is a refusal, with the reason after it.

private fun jsExpose(run: (String, String, String) -> String): Unit = js(
    """void (globalThis.__probe = {
        run: (what, a, b) => run(String(what), a === undefined ? '' : String(a), b === undefined ? '' : String(b)),
    })"""
)

/** Writes a word into the page's own list, `__order`, so that a test sees what ran before what. */
private fun jsNote(word: String): Unit = js("void (globalThis.__order || (globalThis.__order = [])).push(word)")

/**
 * A number for a file's bytes that JavaScript can work out the same way
 * (FNV-1a, 32 bits), with each byte counted from 0 to 255.
 */
private fun fingerprint(bytes: ByteArray): String {
    var h = 0x811c9dc5.toInt()
    for (b in bytes) {
        h = h xor (b.toInt() and 0xff)
        h *= 16777619
    }
    return h.toUInt().toString(16)
}

/** "660/0.14 880/0.2": pitch and length of each tone. */
private fun notes(text: String): List<Note> = text.split(' ').filter { it.isNotEmpty() }.map {
    Note(it.substringBefore('/').toDouble(), it.substringAfter('/').substringBefore('x').toDouble(), it.substringAfter('x', "1").toDouble())
}

/** A number as JavaScript writes it, also where it is none. */
private fun number(text: String): Double = when (text) {
    "NaN" -> Double.NaN
    "Infinity" -> Double.POSITIVE_INFINITY
    "-Infinity" -> Double.NEGATIVE_INFINITY
    else -> text.toDouble()
}

/** "2026-12-25 2027-1-1": days, each as its year, month and day. */
private fun days(text: String): List<CalendarDay> = text.split(' ').map { day ->
    val (year, month, of) = day.split('-').map(String::toInt)
    CalendarDay(year, month, of)
}

/** `{ "method", "address", "headers": [[name, value], …], "body" }`: a request, where the last two may be missing. */
private fun request(text: String): Request {
    val asked = Json.parse(text) as JsonObject
    fun words(value: JsonValue?): String = (value as JsonString).value
    return Request(
        words(asked["method"]),
        words(asked["address"]),
        (asked["headers"] as? JsonArray)?.items.orEmpty().map { header -> (header as JsonArray).items.let { (name, value) -> words(name) to words(value) } },
        asked["body"]?.let(::words),
    )
}

/** "00ff": bytes, two letters for each. */
private fun bytes(text: String): ByteArray = ByteArray(text.length / 2) { text.substring(2 * it, 2 * it + 2).toInt(16).toByte() }

private fun letters(bytes: ByteArray?): String = bytes?.joinToString("") { (it.toInt() and 0xff).toString(16).padStart(2, '0') } ?: "none"

/** What a page took of a number: the number, or "none". */
private fun taken(text: String): Double? = if (text == "none") null else number(text)

fun main() {
    val storage = BrowserStorage()
    val clock = BrowserClock()
    val device = BrowserDevice()
    val effects = BrowserEffects()
    // Two parts of the app, each with its own say in whether the screen stays on.
    val player = effects.forOneEngine()
    val routine = effects.forOneEngine()
    var ticks = 0
    // What the page's coming and going was said to be, in order: "away" and "back".
    val page = ArrayList<String>()
    BrowserPage.onAwayAndBack({ page.add("away") }, { page.add("back") })
    // The keys the page was said to have had, in order, with a sign for each
    // of the three things that are said of one: "+" for a key that was
    // pressed alone, "c" for a command, "h" for one that is held.
    val keys = ArrayList<String>()
    // The keys that the app takes for its own. The browser does nothing with those.
    var takes = emptyList<String>()
    // Whoever has the keys instead, once a test has started the app for it.
    var keyboard: ((KeyPress) -> Boolean)? = null
    BrowserPage.onKey {
        keys.add((if (it.alone) "+" else "-") + (if (it.command) "c" else "-") + (if (it.held) "h" else "-") + it.key)
        keyboard?.invoke(it) ?: (it.key in takes)
    }
    // The links that were handed on, in order, and those that the app follows.
    val links = ArrayList<String>()
    var follows = emptyList<String>()
    // How deep the browser's entry said it was each time the browser said it had walked, in order.
    val walks = ArrayList<String>()
    // Things that lie over one another by name, and the core's way back over
    // them from the moment a test asks for it: Back closes the last of them.
    val over = ArrayList<String>()
    val closedByBack = ArrayList<String>()
    var way: WayBack? = null
    BrowserHistory.onWent {
        walks.add(BrowserHistory.depth().toString())
        links.add("(walked)")
        way?.went()
    }
    var stopTicking: (() -> Unit)? = null
    // What the app answers the shell when it asks whether nothing is running.
    var quiet = "yes"
    // The names of what the Diagnostics screen asked for, in order.
    val asked = ArrayList<String>()
    // Files that were asked for, by the number each asking was given: nothing
    // yet, "=" with size and fingerprint, or "!" with what went wrong.
    val files = ArrayList<String?>()
    // What became of what is answered later (the user's own files, the clipboard, the network, a sync), in order.
    val told = ArrayList<String>()
    // The core's own sync over this browser's network, and the app without its screens, once a test has asked for them.
    var sync: GistSync? = null
    var app: App? = null

    /** The message at the foot of the screen that the test has been told of. */
    var said: Message? = null

    /** An exercise is opened in the player, something is done there, and it is closed again. */
    fun inPlayer(exercise: String, what: PlayerEngine.() -> Unit): String {
        app!!.screens.show(Screens.EXERCISES)
        app!!.player.run { open(listOf(exercise), 0); what(); close() }
        return ""
    }
    // Lines to a server, by the number each call was given.
    val lines = ArrayList<Socket>()
    // How often the shell has said that something may have become otherwise.
    var heard = 0
    fun came(of: SyncResult) {
        told.add(
            when (of) {
                is SyncResult.Done -> "synced, ${of.pulled} came in"
                is SyncResult.Failed -> "failed: ${of.why}"
                SyncResult.Dropped -> "nothing came of it"
            },
        )
    }
    val scope = CoroutineScope(Dispatchers.Default)

    jsExpose { what, a, b ->
        try {
            when (what) {
                // Storage: "=" and the value, or nothing where there is none.
                "storage.read" -> storage.read(a)?.let { "=$it" } ?: ""
                "storage.write" -> { storage.write(a, b); "" }
                "storage.remove" -> { storage.remove(a); "" }
                "storage.keys" -> storage.keys().joinToString("\n")
                "storage.refusal" -> storage.refusal() ?: ""

                "clock.now" -> clock.nowMs().toString()
                "clock.day" -> clock.localDay(a.toLong())
                // The time of day at each of the moments in `a`.
                "clock.times" -> a.split(' ').joinToString(" ") { clock.localTime(it.toLong()) }
                // The moment at which each of the days in `a` begins.
                "clock.midnights" -> days(a).joinToString(" ") { clock.midnight(it).toString() }

                // Each of the days in `a` in the browser's words, on a line of its own: the five ways to write one, with tabs between them.
                "language.days" -> days(a).joinToString("\n") { day ->
                    with(BrowserLanguage) { listOf(weekdayAndDay(day), month(day), monthAndYear(day), wholeMonthAndYear(day), date(day)).joinToString("\t") }
                }
                "language.number" -> BrowserLanguage.number(number(a))
                "language.refusal" -> BrowserLanguage.refusal() ?: ""

                "device.id" -> device.newId()
                "device.name" -> device.guessName()

                "sound.prime" -> effects.sound.prime().toString()
                // Through what an engine is handed, as the core would call it.
                "sound.chime" -> { (if (b == "routine") routine else player).sound.chime(notes(a)); "" }
                "sound.state" -> effects.sound.state()
                // Chimes asked for, given up, and times the sound's clock stood still.
                "sound.counts" -> effects.sound.run { "$chimes $dropped $stuck" }
                "haptics.vibrate" -> { player.haptics.vibrate(a.split(',').filter { it.isNotEmpty() }.map { it.toInt() }); "" }
                // `a` says whose wish it is: the player's unless it says "routine".
                "wake.acquire" -> { (if (a == "routine") routine else player).wakeLock.acquire(); "" }
                "wake.release" -> { (if (a == "routine") routine else player).wakeLock.release(); "" }
                "wake.state" -> effects.screen.state()

                "page.inView" -> BrowserPage.inView().toString()
                "page.told" -> page.joinToString(" ").also { page.clear() }
                "page.safeBottom" -> BrowserPage.safeBottom().toString()
                "page.safeRight" -> BrowserPage.safeRight().toString()
                // Each key on a line of its own.
                "page.keys" -> keys.joinToString("\n").also { keys.clear() }
                // From now on the app takes these keys, each on a line of its own in `a`.
                "page.takes" -> { takes = a.split('\n'); "" }
                // The app listens for links, and follows those in `a`.
                "links.listen" -> { follows = a.split(' '); BrowserLinks.onLink { links.add(it); it in follows }; "" }
                // What was handed on, and between them the browser's word that it has walked.
                "links.came" -> links.joinToString(" ").also { links.clear() }
                "page.pixelRatio" -> BrowserPage.pixelRatio().toString()
                "page.reducedMotion" -> BrowserPage.reducedMotion().toString()
                // The browser's trail, as the core asks for it.
                "history.depth" -> BrowserHistory.depth().toString()
                "history.push" -> BrowserHistory.push(a.toInt()).toString()
                "history.mark" -> BrowserHistory.mark(a.toInt()).toString()
                "history.go" -> BrowserHistory.go(a.toInt()).toString()
                "history.walks" -> walks.joinToString(" ").also { walks.clear() }
                // The core's way back on that trail. "way.on" and "way.off" are what an app does by itself.
                "way.start" -> {
                    way = WayBack(BrowserHistory, clock) {
                        over.map { name ->
                            Layer(name) {
                                over.remove(name)
                                closedByBack.add(name)
                                way?.settle()
                            }
                        }
                    }.also { it.settle() }
                    ""
                }
                "way.on" -> { over.add(a); way?.settle(); "" }
                "way.off" -> { over.remove(a); way?.settle(); "" }
                "way.top" -> over.joinToString(" ")
                "way.closed" -> closedByBack.joinToString(" ").also { closedByBack.clear() }
                // Writes `a` into the page's `__order` once the frame callbacks asked for before it have run.
                "input.after" -> { afterPendingInput { jsNote(a) }; "" }

                // The shell, as the app talks to it.
                "shell.ready" -> { Shell.ready(); "" }
                "shell.report" -> { Shell.report(a, b); "" }
                // How many names, then the names, each on a line of its own.
                "shell.figures" -> Shell.figures().let { names -> (listOf(names.size.toString()) + names).joinToString("\n") }
                "shell.figureBase" -> Shell.figureBase()
                "shell.thumbs" -> Shell.thumbs().let { names -> (listOf(names.size.toString()) + names).joinToString("\n") }
                "shell.thumbBase" -> Shell.thumbBase()
                "shell.font" -> Shell.fontUrl(a.toInt())
                // From now on the app answers "yes" or "no", and with anything else its answer breaks.
                "shell.quiet" -> {
                    quiet = a
                    Shell.quiet {
                        when (quiet) {
                            "yes" -> true
                            "no" -> false
                            else -> throw IllegalStateException("asked at a bad moment")
                        }
                    }
                    ""
                }
                // The same question again, without handing it to the shell anew.
                "shell.quiet.now" -> { quiet = a; "" }
                "shell.persist" -> { Shell.persist(); "" }
                "shell.offer" -> { Shell.offer(a) { asked.add(if (b.isEmpty()) a else b) }; "" }
                // The same with a question to put first, and a new start afterwards.
                "shell.offer.asking" -> { Shell.offer(a, ask = b, restart = true) { asked.add(a) }; "" }
                "shell.asked" -> asked.joinToString(" ").also { asked.clear() }
                "shell.look" -> { Shell.look(a); "" }
                "shell.since" -> Shell.sinceStartMs().toString()

                // What the app runs in, as its Settings ask it: which build this is, what is known of a newer one, the ways out.
                "host.version" -> BrowserHost.version
                "host.build" -> BrowserHost.build
                "host.address" -> BrowserHost.address
                "host.looked" -> BrowserHost.looked()?.name ?: "none"
                "host.lookedAt" -> BrowserHost.lookedAt()?.toString() ?: "none"
                "host.coming" -> BrowserHost.coming() ?: "none"
                "host.ready" -> BrowserHost.ready() ?: "none"
                // What comes of a look is told. With `a`, whoever is told breaks with these words.
                "host.look" -> {
                    BrowserHost.look {
                        told.add("the look: ${it.name}")
                        if (a.isNotEmpty()) throw IllegalStateException(a)
                    }
                    ""
                }
                "host.start" -> { BrowserHost.startReady(); "" }
                "host.classic" -> { BrowserHost.openClassic(); "" }
                "host.diagnostics" -> { BrowserHost.openDiagnostics(); "" }
                "host.first" -> BrowserHost.opensFirst.toString()
                "host.first.set" -> { BrowserHost.opensFirst = a == "true"; "" }
                "host.listen" -> { BrowserHost.listen { heard++ }; "" }
                "host.heard" -> heard.toString()

                // A file's bytes. The answer is a number to ask "files.result" with.
                "files.fetch" -> {
                    val ticket = files.size
                    files.add(null)
                    scope.launch {
                        val bytes = Files.bytes(a)
                        files[ticket] = if (bytes == null) "!" + Files.lastFailure else "=${bytes.size} ${fingerprint(bytes)}"
                    }
                    ticket.toString()
                }
                "files.result" -> files[a.toInt()] ?: ""
                "files.failed" -> Files.failed.toString()

                // The user's own files: the text in `b` goes out under the name in `a`, and one is chosen.
                "backup.save" -> {
                    BrowserUserFiles.save(a, b, { told.add(if (it == null) "saved" else "saved as $it") }, { told.add("not saved: $it") })
                    ""
                }
                "backup.choose" -> {
                    BrowserUserFiles.choose({ told.add("chosen: $it") }, { told.add("none chosen") }, { told.add("not read: $it") })
                    ""
                }
                "clipboard.copy" -> { BrowserClipboard.copy(a) { told.add(if (it) "copied" else "not copied") }; "" }
                // The request in `a` goes out: what is told of it is the status and the text as JSON, or "no answer". With `b`, whoever is told breaks with these words.
                "network.send" -> {
                    BrowserNetwork.send(request(a)) {
                        told.add(if (it == null) "no answer" else "${it.status} ${Json.stringify(JsonString(it.text))}")
                        if (b.isNotEmpty()) throw IllegalStateException(b)
                    }
                    ""
                }
                // A line to a server. The answer is its number, and what comes of it is told under that number.
                "sockets.may" -> BrowserSockets.mayCall().toString()
                "sockets.open" -> {
                    val line = lines.size
                    lines.add(BrowserSockets.open(a, { told.add("$line open") }, { told.add("$line heard ${Json.stringify(JsonString(it))}") }, { told.add("$line closed ${Json.stringify(JsonString(it))}") }))
                    line.toString()
                }
                "sockets.say" -> { lines[a.toInt()].send(b); "" }
                "sockets.close" -> { lines[a.toInt()].close(); "" }
                // Bytes go in and out as letters ("00ff"), and `b` holds the key, the bytes that are used once, and what it is bound to. What comes of it is told.
                "secrets.random" -> letters(BrowserSecrets.random(a.toInt()))
                "secrets.seal" -> { b.split(' ').map(::bytes).let { (key, once, about) -> BrowserSecrets.seal(bytes(a), key, once, about) { told.add(letters(it)) } }; "" }
                "secrets.open" -> { b.split(' ').map(::bytes).let { (key, once, about) -> BrowserSecrets.open(bytes(a), key, once, about) { told.add(letters(it)) } }; "" }
                "secrets.public" -> { BrowserSecrets.publicKey(bytes(a)) { told.add(letters(it)) }; "" }
                "secrets.sign" -> { BrowserSecrets.sign(bytes(a), bytes(b)) { told.add(letters(it)) }; "" }
                // What became of them, each on a line of its own.
                "told" -> told.joinToString("\n").also { told.clear() }

                "tick.start" -> { stopTicking?.invoke(); ticks = 0; stopTicking = every(a.toInt()) { ticks++ }; "" }
                "tick.stop" -> { stopTicking?.invoke(); stopTicking = null; "" }
                "tick.count" -> ticks.toString()

                // The core's own store on this browser's storage, clock and
                // device, under the prefix in `a`. What it writes can then be
                // laid beside what the classic app's js/store.js writes.
                "store.init" -> { Store(storage, clock, device, a).init(); "" }
                "store.log" -> {
                    val sets = b.substringBefore(' ').toDouble()
                    Store(storage, clock, device, a).logSets(Json.parse(b.substringAfter(' ')) as JsonObject, sets)
                    ""
                }
                // The core's own sync on the store under the prefix in `a`. What comes of a sync is told.
                "sync.start" -> { sync = GistSync(Store(storage, clock, device, a), clock, BrowserNetwork); "" }
                "sync.connect" -> { sync!!.connect(a, ::came); "" }
                "sync.now" -> { sync!!.syncNow(::came); "" }
                "sync.code" -> sync!!.setupCode() ?: ""
                "sync.off" -> { sync!!.disconnect(); "" }
                // The app starts on this browser, beside whatever the classic app has stored, and opens Settings.
                "app.start" -> {
                    app = App(storage, clock, device, player, routine, network = BrowserNetwork, host = BrowserHost).also {
                        it.screens.show(Screens.HISTORY)
                        it.history.openSettings()
                    }
                    ""
                }
                // The app starts as a page starts it, without its screens: on the browser's trail, with the keys of the page and with its links.
                "app.begin" -> {
                    app = App(storage, clock, device, player, routine, history = BrowserHistory).also {
                        way = it.wayBack
                        keyboard = it::keyboard
                        BrowserLinks.onLink(it.places::follow)
                    }
                    ""
                }
                // The app starts with a way to the relays, opens Settings, and is given a tick at the moments that its syncs name, as a screen gives it one.
                "app.relays" -> {
                    app = App(storage, clock, device, player, routine, host = BrowserHost, clipboard = BrowserClipboard, sockets = BrowserSockets, secrets = BrowserSecrets).also { it ->
                        BrowserLinks.onLink(it.places::follow)
                        it.screens.show(Screens.HISTORY)
                        it.history.openSettings()
                        BrowserPage.onAwayAndBack(it::away, it::back)
                        scope.launch {
                            it.relays.dueAt.collectLatest { at ->
                                if (at != null) while (true) {
                                    delay((at - clock.nowMs()).coerceAtLeast(20))
                                    it.tick()
                                }
                            }
                        }
                    }
                    ""
                }
                // Weeks of training (tests/v2/weeks.spec.cjs). The app starts beside the classic app, or with "live" in its place, has a way to GitHub, and hears by itself when the page is put away. Of the time the test tells it, as a screen does.
                "weeks.start" -> {
                    val stage = if (a == "live") Stage.LIVE else Stage.PREVIEW
                    app = App(storage, clock, device, player, routine, network = BrowserNetwork, host = BrowserHost, stage = stage).also { BrowserPage.onAwayAndBack(it::away, it::back) }
                    app!!.trouble() ?: ""
                }
                // When its sync is to begin by itself, and the tick that it wants then.
                "weeks.due" -> app!!.sync.dueAt.value?.toString() ?: ""
                "weeks.tick" -> { app!!.tick(); "" }
                // For how long the message at the foot stays, if it is another one than at the last asking. And its time has passed.
                "weeks.says" -> app!!.toast.state.value.let { if (it == null || it === said) "" else { said = it; it.staysMs.toString() } }
                "weeks.over" -> { said?.let(app!!.toast::over); "" }
                "weeks.said" -> said?.text ?: ""
                // What a user does there: a tile is ticked; an exercise is done in the player; its weight and its timer are changed there.
                "weeks.tile" -> { app!!.screens.show(Screens.EXERCISES); app!!.grid.tick(a); "" }
                "weeks.train" -> inPlayer(a) { done() }
                "weeks.weigh" -> inPlayer(a) { toggleEditing(); repeat(abs(b.toInt())) { if (b.toInt() > 0) moreWeight() else lessWeight() } }
                "weeks.timer" -> inPlayer(a) { toggleEditing(); setMode("time"); longerTimer() }
                // A row of the History screen is deleted ("day:2027-01-15", "ex:2027-01-15:plank", "wc:2027-01-15:calf-press"), and the message that this brings offers to undo it.
                "weeks.delete" -> {
                    val (kind, day, exercise) = "$a:".split(':')
                    app!!.screens.show(Screens.HISTORY)
                    app!!.history.delete(when (kind) { "day" -> HistoryTarget.Day(day); "ex" -> HistoryTarget.OneExercise(day, exercise); else -> HistoryTarget.WeightChange(day, exercise) })
                    ""
                }
                "weeks.undo" -> if (app!!.toast.state.value?.undo == null) "" else { app!!.toast.undo(); "undone" }
                // Settings are opened, and a button of theirs is tapped: the recorded weight changes are cleared, or it syncs.
                "weeks.settings" -> { app!!.screens.show(Screens.EXERCISES); app!!.screens.show(Screens.HISTORY); app!!.history.openSettings(); "" }
                "weeks.clear" -> { app!!.settings.resetWeights(); app!!.settings.questions.yes(); "" }
                "weeks.sync" -> { app!!.settings.syncNow(); "" }
                // What stands on the card about the relays: a line for each thing.
                "relays.card" -> when (val card = app!!.settings.relays.card.value) {
                    is RelaySetup -> listOf("setup", "work ${card.work ?: "none"}", "brought ${card.brought ?: "nothing"}") + card.relays.map { "${it.name} ${it.says ?: "nothing"}" }
                    is RelayStatus -> listOf("synced ${card.synced}", "work ${card.work ?: "none"}", "devices ${card.devices.joinToString(", ") { it.name }}") +
                        card.relays.map { "${it.name} ${it.says ?: "nothing"}" }
                    else -> listOf("nothing")
                }.joinToString("\n")
                "relays.start" -> { app!!.settings.relays.start(); "" }
                // The one field for setup codes, of either kind.
                "relays.join" -> { app!!.settings.connect(a); "" }
                "relays.sync" -> { app!!.settings.relays.syncNow(); "" }
                // How many milliseconds it is until that sync wants its next tick.
                "relays.due" -> app!!.relays.dueAt.value?.let { (it - clock.nowMs()).toString() } ?: "never"
                "relays.add" -> app!!.settings.relays.add(a).toString()
                "relays.remove" -> { app!!.settings.relays.remove(a); "" }
                // The code that another device needs, the link that carries it, and how many squares wide its picture is.
                "relays.code" -> { app!!.settings.relays.toggleCode(); "" }
                "relays.invite" -> (app!!.settings.relays.card.value as? RelayStatus)?.invite?.let { "${it.code}\n${it.link}\n${it.picture?.size}" } ?: "none"
                "relays.off" -> { app!!.settings.relays.disconnect(); app!!.settings.questions.yes(); "" }
                // So many sets of the exercise in `a`, as a tap on a tile logs them, and what is logged of it.
                "app.log" -> { app!!.store.logSets(Json.parse("""{"ex":"$a","mode":"reps","v":12}""") as JsonObject, b.toDouble()); "" }
                "app.sets" -> app!!.store.log().count { ((it as JsonObject)["ex"] as? JsonString)?.value == a }.toString()

                "app.touched" -> { app!!.touched(); "" }
                // What lies on top there, and under it which screen shows.
                "app.shows" -> app!!.let { now ->
                    listOfNotNull(
                        now.palette.state.value?.let { "find: ${it.typed} (${it.items.getOrNull(it.chosen)?.name ?: "nothing"})" },
                        now.keypad.state.value?.let { "keypad: ${it.text}" },
                        now.player.state.value?.let { "player: ${it.exercise.id}" },
                        now.screens.state.value.view,
                    ).joinToString(", ")
                }
                "app.logged" -> app!!.store.log().size.toString()
                // What Settings say of sync: whether they offer the classic app's gist, or who syncs.
                "app.sync" -> when (val card = (app!!.history.page.value as? SettingsPage)?.sync) {
                    is SyncSetup -> if (card.classicSyncs) "the classic app's is offered" else "nothing is offered"
                    is SyncStatus -> card.devices.joinToString(", ") { it.name }
                    else -> card.toString()
                }
                "app.join" -> { app!!.settings.join(); "" }
                // What is asked there, and the button that answers it: "yes", "other" or "no".
                "app.asks" -> app!!.settings.questions.state.value?.paragraphs?.joinToString("\n") ?: ""
                "app.answer" -> { app!!.settings.questions.run { when (a) { "yes" -> yes(); "other" -> other(); else -> no() } }; "" }
                // All sets of the exercise in `a` are deleted, as the History screen deletes them.
                "app.delete" -> app!!.store.deleteEntries { ((it as JsonObject)["ex"] as? JsonString)?.value == a }.size.toString()
                "app.message" -> app!!.toast.state.value?.text ?: ""
                // What stands under About there: a line for each thing.
                "app.about" -> app!!.settings.about.value.let {
                    listOf(it.version, it.says, if (it.ready) "ready" else "nothing ready", if (it.looking) "looking" else "not looking", if (it.opensFirst) "v2 first" else "classic first").joinToString("\n")
                }
                "app.check" -> { app!!.settings.check(); "" }
                // An exercise is opened, so that something is going on, and closed.
                "app.train" -> { app!!.screens.show(Screens.EXERCISES); app!!.player.open(listOf("push-up"), 0); "" }
                "app.rest" -> { app!!.player.close(); app!!.screens.show(Screens.HISTORY); app!!.history.openSettings(); "" }
                // Every set of the exercise in `b` is deleted, as the History screen deletes them.
                "store.delete" -> Store(storage, clock, device, a).deleteEntries { ((it as JsonObject)["ex"] as? JsonString)?.value == b }.size.toString()
                "store.device" -> Json.stringify(Store(storage, clock, device, a).device())
                "store.today" -> Store(storage, clock, device, a).today()
                "store.failed" -> {
                    val store = Store(storage, clock, device, a)
                    store.set("probe", Json.parse(b))
                    store.failedWrites.value.joinToString(",")
                }

                // What the core says a browser makes of a number that the classic app writes into a style
                // on its Routine screen. Whether the page takes it: the number, or "none". And what is then
                // drawn: the share of a bar that is filled, and the part of the ring that is lit, as two
                // shares of the circle.
                "drawn.width" -> Drawn.width(number(a))?.toString() ?: "none"
                // How many chips of a day's row show: `a` holds how wide each is, `b` how wide the one is that says there are more, and the room for all.
                "chips.shown" -> b.split(' ').map(::number).let { (more, room) -> Chips.shown(a.split(' ').map(::number), more, room).toString() }
                "drawn.ring" -> Drawn.ring(number(a))?.toString() ?: "none"
                "drawn.filled" -> Drawn.filled(taken(a)).toString()
                "drawn.arc" -> Drawn.arc(taken(a)).let { "${it.from} ${it.to}" }

                else -> "!no such call: $what"
            }
        } catch (e: StorageException) {
            "!" + e.message
        }
    }
}
