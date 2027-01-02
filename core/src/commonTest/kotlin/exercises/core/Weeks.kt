package exercises.core

import exercises.core.fakes.FakeGitHub
import exercises.core.fakes.FakeHistory
import exercises.core.json.Js
import exercises.core.json.Json
import exercises.core.json.JsonArray
import exercises.core.json.JsonNumber
import exercises.core.json.JsonObject
import exercises.core.json.JsonValue
import kotlin.random.Random

/** Storage as the classic app knows it: what v2 keeps beside its data is not there. */
private class ClassicOnly(private val under: Storage) : Storage {
    private fun theirs(key: String) = key.startsWith(Store.CLASSIC_PREFIX)
    override fun read(key: String): String? = if (theirs(key)) under.read(key) else null
    override fun write(key: String, value: String) {
        check(theirs(key)) { "the classic app writes $key" }
        under.write(key, value)
    }
    override fun remove(key: String) {
        check(theirs(key)) { "the classic app removes $key" }
        under.remove(key)
    }
    override fun keys(): List<String> = under.keys().filter(::theirs)
}

/**
 * Some weeks of training, played through on a phone, a tablet and a computer
 * that share one gist. Each has the classic app, and from some day on v2's
 * preview beside it, which joins the gist on another day, with one tap. Each
 * gets one day the build that takes the classic app's place ([Takeover]), some
 * in the middle of it all and the others in the end. What the user does,
 * when, on which device and in which app is drawn from a [seed], and so is
 * all that can go wrong on the way: no reception at the gym, an answer that is
 * lost when GitHub has done already what it was asked to, a page that the
 * phone puts to sleep in the middle of a sync or throws away, clocks that do
 * not run alike, a browser that hands out the file that it read a moment ago,
 * a device that has no room at the very start that is to take the preview's
 * data over, a window in which the older build stays open.
 *
 * Beside the apps somebody keeps a book. Every tap is written into it, and
 * what it has changed is read from storage before and after it. So the book
 * knows by rules of its own what every device has to hold in the end, once
 * all of them have been online: every set that was logged and not deleted,
 * and for each exercise and each weight change what was chosen last. Nothing
 * of the sync is used for that.
 *
 * The classic app is played by the app of after the cutover ([Stage.LIVE]),
 * which the generated cases hold to the classic app's own code. The same with
 * that code itself, in a browser, is `tests/v2/weeks.spec.cjs`.
 */
internal class Weeks(private val seed: Int, private val days: Int = 21, private val tell: ((String) -> Unit)? = null) {
    private val random = Random(seed)
    private fun chance(percent: Int): Boolean = random.nextInt(100) < percent
    private fun between(from: Long, to: Long): Long = random.nextLong(from, to + 1)
    private fun <T> oneOf(all: List<T>): T = all[random.nextInt(all.size)]

    // ————— time —————

    private class Event(val at: Long, val what: () -> Unit)

    private val agenda = ArrayList<Event>()
    private var now = START

    /** Something happens that much later. Of two things at one moment the one that was said first comes first. */
    private fun later(ms: Long, what: () -> Unit) {
        val event = Event(now + ms, what)
        var at = agenda.size
        while (at > 0 && agenda[at - 1].at > event.at) at--
        agenda.add(at, event)
    }

    private fun goTo(time: Long) {
        if (time > now) now = time
        for (m in machines) m.rig.clock.now = now + m.ahead
    }

    /** Everything that is to happen happens, each at its moment, and so does what an app that is awake wants to do by itself. */
    private fun play(until: Long = Long.MAX_VALUE) {
        var left = 1_000_000
        while (true) {
            check(--left > 0) { "it never comes to an end" }
            val awake = pages.mapNotNull { page -> page.due()?.let { page to it } }.minByOrNull { it.second }
            val next = agenda.firstOrNull()?.at
            val at = minOf(awake?.second ?: Long.MAX_VALUE, next ?: Long.MAX_VALUE)
            if (at == Long.MAX_VALUE || at > until) break
            goTo(at)
            if (next != null && next <= now) agenda.removeAt(0).what() else awake!!.first.ticks()
        }
        if (until != Long.MAX_VALUE) goTo(until)
    }

    private fun say(what: String) {
        tell?.invoke("${(now - START) / Calendar.DAY_MS}d ${((now - START) % Calendar.DAY_MS) / 1000}.${((now - START) % 1000).toString().padStart(3, '0')} $what")
    }

