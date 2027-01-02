package exercises.core

import exercises.core.AppRig.Companion.exercises
import exercises.core.AppRig.Companion.of
import exercises.core.AppRig.Companion.reps
import exercises.core.AppRig.Companion.set
import exercises.core.fakes.FakeGitHub
import exercises.core.json.Js
import exercises.core.json.Json
import exercises.core.json.JsonArray
import exercises.core.json.JsonNull
import exercises.core.json.JsonNumber
import exercises.core.json.JsonObject
import exercises.core.json.JsonString
import kotlin.io.encoding.Base64
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * What becomes of what was done in the preview alone, on the day it first
 * syncs. Until then the app says that all of it stays there, so whoever
 * tries a button out has no other device in mind. From then on whatever the
 * preview holds is every device's. The classic app has no such day.
 */
class JoinTest {
    private val token = "ghp_notARealToken"
    private val gitHub = FakeGitHub(token)

    /**
     * A phone on which the classic app has three sets, two weights and what
     * it has changed of them, and has synced all of it. The preview has been
     * started beside it once.
     */
    private inner class Phone {
        val rig = AppRig("iPhone").also { it.network = gitHub }
        val heavy = Catalog.exercises.filter { it.weight != null }
        var app: App
        val said = ArrayList<String>()

        init {
            val rules = Rules(rig.classic, rig.playerFx, Toast())
            for (ex in listOf("push-up", "plank", "pull-up")) {
                rig.classic.logSet(set(ex))
                rig.clock.advance(60_000)
            }
            rules.setWeight(heavy[0], JsonNumber(heavy[0].weight!! + 2.5))
            rules.setWeight(heavy[1], JsonNumber(heavy[1].weight!! + 5))
            rig.clock.advance(60_000)
            rig.classicHas("sync", """{"token":"$token","gistId":"ours","lastSync":0,"auto":true}""")
            gitHub.gists["ours"] = null
            GistSync(rig.classic, rig.clock, gitHub).syncNow {}
            gitHub.answerAll()
            gitHub.take()
            rig.clock.advance(60_000)
            app = rig.start()
            settings()
        }

        fun settings() = apply {
            app.toast.heard = { said += it.text }
            app.screens.show(Screens.HISTORY)
            if (app.history.page.value !is SettingsPage) assertTrue(app.history.openSettings())
        }

        fun startAgain() = apply {
            app = rig.start()
            settings()
        }

        fun take(): List<String> = said.toList().also { said.clear() }
        fun question(): Question = assertNotNull(app.settings.questions.state.value, "nothing is asked")
        fun asksNothing() = assertNull(app.settings.questions.state.value?.text)
        fun join() = app.settings.join()

        /** What is stored under the four keys that a sync is about, by the classic app and by the preview. */
        fun theirs() = Preview.MERGED.associateWith { rig.theirs(it) }
        fun mine() = Preview.MERGED.associateWith { rig.mine(it) }
    }

    private fun shared(gist: String = "ours"): JsonObject = Json.parse(gitHub.gists.getValue(gist)!!) as JsonObject
    private fun list(key: String, gist: String = "ours") = Js.iterate(shared(gist)[key]!!)
    private fun inTheGist(gist: String = "ours"): List<String> = list("log", gist).map { Js.str(Js.prop(it, "ex")) }

    /** The weight changes of the gist, each with what it says: a new weight, or that it is deleted. */
    private fun weightsInTheGist(): Map<String, String> =
        list("wlog").associate { Js.str(Js.prop(it, "ex")) to if (Js.truthy(Js.prop(it, "deleted"))) "deleted" else Js.str(Js.prop(it, "to")) }

    // ————— what was deleted —————

    @Test fun aSetThatWasDeletedInThePreviewAloneComesBackAndIsDeletedNowhere() {
        val phone = Phone()
        val theirs = phone.rig.theirs()
        phone.app.store.deleteEntries(of("plank"))
        assertEquals(listOf("push-up", "pull-up"), exercises(phone.app.store))

        phone.join()
        phone.asksNothing()
        gitHub.answerAll()

        assertEquals(listOf("Sync connected · 1 set pulled"), phone.take())
        assertEquals(listOf("push-up", "plank", "pull-up"), exercises(phone.app.store))
        assertEquals(listOf("push-up", "plank", "pull-up"), inTheGist())
        assertEquals(emptyList(), list("deleted"))
        assertEquals(theirs, phone.rig.theirs(), "the classic app's own data")
        assertNull(phone.app.trouble())
    }

