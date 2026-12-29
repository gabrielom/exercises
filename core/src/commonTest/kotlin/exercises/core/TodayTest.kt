package exercises.core

import exercises.core.fakes.FakeClock
import exercises.core.json.Js
import exercises.core.json.Json
import exercises.core.json.JsonArray
import exercises.core.json.JsonNumber
import exercises.core.json.JsonObject
import exercises.core.json.JsonValue
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertSame
import kotlin.test.assertTrue

/**
 * What to train today, and what was done. The classic app has nothing like
 * it, so no generated case can say what is right: these tests do.
 */
class TodayTest {
    private val rig = AppRig()
    private val clock: FakeClock get() = rig.clock

    /** The exercises of a série of the gym programme. */
    private fun gym(series: String): List<String> = Catalog.exercises.filter { it.cat == "gym" && it.group == series }.map { it.id }

    private fun a(id: String, at: Long): JsonObject = JsonObject.build {
        put("t", at); put("d", clock.localDay(at)); put("ex", id); put("mode", "reps"); put("v", 30)
    }

    /** The holds of a série of the routine, a minute and a half apart. */
    private fun holds(series: String, at: Long, n: Int = 99): List<JsonValue> = Catalog.routine.seriesById(series)!!.slots.take(n).mapIndexed { i, slot ->
        JsonObject.build {
            put("t", at + i * 90_000L); put("d", clock.localDay(at)); put("ex", slot.ex); put("mode", "time"); put("v", 60)
            slot.side?.let { put("side", it) }
            put("routine", true)
        }
    }

    /**
     * What one day held: "ab" is all of Série A and then all of Série B, and
     * "ab1" all of A and one exercise of B. "." is a day of rest.
     */
    private fun day(what: String, at: Long): List<JsonValue> = Regex("([a-h])(\\d*)").findAll(what).flatMap { found ->
        val (series, n) = found.destructured
        gym(series).take(n.toIntOrNull() ?: 99)
    }.toList().mapIndexed { i, id -> a(id, at + i * 60_000L) }

    /** Starts the app on a log: day after day, and the last of them was yesterday. */
    private fun after(days: String, more: List<JsonValue> = emptyList()): App {
        val all = days.split(" ").filter { it.isNotEmpty() }
        val log = all.flatMapIndexed { i, what -> day(what, clock.nowMs() - (all.size - i) * Calendar.DAY_MS) }
        rig.classicHas("log", Json.stringify(JsonArray(log + more)))
        return rig.live()
    }

    /** What comes after some days of training, as one word: "ab". */
    private fun next(days: String): String? = after(days).today.plan()?.series?.joinToString("")

    private fun App.logs(vararg ids: String) = ids.forEach { store.logSets(AppRig.set(it)) }

    // ————— which séries —————

    @Test fun theCatalogIsWhatThisCountsOn() {
        assertEquals("abcdefgh".map(Char::toString), Catalog.gymGroups.keys.toList())
        for (series in Catalog.gymGroups.keys) assertTrue(gym(series).size >= 3, "Série $series")
        val series = Catalog.routine.series.flatMap { s -> s.slots.map { it.ex to s.id } }.distinct()
        assertEquals(series.size, series.map { it.first }.distinct().size, "a hold in two séries of the routine")
    }

    @Test fun withoutALogItBeginsAtTheBeginning() {
        val plan = rig.live().today.plan()!!
        assertEquals(TodayPlan(listOf("a"), "Série A", "chest & triceps", 0, gym("a").size, "${gym("a").size} exercises", "Start", null), plan)
    }

    @Test fun whoTrainsOneSerieADayGetsTheNextInTheOrderOfTheirOwn() {
        assertEquals("c", next("a b c d a b c d a b"))
        assertEquals("a", next("a b c d a b c d"))
        assertEquals("c", next("a c b d a c b d a"), "not the order of the alphabet")
        assertEquals("b", next("a . c . . b d a c"), "days of rest are no days of training")
        assertEquals("a", next("a a"), "the same one every time")
    }

