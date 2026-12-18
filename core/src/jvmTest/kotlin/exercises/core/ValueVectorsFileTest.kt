package exercises.core

import java.io.File
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/** Runs every vector that tools/diff-gen.mjs wrote for this build. */
class ValueVectorsFileTest {
    @Test fun everyVectorAgreesWithJavaScript() {
        val file = File(DiffFiles.dir, "values.tsv")
        var count = 0
        val wrong = ArrayList<String>()
        file.useLines { lines ->
            for (line in lines) {
                if (line.isEmpty()) continue
                count++
                ValueVectors.check(line)?.let { if (wrong.size < 20) wrong.add(it) }
            }
        }
        assertTrue(count > 1000, "only $count vectors in $file")
        if (wrong.isNotEmpty()) fail("${wrong.size} or more of $count vectors disagree:\n" + wrong.joinToString("\n"))
        println("value vectors: $count agree")
    }
}
