package exercises.core

import exercises.core.json.Js
import exercises.core.json.JsonValue
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/** The fixed words of what Settings say of sync through relays. The classic app has nothing of it, so all of them are v2's own. */
object RelayWords {
    const val TITLE = "Sync without an account"

    // On a device that does not ([RelaySetup]).
    const val WHAT = "Your devices leave their data for each other at a few public relays. It is encrypted on this device first: a relay sees when something is left there and how long it is, and nothing else."
    const val START = "Start"
    /** On the button in its place, for as long as [RelayWork.STARTING] goes on. */
    const val STARTING = "Starting…"
    const val JOIN_HELP = "Started on another device already? Paste its setup code."
    /** In the field, while nothing is typed. */
    const val ASKS_FOR = "Setup code"
    const val JOIN = "Join"
    /** On the button in its place, for as long as [RelayWork.JOINING] goes on. */
    const val JOINING = "Joining…"
    /** Where a link has brought the code that stands in the field ([RelaySetup.brought]). */
    const val BROUGHT = "The link you followed carries this setup code. Join with it here. Or copy it and paste it into the app on your Home Screen, if this is the browser."

    // On a device that does ([RelayStatus]).
    /** In front of when that was. */
    const val SYNCED = SettingsWords.SYNCED
    const val SYNC_NOW = SettingsWords.SYNC_NOW
    const val SYNCING = SettingsWords.SYNCING
    const val SHOW_CODE = SettingsWords.SHOW_CODE
    const val HIDE_CODE = SettingsWords.HIDE_CODE
    const val DISCONNECT = SettingsWords.DISCONNECT
    const val CODE_HELP = "Point the other device's camera at the picture, or paste the code into its Settings."
    /** What a screen reader is told of the picture. */
    const val SAY_PICTURE = "QR code with the setup code"
    const val COPY = SettingsWords.COPY
    const val COPY_LINK = "Copy as a link"
    const val CODE_CARE = "Whoever has this code can read and change everything that your devices share. Clear your clipboard once the other device has joined."

    // The list of relays, on either.
    const val RELAYS = "Relays"
    const val RELAYS_HELP = "Each holds everything, so any one of them can fail. Every device follows this list."
    /** In the field for another one, while nothing is typed. */
    const val EXAMPLE = "relay.example.org"
    const val ADD = "Add"
    /** What a screen reader is told of the button that takes one off, in front of its name. */
    const val SAY_REMOVE = "Remove"

    // How it stands with a relay.
    const val UNASKED = "Not asked yet"
    const val ASKED = "Asking…"
    const val THROUGH = "Has everything"

    /** It takes only so much at a time and gets the rest by itself. [lacks] parts are still to go, or 0: that is not known. */
    fun paused(lacks: Int, long: Boolean): String =
        (if (long) "Wants a longer pause" else if (lacks > 0) "Takes a few at a time" else "Wants a pause") + if (lacks > 0) ", $lacks to go" else ""
}

/** What a tap on the card has begun and relays have to answer. */
enum class RelayWork { STARTING, JOINING, SYNCING }

/** What Settings say of sync through relays ([RelaySettings.card]). */
sealed interface RelayCard {
    /** Its button says so, and none of the others takes a tap until then. */
    val work: RelayWork?
}

/** This build cannot do it, and nothing is said of it. */
data object NoRelays : RelayCard {
    override val work: RelayWork? get() = null
}

/** This device does not sync through relays: how to begin, and a field for another device's setup code ([RelaySettings.join]). */
class RelaySetup(
    /** Where it would begin. They can be changed before it does. While it does, how it goes with each. */
    val relays: List<RelayRow>,
    /** A setup code that a link has brought, for the field, or null. */
    val brought: String?,
    override val work: RelayWork?,
    /** How many links have brought one. By that the same link, followed again, is news for a field that was typed in since. */
    val links: Int,
) : RelayCard

/** This device syncs through relays. */
class RelayStatus(
    /** "20 h ago", behind [RelayWords.SYNCED]. */
    val synced: String,
    /** All that sync, this one first and then the one that was seen last. */
    val devices: List<SyncedDevice>,
    val relays: List<RelayRow>,
    /** What another device needs to join, while it is shown, or null. */
    val invite: InviteCard?,
    override val work: RelayWork?,
) : RelayCard

/** One relay on the list. */
class RelayRow(
    val address: String,
    /** How it is shown: "nos.lol". */
    val name: String,
    /** How it stands with it, in a few words, or null: there is nothing to say yet. */
    val says: String?,
    /** It did not go through, and [says] is why. */
    val failed: Boolean,
    /** It can be taken off the list ([RelaySettings.remove]). The last one cannot. */
    val canGo: Boolean,
)

