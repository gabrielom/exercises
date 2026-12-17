// Exercises v2: Kotlin Multiplatform + WebAssembly rewrite.
// The classic app (plain JavaScript, no build step) still lives at the repository root.

pluginManagement {
    repositories {
        gradlePluginPortal()
        mavenCentral()
        google {
            mavenContent {
                includeGroupAndSubgroups("androidx")
                includeGroupAndSubgroups("com.android")
                includeGroupAndSubgroups("com.google")
            }
        }
    }
}

dependencyResolutionManagement {
    repositories {
        mavenCentral()
        // Compose Multiplatform's web artifacts depend on androidx libraries
        // (runtime, collection, annotation, lifecycle) that only Google's Maven serves.
        google {
            mavenContent {
                includeGroupAndSubgroups("androidx")
                includeGroupAndSubgroups("com.android")
                includeGroupAndSubgroups("com.google")
            }
        }
    }
}

rootProject.name = "exercises"

include(":spike:logic")
include(":spike:platform")
include(":spike:compose")
