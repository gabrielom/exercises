import org.jetbrains.kotlin.gradle.ExperimentalWasmDsl

// The core: every rule of the app in pure Kotlin. No Compose and no browser.
// It compiles for the JVM, where its tests take seconds, and for WebAssembly.

plugins {
    alias(libs.plugins.kotlin.multiplatform)
}

kotlin {
    jvm()

    @OptIn(ExperimentalWasmDsl::class)
    wasmJs {
        nodejs()
    }

    sourceSets {
        commonMain.dependencies {
            api(libs.kotlinx.coroutines.core)
        }
        commonTest.dependencies {
            implementation(kotlin("test"))
        }
    }
}

// ————— the core stays pure —————
// Rules 1, 3 and 8 of the rewrite, and the module boundary: no Compose, no
// browser, no JavaScript interop and no clock but the Clock port in here, all
// code in commonMain, and no dependency but the libraries named below. A
// check that fails says which rule and where.

val allowedLibraries = setOf("org.jetbrains.kotlinx:kotlinx-coroutines-core")

val checkCorePurity by tasks.registering {
    description = "Fails if the core reaches for Compose, the browser, a system clock or another module."
    group = "verification"
    val src = layout.projectDirectory.dir("src")
    val root = src.asFile
    inputs.files(fileTree(src) { include("**/*.kt") })
    // What the main source sets ask for. Test source sets may use what tests need.
    val declared = provider {
        configurations
            .filter { c -> listOf("commonMain", "jvmMain", "wasmJsMain").any { c.name.startsWith(it) } }
            .flatMap { c -> c.dependencies.map { d -> if (d is ProjectDependency) "project ${d.path}" else "${d.group}:${d.name}" } }
            .distinct().sorted()
    }
    inputs.property("declared", declared)
    val allowed = allowedLibraries
    doLast {
        val problems = ArrayList<String>()

        for (dependency in declared.get()) {
            // The Kotlin plugin adds the standard library by itself.
            if (dependency.startsWith("org.jetbrains.kotlin:")) continue
            if (dependency !in allowed) problems += "the core depends on $dependency. It may depend on $allowed and nothing else"
        }

        val forbidden = listOf(
            Regex("""\bimport\s+(androidx\.|org\.jetbrains\.compose\b|org\.jetbrains\.skiko\b)""") to "Compose (rule 1)",
            Regex("""\bimport\s+(kotlinx\.browser\b|org\.w3c\.|org\.khronos\.|kotlin\.js\b|kotlinx\.dom\b)""") to "the browser or JavaScript (rules 1 and 8)",
            Regex("""\bjs\s*\(""") to "a js() call (rules 1 and 8)",
            Regex("""\bexternal\s+(fun|val|var|class|interface|object)\b|@Js(Fun|Export|Name|Module)\b""") to "JavaScript interop (rule 8)",
            Regex("""\bimport\s+(java|javax)\.""") to "the JVM's own library, which WebAssembly does not have (rule 1)",
            Regex("""\b(Clock\.System|TimeSource\b|markNow\b|measureTime(dValue)?\b|currentTimeMillis|nanoTime\s*\(|kotlinx\.datetime\b|kotlin\.time\.Clock\b|kotlin\.system\b)""") to "a system clock, where time comes from the Clock port (rule 3)",
            // Coroutines are here for StateFlow. delay(), timeouts and dispatchers run on real time.
            Regex("""\bkotlinx\.coroutines\.(?!flow\b)[\w.]+""") to "coroutines beyond kotlinx.coroutines.flow, where waiting is done by the Clock port (rule 3)",
            Regex("""\bRandom\.(Default|next\w*\s*\()|\bRandom\s*\(\s*\)|\.(random|randomOrNull|shuffled|shuffle)\s*\(\s*\)""") to "a random number of its own, where a new id comes from the DeviceIdentity port",
        )
        // Comments and texts may say anything. Only code is read.
        val notCode = Regex("\"\"\"[\\s\\S]*?\"\"\"|\"(?:\\\\.|[^\"\\\\\\n])*\"|/\\*[\\s\\S]*?\\*/|//[^\\n]*")
        root.walkTopDown().filter { it.isFile && it.extension == "kt" }.forEach { file ->
            val path = file.relativeTo(root).invariantSeparatorsPath
            val sourceSet = path.substringBefore('/')
            if (sourceSet.endsWith("Test")) return@forEach
            if (sourceSet != "commonMain") {
                problems += "src/$path: the core's code is all in commonMain. Code for one platform belongs in platform/"
                return@forEach
            }
            val code = notCode.replace(file.readText()) { m -> "\n".repeat(m.value.count { it == '\n' }) }
            for ((pattern, what) in forbidden) {
                for (match in pattern.findAll(code)) {
                    val line = code.substring(0, match.range.first).count { it == '\n' } + 1
                    problems += "src/$path:$line uses $what: ${match.value.trim()}"
                }
            }
        }
        if (problems.isNotEmpty()) throw GradleException("The core is not pure:\n  " + problems.joinToString("\n  "))
    }
}