    @Test fun whatTheClassicAppHasDeletedStaysDeleted() {
        val phone = Phone()
        phone.rig.classic.deleteEntries(of("push-up"))
        phone.startAgain()
        phone.app.store.deleteEntries(of("plank"))

        phone.join()
        gitHub.answerAll()

        assertEquals(listOf("plank", "pull-up"), exercises(phone.app.store))
        // The classic app has not synced since, and what it has deleted reaches the others through the preview.
        assertEquals(listOf("plank", "pull-up"), inTheGist())
        assertEquals(1, list("deleted").size)
    }

    @Test fun theWeightChangesThatWereClearedInThePreviewAloneComeBack() {
        val phone = Phone()
        // One of the two is gone in the classic app as well.
        phone.rig.classic.deleteWeightChanges { Js.str(Js.prop(it, "ex")) == phone.heavy[1].id }
        phone.startAgain()
        val before = weightsInTheGist()
        assertEquals(2, before.size)
        phone.app.settings.resetWeights()
        phone.app.settings.questions.yes()
        assertEquals(emptyList(), phone.app.store.liveWeightLog())
        phone.take()

        phone.join()
        phone.asksNothing()
        gitHub.answerAll()

        assertEquals(listOf("Sync connected"), phone.take(), "no set has come")
        assertEquals(before + (phone.heavy[1].id to "deleted"), weightsInTheGist())
        assertEquals(listOf(phone.heavy[0].id), phone.app.store.liveWeightLog().map { Js.str(Js.prop(it, "ex")) })
    }

    @Test fun whatWasLoggedAndChangedInThePreviewStaysWhileWhatWasDeletedThereComesBack() {
        val phone = Phone()
        phone.app.store.logSet(set("dip"))
        phone.app.rules.setWeight(phone.heavy[2], JsonNumber(98))
        phone.app.store.deleteWeightChanges { Js.str(Js.prop(it, "ex")) == phone.heavy[0].id }
        phone.app.store.deleteEntries(of("plank"))
        phone.take()

        phone.join()
        phone.app.settings.questions.yes()
        gitHub.answerAll()
        assertEquals(listOf("Sync connected · 1 set pulled"), phone.take())
        assertEquals(listOf("push-up", "plank", "pull-up", "dip"), inTheGist())
        assertEquals(phone.heavy.take(3).associate { it.id to if (it == phone.heavy[2]) "98" else weightsInTheGist()[it.id] }, weightsInTheGist())
        assertFalse("deleted" in weightsInTheGist().values)
    }

    @Test fun whatNoSyncCarriesGoesOnFollowingTheClassicApp() {
        for (along in listOf(true, false)) {
            val phone = Phone()
            phone.rig.classicHas("routine", """{"feet":{"i":1,"phase":"hold","remaining":9}}""")
            phone.rig.classicHas("settings", """{"theme":"light"}""")
            phone.startAgain()
            val routine = phone.rig.mine("routine")
            assertEquals("light", Js.str(phone.app.theme.current()))
            phone.rig.classicHas("routine", """{"feet":{"i":2,"phase":"hold","remaining":9}}""")
            phone.app.store.logSet(set("dip"))
            phone.app.store.deleteEntries(of("plank"))
            phone.join()
            phone.app.settings.questions.run { if (along) yes() else other() }
            gitHub.answerAll()
            // Where a série stands is known to the routine, which may be running. So it is taken in at a start only.
            assertEquals(routine, phone.rig.mine("routine"))
            phone.rig.classicHas("settings", """{"theme":"dark"}""")
            phone.startAgain()
            assertNotEquals(routine, phone.rig.mine("routine"))
            assertEquals("dark", Js.str(phone.app.theme.current()))
        }
    }