    @Test fun whoTrainsTwoTogetherGetsBoth() {
        assertEquals("ef", next("ab cd ef gh ab cd"))
        assertEquals("cd", next("ab cd . . ab cd ab"))
        assertEquals("ab", next("ab cd . . ab cd"))
        assertEquals("ab", next("ab cd ba dc"), "whichever of the two was begun first")
        val plan = after("ab cd ab cd").today.plan()!!
        assertEquals("Séries A · B", plan.title)
        assertEquals("chest & triceps · legs & core", plan.about)
        assertEquals(gym("a").size + gym("b").size, plan.of)
        // Two for the same are named once.
        assertEquals("chest & triceps", after("ae b ae b").today.plan()!!.about)
    }

    @Test fun ofWhatUsuallyFollowsTheMostFrequentOfTheLastThreeComes() {
        assertEquals("g", next("e g e g e h e"))
        assertEquals("g", next("e h e h e h e g e g e"), "what was usual before that is of no matter")
        assertEquals("g", next("e h e d e h e g e"), "three of them, and not the one before those")
        assertEquals("h", next("e g e h e"), "of two that came as often the later one")
        assertEquals("d", next("e g e h e d e"), "of three as well")
    }

    @Test fun afterADayLikeNoneBeforeTheAlphabetGoesOn() {
        assertEquals("b", next("a"))
        assertEquals("a", next("h"))
        assertEquals("cd", next("ab"), "as many as that day had")
        assertEquals("ab", next("gh"))
        assertEquals("h", next("e f g"))
        assertEquals("bc", next("ha"), "around the end")
        assertEquals("bc", next("da"), "from where that day ended, and not from the last letter it had")
        assertEquals("def", next("abc"))
        assertEquals("abcdefgh", next("abcdefgh"), "with all of them on one day, all of them once more")
        assertEquals("h", next("abcdefg"), "no more than are left")
    }

    @Test fun ofTwoThatGoTogetherTheOneThatWasLeftOutComesNext() {
        assertEquals("b", next("ab cd ef gh a"))
        assertEquals("cd", next("ab cd a ab cd ab"))
        assertEquals("b", next("ab cd ab cd a"))
        assertEquals("ef", next("ab cd ef ab d"), "Série D alone, and after it what usually is with Série E")
        assertEquals("ef", next("ab cd eh ef gh d"), "and of two that were, the last one")
    }

    @Test fun fewerThanAThirdOfASerieAreDoneBesideAnother() {
        val third = (gym("b").size + 2) / 3
        assertEquals("cd", next("a cd a cd ab${third - 1}"))
        assertEquals("e", next("a cd a cd ab$third e a cd ab$third"), "a third is a day of its own kind")
        // A day with nothing but that is no day of training.
        assertEquals("b", next("a b a b a c${(gym("c").size - 1) / 3}"))
    }

    @Test fun whatIsBegunDecides() {
        val usually = "ab cd ab cd"
        for ((first, plan) in listOf("b" to "ab", "d" to "cd", "c" to "cd", "e" to "e")) {
            val app = after(usually)
            app.logs(gym(first).last())
            assertEquals(plan, app.today.plan()!!.series.joinToString(""), "begun with Série $first")
        }
        // What was begun first does, unless something of what was expected is among it.
        val app = after(usually)
        app.logs(gym("d").first())
        clock.advance(60_000)
        app.logs(gym("e").first())
        assertEquals("cd", app.today.plan()!!.series.joinToString(""))
        clock.advance(60_000)
        app.logs(gym("a").first())
        assertEquals("ab", app.today.plan()!!.series.joinToString(""))
        assertEquals("1 of ${gym("a").size + gym("b").size} done", app.today.plan()!!.status, "what was done of the other two is not done of these")
    }

