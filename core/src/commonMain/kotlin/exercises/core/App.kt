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
 *
 * @param playerEffects sound, vibration and the say over the screen staying
 *   on, for the player. The tick on a tile vibrates through these too.
 * @param routineEffects the same for the routine, which keeps running while
 *   the player is opened and closed, and so has a say of its own.
 */
class App(
    storage: Storage,
    clock: Clock,
    device: DeviceIdentity,
    playerEffects: Effects,
    routineEffects: Effects,
) {
    val toast = Toast()
    val store = Store(storage, clock, device, Preview.DATA_PREFIX)
    val preview = Preview(storage, store, clock)

    private val refused: String? = try {
        store.init()
        null
    } catch (e: StorageException) {
        "storage refused: " + (e.message ?: "no reason given")
    }

    init {
        // Before the routine's engine is made, which reads where each série stands.
        preview.follow()
    }

    val rules = Rules(store, playerEffects.haptics, toast)

    /** The figure of an exercise full screen, which a tap on the player's figure opens. */
    val viewer = Viewer(clock)
    val player = PlayerEngine(store, rules, clock, playerEffects, toast, viewer)
    val routine = RoutineEngine(store, clock, routineEffects, toast)
    val screens = Screens()
    val grid = Grid(screens, store, rules, player)
    val theme = Theme(store, toast)

    /**
     * What stands in the way of the data being kept as it should, in a few
     * words, or null: storage that refused at the start, or something of
     * the classic app's that the preview could not take in.
     */
    fun trouble(): String? = listOfNotNull(refused, preview.trouble).joinToString("; ").ifEmpty { null }

    /**
     * Nothing is going on that a new start would take away: no exercise is
     * open in the player, no figure is being looked at in the viewer, no
     * série of the routine is in its player, and no message still offers an
     * Undo. This is the app's answer to the shell, which starts a waiting
     * build only when it is true.
     */
    fun quiet(): Boolean =
        player.state.value == null && viewer.state.value == null && routine.state.value == null && toast.state.value?.undo == null

    /**
     * A countdown is running, so [tick] is wanted about four times a second.
     * The viewer's wait after a single tap is not counted here: it is short
     * and ends at a moment that the viewer names ([ViewerState.settlesAt]).
     */
    fun running(): Boolean = player.state.value?.timer?.running == true || routine.state.value?.running == true

    /** Lets time pass, in the player, in the viewer and in the routine. Does nothing where nothing runs. */
    fun tick() {
        player.tick()
        viewer.tick()
        routine.tick()
    }

    /** The page went out of view, or is closing: the routine keeps where it stands. */
    fun away() {
        routine.background()
    }

    /**
     * The page is in view again. Time that passed while it was away is
     * caught up on, the screen stays on again if a série runs, and what the
     * classic app logged meanwhile is taken in. True if something was, so
     * that a screen can draw again. (It also hears of it by [Store.writes].)
     */
    fun back(): Boolean {
        routine.foreground()
        tick()
        return preview.follow(routineToo = false)
    }
}
