# APK proof state (lane F summary, 2026-12-27)

No APK was built on the Muse VM and no native compile is proven at the
integrated head. The VM has no Java/Android toolchain (`java`, `gradle`,
`sdkmanager`, `adb`, `keytool` all absent; `JAVA_HOME`/`ANDROID_HOME` unset).

What `native-android/` is: `:app` + `:core` only (`adapter/` folds into the
app debug sourceSet); AGP 8.10.1, Kotlin/Compose 2.2.21, compile/target SDK
36, minSdk 26, Java 17. Identity is a lab one — `lab.qnasocial.nativeapp`,
versionCode 1, `0.0.1-internal` — not a launch applicationId; Ahmed decides
the final ID before any store/closed-testing build. Main manifest: 0
permissions, `allowBackup=false`; debug adds INTERNET + localhost-only
cleartext and the non-exported DebugWireActivity.

Signing: the release variant is deliberately disabled in code and there is
no release signingConfig, so only a debug APK can exist today. Debug signing
is the default AGP key or `-PqnaDebugKeystore=<path>`; on CI each runner
mints a fresh debug key, so successive CI APKs will not upgrade-install over
each other. A release keystore must never be created silently by an agent —
key custody / Play App Signing / backup are Ahmed's owner decisions.

Proof path: `.github/workflows/android-debug.yml` — PROPOSED ONLY, not in repo:
the GitHub integration rejected the workflow file 403 Resource not accessible
by integration on 2026-12-27 (same as Kaffini), so round 7 pushed without it.
Add it via a route with workflow permission; until then no CI compile proof.
runs the static guards (textual only, not a compile gate), `:core:contractCheck`
and `:app:assembleDebug` on a free public-repo runner (JDK 17, Gradle 8.11.1
installed explicitly because no wrapper is checked in, SDK 36 installed via
sdkmanager), then hashes and uploads the debug APK as a 14-day artifact.
First CI run is the real compile gate; expect possible first-run fixes. The
artifact is internal-lab only (debug wire + INTERNET + synthetic copy) —
never ship it to users or Play. After a green build: install on
emulator/device, screenshot AR/EN light/dark 320/393 + large font/TalkBack,
bound to commit + APK SHA256. Compile green alone is not visual/device proof.