    @Test fun aThirdSerieOfTheDayIsPartOfIt() {
        val app = after("cd gh cd gh")
        app.logs(*gym("c").toTypedArray())
        val third = (gym("b").size + 2) / 3
        app.logs(*gym("b").take(third - 1).toTypedArray())
        assertEquals("cd", app.today.plan()!!.series.joinToString(""))
        app.logs(gym("b")[third - 1])
        assertEquals("bcd", app.today.plan()!!.series.joinToString(""))
        assertEquals("Séries B · C · D", app.today.plan()!!.title)
    }

    @Test fun thePlanOfADayIsTheSameUntilMidnight() {
        val app = after("ab cd ab cd")
        val all = gym("a") + gym("b")
        val seen = ArrayList<TodayPlan>()
        for (id in listOf<String?>(null) + all) {
            if (id != null) app.logs(id, id)
            clock.advance(60_000)
            seen += app.today.plan()!!
        }
        assertEquals(setOf(listOf("a", "b")), seen.map { it.series }.toSet())
        assertEquals((0..all.size).toList(), seen.map { it.done })
        assertEquals("${all.size} exercises", seen.first().status)
        assertEquals("1 of ${all.size} done", seen[1].status)
        assertEquals("${all.size - 1} of ${all.size} done", seen[all.size - 1].status)
        assertEquals("All ${all.size} done", seen.last().status)
        assertEquals(listOf<String?>("Start") + List<String?>(all.size - 1) { "Continue" } + listOf<String?>(null), seen.map { it.action })

        val today = app.store.today()
        while (app.store.today() == today) {
            assertEquals("ab", app.today.plan()!!.series.joinToString(""))
            clock.advance(60 * 60_000L)
        }
        assertEquals("cd", app.today.plan()!!.series.joinToString(""), "after midnight")
        assertEquals(0, app.today.plan()!!.done)
        assertNull(app.today.plan()!!.summary)
    }

    @Test fun whatTheLogHoldsBesideThatIsOfNoMatter() {
        val yesterday = clock.nowMs() - Calendar.DAY_MS
        val odd = listOf(
            Json.parse("null"), Json.parse("7"), Json.parse("\"a\""), Json.parse("[]"), Json.parse("{}"),
            Json.parse("{\"ex\":\"no-such-thing\",\"d\":\"${clock.localDay(yesterday)}\"}"),
            Json.parse("{\"ex\":7,\"d\":\"${clock.localDay(yesterday)}\"}"),
            Json.parse("{\"ex\":\"${gym("e").first()}\",\"d\":7}"),
            Json.parse("{\"ex\":\"${gym("e").first()}\"}"),
            // A clock that was wrong once: a set of the day after tomorrow.
            a(gym("e").first(), clock.nowMs() + 2 * Calendar.DAY_MS),
        ) + Catalog.exercises.filter { it.cat != "gym" }.map { a(it.id, yesterday) }
        val app = after("ab cd ab cd", odd)
        assertEquals("ab", app.today.plan()!!.series.joinToString(""))
        assertNull(app.today.corpo(), "exercises of the routine that were ticked off in the grid are no holds of it")
    }

    // ————— the entry and the view —————

    @Test fun theEntryStandsAboveAllTilesAndAboveItsOwn() {
        val app = after("ab cd ab cd")
        assertEquals(app.today.plan(), app.today.entry()!!.plan)
        assertNull(app.today.entry()!!.corpo)
        app.screens.chooseCategory("gym")
        assertNull(app.today.entry())
        app.screens.chooseCategory(Screens.ALL)
        assertNotNull(app.today.entry())
        app.today.open()
        assertNotNull(app.today.entry())
        app.screens.show(Screens.HISTORY)
        assertNull(app.today.entry())
        // From one série of the gym as well, and it takes nothing of that place along.
        app.screens.show(Screens.EXERCISES)
        app.screens.chooseCategory("gym")
        app.screens.chooseGroup("b")
        app.today.open()
        assertEquals("ex:today:all", app.screens.state.value.view)
    }

