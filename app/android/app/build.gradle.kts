plugins { id("com.android.application") }

// The app is the website in Chrome's full-screen mode (a Trusted Web Activity),
// so sign-in, notifications and sharing behave exactly as on the site.
val host = providers.gradleProperty("twaHost").get()

android {
    namespace = "com.tellmetoo.app"
    compileSdk = 36
    defaultConfig {
        applicationId = "com.tellmetoo.app"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "1.0.0"
        manifestPlaceholders["host"] = host
        resValue("string", "asset_statements", """[{"relation":["delegate_permission/common.handle_all_urls"],"target":{"namespace":"web","site":"https://$host"}}]""")
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    buildTypes { release { isMinifyEnabled = false } }
}

dependencies { implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.8.0") }
