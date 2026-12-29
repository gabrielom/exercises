package exercises.core

/**
 * The fixed words of Settings, the classic app's, but for what stands under
 * "About": there each app speaks of itself.
 */
object SettingsWords {
    const val TITLE = "Settings"

    /** What a screen reader is told for the arrow in front of it ([HistoryEngine.closeSettings]). */
    const val SAY_BACK = "Back"

    // The names of its four parts.
    const val SYNC = "Sync"
    const val YOUR_DATA = "Your data"
    const val APPEARANCE = "Appearance"
    const val ABOUT = "About"

    // Sync, on a device that does not ([SyncSetup]).
    /** How to begin, in three steps that are numbered from 1. The pieces of a step are in turn plain and bold. */
    val STEPS = listOf(
        listOf("Already synced elsewhere? ", "Copy setup code", " there, paste it below, done."),
        listOf("Otherwise create a ", "classic", " token on github.com with only the ", "gist", " scope."),
        listOf("Paste it here — a ", "secret", " gist is created to hold your history."),
    )
    /** In the field, while nothing is typed. What is typed there is hidden, like a password. */
    const val ASKS_FOR = "Setup code or ghp_… token"
    const val CONNECT = "Connect"
    /** On the button in its place, for as long as [SyncWork.CONNECTING] goes on. */
    const val CONNECTING = "Connecting…"
    const val WHERE_IT_GOES = "Either one stays on this device and is only ever sent to api.github.com."

    // Until the cutover: the classic app is on this device as well, and may sync already ([SyncSetup.classicSyncs]). These words are v2's own.
    const val CLASSIC_SYNCS = "The classic app on this device syncs already. Join its gist, and what you log in either app shows up in both."
    const val JOIN = "Join its sync"
    /** On the button in its place, for as long as [SyncWork.JOINING] goes on. */
    const val JOINING = CONNECTING

    // And for a build that has no way to GitHub ([NoSync]).
    const val NO_SYNC = "This preview does not sync yet. Each time it opens it takes in what the classic app has logged on this device, and what you log here stays here."

    // Sync, on a device that does ([SyncStatus]).
    /** In front of when that was. */
    const val SYNCED = "Synced "
    /** In front of the gist's name and behind it. The name stands between them on a field of its own. */
    const val GIST = "Secret gist "
    const val GIST_HOLDS = " — your history only, no servers, no account."
    const val SYNC_NOW = "Sync now"
    /** In its place, for as long as [SyncWork.SYNCING] goes on. */
    const val SYNCING = "Syncing…"
    const val SHOW_CODE = "Setup code"
    const val HIDE_CODE = "Hide setup code"
    const val DISCONNECT = "Disconnect"
    const val CODE_HELP = "Paste this into the other device's box. Tap it to select the whole thing."
    const val COPY = "Copy"
    const val CODE_CARE = "The setup code carries this device's token — treat it like the token itself, and clear your clipboard once the other device is connected."

    // The four rows of "Your data". Each is a button.
    val EXPORT = SettingsRow("Export", "JSON of every set, hold and weight change")
    val IMPORT = SettingsRow("Import", "Merge a file from another device")
    val RESET_WEIGHTS = SettingsRow("Reset weight changes", "Keeps sessions, clears the weight log", danger = true)
    val RESET = SettingsRow("Reset all data", "Sessions, holds and weights — cannot be undone", danger = true)

    /** What a screen reader is told for the three themes together. */
    const val SAY_THEMES = "Theme"
    /** The three, each with its name on the button. */
    val THEMES = listOf(Theme.AUTO to "Auto", Theme.LIGHT to "Light", Theme.DARK to "Dark")

    // About ([About]). Here v2 speaks of itself.
    /** In front of the release's name. */
    const val VERSION = "Version "
    /** On the button beside it, which looks for a newer build, and in its place once one lies ready. */
    const val CHECK = "Check"
    const val UPDATE = "Update"
    val CLASSIC = SettingsRow("Open the classic version", "Both versions stay on this device")
    /** Beside a switch. */
    val OPENS_FIRST = SettingsRow("Open v2 when the app starts", "The classic version opens otherwise")
    val DIAGNOSTICS = SettingsRow("Diagnostics", "What this build does on this device, and a report to copy")
}

/** One row of a card in Settings: what it is, and a line below that says more. */
class SettingsRow(
    val title: String,
    val help: String,
    /** It takes away what cannot be had back, and is drawn in red. */
    val danger: Boolean = false,
)

/**
 * Settings, which are a page of the History screen: sync, the user's data
 * and the theme. What the app says of itself under them is [Settings.about].
 * What the buttons do is in [Settings]. Like the other pages this one is
 * drawn when the classic app draws it, so "just now" stays until it is drawn
 * again.
 */
class SettingsPage(
    val sync: SyncCard,
    /** "1,234 sets": how much an export holds of what was logged. It stands on the row for it. */
    val sets: String,
    /** The theme that is chosen, one of [SettingsWords.THEMES], or null where a file that was edited by hand has brought in another. */
    val theme: String?,
) : HistoryPage

/**
 * What stands under "About" in Settings ([Settings.about]). Unlike the page it
 * stands on it is never out of date: a look for a newer build ends when it
 * ends, and the card says so then.
 */
data class About(
    /** The release's name, behind [SettingsWords.VERSION]. */
    val version: String,
    /** The line under it: which build this is, and what is known of a newer one. */
    val says: String,
    /** A newer build lies ready, and the button is [SettingsWords.UPDATE]. */
    val ready: Boolean,
    /** A look for one is under way, and the button takes no tap. */
    val looking: Boolean,
    /** The switch beside [SettingsWords.OPENS_FIRST] is on. */
    val opensFirst: Boolean,
)

/** What Settings say of sync. */
sealed interface SyncCard

/** This build cannot sync, and says only that. */
data object NoSync : SyncCard

/** What a tap in Settings has begun and GitHub has to answer ([Settings.work]). */
enum class SyncWork { CONNECTING, JOINING, SYNCING, CLEARING }

/** This device does not sync: how to begin, and a field for a token or for another device's setup code. */
class SyncSetup(
    /** The classic app on this device does. Then one tap is enough ([Settings.join]), and that is offered first. */
    val classicSyncs: Boolean,
) : SyncCard

/** This device syncs. */
class SyncStatus(
    /** "20 h ago", behind [SettingsWords.SYNCED]. */
    val synced: String,
    /** All that sync through the same gist, this one first and then the one that was seen last. */
    val devices: List<SyncedDevice>,
    /** The first seven characters of the gist's name, enough to know it by. */
    val gist: String,
    /** What another device needs to join, while it is shown, or null. Whoever has it can read and write the user's gists. */
    val code: String?,
) : SyncCard

/** One of the devices that sync. */
class SyncedDevice(
    /** "iPhone", and "iPhone 2" for another of the same name. */
    val name: String,
    /** "3 min ago". */
    val seen: String,
    /** It is this one. */
    val self: Boolean,
) {
    /** All of it in words: "iPhone · 3 min ago · this device". The classic app shows it to a mouse that rests on the names. */
    val title: String get() = "$name · $seen" + if (self) " · this device" else ""
}