    @Test fun itsOwnViewShowsItsExercisesUnderTheNamesOfTheSeries() {
        val app = after("ab cd ab cd")
        assertEquals(listOf(Screens.TODAY, "Today", false), app.grid.todayChip()!!.let { listOf(it.id, it.label, it.on) })
        app.today.open()
        assertEquals("ex:today:all", app.screens.state.value.view)
        assertEquals(gym("a") + gym("b"), app.grid.list().map { it.id })
        assertEquals(
            listOf("Série A") + gym("a") + "Série B" + gym("b"),
            app.grid.cells().map { if (it is GroupHead) it.label else (it as Tile).exercise.id },
        )
        assertTrue(app.grid.todayChip()!!.on)
        assertTrue(app.grid.categories().none { it.on })
        assertEquals(emptyList(), app.grid.groups())

        // A tick and a tap on a tile work there as everywhere.
        val first = gym("a").first()
        assertEquals(true, app.grid.tick(first))
        assertTrue(app.grid.cells().filterIsInstance<Tile>().first().logged)
        assertNull(app.grid.tick(gym("e").first()), "a tile that is not showing")
        app.grid.open(first)
        assertEquals(gym("a") + gym("b"), app.player.state.value!!.list)
        app.player.close()

        // Any chip of the bar leaves it, and a sub-group is remembered as before.
        app.screens.chooseGroup("a")
        assertEquals("ex:today:all", app.screens.state.value.view)
        app.screens.chooseCategory("gym")
        assertEquals("ex:gym:all", app.screens.state.value.view)
        assertFalse(app.grid.todayChip()!!.on)
        app.screens.chooseCategory(Screens.TODAY)
        assertEquals("ex:gym:all", app.screens.state.value.view, "today is no category")
        // The tabs leave it as it was.
        app.today.open()
        app.screens.show(Screens.HISTORY)
        app.today.open()
        assertEquals(Screens.HISTORY, app.screens.state.value.tab, "a tap on what does not show")
        app.screens.show(Screens.EXERCISES)
        assertEquals("ex:today:all", app.screens.state.value.view)
    }

    @Test fun oneSerieNeedsNoNameAboveItsTiles() {
        val app = after("a b a")
        app.today.open()
        assertEquals(gym("b"), app.grid.cells().map { (it as Tile).exercise.id })
    }

    @Test fun theButtonGoesOnWithTheFirstThatIsStillToDo() {
        val app = after("ab cd ab cd")
        val all = gym("a") + gym("b")
        app.today.start()
        assertEquals("ex:today:all", app.screens.state.value.view)
        assertEquals(all, app.player.state.value!!.list)
        assertEquals(0, app.player.state.value!!.index)
        app.player.close()
        app.logs(all[0], all[1], all[3])
        app.today.start()
        assertEquals(2, app.player.state.value!!.index)
        app.player.close()
        app.screens.show(Screens.HISTORY)
        app.today.start()
        assertNull(app.player.state.value, "a tap on what does not show")
        app.screens.show(Screens.EXERCISES)
        app.screens.chooseCategory(Screens.ALL)
        app.logs(*all.toTypedArray())
        assertNull(app.today.plan()!!.action)
        app.today.start()
        assertNull(app.player.state.value, "there is nothing left to do")
        assertEquals("ex:all:all", app.screens.state.value.view)
    }

    // ————— the Corpo routine —————

    private fun daysAgo(n: Int): Long = clock.nowMs() - n * Calendar.DAY_MS

