package exercises.core

import java.io.File
import java.util.zip.GZIPInputStream
import kotlin.math.sqrt
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * Replays every case that tools/diff-gen.mjs wrote for this build: the data
 * functions, the whole app, its four screens and the image viewer, sync
 * through a gist, the whole Corpo routine, the cases that start from a backup
 * file the generator made, and those that start from a real backup file where
 * one was given.
 */
class DiffCasesFileTest {
    /**
     * What a file of cases held. `kinds` counts steps, and under a name that
     * begins with "a case with" it counts cases in which that came about at
     * least once ([DiffReplay.reached]).
     */
    private class Tally(
        val cases: Int, val steps: Int, val kinds: Map<String, Int>, val pages: Int, val closingPages: Int,
        val views: Int = 0, val zoomedViews: Int = 0, val routinePages: Int = 0, val historyPages: Int = 0,
    )

    private fun replay(name: String): Tally {
        val file = File(DiffFiles.dir, name)
        var cases = 0
        var steps = 0
        var pages = 0
        var closingPages = 0
        var views = 0
        var zoomedViews = 0
        var routinePages = 0
        var historyPages = 0
        val kinds = HashMap<String, Int>()
        val wrong = ArrayList<String>()
        GZIPInputStream(file.inputStream()).bufferedReader(Charsets.UTF_8).useLines { lines ->
            for (line in lines) {
                if (line.isEmpty()) continue
                val replay = DiffReplay(line)
                val problem = replay.run()
                cases++
                steps += replay.steps
                pages += replay.pages
                closingPages += replay.closingPages
                views += replay.views
                zoomedViews += replay.zoomedViews
                routinePages += replay.routinePages
                historyPages += replay.historyPages
                for ((kind, n) in replay.kinds) kinds[kind] = (kinds[kind] ?: 0) + n
                for (what in replay.reached) kinds["a case with $what"] = (kinds["a case with $what"] ?: 0) + 1
                if (problem != null) wrong.add(problem)
            }
        }
        if (wrong.isNotEmpty()) fail("${wrong.size} of $cases cases in $name disagree with the classic app. The first:\n" + wrong.take(8).joinToString("\n\n"))
        println("$name: $cases cases, $steps steps agree with the classic app, the player's page among them at $pages steps, the Routine screen at $routinePages, the History screen at $historyPages" + (if (views > 0) ", the viewer open at $views" else ""))
        if (System.getProperty("exercises.diff.tally") != null) {
            println("  per case: " + kinds.entries.sortedBy { it.key }.joinToString { "\"${it.key}\" to ${"%.3f".format(it.value.toDouble() / cases)}" })
            println("  per case: pages ${pages.toDouble() / cases}, closing pages ${closingPages.toDouble() / cases}, views ${views.toDouble() / cases}, zoomed views ${zoomedViews.toDouble() / cases}, routine pages ${routinePages.toDouble() / cases}, history pages ${historyPages.toDouble() / cases}")
        }
        return Tally(cases, steps, kinds, pages, closingPages, views, zoomedViews, routinePages, historyPages)
    }

    /** What the Routine screen shows only of values that the app does not write itself: a file that was edited by hand holds them, or another device sends them. */
    private val onlyAnEditedFile = setOf(
        "a case with a ring that begins late", "a case with holds that do not add up", "a case with a bar whose width the page did not take",
        "a case with a bar that is more than full", "a case with a clock the page did not take", "a case with a clock that is no time",
        "a case with a série done at no time at all",
    )

    /** The same of the History screen, and what a day of 23 or of 25 hours does to its heat map. */
    private val rareInHistory = setOf(
        "a case with a day that is no day", "a case with an open day that is no day", "a case with a change on a day that is no day",
        "a case with a day with no chip", "a case with an exercise that is not in the catalog", "a case with reps that do not add up",
        "a case with a weight total that is no number", "a case with a weight that went nowhere", "a case with a bar whose height the page did not take",
        "a case with no week at all", "a case with something on a day to come", "a case with a day that the heat map has twice or passes over",
        "a case with a sheet with an exercise that is not in the catalog", "a case with a sheet with a pair of months with no weight after one with",
    )

    private val rareInSettings = setOf(
        "a case with Settings with a mark in the number of sets", "a case with a theme that is none of the three", "a case with no list of devices",
    )