    @Test fun aWeightThatIsBackWhereTheDayBeganIsAChangeAndNoDeletion() {
        for (day in 0..1) for (along in listOf(true, false)) {
            val phone = Phone()
            val (ex, was) = phone.heavy[0] to JsonNumber(phone.heavy[0].weight!!)
            val changes = weightsInTheGist()
            phone.rig.clock.advance(day * 24 * 3_600_000L)
            phone.app.rules.setWeight(ex, JsonNumber(99))
            phone.app.rules.setWeight(ex, was)
            // On the same day the log has no change any more, and a day later one more.
            assertEquals(if (day == 0) 1 else 3, phone.app.store.liveWeightLog().size)
            phone.take()

            phone.join()
            assertEquals("v2 holds changed weights or reps for 1 exercise.", phone.question().paragraphs[1])
            assertNull(phone.question().note, "nothing was deleted")
            phone.app.settings.questions.run { if (along) yes() else other() }
            gitHub.answerAll()
            assertEquals(listOf("Sync connected"), phone.take())
            assertEquals(if (along) was.value else was.value + 2.5, Js.num(phone.app.rules.weightFor(ex)))
            val own = list("wlog").filter { Js.str(Js.prop(it, "ex")) == ex.id }.map { if (Js.truthy(Js.prop(it, "deleted"))) "deleted" else Js.str(Js.prop(it, "to")) }
            assertEquals(if (!along) listOf(changes.getValue(ex.id)) else if (day == 0) listOf("deleted") else listOf(changes.getValue(ex.id), Js.str(was)), own)
            assertEquals(own.filter { it != "deleted" }, phone.app.store.liveWeightLog().filter { Js.str(Js.prop(it, "ex")) == ex.id }.map { Js.str(Js.prop(it, "to")) })
        }
        // Whoever clears the log of weights as well has deleted something, if the weight went back on another day.
        val phone = Phone()
        phone.rig.clock.advance(24 * 3_600_000L)
        phone.app.rules.setWeight(phone.heavy[0], JsonNumber(phone.heavy[0].weight!!))
        phone.app.store.clearWeightChanges()
        phone.join()
        assertEquals("What you deleted in v2 alone comes back.", phone.question().note)
        phone.app.settings.questions.yes()
        gitHub.answerAll()
        assertEquals(2, weightsInTheGist().values.count { it != "deleted" })
    }

    @Test fun onceItHasSyncedADeletionIsOneForEveryDevice() {
        val phone = Phone()
        phone.join()
        gitHub.answerAll()
        phone.take()
        phone.app.store.deleteEntries(of("plank"))
        phone.app.settings.syncNow()
        gitHub.answerAll()
        assertEquals(listOf("push-up", "pull-up"), inTheGist())

        // It leaves, something is deleted while it is alone again, and it comes back.
        phone.app.settings.disconnect()
        phone.app.settings.questions.yes()
        gitHub.answerAll()
        phone.app.store.deleteEntries(of("push-up"))
        phone.take()
        phone.join()
        gitHub.answerAll()
        assertEquals(listOf("Sync connected · 1 set pulled"), phone.take())
        assertEquals(listOf("push-up", "pull-up"), inTheGist())
        assertEquals(listOf("push-up", "pull-up"), exercises(phone.app.store))
    }

    @Test fun whatHasComeBackByItselfIsNotThereTwiceAfterAnUndo() {
        val all = listOf("push-up", "plank", "pull-up")
        // Deleted while the first sync is on its way: what GitHub holds has come, and with it the set is back. Then Undo is tapped.
        val phone = Phone()
        phone.join()
        phone.app.history.delete(HistoryTarget.OneExercise(phone.app.store.today(), "plank"))
        assertEquals(listOf("push-up", "pull-up"), exercises(phone.app.store))
        gitHub.answer()
        assertEquals(all, exercises(phone.app.store))
        val mine = phone.mine()
        phone.app.toast.undo()
        assertEquals(mine, phone.mine())
        gitHub.answerAll()
        assertEquals(all, exercises(phone.app.store))
        assertEquals(all, inTheGist())
    }

