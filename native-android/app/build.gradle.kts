plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}
val stageAuth = providers.gradleProperty("qnaStageAuth").orNull == "true"
// Public Firebase SDK identifiers, supplied locally only. Invalid input becomes
// empty so the stage gate stays disabled; never echo configuration values.
fun stageValue(name:String):String = if(stageAuth) providers.gradleProperty(name).orNull
    ?.takeIf{it.length<=250&&it.matches(Regex("[A-Za-z0-9._:/-]+"))}.orEmpty() else ""
android {
    namespace = "lab.qnasocial.nativeapp"
    compileSdk = 36
    defaultConfig {
        applicationId = "lab.qnasocial.nativeapp"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "0.0.1-internal"
        buildConfigField("boolean","QNA_STAGE_AUTH",stageAuth.toString())
        for((field,prop) in listOf("PROJECT" to "qnaStageProjectId","API_KEY" to "qnaStageApiKey","APP_ID" to "qnaStageAppId","WEB_CLIENT" to "qnaStageWebClientId","API_ORIGIN" to "qnaStageApiOrigin"))
            buildConfigField("String","QNA_STAGE_"+field,"\""+stageValue(prop)+"\"")
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures { compose = true; buildConfig = true }
    providers.gradleProperty("qnaDebugKeystore").orNull?.let { localDebugKey ->
        signingConfigs.getByName("debug").apply {
            storeFile = file(localDebugKey)
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
        }
    }
    buildTypes {
        debug { if(stageAuth) { applicationIdSuffix=".staging"; versionNameSuffix="-staging" } }
        release { isMinifyEnabled = false }
    }
    if(stageAuth) {
        sourceSets.getByName("debug").java.srcDir("src/stagingAuth/java")
        sourceSets.getByName("debug").manifest.srcFile("src/stagingAuth/AndroidManifest.xml")
        sourceSets.getByName("debug").res.srcDir("src/stagingAuth/res")
    } else sourceSets.getByName("debug").java.srcDir("src/fixtureAuth/java")
}
kotlin { jvmToolchain(17) }
dependencies {
    implementation(project(":core"))
    implementation(platform("androidx.compose:compose-bom:2024.06.00"))
    implementation("androidx.activity:activity-compose:1.9.1")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.animation:animation")
    implementation("androidx.compose.material3:material3")
}

// Adapter and loopback transport are intentionally debug-only.
android.sourceSets.getByName("debug").java.srcDir("../adapter/src/main/kotlin")
dependencies {
    debugImplementation("com.squareup.okhttp3:okhttp:4.12.0")
    debugImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1")
    if(stageAuth){
        debugImplementation(platform("com.google.firebase:firebase-bom:34.19.0"))
        debugImplementation("com.google.firebase:firebase-auth")
        debugImplementation("androidx.credentials:credentials:1.3.0")
        debugImplementation("androidx.credentials:credentials-play-services-auth:1.3.0")
        debugImplementation("com.google.android.libraries.identity.googleid:googleid:1.1.1")
    }
}
// No release variant can be assembled in this lab until the owner approves an integrated release plan.
androidComponents {
    beforeVariants(selector().withBuildType("release")) { it.enable = false }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.4")
    implementation("androidx.lifecycle:lifecycle-viewmodel-ktx:2.8.4")
    implementation("androidx.lifecycle:lifecycle-process:2.8.4")
    implementation("androidx.annotation:annotation:1.8.0")
}
configurations.configureEach {
    resolutionStrategy.force("androidx.core:core:1.13.1","androidx.core:core-ktx:1.13.1","androidx.annotation:annotation:1.8.0",
        "androidx.lifecycle:lifecycle-common:2.8.4","androidx.lifecycle:lifecycle-common-java8:2.8.4",
        "androidx.lifecycle:lifecycle-runtime:2.8.4","androidx.lifecycle:lifecycle-runtime-ktx:2.8.4",
        "androidx.lifecycle:lifecycle-viewmodel:2.8.4","androidx.lifecycle:lifecycle-viewmodel-ktx:2.8.4",
        "androidx.lifecycle:lifecycle-viewmodel-savedstate:2.8.4","androidx.lifecycle:lifecycle-process:2.8.4")
}