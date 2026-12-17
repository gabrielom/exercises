package spike.logic

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class StubTest {
    @Test fun dayOfKnownDates() {
        assertEquals("1970-01-01", dayOf(0))
        assertEquals("2026-12-17", dayOf(1797465600000))
        assertEquals("2024-02-29", dayOf(1709164800000))
    }

    @Test fun mergeIsIdempotentAndKeepsUnknownFields() {
        val a = LogStore()
        a.load("""[{"id":"a","ex":"push-up","reps":12,"t":10,"extra":{"kept":true}}]""")
        val remote = """[{"id":"b","ex":"pigeon","reps":1,"t":20},{"id":"a","ex":"push-up","reps":14,"t":5}]"""
        a.merge(remote)
        val once = a.export()
        a.merge(remote)
        assertEquals(once, a.export())
        assertTrue(once.contains("\"kept\":true"))
        assertEquals(2, a.summary().entries)
    }
}