    @Test fun whatWasDeletedAndThenLeftOutIsNotThereTwiceAfterAnUndoEither() {
        val all = listOf("push-up", "plank", "pull-up")
        val phone = Phone()
        phone.app.store.logSet(set("dip"))
        phone.app.history.delete(HistoryTarget.Day(phone.app.store.today()))
        assertEquals(emptyList(), exercises(phone.app.store))
        phone.app.store.logSet(set("sit-up"))
        phone.join()
        phone.app.settings.questions.other()
        assertEquals(all, exercises(phone.app.store))
        // What was only ever there is gone with all that was left out, and the Undo of its deletion brings it back.
        phone.app.toast.undo()
        assertEquals(all + "dip", exercises(phone.app.store))
    }

    @Test fun aPageThatIsClosedBeforeItsFirstSyncHasNotSyncedYet() {
        val phone = Phone()
        phone.app.store.deleteEntries(of("plank"))
        phone.join()
        assertEquals(1, gitHub.waiting)
        gitHub.forget()

        // The connection is there, and nothing has gone through it.
        phone.startAgain()
        assertTrue(phone.app.sync.connected)
        phone.rig.clock.advance(GistSync.AFTER_A_START_MS)
        phone.app.tick()
        gitHub.answerAll()
        assertEquals(listOf("push-up", "plank", "pull-up"), inTheGist())
        assertEquals(listOf("push-up", "plank", "pull-up"), exercises(phone.app.store))
    }

    @Test fun whereGitHubDoesNotAnswerNothingHasComeBackYet() {
        for (typed in listOf(null, token)) {
            val phone = Phone()
            phone.app.store.deleteEntries(of("plank"))
            val mine = phone.mine()
            if (typed == null) phone.join() else {
                // The token is good and there is a gist. What is in it does not come.
                phone.app.settings.connect(typed)
                gitHub.answer()
            }
            gitHub.lose()
            assertEquals(listOf("Sync failed: no connection to GitHub"), phone.take())
            assertEquals(mine, phone.mine())
        }
    }

    @Test fun aGistThatIsMadeForItHasNoneOfThoseDeletions() {
        val phone = Phone()
        gitHub.gists.clear()
        phone.app.store.deleteEntries(of("plank"))
        phone.app.settings.connect(token)
        gitHub.answer()
        gitHub.answer()
        // This is the gist as it is made, before the first sync.
        assertEquals(listOf("GET /gists?per_page=100", "POST /gists", "GET /gists/made-1"), gitHub.take())
        assertEquals(listOf("push-up", "plank", "pull-up"), inTheGist("made-1"))
        assertEquals(emptyList(), list("deleted", "made-1"))
        gitHub.answerAll()
        assertEquals(listOf("Sync connected · 1 set pulled"), phone.take())
        assertEquals(listOf("push-up", "plank", "pull-up"), inTheGist("made-1"))
        assertEquals(emptyList(), list("deleted", "made-1"))
    }

    @Test fun whereADeletionCannotBeTakenBackNothingGoesOut() {
        for (key in listOf("deleted", "wlog", "preview")) {
            val phone = Phone()
            val before = gitHub.gists.getValue("ours")
            phone.app.store.deleteEntries(of("plank"))
            phone.app.store.clearWeightChanges()
            phone.rig.storage.full = { it == Preview.DATA_PREFIX + key }
            phone.join()
            gitHub.answerAll()
            assertEquals(listOf("GET /gists/ours"), gitHub.take(), key)
            assertEquals(listOf("Sync failed: this device could not store it"), phone.take(), key)
            assertEquals(before, gitHub.gists.getValue("ours"), key)
            assertFalse(phone.app.sync.connected, key)
            // And no gist is made of it.
            gitHub.gists.clear()
            phone.app.settings.connect(token)
            gitHub.answerAll()
            assertEquals(listOf("GET /gists?per_page=100"), gitHub.take(), key)
            assertEquals(listOf("Sync failed: this device could not store it"), phone.take(), key)
            assertFalse(phone.app.sync.connected, key)
        }
    }

    // ————— what was logged and changed —————