    // ————— the book —————

    /** What is stored under the four keys that a sync is about, or what the shared file holds of them. */
    private class Held(val log: Map<String, String>, val gone: Set<String>, val prefs: Map<String, String>, val weights: Map<String, String>)

    private fun held(read: (String) -> JsonValue?): Held {
        fun list(key: String) = (read(key) as? JsonArray)?.items.orEmpty()
        val log = list("log")
        log.groupingBy(Store::logKey).eachCount().filter { it.value > 1 }.let { check(it.isEmpty()) { "there is more than one set that is ${it.keys}" } }
        return Held(
            log = log.associate { Store.logKey(it) to Json.stringify(it) },
            gone = list("deleted").mapTo(LinkedHashSet()) { Js.str(it) },
            prefs = (read("prefs") as? JsonObject)?.entries.orEmpty().associate { it.key to Json.stringify(it.value) },
            weights = list("wlog").associate { Store.weightKey(it) to Json.stringify(it) },
        )
    }

    private fun isNewer(text: String, than: String?, stamp: String): Boolean {
        fun at(t: String) = Js.num(Js.prop(Json.parse(t), stamp))
        return than == null || at(text) >= at(than)
    }

    /** What the taps have come to, of everybody together or in one preview that has not joined yet. */
    private inner class Book {
        /** Every set that was ever logged, by who it is. */
        val sets = LinkedHashMap<String, String>()

        /** Where each of those that were deleted was deleted. Whoever takes it back takes back their own. */
        val gone = LinkedHashMap<String, LinkedHashSet<Page>>()
        val prefs = LinkedHashMap<String, String>()
        val weights = LinkedHashMap<String, String>()

        fun isGone(key: String) = !gone[key].isNullOrEmpty()
        fun alive(): Map<String, String> = sets.filterKeys { !isGone(it) }

        fun chosen(exercise: String, text: String) { if (isNewer(text, prefs[exercise], "_ts")) prefs[exercise] = text }
        fun weighed(key: String, text: String) { if (isNewer(text, weights[key], "t")) weights[key] = text }

        /** What a tap has changed on a page. */
        fun note(page: Page, before: Held, after: Held) {
            for ((key, text) in after.log) if (key !in before.log && gone[key]?.remove(page) != true) sets[key] = text
            for (key in before.log.keys) if (key !in after.log) gone.getOrPut(key) { LinkedHashSet() } += page
            for ((exercise, text) in after.prefs) if (before.prefs[exercise] != text) chosen(exercise, text)
            for ((key, text) in after.weights) if (before.weights[key] != text) weighed(key, text)
        }

        /** What a preview held alone is everybody's from now on. */
        fun takeIn(other: Book) {
            for ((key, text) in other.alive()) sets[key] = text
            for ((exercise, text) in other.prefs) chosen(exercise, text)
            for ((key, text) in other.weights) weighed(key, text)
        }

        fun copy() = Book().also { it.takeIn(this) }

        /** What was deleted in the preview alone has come back, except what was only ever there. */
        fun cameBack() {
            for (key in gone.keys) if (isGone(key)) sets -= key
            gone.clear()
        }

        fun clear() {
            sets.clear()
            gone.clear()
            prefs.clear()
            weights.clear()
        }
    }

    private val everybody = Book()

    /**
     * What has arrived in the gist from a preview that did not hear of it,
     * and so has not joined. It is with everybody, unless the next device
     * that wrote the file had read it before. Once the preview has joined it
     * is certain.
     */
    private val perhaps = Book()

    /** Every set that somebody has deleted at some time, whatever became of it. */
    private val everDeleted = HashSet<String>()

    /**
     * Sets that were deleted in one app and brought back with its Undo, when
     * the other app on the same device had done something with the deletion
     * already: the preview had looked at the classic app's data and had taken
     * it over, which it keeps and hands on once it has joined. Or the two
     * work on the same data, after the switch, and the other one had sent it.
     * That takes two windows and a few seconds. All devices still have to
     * agree.
     */
    val tooLate = LinkedHashSet<String>()

    /** How many times an app has taken the classic app's place, and how many of those starts were cut short. */
    var switched = 0
        private set
    var cutShort = 0
        private set

    // ————— GitHub, and the way there —————

    private val gitHub = FakeGitHub(TOKEN)
    private var calm = true

    /** What the shared file was before the last time that it was written, and when that was. */
    private var before: String? = null
    private var writtenAt = 0L