/** What another device needs to join, in three forms. Whoever has any of them can read and change what the devices share. */
class InviteCard(
    /** For the clipboard, and to be read out if need be. */
    val code: String,
    /** The same as a link that opens the app with it, or null where the app does not know its address. */
    val link: String?,
    /** The link as a picture for a camera, or the code where there is none. */
    val picture: QrCode?,
)

/**
 * The part of Settings that is about relays: what stands on its card, and
 * what the buttons do. Unlike the rest of the page the card is never out of
 * date, like the one that says what the app is ([Settings.about]): how it
 * stands with a relay changes while it is looked at.
 */
class RelaySettings internal constructor(
    private val sync: RelaySync,
    private val devices: () -> List<SyncedDevice>,
    private val ago: (JsonValue?) -> String,
    private val toast: Toast,
    private val clipboard: Clipboard,
    private val questions: Questions,
    /** Where the app is ([Host.address]). */
    private val address: String,
    /** Goes on, once it is settled what becomes of what was done in the preview alone ([Settings.first]). */
    private val first: (go: () -> Unit) -> Unit,
    /** Settings are on the screen, and no question lies over them. */
    private val reached: () -> Boolean,
) {
    // What the card shows besides what a round says of itself. It is drawn again whenever one of these is set.

    /** Where a start would begin, until it does. */
    private var chosen = RelaySync.PROPOSED
        set(value) {
            field = value
            tell()
        }
    private var brought: String? = null
        set(value) {
            field = value
            tell()
        }
    private var links = 0
    private var codeShown = false
        set(value) {
            field = value
            tell()
        }
    private var working: RelayWork? = null
        set(value) {
            field = value
            tell()
        }

    /** The last one that was shown. It is not worked out again while it says the same. */
    private var invite: InviteCard? = null

    private val published = MutableStateFlow(draw())

    /** What stands on the card. */
    val card: StateFlow<RelayCard> get() = published

    /** This build syncs through relays, or can. */
    internal val possible: Boolean get() = sync.possible

    /** What a tap has begun is under way. */
    internal val busy: Boolean get() = working != null

    init {
        sync.onChange = ::tell
    }

    /** Draws the card again. The page does so as well when it is drawn, because what is "just now" does not stay so. */
    internal fun tell() {
        published.value = draw()
    }

    private fun draw(): RelayCard = when {
        !sync.possible -> NoRelays
        // For as long as it is not sure that it goes through, the page stays as it is, with what was typed in the field.
        !sync.connected || working == RelayWork.STARTING || working == RelayWork.JOINING ->
            RelaySetup(if (sync.connected) reported() else chosen.map { row(it, null, chosen.size) }, brought, working, links)
        else -> RelayStatus(
            synced = ago(sync.lastSync()),
            devices = devices(),
            relays = reported(),
            invite = if (codeShown) sync.setupCode()?.let(::inviteWith) else null,
            work = working,
        )
    }

    private fun reported(): List<RelayRow> = sync.reports().let { all -> all.map { row(it.address, it, all.size) } }

    private fun row(address: String, report: RelayReport?, count: Int) = RelayRow(
        address,
        RelayAddress.short(address),
        says = when (report?.state) {
            null -> null
            RelayReport.State.UNASKED -> RelayWords.UNASKED
            RelayReport.State.ASKED -> RelayWords.ASKED
            RelayReport.State.THROUGH -> RelayWords.THROUGH
            RelayReport.State.PAUSED -> RelayWords.paused(report.lacks, report.long)
            RelayReport.State.FAILED -> report.why?.replaceFirstChar { it.uppercase() } ?: ""
        },
        failed = report?.state == RelayReport.State.FAILED,
        canGo = count > 1,
    )

    private fun inviteWith(code: String): InviteCard {
        invite?.takeIf { it.code == code }?.let { return it }
        val link = if (address.isEmpty()) null else "$address#$code"
        return InviteCard(code, link, QrCode.of(link ?: code)).also { invite = it }
    }

    /** What a tap can reach, or null while another tap is being answered. */
    private inline fun <reified T : RelayCard> on(): T? = if (reached() && working == null) published.value as? T else null

    // ————— beginning —————

    /** "Start", on the first device. */
    fun start() {
        on<RelaySetup>() ?: return
        first { begin(RelayWork.STARTING) { done -> sync.start(chosen, done) } }
    }

    /**
     * A text that was typed into a field for a setup code is one for the
     * relays. In a build that has no way to them it is one all the same: it
     * is a secret, and the field for the gist asks GitHub about whatever it
     * does not know.
     */
    internal fun takes(text: String): Boolean = RelayCode.BEGINS in text

    /**
     * "Join", with what stands in this card's field: another device's setup
     * code, or the link that carries it. Nobody is asked about anything else,
     * so a token that was pasted here by mistake stays on this device, where
     * [Settings.connect] would show it to GitHub.
     */
    fun join(text: String) {
        if (reached() && working == null) {
            if (!sync.possible) toast.say(NOT_HERE) else if (sync.connected) toast.say(ALREADY)
        }
        on<RelaySetup>() ?: return
        val join = { begin(RelayWork.JOINING) { done -> sync.join(text, done) } }
        // What no relay is even asked about is said at once.
        if (sync.refuses(text) == null) first(join) else join()
    }

    private fun begin(work: RelayWork, how: (done: (SyncResult) -> Unit) -> Unit) {
        working = work
        how { came ->
            working = null
            when (came) {
                is SyncResult.Done -> {
                    brought = null
                    chosen = RelaySync.PROPOSED
                    toast.say("Sync connected" + if (came.pulled > 0) " · ${sets(came.pulled)} pulled" else "")
                }
                // What was typed stays in the field, to be tried again.
                is SyncResult.Failed -> toast.say("Sync failed: ${came.why}")
                SyncResult.Dropped -> {}
            }
        }
    }

    private fun sets(n: Int): String = if (n == 1) "1 set" else "$n sets"

    /**
     * A link has brought a setup code. It is put into the field and no more:
     * who sent the link would see and could change whatever is logged here
     * once this device has joined, so that takes a tap.
     */
    internal fun bring(code: String): Boolean {
        if (sync.connected) toast.say(ALREADY) else {
            links++
            brought = code
        }
        return true
    }

    /** "Copy", beside a code that a link has brought. */
    fun copyBrought() {
        on<RelaySetup>()?.brought?.let { copy(it, "Setup code copied — paste it into the Home Screen app") }
    }

    // ————— on a device that syncs —————

    /** "Sync now". */
    fun syncNow() {
        on<RelayStatus>() ?: return
        working = RelayWork.SYNCING
        sync.syncNow { came ->
            working = null
            when (came) {
                is SyncResult.Done -> toast.say(if (came.pulled > 0) "Synced · ${came.pulled} new ${if (came.pulled == 1) "set" else "sets"} pulled" else "Synced ✓")
                is SyncResult.Failed -> toast.say("Sync failed: ${came.why}")
                SyncResult.Dropped -> {}
            }
        }
    }

    /** "Disconnect", which asks first. */
    fun disconnect() {
        if (!reached() || published.value !is RelayStatus) return
        questions.ask(Question(LEAVE, yes = RelayWords.DISCONNECT) {
            codeShown = false
            sync.disconnect()
            toast.say("Sync disconnected")
        })
    }

    /** "Setup code" and "Hide setup code". Unlike the gist's it is not copied as it comes on: most often a camera looks at it. */
    fun toggleCode() {
        if (!reached() || published.value !is RelayStatus) return
        codeShown = !codeShown
    }

    /** "Copy", under the setup code. */
    fun copyCode() {
        shown()?.let { copy(it.code) }
    }

    /** "Copy as a link", beside it. */
    fun copyLink() {
        shown()?.link?.let { copy(it, "Link copied — open it on the other device") }
    }

    private fun shown(): InviteCard? = if (reached()) (published.value as? RelayStatus)?.invite else null

    private fun copy(text: String, said: String = "Setup code copied — paste it on the other device") {
        clipboard.copy(text) { copied -> toast.say(if (copied) said else "Clipboard unavailable — select the code below and copy it") }
    }

    // ————— the list —————

    /** "Add", with what was typed. True if it is on the list now, and then the field is emptied. */
    fun add(typed: String): Boolean {
        val card = published.value
        if (!reached() || card is NoRelays || card is RelaySetup && card.work != null) return false
        val address = RelayAddress.read(typed)
        val list = if (card is RelaySetup) chosen else sync.relays
        when {
            address == null -> toast.say("That is no address of a relay")
            address in list -> toast.say("${RelayAddress.short(address)} is on the list already")
            list.size >= RelayAddress.MOST -> toast.say("${RelayAddress.MOST} relays are the most")
            card is RelaySetup -> {
                chosen = chosen + address
                return true
            }
            else -> return sync.add(address)
        }
        return false
    }

    /** The button on a relay that takes it off the list. */
    fun remove(address: String) {
        if (!reached()) return
        when (val card = published.value) {
            is RelaySetup -> if (chosen.size > 1 && card.work == null) chosen = chosen - address
            is RelayStatus -> sync.remove(address)
            NoRelays -> {}
        }
    }

    // ————— the page —————

    /** The History screen draws another page. Neither code waits on this one behind the user's back. */
    internal fun left() {
        codeShown = false
        brought = null
    }

    internal companion object {
        const val LEAVE = "Disconnect this device from the relays? What your devices have left there stays, and the other devices keep their data."
        const val ALREADY = "This device syncs through relays already"
        const val NOT_HERE = "This version of the app does not sync through relays"
    }
}
