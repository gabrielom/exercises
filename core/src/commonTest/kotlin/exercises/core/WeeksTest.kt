package exercises.core

import kotlin.test.Test
import kotlin.test.assertTrue

/** Weeks of training on several devices, in the classic app and in v2, over one gist ([Weeks]). */
class WeeksTest {
    @Test fun whateverHappensOnTheWayEveryDeviceHoldsTheSameInTheEnd() {
        var joined = 0
        var switched = 0
        var sets = 0
        var deletions = 0
        for (seed in 1..12) Weeks(seed).run {
            run()
            joined += this.joined
            switched += this.switched
            sets += this.sets
            deletions += this.deletions
        }
        println("12 times three weeks: $sets sets, $deletions deleted, $joined previews joined, $switched switched")
        assertTrue(joined > 12)
        assertTrue(switched >= 36)
    }
}