    /** How often something new was written into the file since this was last set back, and not only another order, or that a device was seen again. */
    private var news = 0

    private fun written(was: String, now: String) {
        val (before, after) = listOf(was, now).map { text ->
            val file = Json.parse(text) as JsonObject
            held { file[it] } to (file["devices"] as JsonObject).entries.associate { it.key to Js.str(Js.prop(it.value, "name")) }
        }
        fun isNew(what: String, a: Map<String, String>, b: Map<String, String>): Boolean {
            val others = (a.keys + b.keys).filter { a[it] != b[it] }
            if (calm) for (key in others) say("    $what $key: ${a[key]} is now ${b[key]}")
            return others.isNotEmpty()
        }
        val all = listOf(
            isNew("log", before.first.log, after.first.log),
            isNew("deleted", before.first.gone.associateWith { "gone" }, after.first.gone.associateWith { "gone" }),
            isNew("prefs", before.first.prefs, after.first.prefs),
            isNew("wlog", before.first.weights, after.first.weights),
            isNew("devices", before.second, after.second),
        )
        if (true in all) news++
    }

    private inner class Wire(private val page: Page, private val visit: Int) : Network {
        override fun send(request: Request, answered: (Answer?) -> Unit) {
            val m = page.on
            val reads = request.method == "GET"
            val payload = request.body?.let { body -> held { key -> Js.prop(Json.parse(Js.str(Js.prop(Js.prop(Js.prop(Json.parse(body), "files"), GistSync.FILE), "content"))), key) } }
            if (payload != null) page.marksSent += payload.gone
            // What goes out before the preview has joined may be everybody's as soon as it has arrived.
            val own = if (reads || page.joined) null else m.own.let { it.cameBack(); it.copy() }
            fun hears(ms: Long, answer: Answer?) = later(ms) { page.hears(visit, reads, answer, answered) }
            if (!m.online) return hears(between(20, 500), null)
            // GitHub lets a browser keep an answer for a minute, and the classic app does not say that it wants a fresh one.
            m.kept?.takeIf { reads && !page.v2 && !calm && now - it.first < 60_000 }?.let { return hears(between(5, 30), it.second) }
            val fate = if (calm) 99 else random.nextInt(100)
            val there = if (calm) 50 else if (chance(5)) between(2_000, 20_000) else between(40, 900)
            if (fate < 3) return hears(there + between(100, 30_000), null)
            later(there) {
                // There is one gist, once the first device has made it.
                val gist = gitHub.gists.keys.singleOrNull()
                val newest = gist?.let(gitHub.gists::get)
                var answer: Answer? = null
                // And now and then a part of GitHub has not heard yet of what another part was just told.
                val old = reads && !calm && newest != null && now - writtenAt < 3_000 && chance(30)
                if (old) gitHub.gists[gist!!] = before
                gitHub.send(request) { answer = it }
                gitHub.answer()
                if (old) gitHub.gists[gist!!] = newest
                if (!reads) {
                    before = newest
                    writtenAt = now
                    if (newest != null) written(newest, gitHub.gists.getValue(gist!!)!!)
                    own?.let(perhaps::takeIn)
                }
                say("${page.name}: ${request.method} arrives")
                val lost = fate < 6
                val back = if (calm) 50 else between(40, 900)
                later(back) {
                    if (!lost) m.kept = if (reads) now to answer!! else null
                    page.hears(visit, reads, if (lost) null else answer, answered)
                }
            }
        }
    }

    // ————— the devices, and the two apps on each —————

    private inner class Machine(val name: String, val ahead: Long, val windows: Boolean = false) {
        val rig = AppRig(name, "classic-$name").also { it.device.willUse("preview-$name") }
        var online = true

        /** Somebody is using it. */
        var busy = false

        /** What its browser keeps of GitHub's last answer, and since when. */
        var kept: Pair<Long, Answer>? = null

        /** The preview's data here are everybody's: what is done in it counts everywhere. */
        var joined = false

        /** And what was done in the preview as long as they are not. */
        val own = Book()

        /** When the build arrives that takes the classic app's place. */
        var switches = Long.MAX_VALUE

        /** Its last start was cut short, and has left a part of the preview's data for the next one. */
        var cut = false
        val classic = Page(this, v2 = false)
        var v2 = Page(this, v2 = true)
            private set

        /** A window in which the build before that one has stayed open. */
        var old: Page? = null
            private set

        fun pages(): List<Page> = listOfNotNull(classic, v2, old)

        /** That build is here. It starts where the older one was open, or beside it, and then there are two. */
        fun takesTheNewBuild() {
            if (windows && v2.app != null && chance(40)) {
                old = v2
                v2 = Page(this, v2 = true)
            } else v2.close()
        }

        /** Whoever opens that window again gets the newer build. */
        fun hasGone(page: Page) { if (page === old) old = null }
    }

