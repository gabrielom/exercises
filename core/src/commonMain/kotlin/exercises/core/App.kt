package exercises.core

import exercises.core.json.Js

/**
 * The app without its screens: one of everything, made in the order in which
 * the parts need each other. A screen takes from here what it shows and what
 * its taps do, and makes none of these itself.
 *
 * Making it is the start of the app. The preview's own data is brought up to
 * what the classic app holds ([Preview.follow]) before anything reads it,
 * and nothing in here is thrown at whoever makes it: what storage refused is
 * in [trouble].
 *
 * Until the cutover this is the preview: its data is under
 * [Preview.DATA_PREFIX], and nothing under "exercises." is ever written.
 * After it ([Stage.LIVE]) its data is the classic app's.
 *
 * @param playerEffects sound, vibration and the say over the screen staying
 *   on, for the player. The tick on a tile vibrates through these too.
 * @param routineEffects the same for the routine, which keeps running while
 *   the player is opened and closed, and so has a say of its own.
 * @param history the browser's trail of entries for the page, which its Back
 *   button walks. Whoever hands one over also says when the browser has
 *   walked it ([WayBack.went]). Without one, Back is not the app's.
 * @param language the device's own words for the days and the numbers on the
 *   History screen, or English where the app cannot write them ([orEnglish]).
 * @param files the way to the user's own files, for a backup that goes out
 *   and one that comes in ([Settings]).
 * @param clipboard where the setup code of sync is copied to.
 * @param network the way to GitHub, through which devices sync ([GistSync]).
 *   Without one there is no connection to be had, and Settings say so
 *   ([NoSync]).
 * @param sockets the way to relays, through which devices sync as well, with
 *   no account anywhere ([RelaySync]).
 * @param secrets what that needs of cryptography. Without both of them
 *   Settings say nothing of relays ([NoRelays]).
 * @param host what the app runs in: which build this is, a newer one, and
 *   the ways out of the app ([Settings.about]).
 * @param stage whether this is the preview or the app that has taken the
 *   classic one's place.
 */