    @Test fun whatThePreviewHoldsAloneIsAskedAboutBeforeItGoesToTheOthers() {
        val phone = Phone()
        phone.app.store.logSets(set("dip"), 3.0)
        val (theirs, mine) = phone.theirs() to phone.mine()

        phone.join()
        val question = phone.question()
        assertEquals(
            listOf(
                "Take along what you did in v2 so far?",
                "v2 holds 3 sets that the classic app does not have.",
                "Take it along, and every device that syncs gets it. Leave it out, and it is deleted here.",
            ),
            question.paragraphs,
        )
        assertEquals(listOf("Take along", "Leave out", "Cancel"), listOf(question.yes, question.other, question.no))
        assertFalse(question.takesAway)
        assertTrue(phone.app.settings.busy)
        assertEquals(0, gitHub.waiting, "GitHub is asked before the answer")
        // While it is asked nothing under it is taken.
        phone.join()
        phone.app.settings.connect(token)
        assertEquals(0, gitHub.waiting)

        // "Cancel", Escape and Back leave everything as it is.
        for (no in listOf({ phone.app.settings.questions.no() }, { phone.app.keyboard("Escape", alone = true) }, { phone.rig.history.back() })) {
            if (phone.app.settings.questions.state.value == null) phone.join()
            phone.question()
            no()
            phone.rig.history.land()
            phone.asksNothing()
            assertNull(phone.app.settings.work.value)
            assertEquals(0, gitHub.waiting)
            assertTrue((phone.app.history.page.value as SettingsPage).sync.let { it as SyncSetup }.classicSyncs)
            assertEquals(mine, phone.mine())
        }
        assertEquals(emptyList(), phone.take())

        phone.join()
        phone.app.settings.questions.yes()
        phone.asksNothing()
        assertEquals(SyncWork.JOINING, phone.app.settings.work.value)
        gitHub.answerAll()
        assertEquals(listOf("Sync connected"), phone.take())
        assertEquals(listOf("push-up", "plank", "pull-up", "dip", "dip", "dip"), inTheGist())
        assertEquals(theirs, phone.theirs())
    }

    @Test fun whatIsLeftOutIsGoneHereAndReachesNobody() {
        val phone = Phone()
        phone.app.store.logSets(set("dip"), 3.0)
        phone.app.store.deleteEntries(of("plank"))
        phone.app.rules.setWeight(phone.heavy[0], JsonNumber(99))
        phone.app.rules.setWeight(phone.heavy[2], JsonNumber(98))
        phone.app.theme.set("dark")
        phone.app.store.set("routine", Json.parse("""{"feet":{"i":4,"phase":"hold","remaining":9}}"""))
        val before = gitHub.gists.getValue("ours")!!
        val routine = phone.rig.mine("routine")

        phone.rig.classicHas("routine", """{"feet":{"i":2,"phase":"hold","remaining":9}}""")
        phone.join()
        assertEquals("What you deleted in v2 alone comes back.", phone.question().note)
        assertEquals(1, phone.rig.history.depth())
        phone.app.settings.questions.other()
        phone.asksNothing()
        phone.rig.history.land()
        assertEquals(0, phone.rig.history.depth(), "Back closes what is under the question now")
        assertEquals(phone.theirs(), phone.mine(), "to the character")
        assertEquals("dark", Js.str(phone.app.theme.current()))
        assertEquals(routine, phone.rig.mine("routine"))
        assertEquals(SyncWork.JOINING, phone.app.settings.work.value)
        gitHub.answerAll()

        assertEquals(listOf("Sync connected"), phone.take())
        assertEquals(listOf("push-up", "plank", "pull-up"), inTheGist())
        val was = Json.parse(before) as JsonObject
        for (key in Preview.MERGED) assertEquals(Json.stringify(was[key]!!), Json.stringify(shared()[key]!!), key)
        assertEquals(phone.heavy[0].weight!! + 2.5, Js.num(phone.app.rules.weightFor(phone.heavy[0])))
        // Nothing of it comes back at a later start either.
        phone.startAgain()
        assertEquals(listOf("push-up", "plank", "pull-up"), exercises(phone.app.store))
        assertEquals("dark", Js.str(phone.app.theme.current()))
        assertNull(phone.app.trouble())
    }