    private fun heldByPreview(on: Machine): Held = held { on.rig.mine(it)?.let(Json::parse) }

    /** One of the two apps on a device. */
    private inner class Page(val on: Machine, val v2: Boolean) {
        val name: String get() = on.name + if (!v2) "" else if (this === on.old) " v2 in the old window" else " v2"
        var app: App? = null
            private set

        /** This one works on data of its own and brings them up to the classic app's. */
        var preview = v2
            private set

        /** Counts the starts. What is on its way to a page that has gone arrives nowhere. */
        private var visit = 0
        var inView = false
            private set

        /** The phone has stopped its clocks. What comes meanwhile waits. */
        private var asleep = false
        private val waiting = ArrayList<(cut: Boolean) -> Unit>()

        /** Every mark of a deletion that has gone out from here. */
        val marksSent = HashSet<String>()

        /** What is done here counts everywhere. */
        val joined: Boolean get() = !preview || on.joined

        /** It runs a build from before the switch, and the newer one is there. */
        val isOld: Boolean get() = preview && now >= on.switches
        private val history = FakeHistory()

        fun held(): Held = if (preview) heldByPreview(on) else held { on.rig.theirs(it)?.let(Json::parse) }
        fun due(): Long? = app?.takeIf { !asleep }?.sync?.dueAt?.value?.let { it - on.ahead }

        /** Does something that the user has no part in, and sees to it that no set comes or goes with it that should not. */
        private fun watched(what: () -> Unit) {
            val was = held()
            what()
            val now = held()
            // Where the start that was to take the preview's data over was cut short, its deletions may be done at the next one only.
            val left = if (!preview && on.joined) heldByPreview(on).gone else emptySet()
            for (key in was.log.keys) if (key !in now.log) check(key in everDeleted && (key in now.gone || key in left)) { "$name has lost $key, which nobody has deleted" }
            for (key in now.log.keys) if (key !in was.log) {
                check(key in everybody.sets || key in perhaps.sets || key in on.own.sets) { "$name has got $key, which nobody has logged" }
                check(!joined || everybody.gone[key]?.contains(this) != true || key in left) { "$key has come back to $name, where it was deleted" }
            }
        }

        fun ticks() = watched { app!!.tick() }

        fun hears(visit: Int, read: Boolean, answer: Answer?, answered: (Answer?) -> Unit) {
            if (visit != this.visit) return
            val hear = { cut: Boolean -> watched { heard(read, if (cut) null else answer, answered) } }
            if (asleep) waiting += hear else hear(false)
        }

        private fun heard(read: Boolean, answer: Answer?, answered: (Answer?) -> Unit) {
            val own = on.own
            val deleted = own.gone.filterValues { it.isNotEmpty() }.keys.toList()
            answered(answer)
            if (joined || app?.sync?.synced != true) return
            // Where there was nothing to send, all that was deleted here has come back just now.
            if (read && deleted.isNotEmpty()) own.cameBack()
            say("$name has joined")
            everybody.takeIn(own)
            // What was deleted after the first sync had looked at the data goes with the next one.
            for (key in own.gone.keys) if (own.isGone(key)) everybody.gone.getOrPut(key) { LinkedHashSet() } += this
            own.clear()
            on.joined = true
            this@Weeks.joined++
        }

        fun tap(what: String, act: () -> Unit) {
            val was = held()
            act()
            val now = held()
            val gone = was.log.keys - now.log.keys
            val back = now.log.keys - was.log.keys
            say("$name: $what" + (if (gone.isEmpty()) "" else ", deletes $gone") + if (back.isEmpty()) "" else ", logs $back")
            everDeleted += gone
            (if (joined) everybody else on.own).note(this, was, now)
            for (key in back) if (key in everDeleted) {
                check(key !in marksSent) { "$name has brought $key back, whose deletion has gone out" }
                if (everybody.isGone(key)) continue
                val byThePreview = !preview && !on.own.isGone(key) && key in heldByPreview(on).gone
                if (byThePreview || on.pages().any { it !== this && !it.preview && key in it.marksSent }) tooLate += key
            }
        }

        // ————— coming and going —————

        fun open() {
            inView = true
            if (app != null) {
                say("$name comes back")
                asleep = false
                val came = waiting.toList()
                waiting.clear()
                // A connection that was cut meanwhile says so, before the app hears that it is back or after it.
                val first = chance(50)
                if (first) came.forEach { it(chance(40)) }
                watched { app!!.back() }
                if (!first) came.forEach { it(chance(40)) }
                return
            }
            visit++
            val rig = on.rig
            val wire = Wire(this, visit)
            rig.network = wire
            rig.history = history
            if (v2 && (isOld || !preview)) return takesOver()
            say("$name starts")
            watched {
                app = if (preview) rig.start()
                else App(ClassicOnly(rig.roomy), rig.clock, rig.device, rig.playerFx.effects, rig.routineFx.effects, history, network = wire, stage = Stage.LIVE)
            }
            check(app!!.trouble() == null) { "$name: ${app!!.trouble()}" }
        }

        /**
         * It starts in the classic app's place, and what was done in the preview alone is everybody's from now on, except what was
         * only deleted there. Now and then the device has no room from some point on, or the page is gone there: then nothing is
         * removed any more either. What is left comes with the next start.
         */
        private fun takesOver() {
            val rig = on.rig
            val first = preview
            preview = false
            var changes = if (!calm && rig.mine().isNotEmpty() && chance(25)) random.nextInt(8) else Int.MAX_VALUE
            val gone = chance(50)
            say("$name starts in the classic app's place" + if (changes < 8) ", and after $changes changes ${if (gone) "it is gone" else "there is no room"}" else "")
            everybody.takeIn(on.own)
            rig.roomy.full = { changes-- <= 0 }
            if (gone) rig.roomy.stuck = rig.roomy.full
            watched { app = rig.live() }
            rig.roomy.full = { false }
            rig.roomy.stuck = { false }
            if (first) switched++
            if (rig.mine("log") == null) {
                on.own.sets.clear()
                on.own.gone.clear()
            }
            if (rig.mine("prefs") == null) on.own.prefs.clear()
            if (rig.mine("wlog") == null) on.own.weights.clear()
            if (rig.mine("sync") == null) on.joined = false
            val trouble = app!!.trouble()
            on.cut = trouble != null
            if (trouble != null) {
                check(changes < 0) { "$name: $trouble" }
                cutShort++
            }
            check(on.cut == rig.mine().isNotEmpty()) { "$name has left ${rig.mine().keys} of the preview's, and says ${trouble ?: "nothing"}" }
        }

        fun leave() {
            if (!inView) return
            say("$name is put away")
            inView = false
            watched { app!!.away() }
            val visit = visit
            later(between(0, 8_000)) { if (!inView && visit == this.visit && app != null) asleep = true }
            if (chance(40)) later(between(60_000, 6 * HOUR)) { if (!inView && visit == this.visit) close() }
        }

        /** The phone needs the room, or the user closes it. */
        fun close() {
            if (app == null) return
            say("$name is closed")
            app = null
            visit++
            inView = false
            asleep = false
            waiting.clear()
            on.hasGone(this)
        }

        /** Later in this visit, if it is still the same one. */
        private fun soon(ms: Long, what: () -> Unit) {
            val visit = visit
            later(ms) { if (inView && visit == this.visit) what() }
        }

        // ————— what the user does there —————

        /** One thing after the other, and then the app is put away. */
        fun use() {
            open()
            var ms = between(500, 4_000)
            if (preview && !joined && chance(35)) soon(ms) { join() }
            repeat(random.nextInt(1, 9)) {
                soon(ms) { if (app!!.settings.questions.state.value == null) act() }
                ms += if (chance(40)) between(200, 3_000) else between(5_000, 120_000)
            }
            val visit = visit
            later(ms) {
                on.busy = false
                if (visit == this.visit) leave()
            }
        }

        private fun act() {
            val app = app!!
            val exercise = oneOf(EXERCISES)
            when (random.nextInt(100)) {
                in 0..34 -> {
                    app.screens.show(Screens.EXERCISES)
                    tap("ticks ${exercise.id}") { app.grid.tick(exercise.id) }
                }
                in 35..59 -> tap("trains ${exercise.id}") { app.store.logSets(app.rules.entryFor(exercise, JsonNumber(random.nextInt(3, 20))), random.nextInt(1, 4).toDouble()) }
                in 60..69 -> weigh(app)
                in 70..76 -> tap("sets the timer of ${exercise.id}") { app.rules.setTime(exercise, JsonNumber(15 * random.nextInt(1, 9))) }
                in 77..89 -> delete(app)
                in 90..95 -> if (app.sync.connected) { say("$name: Sync now"); app.sync.syncNow {} }
                else -> if (joined) tap("clears the weight changes") { app.store.clearWeightChanges() }
            }
        }

        private fun weigh(app: App) {
            val exercise = oneOf(HEAVY)
            val to = app.rules.weightFor(exercise).let { Js.num(it) } + 0.5 * random.nextInt(1, 6) * if (joined && chance(50)) -1 else 1
            tap("sets ${exercise.id} to $to") { app.rules.setWeight(exercise, JsonNumber(to)) }
        }

        private fun delete(app: App) {
            val sets = app.store.log()
            // What was deleted or set back in the weight changes of a preview that has not joined is JoinTest's.
            val target = if (joined && chance(30)) {
                val change = app.store.liveWeightLog().ifEmpty { return }.let(::oneOf)
                HistoryTarget.WeightChange(Js.str(Js.prop(change, "d")), Js.str(Js.prop(change, "ex")))
            } else {
                val set = sets.takeLast(40).ifEmpty { return }.let(::oneOf)
                val day = Js.str(Js.prop(set, "d"))
                if (chance(25)) HistoryTarget.Day(day) else HistoryTarget.OneExercise(day, Js.str(Js.prop(set, "ex")))
            }
            val had = held().log.keys
            tap("deletes $target") { app.history.delete(target) }
            val gone = had - held().log.keys
            val message = app.toast.state.value?.takeIf { it.undo != null } ?: return
            val visit = visit
            val undo = {
                if (app.toast.state.value === message) {
                    val left = held().log.keys
                    // At the first sync of a preview they can have come back by themselves.
                    val missing = (gone - left).size
                    tap("Undo") { app.toast.undo() }
                    check(held().log.size == left.size + missing) { "$name: of $missing sets that were deleted ${held().log.size - left.size} came back" }
                }
            }
            when (random.nextInt(100)) {
                in 0..29 -> soon(between(300, 4_900), undo)
                in 30..32 -> {
                    // Put away at once, looked at again, and only then is it taken back.
                    soon(between(300, 2_000)) {
                        leave()
                        later(between(1_000, 60_000)) {
                            if (visit == this.visit && !inView && on.pages().none { it.inView }) {
                                open()
                                soon(between(300, 2_000), undo)
                            }
                        }
                    }
                    return
                }
            }
            soon(Toast.WITH_UNDO_MS.toLong()) { app.toast.over(message) }
        }

        private fun join() {
            val app = app!!
            app.screens.show(Screens.HISTORY)
            if (app.history.page.value !is SettingsPage) app.history.openSettings()
            say("$name: Join its sync")
            app.settings.join()
            if (app.settings.questions.state.value == null) return
            soon(between(500, 8_000)) {
                when (random.nextInt(100)) {
                    in 0..59 -> { say("$name: Take along"); app.settings.questions.yes() }
                    in 60..84 -> { say("$name: Leave out"); app.settings.questions.other(); on.own.clear() }
                    else -> app.settings.questions.no()
                }
            }
        }
    }

