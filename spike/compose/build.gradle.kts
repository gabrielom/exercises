import org.jetbrains.kotlin.gradle.ExperimentalWasmDsl
import org.jetbrains.kotlin.gradle.dsl.KotlinBrowserBundler

// Milestone 0, throwaway: the 122 figures in a lazy grid, one text field, one
// timer with a chime, wake lock. Built to be measured, then deleted.

plugins {
    alias(libs.plugins.kotlin.multiplatform)
    alias(libs.plugins.compose.compiler)
    alias(libs.plugins.compose.multiplatform)
}

kotlin {
    @OptIn(ExperimentalWasmDsl::class)
    wasmJs {
        outputModuleName = "app"
        browser(bundler = KotlinBrowserBundler.NONE)
        binaries.executable()
    }

    sourceSets {
        wasmJsMain.dependencies {
            implementation(project(":spike:platform"))
            // Foundation only: no Material. The app draws its own sage theme.
            implementation(libs.compose.runtime)
            implementation(libs.compose.foundation)
            // Column, Row and padding live here, and foundation does not pass it on.
            implementation(libs.compose.foundation.layout)
            implementation(libs.compose.ui)
            implementation(libs.kotlinx.browser)
            implementation(libs.kotlinx.coroutines.core)
        }
    }
}
