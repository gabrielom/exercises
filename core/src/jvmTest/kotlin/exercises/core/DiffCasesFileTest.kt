package exercises.core

import java.io.File
import java.util.zip.GZIPInputStream
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * Replays every case that tools/diff-gen.mjs wrote for this build: the data
 * functions, the whole app, the whole Corpo routine, the cases that start
 * from a backup file the generator made, and those that start from a real
 * backup file where one was given.
 */
class DiffCasesFileTest {
    private class Tally(val cases: Int, val steps: Int)

    private fun replay(name: String): Tally {
        val file = File(DiffFiles.dir, name)
        var cases = 0
        var steps = 0
        val wrong = ArrayList<String>()
        GZIPInputStream(file.inputStream()).bufferedReader(Charsets.UTF_8).useLines { lines ->
            for (line in lines) {
                if (line.isEmpty()) continue
                val replay = DiffReplay(line)
                val problem = replay.run()
                cases++
                steps += replay.steps
                if (problem != null) wrong.add(problem)
            }
        }
        if (wrong.isNotEmpty()) fail("${wrong.size} of $cases cases in $name disagree with the classic app. The first:\n" + wrong.take(8).joinToString("\n\n"))
        println("$name: $cases cases, $steps steps agree with the classic app")
        return Tally(cases, steps)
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
}