    private val machines = listOf(
        Machine("iPhone", ahead = between(-800, 800)),
        Machine("iPad", ahead = between(-4_000, 4_000)),
        Machine("Mac", ahead = between(-2_000, 2_000), windows = true),
    )
    private val pages get() = machines.flatMap { it.pages() }

    // ————— all of it —————

    /** What the classic apps had in common before v2 came. */
    private fun before() {
        goTo(START)
        val mac = machines[2].classic
        mac.open()
        mac.tap("has trained before") {
            val store = mac.app!!.store
            store.set("log", JsonArray((1..60).map { i ->
                val t = START - 30 * Calendar.DAY_MS + i * 11 * HOUR
                JsonObject.build { put("t", t); put("d", machines[2].rig.clock.localDay(t)); put("ex", oneOf(EXERCISES).id); put("mode", "reps"); put("v", 8) }
            }))
            for (exercise in HEAVY) mac.app!!.rules.setWeight(exercise, JsonNumber(20))
        }
        mac.app!!.sync.connect(TOKEN) { check(it is SyncResult.Done) { "the first device is not connected" } }
        play(now + 30_000)
        for (m in machines.take(2)) {
            m.classic.open()
            m.classic.app!!.sync.connect(mac.app!!.sync.setupCode()!!) { check(it is SyncResult.Done) { "${m.name} is not connected" } }
            play(now + 30_000)
            m.classic.leave()
        }
        mac.leave()
        calm = false
    }