    @Test fun theRoutineIsOfferedToWhoeverTrainsWithIt() {
        val slots = Catalog.routine.seriesById("feet")!!.slots.size
        val third = (slots + 2) / 3
        for ((what, holds, there) in listOf(
            Triple("never", emptyList(), false),
            Triple("yesterday", holds("feet", daysAgo(1)), true),
            Triple("four weeks ago", holds("feet", daysAgo(28)), true),
            Triple("longer ago", holds("feet", daysAgo(29)), false),
            Triple("a third of a série", holds("feet", daysAgo(3), third), true),
            Triple("less than that", holds("feet", daysAgo(3), third - 1), false),
            Triple("less than that on each of two days", holds("feet", daysAgo(3), third - 1) + holds("feet", daysAgo(4), third - 1), false),
            Triple("less than that of each of two séries", holds("feet", daysAgo(3), third - 1) + holds("split", daysAgo(3), 3), false),
        )) {
            val app = after("ab cd ab cd", holds)
            assertEquals(there, app.today.corpo() != null, what)
            assertEquals(there, app.today.entry()!!.corpo != null, what)
            assertEquals("ab", app.today.plan()!!.series.joinToString(""), what)
        }
    }

    @Test fun itsNextSerieIsTheFirstThatIsStillToDo() {
        rig.classicHas("routineDone", "{\"feet\":${daysAgo(1)}}")
        val app = after("ab cd", holds("feet", daysAgo(1)))
        val card = app.today.corpo()!!
        assertEquals("psoas", card.series.id)
        assertEquals("Not started", card.status)
        assertEquals("Start", card.action)
        app.screens.show(Screens.ROUTINE)
        assertEquals((app.routine.page.value as OverviewPage).cards[1], card, "the card of the Routine screen")
        app.screens.show(Screens.EXERCISES)

        // A tap on what does not show.
        app.screens.show(Screens.HISTORY)
        app.today.startCorpo()
        assertEquals(Screens.HISTORY, app.screens.state.value.tab)
        assertNull(app.routine.state.value)
        app.screens.show(Screens.EXERCISES)

        app.today.startCorpo()
        assertEquals(Screens.ROUTINE, app.screens.state.value.tab)
        assertEquals("psoas", app.routine.state.value!!.series.id)
        assertEquals(0, app.routine.state.value!!.slotIndex)
        assertIs<SeriesPage>(app.routine.page.value)
    }

    @Test fun oneThatWasBegunAndLeftComesFirstAndGoesOn() {
        rig.theirRoutine(5, "{\"psoas\":${daysAgo(1)}}")
        // It is there also on a day on which another was trained.
        val app = after("ab cd", holds("psoas", daysAgo(1)) + holds("split", clock.nowMs() - 3_600_000))
        val card = app.today.corpo()!!
        assertEquals("feet", card.series.id)
        assertEquals("Resume", card.action)
        assertEquals("5 of ${card.series.slots.size} holds", card.status)
        app.today.startCorpo()
        assertEquals(5, app.routine.state.value!!.slotIndex)
        assertEquals("feet", app.routine.state.value!!.series.id)
    }

    @Test fun aFinishedOneThatWasBegunOnceMoreIsNotTheNext() {
        rig.theirRoutine(5, "{\"feet\":${daysAgo(1)}}")
        val app = after("ab cd", holds("feet", daysAgo(1)))
        assertEquals("psoas", app.today.corpo()!!.series.id)
        app.today.startCorpo()
        assertEquals("psoas" to 0, app.routine.state.value!!.let { it.series.id to it.slotIndex })
    }

    @Test fun aFewHoldsOfTodayAreNoSerieOfToday() {
        rig.classicHas("routineDone", "{\"feet\":${daysAgo(1)}}")
        val third = (Catalog.routine.seriesById("psoas")!!.slots.size + 2) / 3
        val app = after("ab cd", holds("feet", daysAgo(1)) + holds("psoas", clock.nowMs() - 3_600_000, third - 1))
        assertEquals("psoas", app.today.corpo()!!.series.id)
    }