// The catalog is generated from the classic app's js/data.js and checked in.
val checkCatalog by tasks.registering(Exec::class) {
    description = "Fails if CatalogData.kt is not what tools/gen-catalog.mjs makes from the classic app's js/data.js."
    group = "verification"
    val root = rootProject.layout.projectDirectory
    inputs.files(root.files("js/data.js", "tools/gen-catalog.mjs"))
    inputs.file(layout.projectDirectory.file("src/commonMain/kotlin/exercises/core/CatalogData.kt"))
    val stamp = layout.buildDirectory.file("checks/catalog.txt")
    outputs.file(stamp)
    workingDir = rootDir
    commandLine("node", "tools/gen-catalog.mjs", "--check")
    doLast { stamp.get().asFile.writeText("in step\n") }
}

tasks.named("check") { dependsOn(checkCorePurity, checkCatalog) }

// ————— differential tests —————
// The classic app is the specification. Before the tests, Node runs the classic
// app's own JavaScript on generated cases and writes down what it did:
// files for the JVM tests, and a small share as Kotlin source for WebAssembly.

val diffDir = layout.buildDirectory.dir("diff")
val diffFixtureDir = layout.buildDirectory.dir("generated/diff/commonTest/kotlin")
val diffCases = providers.gradleProperty("exercises.diff.cases").orElse("10000")
val diffSeed = providers.gradleProperty("exercises.diff.seed").orElse("1")
// A backup file exported from the app, to run the same tests from real data:
// -Pexercises.diff.export=/path/to/exercises-backup.json. It is read where it
// lies and never copied into the repository.
val diffExport = providers.gradleProperty("exercises.diff.export")

val generateDiffCases by tasks.registering(Exec::class) {
    description = "Runs the classic app's JavaScript on generated cases and records the results."
    group = "verification"
    val root = rootProject.layout.projectDirectory
    inputs.files(root.files("index.html", "js/data.js", "js/store.js", "js/sync.js", "js/routine.js", "js/app.js"))
    inputs.file(root.file("tools/diff-gen.mjs"))
    inputs.dir(root.dir("tools/diff"))
    inputs.property("cases", diffCases)
    inputs.property("seed", diffSeed)
    if (diffExport.isPresent) inputs.file(diffExport.get())
    outputs.dir(diffDir)
    outputs.dir(diffFixtureDir)
    workingDir = rootDir
    doFirst {
        // A file from an earlier run with other options must not be read as this run's.
        delete(diffDir)
    }
    commandLine(
        buildList {
            addAll(listOf("node", "tools/diff-gen.mjs"))
            addAll(listOf("--out", diffDir.get().asFile.path))
            addAll(listOf("--fixture", diffFixtureDir.get().file("exercises/core/DiffFixture.kt").asFile.path))
            addAll(listOf("--cases", diffCases.get(), "--seed", diffSeed.get()))
            if (diffExport.isPresent) addAll(listOf("--export", diffExport.get()))
        },
    )
}

kotlin.sourceSets.commonTest {
    kotlin.srcDir(files(diffFixtureDir).builtBy(generateDiffCases))
}

tasks.named<Test>("jvmTest") {
    dependsOn(generateDiffCases)
    inputs.dir(diffDir)
    systemProperty("exercises.diff.dir", diffDir.get().asFile.path)
    systemProperty("exercises.diff.cases", diffCases.get())
    // How many times three weeks of training are played through on several devices (ManyWeeksTest).
    systemProperty("exercises.weeks", providers.gradleProperty("exercises.weeks").getOrElse("100"))
    providers.gradleProperty("exercises.weeks.seed").orNull?.let { systemProperty("exercises.weeks.seed", it) }
    // -Pexercises.diff.tally: each file of cases also says how many steps of every kind a case of it holds.
    // That is where the numbers come from that a file is held to (assertTheScreenWasUsed and its like).
    if (providers.gradleProperty("exercises.diff.tally").isPresent) systemProperty("exercises.diff.tally", "true")
}

// What the tests say belongs in the build's output, where a log is all there
// is to read: their own summary lines ("6000 cases agree"), the measured
// times, and for a case that disagrees which step it was and what differed.
tasks.withType<AbstractTestTask>().configureEach {
    testLogging {
        showStandardStreams = true
        events(org.gradle.api.tasks.testing.logging.TestLogEvent.FAILED)
        exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL
    }
}