    /** Everybody is online, and each app is opened and syncs, [times] times over. */
    private fun everybodySyncs(times: Int) {
        calm = true
        repeat(times) {
            for (page in pages) {
                if (page.preview && !page.isOld && page.app == null && page.on.rig.mine().isEmpty()) continue
                page.open()
                play(now + 10_000)
                if (page.app!!.sync.connected) page.app!!.sync.syncNow { check(it is SyncResult.Done) { "${page.name} does not sync: ${(it as? SyncResult.Failed)?.why}" } }
                play(now + 10_000)
                page.leave()
                play(now + 10_000)
            }
        }
    }

    private fun everybodyAgrees() {
        everybodySyncs(2)
        news = 0
        everybodySyncs(1)
        check(news == 0) { "all agree, and something new is still written" }
        compare()
    }

    /** One side holds what it should, except that what is [perhaps] with everybody may be there as well, and that of what is [tooLate] either is right. */
    private fun agrees(what: String, expected: Map<String, String>, found: Map<String, String>, perhaps: Map<String, String> = emptyMap(), newer: (String, String) -> Boolean = { _, _ -> true }) {
        fun may(key: String): Boolean = key in tooLate || perhaps[key].let { it != null && it == found[key] && expected[key].let { sure -> sure == null || newer(it, sure) } }
        for ((key, text) in expected) check(found[key] == text || may(key)) { "$what: $key is ${found[key]}, and should be $text" }
        for ((key, text) in found) check(key in expected || may(key)) { "$what: $key is $text, and should not be there" }
    }