    /**
     * Cases that agree say nothing if they have stopped doing what they are
     * for. The stand-in page once left the grid out until the first change of
     * tab, without a word, and every case went on agreeing about half of what
     * it should have done. So a file has to hold its share of each kind of
     * step. The numbers are what the generator makes for one case today.
     * A thousand cases must come to three quarters of that. Forty are a
     * matter of luck, and must come to a third.
     *
     * A kind that is rare is held to less, because luck decides more of it:
     * of what a case does once in seven, forty cases can hold one or two,
     * whatever the generator does, and a run with another seed must not fail
     * over that. Such a kind must come to five standard deviations under its
     * usual count, and where that is no count at all, nothing is asked of
     * it. So the kinds that are rare one by one are counted together as
     * well (`together`), and a small file still says whether they happen.
     */
    private fun assertItsShare(
        name: String, tally: Tally, perCase: Map<String, Double>, together: Pair<String, (String) -> Boolean>, look: String,
        alsoTogether: Pair<String, (String) -> Boolean>? = null,
    ) {
        val counts = tally.kinds + listOfNotNull(together, alsoTogether).map { (kind, among) -> kind to tally.kinds.filterKeys(among).values.sum() }
        val share = if (tally.cases >= 500) 0.75 else 1.0 / 3
        val short = perCase.mapNotNull { (kind, each) ->
            val usual = each * tally.cases
            val held = counts[kind] ?: 0
            if (held < minOf(usual * share, usual - 5 * sqrt(usual))) "$kind $held (${usual.toInt()} is usual)" else null
        }
        assertTrue(short.isEmpty(), "$name holds too few steps of these kinds in ${tally.cases} cases: ${short.joinToString()}. $look")
    }

    private fun assertTheScreenWasUsed(name: String, tally: Tally) {
        assertItsShare(
            name, tally,
            mapOf(
                "g cat" to 3.3, "g group" to 2.6, "g tick" to 2.7, "g card" to 2.0, "g look" to 3.4, "scroll" to 5.0, "theme" to 1.1,
                "tab" to 4.3, "setPref" to 1.2,
                "g cat absent" to 0.43, "g group absent" to 0.46, "g card absent" to 0.28, "g tick absent" to 0.24, "tab absent" to 0.1,
                "a tap on what is not there" to 1.5,
                // What the replay asked of the browser's trail, which it keeps in step at every step (trailAgrees).
                "an entry for what came on" to 3.3, "a walk back over what went" to 3.0,
            ),
            together = "a tap on what is not there" to { kind -> kind.endsWith(" absent") && (kind.startsWith("g ") || kind.startsWith("tab")) },
            look = "The cases may have stopped reaching the grid: look at what a case does (node tools/diff-gen.mjs --explain G00000).",
        )
    }

    /**
     * The same for the cases on the player: they have to open it, tap every
     * button it has, and end lists. And its page has to have been compared
     * at most of their steps, the page after the last exercise among them:
     * a case that has no page to show says nothing about the page.
     */
    private fun assertThePlayerWasUsed(name: String, tally: Tally) {
        assertItsShare(
            name, tally,
            mapOf(
                "g card" to 2.7, "open" to 1.7, "p done" to 8.3, "p edit" to 6.8, "p mode" to 3.6, "p prev" to 2.5, "p close" to 2.8,
                "p pausetime" to 1.9, "p plus" to 0.67, "p minus" to 0.56, "p wplus" to 0.42, "p wminus" to 0.37, "p splus" to 0.82,
                "p sminus" to 0.80, "p tplus" to 0.55, "p tminus" to 0.52, "p wtype" to 0.63, "type" to 0.60, "p backdrop" to 0.71,
                "setPref" to 3.5, "quota" to 0.96,
                // How the keypad was answered, of which the replay keeps count: by its own keys, by OK with nothing typed, by
                // Cancel, with a text that no key of it makes, and by OK after everything was erased.
                "typed key by key" to 0.40, "typed OK at once" to 0.057, "typed waved away" to 0.059,
                "typed as a text that no key makes" to 0.060, "typed all erased" to 0.027,
                // What the replay asked of the browser's trail, which it keeps in step at every step (trailAgrees).
                "an entry for what came on" to 4.8, "a walk back over what went" to 3.9,
                "p pausetime absent" to 0.24, "p plus absent" to 0.20, "p minus absent" to 0.22, "p wplus absent" to 0.22,
                "p wminus absent" to 0.22, "p wtype absent" to 0.24, "p splus absent" to 0.14, "p sminus absent" to 0.15,
                "p tplus absent" to 0.27, "p tminus absent" to 0.22,
                "a tap on a button that is not there" to 2.2,
            ),
            together = "a tap on a button that is not there" to { kind -> kind.startsWith("p ") && kind.endsWith(" absent") },
            look = "The cases may have stopped reaching the player: look at what a case does (node tools/diff-gen.mjs --explain P00000).",
        )
        // The keypad's own keys are what these cases are there to hold: of the weights that a file types, two in three
        // are typed by them. A file of sixty cases types some thirty-six weights, and nothing above asks it for a kind
        // of step that is so rare. So what it types is asked how much of it went through the keys.
        val typed = tally.kinds["type"] ?: 0
        val keyed = tally.kinds["typed key by key"] ?: 0
        assertTrue(
            keyed >= keyedAtLeast(typed),
            "$name: a weight was typed at $typed steps, and by the keypad's own keys at only $keyed. ${keyedAtLeast(typed)} is the least.",
        )
        // A case usually has the player open at 45 of its steps, and on the page after the last exercise at nearly two.
        val share = if (tally.cases >= 500) 0.75 else 1.0 / 3
        assertTrue(
            tally.pages >= 45 * share * tally.cases && tally.closingPages >= 1.8 * share * tally.cases,
            "$name: the player's page was compared at ${tally.pages} steps of ${tally.cases} cases, the page after the last exercise at ${tally.closingPages}. " +
                "${45 * tally.cases} and ${(1.8 * tally.cases).toInt()} are usual.",
        )
    }