class App(
    storage: Storage,
    clock: Clock,
    device: DeviceIdentity,
    playerEffects: Effects,
    routineEffects: Effects,
    history: PageHistory = NoPageHistory,
    language: Language = English,
    files: UserFiles = NoUserFiles,
    clipboard: Clipboard = NoClipboard,
    network: Network = NoNetwork,
    host: Host = NoHost,
    stage: Stage = Stage.PREVIEW,
    sockets: Sockets = NoSockets,
    secrets: Secrets = NoSecrets,
) {
    val toast = Toast()
    val store = when (stage) {
        Stage.PREVIEW -> Store(storage, clock, PreviewDevice(device), Preview.DATA_PREFIX)
        Stage.LIVE -> Store(storage, clock, device)
    }

    /** What brings the preview's data up to the classic app's. Null after the cutover, when the two are one. */
    val preview: Preview? = if (stage == Stage.PREVIEW) Preview(storage, store, clock) else null

    /** What takes the preview's data in after the cutover, or null before it. */
    private val takeover: Takeover? = if (stage == Stage.LIVE) Takeover(storage, store, clock, device) else null

    private val refused: String? = try {
        store.init()
        null
    } catch (e: StorageException) {
        "storage refused: " + (e.message ?: "no reason given")
    }

    init {
        // Before the routine's engine is made, which reads where each série stands.
        preview?.follow()
        takeover?.run()
    }

    val rules = Rules(store, playerEffects.haptics, toast)

    /** The figure of an exercise full screen, which a tap on the player's figure opens. */
    val viewer = Viewer(clock)
    val player = PlayerEngine(store, rules, clock, playerEffects, toast, viewer)

    /** The keypad for a weight that is typed in full, which a long press on the player's weight opens. */
    val keypad: Keypad = player.keypad
    val routine = RoutineEngine(store, clock, routineEffects, toast)
    val theme = Theme(store, toast)

    /** Sync with the user's other devices. It begins by itself at the moment it names ([GistSync.dueAt]), and wants a [tick] then. */
    val sync = GistSync(store, clock, network)

    /**
     * The same through relays, beside the gist or without one. It wants a
     * [tick] as well, at the moment that it names ([RelaySync.dueAt]).
     */
    val relays = RelaySync(store, clock, sockets, secrets)

    /** What stands in Settings, a page of the History screen, and what its buttons do. A question that one of them asks is in [Settings.questions]. */
    val settings = Settings(
        store, clock, language, toast, theme, files, clipboard, sync,
        resetNote = if (preview != null) Preview.ON_RESET else null,
        weightsNote = if (preview != null) Preview.ON_CLEARING_WEIGHTS else null,
        preview = preview,
        host = host,
        quiet = ::quiet,
        relaySync = relays,
    )

    /** The History screen: what was logged, day by day. (The parameter of the same name is the browser's trail, and is needed only while the app is made.) */
    val history = HistoryEngine(store, clock, language, playerEffects.haptics, toast, settings)

    /** Which screen shows, and what the bar at the foot holds ([Screens.bar]). The routine and the History screen hear from it when theirs comes on. */
    val screens = Screens(routine, this.history)

    /** What to train today, for the top of the Exercises screen ([Today.entry]). */
    val today = Today(store, clock, language, screens, routine, player)
    val grid = Grid(screens, store, rules, player, today)

    /**
     * The ways to one thing in the app from outside its screens. A page
     * hands a link on here ([Places.follow]): what stood behind the # of its
     * address as the app started, and what comes to stand there later.
     */
    val places = Places(screens, player, routine, this.history, today, ::free, settings.relays)

    /** Whatever the app has, found by typing. It is made for a keyboard ([keyboard]). */
    val palette = Palette(places, today, ::free)

    /**
     * Back takes away what lies on top: the keypad, the figure full screen,
     * the player, the sheet of an exercise on the History screen, a question
     * that Settings ask, the palette. It hears by itself when one of them
     * comes on or goes, and a page says only when the browser has walked
     * ([WayBack.went]).
     */
    val wayBack = WayBack(history, clock) { this.history.over() + player.over() + settings.questions.over() + palette.over() }

    init {
        player.comeOrGone = wayBack::settle
        player.closed = this.history::redraw
        player.summaryOf = today::summary
        this.history.comeOrGone = wayBack::settle
        settings.questions.comeOrGone = wayBack::settle
        palette.comeOrGone = wayBack::settle
        this.history.openPlayer = player::open
        store.onChange = {
            sync.changed()
            relays.changed()
        }
        // What has come one way goes on the other, to a device that knows only that.
        sync.brought = relays::changed
        relays.brought = sync::changed
        if (preview != null) {
            // What has come to the others one way is the preview's alone no more when it begins to sync the other way.
            sync.first = { relays.synced || preview.comeBack() }
            relays.first = { sync.synced || preview.comeBack() }
        }
        takeover?.let { store.onReset = it::forget }
        sync.started()
        relays.started()
        // A page that is opened again can stand on an entry of the visit before, which says it is deeper than a start is.
        wayBack.settle()
    }

    /**
     * What stands in the way of the data being kept as it should, in a few
     * words, or null: storage that refused at the start, or something of
     * the classic app's that the preview could not take in, or after the
     * cutover something of the preview's.
     */
    fun trouble(): String? = listOfNotNull(refused, preview?.trouble, takeover?.trouble).joinToString("; ").ifEmpty { null }

    /**
     * Nothing is going on that a new start would take away: no exercise is
     * open in the player or on the History screen's sheet, no figure is being
     * looked at in the viewer, no série of the routine is in its player, no
     * question waits for its answer, no file is being chosen and GitHub is
     * not being asked in Settings, nothing is being looked for in the
     * palette, and no message still offers an Undo. A number that is half
     * typed is over an open player, and so is counted with it. This is the
     * app's answer to the shell, which starts a waiting build only when it is
     * true.
     */
    fun quiet(): Boolean = free() && !settings.busy && toast.state.value?.undo == null

    /**
     * Nothing lies over the screens and nothing runs, so the palette can
     * come on and a link can be followed. What Settings have under way with
     * GitHub goes on behind any screen, as it does after a tap on a tab.
     */
    private fun free(): Boolean =
        player.state.value == null && viewer.state.value == null && routine.state.value == null && history.sheet.value == null &&
            settings.questions.state.value == null && palette.state.value == null

    /**
     * A countdown is running, so [tick] is wanted about four times a second,
     * which is how often the classic app looks at its clock. One tick more
     * is wanted at the moment the countdown ends, so that the chime comes
     * then and not at the next look: the player's countdown and the routine
     * name that moment ([PlayerTimer.endsAt], [RoutineState.endsAt]). The
     * viewer's wait after a single tap is not counted here: it is short and
     * ends at a moment that the viewer names ([ViewerState.settlesAt]). Nor
     * is a sync that is to begin by itself ([GistSync.dueAt],
     * [RelaySync.dueAt]).
     */
    fun running(): Boolean = player.state.value?.timer?.running == true || routine.state.value?.running == true

    /** Lets time pass, in the player, in the viewer, in the routine and for sync. Does nothing where nothing runs. */
    fun tick() {
        player.tick()
        viewer.tick()
        routine.tick()
        sync.tick()
        relays.tick()
    }

    /**
     * A key of a keyboard went down. True if it was one for the app, and
     * then the browser does nothing of its own with it.
     *
     * What lies on top has the keys to itself. While the [keypad] is open
     * the digits, the point and the comma type, Backspace and Delete erase,
     * and Enter is OK, as in a browser's question in the classic app. In the
     * [palette] every letter types, the arrows choose a line and Enter goes
     * there. A question, the figure full screen and the sheet of an exercise
     * take none but Escape: no key is a yes.
     *
     * Escape cancels the keypad, closes the palette, is a no to a question,
     * or closes the figure or the sheet. The player stays, as in the classic
     * app, whose one key this is, and it is taken however it was pressed,
     * which is how the classic app takes it. Every other key is v2's own,
     * and one that is somebody else's is left alone.
     *
     * In the player Space is Done for an exercise that is counted in reps,
     * and pauses a countdown or lets it run. Enter is the large button
     * whatever is counted. The arrows go to the exercise before and to the
     * one after, and a digit begins the count of reps
     * ([PlayerEngine.typeReps]). On the page after the last of them Space
     * and Enter lead back. While a série of the routine is live Space pauses
     * it or lets it run, and the arrows are its two buttons beside that.
     *
     * With nothing on top "/" opens the [palette], and so does the command
     * key with K, or Ctrl with K where there is no command key.
     *
     * The browser tells of a key again and again while it is held. All of
     * this happens once for each time a key goes down: no exercise is done
     * twice because a finger was slow, and none is done by the Enter that
     * was the keypad's OK. Only what erases, and the arrows in the palette,
     * go on.
     */
    fun keyboard(press: KeyPress): Boolean {
        val key = press.key
        if (palette.state.value != null) return palette.key(press)
        val asking = keypad.state.value != null
        return when {
            key == Keys.CLOSE -> if (asking) keypad.cancel() else settings.questions.no() || viewer.escape() || history.closeSheet()
            asking -> press.alone && keypadKey(press)
            press.command && key.lowercase() == Keys.FIND_WITH_COMMAND -> palette.open()
            !press.alone -> false
            key == Keys.FIND -> palette.open()
            // The figure is the one thing without keys of its own that lies over something with keys.
            viewer.state.value != null -> false
            player.state.value != null -> playerKey(press)
            routine.state.value != null -> routineKey(press)
            else -> false
        }
    }

    private fun keypadKey(press: KeyPress): Boolean = when {
        press.key == Keys.ENTER -> { if (!press.held) keypad.enter(); true }
        // A key of a keyboard is a touch as it goes down, to a browser as well: the keypad is told so with the key.
        press.key == Keys.ERASE || press.key == Keys.DELETE -> keypad.erase().also { keypad.touched() }
        press.key.length != 1 -> false
        // The digit that has opened the keypad is often still down. It stands there once.
        press.held -> press.key[0] in Keypad.TYPES
        else -> keypad.key(press.key[0]).also { keypad.touched() }
    }

    private fun playerKey(press: KeyPress): Boolean {
        val now = player.state.value!!
        player.touched()
        when (press.key) {
            Keys.DONE, Keys.ENTER -> when {
                press.held -> {}
                now.finished -> player.close()
                press.key == Keys.ENTER || Js.strictEquals(now.mode, "reps") -> player.done()
                else -> player.pauseOrResume()
            }
            Keys.PREVIOUS -> if (!press.held) player.previous()
            Keys.NEXT -> if (!press.held) player.next()
            else -> return press.key.length == 1 && player.typeReps(press.key[0]).also { keypad.touched() }
        }
        return true
    }

    private fun routineKey(press: KeyPress): Boolean {
        val act: () -> Unit = when (press.key) {
            Keys.DONE -> routine::playPause
            Keys.PREVIOUS -> routine::back
            Keys.NEXT -> routine::skip
            else -> return false
        }
        if (!press.held) act()
        return true
    }

    /**
     * A finger has lifted from the page. A screen says so at every lift: a
     * player that a link opened, before anybody has touched the page, is
     * counted among what Back takes away from the first touch on
     * ([Layer.tapped]).
     */
    fun touched(): Unit = player.touched()

    /** The page went out of view, or is closing: the routine keeps where it stands, and what waits to be synced goes out at once. */
    fun away() {
        sync.away()
        relays.away()
        routine.background()
    }

    /**
     * The page is in view again. Time that passed while it was away is
     * caught up on, the screen stays on again if a série runs, and what the
     * classic app logged meanwhile is taken in, or read again where the two
     * work on one set of data. True if something was, so that a screen can
     * draw again. (It also hears of it by [Store.writes].) The History screen
     * is drawn again here, if it shows. What the other devices have logged is
     * fetched in a moment.
     */
    fun back(): Boolean {
        sync.back()
        relays.back()
        routine.foreground()
        tick()
        val taken = if (preview != null) preview.follow(routineToo = false) else store.changedOutside().also { if (it) routine.reread() }
        if (taken) history.redraw()
        return taken
    }
}
