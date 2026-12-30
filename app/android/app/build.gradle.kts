plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}
fun prop(name: String) = providers.gradleProperty(name).orNull.orEmpty()
android {
    namespace = "com.tellmetoo.app"
    compileSdk = 36
    defaultConfig {
        applicationId = "com.tellmetoo.app"
        minSdk = 26
        targetSdk = 36
        versionCode = 10
        versionName = "1.9"
        buildConfigField("String", "API_HOST", "\"${prop("apiHost")}\"")
        manifestPlaceholders["apiHost"] = prop("apiHost")
        buildConfigField("String", "GOOGLE_WEB_CLIENT_ID", "\"${prop("googleWebClientId")}\"")
        buildConfigField("String", "FB_APP_ID", "\"${prop("facebookAppId")}\"")
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures { compose = true; buildConfig = true }
    testOptions { unitTests.isIncludeAndroidResources = true; unitTests.all { it.testLogging { exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL; events("failed") }; it.systemProperties(System.getProperties().filterKeys { k -> k.toString().startsWith("tmt.") }.mapKeys { k -> k.key.toString() }) } }
    // A fixed key, so the SHA-1 registered in Firebase keeps matching. Its path and password come from
    // ~/.gradle/gradle.properties (tmtKeystore, tmtKeyPassword) and are never in the repository.
    val key = prop("tmtKeystore").takeIf { it.isNotEmpty() && file(it).exists() }?.let {
        signingConfigs.create("tmt") { storeFile = file(it); storePassword = prop("tmtKeyPassword"); keyAlias = "tellmetoo"; keyPassword = prop("tmtKeyPassword") }
    }
    buildTypes {
        debug { if (key != null) signingConfig = key }
        release {
            if (key != null) signingConfig = key
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "rules.pro")
        }
    }
}
kotlin { compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) } }
dependencies {
    implementation(platform("androidx.compose:compose-bom:2025.06.01"))
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.activity:activity-compose:1.10.1")
    implementation("androidx.core:core-ktx:1.16.0")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.9.1")
    implementation("androidx.work:work-runtime-ktx:2.10.2")
    implementation("com.google.zxing:core:3.5.3")
    implementation("androidx.biometric:biometric:1.1.0")
    implementation(platform("com.google.firebase:firebase-bom:33.16.0"))
    implementation("com.google.firebase:firebase-messaging")
    implementation("com.google.android.play:review-ktx:2.0.2")
    implementation("com.android.billingclient:billing:9.2.1")
    implementation("com.google.android.gms:play-services-ads:24.5.0")
    implementation("com.google.android.ump:user-messaging-platform:3.2.0")
    implementation("androidx.credentials:credentials:1.5.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.5.0")
    implementation("com.google.android.libraries.identity.googleid:googleid:1.1.1")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-play-services:1.10.2")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")

    testImplementation("junit:junit:4.13.2")
    testImplementation("org.robolectric:robolectric:4.16")
    testImplementation("androidx.compose.ui:ui-test-junit4")
    debugImplementation("androidx.compose.ui:ui-test-manifest")
}