    /**
     * The same for the cases on the image viewer. A step count says how
     * often a finger did something. Whether the rare situations came about
     * is counted in cases, because one case that reaches such a situation
     * stays in it for many steps: a count of steps would say more about that
     * one case than about the file.
     */
    private fun assertTheViewerWasUsed(name: String, tally: Tally) {
        // The generator's own numbers for one case: the test prints them with -Pexercises.diff.tally.
        assertItsShare(
            name, tally,
            mapOf(
                "p zoom" to 3.6, "v down" to 16.5, "v move" to 17.2, "v up" to 15.4, "v wheel" to 6.2, "v cancel" to 0.47, "v close" to 0.53,
                "key" to 0.95, "resize" to 0.48, "advance" to 3.0,
                // What the replay asked of the browser's trail, which it keeps in step at every step (trailAgrees).
                "an entry for what came on" to 5.3, "a walk back over what went" to 3.5,
                "v down absent" to 0.62, "v wheel absent" to 0.094,
                "a step that came after the viewer had closed by itself" to 0.75,
                "a case with zoomed" to 0.99, "a case with an edge at the window's edge" to 0.93, "a case with at the most" to 0.53,
                "a case with a double tap" to 0.90, "a case with a pinch" to 0.95, "a case with a pinch at the most" to 0.41,
                "a case with a drag" to 0.76,
                "a case with closed by the wait" to 0.72, "a case with a wait that ended on a zoomed figure" to 0.76,
                "a case with closed under a finger" to 0.36, "a case with Escape under a finger" to 0.28,
                "a case with three fingers" to 0.28, "a case with broke off" to 0.20, "a case with no number" to 0.090,
                "a case with another window" to 0.45,
            ),
            together = "a step that came after the viewer had closed by itself" to { kind -> kind.startsWith("v ") && kind.endsWith(" absent") },
            look = "The cases may have stopped reaching the viewer: look at what a case does (node tools/diff-gen.mjs --explain V00000).",
        )
        // A case usually has the viewer open at 59 of its steps, and the figure larger than it fits at 31 of them.
        val share = if (tally.cases >= 500) 0.75 else 1.0 / 3
        assertTrue(
            tally.views >= 59 * share * tally.cases && tally.zoomedViews >= 31 * share * tally.cases,
            "$name: the viewer was compared at ${tally.views} steps of ${tally.cases} cases, with the figure larger than it fits at ${tally.zoomedViews}. " +
                "${59 * tally.cases} and ${31 * tally.cases} are usual.",
        )
    }

    /**
     * The same for the cases on the Routine screen. They have to tap every
     * button the routine has, on its cards, on the page after a série and
     * in the bar, let time pass with the page awake and with the phone
     * asleep, start the page again, and come to each of the three pages.
     * What they are bent towards is counted in cases, as for the viewer: a
     * série that ends and a cycle that ends, and what only a file that was
     * edited by hand stores, which is rare kind by kind and so is counted
     * together as well.
     */
    private fun assertTheRoutineWasUsed(name: String, tally: Tally) {
        // The generator's own numbers for one case: the test prints them with -Pexercises.diff.tally.
        assertItsShare(
            name, tally,
            mapOf(
                "r start" to 3.2, "r resume" to 4.3, "r playpause" to 8.7, "r skip" to 6.8, "r back" to 3.1, "r exit" to 3.1, "r overview" to 0.75,
                "tab" to 3.0, "tab absent" to 1.7, "advance" to 12.0, "sleep" to 3.0, "vis" to 1.5, "pagehide" to 0.84, "load" to 2.1,
                "the overview compared" to 8.5, "a série's page compared" to 42.0, "the page after a série compared" to 0.80,
                "the bar compared with the tabs in it" to 12.4, "the bar compared with the routine's buttons in it" to 43.8,
                "a case with a side" to 0.99, "a case with a paused série" to 0.99, "a case with a rest" to 0.97,
                "a case with a série to carry on" to 0.97, "a case with a série that is done" to 0.87, "a case with a série done weeks ago" to 0.69,
                "a case with fewer than six to come" to 0.62, "a case with the last hold" to 0.53,
                "a case with a série done with one to follow" to 0.40, "a case with the last série done" to 0.14, "a case with every série done" to 0.25,
                "a case with the overview over a série that is live" to 0.26, "a case with a série that runs under another screen" to 0.075,
                "a case with another screen drawn over the routine's" to 0.14,
                "a case with a ring that begins late" to 0.15, "a case with holds that do not add up" to 0.12,
                "a case with a bar whose width the page did not take" to 0.11, "a case with a bar that is more than full" to 0.031,
                "a case with a clock the page did not take" to 0.054, "a case with a clock that is no time" to 0.034,
                "a case with a série done at no time at all" to 0.045,
                // A case counts here once for each of these that it comes to.
                "what only an edited file stores" to 0.55,
                // A série that ended while a finger was on its way to the bar: the tap found no button.
                "a tap on a button of the routine that had gone" to 0.054,
            ),
            together = "what only an edited file stores" to { kind -> kind in onlyAnEditedFile },
            look = "The cases may have stopped reaching the Routine screen: look at what a case does (node tools/diff-gen.mjs --explain R00000).",
            alsoTogether = "a tap on a button of the routine that had gone" to { kind -> kind.startsWith("r ") && kind.endsWith(" absent") },
        )
        // A case usually has the Routine screen on, and compared, at 51 of its steps.
        val share = if (tally.cases >= 500) 0.75 else 1.0 / 3
        assertTrue(
            tally.routinePages >= 51 * share * tally.cases,
            "$name: the Routine screen was compared at ${tally.routinePages} steps of ${tally.cases} cases. ${51 * tally.cases} is usual.",
        )
    }

