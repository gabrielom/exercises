package exercises.core

import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * The share of the vectors that is compiled into the tests, so that it also
 * runs where the code will run: as WebAssembly.
 */
class ValueVectorsTest {
    @Test fun theBuiltInVectorsAgreeWithJavaScript() {
        val wrong = DiffFixture.values.mapNotNull(ValueVectors::check)
        assertTrue(DiffFixture.values.size > 1000, "only ${DiffFixture.values.size} vectors")
        if (wrong.isNotEmpty()) fail("${wrong.size} of ${DiffFixture.values.size} vectors disagree:\n" + wrong.take(20).joinToString("\n"))
    }
}