    @Test fun whereItCannotBeLeftOutNothingGoesOut() {
        for (stuck in listOf("log", "prefs", "deleted", "wlog")) {
            val phone = Phone()
            phone.app.store.logSet(set("dip"))
            phone.app.store.deleteEntries(of("plank"))
            phone.app.rules.setWeight(phone.heavy[2], JsonNumber(99))
            phone.rig.storage.stuck = { it == Preview.DATA_PREFIX + stuck }
            phone.join()
            phone.app.settings.questions.other()
            assertEquals(listOf("Sync failed: what v2 holds could not be deleted"), phone.take(), stuck)
            assertEquals("the preview's data could not be removed first", phone.app.trouble(), stuck)
            assertEquals(0, gitHub.waiting, stuck)
            assertNull(phone.app.settings.work.value, stuck)
            assertFalse(phone.app.sync.connected, stuck)
            // What could be deleted is, and the classic app's is in its place. (A mark that stays keeps its set away.)
            for (key in Preview.MERGED - stuck) if (key != "log" || stuck != "deleted") assertEquals(phone.rig.theirs(key), phone.rig.mine(key), "$stuck: $key")
        }
        // It is gone, and there is no room for the classic app's: the sync says so, and the gist is left alone.
        Phone().let { phone ->
            phone.app.store.logSet(set("dip"))
            val before = gitHub.gists.getValue("ours")
            phone.rig.storage.full = { it == Preview.DATA_PREFIX + "log" }
            phone.join()
            phone.app.settings.questions.other()
            gitHub.answerAll()
            assertEquals(listOf("Sync failed: this device could not store it"), phone.take())
            assertEquals(before, gitHub.gists.getValue("ours"))
        }
        // Nor where the note cannot be written, because then nothing of the classic app's would come in its place.
        val phone = Phone()
        phone.app.store.logSet(set("dip"))
        val mine = phone.mine()
        phone.rig.storage.full = { it == AppRig.NOTE_KEY }
        phone.join()
        phone.app.settings.questions.other()
        assertEquals(listOf("Sync failed: what v2 holds could not be deleted"), phone.take())
        assertEquals(mine, phone.mine())
        assertEquals(0, gitHub.waiting)
    }