    /**
     * The same for the cases on the History screen. They have to open days
     * and close them, go to the weight changes and to Settings and back,
     * delete and take it back, there and under another tab, and come to
     * each thing that the page writes in one way or another: a chip for
     * several séries, a range, a bar, every colour of the heat map, every
     * way to say how long ago something was.
     *
     * @param ownLog false for the cases that begin with the log of a real
     *     backup file: what that log holds is no matter of the generator's
     */
    private fun assertTheHistoryWasUsed(name: String, tally: Tally, ownLog: Boolean = true) {
        // The generator's own numbers for one case: the test prints them with -Pexercises.diff.tally.
        val taps = mapOf(
            "h day" to 5.3, "h row" to 2.2, "h weights" to 2.95, "h gear" to 1.48, "h back" to 1.08, "h beside" to 0.79, "undo" to 2.8, "del" to 0.90,
            "tab" to 10.9, "sleep" to 2.9, "logSets" to 2.6, "scroll" to 2.6, "load" to 1.7, "theme" to 0.70, "open" to 0.75, "p close" to 1.22,
            // A row is pulled, and its button is tapped where it has come out.
            "h swipe" to 10.6, "h lost" to 3.6, "h del" to 2.95, "a row that lies aside compared" to 8.7,
            // The sheet: its two buttons, its cross, beside its card, the card itself, and Escape.
            "h sopen" to 0.52, "h sdel" to 0.30, "h sclose" to 0.57, "h sbeside" to 0.28, "h scard" to 0.084, "key" to 0.17, "a sheet compared" to 2.45,
            "h gear absent" to 0.76, "h back absent" to 0.29, "h day absent" to 0.28, "h row absent" to 0.19, "h del absent" to 0.185,
            "h swipe absent" to 0.097, "h weights absent" to 0.077,
            "a tap on what is not there" to 1.9,
            "an entry for what came on" to 2.7, "a walk back over what went" to 2.5,
            "a case with an Undo that brought something back on the History screen" to 0.92, "a case with an Undo that brought the open day back" to 0.081,
            "a case with an Undo under another tab" to 0.058, "a case with a day opened while another was open" to 0.56,
            "a case with the player closed over the History screen" to 0.68, "a case with the grid drawn over the History screen" to 0.455,
            "a case with Settings" to 0.70, "a case with an open day" to 0.96, "a case with weight changes" to 0.83,
            "a case with a row pulled and left aside" to 0.98, "a case with a row pulled and gone back" to 0.94,
            "a case with a row that lay aside pulled and left aside" to 0.115, "a case with a row that lay aside pulled and gone back" to 0.165,
            "a case with a pull that never got the row" to 0.70, "a case with a pull that never got the row that lay aside" to 0.077,
            "a case with a pull that put another row back" to 0.25, "a case with the screen drawn again under a pull" to 0.22,
            "a case with a tap that the classic app swallowed" to 0.945,
        )
        val logs = mapOf(
            "a case with nothing logged at all" to 0.12, "a case with the screen emptied by a delete" to 0.079,
            "a case with a weight changed and no set logged" to 0.135, "a case with no weight change" to 0.16,
            "a case with Today" to 0.935, "a case with Yesterday" to 0.495, "a case with thirty days" to 0.115, "a case with the first day beyond the list" to 0.105,
            "a case with several séries on a day" to 0.57, "a case with two chips and more on a closed day" to 0.875,
            "a case with a day with a volume" to 0.90, "a case with a day with neither reps nor a volume" to 0.835,
            "a case with an open day with a name above each group" to 0.77, "a case with an open day of one group with several exercises" to 0.495,
            "a case with a range of reps" to 0.375, "a case with a range of times" to 0.39, "a case with reps and times of one exercise" to 0.205,
            "a case with three bars and more of one exercise" to 0.205, "a case with a bar that is lower than another" to 0.20, "a case with a bar at the least height" to 0.885,
            "a case with no streak" to 0.83, "a case with a streak up to yesterday" to 0.44, "a case with a streak of three days and more" to 0.195,
            "a case with a weight total below zero" to 0.385, "a case with more than five weeks" to 0.68, "a case with more than a year of weeks" to 0.10,
            "a case with the second colour for sets" to 0.705, "a case with the strongest colour for sets" to 0.33,
            "a case with the second colour for weight changes" to 0.495, "a case with the strongest colour for weight changes" to 0.25,
            "a case with a change that was edited" to 0.705, "a case with a change that is read off the sets" to 0.50, "a case with a weight that went down" to 0.655,
            "a case with weight changes of several months" to 0.48, "a case with two changes with one address" to 0.31,
            "a case with a change: Today" to 0.235, "a case with a change: yesterday" to 0.138, "a case with a change: d ago" to 0.39,
            "a case with a change: w ago" to 0.585, "a case with a change: mo ago" to 0.43,
            "a case with a sheet with reps" to 0.52, "a case with a sheet with times" to 0.485, "a case with a sheet with several times" to 0.185,
            "a case with a sheet with a volume" to 0.405, "a case with a sheet with a weight and no volume" to 0.063, "a case with a sheet with neither" to 0.555,
            "a case with a sheet with a name in Portuguese" to 0.47, "a case with a sheet with no bars" to 0.55, "a case with a sheet with a climb" to 0.069,
            "a case with a sheet with bars of one height" to 0.048, "a case with a sheet with sets that weighed differently" to 0.041,
            // A case counts here once for each of these that it comes to.
            "what is rare" to 0.35,
        )
        assertItsShare(
            name, tally, if (ownLog) taps + logs else taps,
            together = "what is rare" to { kind -> kind in rareInHistory },
            look = "The cases may have stopped reaching the History screen: look at what a case does (node tools/diff-gen.mjs --explain L00000).",
            alsoTogether = "a tap on what is not there" to { kind -> kind.startsWith("h ") && kind.endsWith(" absent") },
        )
        // A case usually has the History screen on, and compared, at 59 of its steps.
        val share = if (tally.cases >= 500) 0.75 else 1.0 / 3
        assertTrue(
            tally.historyPages >= 59 * share * tally.cases,
            "$name: the History screen was compared at ${tally.historyPages} steps of ${tally.cases} cases. ${59 * tally.cases} is usual.",
        )
    }

