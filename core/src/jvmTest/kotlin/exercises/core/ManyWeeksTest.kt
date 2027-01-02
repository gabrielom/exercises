package exercises.core

import java.util.Collections
import java.util.concurrent.atomic.AtomicInteger
import java.util.stream.IntStream
import kotlin.test.Test
import kotlin.test.assertEquals

/** The same weeks as in [WeeksTest] with many more seeds: `-Pexercises.weeks=3000`. */
class ManyWeeksTest {
    /** One seed with everything that happens in it, to see why it ends otherwise: `-Pexercises.weeks.seed=1092`. */
    @Test fun oneOfThemInFull() {
        val seed = System.getProperty("exercises.weeks.seed")?.toInt() ?: return
        Weeks(seed, tell = ::println).run()
    }

    @Test fun howeverManyWeeksArePlayedEveryDeviceHoldsTheSameInTheEnd() {
        val count = System.getProperty("exercises.weeks").toInt()
        val wrong = Collections.synchronizedList(ArrayList<Pair<Int, String>>())
        val (sets, deletions, joined, tooLate) = List(4) { AtomicInteger() }
        IntStream.rangeClosed(1001, 1000 + count).parallel().forEach { seed ->
            val weeks = Weeks(seed)
            try {
                weeks.run()
                sets.addAndGet(weeks.sets)
                deletions.addAndGet(weeks.deletions)
                joined.addAndGet(weeks.joined)
                tooLate.addAndGet(weeks.tooLate.size)
            } catch (e: AssertionError) {
                wrong += seed to e.message!!.take(400)
            }
        }
        println("$count times three weeks: $sets sets, $deletions deleted, $joined previews joined, $tooLate sets taken back too late")
        for ((_, why) in wrong.sortedBy { it.first }.take(12)) println(why)
        assertEquals(0, wrong.size, "of $count times three weeks")
    }
}