    @Test fun onceOneWasTrainedTodayThereIsNoOther() {
        rig.classicHas("routineDone", "{\"feet\":${clock.nowMs()}}")
        val app = after("ab cd", holds("feet", clock.nowMs() - 3_600_000))
        assertNull(app.today.corpo())
        app.today.startCorpo()
        assertNull(app.routine.state.value)
        assertEquals(Screens.EXERCISES, app.screens.state.value.tab)
        // Until midnight.
        val today = app.store.today()
        while (app.store.today() == today) clock.advance(60 * 60_000L)
        assertEquals("psoas", app.today.corpo()!!.series.id)

        // For someone who has nothing else to train there is no entry at all then.
        val other = AppRig()
        other.classicHas("log", Json.stringify(JsonArray(holds("feet", other.clock.nowMs() - 3_600_000))))
        assertNull(other.live().today.entry())
    }

    @Test fun withAllOfThemDoneTheCycleBeginsAnew() {
        val all = Catalog.routine.series.joinToString(",") { "\"${it.id}\":${daysAgo(2)}" }
        // The first of them was begun once more in the old cycle, and left. The new one has nothing to do with that.
        rig.theirRoutine(5, "{$all}")
        val app = after("ab cd", holds("pancake", daysAgo(2)))
        val card = app.today.corpo()!!
        assertEquals("feet", card.series.id)
        assertEquals(listOf(false, 0.0, "Not started", false, "Start"), listOf(card.finished, card.bar, card.status, card.resumes, card.action))
        app.today.startCorpo()
        assertEquals("feet" to 0, app.routine.state.value!!.let { it.series.id to it.slotIndex })
        assertFalse(app.routine.cycleComplete())
    }

    @Test fun whoTrainsWithTheRoutineAloneIsNotOfferedTheProgramme() {
        val app = after("", holds("feet", daysAgo(1)))
        assertNull(app.today.plan())
        assertNull(app.grid.todayChip())
        assertNotNull(app.today.entry()!!.corpo)
        app.today.open()
        app.today.start()
        assertEquals("ex:all:all", app.screens.state.value.view)
        assertNull(app.player.state.value)

        // The first set of the programme begins it, and its Undo ends it.
        val first = gym("c").first()
        app.logs(first)
        assertEquals("c", app.today.plan()!!.series.joinToString(""))
        app.today.open()
        assertEquals(gym("c"), app.grid.list().map { it.id })
        app.store.deleteEntries(AppRig.of(first))
        assertNull(app.today.plan())
        assertEquals(Catalog.exercises.size, app.grid.list().size, "a view without a plan shows everything")
        assertEquals(Catalog.exercises.size, app.grid.cells().size)
        assertFalse(app.grid.cells().any { it is GroupHead })
    }

    // ————— what was done —————

    @Test fun whatWasDoneIsSaidAsTheHistoryScreenSaysIt() {
        val app = after("ab cd ab cd")
        val all = gym("a")
        assertNull(app.today.summary(all))
        for (id in all) {
            app.rules.quickLog(Catalog.byId(id)!!)
            clock.advance(8 * 60_000L)
        }
        app.logs(gym("e").first())
        val summary = app.today.summary(all)!!
        assertEquals(app.today.plan()!!.summary, summary)
        app.screens.show(Screens.HISTORY)
        app.store.deleteEntries(AppRig.of(gym("e").first()))
        app.history.redraw()
        val day = ((app.history.page.value as LogPage).list as RecentDays).days.first()
        assertEquals("Today", day.label)
        assertEquals(day.meta, summary.line)
        assertEquals(Format.left((all.size - 1) * 8 * 60.0), summary.time)
        assertEquals(emptyList(), summary.up)
        // The plan has two séries, and says what was done of both.
        app.logs(gym("b").first())
        assertEquals(app.today.summary(all + gym("b")), app.today.plan()!!.summary)
        assertTrue(app.today.plan()!!.summary != app.today.summary(all))
    }