    /**
     * The same for Settings, with the numbers of a case that starts in them:
     * the taps on their buttons, what came of those, and what Settings said.
     * The cases that start from a real backup file ([ownData] is false) make
     * the same taps on what that file holds, and a backup holds no sync. So
     * of them only the taps are counted.
     */
    private fun assertSettingsWereUsed(name: String, tally: Tally, ownData: Boolean = true) {
        // The generator's own numbers for one case: the test prints them with -Pexercises.diff.tally.
        val taps = mapOf(
            "h export" to 3.38, "h import" to 5.4, "h reset-weights" to 3.37, "h reset" to 1.52, "h theme-set" to 5.35,
            "h gear" to 3.69, "h back" to 1.59, "tab" to 5.73, "sleep" to 2.44, "load" to 1.77, "scroll" to 0.97, "quickLog" to 0.92,
            "a tap on what is not there" to 1.1,
            "a case with a backup that brought sets" to 0.857, "a case with a backup that brought no set" to 0.78, "a case with a damaged backup" to 0.42,
            "a case with a file that is no JSON" to 0.244, "a case with a file that is no backup" to 0.213,
            "a case with a list of files that was closed" to 0.402, "a case with a question answered no" to 0.835, "a case with all data reset" to 0.618,
        )
        val data = mapOf(
            "a case with weight changes that were cleared" to 0.399, "a case with no weight change to clear" to 0.503,
            "h sync-code" to 2.0, "h sync-code-copy" to 0.744,
            "a case with a setup code that was copied" to 0.536, "a case with a setup code that could not be copied" to 0.306, "a case with the setup code" to 0.566,
            "a case with Settings of a device that syncs" to 0.676, "a case with Settings of a device that does not sync" to 0.742,
            "a case with Settings with a single set logged" to 0.333, "a case with Settings with no set logged" to 0.701,
            "a case with a device that syncs with no other" to 0.212, "a case with three devices and more" to 0.286, "a case with two devices of one name" to 0.254,
            "a case with a list of devices without this one" to 0.138,
            "a case with synced or seen: just now" to 0.38, "a case with synced or seen: min ago" to 0.457, "a case with synced or seen: h ago" to 0.494,
            "a case with synced or seen on a day in figures" to 0.467, "a case with synced or seen: never" to 0.164,
            // A case counts here once for each of these that it comes to.
            "what is rare" to 0.115,
        )
        // Whose the files were that were taken in, and which of the rules of an import they have met.
        val imports = mapOf(
            "a file that was made a while ago" to 0.195, "a file that shares no set with what is here" to 0.504, "a file that leaves a part out" to 0.331,
            "a set that both have" to 0.753, "a set that is here and was deleted there" to 0.584, "a set that was deleted here" to 0.331,
            "a set that the file itself has deleted" to 0.349, "a deletion that comes along" to 0.724,
            "a newer weight change for a weight change" to 0.296, "an older weight change for a weight change" to 0.29, "an equally old weight change for a weight change" to 0.4,
            "a newer deletion for a weight change" to 0.189, "an older deletion for a weight change" to 0.198, "an equally old deletion for a weight change" to 0.19,
            "a newer weight change for a deletion" to 0.185, "an older weight change for a deletion" to 0.241, "an equally old weight change for a deletion" to 0.201,
            "a newer deletion for a deletion" to 0.24,
            "newer preferences" to 0.461, "older preferences" to 0.55, "equally old preferences" to 0.526,
            "a theme for a gap" to 0.15, "a theme that is here already" to 0.644, "a place in the routine for a gap" to 0.541, "a place in the routine that is here already" to 0.446,
        ).mapKeys { (what, _) -> "a case with an import with $what" }
        assertItsShare(
            name, tally, if (ownData) taps + data + imports else taps,
            together = "what is rare" to { kind -> kind in rareInSettings },
            look = "The cases may have stopped reaching Settings: look at what a case does (node tools/diff-gen.mjs --explain D00000).",
            alsoTogether = "a tap on what is not there" to { kind -> kind.startsWith("h ") && kind.endsWith(" absent") },
        )
        // A case usually has the History screen on, and compared, at 38 of its steps. Most of them are Settings.
        val share = if (tally.cases >= 500) 0.75 else 1.0 / 3
        assertTrue(
            tally.historyPages >= 38 * share * tally.cases,
            "$name: the History screen was compared at ${tally.historyPages} steps of ${tally.cases} cases. ${38 * tally.cases} is usual.",
        )
    }

