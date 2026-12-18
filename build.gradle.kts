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
