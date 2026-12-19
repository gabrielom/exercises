import org.jetbrains.kotlin.gradle.ExperimentalWasmDsl
import org.jetbrains.kotlin.gradle.dsl.KotlinBrowserBundler

// The browser's side of the core's ports: storage, the clock, the device's
// name, sound, vibration and the screen staying on. This is the one module
// that calls JavaScript (rule 8 of the roadmap). It draws nothing and needs
// no Compose, so it builds wherever the core builds.

plugins {
    alias(libs.plugins.kotlin.multiplatform)
}

kotlin {
    @OptIn(ExperimentalWasmDsl::class)
    wasmJs {
        browser(bundler = KotlinBrowserBundler.NONE)
    }

    sourceSets {
        wasmJsMain.dependencies {
            api(project(":core"))
        }
    }
}