    private val rareInSync = setOf(
        "a case with an answer out of turn", "a case with a change on a device that does not sync by itself", "a case with nothing typed",
        "a case with a single set that came in",
    )

    /**
     * The same for sync, with the numbers of a case on a device that syncs
     * or is about to: every request has to have been compared, and they have
     * to come to each thing that can happen on the way to GitHub and back.
     */
    private fun assertSyncWasUsed(name: String, tally: Tally) {
        assertItsShare(
            name, tally,
            // The generator's own numbers for one case: the test prints them with -Pexercises.diff.tally.
            mapOf(
                "a request compared" to 11.2, "answer" to 10.5,
                "h sync-connect" to 1.60, "h sync-now" to 2.15, "h sync-off" to 0.547, "h reset-weights" to 1.04,
                "h sync-connect at work" to 0.408, "h sync-now at work" to 0.439, "h reset-weights at work" to 0.204,
                "h sync-connect absent" to 0.236, "h sync-now absent" to 0.10, "h sync-off absent" to 0.109,
                "vis" to 2.83, "load" to 1.82, "advance" to 2.84, "sleep" to 3.50, "tab" to 2.75, "h gear" to 2.16, "logSets" to 0.92,
                "a case with a sync after a change" to 0.471, "a case with a sync after a start" to 0.367, "a case with a sync after a return" to 0.160,
                "a case with a sync as the page went" to 0.356, "a case with a sync that was asked for" to 0.539,
                "a case with a gist looked for" to 0.501, "a case with a gist made" to 0.172, "a case with a shared file written" to 0.882,
                "a case with a sync with nothing to write back" to 0.236, "a case with a file cut short" to 0.394,
                "a case with a log that another device has added to" to 0.752,
                "a case with a device that was connected" to 0.491, "a case with a device that was connected with a setup code" to 0.27,
                "a case with sets that came in with it" to 0.191, "a case with sets that came in" to 0.187,
                "a case with a device that was disconnected" to 0.403, "a case with a device taken off the list in the gist" to 0.159,
                "a case with weight changes cleared in the gist too" to 0.166, "a case with weight changes cleared here alone" to 0.169,
                "a case with no answer" to 0.460, "a case with an answer that the app cannot read" to 0.107, "a case with a token that was refused" to 0.250,
                "a case with a gist that is not there" to 0.193, "a case with GitHub with an error of its own" to 0.266,
                "a case with a setup code that is damaged" to 0.086,
                "a case with a button that is at work tapped" to 0.585, "a case with two requests that wait" to 0.153,
                "a case with something logged while GitHub is asked" to 0.602, "a case with another screen while GitHub is asked" to 0.192,
                "a case with a page opened again while GitHub is asked" to 0.187,
                "a case with Settings of a device that syncs" to 0.952, "a case with Settings of a device that does not sync" to 0.728,
                "a case with three devices and more" to 0.506, "a case with a device that syncs with no other" to 0.442,
                // Only the whole set holds enough of these four for each to be asked for by itself.
                "a case with an answer out of turn" to 0.036, "a case with a change on a device that does not sync by itself" to 0.032,
                "a case with nothing typed" to 0.070, "a case with a single set that came in" to 0.075,
                // A case counts here once for each of them that it comes to.
                "what is rare" to 0.192,
            ),
            together = "what is rare" to { kind -> kind in rareInSync },
            look = "The cases may have stopped syncing: look at what a case does (node tools/diff-gen.mjs --explain N00000).",
        )
        // A case usually has the History screen on, and compared, at 36 of its steps. Most of them are Settings.
        val share = if (tally.cases >= 500) 0.75 else 1.0 / 3
        assertTrue(
            tally.historyPages >= 36 * share * tally.cases,
            "$name: the History screen was compared at ${tally.historyPages} steps of ${tally.cases} cases. ${36 * tally.cases} is usual.",
        )
    }

