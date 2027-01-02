plugins {
    alias(libs.plugins.kotlin.multiplatform) apply false
    alias(libs.plugins.kotlin.serialization) apply false
    alias(libs.plugins.compose.compiler) apply false
    alias(libs.plugins.compose.multiplatform) apply false
}

// The npm lock file in kotlin-js-store/ names every module. Without the Compose
// module (see settings.gradle.kts) it cannot match, so that mode compares
// nothing and leaves the stored file as it is.
if (providers.gradleProperty("exercises.withoutCompose").isPresent) {
    plugins.withType<org.jetbrains.kotlin.gradle.targets.wasm.nodejs.WasmNodeJsRootPlugin> {
        extensions.configure<org.jetbrains.kotlin.gradle.targets.wasm.npm.WasmNpmExtension> {
            packageLockMismatchReport.set(org.jetbrains.kotlin.gradle.targets.js.npm.LockFileMismatchReport.NONE)
        }
    }
}

// The Kotlin plugin's optimise step also copies the JavaScript that belongs
// to a WebAssembly file, the bodies of the js() functions among it, and yet
// counts the .wasm file as its only input. A change to nothing but the body
// of a js() function leaves the .wasm file as it was: in a folder that had
// been built before, the step was skipped and the distribution kept the old
// JavaScript. Counting the files beside the .wasm file ends that. (A build on
// GitHub starts from an empty folder and was never affected.)
subprojects {
    tasks.withType<org.jetbrains.kotlin.gradle.targets.wasm.binaryen.BinaryenExec>().configureEach {
        inputs.files(provider { inputFiles.files.map { it.parentFile }.toSet() })
            .withPropertyName("filesBesideTheWasmFile")
            .withPathSensitivity(PathSensitivity.RELATIVE)
    }
}

// The compiler writes the place of a source file into the code wherever a
// property of a private class is handed to a delegate, and what a module
// holds goes into the app. Without this the place is the whole path of the
// checkout, and the same commit is another build on every machine.
subprojects {
    tasks.withType<org.jetbrains.kotlin.gradle.tasks.Kotlin2JsCompile>().configureEach {
        compilerOptions.freeCompilerArgs.add("-Xklib-relative-path-base=${rootDir.absolutePath}")
    }
}
