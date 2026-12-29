package exercises.core

import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * The share of the differential cases that is compiled into the tests, so
 * that it also runs where the code will run: as WebAssembly. The JVM tests
 * read the full set from files. The share is the first small cases of nine
 * families: the data functions, the whole app, the Exercises screen, the
 * player, the image viewer, the Routine screen, the History screen, Settings
 * and sync.
 */
class DiffCasesTest {
    @Test fun theBuiltInCasesAgreeWithTheClassicApp() {
        assertTrue(DiffFixture.cases.size >= 20, "only ${DiffFixture.cases.size} cases")
        var steps = 0
        var pages = 0
        var closingPages = 0
        var views = 0
        var zoomedViews = 0
        var routinePages = 0
        var historyPages = 0
        var typed = 0
        var keyed = 0
        var requests = 0
        val wrong = DiffFixture.cases.mapNotNull { line ->
            DiffReplay(line).let { replay ->
                replay.run().also {
                    steps += replay.steps
                    pages += replay.pages
                    closingPages += replay.closingPages
                    views += replay.views
                    zoomedViews += replay.zoomedViews
                    routinePages += replay.routinePages
                    historyPages += replay.historyPages
                    typed += replay.kinds["type"] ?: 0
                    keyed += replay.kinds["typed key by key"] ?: 0
                    requests += replay.kinds["a request compared"] ?: 0
                }
            }
        }
        if (wrong.isNotEmpty()) fail("${wrong.size} of ${DiffFixture.cases.size} cases disagree:\n" + wrong.take(5).joinToString("\n"))
        println(
            "built-in cases: ${DiffFixture.cases.size} cases, $steps steps agree with the classic app, the player's page among them at $pages steps " +
                "($closingPages after the last exercise), the viewer open at $views ($zoomedViews with the figure larger than it fits), " +
                "the Routine screen at $routinePages, the History screen at $historyPages, " +
                "a weight typed at $typed ($keyed by the keypad's own keys), $requests requests to GitHub compared",
        )
        // The share usually has the player open at three to five steps a case. With none, this target would say nothing about the page.
        assertTrue(
            pages >= 2 * DiffFixture.cases.size && closingPages >= 1,
            "the player's page was compared at $pages steps of ${DiffFixture.cases.size} cases, and the page after the last exercise at $closingPages",
        )
        // The six or eight cases on the viewer usually have it open at 250 steps, with the figure larger than it fits at 100.
        assertTrue(views >= 40 && zoomedViews >= 5, "the viewer was compared at $views steps, with the figure larger than it fits at $zoomedViews")
        // The twenty cases on the Routine screen usually have it on at 1,000 steps, and the twelve on the History screen that one at 560.
        // The share of a quick run has a third to a half of them.
        assertTrue(routinePages >= 100 && historyPages >= 100, "the Routine screen was compared at $routinePages steps, and the History screen at $historyPages")
        // The twelve cases on sync usually ask GitHub 76 times. The share of a quick run has half of them.
        assertTrue(requests >= 15, "$requests requests to GitHub were compared")
        // The whole share usually types a weight at 23 steps, at 15 of them by the keypad's own keys. The share of a quick run
        // types few, and of few nothing is asked.
        assertTrue(keyed >= keyedAtLeast(typed), "a weight was typed at $typed steps, and by the keypad's own keys at $keyed. ${keyedAtLeast(typed)} is the least.")
    }

    /** Every hold and rest of all four séries, with the clock ticking four times a second. */
    @Test fun theWholeCorpoRoutineMatchesTheClassicAppEntryForEntry() {
        assertTrue(DiffFixture.corpo.size == 1, "the whole-routine case is missing")
        val replay = DiffReplay(DiffFixture.corpo.single())
        replay.run()?.let { fail(it) }
        assertTrue(replay.steps > 150, "only ${replay.steps} steps")
        println("built-in Corpo routine: ${replay.steps} steps agree with the classic app")
    }
}