    /** How many cases the build asked for. The milestone asks for 10,000. */
    private val asked: Int get() = System.getProperty("exercises.diff.cases")?.toInt() ?: 10_000

    @Test fun theDataFunctionsAgreeWithTheClassicApp() {
        val tally = replay("store.jsonl.gz")
        assertTrue(tally.cases >= asked * 6 / 10, "only ${tally.cases} cases")
    }

    @Test fun theWholeAppAgreesWithTheClassicApp() {
        val tally = replay("app.jsonl.gz")
        assertTrue(tally.cases >= asked * 4 / 10, "only ${tally.cases} cases")
    }

    /** Taps on the filter bars, on tiles and their ticks, scrolling, the theme button, and looks at all the grid shows. */
    @Test fun theExercisesScreenAgreesWithTheClassicApp() {
        val tally = replay("grid.jsonl.gz")
        assertTrue(tally.cases >= maxOf(4, asked / 10), "only ${tally.cases} cases")
        // With a handful of cases the shares are a matter of luck.
        if (tally.cases >= 40) assertTheScreenWasUsed("grid.jsonl.gz", tally)
    }

    /**
     * The player, opened mostly by a tap on a tile: every button of it, the
     * short tap and the long press on the weight, storage that is full, and
     * its page compared with the classic app's after every step.
     */
    @Test fun thePlayerAgreesWithTheClassicApp() {
        val tally = replay("player.jsonl.gz")
        assertTrue(tally.cases >= maxOf(4, asked / 10), "only ${tally.cases} cases")
        if (tally.cases >= 40) assertThePlayerWasUsed("player.jsonl.gz", tally)
    }

    /**
     * The image viewer, opened by a tap on the player's figure: fingers that
     * go down, move and lift one event at a time, the wheel, Escape, the
     * cross, a window that changes its size, and time. After every step what
     * the viewer keeps and what it shows are compared with the classic app's.
     */
    @Test fun theViewerAgreesWithTheClassicApp() {
        val tally = replay("viewer.jsonl.gz")
        assertTrue(tally.cases >= maxOf(4, asked / 10), "only ${tally.cases} cases")
        if (tally.cases >= 40) assertTheViewerWasUsed("viewer.jsonl.gz", tally)
    }

    /**
     * The Routine screen: its overview, a série in its player with the
     * clock ticking, the page after its last hold, and the bar at the foot
     * with the tabs or the routine's buttons. After every step all that
     * stands on the screen is compared with the classic app's.
     */
    @Test fun theRoutineScreenAgreesWithTheClassicApp() {
        val tally = replay("routine.jsonl.gz")
        assertTrue(tally.cases >= maxOf(4, asked / 10), "only ${tally.cases} cases")
        if (tally.cases >= 40) assertTheRoutineWasUsed("routine.jsonl.gz", tally)
    }

    /**
     * The History screen: days opened and closed, the weight changes,
     * Settings and back, deletes and their Undo. After every step all that
     * stands on the screen is compared with the classic app's.
     */
    @Test fun theHistoryScreenAgreesWithTheClassicApp() {
        val tally = replay("history.jsonl.gz")
        assertTrue(tally.cases >= maxOf(4, asked / 10), "only ${tally.cases} cases")
        if (tally.cases >= 40) assertTheHistoryWasUsed("history.jsonl.gz", tally)
    }

    /**
     * Settings, a page of the History screen: a backup that goes out and
     * one that comes in, the two resets with either answer to their
     * question, the theme, and the setup code. After every step all that
     * stands on the page is compared with the classic app's, and so is what
     * left it: the file, the question, what lies on the clipboard.
     */
    @Test fun settingsAgreeWithTheClassicApp() {
        val tally = replay("settings.jsonl.gz")
        assertTrue(tally.cases >= maxOf(4, asked / 10), "only ${tally.cases} cases")
        // Four cases, as a very small run makes, are too few to count on.
        if (tally.cases >= 40) assertSettingsWereUsed("settings.jsonl.gz", tally)
    }

