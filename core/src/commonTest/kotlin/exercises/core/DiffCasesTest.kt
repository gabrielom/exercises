package exercises.core

import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * The share of the differential cases that is compiled into the tests, so
 * that it also runs where the code will run: as WebAssembly. The JVM tests
 * read the full set from files. The share is the first small cases of four
 * families: the data functions, the whole app, the Exercises screen and the
 * player.
 */
class DiffCasesTest {
    @Test fun theBuiltInCasesAgreeWithTheClassicApp() {
        assertTrue(DiffFixture.cases.size >= 20, "only ${DiffFixture.cases.size} cases")
        var steps = 0
        var pages = 0
        var closingPages = 0
        val wrong = DiffFixture.cases.mapNotNull { line ->
            DiffReplay(line).let { replay ->
                replay.run().also {
                    steps += replay.steps
                    pages += replay.pages
                    closingPages += replay.closingPages
                }
            }
        }
        if (wrong.isNotEmpty()) fail("${wrong.size} of ${DiffFixture.cases.size} cases disagree:\n" + wrong.take(5).joinToString("\n"))
        println("built-in cases: ${DiffFixture.cases.size} cases, $steps steps agree with the classic app, the player's page among them at $pages steps ($closingPages after the last exercise)")
        // The share usually has the player open at three to five steps a case. With none, this target would say nothing about the page.
        assertTrue(
            pages >= 2 * DiffFixture.cases.size && closingPages >= 1,
            "the player's page was compared at $pages steps of ${DiffFixture.cases.size} cases, and the page after the last exercise at $closingPages",
        )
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
