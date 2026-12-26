plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}
android {
    namespace = "lab.qnasocial.nativeapp"
    compileSdk = 36
    defaultConfig {
        applicationId = "lab.qnasocial.nativeapp"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "0.0.1-internal"
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures { compose = true; buildConfig = true }
    buildTypes { release { isMinifyEnabled = false } }
}
kotlin { jvmToolchain(17) }
dependencies {
    implementation(project(":core"))
    implementation(platform("androidx.compose:compose-bom:2026.09.00"))
    implementation("androidx.activity:activity-compose:1.10.1")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    debugImplementation("androidx.compose.ui:ui-tooling")
}

// Adapter and loopback transport are intentionally debug-only.
android.sourceSets.getByName("debug").java.srcDir("../adapter/src/main/kotlin")
dependencies {
    debugImplementation("com.squareup.okhttp3:okhttp:4.12.0")
    debugImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1")
}
// No release variant can be assembled in this lab until the owner approves an integrated release plan.
androidComponents {
    beforeVariants(selector().withBuildType("release")) { it.enable = false }
}
