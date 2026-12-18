package exercises.core

import java.io.File

/** Where tools/diff-gen.mjs put its files. Gradle passes the folder to the tests. */
internal object DiffFiles {
    val dir: File by lazy {
        val path = System.getProperty("exercises.diff.dir") ?: error("exercises.diff.dir is not set: run the tests through Gradle")
        File(path).also { check(it.isDirectory) { "$it is missing: the generateDiffCases task makes it" } }
    }
}
