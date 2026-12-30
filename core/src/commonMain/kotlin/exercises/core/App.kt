package exercises.core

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

    /** What stands in Settings, a page of the History screen, and what its buttons do. A question that one of them asks is in [Settings.questions]. */
    val settings = Settings(store, clock, language, toast, theme, files, clipboard, sync, if (preview != null) Preview.ON_RESET else null, preview, host, ::quiet)

    /** The History screen: what was logged, day by day. (The parameter of the same name is the browser's trail, and is needed only while the app is made.) */
    val history = HistoryEngine(store, clock, language, playerEffects.haptics, toast, settings)

    /** Which screen shows, and what the bar at the foot holds ([Screens.bar]). The routine and the History screen hear from it when theirs comes on. */
    val screens = Screens(routine, this.history)
    val grid = Grid(screens, store, rules, player)

    /**
     * Back takes away what lies on top: the keypad, the figure full screen,
     * the player, the sheet of an exercise on the History screen, a question
     * that Settings ask. It hears by itself when one of them comes on or
     * goes, and a page says only when the browser has walked
     * ([WayBack.went]).
     */
    val wayBack = WayBack(history, clock) { this.history.over() + player.over() + settings.questions.over() }

    init {
        player.comeOrGone = wayBack::settle
        player.closed = this.history::redraw
        this.history.comeOrGone = wayBack::settle
        settings.questions.comeOrGone = wayBack::settle
        this.history.openPlayer = player::open
        store.onChange = sync::changed
        if (preview != null) sync.first = preview::comeBack
        takeover?.let { store.onReset = it::forget }
        sync.started()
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
     * question waits for its answer and no file is being chosen in Settings,
     * and no message still offers an Undo. A number that is half typed is
     * over an open player, and so is counted with it. This is the app's
     * answer to the shell, which starts a waiting build only when it is true.
     */
    fun quiet(): Boolean =
        player.state.value == null && viewer.state.value == null && routine.state.value == null && history.sheet.value == null &&
            !settings.busy && toast.state.value?.undo == null

    /**
     * A countdown is running, so [tick] is wanted about four times a second,
     * which is how often the classic app looks at its clock. One tick more
     * is wanted at the moment the countdown ends, so that the chime comes
     * then and not at the next look: the player's countdown and the routine
     * name that moment ([PlayerTimer.endsAt], [RoutineState.endsAt]). The
     * viewer's wait after a single tap is not counted here: it is short and
     * ends at a moment that the viewer names ([ViewerState.settlesAt]). Nor
     * is a sync that is to begin by itself ([GistSync.dueAt]).
     */
    fun running(): Boolean = player.state.value?.timer?.running == true || routine.state.value?.running == true

    /** Lets time pass, in the player, in the viewer, in the routine and for sync. Does nothing where nothing runs. */
    fun tick() {
        player.tick()
        viewer.tick()
        routine.tick()
        sync.tick()
    }

    /**
     * A key of a keyboard was pressed, under the name a browser gives it
     * (`KeyboardEvent.key`). [alone] says that the key is nobody else's: it
     * was pressed without Ctrl, Alt or a command key, which make a shortcut
     * of a key, and nothing else on the page has taken it or has the
     * keyboard. True if the key did something.
     *
     * While the [keypad] is open the keys are its own, as they are a
     * browser's question's in the classic app: the digits, the point and
     * the comma type, Backspace and Delete erase, and Enter is OK, each of
     * them only when it was pressed alone. Escape is Cancel. With no keypad
     * Escape is a no to the question that is open, or else closes the figure
     * that is shown full screen, or else the sheet of an exercise on the
     * History screen, and no key does anything else: the player stays, as in
     * the classic app. Escape is taken however it was pressed, which is how
     * the classic app takes it.
     */
    fun keyboard(key: String, alone: Boolean): Boolean {
        val asking = keypad.state.value != null
        return when {
            key == "Escape" -> if (asking) keypad.cancel() else settings.questions.no() || viewer.escape() || history.closeSheet()
            !asking || !alone -> false
            key == "Enter" -> { keypad.enter(); true }
            // A key of a keyboard is a touch as it goes down, to a browser as well: the keypad is told so with the key.
            key == "Backspace" || key == "Delete" -> keypad.erase().also { keypad.touched() }
            else -> key.length == 1 && keypad.key(key[0]).also { keypad.touched() }
        }
    }

    /** The page went out of view, or is closing: the routine keeps where it stands, and what waits to be synced goes out at once. */
    fun away() {
        sync.away()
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
        routine.foreground()
        tick()
        val taken = if (preview != null) preview.follow(routineToo = false) else store.changedOutside().also { if (it) routine.reread() }
        if (taken) history.redraw()
        return taken
    }
}
