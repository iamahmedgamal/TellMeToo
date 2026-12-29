# TellMeToo Native UX review — actual Android build verification

Source tested: `37c8aa1c4878f7daf89e02ab80f72ff1b1448a88` (tree `6c074010b63d5ac5ec50a0cd66fddccb963634b9`), exact equivalent local source tree. Build completed 2026-12-27 using JDK 17, Gradle 8.11.1, Android SDK 36, build-tools 35.0.0, and the project's existing AGP/Kotlin/Compose constraints.

## Observed checks
- `:core:contractCheck :app:testDebugUnitTest :app:assembleDebug`: **BUILD SUCCESSFUL**, 42 actionable tasks, all 42 executed, 1m40s.
- 50/50 core checks passed: 45 existing and five scoped navigation contracts. `:app:testDebugUnitTest` has **NO-SOURCE**; not counted as tests.
- Actual `:app:compileDebugKotlin` and `:app:assembleDebug` succeeded. Only preexisting status/navigation bar setter deprecation warnings.
- Internal debug APK package `lab.qnasocial.nativeapp`, versionCode 1, versionName 0.0.1-internal, label TellMeToo (internal), target 36, existing brand/icon resources. No package/signing configuration changes.
- `zipalign -c -P 16 4` returned 0; `apksigner verify` succeeded.
- APK SHA-256: `2d7ea7ad8f670fb1fec4f3b92b7680253e558d13b69bd83045fedd99248d4ce1`.
- Debug signer certificate SHA-256: `d54f40006fe6dbdb6baeea243a27e22dfeeddf0bdfc92952e12793837f01d7a9`. **Different from earlier internal QA signer**. There is no separate application ID override in this exact source. Do not uninstall or overwrite existing app or data just to install it. Artifact is private build proof; only install on an approved disposable/test device with compatible signature or an explicitly authorized separate package plan.
- Actual manifest `allowBackup=false`; existing debug-only INTERNET/loopback network configuration and non-exported DebugWireActivity are unchanged. No new auth or network capability.

## Limits
This is actual compilation and host contract proof, **not** Android device runtime or visual proof. The main synthetic lab and optional debug local wire remain explicitly internal; real Google authentication, hosted D1, native 320/390dp, AR/EN, light/dark/system, fontScale 1–2, TalkBack, keyboard and actual screen regression remain to be verified on an authorized device. No production deployment, release, Play upload, or main update. No APK, personal data, secrets or private links are included in this repository.