    @Test fun theQuestionSaysWhatThereIs() {
        fun asked(what: Phone.() -> Unit): Pair<String?, String?> {
            val phone = Phone()
            phone.what()
            phone.join()
            return phone.app.settings.questions.state.value.let { it?.paragraphs?.get(1) to it?.note }
        }
        assertEquals(null to null, asked { })
        assertEquals("v2 holds 1 set that the classic app does not have." to null, asked { app.store.logSet(set("dip")) })
        assertEquals("v2 holds 1,234 sets that the classic app does not have." to null, asked { app.store.logSets(set("dip"), 1234.0) })
        assertEquals("v2 holds changed weights or reps for 1 exercise." to null, asked { app.rules.setWeight(heavy[0], JsonNumber(99)) })
        assertEquals("v2 holds changed weights or reps for 2 exercises." to null, asked {
            app.rules.setWeight(heavy[0], JsonNumber(99))
            app.store.setPref("push-up", JsonObject.build { put("reps", 20) })
        })
        assertEquals("v2 holds 2 sets that the classic app does not have, and changed weights or reps for 1 exercise." to "What you deleted in v2 alone comes back.", asked {
            app.store.logSets(set("dip"), 2.0)
            app.rules.setWeight(heavy[2], JsonNumber(7))
            app.store.deleteEntries(of("plank"))
        })
        // The clearing of the weights counts as well.
        assertEquals("What you deleted in v2 alone comes back.", asked { app.store.logSet(set("dip")); app.store.clearWeightChanges() }.second)
        // A set that was logged and deleted here has never been anywhere else.
        assertEquals(null to null, asked { app.store.logSet(set("dip")); app.store.deleteEntries(of("dip")) })
        assertEquals("v2 holds 1 set that the classic app does not have." to null, asked { app.store.logSet(set("dip")); app.store.logSet(set("squat")); app.store.deleteEntries(of("dip")) })
        // Nor is a weight that was changed here and is back: neither what the programme says nor what the classic app has.
        assertEquals("v2 holds 1 set that the classic app does not have." to null, asked {
            app.rules.setWeight(heavy[2], JsonNumber(99))
            app.rules.setWeight(heavy[2], JsonNumber(heavy[2].weight!!))
            app.store.logSet(set("dip"))
        })
        assertEquals(null to null, asked {
            app.rules.setWeight(heavy[0], JsonNumber(99))
            app.rules.setWeight(heavy[0], JsonNumber(heavy[0].weight!! + 2.5))
        })
        assertEquals(null to null, asked {
            for (ex in Catalog.exercises) app.store.setPref(ex.id, JsonObject.build {
                for ((name, value) in Rules.programme(ex)) if (name != "weight" || ex !in heavy.take(2)) put(name, value)
                if (ex == heavy[2]) put("weight", JsonNull)
            })
        })
        assertEquals("v2 holds changed weights or reps for 4 exercises." to null, asked {
            app.store.setPref(heavy[2].id, JsonObject.build { put("sets", 9) })
            app.store.setPref(heavy[3].id, JsonObject.build { put("mode", "time") })
            app.store.setPref(heavy[4].id, JsonObject.build { put("time", 75) })
            app.store.setPref("no longer there", JsonObject.build { put("reps", 9) })
        })
        // Nor what both chose alike, or what the classic app chose later. At the same moment this device's is taken.
        assertEquals(null to null, asked { app.rules.setWeight(heavy[0], JsonNumber(heavy[0].weight!! + 2.5)) })
        assertEquals("v2 holds changed weights or reps for 1 exercise." to null, asked {
            val at = Js.prop(Js.prop(app.store.get("prefs"), heavy[0].id), "_ts")!!
            app.store.set("prefs", JsonObject.build { put(heavy[0].id, JsonObject.build { put("weight", 7); put("_ts", at) }) })
        })
        assertEquals(null to null, asked {
            app.rules.setWeight(heavy[0], JsonNumber(99))
            rig.clock.advance(60_000)
            Rules(rig.classic, rig.playerFx, Toast()).setWeight(heavy[0], JsonNumber(50))
        })
        // The log of the other devices would say that it was 99 on the day before.
        assertEquals("v2 holds changed weights or reps for 1 exercise." to null, asked {
            app.rules.setWeight(heavy[0], JsonNumber(99))
            app.rules.setWeight(heavy[1], JsonNumber(heavy[1].weight!! + 5))
            rig.clock.advance(24 * 3_600_000)
            Rules(rig.classic, rig.playerFx, Toast()).setWeight(heavy[0], JsonNumber(50))
        })
    }

    @Test fun aTokenAndASetupCodeAskTheSame() {
        val code = Sync.PAIR + Base64.encode("""{"t":"$token","g":"ours"}""".encodeToByteArray())
        // The last is a code that a mail program has broken into lines.
        for (typed in listOf(token, code, code.take(20) + "\n" + code.drop(20))) for (along in listOf(true, false)) {
            val phone = Phone()
            phone.app.store.logSet(set("dip"))
            // What cannot be meant is refused before anything is asked.
            phone.app.settings.connect("")
            phone.app.settings.connect(Sync.PAIR + "%")
            phone.app.settings.connect("ghp_\u0142")
            phone.asksNothing()
            assertEquals(3, phone.take().size)
            phone.app.settings.connect(typed)
            phone.question()
            assertEquals(0, gitHub.waiting)
            phone.app.settings.questions.run { if (along) yes() else other() }
            assertEquals(SyncWork.CONNECTING, phone.app.settings.work.value)
            gitHub.answerAll()
            assertEquals(listOf("Sync connected"), phone.take())
            assertEquals(listOf("push-up", "plank", "pull-up") + if (along) listOf("dip") else emptyList(), inTheGist())
        }
    }

    @Test fun whereTheConnectionFailsItIsAskedAgain() {
        val phone = Phone()
        phone.app.store.logSet(set("dip"))
        phone.join()
        phone.app.settings.questions.yes()
        gitHub.lose()
        assertEquals(listOf("Sync failed: no connection to GitHub"), phone.take())
        phone.join()
        phone.question()
        phone.app.settings.questions.other()
        gitHub.lose()
        assertEquals(listOf("Sync failed: no connection to GitHub"), phone.take())
        // Now there is nothing left to ask about.
        phone.join()
        phone.asksNothing()
        assertEquals(1, gitHub.waiting)
    }

