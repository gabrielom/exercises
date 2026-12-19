package exercises.core

import java.io.File
import java.util.zip.GZIPInputStream
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * Replays every case that tools/diff-gen.mjs wrote for this build: the data
 * functions, the whole app, the Exercises screen, the whole Corpo routine,
 * the cases that start from a backup file the generator made, and those that
 * start from a real backup file where one was given.
 */
class DiffCasesFileTest {
    private class Tally(val cases: Int, val steps: Int, val kinds: Map<String, Int>)

    private fun replay(name: String): Tally {
        val file = File(DiffFiles.dir, name)
        var cases = 0
        var steps = 0
        val kinds = HashMap<String, Int>()
        val wrong = ArrayList<String>()
        GZIPInputStream(file.inputStream()).bufferedReader(Charsets.UTF_8).useLines { lines ->
            for (line in lines) {
                if (line.isEmpty()) continue
                val replay = DiffReplay(line)
                val problem = replay.run()
                cases++
                steps += replay.steps
                for ((kind, n) in replay.kinds) kinds[kind] = (kinds[kind] ?: 0) + n
                if (problem != null) wrong.add(problem)
            }
        }
        if (wrong.isNotEmpty()) fail("${wrong.size} of $cases cases in $name disagree with the classic app. The first:\n" + wrong.take(8).joinToString("\n\n"))
        println("$name: $cases cases, $steps steps agree with the classic app")
        return Tally(cases, steps, kinds)
    }

    /**
     * Cases that agree say nothing if they have stopped doing what they are
     * for. The stand-in page once left the grid out until the first change of
     * tab, without a word, and every case went on agreeing about half of what
     * it should have done. So a file has to hold its share of each kind of
     * step. The numbers are what the generator makes for one case today.
     * A thousand cases must come to three quarters of that. Forty are a
     * matter of luck, and must come to a third.
     */
    private fun assertTheScreenWasUsed(name: String, tally: Tally) {
        val perCase = mapOf(
            "g cat" to 3.3, "g group" to 2.6, "g tick" to 2.7, "g card" to 2.0, "g look" to 3.4, "scroll" to 5.0, "theme" to 1.1,
            "tab" to 4.3, "setPref" to 1.2,
            "g cat absent" to 0.43, "g group absent" to 0.46, "g card absent" to 0.28, "g tick absent" to 0.24, "tab absent" to 0.1,
        )
        val share = if (tally.cases >= 500) 0.75 else 1.0 / 3
        val short = perCase.filter { (kind, usual) -> (tally.kinds[kind] ?: 0) < usual * share * tally.cases }
        assertTrue(
            short.isEmpty(),
            "$name holds too few steps of these kinds in ${tally.cases} cases: " +
                short.entries.joinToString { (kind, usual) -> "$kind ${tally.kinds[kind] ?: 0} (${(usual * tally.cases).toInt()} is usual)" } +
                ". The cases may have stopped reaching the grid: look at what a case does (node tools/diff-gen.mjs --explain G00000).",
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
}
