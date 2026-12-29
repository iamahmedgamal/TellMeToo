# TellMeToo for Android

The app is the TellMeToo site opened by Chrome in full screen (a Trusted Web Activity), so it has the same design,
Google sign-in, notifications and story sharing, and every site update reaches the app at once.

- The address it opens is `twaHost` in `gradle.properties`.
- For the address bar to disappear, the site must list the app's signing key: set `ANDROID_CERT_SHA256` on the Worker to the
  SHA-256 fingerprint from Play Console > App integrity (or from the debug key while testing). Until then the app still works
  and shows a thin address bar.
- `gradle :app:assembleDebug` builds a test APK. GitHub Actions builds one on every push (artifact `TellMeToo-android`).
- The package name `com.tellmetoo.app` can't change after the first Play upload.