    @Test fun whatWasTakenAlongIsAskedAboutNoMore() {
        val phone = Phone()
        phone.app.store.logSet(set("dip"))
        phone.join()
        phone.app.settings.questions.yes()
        gitHub.answerAll()
        phone.app.store.logSet(set("squat"))
        phone.app.settings.syncNow()
        phone.asksNothing()
        gitHub.answerAll()
        assertEquals(listOf("push-up", "plank", "pull-up", "dip", "squat"), inTheGist())
    }

    @Test fun setsThatTheOthersHaveDeletedCountAsNoneThatCameIn() {
        val phone = Phone()
        gitHub.gists["ours"] = Json.stringify(JsonObject.build {
            for ((key, value) in shared().entries) put(key, if (key == "deleted") JsonArray(phone.app.store.log().take(2).map { JsonString(Store.logKey(it)) }) else value)
        })
        val told = ArrayList<SyncResult>()
        phone.app.sync.connect(phone.app.preview!!.setupCode()!!) { told += it }
        gitHub.answerAll()
        assertEquals(0, assertIs<SyncResult.Done>(told.single()).pulled)
        assertEquals(listOf("pull-up"), exercises(phone.app.store))
    }

    @Test fun whatTheProgrammeSaysHoldsWhereNothingWasChosen() {
        val rules = AppRig().let { Rules(it.classic, it.playerFx, Toast()) }
        for (ex in Catalog.exercises) {
            val programme = Rules.programme(ex)
            assertEquals(
                listOfNotNull(rules.weightFor(ex)?.let { "weight" to it }, "sets" to rules.setsFor(ex), "mode" to rules.modeFor(ex), "time" to rules.timeFor(ex)).map { (name, value) -> name to Json.stringify(value) },
                (programme - "reps").map { (name, value) -> name to Json.stringify(value) },
                ex.id,
            )
            assertEquals(ex.target, Js.num(programme["reps"]))
        }
    }

    @Test fun afterTheCutoverThereIsNothingToAsk() {
        val phone = Phone()
        phone.rig.classicHas("sync", null)
        val app = phone.rig.live()
        app.screens.show(Screens.HISTORY)
        assertTrue(app.history.openSettings())
        app.store.logSet(set("dip"))
        app.store.deleteEntries(of("plank"))
        app.settings.connect(token)
        assertNull(app.settings.questions.state.value)
        gitHub.answerAll()
        // As in the classic app: what was deleted while it did not sync is deleted everywhere once it does.
        assertEquals(listOf("push-up", "pull-up", "dip"), inTheGist())
    }

    @Test fun recordsThatAreNoneStandInNobodysWay() {
        val phone = Phone()
        phone.rig.classicHas("log", "[null]")
        phone.rig.classicHas("wlog", "[null]")
        phone.rig.classicHas("prefs", "[]")
        phone.rig.classicHas("deleted", "{}")
        phone.app.store.set("prefs", Json.parse("""{"push-up":5,"plank":{"_ts":"x","reps":3},"dip":{"_ts":9}}"""))
        phone.app.store.set("wlog", Json.parse("[null]"))
        val own = phone.app.preview!!.own()
        assertEquals(listOf(3, 0), listOf(own.sets, own.exercises))
        assertFalse(own.deleted)
        for (text in listOf("5", "\"x\"", "null", "{}")) {
            for (key in Preview.MERGED) phone.app.store.set(key, Json.parse(text))
            assertFalse(phone.app.preview!!.own().any, text)
            assertTrue(phone.app.preview!!.comeBack(), text)
        }
    }

    @Test fun aQuestionWithTwoAnswersHasNoOther() {
        val phone = Phone()
        phone.app.settings.reset()
        assertNull(phone.question().other)
        assertTrue(phone.question().takesAway)
        phone.app.settings.questions.other()
        phone.question()
        assertIs<SettingsPage>(phone.app.history.page.value)
        assertEquals(3, phone.app.store.log().size)
    }
}