    /** Plays all of it, and stops at the first thing that is not as it should be. */
    fun run() = try {
        before()
        val arrives = between(0, 6)
        // One day there is the build that takes the classic app's place. A device has it a little later, or not before the end.
        val switches = START + between((arrives + 1) * Calendar.DAY_MS, days * Calendar.DAY_MS)
        for (m in machines) if (chance(70)) m.switches = switches + between(0, 3 * Calendar.DAY_MS)
        for (day in 0 until days) repeat(random.nextInt(1, 5)) {
            val m = machines[intArrayOf(0, 0, 0, 1, 2, 2)[random.nextInt(6)]]
            val at = START + day * Calendar.DAY_MS + between(0, 14 * HOUR)
            later(at - now) {
                if (!m.busy && m.pages().none { it.inView }) {
                    m.busy = true
                    if (chance(25)) {
                        m.online = false
                        later(between(60_000, 3 * HOUR)) { m.online = true }
                    }
                    if (m.v2.isOld) m.takesTheNewBuild()
                    val first = if (day >= arrives && chance(if (m.v2.joined) 60 else 45)) m.v2 else m.classic
                    first.use()
                    // A computer has room for both apps beside each other.
                    if (m.windows && day >= arrives && chance(40)) later(between(0, 20_000)) { if (first.inView) oneOf(m.pages() - first).use() }
                }
            }
        }
        play()
        for (m in machines) {
            m.online = true
            // Who does not have the build by now gets it in the end. And what a start has left is not lost, it only waits for the next one.
            if (m.v2.preview) m.switches = Long.MAX_VALUE
            if (m.cut) m.v2.close()
        }
        for (page in pages) if (chance(50)) page.close()
        everybodyAgrees()
        oneOfEach()
        // In the end every device has the newer build, and whatever an older one has left is taken in as that one starts.
        for (m in machines) {
            m.switches = minOf(m.switches, now)
            m.old?.close()
            m.v2.close()
        }
        everybodyAgrees()
        for (m in machines) check(m.rig.mine().isEmpty()) { "${m.name} has left ${m.rig.mine().keys} of the preview's" }
        oneOfEach()
    } catch (e: Throwable) {
        throw AssertionError("weeks of seed $seed, on day ${(now - START) / Calendar.DAY_MS}: ${e.message}", e)
    }

