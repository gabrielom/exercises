import org.jetbrains.kotlin.gradle.ExperimentalWasmDsl
import org.jetbrains.kotlin.gradle.dsl.KotlinBrowserBundler

// For the tests only, and shipped nowhere: a page's worth of Kotlin that puts
// the platform module's ports within reach of a browser test, so that each is
// tried against the real browser (tests/v2/platform.spec.cjs).

plugins {
    alias(libs.plugins.kotlin.multiplatform)
}

kotlin {
    @OptIn(ExperimentalWasmDsl::class)
    wasmJs {
        outputModuleName = "probe"
        browser(bundler = KotlinBrowserBundler.NONE)
        binaries.executable()
    }

    sourceSets {
        wasmJsMain.dependencies {
            implementation(project(":platform"))
        }
    }
}
