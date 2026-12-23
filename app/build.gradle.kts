import org.jetbrains.kotlin.gradle.ExperimentalWasmDsl
import org.jetbrains.kotlin.gradle.dsl.KotlinBrowserBundler

// The app: v2's screens, in Compose. What a screen shows and what a tap does
// is the core's to say, and everything asked of the browser goes through
// platform/. What is left for this module is drawing.

plugins {
    alias(libs.plugins.kotlin.multiplatform)
    alias(libs.plugins.compose.compiler)
    alias(libs.plugins.compose.multiplatform)
}

kotlin {
    // The compiler writes the place of a source file into the app wherever a
    // property of a private class is handed to a delegate. Without this the
    // place is the whole path of the checkout, and the same commit is another
    // build on every machine.
    compilerOptions {
        freeCompilerArgs.add("-Xklib-relative-path-base=${rootDir.absolutePath}")
    }

    @OptIn(ExperimentalWasmDsl::class)
    wasmJs {
        outputModuleName = "app"
        browser(bundler = KotlinBrowserBundler.NONE)
        binaries.executable()
    }

    sourceSets {
        wasmJsMain.dependencies {
            implementation(project(":platform"))    // and the core with it
            implementation(libs.compose.runtime)
            implementation(libs.compose.foundation)
            implementation(libs.compose.foundation.layout)
            implementation(libs.compose.ui)
            implementation(libs.kotlinx.coroutines.core)
        }
    }
}
