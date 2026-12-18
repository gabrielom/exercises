package spike.logic

import kotlinx.browser.document
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.launch

// Option B in miniature: Kotlin holds the state and the rules, the DOM draws.
fun main() {
    val store = LogStore()
    val root = document.getElementById("logic-root") ?: return
    MainScope().launch {
        store.state.collect {
            val s = store.summary()
            root.textContent = "${s.entries} entries on ${s.days} days, last ${s.lastDay ?: "none"}"
            root.setAttribute("data-export", store.export())
        }
    }
    store.load("""[{"id":"a","ex":"push-up","reps":12,"t":1765000000000,"extra":{"kept":true}}]""")
    store.merge("""[{"id":"b","ex":"pigeon","reps":1,"t":1765090000000},{"id":"a","ex":"push-up","reps":14,"t":1765000001000}]""")
    store.add("c", "pull-up", 8, 1765180000000)
}