    /**
     * With nothing else to tell, a new set reaches everybody by itself, and so do a deletion, a preference and the end of a weight
     * change. The classic app does it in the odd rounds and v2 in the even ones.
     */
    private fun oneOfEach() {
        val joined = pages.filter { it.joined }
        val page = oneOf(joined.filter { it.v2 == (seed % 2 == 0) }.ifEmpty { joined })
        val things = listOf<Pair<String, (App) -> Unit>>(
            "logs one more" to { it.store.logSet(it.rules.entryFor(EXERCISES[0], JsonNumber(1))) },
            "deletes one more" to { app -> app.store.log().last().let { last -> app.store.deleteEntries { it === last } } },
            "logs one in the place of another" to { app ->
                app.store.log().last().let { last -> app.store.deleteEntries { it === last } }
                app.store.logSet(app.rules.entryFor(EXERCISES[1], JsonNumber(2)))
            },
            "sets one more timer" to { it.rules.setTime(EXERCISES[0], JsonNumber(10)) },
            "clears the weight changes once more" to { it.store.clearWeightChanges() },
        )
        for ((what, act) in things) {
            page.open()
            play(now + 2_000)
            page.tap(what) { act(page.app!!) }
            // The app sends it by itself. Put away at once it could fall asleep before it has, and would send it when it is opened again.
            // And it is asked before another app comes on: the one beside it hands on what this one has kept to itself.
            play(now + 10_000)
            val here = page.held()
            val file = inTheGist()
            check(here.log == file.log && here.gone == file.gone && here.prefs == file.prefs && here.weights == file.weights) { "${page.name} $what and does not send it" }
            page.leave()
            play(now + 2_000)
            everybodySyncs(1)
            compare()
        }
    }

    private fun inTheGist(): Held = held { Js.prop(Json.parse(gitHub.gists.values.single()!!), it) }

    /** What everybody holds, and the book. */
    private fun compare() {
        val all = pages.filter { it.joined }.map { it.name to it.held() } + ("the gist" to inTheGist())
        val first = all[0].second
        for ((name, holds) in all) {
            agrees("$name, sets", everybody.alive(), holds.log, perhaps.sets.filterKeys { !everybody.isGone(it) })
            agrees("$name, preferences", everybody.prefs, holds.prefs, perhaps.prefs) { one, other -> isNewer(one, other, "_ts") }
            agrees("$name, weight changes", everybody.weights, holds.weights, perhaps.weights) { one, other -> isNewer(one, other, "t") }
            val marks = everybody.gone.keys.filter(everybody::isGone).toSet()
            check((holds.gone - tooLate) == (marks - tooLate)) { "$name, deletions: ${holds.gone - marks} too many, ${marks - holds.gone} missing" }
            check(holds.log == first.log && holds.prefs == first.prefs && holds.weights == first.weights && holds.gone == first.gone) { "$name and ${all[0].first} do not hold the same" }
        }
        // And a preview that has not joined holds what the classic app beside it holds, and what was done in it.
        for (m in machines) if (!m.joined && m.rig.mine().isNotEmpty() && m.pages().any { it.preview }) {
            val own = m.own
            val theirs = m.classic.held()
            val both = Book().also { book ->
                book.sets += theirs.log.filterKeys { !own.isGone(it) } + own.alive().filterKeys { it !in theirs.gone }
                book.prefs += theirs.prefs
                for ((exercise, text) in own.prefs) book.chosen(exercise, text)
                book.weights += theirs.weights
                for ((key, text) in own.weights) book.weighed(key, text)
            }
            val holds = heldByPreview(m)
            agrees("${m.name} v2 alone, sets", both.alive(), holds.log)
            agrees("${m.name} v2 alone, preferences", both.prefs, holds.prefs)
            agrees("${m.name} v2 alone, weight changes", both.weights, holds.weights)
        }
    }

    /** How many previews have joined, for a test that wants to know whether enough has happened. */
    var joined = 0
        private set
    val sets: Int get() = everybody.sets.size
    val deletions: Int get() = everDeleted.size

    private companion object {
        const val START = 1_800_000_000_000L
        const val HOUR = 3_600_000L
        const val TOKEN = "ghp_notARealToken"
        val EXERCISES = Catalog.exercises.filterIndexed { i, _ -> i % 9 == 0 }.take(10)
        val HEAVY = Catalog.exercises.filter { it.weight != null }.take(4)
    }
}