    /**
     * Sync through a gist, with the classic app left to sync when it means
     * to: after a change, a start and a return, as the page goes, and at a
     * tap in Settings. Every request to GitHub is compared to the character,
     * with the moment at which it is made and with what comes of its answer.
     */
    @Test fun syncAgreesWithTheClassicApp() {
        val tally = replay("sync.jsonl.gz")
        assertTrue(tally.cases >= maxOf(4, asked / 10), "only ${tally.cases} cases")
        if (tally.cases >= 40) assertSyncWasUsed("sync.jsonl.gz", tally)
    }

    @Test fun theWholeCorpoRoutineAgreesStraightThroughAndWithAReloadInEverySlot() {
        val tally = replay("corpo.jsonl.gz")
        assertTrue(tally.cases == 2 && tally.steps > 600, "${tally.cases} cases, ${tally.steps} steps")
    }

    /** Backup files as the app writes them, made by the generator: imported, exported again, and used from there. */
    @Test fun backupFilesTheClassicAppWroteAgree() {
        val tally = replay("backup.jsonl.gz")
        assertTrue(tally.cases >= 4, "only ${tally.cases} cases")
    }

    @Test fun aRealBackupFileAgrees() {
        if (!File(DiffFiles.dir, "export.jsonl.gz").exists()) {
            println("export.jsonl.gz: no backup file was given to this build (-Pexercises.diff.export), so nothing to replay")
            return
        }
        val tally = replay("export.jsonl.gz")
        assertTrue(tally.cases >= 40, "only ${tally.cases} cases")
    }

    @Test fun theExercisesScreenFromARealBackupFileAgrees() {
        if (!File(DiffFiles.dir, "export-grid.jsonl.gz").exists()) {
            println("export-grid.jsonl.gz: no backup file was given to this build (-Pexercises.diff.export), so nothing to replay")
            return
        }
        val tally = replay("export-grid.jsonl.gz")
        assertTrue(tally.cases >= 40, "only ${tally.cases} cases")
        assertTheScreenWasUsed("export-grid.jsonl.gz", tally)
    }

    @Test fun thePlayerFromARealBackupFileAgrees() {
        if (!File(DiffFiles.dir, "export-player.jsonl.gz").exists()) {
            println("export-player.jsonl.gz: no backup file was given to this build (-Pexercises.diff.export), so nothing to replay")
            return
        }
        val tally = replay("export-player.jsonl.gz")
        assertTrue(tally.cases >= 40, "only ${tally.cases} cases")
        assertThePlayerWasUsed("export-player.jsonl.gz", tally)
    }

    @Test fun theRoutineScreenFromARealBackupFileAgrees() {
        if (!File(DiffFiles.dir, "export-routine.jsonl.gz").exists()) {
            println("export-routine.jsonl.gz: no backup file was given to this build (-Pexercises.diff.export), so nothing to replay")
            return
        }
        val tally = replay("export-routine.jsonl.gz")
        assertTrue(tally.cases >= 40, "only ${tally.cases} cases")
        assertTheRoutineWasUsed("export-routine.jsonl.gz", tally)
    }

    @Test fun theHistoryScreenFromARealBackupFileAgrees() {
        if (!File(DiffFiles.dir, "export-history.jsonl.gz").exists()) {
            println("export-history.jsonl.gz: no backup file was given to this build (-Pexercises.diff.export), so nothing to replay")
            return
        }
        val tally = replay("export-history.jsonl.gz")
        assertTrue(tally.cases >= 40, "only ${tally.cases} cases")
        assertTheHistoryWasUsed("export-history.jsonl.gz", tally, ownLog = false)
    }

    @Test fun settingsFromARealBackupFileAgree() {
        if (!File(DiffFiles.dir, "export-settings.jsonl.gz").exists()) {
            println("export-settings.jsonl.gz: no backup file was given to this build (-Pexercises.diff.export), so nothing to replay")
            return
        }
        val tally = replay("export-settings.jsonl.gz")
        assertTrue(tally.cases >= 40, "only ${tally.cases} cases")
        assertSettingsWereUsed("export-settings.jsonl.gz", tally, ownData = false)
    }

    @Test fun theViewerFromARealBackupFileAgrees() {
        if (!File(DiffFiles.dir, "export-viewer.jsonl.gz").exists()) {
            println("export-viewer.jsonl.gz: no backup file was given to this build (-Pexercises.diff.export), so nothing to replay")
            return
        }
        val tally = replay("export-viewer.jsonl.gz")
        assertTrue(tally.cases >= 40, "only ${tally.cases} cases")
        assertTheViewerWasUsed("export-viewer.jsonl.gz", tally)
    }
}