    @Test fun theTimeIsThatOfOneSession() {
        val app = rig.live()
        val (one, two, three) = gym("a")
        app.logs(one, two)
        assertNull(app.today.summary(gym("a"))!!.time, "ticked off together")
        clock.advance(59_000)
        app.logs(two)
        assertNull(app.today.summary(gym("a"))!!.time, "less than a minute")
        clock.advance(1_000)
        app.logs(two)
        assertEquals("1 min", app.today.summary(gym("a"))!!.time)
        clock.advance(2 * 3_600_000L - 60_000L)
        app.logs(two)
        assertEquals("2h 00", app.today.summary(gym("a"))!!.time, "a long pause is a pause still")
        clock.advance(2 * 3_600_000L)
        app.logs(three)
        assertNull(app.today.summary(gym("a"))!!.time, "two sessions")
        assertEquals("2h 00", app.today.summary(listOf(one, two))!!.time, "of those that are asked for")
    }

    @Test fun theTimeIsReadOffWhateverTheLogHoldsAndInWhateverOrder() {
        val at = clock.nowMs() - 3_600_000
        fun time(vararg sets: JsonObject): String? {
            rig.classicHas("log", Json.stringify(JsonArray(sets.toList())))
            return rig.live().today.summary(gym("a"))!!.time
        }
        val (first, last) = a("pec-deck", at) to a("pec-deck", at + 40 * 60_000L)
        val between = a("pec-deck", at + 7 * 60_000L)
        assertEquals("40 min", time(first, between, last))
        assertEquals("40 min", time(last, between, first), "a file that was taken in has its own order")
        val soon = JsonObject.build { put("t", "soon"); put("d", clock.localDay(at)); put("ex", "pec-deck"); put("mode", "reps"); put("v", 30) }
        assertEquals("40 min", time(first, soon, last), "a set whose time is none has none")
        assertNull(time(soon))
    }

    @Test fun theWeightsThatWentUpAreThoseOfToday() {
        val app = after("ab cd ab cd")
        val weighed = (gym("a") + gym("b")).map { Catalog.byId(it)!! }.filter { it.weight != null }
        val (up, down, back) = weighed
        clock.now -= Calendar.DAY_MS
        app.rules.setWeight(weighed[3], JsonNumber(weighed[3].weight!! + 5))
        clock.now += Calendar.DAY_MS
        app.rules.setWeight(up, JsonNumber(up.weight!! + 2.5))
        clock.advance(1_000)
        app.rules.setWeight(up, JsonNumber(up.weight!! + 5))
        app.rules.setWeight(down, JsonNumber(down.weight!! - 1))
        app.rules.setWeight(back, JsonNumber(back.weight!! + 1))
        clock.advance(1_000)
        app.rules.setWeight(back, JsonNumber(back.weight!!))
        val other = Catalog.byId(gym("e").first { Catalog.byId(it)!!.weight != null })!!
        app.rules.setWeight(other, JsonNumber(other.weight!! + 5))
        app.logs(up.id)
        val was = Js.str(up.weight!!)
        val now = Js.str(up.weight!! + 5)
        assertEquals(listOf(WeightUp(up.id, up.name, "$was → $now kg")), app.today.plan()!!.summary!!.up)
        // Taken back in History, it did not go up.
        app.store.deleteWeightChanges(AppRig.of(up.id))
        assertEquals(emptyList(), app.today.plan()!!.summary!!.up)
    }

    @Test fun thePageAfterTheLastExerciseOfAListSaysWhatWasDoneOfIt() {
        val app = after("a b a")
        val list = gym("b").take(2)
        app.logs(gym("b").last())
        app.player.open(list, 0)
        repeat(list.size) {
            if (app.player.state.value!!.timer == null) app.player.done() else { clock.advance(20 * 60_000L); app.tick() }
            clock.advance(120_000)
        }
        val page = assertIs<ClosingPage>(app.player.state.value!!.page)
        assertEquals("2/2 exercises logged today. 💪", page.line)
        assertEquals(app.today.summary(list), page.summary)
        assertNotNull(page.summary)
        assertSame(page, app.player.state.value!!.page)
    }
}
